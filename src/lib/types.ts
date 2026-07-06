// ─────────────────────────────────────────────────────────────────────────────
// CRM QC Agent — Shared Types
// ─────────────────────────────────────────────────────────────────────────────

export type ChannelType = "Mobile Push" | "Email" | "SMS" | "WhatsApp";

export interface UtmParam {
  name: string;
  value: string;
}

/** A parsed channel node extracted from the Exponea JSON campaign export. */
export interface ChannelNode {
  node_id: number | string;
  node_name: string;
  channel: ChannelType;
  type: string;
  title: string;
  message: string;
  url: string;
  image: string;
  utm_params: UtmParam[];
  target_platforms?: Record<string, unknown>;
  country?: string;
  language?: "EN" | "AR" | string;
}

/** Result of a spell / grammar check on a single field. */
export interface SpellIssue {
  field: "title" | "message";
  offset: number;
  length: number;
  error_text: string;
  context: string;
  message: string;
  suggestions: string[];
  severity: "ERROR" | "WARNING" | "STYLE";
  rule_id: string;
}

/** Result of URL validation. */
export interface LinkCheck {
  url: string;
  scheme: string;
  status: "OK" | "DEEPLINK" | "INVALID" | "UNREACHABLE" | "ERROR" | "NOT_CHECKED";
  http_status?: number;
  message: string;
  valid: boolean | null;
}

/** Result of UTM tag validation. */
export interface UtmCheck {
  utm_params: Record<string, string>;
  issues: string[];
  valid: boolean;
  missing_required: string[];
}

/** Side-by-side content match between Exponea and Google Sheet. */
export interface ContentMatchResult {
  title_match: boolean | null; // null = sheet row not found
  message_match: boolean | null;
  url_match: boolean | null;
  utm_campaign_match: boolean | null;
  utm_source_match: boolean | null;
  utm_medium_match: boolean | null;
  sheet_found: boolean;
}

/** One row from the Google Sheet "golden rule" source of truth. */
export interface GoldenRow {
  country: string;
  language: string;
  channel: string;
  title: string;
  message: string;
  url: string;
  utm_source: string;
  utm_campaign: string;
  utm_medium: string;
  [key: string]: string;
}

/** Aggregated QC result for a single node. */
export interface QCResult {
  spell_errors: SpellIssue[];            // Exponea content errors
  gsheet_spell_errors: SpellIssue[];    // Google Sheet content errors
  link: LinkCheck;
  image: LinkCheck;
  utm: UtmCheck;
  content_match: ContentMatchResult;
  overall_status: "PASS" | "WARNING" | "ERROR";
}

/** Full per-node QC report that powers the three-panel UI. */
export interface NodeReport {
  node_id: number | string;
  node_name: string;
  channel: ChannelType;
  exponea_data: {
    title: string;
    message: string;
    url: string;
    image: string;
    utm_params: UtmParam[];
  };
  gsheet_data: GoldenRow | null;
  qc_result: QCResult;
}

/** Discovery result from the Scanner Agent. */
export interface ScanResult {
  total_nodes: number;
  channels: Record<ChannelType, ChannelNode[]>;
  all_nodes: ChannelNode[];
}

// ─── WhatsApp (Infobip) ───────────────────────────────────────────────────

export interface WhatsAppQcInput {
  node: ChannelNode;
  templateName: string;
  infobipTemplate: {
    body: string;
    header?: Record<string, string | undefined>;
    footer?: string;
    buttons?: Array<Record<string, string | undefined>>;
    placeholders: string[];
  } | null;
}

// ─── Email (Test Proof) ────────────────────────────────────────────────────

export interface EmailQcInput {
  node: ChannelNode;
  emailHtml: string;
  subjectLine: string;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  preheader: string;
  bodyText: string;
  links: Array<{ href: string; text: string; isCta: boolean }>;
  images: Array<{ src: string; alt: string }>;
  ocrText: string;
}
