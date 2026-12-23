"""
CaseHorizon — news and video sync.
Fetches public RSS/Atom feeds from the legal press, national papers and official
court YouTube channels, and rebuilds the sample cases for the triage demo.
Real judgments are handled separately by sync_judgments.py.

Only uses public RSS/Atom/API endpoints. The optional YOUTUBE_API_KEY env var
enriches YouTube items with view/like/comment counts.
"""
from __future__ import annotations

import datetime as dt
import email.utils
import html
import json
import math
import os
import re
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zlib
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Dict, List, Optional

from normalizer import (
    classify_hearing_purpose,
    normalize_court_name,
    normalize_legal_sections,
)
from order_extractor import extract_order_events
from seed_registry import SEED_CASES
from survival_model import evaluate_case_intelligence

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT_DIR / "web" / "public" / "data"

def _google_news(query: str, lang: str = "en") -> str:
    return "https://news.google.com/rss/search?" + urllib.parse.urlencode(
        {"q": f"{query} when:7d", "hl": f"{lang}-IN" if lang == "en" else lang, "gl": "IN", "ceid": f"IN:{lang}"}
    )


# (source, url). Google News results carry the original publisher's name.
NEWS_FEEDS = [
    # Legal press
    ("LiveLaw", "https://www.livelaw.in/category/top-stories/google_feeds.xml"),
    ("LiveLaw", "https://www.livelaw.in/category/supreme-court/google_feeds.xml"),
    ("LiveLaw", "https://www.livelaw.in/category/high-court/google_feeds.xml"),
    ("Bar & Bench", _google_news("site:barandbench.com")),
    ("LawBeat", _google_news("site:lawbeat.in")),
    ("Verdictum", "https://www.verdictum.in/feed"),
    ("SCC Online", "https://www.scconline.com/blog/feed/"),
    ("LawChakra", "https://lawchakra.in/feed/"),
    ("LawTrend", "https://lawtrend.in/feed/"),
    ("ET LegalWorld", "https://legal.economictimes.indiatimes.com/rss/topstories"),
    # Newspapers and broadcasters
    ("The Hindu", "https://www.thehindu.com/news/national/feeder/default.rss"),
    ("The Hindu", "https://www.thehindu.com/news/cities/feeder/default.rss"),
    ("The Indian Express", "https://indianexpress.com/section/india/feed/"),
    ("The Indian Express", "https://indianexpress.com/section/cities/feed/"),
    ("Hindustan Times", "https://www.hindustantimes.com/feeds/rss/india-news/rssfeed.xml"),
    ("Hindustan Times", "https://www.hindustantimes.com/feeds/rss/cities/delhi-news/rssfeed.xml"),
    ("Hindustan Times", "https://www.hindustantimes.com/feeds/rss/cities/mumbai-news/rssfeed.xml"),
    ("The Times of India", "https://timesofindia.indiatimes.com/rssfeeds/-2128936835.cms"),
    ("The Economic Times", "https://economictimes.indiatimes.com/news/india/rssfeeds/81582957.cms"),
    ("Deccan Herald", "https://www.deccanherald.com/feed"),
    ("Mint", "https://www.livemint.com/rss/news"),
    ("The Free Press Journal", "https://www.freepressjournal.in/stories.rss"),
    ("NDTV", "https://feeds.feedburner.com/ndtvnews-india-news"),
    ("News18", "https://www.news18.com/commonfeeds/v1/eng/rss/india.xml"),
    ("ABP Live", "https://news.abplive.com/news/india/feed"),
    ("BBC News", "https://feeds.bbci.co.uk/news/world/asia/india/rss.xml"),
    ("Mid-day", "https://www.mid-day.com/Resources/midday/rss/mumbai-crime-news.xml"),
    ("Amar Ujala", "https://www.amarujala.com/rss/crime.xml"),
    # Everything else, through Google News
    ("Google News", _google_news('"Supreme Court" India')),
    ("Google News", _google_news("(CBI OR ED OR PMLA OR chargesheet) court India")),
    ("Google News", _google_news("(murder OR robbery OR kidnapping) police arrested India")),
    ("Google News", _google_news("(cyber fraud OR scam OR cheating) police FIR India")),
    ("Google News", _google_news('("sessions court" OR "district court" OR "special court") India')),
    ("Google News", _google_news("(NCLT OR NCLAT OR NGT OR consumer commission) order India")),
    ("Google News", _google_news('("pending cases" OR undertrial OR adjournment) court India')),
    ("Google News", _google_news("(अदालत OR हाईकोर्ट OR सुप्रीम कोर्ट)", "hi")),
] + [
    ("Google News", _google_news(f'"{court} High Court"'))
    for court in (
        "Allahabad", "Andhra Pradesh", "Bombay", "Calcutta", "Chhattisgarh", "Delhi", "Gauhati", "Gujarat",
        "Himachal Pradesh", "Jammu Kashmir", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Madras",
        "Manipur", "Meghalaya", "Orissa", "Patna", "Punjab and Haryana", "Rajasthan", "Sikkim", "Telangana",
        "Tripura", "Uttarakhand",
    )
]
PER_FEED = 30
KEEP_DAYS = 14
MAX_ITEMS = 800
MAX_STORIES = 16

# official=True marks a court's own channel, as opposed to press coverage.
YOUTUBE_CHANNELS = [
    {"name": "Supreme Court of India", "channel_id": "UCNPfqOXB7cg2jrNerfWzlVQ", "official": True},
    {"name": "Delhi High Court", "channel_id": "UCmieM-QYWkp91Av-Y2CakYQ", "official": True},
    {"name": "High Court of Karnataka", "channel_id": "UCIFBFfssHWEZRAwL0zXGJBw", "official": True},
    {"name": "Gujarat High Court", "channel_id": "UCZoBFtdYPm8tBfGDzf4jsUg", "official": True},
    {"name": "Patna High Court", "channel_id": "UCvb5s5UdLjpaiDpBeaCxVEw", "official": True},
    {"name": "High Court of Orissa", "channel_id": "UCtTgN30THhZfQ6sQ_v3KBHQ", "official": True},
    {"name": "Kerala High Court", "channel_id": "UCONqfqsw_DX8A4BALysSYlg", "official": True},
    {"name": "High Court of Madhya Pradesh", "channel_id": "UCCIVFftzmBqzBKoijOmIl1A", "official": True},
    {"name": "Jharkhand High Court", "channel_id": "UC43OwYFDEuS8OrK_PSIabSg", "official": True},
    {"name": "High Court of Telangana", "channel_id": "UC2t0yf5X9OEktsdXTrUsK4w", "official": True},
    {"name": "High Court at Calcutta", "channel_id": "UCZrLnL_M6pfY53a9mKvtmdA", "official": True},
    {"name": "Gauhati High Court", "channel_id": "UCmGt6PmPpCzPmOgE-MWJLug", "official": True},
    {"name": "LiveLaw", "channel_id": "UCdIawGl2i_LOIHmGUw1S9Ug", "official": False},
    {"name": "Bar & Bench", "channel_id": "UCvqHFm3L6uyan7NuhaGeC_Q", "official": False},
    {"name": "Supreme Court Observer", "channel_id": "UCujBtdWmDe10IHxs6V5mRfQ", "official": False},
    {"name": "Vidhi Centre for Legal Policy", "channel_id": "UCKhXMC2UPLShJcZn1jKsFIQ", "official": False},
]
PER_CHANNEL = 10

# Whole words only: "ed" or "law" as substrings would match almost every headline.
LEGAL_RELEVANCE = re.compile(
    r"\b(courts?|judges?|justices?|bail|trial|charge ?sheet|verdict|petition|plea|pil|hc|sc|cji|cbi|pmla|"
    r"ipc|bns|bnss|uapa|pocso|custody|tribunal|undertrials?|convict(?:ed|ion)|acquit\w*|sentenced|judge?ments?|"
    r"judiciary|nclt|nclat|ngt)\b|कोर्ट|अदालत|न्यायालय|जमानत|जज",
    re.IGNORECASE,
)
CRIME = re.compile(
    r"\b(murder\w*|killed|robbe\w+|theft|kidnap\w*|arrest\w*|police|fir|fraud|scam|cheating|smuggl\w*|"
    r"extortion|assault|crime|gang|accused|enforcement directorate)\b|हत्या|पुलिस|गिरफ्तार|लूट|ठगी",
    re.IGNORECASE,
)
NOT_NEWS = re.compile(r"\b(vacancy|vacancies|internship|recruitment|job|webinar|moot|admissions?|trial runs?|t20i?|odi|"
    r"us supreme court)\b|^(us|uk|pakistan|bangladesh|nepal|canada|australia|china|trump)\b", re.IGNORECASE)


def categorize(title: str, link: str = "") -> Optional[str]:
    """Page section for a headline, or None when it is not about courts or crime."""
    if NOT_NEWS.search(title) or re.search(r"/(world|sports?|cricket|entertainment)/", link):
        return None
    if re.search(r"supreme court|\bSC\b|\bCJI\b|सुप्रीम कोर्ट", title):
        return "Supreme Court"
    if re.search(r"supreme court|high court|\bHC\b|हाईकोर्ट", title, re.IGNORECASE):
        return "High Courts"
    if LEGAL_RELEVANCE.search(title):
        return "Other courts"
    return "Crime" if CRIME.search(title) else None


def find_image(entry: ET.Element) -> str:
    """The picture a publisher attached to its feed item, if any."""
    for el in entry.iter():
        name = el.tag.rsplit("}", 1)[-1]
        url = el.get("url", "")
        is_image = name == "thumbnail" or el.get("medium") == "image" or el.get("type", "").startswith("image")
        if name in ("content", "thumbnail", "enclosure") and url and (is_image or re.search(r"\.(jpe?g|png|webp)", url, re.I)):
            break
        inline = re.search(r'<img[^>]+src="([^"]+)"', el.text or "")
        if inline:
            url = html.unescape(inline[1])
            break
        if name in ("image", "fullimage") and (el.text or "").startswith("http"):
            url = el.text or ""
            break
    else:
        return ""
    url = url.strip().replace("http://", "https://", 1)
    return url if url.startswith("https://") else ""


def _stable_id(prefix: str, value: str) -> str:
    return f"{prefix}-{zlib.crc32(value.encode('utf-8'))}"


def _clean_html(text: str) -> str:
    text = html.unescape(text or "")
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def _parse_date_iso(raw: str) -> str:
    if not raw:
        return dt.datetime.now(dt.timezone.utc).isoformat()
    try:
        parsed = email.utils.parsedate_to_datetime(raw)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=dt.timezone.utc)
        return parsed.astimezone(dt.timezone.utc).isoformat()
    except Exception:
        pass
    try:
        return dt.datetime.fromisoformat(raw.replace("Z", "+00:00")).astimezone(dt.timezone.utc).isoformat()
    except Exception:
        return dt.datetime.now(dt.timezone.utc).isoformat()


def _fetch_url(url: str, timeout: int = 12) -> Optional[bytes]:
    try:
        req = urllib.request.Request(
            url,
            headers={"User-Agent": "CaseHorizonBot/1.0 (+https://github.com/casehorizon)"},
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status == 200:
                return resp.read()
    except Exception as exc:
        print(f"[warn] fetch failed for {url}: {exc}")
    return None


def parse_feed(source: str, raw: Optional[bytes], is_google: bool, limit: int = PER_FEED) -> List[Dict]:
    try:
        root = ET.fromstring(raw or b"")
    except ET.ParseError:
        return []
    items: List[Dict] = []
    for entry in root.findall(".//item"):
        if len(items) == limit:
            break
        title = _clean_html(entry.findtext("title", ""))
        link = (entry.findtext("link") or "").strip()
        # Google News names the publisher here; other feeds put the reporter's name in it.
        publisher = _clean_html(is_google and entry.findtext("source") or source)
        title = title.removesuffix(f" - {publisher}")
        category = categorize(title, link)
        if not title or not link.startswith("http") or not category:
            continue
        desc = _clean_html(entry.findtext("description", ""))
        if desc.startswith(title):  # Google News repeats the headline as its summary
            desc = ""
        items.append({
            "id": _stable_id("media", link),
            "title": title,
            "url": link,
            "source": publisher,
            "category": category,
            "image": "" if is_google else find_image(entry),
            "published_at": _parse_date_iso(entry.findtext("pubDate", "")),
            "summary": desc[:500],
            "sections": [s["canonical"] for s in normalize_legal_sections(f"{title} {desc}")],
        })
    return items


def merge_media(fresh: List[Dict], previous: List[Dict], days: int = KEEP_DAYS) -> List[Dict]:
    """Newest first, without repeats. Earlier items stay, so a feed that fails once leaves no gap."""
    now = dt.datetime.now(dt.timezone.utc)
    oldest = (now - dt.timedelta(days=days)).isoformat()
    merged: Dict[str, Dict] = {}
    # Known items first: their first-seen date holds for feeds that send no date.
    for item in previous + fresh:
        item["published_at"] = min(item["published_at"], now.isoformat())
        key = item["title"].lower()[:80]
        if item["published_at"] < oldest or not categorize(item["title"], item["url"]):
            continue
        if key not in merged or (item["image"] and not merged[key]["image"]):
            merged[key] = {**item, "published_at": merged.get(key, item)["published_at"]}
    return sorted(merged.values(), key=lambda x: x["published_at"], reverse=True)[:MAX_ITEMS]


def fetch_rss_media() -> List[Dict]:
    with ThreadPoolExecutor(8) as pool:
        raws = list(pool.map(lambda feed: _fetch_url(feed[1]), NEWS_FEEDS))
    parsed = [parse_feed(source, raw, "news.google.com" in url) for (source, url), raw in zip(NEWS_FEEDS, raws)]
    print(f"{sum(map(bool, raws))} of {len(NEWS_FEEDS)} news feeds answered")
    return [item for items in parsed for item in items]


def fetch_youtube_feeds() -> List[Dict]:
    videos: List[Dict] = []
    seen_ids = set()
    ns = {
        "atom": "http://www.w3.org/2005/Atom",
        "yt": "http://www.youtube.com/xml/schemas/2015",
        "media": "http://search.yahoo.com/mrss/",
    }

    base = "https://www.youtube.com/feeds/videos.xml?channel_id="
    with ThreadPoolExecutor(6) as pool:
        raws = list(pool.map(lambda ch: _fetch_url(base + ch["channel_id"]), YOUTUBE_CHANNELS))
    for ch, raw in zip(YOUTUBE_CHANNELS, raws):
        if not raw:
            continue
        try:
            root = ET.fromstring(raw)
        except ET.ParseError:
            continue

        for entry in root.findall("atom:entry", ns)[:PER_CHANNEL]:
            vid = entry.findtext("yt:videoId", "", ns).strip()
            title = _clean_html(entry.findtext("atom:title", "", ns))
            pub = _parse_date_iso(entry.findtext("atom:published", "", ns))
            link_el = entry.find("atom:link", ns)
            link = link_el.attrib.get("href", f"https://www.youtube.com/watch?v={vid}") if link_el is not None else ""

            group = entry.find("media:group", ns)
            desc = ""
            thumb = f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg" if vid else ""
            views = 0
            if group is not None:
                desc = _clean_html(group.findtext("media:description", "", ns))[:220]
                thumb_el = group.find("media:thumbnail", ns)
                if thumb_el is not None and thumb_el.attrib.get("url"):
                    thumb = thumb_el.attrib["url"]
                comm = group.find("media:community", ns)
                if comm is not None:
                    stats = comm.find("media:statistics", ns)
                    if stats is not None and stats.attrib.get("views"):
                        try:
                            views = int(stats.attrib["views"])
                        except ValueError:
                            views = 0

            if not vid or vid in seen_ids:
                continue
            seen_ids.add(vid)
            videos.append({
                "id": f"yt-{vid}",
                "video_id": vid,
                "title": title,
                "channel": ch["name"],
                "url": link,
                "thumbnail": thumb,
                "published_at": pub,
                "description": desc,
                "views": views,
                "official": ch["official"],
            })

    # Optional enrichment via YouTube Data API v3 if key exists in environment
    api_key = os.environ.get("YOUTUBE_API_KEY", "").strip()
    if api_key and videos:
        _enrich_youtube_stats_api(videos, api_key)

    videos.sort(key=lambda x: x["published_at"], reverse=True)
    # Newest from each channel first, so one court's livestreams don't fill the page.
    seen: Counter = Counter()
    for video in videos:
        video["_turn"] = seen[video["channel"]]
        seen[video["channel"]] += 1
    videos.sort(key=lambda x: x.pop("_turn"))
    return videos


def _enrich_youtube_stats_api(videos: List[Dict], api_key: str) -> None:
    ids = [v["video_id"] for v in videos if v.get("video_id")][:50]
    if not ids:
        return
    url = (
        "https://www.googleapis.com/youtube/v3/videos?"
        + urllib.parse.urlencode({"part": "statistics", "id": ",".join(ids), "key": api_key})
    )
    raw = _fetch_url(url)
    if not raw:
        return
    try:
        payload = json.loads(raw.decode("utf-8"))
        by_id = {item["id"]: item.get("statistics", {}) for item in payload.get("items", [])}
        for v in videos:
            st = by_id.get(v.get("video_id", ""))
            if st:
                views = int(st.get("viewCount", v["views"] or 0))
                likes = int(st.get("likeCount", 0))
                comments = int(st.get("commentCount", 0))
                v["views"] = views
                v["likes"] = likes
                v["comments"] = comments
    except Exception:
        pass


_FILLER = set(
    """the and for with from over after into that this who was were are has have had been not his her their its him she out
    off amid under against before says said say asks tells told why how what when case cases court courts high supreme
    order orders ordered plea pleas bench judge judges justice justices india indian state govt government police arrest
    arrested arrests accused held bail grants granted seeks seek sought hearing hears probe news live updates today new
    man woman men women two three four five year years old day days fir crore lakh dies death top key details can cannot
    may will must per set sets two all more now law legal act section sections rejects dismisses refuses notice issues
    moves approaches petition verdict allows upholds murder killed fraud cbi video latest here read big first""".split()
)


def _terms(title: str) -> List[str]:
    return [w for w in re.findall(r"[a-z]{3,}|\d{3,}", title.lower()) if w not in _FILLER]


def group_stories(media: List[Dict]) -> List[List[Dict]]:
    """Groups headlines about the same matter by the uncommon words they share, most-covered first."""
    counts = Counter(w for m in media for w in set(_terms(m["title"])))
    groups: List[Dict] = []
    for item in media:
        if re.search(r"highlights|round-?up|digest|weekly|daily", item["title"], re.I):
            continue  # covers many cases at once
        weights = {w: math.log(len(media) / counts[w]) for w in set(_terms(item["title"])) if counts[w] > 1}
        size = math.sqrt(sum(v * v for v in weights.values()))
        if len(weights) < 2 or not size:
            continue
        vector = {w: v / size for w, v in weights.items()}
        best, best_score = None, 0.0
        for group in groups:
            shared = [w for w in vector if w in group["sum"]]
            if len(shared) < 2:
                continue
            length = math.sqrt(sum(v * v for v in group["sum"].values()))
            score = sum(vector[w] * group["sum"][w] for w in shared) / length
            if score > best_score:
                best, best_score = group, score
        if best is None or best_score < 0.38:
            best = {"sum": Counter(), "items": []}
            groups.append(best)
        best["sum"].update(vector)
        best["items"].append(item)
    covered = [g["items"] for g in groups if len({m["source"] for m in g["items"]}) >= 3]
    return sorted(covered, key=lambda items: len({m["source"] for m in items}), reverse=True)


def build_stories(media: List[Dict], videos: List[Dict]) -> List[Dict]:
    """The most-covered cases, each with every report found on it in the last month."""
    groups: List[List[Dict]] = []
    keys: List[List[str]] = []
    for items in group_stories(media):
        # Words most of the reports agree on make the best search for the rest of the coverage.
        common = Counter(w for m in items for w in set(_terms(m["title"])))
        key = [w for w, _ in common.most_common(4)]
        same = next((i for i, other in enumerate(keys) if len(set(key) & set(other)) >= 2), None)
        if same is not None:
            groups[same] = groups[same] + items
        elif len(groups) < MAX_STORIES:
            groups.append(items)
            keys.append(key)
    with ThreadPoolExecutor(8) as pool:
        raws = list(pool.map(lambda k: _fetch_url(_google_news(" ".join(k[:3])).replace("when%3A7d", "when%3A30d")), keys))

    stories = []
    for items, key, raw in zip(groups, keys, raws):
        def on_topic(title: str) -> bool:
            words = set(_terms(title))
            return sum(k in words for k in key[:3]) >= 2

        extra = [m for m in parse_feed("Google News", raw, True, limit=60) if on_topic(m["title"])]
        reports = merge_media(items + extra, [], days=31)
        lead = next((m for m in reports if m["image"] and m["summary"]), None) or next(
            (m for m in reports if m["image"]), items[0]
        )
        stories.append({
            "id": _stable_id("story", " ".join(sorted(key[:3]))),
            "title": max(lead["title"].split(" | "), key=len),
            "summary": lead["summary"] or next((m["summary"] for m in reports if m["summary"]), ""),
            "image": lead["image"],
            "category": Counter(m["category"] for m in items).most_common(1)[0][0],
            "sections": sorted({s for m in reports for s in m["sections"]}),
            "publishers": len({m["source"] for m in reports}),
            "reports": [{k: m[k] for k in ("id", "title", "url", "source", "published_at")} for m in reports],
            "videos": [v["video_id"] for v in videos if on_topic(v["title"])][:3],
        })
        for m in items:
            m["story"] = stories[-1]["id"]
    return sorted(stories, key=lambda s: s["publishers"], reverse=True)


def enrich_cases(raw_cases: List[Dict]) -> List[Dict]:
    enriched: List[Dict] = []

    for c in raw_cases:
        norm_court = normalize_court_name(c["court"])
        norm_sections = normalize_legal_sections(c.get("raw_sections", ""))

        # Process each hearing with Purpose Classifier + Order NLP Extractor
        processed_hearings = []
        for h in c.get("hearings", []):
            cls = classify_hearing_purpose(h.get("purpose", ""))
            ext = extract_order_events(h.get("order_text", ""))
            processed_hearings.append({
                "date": h["date"],
                "purpose": h["purpose"],
                "order_text": h["order_text"],
                "category": cls["category"],
                "substantive": bool(cls["substantive"] or ext["substantive_progress"]),
                "extracted": ext,
            })

        c_copy = {**c, "court": norm_court, "hearings": processed_hearings}
        ml = evaluate_case_intelligence(c_copy)

        tags = list(dict.fromkeys(c_copy.get("status_tags", ["Active"])))
        if c_copy.get("months_pending", 0) >= 12 and "Pending" not in tags:
            tags.append("Pending")

        enriched.append({
            "id": c_copy["id"],
            "case_number": c_copy["case_number"],
            "cnr": c_copy["cnr"],
            "title": c_copy["title"],
            "summary": c_copy["summary"],
            "court": norm_court,
            "court_tier": c_copy["court_tier"],
            "state": c_copy["state"],
            "category": c_copy["category"],
            "raw_sections": c_copy["raw_sections"],
            "normalized_sections": norm_sections,
            "filing_date": c_copy["filing_date"],
            "next_hearing_date": c_copy["next_hearing_date"],
            "months_pending": c_copy["months_pending"],
            "days_since_substantive": c_copy["days_since_substantive"],
            "stage": c_copy["stage"],
            "status_tags": tags,
            "undertrial_custody": bool(c_copy.get("undertrial_custody", False)),
            "is_sample": True,
            "source_url": c_copy.get("source_url", ""),
            "source_name": "Sample data",
            "hearings": processed_hearings,
            "intelligence": ml,
        })

    priority_rank = {"Urgent Review": 3, "Repeated Delay": 2, "Normal Progress": 1}
    enriched.sort(key=lambda x: priority_rank.get(x["intelligence"]["priority"], 0), reverse=True)
    return enriched


def collect(previous: List[Dict]) -> Optional[Dict[str, object]]:
    """One full refresh, or None when a feed group came back empty."""
    with ThreadPoolExecutor(2) as pool:
        news, clips = pool.submit(fetch_rss_media), pool.submit(fetch_youtube_feeds)
        fresh, videos = news.result(), clips.result()
    if not fresh or not videos:
        return None
    media = merge_media(fresh, previous)
    for item in media:
        item.pop("story", None)
    return {
        "stories": build_stories(media, videos),
        "media": media,
        "youtube": videos,
        "meta": {
            "last_synced_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
            "news_sources": sorted({m["source"] for m in media}, key=str.lower),
            "video_channels": [c["name"] for c in YOUTUBE_CHANNELS],
        },
    }


def load_previous() -> List[Dict]:
    try:
        return json.loads((OUT_DIR / "media_feed.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []


def main() -> None:
    previous = load_previous()
    result = collect(previous)
    if result is None:
        raise SystemExit("[warn] a feed group came back empty; keeping the existing files")
    known = {m["id"] for m in previous}
    media = result["media"]
    print(f"{len(media)} headlines ({sum(m['id'] not in known for m in media)} new), {len(result['stories'])} big stories")

    outputs = {
        "cases.json": enrich_cases(SEED_CASES),
        "stories.json": result["stories"],
        "media_feed.json": media,
        "youtube_feed.json": result["youtube"],
        "meta.json": result["meta"],  # written last: the page watches this file, then loads the others
    }
    for name, payload in outputs.items():
        partial = OUT_DIR / f"{name}.tmp"
        partial.write_text(json.dumps(payload, indent=1, ensure_ascii=False), encoding="utf-8")
        partial.replace(OUT_DIR / name)  # a visitor never reads a half-written file


if __name__ == "__main__":
    main()
