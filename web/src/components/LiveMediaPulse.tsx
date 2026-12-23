"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import AnimatedContent from "@/components/react-bits/AnimatedContent";
import { ago, count, date } from "@/lib/format";
import type { Feeds, MediaItem, YouTubeItem } from "@/types/casehorizon";

const NEWS_PAGE = 24;
const VIDEO_PAGE = 9;
const CATEGORIES = ["All", "Supreme Court", "High Courts", "Other courts", "Crime"];

interface Props {
  feeds: Feeds;
  onSelectStory: (id: string) => void;
  now: number;
  newIds: Set<string>;
}

interface NewsImageProps {
  src: string;
  className: string;
  fallback?: React.ReactNode;
}

export function NewsImage({ src, className, fallback = null }: NewsImageProps) {
  const [broken, setBroken] = useState(false);
  // Publishers' pictures can vanish or refuse other sites.
  if (!src || broken) return fallback;
  return (
    <span className="block overflow-hidden rounded-md">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className={`bg-line object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none ${className}`}
      />
    </span>
  );
}

export function NewsMeta({ item, now, isNew = false }: { item: MediaItem; now: number; isNew?: boolean }) {
  return (
    <span className="mt-1 block text-muted">
      {isNew && <span className="font-semibold text-accent">New · </span>}
      {item.source} · {now ? ago(item.published_at, now) : date(item.published_at)}
    </span>
  );
}

export function Video({ video }: { video: YouTubeItem }) {
  const [playing, setPlaying] = useState(false);
  const [broken, setBroken] = useState(false);
  return (
    <>
      {playing ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.video_id)}?autoplay=1`}
          title={video.title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
          className="aspect-video w-full rounded-md bg-ink"
        />
      ) : (
        <button onClick={() => setPlaying(true)} className="group relative block w-full overflow-hidden rounded-md">
          <span className="sr-only">Play {video.title}</span>
          {broken ? (
            <span className="block aspect-video w-full bg-line" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={video.thumbnail}
              alt=""
              loading="lazy"
              onError={() => setBroken(true)}
              className="aspect-video w-full bg-line object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none"
            />
          )}
          <span aria-hidden="true" className="absolute bottom-3 left-3 rounded-md bg-accent px-3 py-1 font-semibold text-sheet">
            Play
          </span>
        </button>
      )}
      <a
        href={video.url}
        target="_blank"
        rel="noreferrer"
        className="mt-2.5 line-clamp-2 text-lg leading-snug font-semibold hover:text-accent hover:underline"
      >
        {video.title}
      </a>
      <p className="mt-0.5 text-muted">
        {[video.channel, date(video.published_at), video.views > 0 && `${count(video.views)} views`].filter(Boolean).join(" · ")}
      </p>
    </>
  );
}

export function LiveMediaPulse({ feeds, onSelectStory, now, newIds }: Props) {
  const { media: mediaFeed, youtube: youtubeFeed, meta } = feeds;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [officialOnly, setOfficialOnly] = useState(false);
  const [newsShown, setNewsShown] = useState(NEWS_PAGE);
  const [videosShown, setVideosShown] = useState(VIDEO_PAGE);

  const q = query.trim().toLowerCase();

  const videos = useMemo(
    () =>
      youtubeFeed.filter(
        (v) => (!officialOnly || v.official) && (!q || `${v.title} ${v.channel} ${v.description}`.toLowerCase().includes(q))
      ),
    [youtubeFeed, q, officialOnly]
  );
  const news = useMemo(
    () =>
      mediaFeed.filter(
        (m) =>
          (category === "All" || m.category === category) &&
          (!q || `${m.title} ${m.source} ${m.summary} ${m.sections.join(" ")}`.toLowerCase().includes(q))
      ),
    [mediaFeed, q, category]
  );
  const coverage = (m: MediaItem) => {
    const story = feeds.stories.find((s) => s.id === m.story);
    return (
      story && (
        <button onClick={() => onSelectStory(story.id)} className="link mt-1">
          {story.publishers} publishers on this story
        </button>
      )
    );
  };
  const leads = news.filter((m) => m.image).slice(0, 3);
  const rest = news.filter((m) => !leads.includes(m));

  // Filtering moves items without a scroll, so their reveal positions must be remeasured.
  useEffect(() => ScrollTrigger.refresh(), [videos, news, videosShown, newsShown]);

  return (
    <div className="space-y-16">
      <section aria-labelledby="news">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="news" className="title">
            Courts and crime in the news
          </h2>
          <input
            type="search"
            aria-label="Search news and video"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Headline, paper or section"
            className="field sm:w-72"
          />
        </div>
        <div className="mt-5 flex flex-wrap gap-x-6 gap-y-1 border-b border-ink pb-3 text-lg">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              aria-pressed={category === c}
              onClick={() => {
                setCategory(c);
                setNewsShown(NEWS_PAGE);
              }}
              className={`py-1 font-semibold ${
                category === c ? "underline decoration-accent decoration-2 underline-offset-8" : "text-muted hover:text-ink"
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <ul className="mt-8 grid gap-x-8 gap-y-8 md:grid-cols-[2fr_1fr] md:grid-rows-2">
          {leads.map((m, i) => (
            <li key={m.id} className={i === 0 ? "md:row-span-2" : ""}>
              <AnimatedContent distance={20} duration={0.5} delay={i * 0.08}>
                <a href={m.url} target="_blank" rel="noreferrer" className="group block">
                  <NewsImage src={m.image} className="aspect-video w-full" />
                  <span
                    className={`mt-3 block leading-tight font-semibold group-hover:text-accent ${i === 0 ? "text-2xl sm:text-3xl" : "text-lg"}`}
                  >
                    {m.title}
                  </span>
                  {i === 0 && m.summary && <span className="mt-2 block text-lg">{m.summary}</span>}
                  <NewsMeta item={m} now={now} isNew={newIds.has(m.id)} />
                </a>
                {coverage(m)}
              </AnimatedContent>
            </li>
          ))}
        </ul>

        <ul className="mt-10 grid gap-x-12 md:grid-cols-2">
          {rest.slice(0, newsShown).map((m) => (
            <li key={m.id} className="border-t border-line">
              <a href={m.url} target="_blank" rel="noreferrer" className="group flex justify-between gap-5 pt-4">
                <span>
                  <span className="block text-lg leading-snug font-semibold group-hover:text-accent">{m.title}</span>
                  {m.summary && <span className="mt-1 line-clamp-3">{m.summary}</span>}
                  <NewsMeta item={m} now={now} isNew={newIds.has(m.id)} />
                </span>
                <span className="shrink-0">
                  <NewsImage src={m.image} className="h-20 w-28" />
                </span>
              </a>
              <div className="pb-4">{coverage(m)}</div>
            </li>
          ))}
        </ul>
        {news.length === 0 && <p className="mt-3 text-muted">No headlines match.</p>}
        {rest.length > newsShown && (
          <button onClick={() => setNewsShown(newsShown + NEWS_PAGE)} className="button mt-6">
            Show {Math.min(NEWS_PAGE, rest.length - newsShown)} more of {rest.length}
          </button>
        )}
      </section>

      <section aria-labelledby="video">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink pb-3">
          <h2 id="video" className="title">
            Watch the courts
          </h2>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={officialOnly}
              onChange={(e) => setOfficialOnly(e.target.checked)}
              className="size-4 accent-accent"
            />
            Only courts&apos; own channels
          </label>
        </div>
        <ul className="mt-6 grid gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
          {videos.slice(0, videosShown).map((v, i) => (
            <li key={v.id}>
              <AnimatedContent distance={20} duration={0.5} delay={(i % 3) * 0.08}>
                <Video video={v} />
              </AnimatedContent>
            </li>
          ))}
        </ul>
        {videos.length === 0 && <p className="mt-3 text-muted">No videos match.</p>}
        {videos.length > videosShown && (
          <button onClick={() => setVideosShown(videosShown + VIDEO_PAGE)} className="button mt-8">
            Show {Math.min(VIDEO_PAGE, videos.length - videosShown)} more of {videos.length}
          </button>
        )}
      </section>

      <details className="max-w-4xl text-muted">
        <summary className="font-semibold">
          {meta.news_sources.length} publishers and {meta.video_channels.length} video channels
        </summary>
        <p className="mt-2">{meta.news_sources.join(", ")}.</p>
        <p className="mt-2">Video: {meta.video_channels.join(", ")}.</p>
      </details>
    </div>
  );
}
