import React from "react";
import { asset, shortCourt } from "@/lib/format";
import { COURT_PHOTOS } from "@/lib/courtPhotos";

export const courtSlug = (court: string) =>
  /supreme/i.test(court) ? "supreme-court" : shortCourt(court).toLowerCase().replaceAll(" ", "-");

/** The court named in a headline, as used in our court list, or "". */
export const courtIn = (text: string) =>
  /supreme court|\bSC\b/i.test(text)
    ? "Supreme Court"
    : (text.match(/([A-Z][\w&]+(?: (?:and |& )?[A-Z][\w]+)?) (?:High Court|HC)\b/)?.[1] ?? "");

/** Photo of a court building or its city, or a plain name tile for a court without one. */
export function CourtPhoto({ court, className = "" }: { court: string; className?: string }) {
  const slug = courtSlug(court);
  if (!COURT_PHOTOS[slug])
    return (
      <span aria-hidden="true" className={`flex items-end bg-accent p-[8%] leading-none font-semibold text-sheet ${className}`}>
        {shortCourt(court)}
      </span>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={asset(`courts/${slug}.jpg`)} alt="" loading="lazy" className={`bg-line object-cover ${className}`} />;
}
