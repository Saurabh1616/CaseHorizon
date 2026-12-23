"use client";

import React, { useState } from "react";
import { count, date, duration, explainOutcome, outcomeLabel, shortCourt } from "@/lib/format";
import { COURT_PHOTOS } from "@/lib/courtPhotos";
import type { HighCourtDecision, JudgmentData, SupremeCourtJudgment } from "@/types/casehorizon";
import { CourtPhoto, courtSlug } from "./CourtPhoto";
import { Dialog } from "./Dialog";

export type Judgment = HighCourtDecision | SupremeCourtJudgment;
export const isHighCourt = (r: Judgment): r is HighCourtDecision => "cnr" in r;

interface Props {
  item: Judgment;
  data: JudgmentData | null;
  onSelect: (item: Judgment) => void;
  onClose: () => void;
}

function Facts({ rows }: { rows: Array<[string, string]> }) {
  return (
    <dl className="divide-y divide-line border-t border-ink">
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} className="grid gap-x-6 py-2.5 sm:grid-cols-[10rem_1fr]">
            <dt className="text-muted">{label}</dt>
            <dd className="[overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

/** The life of the case, with a mark for every year or decade it was open. */
function Timeline({ item }: { item: HighCourtDecision }) {
  const start = Date.parse(item.registered);
  const span = Date.parse(item.decided) - start;
  const from = new Date(start).getUTCFullYear();
  const to = new Date(item.decided).getUTCFullYear();
  const step = to - from > 15 ? 10 : 1;
  const years = Array.from({ length: to - from }, (_, i) => from + i + 1).filter((y) => y % step === 0);

  return (
    <div>
      <div aria-hidden="true" className="relative h-8">
        <div className="absolute top-2 h-1.5 w-full bg-line" />
        <div className="grow-x absolute top-2 h-1.5 w-full bg-accent [animation-duration:1.6s]" />
        {span > 0 &&
          years.map((y) => {
            const left = ((Date.UTC(y, 0, 1) - start) / span) * 100;
            return (
              <span key={y} className="absolute top-0.5" style={{ left: `${left}%` }}>
                <span className="block h-4 w-px bg-ink" />
                {left > 4 && left < 96 && years.length < 12 && (
                  <span className="absolute top-4 -translate-x-1/2 text-xs text-muted">{y}</span>
                )}
              </span>
            );
          })}
      </div>
      <div className="mt-1 flex justify-between gap-6">
        <p>
          <span className="block text-muted">Registered</span>
          <span className="font-semibold">{date(item.registered)}</span>
        </p>
        <p className="text-right">
          <span className="block text-muted">Decided</span>
          <span className="font-semibold">{date(item.decided)}</span>
        </p>
      </div>
    </div>
  );
}

function HighCourtDetail({ item, data, onSelect }: Omit<Props, "onClose"> & { item: HighCourtDecision }) {
  const [reading, setReading] = useState(false);
  const court = data?.courts.find((c) => c.court === item.court);
  const type = data?.types[item.type];
  const bars: Array<[string, number]> = [["This case", item.months]];
  if (court) bars.push([`Typical in ${shortCourt(item.court)}`, court.median]);
  if (type) bars.push([`Typical ${item.type.toLowerCase()} case`, type.median]);
  const longest = Math.max(...bars.map(([, m]) => m), 0.1);
  const more = data?.high_court.filter((r) => r.court === item.court && r.type === item.type && r.cnr !== item.cnr) ?? [];

  return (
    <>
      <Timeline item={item} />

      <section>
        <h3 className="text-xl font-semibold">How that compares</h3>
        {court && (
          <p className="mt-1 text-lg">
            Slower than {item.slower_than > 0.99 ? "more than 99" : Math.floor(item.slower_than * 100)}% of the {count(court.decisions)} cases this court decided in{" "}
            {data?.year}.
          </p>
        )}
        <ul className="mt-4 space-y-3">
          {bars.map(([label, months], i) => (
            <li key={label} className="grid items-center gap-x-4 sm:grid-cols-[14rem_1fr_6rem]">
              <span>{label}</span>
              <span aria-hidden="true" className="order-last h-3 sm:order-none">
                <span
                  className={`grow-x block h-full ${i === 0 ? "bg-accent" : "bg-accent/35"}`}
                  style={{ width: `${Math.max((months / longest) * 100, 0.5)}%`, animationDelay: `${i * 150}ms` }}
                />
              </span>
              <span className="font-semibold tabular-nums sm:text-right">{duration(months)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className="mb-3 text-xl font-semibold">Case details</h3>
        <Facts
          rows={[
            ["Outcome", item.outcome ? outcomeLabel(item.outcome) : "Not recorded by this court"],
            ["What that means", explainOutcome(item.outcome)],
            [item.judges.length > 1 ? "Judges" : "Judge", item.judges.join(", ")],
            ["Kind of case", item.type],
            ["Case number", item.case_number],
            ["CNR", `${item.cnr} (look this up on eCourts for the full hearing history)`],
          ]}
        />
      </section>

      {item.url && (
        <section>
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => setReading(!reading)} aria-expanded={reading} className="button hidden sm:inline-flex">
              {reading ? "Hide the order" : "Read the order here"}
            </button>
            <a href={item.url} target="_blank" rel="noreferrer" className="link">
              Open the order (PDF)
            </a>
          </div>
          {reading && (
            <iframe src={item.url} title={`Order in ${item.case_number}`} className="mt-4 h-[75dvh] w-full border border-line" />
          )}
        </section>
      )}

      {more.length > 0 && (
        <section>
          <h3 className="text-xl font-semibold">More from {shortCourt(item.court)}</h3>
          <ul className="mt-3 divide-y divide-line border-t border-ink">
            {more.slice(0, 4).map((r) => (
              <li key={r.cnr}>
                <button onClick={() => onSelect(r)} className="group flex w-full justify-between gap-6 py-2.5 text-left">
                  <span className="font-semibold group-hover:text-accent group-hover:underline">{r.case_number}</span>
                  <span className="shrink-0 text-muted">{duration(r.months)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function SupremeCourtDetail({ item, data, onSelect }: Omit<Props, "onClose"> & { item: SupremeCourtJudgment }) {
  const related =
    data?.supreme_court.filter((r) => r.citation !== item.citation && r.sections.some((s) => item.sections.includes(s))) ?? [];

  return (
    <>
      {item.issue && (
        <section>
          <h3 className="text-xl font-semibold">What the court had to decide</h3>
          <p className="mt-2 max-w-3xl text-lg">{item.issue}</p>
        </section>
      )}
      {item.headnote && (
        <section>
          <h3 className="text-xl font-semibold">From the headnote</h3>
          <p className="mt-2 max-w-3xl">{item.headnote}</p>
          <p className="mt-2 text-sm text-muted">Excerpt from the official report. The text may stop or skip mid-sentence.</p>
        </section>
      )}
      <section>
        <h3 className="mb-3 text-xl font-semibold">Case details</h3>
        <Facts
          rows={[
            ["Outcome", item.outcome],
            ["What that means", explainOutcome(item.outcome)],
            ["Decided", date(item.decided)],
            ["Judges", item.judges.join(", ")],
            ["Case number", item.case_number],
            ["Citation", [item.citation, item.reported].filter(Boolean).join(", ")],
            ["Sections", item.sections.join(", ").replaceAll(":", " ").replaceAll("_ACT", " Act")],
          ]}
        />
      </section>
      <a href={item.url} target="_blank" rel="noreferrer" className="link">
        Find the full judgment on Indian Kanoon
      </a>
      {related.length > 0 && (
        <section>
          <h3 className="text-xl font-semibold">Judgments on the same sections</h3>
          <ul className="mt-3 divide-y divide-line border-t border-ink">
            {related.slice(0, 5).map((r) => (
              <li key={r.citation}>
                <button onClick={() => onSelect(r)} className="group flex w-full justify-between gap-6 py-2.5 text-left">
                  <span className="font-semibold group-hover:text-accent group-hover:underline">{r.title}</span>
                  <span className="shrink-0 text-muted">{date(r.decided)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export function JudgmentDetail({ item, data, onSelect, onClose }: Props) {
  const high = isHighCourt(item);
  const court = high ? item.court : "Supreme Court of India";
  const photo = COURT_PHOTOS[courtSlug(court)];

  return (
    <Dialog label={high ? item.case_number : item.title} onClose={onClose}>
      {/* The key restarts the animations when another case is picked. */}
      <article key={high ? item.cnr : item.citation}>
        <div className="relative">
          <CourtPhoto court={court} className="h-44 w-full text-4xl sm:h-64" />
          {photo && (
            <p className="absolute right-0 bottom-0 bg-ink/75 px-2 py-0.5 text-xs text-sheet">
              {photo.shows && `${photo.shows}. `}Photo: {photo.by}, {photo.license}
            </p>
          )}
        </div>
        <div className="space-y-10 p-6 sm:p-8">
          <header>
            <p className="text-muted">{court}</p>
            <h2 className="mt-1 text-3xl leading-tight font-semibold tracking-tight text-balance [overflow-wrap:anywhere] sm:text-4xl">
              {high ? `${item.case_number} took ${duration(item.months).toLowerCase()}` : item.title}
            </h2>
          </header>
          {high ? (
            <HighCourtDetail item={item} data={data} onSelect={onSelect} />
          ) : (
            <SupremeCourtDetail item={item} data={data} onSelect={onSelect} />
          )}
        </div>
      </article>
    </Dialog>
  );
}
