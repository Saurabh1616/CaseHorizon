"""
CaseHorizon — Legal Data Cleaning, Entity Resolution & Hearing Purpose Classifier.
Normalizes messy statutory citations (IPC, BNS, CrPC, BNSS, PMLA, UAPA, NDPS, NI Act),
canonicalizes court names, and classifies free-text hearing purposes.
"""
from __future__ import annotations

import re
from typing import Dict, List, Tuple

STATUTE_ALIASES = {
    r"(?:indian\s+penal\s+code(?:\s*,?\s*1860)?|i\.?\s*p\.?\s*c\.?)": "IPC",
    r"(?:bharatiya\s+nyaya\s+sanhita(?:\s*,?\s*2023)?|b\.?\s*n\.?\s*s(?!\.?s)\.?)": "BNS",
    r"(?:code\s+of\s+criminal\s+procedure(?:\s*,?\s*1973)?|cr\.?\s*p\.?\s*c\.?)": "CRPC",
    r"(?:bharatiya\s+nagarik\s+suraksha\s+sanhita(?:\s*,?\s*2023)?|b\.?\s*n\.?\s*s\.?s\.?)": "BNSS",
    r"(?:prevention\s+of\s+money\s+laundering\s+act|p\.?\s*m\.?\s*l\.?\s*a\.?)": "PMLA",
    r"(?:unlawful\s+activities\s*\(prevention\)\s*act|u\.?\s*a\.?\s*p\.?\s*a\.?)": "UAPA",
    r"(?:narcotic\s+drugs\s+and\s+psychotropic\s+substances|n\.?\s*d\.?\s*p\.?\s*s\.?)": "NDPS",
    r"(?:negotiable\s+instruments\s+act|n\.?\s*i\.?\s*act)": "NI_ACT",
    r"(?:information\s+technology\s+act|i\.?\s*t\.?\s*act)": "IT_ACT",
    r"(?:prevention\s+of\s+corruption\s+act|p\.?\s*c\.?\s*act)": "PC_ACT",
    r"(?:pocso(?:\s+act)?)": "POCSO",
}

IPC_TO_BNS_MAP = {
    "302": ("BNS:103", "Murder"),
    "304": ("BNS:105", "Culpable Homicide"),
    "307": ("BNS:109", "Attempt to Murder"),
    "376": ("BNS:64", "Sexual Assault"),
    "420": ("BNS:318", "Cheating & Dishonest Inducement"),
    "406": ("BNS:316", "Criminal Breach of Trust"),
    "498A": ("BNS:85", "Cruelty by Husband/Relatives"),
    "120B": ("BNS:61", "Criminal Conspiracy"),
    "34": ("BNS:3(5)", "Common Intention"),
    "153A": ("BNS:196", "Promoting Enmity"),
    "506": ("BNS:351", "Criminal Intimidation"),
}

COURT_ALIASES = {
    "sc": "Supreme Court of India",
    "sci": "Supreme Court of India",
    "supreme court": "Supreme Court of India",
    "del hc": "High Court of Delhi",
    "delhi hc": "High Court of Delhi",
    "bom hc": "High Court of Bombay",
    "bombay hc": "High Court of Bombay",
    "cal hc": "High Court of Calcutta",
    "mad hc": "High Court of Madras",
    "all hc": "High Court of Judicature at Allahabad",
    "kar hc": "High Court of Karnataka",
    "guj hc": "High Court of Gujarat",
}

HEARING_PURPOSE_RULES: List[Tuple[str, bool, List[str]]] = [
    ("Evidence & Witness Examination", True, ["evidence", "pw-", "witness", "cross-exam", "deposition", "prosecution evidence"]),
    ("Arguments & Final Hearing", True, ["final argument", "arguments", "hearing on merits", "part-heard", "submission"]),
    ("Framing of Charges", True, ["charge", "framing of charge", "cognizance"]),
    ("Bail / Interim Order", True, ["bail", "anticipatory", "interim relief", "stay application", "remand"]),
    ("Judgment / Order Pronouncement", True, ["judgment", "order reserved", "pronounced", "disposal", "verdict"]),
    ("Awaiting Report / FSL / Investigation", False, ["awaiting", "fsl", "chargesheet", "report", "status report", "case diary"]),
    ("Procedural Delay / Adjournment", False, ["adjourned", "counsel unavailable", "pass over", "bar abstaining", "leave", "not reached", "time sought", "put up on"]),
    ("Notice / Summons / Appearance", False, ["notice", "summons", "bailable warrant", "nbw", "appearance", "service"]),
]


def normalize_legal_sections(raw_text: str) -> List[Dict[str, str]]:
    """
    Extracts and normalizes messy statutory citations into canonical tokens like 'IPC:420'.
    Examples:
      'u/s 420 IPC' -> IPC:420
      '420 I.P.C.' -> IPC:420
      'Indian Penal Code 1860 S-420/120B' -> IPC:420, IPC:120B
    """
    if not raw_text:
        return []

    text = raw_text.strip()
    found: List[Dict[str, str]] = []
    seen = set()

    # Pattern A: Statute precedes section(s), e.g., "Indian Penal Code 1860 S-420/120B" or "IPC 420, 406"
    for pat, code in STATUTE_ALIASES.items():
        regex_after = re.compile(
            rf"{pat}\s*(?:,?\s*(?:u/s|sec\.?|section|s\.?\s*-?|-)\s*)?([0-9]+[A-Za-z]?(?:\s*[/,&]\s*[0-9]+[A-Za-z]?)*)",
            re.IGNORECASE,
        )
        for m in regex_after.finditer(text):
            for sec in re.split(r"[/,&\s]+", m.group(1)):
                sec_clean = sec.strip().upper()
                if sec_clean in {"1860", "1973", "2023"}:
                    continue
                if sec_clean and re.match(r"^\d+[A-Z]?$", sec_clean):
                    key = f"{code}:{sec_clean}"
                    if key not in seen:
                        seen.add(key)
                        found.append(_enrich_section(code, sec_clean))

        # Pattern B: Section(s) precede statute, e.g., "u/s 420/120B I.P.C." or "420 IPC"
        regex_before = re.compile(
            rf"(?:u/s|sec\.?|section|s\.?\s*-?)?\s*([0-9]+[A-Za-z]?(?:\s*(?:/|,|&|r/w)\s*[0-9]+[A-Za-z]?)*)\s*(?:of\s+(?:the\s+)?)?{pat}",
            re.IGNORECASE,
        )
        for m in regex_before.finditer(text):
            for sec in re.split(r"[/,&\s]|r/w", m.group(1), flags=re.IGNORECASE):
                sec_clean = sec.strip().upper()
                if sec_clean in {"1860", "1973", "2023"}:
                    continue
                if sec_clean and re.match(r"^\d+[A-Z]?$", sec_clean):
                    key = f"{code}:{sec_clean}"
                    if key not in seen:
                        seen.add(key)
                        found.append(_enrich_section(code, sec_clean))

    return found


def _enrich_section(code: str, section: str) -> Dict[str, str]:
    canonical = f"{code}:{section}"
    bns_equiv = ""
    label = canonical
    if code == "IPC" and section in IPC_TO_BNS_MAP:
        bns_equiv, desc = IPC_TO_BNS_MAP[section]
        label = desc
    elif code == "BNS":
        for ipc_sec, (bns_code, desc) in IPC_TO_BNS_MAP.items():
            if bns_code == canonical:
                bns_equiv = f"IPC:{ipc_sec}"
                label = desc
                break
    return {
        "canonical": canonical,
        "statute": code,
        "section": section,
        "equivalent": bns_equiv,
        "description": label,
    }


def normalize_court_name(raw_court: str) -> str:
    if not raw_court:
        return "District & Sessions Court"
    cleaned = re.sub(r"\s+", " ", raw_court.strip())
    low = cleaned.lower()
    for alias, canonical in COURT_ALIASES.items():
        if alias == low or alias in low:
            if "court" in alias or len(alias) <= 6:
                return canonical
    return cleaned


def classify_hearing_purpose(purpose_text: str) -> Dict[str, object]:
    """
    Classifies free-text hearing purposes into structured procedural categories
    and determines whether the listing represents substantive judicial progress.
    """
    low = (purpose_text or "").lower()
    for category, is_substantive, keywords in HEARING_PURPOSE_RULES:
        if any(kw in low for kw in keywords):
            return {
                "category": category,
                "substantive": is_substantive,
                "confidence": 0.91 if len(low) > 12 else 0.78,
            }
    return {
        "category": "Misc. Procedural Listing",
        "substantive": False,
        "confidence": 0.65,
    }
