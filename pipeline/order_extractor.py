"""
CaseHorizon — Court Order NLP Information Extractor.
Extracts structured judicial events (accused absent, NBW issued, next hearing date,
event category, substantive progress flag) with human-verification confidence gating.
"""
from __future__ import annotations

import re
from typing import Dict


def extract_order_events(order_text: str) -> Dict[str, object]:
    raw = (order_text or "").strip()
    low = raw.lower()

    accused_absent = bool(re.search(r"accused\s+(?:is\s+)?absent|non-appearance\s+of\s+accused", low))
    nbw_issued = bool(re.search(r"\bnbw\b|non[- ]bailable\s+warrant", low))
    bail_granted = bool(re.search(r"bail\s+(?:is\s+)?(?:granted|allowed)|enlarged\s+on\s+bail", low))
    bail_rejected = bool(re.search(r"bail\s+(?:application\s+)?(?:rejected|dismissed)", low))
    evidence_recorded = bool(re.search(r"pw[- ]?\d+\s+examined|witness\s+examined|evidence\s+recorded|cross[- ]examined", low))
    adjourned = bool(re.search(r"adjourned|put\s+up\s+on|listed\s+on|re-notify|time\s+sought|pass\s+over", low))
    awaiting_report = bool(re.search(r"awaiting\s+(?:fsl|report|chargesheet|status)|status\s+report\s+not\s+filed", low))

    # Date extraction (e.g., 12.03, 12.03.2027, 14/04/2027, 22 March 2027)
    date_match = re.search(
        r"(\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{4})?)",
        raw,
        re.IGNORECASE,
    )
    next_date = date_match.group(1) if date_match else "Not specified"

    if bail_granted or bail_rejected or evidence_recorded:
        event_category = "substantive order"
        substantive = True
    elif nbw_issued or accused_absent or awaiting_report or adjourned:
        event_category = "procedural order"
        substantive = False
    else:
        event_category = "administrative / misc"
        substantive = False

    signals = sum([accused_absent, nbw_issued, bail_granted, bail_rejected, evidence_recorded, awaiting_report, date_match is not None])
    confidence = round(min(0.96, 0.55 + 0.1 * signals), 2)
    needs_human_review = confidence < 0.75 or nbw_issued or bail_rejected

    return {
        "raw_text": raw,
        "accused_absent": accused_absent,
        "nbw_issued": nbw_issued,
        "bail_granted": bail_granted,
        "bail_rejected": bail_rejected,
        "evidence_recorded": evidence_recorded,
        "awaiting_report": awaiting_report,
        "next_hearing_date": next_date,
        "event_category": event_category,
        "substantive_progress": substantive,
        "confidence": confidence,
        "needs_human_review": needs_human_review,
    }
