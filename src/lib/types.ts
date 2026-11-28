export type Row = Record<string, string>;

export type ColumnRole =
  | "name" | "firstName" | "lastName" | "email" | "phone" | "company" | "industry"
  | "size" | "source" | "engagement" | "website" | "title" | "country"
  | "date" | "lastActivity" | "amount" | "quantity" | "product" | "region" | "status" | "id" | "category";

export type ColumnMap = Partial<Record<ColumnRole, string>>;

export interface Dataset {
  id: string;
  name: string;
  fileType: "csv" | "tsv" | "json" | "xlsx" | "xls" | "ods" | "paste";
  columns: string[];
  rows: Row[];
  columnMap: ColumnMap;
  createdAt: string;
  isDemo?: boolean;
}

export interface DedupeConfig {
  id: boolean;
  email: boolean;
  phone: boolean;
  fuzzyName: boolean;
  /** 0..1 similarity threshold for fuzzy names. */
  threshold: number;
}

export interface DuplicateGroup {
  id: string;
  rowIndexes: number[];
  reasons: string[];
  /** Row index recommended to keep. */
  keep: number;
  keepReason: string;
}

export interface DuplicateResult {
  groups: DuplicateGroup[];
  /** Number of records that are redundant (group size - 1, summed). */
  duplicateRowCount: number;
  config: DedupeConfig;
}

export type PriorityCategory = "Hot" | "Warm" | "Cool" | "Cold";
export interface ScoreFactor { label: string; points: number; max: number; note: string }
export interface LeadScore {
  rowIndex: number;
  name: string;
  company: string;
  email: string;
  score: number;
  category: PriorityCategory;
  factors: ScoreFactor[];
  explanation: string;
  missing: string[];
  nextAction: string;
}

export interface ChangeLogEntry { row: number; column: string; before: string; after: string; rule: string }
export interface CleanResult {
  columns: string[];
  rows: Row[];
  changes: ChangeLogEntry[];
  invalidEmails: { row: number; value: string }[];
  missingByColumn: Record<string, number>;
}

export interface EmailDraft {
  rowIndex: number;
  to: string;
  name: string;
  company: string;
  subject: string;
  body: string;
  basedOn: string[];
}

export interface ReportInsight { found: string; why: string; action: string }
export interface Report {
  title: string;
  generatedAt: string;
  executiveSummary: string;
  metrics: { label: string; value: string }[];
  observations: string[];
  dataQuality: { score: number; issues: string[] };
  insights: ReportInsight[];
  recommendedActions: string[];
  limitations: string[];
  aiSummary?: { text: string; model: string };
}

export interface DatasetProfile {
  kind: "leads" | "sales" | "customers" | "generic";
  label: string;
  confidence: "high" | "medium" | "low";
  summary: string;
  helps: string[];
  warnings: string[];
  suggestedTasks: { title: string; request: string }[];
}

export interface BreakdownRow { key: string; value: number; count: number; share: number }
export interface Analysis {
  measure: string | null;
  currency: string;
  total: number;
  count: number;
  average: number;
  median: number;
  min: number;
  max: number;
  excluded: { label: string; count: number; value: number } | null;
  breakdowns: { dimension: string; rows: BreakdownRow[] }[];
  trend: { period: string; value: number; count: number }[];
  outliers: { row: number; value: number }[];
  insights: ReportInsight[];
  unparsed: number;
}

export interface InactiveRecord {
  rowIndex: number;
  name: string;
  company: string;
  email: string;
  lastActivity: string;
  daysInactive: number;
  value: number | null;
}
export interface InactiveResult {
  asOf: string;
  thresholdDays: number;
  dateColumn: string;
  tracked: number;
  undated: number;
  inactive: InactiveRecord[];
}

export interface WorkflowState {
  dataset?: Dataset;
  profile?: DatasetProfile;
  analysis?: Analysis;
  inactive?: InactiveResult;
  validation?: { ok: boolean; rowCount: number; columnCount: number; notes: string[] };
  duplicates?: DuplicateResult;
  cleaned?: CleanResult;
  scores?: LeadScore[];
  drafts?: EmailDraft[];
  report?: Report;
}
