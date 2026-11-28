import type { ColumnMap, LeadScore, PriorityCategory, Row, ScoreFactor } from "@/lib/types";
import { fullName, getCell } from "@/lib/data/columns";
import { EMAIL_RE, normalizeEmail } from "./clean";

export interface ScoringConfig {
  weights: { companySize: number; industry: number; email: number; website: number; engagement: number; source: number; relevance: number };
  targetIndustries: string[];
  sourceTiers: Record<string, number>; // 0..1 by lowercase source keyword
  seniorKeywords: string[];
  thresholds: { hot: number; warm: number; cool: number };
}

export const DEFAULT_SCORING: ScoringConfig = {
  weights: { companySize: 20, industry: 15, email: 10, website: 5, engagement: 25, source: 10, relevance: 15 },
  targetIndustries: ["software", "saas", "technology", "fintech", "finance", "healthcare", "e-commerce", "ecommerce", "logistics", "consulting"],
  sourceTiers: { referral: 1, partner: 0.9, webinar: 0.8, event: 0.75, conference: 0.75, website: 0.6, inbound: 0.6, linkedin: 0.5, "content": 0.5, "cold": 0.2, purchased: 0.15, list: 0.15 },
  seniorKeywords: ["ceo", "founder", "owner", "chief", "cto", "cfo", "coo", "cmo", "president", "vp", "vice president", "head of", "director", "partner"],
  thresholds: { hot: 70, warm: 50, cool: 30 },
};

/** Parse company size from numbers ("250"), ranges ("51-200"), "200+" or labels (Small/Mid/Enterprise). Returns employees or null. */
export function parseCompanySize(raw: string): number | null {
  const s = raw.toLowerCase().replace(/,/g, "").trim();
  if (!s) return null;
  const range = s.match(/(\d+)\s*(?:-|to|–)\s*(\d+)/);
  if (range) return Math.round((Number(range[1]) + Number(range[2])) / 2);
  const plus = s.match(/(\d+)\s*\+/);
  if (plus) return Number(plus[1]);
  const num = s.match(/^\d+$/);
  if (num) return Number(s);
  if (/enterprise|large/.test(s)) return 1000;
  if (/mid|medium/.test(s)) return 200;
  if (/small|smb/.test(s)) return 25;
  if (/micro|solo|startup/.test(s)) return 5;
  return null;
}

function sizeFraction(n: number): number {
  if (n >= 1000) return 1;
  if (n >= 200) return 0.85;
  if (n >= 50) return 0.65;
  if (n >= 10) return 0.4;
  return 0.2;
}

function engagementFraction(raw: string): number | null {
  const s = raw.toLowerCase().trim();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return Math.min(1, Math.max(0, Number(s) / 100));
  if (/very high|hot|high/.test(s)) return 1;
  if (/medium|mid|warm|moderate/.test(s)) return 0.55;
  if (/very low|cold|none/.test(s)) return 0;
  if (/low/.test(s)) return 0.2;
  return null;
}

export function categoryFor(score: number, t = DEFAULT_SCORING.thresholds): PriorityCategory {
  if (score >= t.hot) return "Hot";
  if (score >= t.warm) return "Warm";
  if (score >= t.cool) return "Cool";
  return "Cold";
}

function nextActionFor(cat: PriorityCategory, missing: string[], hasEmail: boolean): string {
  if (!hasEmail) return "Find a valid email address before outreach.";
  if (cat === "Hot") return "Reach out within 24 hours with a personalized email and propose a call.";
  if (cat === "Warm") return missing.length ? `Send a tailored follow-up and enrich missing data (${missing.slice(0, 2).join(", ")}).` : "Send a tailored follow-up and schedule a check-in.";
  if (cat === "Cool") return "Add to a nurture sequence and re-score after the next engagement.";
  return "Deprioritize; keep in the database and revisit if engagement increases.";
}

export function scoreLead(row: Row, rowIndex: number, map: ColumnMap, cfg: ScoringConfig = DEFAULT_SCORING): LeadScore {
  const w = cfg.weights;
  const factors: ScoreFactor[] = [];
  const missing: string[] = [];
  const add = (label: string, frac: number, max: number, note: string) =>
    factors.push({ label, max, points: Math.round(frac * max * 10) / 10, note });

  // Company size
  const sizeRaw = getCell(row, map.size);
  const size = parseCompanySize(sizeRaw);
  if (size === null) { missing.push("company size"); add("Company size", 0, w.companySize, sizeRaw ? `Unrecognized size "${sizeRaw}"` : "Not provided"); }
  else add("Company size", sizeFraction(size), w.companySize, `~${size.toLocaleString()} employees`);

  // Industry
  const industry = getCell(row, map.industry);
  if (!industry) { missing.push("industry"); add("Industry fit", 0, w.industry, "Not provided"); }
  else {
    const match = cfg.targetIndustries.some((t) => industry.toLowerCase().includes(t));
    add("Industry fit", match ? 1 : 0.3, w.industry, match ? `${industry} is a target industry` : `${industry} is not a target industry`);
  }

  // Email
  const email = normalizeEmail(getCell(row, map.email));
  const emailValid = EMAIL_RE.test(email);
  if (!email) { missing.push("email"); add("Email", 0, w.email, "Not provided"); }
  else add("Email", emailValid ? 1 : 0.2, w.email, emailValid ? "Valid email" : "Email format looks invalid");

  // Website
  const site = getCell(row, map.website);
  if (!site) { missing.push("website"); add("Website", 0, w.website, "Not provided"); }
  else add("Website", 1, w.website, "Website available");

  // Engagement
  const eng = engagementFraction(getCell(row, map.engagement));
  if (eng === null) { missing.push("engagement level"); add("Engagement", 0, w.engagement, "Not provided"); }
  else add("Engagement", eng, w.engagement, `Engagement "${getCell(row, map.engagement)}"`);

  // Source
  const src = getCell(row, map.source);
  if (!src) { missing.push("lead source"); add("Lead source", 0, w.source, "Not provided"); }
  else {
    const key = Object.keys(cfg.sourceTiers).find((k) => src.toLowerCase().includes(k));
    add("Lead source", key ? cfg.sourceTiers[key] : 0.4, w.source, key ? `${src} (tier ${cfg.sourceTiers[key]})` : `${src} (unranked source)`);
  }

  // Business relevance (seniority of contact)
  const title = getCell(row, map.title);
  if (!title) { missing.push("job title"); add("Business relevance", 0, w.relevance, "Job title not provided"); }
  else {
    const senior = cfg.seniorKeywords.some((k) => new RegExp(`\\b${k}\\b`, "i").test(title));
    add("Business relevance", senior ? 1 : 0.4, w.relevance, senior ? `${title} is a decision-maker role` : `${title} is not a clear decision-maker`);
  }

  const maxTotal = Object.values(w).reduce((a, b) => a + b, 0) || 1;
  const raw = factors.reduce((s, f) => s + f.points, 0);
  const score = Math.round((raw / maxTotal) * 100);
  const category = categoryFor(score, cfg.thresholds);

  const top = [...factors].sort((a, b) => b.points - a.points).filter((f) => f.points > 0).slice(0, 3);
  const explanation =
    `Score ${score}/100 (${category}). Strongest signals: ` +
    (top.length ? top.map((f) => `${f.label.toLowerCase()} (${f.note})`).join("; ") : "none") +
    (missing.length ? `. Missing: ${missing.join(", ")}.` : ".");

  return {
    rowIndex,
    name: fullName(row, map),
    company: getCell(row, map.company),
    email,
    score,
    category,
    factors,
    explanation,
    missing,
    nextAction: nextActionFor(category, missing, emailValid),
  };
}

/** Score every row and rank by score (desc), stable on row order. */
export function scoreLeads(rows: Row[], map: ColumnMap, cfg: ScoringConfig = DEFAULT_SCORING): LeadScore[] {
  return rows
    .map((r, i) => scoreLead(r, i, map, cfg))
    .sort((a, b) => b.score - a.score || a.rowIndex - b.rowIndex);
}
