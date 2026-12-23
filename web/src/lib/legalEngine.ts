import type { NormalizedSection, OrderExtraction } from "@/types/casehorizon";

const STATUTE_PATTERNS: Array<[RegExp, string]> = [
  [/(?:indian\s+penal\s+code(?:\s*,?\s*1860)?|i\.?\s*p\.?\s*c\.?)/gi, "IPC"],
  [/(?:bharatiya\s+nyaya\s+sanhita(?:\s*,?\s*2023)?|b\.?\s*n\.?\s*s(?!\.?s)\.?)/gi, "BNS"],
  [/(?:code\s+of\s+criminal\s+procedure(?:\s*,?\s*1973)?|cr\.?\s*p\.?\s*c\.?)/gi, "CRPC"],
  [/(?:bharatiya\s+nagarik\s+suraksha\s+sanhita(?:\s*,?\s*2023)?|b\.?\s*n\.?\s*s\.?s\.?)/gi, "BNSS"],
  [/(?:prevention\s+of\s+money\s+laundering\s+act|p\.?\s*m\.?\s*l\.?\s*a\.?)/gi, "PMLA"],
  [/(?:unlawful\s+activities\s*\(prevention\)\s*act|u\.?\s*a\.?\s*p\.?\s*a\.?)/gi, "UAPA"],
  [/(?:narcotic\s+drugs\s+and\s+psychotropic\s+substances|n\.?\s*d\.?\s*p\.?\s*s\.?)/gi, "NDPS"],
  [/(?:negotiable\s+instruments\s+act|n\.?\s*i\.?\s*act)/gi, "NI_ACT"],
  [/(?:information\s+technology\s+act|i\.?\s*t\.?\s*act)/gi, "IT_ACT"],
  [/(?:prevention\s+of\s+corruption\s+act|p\.?\s*c\.?\s*act)/gi, "PC_ACT"],
  [/(?:pocso(?:\s+act)?)/gi, "POCSO"],
];

const IPC_TO_BNS: Record<string, [string, string]> = {
  "302": ["BNS:103", "Murder"],
  "304": ["BNS:105", "Culpable Homicide"],
  "307": ["BNS:109", "Attempt to Murder"],
  "376": ["BNS:64", "Sexual Assault"],
  "420": ["BNS:318", "Cheating & Dishonest Inducement"],
  "406": ["BNS:316", "Criminal Breach of Trust"],
  "498A": ["BNS:85", "Cruelty by Husband/Relatives"],
  "120B": ["BNS:61", "Criminal Conspiracy"],
  "34": ["BNS:3(5)", "Common Intention"],
  "153A": ["BNS:196", "Promoting Enmity"],
  "506": ["BNS:351", "Criminal Intimidation"],
};

export function normalizeLegalSectionsClient(rawText: string): NormalizedSection[] {
  if (!rawText.trim()) return [];
  const found: NormalizedSection[] = [];
  const seen = new Set<string>();

  const pushToken = (code: string, secRaw: string) => {
    const section = secRaw.trim().toUpperCase();
    if (section === "1860" || section === "1973" || section === "2023") return;
    if (!/^\d+[A-Z]?$/.test(section)) return;
    const canonical = `${code}:${section}`;
    if (seen.has(canonical)) return;
    seen.add(canonical);

    let equivalent = "";
    let description = canonical;
    if (code === "IPC" && IPC_TO_BNS[section]) {
      [equivalent, description] = IPC_TO_BNS[section];
    } else if (code === "BNS") {
      for (const [ipcSec, [bnsCode, desc]] of Object.entries(IPC_TO_BNS)) {
        if (bnsCode === canonical) {
          equivalent = `IPC:${ipcSec}`;
          description = desc;
          break;
        }
      }
    }
    found.push({ canonical, statute: code, section, equivalent, description });
  };

  for (const [pat, code] of STATUTE_PATTERNS) {
    const src = pat.source;
    const afterRegex = new RegExp(
      `${src}\\s*(?:,?\\s*(?:u\\/s|sec\\.?|section|s\\.?\\s*-?|-)\\s*)?([0-9]+[A-Za-z]?(?:\\s*[\\/,&]\\s*[0-9]+[A-Za-z]?)*)`,
      "gi"
    );
    let m: RegExpExecArray | null;
    while ((m = afterRegex.exec(rawText)) !== null) {
      for (const part of m[1].split(/[\/,&\s]+/)) {
        pushToken(code, part);
      }
    }

    const beforeRegex = new RegExp(
      `(?:u\\/s|sec\\.?|section|s\\.?)?\\s*([0-9]+[A-Za-z]?(?:\\s*(?:\\/|\\,|&|r\\/w)\\s*[0-9]+[A-Za-z]?)*)\\s*(?:of\\s+(?:the\\s+)?)?${src}`,
      "gi"
    );
    while ((m = beforeRegex.exec(rawText)) !== null) {
      for (const part of m[1].split(/[\/,&\s]|r\/w/i)) {
        pushToken(code, part);
      }
    }
  }

  return found;
}

export function extractOrderEventsClient(orderText: string): OrderExtraction {
  const raw = orderText.trim();
  const low = raw.toLowerCase();

  const accused_absent = /accused\s+(?:is\s+)?absent|non-appearance\s+of\s+accused/.test(low);
  const nbw_issued = /\bnbw\b|non[- ]bailable\s+warrant/.test(low);
  const bail_granted = /bail\s+(?:is\s+)?(?:granted|allowed)|enlarged\s+on\s+bail/.test(low);
  const bail_rejected = /bail\s+(?:application\s+)?(?:rejected|dismissed)/.test(low);
  const evidence_recorded = /pw[- ]?\d+\s+examined|witness\s+examined|evidence\s+recorded|cross[- ]examined/.test(low);
  const adjourned = /adjourned|put\s+up\s+on|listed\s+on|re-notify|time\s+sought|pass\s+over/.test(low);
  const awaiting_report = /awaiting\s+(?:fsl|report|chargesheet|status)|status\s+report\s+not\s+filed/.test(low);

  const dateMatch = raw.match(
    /(\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{4})?)/i
  );
  const next_hearing_date = dateMatch ? dateMatch[1] : "Not specified";

  let event_category = "administrative / misc";
  let substantive_progress = false;
  if (bail_granted || bail_rejected || evidence_recorded) {
    event_category = "substantive order";
    substantive_progress = true;
  } else if (nbw_issued || accused_absent || awaiting_report || adjourned) {
    event_category = "procedural order";
  }

  const signals = [
    accused_absent,
    nbw_issued,
    bail_granted,
    bail_rejected,
    evidence_recorded,
    awaiting_report,
    Boolean(dateMatch),
  ].filter(Boolean).length;

  const confidence = Number(Math.min(0.96, 0.55 + 0.1 * signals).toFixed(2));
  const needs_human_review = confidence < 0.75 || nbw_issued || bail_rejected;

  return {
    raw_text: raw,
    accused_absent,
    nbw_issued,
    bail_granted,
    bail_rejected,
    evidence_recorded,
    awaiting_report,
    next_hearing_date,
    event_category,
    substantive_progress,
    confidence,
    needs_human_review,
  };
}

export interface CsvTriageRow {
  caseNumber: string;
  court: string;
  sectionsRaw: string;
  normalized: string[];
  monthsPending: number;
  consecutiveAdjournments: number;
  stallScore: number;
  priority: "Urgent Review" | "Repeated Delay" | "Normal Progress";
  estimatedRange: string;
}

// Commas inside "quoted fields" are data, not separators.
const splitCsvLine = (line: string) =>
  line
    .split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
    .map((c) => c.trim().replace(/^"(.*)"$/, "$1").replace(/""/g, '"'));

const toNumber = (value: string | undefined, fallback: number) =>
  value && Number.isFinite(Number(value)) ? Number(value) : fallback;

export function triageCsvCases(csvText: string): CsvTriageRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const startIdx = lines[0].toLowerCase().includes("case") ? 1 : 0;
  const rows: CsvTriageRow[] = [];

  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const caseNumber = cols[0] || `CSV-CASE-${i}`;
    const court = cols[1] || "District & Sessions Court";
    const sectionsRaw = cols[2] || "IPC 420";
    const monthsPending = Math.max(1, toNumber(cols[3], 18));
    const consecutiveAdjournments = Math.max(0, toNumber(cols[4], 2));

    const normalized = normalizeLegalSectionsClient(sectionsRaw).map((s) => s.canonical);
    const stallScore = Math.min(
      98,
      Math.round(consecutiveAdjournments * 13 + Math.min(40, monthsPending * 0.65))
    );
    const priority: CsvTriageRow["priority"] =
      stallScore >= 70 || monthsPending >= 60
        ? "Urgent Review"
        : stallScore >= 42 || consecutiveAdjournments >= 3
        ? "Repeated Delay"
        : "Normal Progress";

    const lowEst = Math.max(2, Math.round(6 + consecutiveAdjournments * 2.2));
    const highEst = Math.round(lowEst * 2.1);

    rows.push({
      caseNumber,
      court,
      sectionsRaw,
      normalized: normalized.length ? normalized : [sectionsRaw],
      monthsPending,
      consecutiveAdjournments,
      stallScore,
      priority,
      estimatedRange: `${lowEst}–${highEst} months`,
    });
  }

  const rank = { "Urgent Review": 3, "Repeated Delay": 2, "Normal Progress": 1 };
  return rows.sort((a, b) => rank[b.priority] - rank[a.priority] || b.stallScore - a.stallScore);
}
