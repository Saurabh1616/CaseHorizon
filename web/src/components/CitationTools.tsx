"use client";

import React, { useMemo, useState } from "react";
import AnimatedContent from "@/components/react-bits/AnimatedContent";
import { extractOrderEventsClient, normalizeLegalSectionsClient } from "@/lib/legalEngine";

const SECTION_EXAMPLES = [
  "u/s 420 IPC, 420 I.P.C., Indian Penal Code 1860 S-420",
  "Sec. 302/34 IPC r/w 120B I.P.C.",
  "BNS 318, PMLA 3, IT Act 66D",
];
const ORDER_EXAMPLES = [
  "Accused absent, NBW issued, put up on 12.03.",
  "PW-4 witness examined and cross-examined; listed on 19.04.2027.",
  "Awaiting FSL status report; time sought by State; put up on 08.05.2027.",
];

function Examples({ items, onPick }: { items: string[]; onPick: (text: string) => void }) {
  return (
    <div className="mt-3">
      <p className="text-sm text-muted">Examples</p>
      <ul>
        {items.map((text) => (
          <li key={text}>
            <button onClick={() => onPick(text)} className="py-0.5 text-left text-accent hover:underline">
              {text}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CitationTools() {
  const [rawSections, setRawSections] = useState(
    "u/s 420 IPC, 420 I.P.C., Indian Penal Code 1860 S-120B/406, BNS 318, PMLA 3"
  );
  const [orderText, setOrderText] = useState("Accused absent, NBW issued, awaiting FSL report, put up on 12.03.2027.");

  const sections = useMemo(() => normalizeLegalSectionsClient(rawSections), [rawSections]);
  const order = useMemo(() => extractOrderEventsClient(orderText), [orderText]);

  const findings: Array<[string, string]> = [
    ["Accused absent", order.accused_absent ? "Yes" : "No"],
    ["Non-bailable warrant issued", order.nbw_issued ? "Yes" : "No"],
    ["Awaiting a report", order.awaiting_report ? "Yes" : "No"],
    ["Evidence recorded", order.evidence_recorded ? "Yes" : "No"],
    ["Bail", order.bail_granted ? "Granted" : order.bail_rejected ? "Refused" : "Not mentioned"],
    ["Next hearing", order.next_hearing_date],
    ["Kind of order", order.event_category],
  ];

  return (
    <div className="grid gap-x-16 gap-y-14 lg:grid-cols-2">
      <AnimatedContent distance={16}>
        <h2 className="title">Clean up section citations</h2>
        <p className="mt-2 text-lg text-muted">Turns mixed citations into one format and matches old IPC sections to the BNS.</p>
        <label htmlFor="raw-sections" className="mt-6 block font-semibold">
          Citations
        </label>
        <textarea
          id="raw-sections"
          rows={3}
          value={rawSections}
          onChange={(e) => setRawSections(e.target.value)}
          className="field mt-1.5"
        />
        <Examples items={SECTION_EXAMPLES} onPick={setRawSections} />
        {sections.length === 0 ? (
          <p className="mt-6 border-t border-ink pt-4 text-muted">No sections found.</p>
        ) : (
          <table className="mt-6 w-full border-t border-ink text-left">
            <thead>
              <tr className="text-sm text-muted">
                <th className="py-2 font-normal">Section</th>
                <th className="py-2 font-normal">Equivalent</th>
                <th className="py-2 font-normal">Offence</th>
              </tr>
            </thead>
            <tbody>
              {sections.map((s) => (
                <tr key={s.canonical} className="border-t border-line align-top">
                  <td className="py-2 pr-4 font-semibold">{s.canonical.replace(":", " ").replace("_ACT", " Act")}</td>
                  <td className="py-2 pr-4">{s.equivalent.replace(":", " ") || "None listed"}</td>
                  <td className="py-2 text-muted">{s.description === s.canonical ? "" : s.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </AnimatedContent>

      <AnimatedContent distance={16}>
        <h2 className="title">Read a daily order</h2>
        <p className="mt-2 text-lg text-muted">Pulls out what happened at a hearing and when the case is next listed.</p>
        <label htmlFor="order-text" className="mt-6 block font-semibold">
          Order text
        </label>
        <textarea
          id="order-text"
          rows={3}
          value={orderText}
          onChange={(e) => setOrderText(e.target.value)}
          className="field mt-1.5"
        />
        <Examples items={ORDER_EXAMPLES} onPick={setOrderText} />
        <dl className="mt-6 divide-y divide-line border-t border-ink">
          {findings.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-6 py-2">
              <dt className="text-muted">{label}</dt>
              <dd className="text-right font-semibold first-letter:uppercase">{value}</dd>
            </div>
          ))}
        </dl>
        {order.needs_human_review && (
          <p className="mt-3 text-late">Check this one against the original order. It is unclear or has serious consequences.</p>
        )}
      </AnimatedContent>
    </div>
  );
}
