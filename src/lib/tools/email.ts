import type { ColumnMap, EmailDraft, InactiveRecord, LeadScore, Row } from "@/lib/types";
import { getCell } from "@/lib/data/columns";

/** Sender/business details from Settings. Without them, drafts stay neutral and contain visible placeholders. */
export interface SenderProfile {
  senderName?: string;
  senderTitle?: string;
  company?: string;
  /** One sentence: what you offer, e.g. "help dental clinics fill empty appointment slots". */
  offer?: string;
  /** e.g. "Would you be open to a 15-minute call this week?" */
  callToAction?: string;
  signature?: string;
}

export const DEFAULT_CTA = "Would you be open to a 15-minute call this week? Reply with a time that works and I'll send an invite.";

const COMPANY_WORDS = /\b(inc|llc|ltd|corp|co|gmbh|plc|labs?|systems?|works|group|health|logistics|analytics|capital|retail|consulting|networks?|studio|cafe|dental|partners|solutions|technologies|holdings|bank|services|industries|agency|clinic|foundation)\b\.?/i;

function firstName(full: string): string {
  return full.trim().split(/\s+/)[0] ?? "";
}

export function missingProfileFields(p?: SenderProfile): string[] {
  const out: string[] = [];
  if (!p?.senderName?.trim()) out.push("your name");
  if (!p?.company?.trim()) out.push("your company");
  if (!p?.offer?.trim()) out.push("what you offer");
  return out;
}

function signatureOf(p?: SenderProfile): string {
  if (p?.signature?.trim()) return p.signature.trim();
  const name = p?.senderName?.trim() || "[Your name]";
  return [name, p?.senderTitle?.trim(), p?.company?.trim()].filter(Boolean).join("\n");
}

/**
 * Deterministic, template-based drafts. Only fields present in the data (and your profile) are referenced;
 * nothing is invented. Emails are NEVER sent by the application.
 */
export function draftEmail(
  lead: Pick<LeadScore, "rowIndex" | "name" | "company" | "email">,
  row: Row,
  map: ColumnMap,
  profile?: SenderProfile,
  opts: { daysInactive?: number } = {},
): EmailDraft {
  // A "customer"/"client" column often holds a company name. Do not greet "Atlas Logistics" as "Hi Atlas".
  const nameIsCompany = Boolean(lead.name) && (COMPANY_WORDS.test(lead.name) || lead.name.trim().toLowerCase() === lead.company.trim().toLowerCase());
  const name = nameIsCompany ? "" : firstName(lead.name);
  const company = lead.company || (nameIsCompany ? lead.name.trim() : "");
  const industry = getCell(row, map.industry);
  const source = getCell(row, map.source);
  const title = getCell(row, map.title);
  const basedOn: string[] = [];
  const me = profile?.company?.trim();

  const greeting = name ? `Hi ${name},` : company ? `Hello ${company} team,` : "Hello,";
  if (name) basedOn.push("name");

  let opener: string;
  if (opts.daysInactive !== undefined) {
    const months = Math.max(1, Math.round(opts.daysInactive / 30));
    opener = `It has been about ${months} month${months === 1 ? "" : "s"} since we last connected${me ? ` at ${me}` : ""}, and I wanted to check in.`;
    basedOn.push("last activity date");
  } else {
    const src = source.toLowerCase();
    if (/webinar/.test(src)) { opener = "Thank you for your interest following our recent webinar."; basedOn.push("lead source"); }
    else if (/referral|partner/.test(src)) { opener = "I'm reaching out following a recommendation."; basedOn.push("lead source"); }
    else if (/event|conference/.test(src)) { opener = "It was great to connect around our recent event."; basedOn.push("lead source"); }
    else if (/website|inbound/.test(src)) { opener = "Thanks for your interest in what we do."; basedOn.push("lead source"); }
    else opener = `I wanted to reach out and introduce myself${me ? ` from ${me}` : ""}.`;
  }

  // Value statement: only claim what the user told us they offer.
  let value: string;
  const offer = profile?.offer?.trim();
  if (offer) {
    value = ` We ${offer.replace(/^we\s+/i, "").replace(/[.\s]+$/, "")}${company ? `, and I thought it could be relevant for ${company}` : ""}.`;
    basedOn.push("your offer");
  } else if (company) {
    value = ` I'd like to learn more about what ${company} is working on and see whether we can help.`;
  } else {
    value = " I'd like to learn more about what you're working on and see whether we can help.";
  }
  if (company) basedOn.push("company");
  if (industry) basedOn.push("industry");
  if (title) basedOn.push("job title");

  const cta = profile?.callToAction?.trim() || DEFAULT_CTA;
  const subject = opts.daysInactive !== undefined
    ? company ? `Checking in, ${company}` : name ? `Checking in, ${name}` : "Checking in"
    : company ? `Quick idea for ${company}` : name ? `Quick idea for you, ${name}` : "A quick introduction";

  const body = `${greeting}\n\n${opener}${value}\n\n${cta}\n\nBest regards,\n${signatureOf(profile)}`;
  return { rowIndex: lead.rowIndex, to: lead.email, name: nameIsCompany ? "" : lead.name, company, subject, body, basedOn: [...new Set(basedOn)] };
}

export function draftFollowups(
  scores: LeadScore[],
  rows: Row[],
  map: ColumnMap,
  opts: { top?: number; excludeRows?: Set<number>; profile?: SenderProfile } = {},
): EmailDraft[] {
  const top = opts.top ?? 10;
  return scores
    .filter((s) => s.email && !opts.excludeRows?.has(s.rowIndex))
    .slice(0, top)
    .map((s) => draftEmail(s, rows[s.rowIndex], map, opts.profile));
}

export function draftReengagement(
  inactive: InactiveRecord[],
  rows: Row[],
  map: ColumnMap,
  opts: { top?: number; profile?: SenderProfile } = {},
): EmailDraft[] {
  return inactive
    .filter((r) => r.email)
    .slice(0, opts.top ?? 10)
    .map((r) => draftEmail(r, rows[r.rowIndex], map, opts.profile, { daysInactive: r.daysInactive }));
}
