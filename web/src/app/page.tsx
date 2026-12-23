import fs from "node:fs";
import path from "node:path";
import { CaseHorizonPortal } from "@/components/CaseHorizonPortal";
import type { CaseRecord, JudgmentData, MediaItem, MetaPayload, Story, YouTubeItem } from "@/types/casehorizon";

function readPublicJson<T>(filename: string): T {
  const filePath = path.join(process.cwd(), "public", "data", filename);
  return JSON.parse(fs.readFileSync(filePath, "utf-8")) as T;
}

export default function HomePage() {
  // The full lists are large, so the browser fetches them; the page ships only what shows first.
  const { high_court, supreme_court, ...figures } = readPublicJson<JudgmentData>("judgments.json");

  const oldest = high_court.reduce((a, b) => (b.months > a.months ? b : a));
  const media = readPublicJson<MediaItem[]>("media_feed.json");
  const firstMedia = [...media.filter((m) => m.image && m.category !== "Crime").slice(0, 4), ...media.slice(0, 20)];

  return (
    <CaseHorizonPortal
      figures={figures}
      oldest={oldest}
      samples={readPublicJson<CaseRecord[]>("cases.json")}
      initialFeeds={{
        stories: readPublicJson<Story[]>("stories.json").slice(0, 6),
        media: [...new Set(firstMedia)],
        youtube: readPublicJson<YouTubeItem[]>("youtube_feed.json").slice(0, 9),
        meta: readPublicJson<MetaPayload>("meta.json"),
      }}
    />
  );
}
