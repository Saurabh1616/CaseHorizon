"use client";

import React, { useMemo, useRef, useState } from "react";
import AnimatedContent from "@/components/react-bits/AnimatedContent";
import { count, date, duration, outcomeLabel, shortCourt } from "@/lib/format";
import type { JudgmentData, JudgmentFigures } from "@/types/casehorizon";
import { COURT_PHOTOS } from "@/lib/courtPhotos";
import { CourtPhoto, courtSlug } from "./CourtPhoto";
import type { Judgment } from "./JudgmentDetail";

const PAGE = 25;

interface Props {
  figures: JudgmentFigures;
  data: JudgmentData | null;
  failed: boolean;
  onRetry: () => void;
  onSelect: (item: Judgment) => void;
}

export function Judgments({ figures, data, failed, onRetry, onSelect }: Props) {
  const [source, setSource] = useState<"high" | "supreme">("high");
  const [court, setCourt] = useState("All");
  const [type, setType] = useState("All");
  const [sort, setSort] = useState<"each" | "longest" | "recent">("each");
  const [query, setQuery] = useState("");
  const gallery = useRef<HTMLUListElement>(null);
  const [shown, setShown] = useState(PAGE);

  // Any change to the filters starts the list from the top again.
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setShown(PAGE);
    };

  const q = query.trim().toLowerCase();

  // Position of each case among the longest in its own court.
  const rank = useMemo(() => {
    const seen: Record<string, number> = {};
    const byLength = [...(data?.high_court ?? [])].sort((a, b) => b.months - a.months);
    return new Map(byLength.map((r) => [r.cnr, (seen[r.court] = (seen[r.court] ?? 0) + 1)]));
  }, [data]);

  const high = useMemo(
    () =>
      (data?.high_court ?? [])
        .filter(
          (r) =>
            (court === "All" || r.court === court) &&
            (type === "All" || r.type === type) &&
            (!q || `${r.case_number} ${r.cnr} ${r.court} ${r.outcome} ${r.judges.join(" ")}`.toLowerCase().includes(q))
        )
        .sort((a, b) =>
          sort === "recent"
            ? b.decided.localeCompare(a.decided)
            : (sort === "each" ? rank.get(a.cnr)! - rank.get(b.cnr)! : 0) || b.months - a.months
        ),
    [data, court, type, sort, q, rank]
  );

  const supreme = useMemo(
    () =>
      (data?.supreme_court ?? []).filter(
        (r) =>
          !q ||
          `${r.title} ${r.citation} ${r.case_number} ${r.issue} ${r.outcome} ${r.judges.join(" ")} ${r.sections.join(" ")}`
            .toLowerCase()
            .includes(q)
      ),
    [data, q]
  );

  const total = source === "high" ? high.length : supreme.length;
  const longest = high.reduce((max, r) => Math.max(max, r.months), 1);

  return (
    <section aria-label="Judgments">
      {source === "high" && (
        <div className="mb-14">
          <div className="mb-4 flex items-end justify-between gap-4">
            <h2 className="title">Pick a court</h2>
            <div className="hidden gap-2 sm:flex">
              {([["Previous", -1, "←"], ["Next", 1, "→"]] as const).map(([label, direction, arrow]) => (
                <button
                  key={label}
                  aria-label={`${label} courts`}
                  onClick={() => gallery.current?.scrollBy({ left: direction * gallery.current.clientWidth * 0.8, behavior: "smooth" })}
                  className="button"
                >
                  {arrow}
                </button>
              ))}
            </div>
          </div>
          <ul
            ref={gallery}
            aria-label="Filter by court"
            className="-mx-5 flex snap-x scroll-px-5 gap-4 overflow-x-auto px-5 py-2 sm:-mx-8 sm:scroll-px-8 sm:px-8"
          >
            {figures.courts.map((c) => {
              const active = court === c.court;
              return (
                <li key={c.court} className="w-44 shrink-0 snap-start sm:w-52">
                  <button
                    onClick={() => change(setCourt)(active ? "All" : c.court)}
                    aria-pressed={active}
                    className="group block w-full text-left"
                  >
                    <span
                      className={`block overflow-hidden rounded-md outline-3 outline-offset-2 ${active ? "outline-accent" : "outline-transparent"}`}
                    >
                      <CourtPhoto
                        court={c.court}
                        className="aspect-4/3 w-full text-2xl transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none"
                      />
                    </span>
                    <span className={`mt-2 block text-lg leading-tight font-semibold group-hover:text-accent ${active ? "text-accent" : ""}`}>
                      {shortCourt(c.court)}
                    </span>
                    {COURT_PHOTOS[courtSlug(c.court)]?.shows && (
                      <span className="block text-sm text-muted">Pictured: {COURT_PHOTOS[courtSlug(c.court)].shows}</span>
                    )}
                    <span className="block text-muted">
                      {c.sparse ? "Few records" : `Typical wait ${duration(c.median).toLowerCase()}`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 border-b border-ink pb-4">
        <div className="flex gap-6 text-lg">
          {(
            [
              ["high", "High Courts"],
              ["supreme", "Supreme Court"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => change(setSource)(id)}
              aria-pressed={source === id}
              className={`py-1 font-semibold ${
                source === id ? "text-ink underline decoration-accent decoration-2 underline-offset-8" : "text-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex w-full flex-wrap gap-2 md:w-auto">
          {source === "high" && (
            <>
              <select
                aria-label="Court"
                value={court}
                onChange={(e) => change(setCourt)(e.target.value)}
                className="field md:w-auto"
              >
                <option value="All">All courts</option>
                {figures.courts.map((c) => (
                  <option key={c.court} value={c.court}>
                    {shortCourt(c.court)}
                  </option>
                ))}
              </select>
              <select
                aria-label="Case type"
                value={type}
                onChange={(e) => change(setType)(e.target.value)}
                className="field flex-1 md:w-auto"
              >
                <option value="All">All types</option>
                {Object.keys(figures.types).map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              <select
                aria-label="Order"
                value={sort}
                onChange={(e) => change(setSort)(e.target.value as typeof sort)}
                className="field flex-1 md:w-auto"
              >
                <option value="each">Longest in each court</option>
                <option value="longest">Longest first</option>
                <option value="recent">Newest first</option>
              </select>
            </>
          )}
          <input
            type="search"
            aria-label="Search judgments"
            value={query}
            onChange={(e) => change(setQuery)(e.target.value)}
            placeholder={source === "high" ? "Case number, judge or CNR" : "Party, issue or section"}
            className="field md:w-64"
          />
        </div>
      </div>

      <div>
          {!data && !failed && (
            <p role="status" className="py-12 text-muted">
              Loading judgments…
            </p>
          )}
          {!data && failed && (
            <p role="alert" className="py-12">
              The judgments didn&apos;t load.{" "}
              <button onClick={onRetry} className="link">
                Try again
              </button>
            </p>
          )}
          {data && total === 0 && <p className="py-12 text-muted">Nothing matches. Try a broader search or another court.</p>}

          {source === "high" ? (
            <ul className="divide-y divide-line">
              {high.slice(0, shown).map((r) => (
                <li key={r.cnr}>
                  <button
                    onClick={() => onSelect(r)}
                    className="group grid w-full grid-cols-[5rem_1fr] items-center gap-x-5 gap-y-2 py-4 text-left sm:grid-cols-[7rem_12rem_1fr_auto] sm:gap-x-7"
                  >
                    <span className="row-span-2 overflow-hidden rounded-md sm:row-span-1">
                      <CourtPhoto
                        court={r.court}
                        className="aspect-4/3 w-full text-sm transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none"
                      />
                    </span>
                    <span>
                      <span className="block text-xl font-semibold tabular-nums">{duration(r.months)}</span>
                      <span aria-hidden="true" className="mt-1.5 block h-1.5 max-w-44 bg-line">
                        <span className="grow-x block h-full bg-accent" style={{ width: `${(r.months / longest) * 100}%` }} />
                      </span>
                    </span>
                    <span className="min-w-0">
                      <span className="block text-lg font-semibold [overflow-wrap:anywhere] group-hover:text-accent">
                        {r.case_number} <span className="font-normal text-muted">{shortCourt(r.court)}</span>
                      </span>
                      <span className="block text-muted">
                        {date(r.registered)} to {date(r.decided)}
                      </span>
                      <span className="block text-muted">{outcomeLabel(r.outcome) || "Outcome not recorded"}</span>
                    </span>
                    <span className="link col-start-2 sm:col-start-auto">See the case</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="divide-y divide-line">
              {supreme.slice(0, shown).map((r) => (
                <li key={r.citation}>
                  <AnimatedContent distance={12} duration={0.4}>
                    <button
                      onClick={() => onSelect(r)}
                      className="group grid w-full gap-x-12 gap-y-2 py-6 text-left md:grid-cols-[11rem_1fr]"
                    >
                      <span className="text-muted">
                        <span className="block">{date(r.decided)}</span>
                        <span className="block">{r.citation}</span>
                        <span className="block">{r.bench}</span>
                      </span>
                      <span className="max-w-3xl min-w-0">
                        <span className="block text-xl leading-snug font-semibold group-hover:text-accent">{r.title}</span>
                        <span className="mt-1.5 line-clamp-3">{r.issue || r.headnote}</span>
                        <span className="mt-1.5 block text-muted">
                          {[r.outcome, r.sections.join(", ").replaceAll(":", " ").replaceAll("_ACT", " Act")].filter(Boolean).join(" · ")}
                        </span>
                        <span className="link mt-1.5 inline-block">See the case</span>
                      </span>
                    </button>
                  </AnimatedContent>
                </li>
              ))}
            </ul>
          )}

          {total > shown && (
            <div className="flex flex-wrap items-center gap-4 border-t border-line pt-5">
              <button onClick={() => setShown(shown + PAGE)} className="button">
                Show {Math.min(PAGE, total - shown)} more
              </button>
              <p className="text-muted">
                {shown} of {count(total)}
              </p>
            </div>
          )}
          {data && source === "high" && (
            <p className="mt-6 max-w-2xl text-sm text-muted">
              This list holds the 40 newest and 40 longest-running decisions from each court. The waits by court use every
              decision. Party names are left out.
            </p>
          )}
      </div>
    </section>
  );
}
