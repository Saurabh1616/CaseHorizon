"use client";

import React from "react";
import { Dialog } from "./Dialog";
import { date, duration } from "@/lib/format";
import type { CaseRecord } from "@/types/casehorizon";

interface Props {
  item: CaseRecord;
  onClose: () => void;
}

export function CaseDetailModal({ item, onClose }: Props) {
  const { intelligence } = item;
  const facts: Array<[string, string]> = [
    ["Pending", duration(item.months_pending)],
    ["Estimated remaining", `${intelligence.remaining_months_low} to ${intelligence.remaining_months_high} months`],
    ["Stall score", `${intelligence.stall_score} of 100`],
    ["Stage", item.stage],
  ];

  return (
    <Dialog label={item.title} onClose={onClose}>
        <div className="border-b border-line px-6 py-5 pr-28">
          <p className="font-semibold text-late">Sample case, not a real matter</p>
          <h2 className="mt-1 text-2xl leading-tight font-semibold tracking-tight">{item.title}</h2>
        </div>

        <div className="space-y-8 p-6">
          <p className="text-lg">{item.summary}</p>

          <dl className="grid gap-x-10 gap-y-4 border-t border-ink pt-4 sm:grid-cols-2">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-muted">{label}</dt>
                <dd className="text-lg font-semibold">{value}</dd>
              </div>
            ))}
          </dl>

          {intelligence.stall_flags.length > 0 && (
            <section>
              <h3 className="text-lg font-semibold">Why it was flagged</h3>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {intelligence.stall_flags.map((flag) => (
                  <li key={flag}>{flag}</li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h3 className="text-lg font-semibold">Sections</h3>
            <p className="mt-1">
              {item.normalized_sections
                .map((s) => s.canonical.replace(":", " ") + (s.equivalent ? ` (now ${s.equivalent.replace(":", " ")})` : ""))
                .join(", ")
                .replaceAll("_ACT", " Act") || item.raw_sections}
            </p>
          </section>

          <section>
            <h3 className="text-lg font-semibold">Hearings</h3>
            <ol className="mt-2 divide-y divide-line border-t border-line">
              {item.hearings.map((h) => (
                <li key={h.date + h.purpose} className="grid gap-x-6 py-3 sm:grid-cols-[8rem_1fr]">
                  <div>
                    <p className="tabular-nums">{date(h.date)}</p>
                    <p className={h.substantive ? "text-accent" : "text-late"}>{h.substantive ? "Progress" : "No progress"}</p>
                  </div>
                  <div>
                    <p className="font-semibold">{h.purpose}</p>
                    <p className="text-muted">{h.order_text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>
    </Dialog>
  );
}
