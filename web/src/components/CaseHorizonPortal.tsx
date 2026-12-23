"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import AnimatedContent from "@/components/react-bits/AnimatedContent";
import BlurText from "@/components/react-bits/BlurText";
import SplitText from "@/components/react-bits/SplitText";
import { ago, asset, count, date, duration, shortCourt } from "@/lib/format";
import { COURT_PHOTOS } from "@/lib/courtPhotos";
import type {
  CaseRecord,
  HighCourtDecision,
  JudgmentData,
  JudgmentFigures,
  Feeds,
  MediaItem,
  MetaPayload,
  Story,
  YouTubeItem,
} from "@/types/casehorizon";
import { CaseDetailModal } from "./CaseDetailModal";
import { CaseworkerTriage } from "./CaseworkerTriage";
import { CourtPhoto } from "./CourtPhoto";
import { CitationTools } from "./CitationTools";
import { CourtTimelines } from "./CourtTimelines";
import { JudgmentDetail, type Judgment } from "./JudgmentDetail";
import { Judgments } from "./Judgments";
import { StoryDetail, StoryImage } from "./StoryDetail";
import { LiveMediaPulse, NewsImage, NewsMeta } from "./LiveMediaPulse";

interface Props {
  figures: JudgmentFigures;
  oldest: HighCourtDecision;
  samples: CaseRecord[];
  initialFeeds: Feeds;
}

const TABS = [
  ["judgments", "Judgments"],
  ["timelines", "Court timelines"],
  ["news", "News and video"],
  ["tools", "Citation tools"],
  ["triage", "Case triage"],
] as const;

async function fetchData<T>(file: string): Promise<T> {
  const res = await fetch(asset(`data/${file}`), { cache: "no-cache" });
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  return res.json();
}

const LIVE_API = process.env.NEXT_PUBLIC_LIVE_API;
const LIVE_API_INTERVAL = 5 * 60_000;

/** The current feeds, or null when nothing has changed since `synced`. */
async function fetchFeeds(synced: string): Promise<Feeds | null> {
  if (LIVE_API) {
    if (Date.now() - Date.parse(synced) < LIVE_API_INTERVAL) return null;
    const res = await fetch(LIVE_API).catch(() => null);
    if (res?.ok) return res.json();
  }
  // Local development, and the saved copy if the live service is down.
  const meta = await fetchData<MetaPayload>("meta.json");
  if (synced && meta.last_synced_utc <= synced) return null;
  const [stories, media, youtube] = await Promise.all([
    fetchData<Story[]>("stories.json"),
    fetchData<MediaItem[]>("media_feed.json"),
    fetchData<YouTubeItem[]>("youtube_feed.json"),
  ]);
  return { stories, media, youtube, meta };
}

export function CaseHorizonPortal({ figures, oldest, samples, initialFeeds }: Props) {
  const [feeds, setFeeds] = useState(initialFeeds);
  const [judgments, setJudgments] = useState<JudgmentData | null>(null);
  const [judgmentsFailed, setJudgmentsFailed] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("judgments");
  const [selectedCase, setSelectedCase] = useState<CaseRecord | null>(null);
  const [judgment, setJudgment] = useState<Judgment | null>(null);
  const [allStories, setAllStories] = useState(false);
  const [storyId, setStoryId] = useState("");
  const [now, setNow] = useState(0); // 0 until the browser takes over, so server and client agree
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const [refreshFailed, setRefreshFailed] = useState(false);
  const loaded = useRef({ synced: "", ids: new Set<string>() });

  const loadJudgments = useCallback(() => {
    setJudgmentsFailed(false);
    return fetchData<JudgmentData>("judgments.json")
      .then(setJudgments)
      .catch(() => setJudgmentsFailed(true));
  }, []);

  useEffect(() => {
    loadJudgments();
  }, [loadJudgments]);

  // Checks once a minute whether the sync has published anything new.
  const refreshFeeds = useCallback(async () => {
    setNow(Date.now());
    try {
      const { synced, ids } = loaded.current;
      const latest = await fetchFeeds(synced);
      if (latest && latest.meta.last_synced_utc !== synced) {
        if (synced) {
          const arrived = latest.media.filter((m) => !ids.has(m.id)).map((m) => m.id);
          if (arrived.length) setNewIds((previous) => new Set([...previous, ...arrived]));
        }
        loaded.current = { synced: latest.meta.last_synced_utc, ids: new Set(latest.media.map((m) => m.id)) };
        setFeeds(latest);
      }
      setRefreshFailed(false);
    } catch {
      setRefreshFailed(true);
    }
  }, []);

  useEffect(() => {
    refreshFeeds();
    const timer = setInterval(() => !document.hidden && refreshFeeds(), 60_000);
    return () => clearInterval(timer);
  }, [refreshFeeds]);

  const story = feeds.stories.find((s) => s.id === storyId);
  const overFive = Math.round(figures.overall.over_five_years * figures.overall.decisions);

  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8">
      <header className="flex flex-wrap items-baseline justify-between gap-x-10 gap-y-3 border-b border-line pt-6 pb-4">
        <h1 className="text-xl font-bold tracking-tight">CaseHorizon</h1>
        <nav aria-label="Sections" className="-mx-5 flex max-w-[100vw] gap-6 overflow-x-auto px-5 [scrollbar-width:none] sm:mx-0 sm:px-0">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              aria-current={tab === id ? "page" : undefined}
              className={`shrink-0 py-1 ${tab === id ? "font-semibold text-accent" : "text-muted hover:text-ink"}`}
            >
              {label}
              {id === "news" && newIds.size > 0 && <span className="font-semibold text-accent"> +{newIds.size}</span>}
            </button>
          ))}
        </nav>
      </header>

      <main className="py-10 sm:py-14">
        {tab === "judgments" && (
          <>
            <div className="mb-20 grid items-center gap-x-12 gap-y-8 lg:grid-cols-[1fr_1fr]">
              <div>
                <SplitText
                  tag="h2"
                  text={`${count(overFive)} High Court cases took more than five years to decide.`}
                  trigger="load"
                  splitType="words"
                  effect="fade"
                  textAlign="left"
                  delay={45}
                  duration={0.7}
                  className="text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl xl:text-6xl"
                />
                <BlurText
                  text={`That is ${(figures.overall.over_five_years * 100).toFixed(0)}% of the ${count(figures.overall.decisions)} High Court decisions in the ${figures.year} public archive. The typical case took ${duration(figures.overall.median)}.`}
                  delay={20}
                  distance={8}
                  blur={4}
                  className="mt-5 text-lg text-muted sm:text-xl"
                />
              </div>
              <figure>
                <AnimatedContent trigger="mount" wipe="right" distance={0} duration={1.4} className="overflow-hidden rounded-lg">
                  <CourtPhoto court={oldest.court} className="aspect-4/3 w-full text-5xl" />
                </AnimatedContent>
                <figcaption className="mt-3 text-lg">
                  The longest wait: a {shortCourt(oldest.court)} case registered in {oldest.registered.slice(0, 4)}, decided in{" "}
                  {figures.year} after {duration(oldest.months)}.{" "}
                  <button onClick={() => setJudgment(oldest)} className="link">
                    See the case
                  </button>
                </figcaption>
              </figure>
            </div>

            <section aria-labelledby="stories" className="mb-20">
              <div className="border-b border-ink pb-3">
                <h2 id="stories" className="title">
                  Cases everyone is covering
                </h2>
                <p className="mt-1 text-lg text-muted">Ranked by how many publishers reported on each one in the last month.</p>
              </div>
              <ul className="mt-6 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
                {feeds.stories.slice(0, allStories ? undefined : 6).map((s, i) => (
                  <li key={s.id}>
                    <AnimatedContent distance={24} duration={0.6} delay={(i % 3) * 0.1}>
                      <button onClick={() => setStoryId(s.id)} className="group block w-full text-left">
                        <StoryImage story={s} className="aspect-video w-full" />
                        <span className="mt-3 block font-semibold text-accent">{s.publishers} publishers</span>
                        <span className="block text-xl leading-snug font-semibold group-hover:text-accent">{s.title}</span>
                        {s.summary && <span className="mt-1.5 line-clamp-3">{s.summary}</span>}
                      </button>
                    </AnimatedContent>
                  </li>
                ))}
              </ul>
              {!allStories && feeds.stories.length > 6 && (
                <button onClick={() => setAllStories(true)} className="button mt-8">
                  Show {feeds.stories.length - 6} more cases
                </button>
              )}
            </section>

            <section aria-labelledby="latest" className="mb-20">
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink pb-3">
                <h2 id="latest" className="title">
                  Latest from the courts
                </h2>
                <button onClick={() => setTab("news")} className="link">
                  All news and video
                </button>
              </div>
              <ul className="mt-6 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
                {feeds.media
                  .filter((m) => m.image && m.category !== "Crime")
                  .slice(0, 4)
                  .map((m, i) => (
                    <li key={m.id}>
                      <AnimatedContent distance={24} duration={0.6} delay={i * 0.1}>
                        <a href={m.url} target="_blank" rel="noreferrer" className="group block">
                          <NewsImage src={m.image} className="aspect-video w-full" />
                          <span className="mt-3 block text-lg leading-snug font-semibold group-hover:text-accent">{m.title}</span>
                          <NewsMeta item={m} now={now} isNew={newIds.has(m.id)} />
                        </a>
                      </AnimatedContent>
                    </li>
                  ))}
              </ul>
            </section>

            <Judgments figures={figures} data={judgments} failed={judgmentsFailed} onRetry={loadJudgments} onSelect={setJudgment} />
          </>
        )}
        {tab === "timelines" && <CourtTimelines figures={figures} />}
        {tab === "news" && <LiveMediaPulse feeds={feeds} onSelectStory={setStoryId} now={now} newIds={newIds} />}
        {tab === "tools" && <CitationTools />}
        {tab === "triage" && <CaseworkerTriage cases={samples} onSelectCase={setSelectedCase} />}
      </main>

      <footer className="grid gap-x-16 gap-y-6 border-t border-ink py-8 text-muted md:grid-cols-[1fr_auto]">
        <div className="max-w-2xl space-y-2">
          <p>
            Judgment records:{" "}
            <a href="https://registry.opendata.aws/indian-high-court-judgments/" className="link">
              High Court
            </a>{" "}
            and{" "}
            <a href="https://registry.opendata.aws/indian-supreme-court-judgments/" className="link">
              Supreme Court
            </a>{" "}
            archives by Dattam Labs, from eCourts and eSCR (CC BY 4.0). Durations are calculated by CaseHorizon.
          </p>
          <details>
            <summary>Court photos from Wikimedia Commons</summary>
            <ul className="mt-2 columns-2 gap-8 text-sm">
              {Object.entries(COURT_PHOTOS).map(([slug, photo]) => (
                <li key={slug}>
                  <a href={photo.page} className="hover:underline">
                    <span className="capitalize">{slug.replaceAll("-", " ")}</span>: {photo.by}, {photo.license}
                    {photo.shows && ` (shows ${photo.shows})`}
                  </a>
                </li>
              ))}
            </ul>
          </details>
          <p>For research and legal-aid work. This is not legal advice.</p>
        </div>
        <div className="space-y-2">
          <p>Judgments updated {date(figures.synced)}</p>
          <p>News updated {now ? ago(feeds.meta.last_synced_utc, now) : date(feeds.meta.last_synced_utc)}</p>
          {refreshFailed && (
            <p role="alert" className="text-late">
              Can&apos;t reach the news feed. Trying again every minute.
            </p>
          )}
        </div>
      </footer>

      {story && <StoryDetail story={story} videos={feeds.youtube} onClose={() => setStoryId("")} />}
      {judgment && (
        <JudgmentDetail item={judgment} data={judgments} onSelect={setJudgment} onClose={() => setJudgment(null)} />
      )}
      {selectedCase && <CaseDetailModal item={selectedCase} onClose={() => setSelectedCase(null)} />}
    </div>
  );
}
