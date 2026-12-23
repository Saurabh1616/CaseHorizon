"""
CaseHorizon — real judgment sync.
Reads this year's Supreme Court and High Court judgment metadata from the public
AWS Open Data archives (Dattam Labs, CC-BY-4.0, sourced from eCourts and eSCR) and
writes web/public/data/judgments.json.

High Court rows carry no party names: they are ordinary litigants, and the CNR and
the linked order are enough to find the case.
"""
from __future__ import annotations

import datetime as dt
import html
import io
import json
import re
import statistics
import tarfile
import urllib.parse
import urllib.request
from bisect import bisect_left
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Dict, Iterator, List, Optional, Tuple

from normalizer import normalize_legal_sections

OUT_FILE = Path(__file__).resolve().parent.parent / "web" / "public" / "data" / "judgments.json"
HC = "https://indian-high-court-judgments.s3.amazonaws.com/"
SC = "https://indian-supreme-court-judgments.s3.amazonaws.com/"
PER_COURT = 40  # most recent, plus the same number of longest-running
CURVE_MONTHS = range(0, 126, 6)
MIN_DECISIONS = 500  # below this a court's median says more about archive coverage than the court


def _get(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=120) as resp:
        return resp.read()


def list_archives(year: int) -> List[str]:
    keys: List[str] = []
    token = ""
    while True:
        url = f"{HC}?list-type=2&prefix=metadata/tar/year={year}/"
        if token:
            url += "&continuation-token=" + urllib.parse.quote(token, safe="")
        page = _get(url).decode()
        keys += [k for k in re.findall(r"<Key>([^<]+)</Key>", page) if k.endswith((".tar", ".tar.gz"))]
        more = re.search(r"<NextContinuationToken>([^<]+)<", page)
        if not more:
            return keys
        token = more[1]


def _members(blob: bytes) -> Iterator[Dict]:
    with tarfile.open(fileobj=io.BytesIO(blob), mode="r|*") as tar:
        for member in tar:
            handle = tar.extractfile(member) if member.isfile() else None
            if handle and member.name.endswith(".json"):
                try:
                    yield {**json.loads(handle.read()), "_name": Path(member.name).stem}
                except ValueError:
                    continue


def _field(raw: str, label: str) -> str:
    m = re.search(rf"{label} :</span><font color='green'>(.*?)</font>", raw)
    return _text(m[1]) if m else ""


def _text(raw: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", raw))).strip()


def _date(raw: str) -> Optional[dt.date]:
    try:
        return dt.datetime.strptime(raw, "%d-%m-%Y").date()
    except ValueError:
        return None


def people(raw: str, label: str) -> List[str]:
    """Judges from a "Judge : A,B" or "Coram : A*, B" line."""
    m = re.search(rf"<strong>\s*{label}\s*:(.*?)</strong>", raw, re.S)
    if not m:
        return []
    names = _text(re.sub(r"<sup.*?</sup>", "", m[1])).split(",")
    honorific = r"^(THE )?(HON(\W?\s?|OURA)BLE\b\W*|(MR|MRS|MS|DR|SHRI|SMT|KUMARI|THE|CHIEF|ACTING|JUSTICE)\b[.\s]*)+"
    cleaned = [re.sub(honorific, "", n.strip(), flags=re.I).strip(" .") for n in names]
    return [re.sub(r"\b[A-Z]{2,}\b", lambda w: w[0].capitalize(), n) for n in cleaned if len(n) > 2]


def case_type(case_number: str) -> str:
    """Broad group from the case-number prefix; each court has its own abbreviations."""
    prefix = re.split(r"/\d", case_number.upper())[0]
    if re.search(r"BAIL|\bA?BA\b|\bB\.?A\.?\b|BLAPL|\bMCRC", prefix):
        return "Bail"
    if re.search(r"^(CR(?!P\b|\.?\s*P\b)|CRL|CRM|CRI)", prefix):
        return "Criminal"
    if re.search(r"^(W\.?\s?[PA]|WRI|CWJC|CWP|SCA|C\.?W)", prefix):
        return "Writ"
    return "Civil and other"


def parse_high_court(item: Dict, bench_path: str, year: int) -> Optional[Tuple[str, Dict]]:
    raw = item.get("raw_html") or ""
    cnr = _field(raw, "CNR")
    registered, decided = _date(_field(raw, "Date of registration")), _date(_field(raw, "Decision Date"))
    title = re.search(r"<font size='3'>(.*?)</button>", raw)
    if not (cnr and registered and decided and title and item.get("court_name")):
        return None
    days = (decided - registered).days
    if registered.month == registered.day == 1:  # placeholder for an unknown date
        return None
    if decided.year != year or decided > dt.date.today() or not 0 <= days <= 365 * 80:
        return None
    number = _text(title[1]).split(" of ")[0]
    if "/" not in number:
        return None
    numbered = re.search(r"/(\d{4})$", number)
    if numbered and abs(int(numbered[1]) - registered.year) > 10:  # likely a mistyped registration date
        return None
    pdf = str(item.get("pdf_link", "")).rsplit("/", 1)[-1]
    return cnr, {
        "court": item["court_name"],
        "case_number": number,
        "cnr": cnr,
        "type": case_type(number),
        "judges": people(raw, "Judge"),
        "registered": registered.isoformat(),
        "decided": decided.isoformat(),
        "months": round(days / 30.44, 2),
        "outcome": _field(raw, "Disposal Nature").capitalize(),
        "url": f"{HC}data/pdf/{bench_path}/{pdf}" if pdf.endswith(".pdf") else "",
    }


def keep_latest(found: Dict[str, Dict], cnr: str, row: Dict) -> None:
    """A case can have several orders; its last one is the decision."""
    if cnr not in found or row["decided"] > found[cnr]["decided"]:
        found[cnr] = row


def read_archive(job: Tuple[str, int]) -> Dict[str, Dict]:
    key, year = job
    bench_path = "/".join(key.split("/")[2:5])
    found: Dict[str, Dict] = {}
    for item in _members(_get(HC + key)):
        row = parse_high_court(item, bench_path, year)
        if row:
            keep_latest(found, *row)
    print(f"  {bench_path}: {len(found)}", flush=True)
    return found


def parse_supreme_court(item: Dict) -> Optional[Dict]:
    raw = item.get("raw_html") or ""
    title = re.search(r"<strong>(.*?)</strong>", raw, re.S)
    citation = re.search(r"ncDisplay'>(.*?)<", raw)
    reported = re.search(r"escrText'>(.*?)<", raw)
    decided = _date(_field(raw, "Decision Date"))
    if not (title and citation and decided):
        return None
    body = re.search(r"</strong><br>(.*?)<br><strong class='caseDetailsTD'", raw, re.S)
    note, _, headnote = (_text(body[1]) if body else "").partition("Headnotes")
    note = re.sub(r"^(Issues? for Consideration\s*)+", "", note, flags=re.I).strip()
    name = _text(title[1]).title().replace(" Versus ", " v. ")
    name = re.sub(r"\b(And|Of|The|Through|By|For)\b", lambda m: m[1].lower(), name)
    name = re.sub(r"'S\b", "'s", name)
    return {
        "title": name[0].upper() + name[1:],
        "citation": citation[1].strip(),
        "case_number": _field(raw, "Case No").title().replace(" No.", " No."),
        "decided": decided.isoformat(),
        "outcome": _field(raw, "Disposal Nature") or _field(raw, "Direction Issue")[:160],
        "bench": _field(raw, "Bench"),
        "issue": note,
        "headnote": headnote.strip(" †"),
        "reported": _text(reported[1]) if reported else "",
        "judges": people(raw, "Coram"),
        "sections": [s["canonical"] for s in normalize_legal_sections(f"{note} {headnote}")],
        "url": "https://indiankanoon.org/search/?formInput=" + urllib.parse.quote(f'"{citation[1].strip()}"'),
    }


def summarize(rows: List[Dict]) -> Dict:
    months = sorted(r["months"] for r in rows)
    q1, median, q3 = statistics.quantiles(months, n=4) if len(months) > 1 else months * 3
    return {
        "decisions": len(months),
        "q1": round(q1, 1),
        "median": round(median, 1),
        "q3": round(q3, 1),
        "over_five_years": round(sum(m > 60 for m in months) / len(months), 3),
    }


def main() -> None:
    today = dt.date.today()
    year = today.year if today.month > 1 else today.year - 1  # January has too few decisions
    keys = list_archives(year)
    print(f"Reading {len(keys)} High Court archives for {year}...", flush=True)
    cases: Dict[str, Dict] = {}
    with ProcessPoolExecutor(6) as pool:
        for found in pool.map(read_archive, [(k, year) for k in keys]):
            for cnr, row in found.items():
                keep_latest(cases, cnr, row)

    by_court: Dict[str, List[Dict]] = defaultdict(list)
    by_type: Dict[str, List[Dict]] = defaultdict(list)
    for row in cases.values():
        by_court[row["court"]].append(row)
        by_type[row["type"]].append(row)

    supreme: Dict[str, Dict] = {}
    for y in (year - 1, year):
        for item in _members(_get(f"{SC}metadata/tar/year={y}/metadata.tar")):
            row = parse_supreme_court(item)
            if row:
                supreme[row["citation"]] = row

    if not cases or not supreme:
        raise SystemExit("No judgments parsed; keeping the existing file.")

    listed: List[Dict] = []
    for rows in by_court.values():
        durations = sorted(r["months"] for r in rows)
        recent = sorted(rows, key=lambda r: r["decided"], reverse=True)[:PER_COURT]
        longest = sorted(rows, key=lambda r: r["months"], reverse=True)[:PER_COURT]
        for r in recent + longest:
            r["slower_than"] = round(bisect_left(durations, r["months"]) / len(durations), 4)
        listed += {r["cnr"]: r for r in recent + longest}.values()

    payload = {
        "year": year,
        "synced": dt.datetime.now(dt.timezone.utc).isoformat(),
        "overall": summarize(list(cases.values())),
        "courts": sorted(
            ({"court": c, "sparse": len(rows) < MIN_DECISIONS, **summarize(rows)} for c, rows in by_court.items()),
            key=lambda c: (c["sparse"], -c["median"]),
        ),
        "curves": {
            t: [
                {"month": m, "share": round(sum(r["months"] > m for r in rows) / len(rows), 4)}
                for m in CURVE_MONTHS
            ]
            for t, rows in sorted(by_type.items())
        },
        "types": {t: summarize(rows) for t, rows in sorted(by_type.items())},
        "high_court": sorted(listed, key=lambda r: r["decided"], reverse=True),
        "supreme_court": sorted(supreme.values(), key=lambda r: r["decided"], reverse=True),
    }
    OUT_FILE.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(cases)} High Court decisions, {len(supreme)} Supreme Court judgments -> {OUT_FILE.name}")


if __name__ == "__main__":
    main()
