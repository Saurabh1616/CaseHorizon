"""
CaseHorizon — remaining-duration estimate and stall detection for a single case.
Uses Cox-style hazard multipliers plus transparent stall rules.
"""
from __future__ import annotations

import math
from typing import Dict, List


# Baseline median disposal months by court tier & case category (illustrative assumptions, not measured)
BASELINE_MEDIAN_MONTHS = {
    ("Supreme Court", "Constitutional"): 18.0,
    ("Supreme Court", "Criminal"): 14.0,
    ("Supreme Court", "Economic / Fraud"): 22.0,
    ("High Court", "Criminal"): 26.0,
    ("High Court", "Economic / Fraud"): 34.0,
    ("High Court", "PIL / Civil"): 29.0,
    ("High Court", "Cybercrime"): 24.0,
    ("District / Sessions", "Criminal"): 42.0,
    ("District / Sessions", "Economic / Fraud"): 48.0,
    ("District / Sessions", "Cybercrime"): 36.0,
    ("Special / CBI / ED", "Economic / Fraud"): 52.0,
    ("Special / CBI / ED", "Criminal"): 46.0,
}


def evaluate_case_intelligence(case: Dict) -> Dict:
    """
    Runs Survival Duration Estimation + Stall Detection Rules + Anomaly Scoring on a case.
    """
    court_tier = case.get("court_tier", "District / Sessions")
    category = case.get("category", "Criminal")
    months_pending = float(case.get("months_pending", 12))
    hearings = case.get("hearings", [])

    # 1. Hearing pattern statistics
    total_hearings = len(hearings)
    non_substantive_streak = 0
    for h in reversed(hearings):
        if not h.get("substantive", False):
            non_substantive_streak += 1
        else:
            break

    non_substantive_count = sum(1 for h in hearings if not h.get("substantive", False))
    adjournment_ratio = (non_substantive_count / total_hearings) if total_hearings > 0 else 0.0
    days_since_substantive = int(case.get("days_since_substantive", 30))

    # 2. Cox-PH style hazard adjustment (higher hazard = faster disposal; lower hazard = longer delay)
    baseline_median = BASELINE_MEDIAN_MONTHS.get((court_tier, category), 32.0)
    log_hazard = 0.0
    log_hazard -= 0.45 * adjournment_ratio
    log_hazard -= 0.08 * min(non_substantive_streak, 6)
    if case.get("statutory_complexity", 1) >= 3:
        log_hazard -= 0.25
    if case.get("undertrial_custody", False):
        # Courts often prioritize custody matters slightly, though systemic bottlenecks remain
        log_hazard += 0.12

    hazard_ratio = math.exp(log_hazard)
    adjusted_total_median = max(months_pending + 2.0, baseline_median / max(0.45, hazard_ratio))
    remaining_median = max(2.0, round(adjusted_total_median - months_pending, 1))
    remaining_low = max(1, round(remaining_median * 0.58))
    remaining_high = max(remaining_low + 3, round(remaining_median * 1.55))

    # Conditional probability of remaining pending > 12 more months
    prob_gt_12m = round(min(0.96, max(0.14, 1.0 - math.exp(-12.0 / max(4.0, remaining_median)))), 2)

    # 3. Transparent Stall Detection Rules + Anomaly Z-score
    stall_flags: List[str] = []
    if non_substantive_streak >= 4:
        stall_flags.append(f"{non_substantive_streak} consecutive non-substantive hearings")
    if days_since_substantive >= 90:
        stall_flags.append(f"No substantive progress in {days_since_substantive} days")
    if adjournment_ratio >= 0.7 and total_hearings >= 4:
        stall_flags.append(f"High adjournment ratio ({int(adjournment_ratio * 100)}%)")
    if case.get("repeated_stage_loop"):
        stall_flags.append(f"Repeated procedural loop at '{case.get('stage', 'Pending')}'")
    if case.get("undertrial_threshold_months") and months_pending >= case["undertrial_threshold_months"]:
        stall_flags.append("Approaching statutory detention review threshold (BNSS S.479 / CrPC 436A) — human check")

    # Anomaly score 0..100
    stall_score = min(
        99,
        int(
            22 * min(1.0, non_substantive_streak / 5.0)
            + 28 * min(1.0, days_since_substantive / 180.0)
            + 25 * adjournment_ratio
            + (15 if case.get("repeated_stage_loop") else 0)
            + (15 if case.get("undertrial_custody") and months_pending >= 24 else 0)
        ),
    )

    if stall_score >= 70 or case.get("undertrial_threshold_months", 999) <= months_pending:
        priority = "Urgent Review"
    elif stall_score >= 42 or len(stall_flags) >= 1:
        priority = "Repeated Delay"
    else:
        priority = "Normal Progress"

    return {
        "remaining_months_low": remaining_low,
        "remaining_months_high": remaining_high,
        "remaining_months_median": remaining_median,
        "prob_pending_gt_12m": prob_gt_12m,
        "hazard_ratio": round(hazard_ratio, 3),
        "stall_score": stall_score,
        "stall_flags": stall_flags,
        "non_substantive_streak": non_substantive_streak,
        "adjournment_ratio": round(adjournment_ratio, 2),
        "priority": priority,
    }
