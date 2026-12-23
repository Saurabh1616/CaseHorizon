"use client";

import React, { useState } from "react";
import AnimatedContent from "@/components/react-bits/AnimatedContent";
import { count, duration, shortCourt } from "@/lib/format";
import { CourtPhoto } from "./CourtPhoto";
import type { JudgmentFigures } from "@/types/casehorizon";

const COLORS = ["#2458dc", "#a63a1e", "#1f7a5c", "#8a6100"];
const W = 760;
const H = 320;
const PAD = { left: 66, right: 12, top: 12, bottom: 36 };

export function CourtTimelines({ figures }: { figures: JudgmentFigures }) {
  const [month, setMonth] = useState(24);
  const series = Object.entries(figures.curves);
  const last = series[0][1][series[0][1].length - 1].month;
  const x = (m: number) => PAD.left + (m / last) * (W - PAD.left - PAD.right);
  const y = (s: number) => PAD.top + (1 - s) * (H - PAD.top - PAD.bottom);
  const scale = Math.max(...figures.courts.filter((c) => !c.sparse).map((c) => c.q3)) * 1.02;

  return (
    <div className="space-y-16">
      <AnimatedContent distance={16}>
        <h2 className="title">The wait depends on the court</h2>
        <p className="mt-2 max-w-2xl text-lg text-muted">
          Time from registration to decision for cases decided in {figures.year}. Half were quicker than the median, half slower.
          <span className="hidden sm:inline"> The bar covers the middle half of cases; the mark is the median.</span>
        </p>
        <table className="mt-6 w-full border-t border-ink">
          <thead>
            <tr className="text-left text-sm text-muted">
              <th className="py-2 pr-4 font-normal">Court</th>
              <th className="hidden w-1/2 font-normal sm:table-cell">Registration to decision</th>
              <th className="py-2 pl-4 text-right font-normal">Median</th>
              <th className="hidden py-2 pl-4 text-right font-normal md:table-cell">Over 5 years</th>
              <th className="py-2 pl-4 text-right font-normal">Decisions</th>
            </tr>
          </thead>
          <tbody>
            {figures.courts.map((c) => (
              <tr key={c.court} className="border-t border-line">
                <th scope="row" className="py-2 pr-4 text-left font-semibold">
                  <span className="flex items-center gap-3">
                    <CourtPhoto court={c.court} className="h-9 w-14 shrink-0 rounded-sm text-[0px]" />
                    <span>
                  {shortCourt(c.court)}
                  {c.sparse && <span className="block text-sm font-normal text-muted">Few records, not comparable</span>}
                    </span>
                  </span>
                </th>
                <td className="hidden sm:table-cell">
                  {!c.sparse && (
                  <div aria-hidden="true" className="relative h-5">
                    <div
                      className="grow-x absolute top-1.5 h-2 bg-accent/25"
                      style={{ left: `${(c.q1 / scale) * 100}%`, width: `${((c.q3 - c.q1) / scale) * 100}%` }}
                    />
                    <div className="absolute top-0 h-5 w-1 bg-accent" style={{ left: `${(c.median / scale) * 100}%` }} />
                  </div>
                  )}
                </td>
                <td className="py-2 pl-4 text-right whitespace-nowrap tabular-nums">{duration(c.median)}</td>
                <td className="hidden py-2 pl-4 text-right tabular-nums md:table-cell">
                  {(c.over_five_years * 100).toFixed(1)}%
                </td>
                <td className="py-2 pl-4 text-right text-muted tabular-nums">{count(c.decisions)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </AnimatedContent>

      <AnimatedContent distance={16}>
        <h2 className="title">Bail is quick. Civil cases wait longest.</h2>
        <p className="mt-2 max-w-2xl text-lg text-muted">
          Share of cases still undecided after a given time. Case types come from the prefix each court uses in its case numbers,
          so the grouping is approximate.
        </p>
        <div className="mt-6 grid gap-8 border-t border-ink pt-6 lg:grid-cols-[1fr_16rem]">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" aria-hidden="true">
            {[0, 0.25, 0.5, 0.75, 1].map((s) => (
              <g key={s}>
                <line x1={PAD.left} x2={W - PAD.right} y1={y(s)} y2={y(s)} className="stroke-line" />
                <text x={PAD.left - 8} y={y(s) + 5} textAnchor="end" className="fill-muted text-[26px] sm:text-[14px]">
                  {s * 100}%
                </text>
              </g>
            ))}
            {[0, 24, 48, 72, 96, 120].map((m) => (
              <text key={m} x={x(m)} y={H - 8} textAnchor={m === last ? "end" : "middle"} className="fill-muted text-[26px] sm:text-[14px]">
                {m / 12} yr
              </text>
            ))}
            <line x1={x(month)} x2={x(month)} y1={PAD.top} y2={H - PAD.bottom} className="stroke-ink/50" />
            {series.map(([name, points], i) => (
              <g key={name}>
                <polyline
                  points={points.map((p) => `${x(p.month)},${y(p.share)}`).join(" ")}
                  fill="none"
                  pathLength={1}
                  className="draw-line"
                  stroke={COLORS[i]}
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                />
                <circle cx={x(month)} cy={y(points.find((p) => p.month === month)!.share)} r={5} fill={COLORS[i]} />
              </g>
            ))}
            {series[0][1].map((p) => (
              <rect
                key={p.month}
                x={x(p.month) - (x(6) - x(0)) / 2}
                y={0}
                width={x(6) - x(0)}
                height={H}
                fill="transparent"
                onPointerEnter={() => setMonth(p.month)}
              />
            ))}
          </svg>
          <div>
            <label className="block">
              <span className="font-semibold">After {duration(month)}</span>
              <input
                type="range"
                min={0}
                max={last}
                step={6}
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                aria-valuetext={duration(month)}
                className="mt-2 w-full accent-accent"
              />
            </label>
            <dl className="mt-3 divide-y divide-line" aria-live="polite">
              {series.map(([name, points], i) => (
                <div key={name} className="flex items-center gap-2.5 py-2">
                  <span aria-hidden="true" className="h-1 w-5" style={{ background: COLORS[i] }} />
                  <dt className="flex-1">{name}</dt>
                  <dd className="font-semibold tabular-nums">
                    {(points.find((p) => p.month === month)!.share * 100).toFixed(1)}%
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </AnimatedContent>

      <p className="max-w-2xl text-muted">
        Cases still pending aren&apos;t in the archive, so these figures understate how long people wait. Coverage also varies:
        some courts publish far fewer orders than others. Delhi and Allahabad don&apos;t record outcomes, so some of their entries may
        be interim orders, which would make them look faster.
      </p>
    </div>
  );
}
