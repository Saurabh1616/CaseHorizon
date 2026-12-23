import unittest

from normalizer import classify_hearing_purpose, normalize_legal_sections
from order_extractor import extract_order_events
from survival_model import evaluate_case_intelligence
from sync_live_intelligence import categorize, group_stories, merge_media, parse_feed
from sync_judgments import case_type, keep_latest, parse_high_court, people


class TestCaseHorizonPipeline(unittest.TestCase):
    def test_section_normalization(self):
        out = normalize_legal_sections("u/s 420 IPC, 420 I.P.C., Indian Penal Code 1860 S-120B")
        canon = {item["canonical"] for item in out}
        self.assertIn("IPC:420", canon)
        self.assertIn("IPC:120B", canon)

    def test_bns_and_bnss_are_distinct(self):
        for raw, expected in [
            ("BNSS 35", "BNSS:35"),
            ("479 B.N.S.S.", "BNSS:479"),
            ("BNS s. 318", "BNS:318"),
            ("B.N.S. 318", "BNS:318"),
        ]:
            self.assertEqual([i["canonical"] for i in normalize_legal_sections(raw)], [expected])

    def test_order_extraction(self):
        res = extract_order_events("Accused absent, NBW issued, put up on 12.03.")
        self.assertTrue(res["accused_absent"])
        self.assertTrue(res["nbw_issued"])
        self.assertEqual(res["next_hearing_date"], "12.03")
        self.assertEqual(res["event_category"], "procedural order")
        self.assertTrue(res["needs_human_review"])

    def test_judgment_parsing(self):
        raw = (
            "<font size='3'>Crl.L.P./28/2025 of State Vs Someone</button></font>"
            "<span> CNR :</span><font color='green'> TRHC01</font>"
            "<span> Date of registration :</span><font color='green'> 28-10-2025</font>"
            "<span> Decision Date :</span><font color='green'> 06-01-2026</font>"
            "<span> Disposal Nature :</span><font color='green'> Allowed</font>"
        )
        item = {"raw_html": raw, "court_name": "High Court of Tripura", "pdf_link": "a/b.pdf"}
        cnr, row = parse_high_court(item, "year=2026/x/y", 2026)
        self.assertEqual((cnr, row["case_number"], row["type"]), ("TRHC01", "Crl.L.P./28/2025", "Criminal"))
        self.assertEqual(row["months"], 2.3)
        self.assertNotIn("Someone", str(row))  # party names must never be published
        self.assertIsNone(parse_high_court(item, "", 2025))
        item["raw_html"] = raw.replace("28-10-2025", "01-01-1970")  # placeholder date
        self.assertIsNone(parse_high_court(item, "", 2026))

        item["raw_html"] = raw.replace("28-10-2025", "28-10-1995")  # contradicts the case number
        self.assertIsNone(parse_high_court(item, "", 2026))

    def test_news_categories(self):
        for title, expected in [
            ("SC grants bail in PMLA case", "Supreme Court"),
            ("Kerala HC upholds order", "High Courts"),
            ("NCLT admits plea", "Other courts"),
            ("Two arrested for robbery in Pune", "Crime"),
            ("Monsoon arrives in Kerala", None),
            ("UK widow loses rent tribunal case", None),
            ("Bullet train trial runs begin", None),
            ("High Court clerk recruitment opens", None),
        ]:
            self.assertEqual(categorize(title), expected, title)

    def test_story_grouping(self):
        titles = [
            ("A", "Chinakuri mine blast: owner arrested"),
            ("B", "Asansol Chinakuri mine blast probe widens"),
            ("C", "HC questions Chinakuri mine firm after blast"),
            ("A", "Balaji telefilms firing accused remanded"),
            ("A", "Balaji telefilms firing: one more arrested"),
            ("D", "Chinakuri mine blast and more: weekly digest"),
            ("D", "Mosquito repellent camera sale restrained"),
        ]
        groups = group_stories([{"source": s, "title": t} for s, t in titles])
        self.assertEqual([[m["source"] for m in g] for g in groups], [["A", "B", "C"]])  # one publisher is not a big story

    def test_feed_images_and_merge(self):
        raw = b"""<rss xmlns:media="http://search.yahoo.com/mrss/"><channel><item><title>HC order</title>
        <link>https://x.in/1</link><media:content url="http://x.in/a.jpg"/></item><item><title>HC bad link</title>
        <link>javascript:alert(1)</link></item></channel></rss>"""
        items = parse_feed("X", raw, False)
        self.assertEqual([i["image"] for i in items], ["https://x.in/a.jpg"])
        first_seen = {**items[0], "image": "", "published_at": items[0]["published_at"][:-6]}
        merged = merge_media(items, [first_seen])
        self.assertEqual(len(merged), 1)
        self.assertEqual((merged[0]["image"], merged[0]["published_at"]), ("https://x.in/a.jpg", first_seen["published_at"]))
        self.assertEqual(merge_media([], [{**items[0], "published_at": "2020-01-01"}]), [])
        self.assertEqual(parse_feed("X", None, False), [])

    def test_latest_order_wins(self):
        found = {}
        for day in ("2026-03-01", "2026-05-01", "2026-04-01"):
            keep_latest(found, "X", {"decided": day})
        self.assertEqual(found["X"]["decided"], "2026-05-01")

    def test_judge_names(self):
        raw = "<strong>Judge : HON&#039;BLE JUSTICE DR. T. AMARNATH GOUD,HON\'BLE MR. JUSTICE S. DATTA</strong>"
        self.assertEqual(people(raw, "Judge"), ["T. Amarnath Goud", "S. Datta"])
        self.assertEqual(people("<strong>Coram : B.V. NAGARATHNA<sup x>*</sup>, R MAHADEVAN</strong>", "Coram"),
                         ["B.V. Nagarathna", "R Mahadevan"])
        self.assertEqual(people("<strong>Judge : HONOURABLE MR.JUSTICE SANJEEV J.THAKER</strong>", "Judge"),
                         ["Sanjeev J.Thaker"])

    def test_case_type(self):
        for number, expected in [
            ("WP(C)/49/2025", "Writ"),
            ("ABA/1/2026", "Bail"),
            ("CRL.A/3/2020", "Criminal"),
            ("CRP/9/2024", "Civil and other"),
            ("RFA/9/2024", "Civil and other"),
        ]:
            self.assertEqual(case_type(number), expected, number)

    def test_stall_detection(self):
        sample_case = {
            "court_tier": "District / Sessions",
            "category": "Criminal",
            "months_pending": 66,
            "days_since_substantive": 210,
            "undertrial_custody": True,
            "undertrial_threshold_months": 60,
            "repeated_stage_loop": True,
            "hearings": [
                {"substantive": False},
                {"substantive": False},
                {"substantive": False},
                {"substantive": False},
                {"substantive": False},
            ],
        }
        intel = evaluate_case_intelligence(sample_case)
        self.assertEqual(intel["priority"], "Urgent Review")
        self.assertGreaterEqual(intel["stall_score"], 70)
        self.assertGreaterEqual(len(intel["stall_flags"]), 3)

    def test_hearing_purpose_classifier(self):
        sub = classify_hearing_purpose("PW-3 witness cross-examination")
        non_sub = classify_hearing_purpose("Awaiting FSL report")
        self.assertTrue(sub["substantive"])
        self.assertFalse(non_sub["substantive"])


if __name__ == "__main__":
    unittest.main()
