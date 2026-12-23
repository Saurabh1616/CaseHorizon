"use client";

import React, { useMemo, useState } from "react";
import AnimatedContent from "@/components/react-bits/AnimatedContent";
import { CaseRecord } from "@/types/casehorizon";
import { duration } from "@/lib/format";
import { triageCsvCases } from "@/lib/legalEngine";

interface Props {
  cases: CaseRecord[];
  onSelectCase: (c: CaseRecord) => void;
}

// Quotes the field and stops spreadsheets running uploaded text as a formula.
const csvCell = (value: string) =>
  `"${value.replace(/^(?=[=+\-@])/, "'").replace(/"/g, '""')}"`;

const SAMPLE_CSV = `case_number,court,sections,months_pending,consecutive_adjournments
SC/489/2021,Delhi Special CBI,u/s 420 IPC r/w 120B IPC,64,5
Sessions 912/2020,Bombay Sessions,Indian Penal Code 1860 S-392/397,81,6
Crl. Misc 8812/2024,Gujarat HC,BNS 318 / IPC 420,27,1
GR 1408/2019,Calcutta Sessions,420/406/120B I.P.C.,90,5`;

export function CaseworkerTriage({ cases, onSelectCase }: Props) {
  const [csvInput, setCsvInput] = useState(SAMPLE_CSV);

  const triageRows = useMemo(() => triageCsvCases(csvInput), [csvInput]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setCsvInput(reader.result);
    };
    reader.readAsText(file);
    e.target.value = ""; // lets the same file be picked again
  };

  const downloadDigest = (format: "md" | "csv") => {
    let content = "";
    let mime = "text/plain;charset=utf-8";
    let filename = `casehorizon-triage.${format}`;

    if (format === "md") {
      const lines = [
        "# CaseHorizon triage digest",
        `Generated: ${new Date().toISOString()}`,
        "",
        ...triageRows.map(
          (r) =>
            `- **${r.caseNumber}** (${r.court}) | Sections: ${r.normalized.join(", ")} | Priority: ${r.priority} | Score: ${r.stallScore}/100`
        ),
      ];
      content = lines.join("\n");
      mime = "text/markdown;charset=utf-8";
    } else {
      const header = "case_number,court,normalized_sections,months_pending,stall_score,priority,est_remaining";
      const body = triageRows.map(
        (r) =>
          `${csvCell(r.caseNumber)},${csvCell(r.court)},${csvCell(r.normalized.join(" | "))},${r.monthsPending},${r.stallScore},"${r.priority}","${r.estimatedRange}"`
      );
      content = [header, ...body].join("\n");
      mime = "text/csv;charset=utf-8";
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-16">
      <AnimatedContent distance={16}>
        <h2 className="title">Find the cases that have stalled</h2>
        <p className="mt-2 max-w-2xl text-lg text-muted">
          Paste or upload your caseload. Cases are ranked by how long they have been pending and how often they were
          adjourned. Nothing leaves your browser.
        </p>
        <label htmlFor="csv" className="mt-6 block font-semibold">
          Case number, court, sections, months pending, adjournments in a row
        </label>
        <textarea id="csv" rows={6} value={csvInput} onChange={(e) => setCsvInput(e.target.value)} className="field mt-1.5" />
        <div className="mt-3 flex flex-wrap gap-3">
          <label className="button cursor-pointer focus-within:outline-2 focus-within:outline-accent">
            Upload CSV
            <input type="file" accept=".csv,.txt" onChange={handleFileUpload} className="sr-only" />
          </label>
          <button onClick={() => downloadDigest("csv")} disabled={triageRows.length === 0} className="button">
            Download CSV
          </button>
          <button onClick={() => downloadDigest("md")} disabled={triageRows.length === 0} className="button">
            Download summary
          </button>
        </div>

        {triageRows.length === 0 ? (
          <p className="mt-8 border-t border-ink pt-4 text-muted">Add at least one case to see the ranking.</p>
        ) : (
          <div className="mt-8 overflow-x-auto" tabIndex={0} role="region" aria-label="Ranked cases">
            <table className="w-full min-w-[44rem] border-t border-ink text-left">
              <thead>
                <tr className="text-sm text-muted">
                  {["Case", "Court", "Sections", "Pending", "Stall score", "Est. remaining", "Priority"].map((h) => (
                    <th key={h} className="py-2 pr-4 font-normal">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {triageRows.map((row, i) => (
                  <tr key={i} className="border-t border-line align-top">
                    <th scope="row" className="py-2.5 pr-4 font-semibold">
                      {row.caseNumber}
                    </th>
                    <td className="py-2.5 pr-4">{row.court}</td>
                    <td className="py-2.5 pr-4 text-muted">{row.normalized.join(", ").replaceAll(":", " ")}</td>
                    <td className="py-2.5 pr-4 tabular-nums">{duration(row.monthsPending)}</td>
                    <td className="py-2.5 pr-4 tabular-nums">{row.stallScore}</td>
                    <td className="py-2.5 pr-4 tabular-nums">{row.estimatedRange}</td>
                    <td className={`py-2.5 font-semibold ${row.priority === "Urgent Review" ? "text-late" : ""}`}>
                      {row.priority}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AnimatedContent>

      <AnimatedContent distance={16}>
        <h2 className="title">Sample case files</h2>
        <p className="mt-2 max-w-2xl text-lg text-muted">
          Invented cases that show how a hearing history is read and scored. They are not real matters.
        </p>
        <ul className="mt-6 divide-y divide-line border-t border-ink">
          {cases.map((c) => (
            <li key={c.id}>
              <button
                onClick={() => onSelectCase(c)}
                className="group grid w-full gap-x-8 gap-y-0.5 py-3 text-left sm:grid-cols-[1fr_9rem_9rem]"
              >
                <span className="font-semibold group-hover:text-accent group-hover:underline">{c.title}</span>
                <span className="text-muted">Pending {duration(c.months_pending)}</span>
                <span className={c.intelligence.priority === "Urgent Review" ? "text-late" : "text-muted"}>
                  {c.intelligence.priority}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </AnimatedContent>
    </div>
  );
}
