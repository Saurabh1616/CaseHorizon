export const count = (n: number) => n.toLocaleString("en-IN");

export const date = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** 0.4 -> "12 days", 14.2 -> "14 months", 62 -> "5 yr 2 mo" */
export function duration(months: number): string {
  if (months < 1) {
    const days = Math.round(months * 30.44);
    if (days === 0) return "Same day";
    return `${days} ${days === 1 ? "day" : "days"}`;
  }
  const whole = Math.round(months);
  if (whole < 24) return `${whole} ${whole === 1 ? "month" : "months"}`;
  const rest = whole % 12;
  return `${Math.floor(whole / 12)} yr${rest ? ` ${rest} mo` : ""}`;
}

/** "High Court of Tripura" -> "Tripura" */
export const shortCourt = (name: string) =>
  name
    .replace(/^(The )?High Court (of Judicature )?(at|of|for)\s+((the )?State of )?/i, "")
    .replace(/\s+High Court$/i, "");

/** Path of a file in public/, also when the site is served from a subfolder. */
export const asset = (path: string) => `${process.env.NEXT_PUBLIC_BASE_PATH || ""}/${path}`;

export function ago(iso: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} hr ago`;
  return date(iso);
}

/** Court codes such as "39-Rule discharged @ FH" -> "Rule discharged" */
export function outcomeLabel(raw: string): string {
  const label = raw.replace(/^\d+-/, "").replace(/\s*@.*$/, "");
  if (/any other mode/i.test(label)) return "Disposed of";
  return label.charAt(0).toUpperCase() + label.slice(1);
}

const OUTCOMES: Array<[RegExp, string]> = [
  [/default|non.?prosecution/i, "Closed because the side that filed it stopped appearing or following up."],
  [/withdrawn|not pressed/i, "The side that filed the case took it back."],
  [/infructuous/i, "Events had overtaken the case, so there was nothing left to decide."],
  [/abate/i, "The case ended without a ruling, usually because a party died."],
  [/part(ly|ial)/i, "The court agreed with some of what the filing side asked for."],
  [/dismiss|reject|discharged/i, "The court turned down the side that filed the case."],
  [/allow|granted/i, "The court agreed with the side that filed the case."],
  [/dispos|any other mode/i, "The case is closed. The order sets out on what terms."],
];

/** Plain-language meaning of a court's outcome label, or "" when it isn't a known one. */
export const explainOutcome = (raw: string) => OUTCOMES.find(([pattern]) => pattern.test(raw))?.[1] ?? "";
