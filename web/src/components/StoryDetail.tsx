"use client";

import React from "react";
import { date } from "@/lib/format";
import type { Story, YouTubeItem } from "@/types/casehorizon";
import { CourtPhoto, courtIn, courtSlug } from "./CourtPhoto";
import { COURT_PHOTOS } from "@/lib/courtPhotos";
import { Dialog } from "./Dialog";
import { NewsImage, Video } from "./LiveMediaPulse";

/** The publisher's picture, else the court named in the headline, else a plain tile. */
export function StoryImage({ story, className }: { story: Story; className: string }) {
  const court = courtIn(story.title) || (story.category === "Supreme Court" ? "Supreme Court" : "");
  const fallback = COURT_PHOTOS[courtSlug(court)] ? (
    <CourtPhoto court={court} className={`rounded-md ${className}`} />
  ) : (
    <span aria-hidden="true" className={`flex items-end rounded-md bg-accent p-5 text-3xl font-semibold text-sheet ${className}`}>
      {story.category}
    </span>
  );
  return story.image ? <NewsImage src={story.image} className={className} fallback={fallback} /> : fallback;
}

interface Props {
  story: Story;
  videos: YouTubeItem[];
  onClose: () => void;
}

export function StoryDetail({ story, videos, onClose }: Props) {
  const clips = videos.filter((v) => story.videos.includes(v.video_id));
  const days = new Map<string, Story["reports"]>();
  for (const report of story.reports) {
    const day = date(report.published_at);
    days.set(day, [...(days.get(day) ?? []), report]);
  }
  const first = story.reports[story.reports.length - 1];

  return (
    <Dialog label={story.title} onClose={onClose}>
      <article>
        <StoryImage story={story} className="h-52 w-full rounded-none sm:h-80" />
        <div className="space-y-10 p-6 sm:p-8">
          <header>
            <p className="pr-24 text-muted">
              {story.publishers} publishers, {story.reports.length} reports since {date(first.published_at)}
            </p>
            <h2 className="mt-1 text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl">{story.title}</h2>
            {story.summary && <p className="mt-3 max-w-3xl text-lg">{story.summary}</p>}
            {story.sections.length > 0 && (
              <p className="mt-3 text-muted">
                Sections mentioned: {story.sections.join(", ").replaceAll(":", " ").replaceAll("_ACT", " Act")}
              </p>
            )}
          </header>

          {clips.length > 0 && (
            <section>
              <h3 className="text-xl font-semibold">Video</h3>
              <ul className="mt-3 grid gap-6 sm:grid-cols-2">
                {clips.map((v) => (
                  <li key={v.id}>
                    <Video video={v} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <h3 className="text-xl font-semibold">How it unfolded</h3>
            <ol className="mt-3 border-t border-ink">
              {[...days].map(([day, reports]) => (
                <li key={day} className="grid gap-x-8 gap-y-2 border-b border-line py-4 sm:grid-cols-[8rem_1fr]">
                  <p className="font-semibold text-accent">{day}</p>
                  <ul className="space-y-2.5">
                    {reports.map((r) => (
                      <li key={r.id}>
                        <a href={r.url} target="_blank" rel="noreferrer" className="leading-snug font-semibold hover:text-accent hover:underline">
                          {r.title}
                        </a>{" "}
                        <span className="text-muted">{r.source}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          </section>
          <p className="text-sm text-muted">
            Reports are grouped automatically, so one may be out of place. An accusation or arrest is not a finding of guilt.
          </p>
        </div>
      </article>
    </Dialog>
  );
}
