export interface NormalizedSection {
  canonical: string;
  statute: string;
  section: string;
  equivalent: string;
  description: string;
}

export interface OrderExtraction {
  raw_text: string;
  accused_absent: boolean;
  nbw_issued: boolean;
  bail_granted: boolean;
  bail_rejected: boolean;
  evidence_recorded: boolean;
  awaiting_report: boolean;
  next_hearing_date: string;
  event_category: string;
  substantive_progress: boolean;
  confidence: number;
  needs_human_review: boolean;
}

export interface HearingEvent {
  date: string;
  purpose: string;
  order_text: string;
  category: string;
  substantive: boolean;
  extracted: OrderExtraction;
}

export interface MediaItem {
  id: string;
  title: string;
  url: string;
  source: string;
  category: string;
  image: string;
  /** Id of the big story this report belongs to. */
  story?: string;
  published_at: string;
  summary: string;
  sections: string[];
}

export interface YouTubeItem {
  id: string;
  video_id: string;
  title: string;
  channel: string;
  url: string;
  thumbnail: string;
  published_at: string;
  description: string;
  views: number;
  likes?: number;
  comments?: number;
  official: boolean;
}

export interface CaseIntelligence {
  remaining_months_low: number;
  remaining_months_high: number;
  remaining_months_median: number;
  prob_pending_gt_12m: number;
  hazard_ratio: number;
  stall_score: number;
  stall_flags: string[];
  non_substantive_streak: number;
  adjournment_ratio: number;
  priority: "Urgent Review" | "Repeated Delay" | "Normal Progress";
}

export interface CaseRecord {
  id: string;
  case_number: string;
  cnr: string;
  title: string;
  summary: string;
  court: string;
  court_tier: string;
  state: string;
  category: string;
  raw_sections: string;
  normalized_sections: NormalizedSection[];
  filing_date: string;
  next_hearing_date: string;
  months_pending: number;
  days_since_substantive: number;
  stage: string;
  status_tags: string[];
  undertrial_custody: boolean;
  is_sample: boolean;
  source_url: string;
  source_name: string;
  hearings: HearingEvent[];
  intelligence: CaseIntelligence;
}

/** One matter covered by several publishers. */
export interface Story {
  id: string;
  title: string;
  summary: string;
  image: string;
  category: string;
  sections: string[];
  publishers: number;
  reports: Array<Pick<MediaItem, "id" | "title" | "url" | "source" | "published_at">>;
  videos: string[];
}

/** Everything the news sync produces. */
export interface Feeds {
  stories: Story[];
  media: MediaItem[];
  youtube: YouTubeItem[];
  meta: MetaPayload;
}

export interface MetaPayload {
  last_synced_utc: string;
  news_sources: string[];
  video_channels: string[];
}

/** Months from registration to decision. */
export interface DurationSummary {
  decisions: number;
  q1: number;
  median: number;
  q3: number;
  over_five_years: number;
}

export interface HighCourtDecision {
  court: string;
  case_number: string;
  cnr: string;
  type: string;
  judges: string[];
  /** Share of this court's decisions that were quicker, 0 to 1. */
  slower_than: number;
  registered: string;
  decided: string;
  months: number;
  outcome: string;
  url: string;
}

export interface SupremeCourtJudgment {
  title: string;
  citation: string;
  case_number: string;
  decided: string;
  outcome: string;
  bench: string;
  issue: string;
  headnote: string;
  reported: string;
  judges: string[];
  sections: string[];
  url: string;
}

export interface JudgmentData {
  year: number;
  synced: string;
  overall: DurationSummary;
  courts: Array<DurationSummary & { court: string; sparse: boolean }>;
  curves: Record<string, Array<{ month: number; share: number }>>;
  types: Record<string, DurationSummary>;
  high_court: HighCourtDecision[];
  supreme_court: SupremeCourtJudgment[];
}

export type JudgmentFigures = Omit<JudgmentData, "high_court" | "supreme_court">;
