// ─────────────────────────────────────────────────────────────────────────────
// PRIMARY Grammar Engine — CRM-focused (always runs, deterministic)
// LanguageTool is tried as a bonus supplement (via GET to bypass CORS)
// Agent 2b — Link + UTM validation
// Agent 2c — Content match against golden sheet
// ─────────────────────────────────────────────────────────────────────────────
import type {
  ChannelNode,
  ContentMatchResult,
  GoldenRow,
  LinkCheck,
  SpellIssue,
  UtmCheck,
} from "../types.js";

// ═══════════════════════════════════════════════════════════════════════════
// GRAMMAR ENGINE — ALWAYS RUNS FIRST
// ═══════════════════════════════════════════════════════════════════════════

/** Strip Jinja2 / Bloomreach template tags + HTML, preserve emoji. */
function stripTemplates(text: string): string {
  return text
    .replace(/\{\{[\s\S]*?\}\}/g, " PLACEHOLDER ")
    .replace(/\{%[\s\S]*?%\}/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isArabic(text: string): boolean {
  if (!text) return false;
  const arabic = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const total = text.replace(/\s/g, "").length;
  return total > 0 && arabic / total > 0.3;
}

// ── Noun lexicon ───────────────────────────────────────────────────────────

const _NOUNS = new Set([
  "vanity", "wardrobe", "dress", "shirt", "shoes", "bag", "cart", "order",
  "price", "sale", "store", "shop", "style", "look", "collection", "summer",
  "winter", "item", "product", "website", "app", "account", "email", "address",
  "phone", "name", "family", "friend", "team", "house", "car", "dog", "wallet",
  "skin", "face", "hair", "body", "kitchen", "living", "room", "bedroom",
  "garden", "office", "closet", "makeup", "perfume", "watch", "jewelry",
  "accessory", "outfit", "shoe", "coat", "jacket", "jeans", "pants", "skirt",
  "handbag", "backpack", "luggage", "furniture", "couch", "table", "chair",
  "lamp", "mirror", "shelf", "rug", "pillow", "blanket", "curtain",
]);

const _VERBS = new Set([
  "are", "can", "will", "should", "must", "may", "do", "did", "have", "had",
  "were", "was", "go", "get", "see", "find", "shop", "buy", "save", "love",
  "know", "like", "want", "need", "help", "try", "make", "take", "call",
  "visit", "check", "click", "tap", "explore", "discover", "enjoy", "start",
  "begin", "come", "going", "looking", "waiting", "coming",
]);

function isKnownNoun(w: string): boolean { return _NOUNS.has(w.toLowerCase()); }
function isKnownVerb(w: string): boolean { return _VERBS.has(w.toLowerCase()); }

// ── Primary grammar check (always runs) ────────────────────────────────────

interface GrammarRule {
  /** Human-readable id for UI */
  id: string;
  /** Regex to match (will be tested with .exec in a loop) */
  regex: RegExp;
  /** Severity */
  severity: SpellIssue["severity"];
  /** Short label for the error text */
  label: string;
  /** Explanation shown to user */
  message: string;
  /** Optional single suggestion (string) or array */
  suggestion?: string;
  /** Only match if the captured group passes this check */
  condition?: (match: RegExpExecArray) => boolean;
}

const GRAMMAR_RULES: GrammarRule[] = [
  // ── YOU → YOUR (most important CRM rule) ──────────────────────────────
  {
    id: "YOU_YOUR_NOUN",
    regex: /\b(you)\s+([a-z\u00C0-\u00FF]{3,})(?=[\s!.,?;:]|$)/gi,
    severity: "ERROR",
    label: "you → your before noun",
    message: "Grammar: 'you' is a pronoun. Before a noun like '{word}', use the possessive 'your'.",
    suggestion: "your",
    condition: (m) => {
      const next = m[2].toLowerCase();
      return isKnownNoun(next) || (!isKnownVerb(next) && next.length >= 4);
    },
  },

  // ── you're / your confusion ───────────────────────────────────────────
  {
    id: "YOUR_WELCOME",
    regex: /\b(your)\s+(welcome)\b/gi,
    severity: "ERROR",
    label: "your welcome → you're welcome",
    message: "Grammar: 'your' is possessive — this should be \"you're welcome\" (you are welcome).",
    suggestion: "you're welcome",
  },
  {
    id: "YOURE_APOSTROPHE",
    regex: /\b(youre)\b/gi,
    severity: "ERROR",
    label: "youre → you're",
    message: "Missing apostrophe: should be \"you're\".",
    suggestion: "you're",
  },
  {
    id: "YOUR_GOING",
    regex: /\b(your)\s+(going|coming|looking|waiting|doing|making|taking|getting|trying|feeling|watching)\b/gi,
    severity: "ERROR",
    label: "your → you're before -ing verb",
    message: "Grammar: before -ing verbs, use \"you're\" (you are), not \"your\".",
    suggestion: "you're",
  },

  // ── Missing "are" in progressive ──────────────────────────────────────
  {
    id: "YOU_VERBING_NEEDS_ARE",
    regex: /\b(you)\s+(going|coming|looking|waiting|doing|making|taking|getting|trying|feeling|watching|shopping|buying|saving|loving|missing)\b/gi,
    severity: "ERROR",
    label: "you + -ing → you're + -ing",
    message: "Grammar: missing auxiliary verb. Use \"you're {word}\" (you are) or \"you are {word}\".",
    suggestion: "you're",
  },

  // ── their / there / they're ───────────────────────────────────────────
  {
    id: "THEIR_IS",
    regex: /\b(their)\s+(is|are|was|were|will|can|should|must|may|might|could|would|has|have)\b/gi,
    severity: "ERROR",
    label: "their → there before verb",
    message: "Grammar: 'their' is possessive. Before a verb, use 'there'.",
    suggestion: "there",
  },
  {
    id: "THERE_NOUN",
    regex: /\b(there)\s+(car|house|phone|bag|shoes|dress|style|wardrobe|vanity|order|cart|skin|face|hair|watch|outfit)\b/gi,
    severity: "ERROR",
    label: "there → their before noun",
    message: "Grammar: 'there' points to a location. Before a noun like '{word}', did you mean 'their' (possessive)?",
    suggestion: "their",
  },

  // ── Subject-verb agreement ────────────────────────────────────────────
  {
    id: "PRICES_BEGINS",
    regex: /\b(prices?|buys?|deals?|offers?|styles?)\s+(begins)\b/gi,
    severity: "ERROR",
    label: "plural + begins → start",
    message: "Plural subject needs 'start' not 'begins'. Correct: \"{match1} start\"",
    suggestion: "start",
  },
  {
    id: "PEOPLE_IS",
    regex: /\b(people|children|men|women)\s+(is|was|has)\b/gi,
    severity: "ERROR",
    label: "people is → people are",
    message: "Subject-verb agreement: '{match1}' is plural, use 'are' not 'is'.",
    suggestion: "are",
  },

  // ── Common spelling errors ────────────────────────────────────────────
  { id: "RECIEVE", regex: /\brecieve\b/gi, severity: "ERROR", label: "recieve → receive", message: "Spelling: receive", suggestion: "receive" },
  { id: "SEPERATE", regex: /\bseperate\b/gi, severity: "ERROR", label: "seperate → separate", message: "Spelling: separate", suggestion: "separate" },
  { id: "ACCOMODATE", regex: /\baccomodate\b/gi, severity: "ERROR", label: "accomodate → accommodate", message: "Spelling: accommodate", suggestion: "accommodate" },
  { id: "OCCASSION", regex: /\boccassion\b/gi, severity: "ERROR", label: "occassion → occasion", message: "Spelling: occasion", suggestion: "occasion" },
  { id: "DEFINATELY", regex: /\bdefinately\b/gi, severity: "ERROR", label: "definately → definitely", message: "Spelling: definitely", suggestion: "definitely" },
  { id: "INDEPENDANT", regex: /\bindependant\b/gi, severity: "ERROR", label: "independant → independent", message: "Spelling: independent", suggestion: "independent" },
  { id: "MILLENIUM", regex: /\bmillenium\b/gi, severity: "ERROR", label: "millenium → millennium", message: "Spelling: millennium", suggestion: "millennium" },
  { id: "EMBARRASS", regex: /\bembarass(?:ed|ing|ment)?\b/gi, severity: "ERROR", label: "embarass → embarrass", message: "Spelling: embarrass (double r, double s)", suggestion: "embarrass" },
  { id: "TEH", regex: /\bteh\b/gi, severity: "ERROR", label: "teh → the", message: "Typo: did you mean 'the'?", suggestion: "the" },
  { id: "ADN", regex: /\badn\b/gi, severity: "ERROR", label: "adn → and", message: "Typo: did you mean 'and'?", suggestion: "and" },
  { id: "WAHT", regex: /\bwaht\b/gi, severity: "ERROR", label: "waht → what", message: "Typo: did you mean 'what'?", suggestion: "what" },
  { id: "WIH", regex: /\bwih\b/gi, severity: "ERROR", label: "wih → with", message: "Typo: did you mean 'with'?", suggestion: "with" },

  // ── Article errors ────────────────────────────────────────────────────
  {
    id: "A_AN_DOUBLE",
    regex: /\ba\s+(an\s+[aeiou])/gi,
    severity: "ERROR",
    label: "a an → an",
    message: "Duplicate article: remove 'a' before 'an'.",
    suggestion: "an",
  },
  {
    id: "AN_CONSONANT",
    regex: /\ban\s+([b-df-hj-np-tv-z][a-z]{3,})\b/gi,
    severity: "ERROR",
    label: "an before consonant → a",
    message: "Use 'a' before consonants, 'an' only before vowel sounds.",
    suggestion: "a",
    condition: (m) => {
      const w = m[1].toLowerCase();
      return !isKnownNoun(w); // Don't flag known nouns that start with consonants (could be acronyms)
    },
  },

  // ── Duplicate words ───────────────────────────────────────────────────
  {
    id: "DUPLICATE_WORD",
    regex: /\b(\w{2,})\s+\1\b/gi,
    severity: "ERROR",
    label: "duplicate word",
    message: "Duplicate word — remove one.",
  },

  // ── CRM CTA typos ─────────────────────────────────────────────────────
  {
    id: "CLICK_HEAR",
    regex: /\bclick\s+hear\b/gi,
    severity: "ERROR",
    label: "click hear → click here",
    message: "Did you mean 'click here'?",
    suggestion: "click here",
  },
  {
    id: "SHOPE_NOW",
    regex: /\bshope\s+now\b/gi,
    severity: "ERROR",
    label: "shope → shop",
    message: "Did you mean 'shop now'?",
    suggestion: "shop now",
  },
  {
    id: "AVALIABLE",
    regex: /\bavali?able\b/gi,
    severity: "ERROR",
    label: "avaliable → available",
    message: "Spelling: available",
    suggestion: "available",
  },

  // ─── Formatting ───────────────────────────────────────────────────────
  {
    id: "DOUBLE_SPACE",
    regex: /\s{2,}/g,
    severity: "STYLE",
    label: "double space",
    message: "Multiple spaces — use single space.",
    suggestion: " ",
  },
  {
    id: "MULTI_PUNCT",
    regex: /([.!?])\1{2,}/g,
    severity: "STYLE",
    label: "excessive punctuation",
    message: "Excessive punctuation — use single.",
  },
  {
    id: "SPACE_PUNCT",
    regex: /\s+([.!?,;:])/g,
    severity: "STYLE",
    label: "space before punctuation",
    message: "Remove space before punctuation.",
  },

  // ─── Spam risk ────────────────────────────────────────────────────────
  {
    id: "SPAM_FREE",
    regex: /\bfre{2,}e+\b/gi,
    severity: "WARNING",
    label: "spam: FREE",
    message: "Possible spam trigger: 'FREE' with repeated letters.",
    suggestion: "free",
  },
  {
    id: "EXCESSIVE_EXCLAM",
    regex: /(!){3,}/g,
    severity: "WARNING",
    label: "excessive !!!",
    message: "Excessive exclamation marks — spam risk.",
    suggestion: "!",
  },
];

/**
 * Run the primary grammar engine on ONE string.
 * This ALWAYS runs — it is not a fallback.
 */
export function runPrimaryGrammar(text: string): SpellIssue[] {
  if (!text) return [];

  const issues: SpellIssue[] = [];
  let idCounter = 0;

  for (const rule of GRAMMAR_RULES) {
    rule.regex.lastIndex = 0;
    let m: RegExpExecArray | null;

    while ((m = rule.regex.exec(text)) !== null) {
      if (m[0].length === 0) { rule.regex.lastIndex++; continue; }

      // Optional condition check
      if (rule.condition && !rule.condition(m)) continue;

      const suggestions: string[] = [];
      if (rule.suggestion) {
        // If suggestion is a single string, use it. If match groups are referenced, interpolate.
        let sugg = rule.suggestion;
        if (sugg.includes("{match1}")) sugg = sugg.replace("{match1}", m[1] || "");
        if (sugg.includes("{word}")) sugg = sugg.replace("{word}", m[2] || m[1] || "");
        suggestions.push(sugg);
      }

      issues.push({
        field: "title" as const, // caller overrides
        offset: m.index,
        length: m[0].length,
        error_text: m[0],
        context: text.substring(Math.max(0, m.index - 20), Math.min(text.length, m.index + m[0].length + 20)),
        message: rule.message.replace("{word}", m[2] || m[1] || "").replace("{match1}", m[1] || ""),
        suggestions,
        severity: rule.severity,
        rule_id: "CRM_" + rule.id,
      });

      idCounter++;
      if (idCounter > 80) break; // safety ceiling
    }
    if (idCounter > 80) break;
  }

  return dedupeIssues(issues);
}

function dedupeIssues(issues: SpellIssue[]): SpellIssue[] {
  const seen = new Map<string, SpellIssue>();
  for (const issue of issues.sort((a, b) => a.offset - b.offset)) {
    const rangeKey = `${issue.offset}-${issue.length}`;
    const existing = seen.get(rangeKey);
    // Keep the more severe issue if overlapping
    if (!existing || severityRank(issue.severity) > severityRank(existing.severity)) {
      seen.set(rangeKey, issue);
    }
  }
  return Array.from(seen.values());
}

function severityRank(s: SpellIssue["severity"]): number {
  if (s === "ERROR") return 3;
  if (s === "WARNING") return 2;
  return 1; // STYLE
}

// ═══════════════════════════════════════════════════════════════════════════
// LANGUAGE TOOL — BONUS SUPPLEMENT (GET to bypass CORS preflight)
// ═══════════════════════════════════════════════════════════════════════════

async function tryLanguageTool(text: string): Promise<SpellIssue[]> {
  // Try GET first (no CORS preflight needed)
  const encoded = encodeURIComponent(text.substring(0, 4000));
  const url = `https://api.languagetool.org/v2/check?language=en-US&text=${encoded}`;

  try {
    const res = await fetch(url, { mode: "cors" });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      matches?: Array<{
        message: string;
        offset: number;
        length: number;
        rule: { id: string; issueType?: string; category?: { id: string } };
        replacements?: Array<{ value: string }>;
      }>;
    };
    return (json.matches || []).map((m) => ({
      field: "title" as const,
      offset: m.offset,
      length: m.length,
      error_text: text.substr(m.offset, m.length),
      context: text.substr(Math.max(0, m.offset - 15), m.length + 30),
      message: m.message,
      suggestions: (m.replacements || []).slice(0, 3).map((r) => r.value),
      severity: (m.rule.issueType === "misspelling" || m.rule.id.includes("SPELL") ? "ERROR" : "WARNING") as SpellIssue["severity"],
      rule_id: "LT_" + m.rule.id,
    }));
  } catch {
    return [];
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// PUBLIC API
// ═══════════════════════════════════════════════════════════════════════════

export interface SpellCheckOptions {
  fieldName?: "title" | "message";
}

/**
 * Main entry: grammar + spell check ANY text.
 * Always runs CRM grammar engine. Tries LanguageTool as bonus.
 */
export async function checkText(
  rawText: string,
  options: SpellCheckOptions = {}
): Promise<SpellIssue[]> {
  const { fieldName = "title" } = options;
  if (!rawText) return [];
  if (isArabic(rawText)) return [];

  const clean = stripTemplates(rawText);
  if (!clean) return [];

  // ── 1. PRIMARY: CRM grammar engine (always runs) ──
  const primaryIssues = runPrimaryGrammar(clean);

  // ── 2. BONUS: LanguageTool (optional, fire-and-forget) ──
  let ltIssues: SpellIssue[] = [];
  try {
    ltIssues = await tryLanguageTool(clean);
  } catch { /* ignore */ }

  // ── 3. Merge: primary always wins, LT fills gaps ──
  const primaryRanges = new Set<string>();
  for (const p of primaryIssues) {
    for (let i = p.offset; i < p.offset + p.length; i++) primaryRanges.add(String(i));
  }

  const merged = [...primaryIssues];
  for (const lt of ltIssues) {
    let overlaps = false;
    for (let i = lt.offset; i < lt.offset + lt.length; i++) {
      if (primaryRanges.has(String(i))) { overlaps = true; break; }
    }
    if (!overlaps) merged.push(lt);
  }

  // Assign correct field name
  for (const issue of merged) issue.field = fieldName;

  return merged;
}

export async function checkSpellingGrammar(node: ChannelNode): Promise<SpellIssue[]> {
  const issues: SpellIssue[] = [];
  if (node.title) {
    issues.push(...(await checkText(node.title, { fieldName: "title" })));
  }
  if (node.message) {
    issues.push(...(await checkText(node.message, { fieldName: "message" })));
  }
  return issues;
}

export async function checkGoldenRowSpelling(golden: GoldenRow | null): Promise<SpellIssue[]> {
  if (!golden) return [];
  const issues: SpellIssue[] = [];
  if (golden.title) {
    issues.push(...(await checkText(golden.title, { fieldName: "title" })));
  }
  if (golden.message) {
    issues.push(...(await checkText(golden.message, { fieldName: "message" })));
  }
  return issues;
}

// ─── Link Validation ───────────────────────────────────────────────────────
export function validateUrl(url: string): LinkCheck {
  if (!url) return { url, scheme: "", status: "NOT_CHECKED", message: "No URL provided", valid: null };
  try {
    const parsed = new URL(url);
    const scheme = parsed.protocol.replace(":", "");
    if (scheme === "http" || scheme === "https") {
      return { url, scheme, status: "OK", message: `Valid ${scheme.toUpperCase()} URL — host: ${parsed.host}`, valid: true };
    }
    return { url, scheme, status: "DEEPLINK", message: `App deep link (${scheme}://) — requires manual QA in app`, valid: null };
  } catch {
    return { url, scheme: "", status: "INVALID", message: "Malformed URL — cannot parse", valid: false };
  }
}

// ─── UTM Validation ────────────────────────────────────────────────────────
const REQUIRED_UTM = ["utm_source", "utm_campaign", "utm_medium"];
export function validateUtm(node: ChannelNode, golden?: GoldenRow | null): UtmCheck {
  const params: Record<string, string> = {};
  for (const p of node.utm_params || []) params[p.name] = p.value;
  const issues: string[] = [];
  const missing_required: string[] = [];
  for (const key of REQUIRED_UTM) {
    const v = params[key];
    if (!v || !v.trim()) { missing_required.push(key); issues.push(`Missing required: ${key}`); }
    else if (/\s/.test(v.trim())) issues.push(`${key} contains whitespace — encode or remove`);
  }
  if (golden) {
    for (const [key, expected] of [["utm_source", golden.utm_source], ["utm_campaign", golden.utm_campaign], ["utm_medium", golden.utm_medium]] as const) {
      if (!expected) continue;
      const actual = params[key] || "";
      if (actual && actual.toLowerCase() !== expected.toLowerCase()) issues.push(`${key} MISMATCH: got "${actual}", expected "${expected}"`);
    }
  }
  return { utm_params: params, issues, missing_required, valid: issues.length === 0 };
}

// ─── Content Matching ──────────────────────────────────────────────────────
function norm(s: string | undefined | null): string { return (s || "").trim().toLowerCase(); }
export function matchContent(node: ChannelNode, golden: GoldenRow | null): ContentMatchResult {
  if (!golden) return { title_match: null, message_match: null, url_match: null, utm_campaign_match: null, utm_source_match: null, utm_medium_match: null, sheet_found: false };
  const utmMap: Record<string, string> = {};
  for (const p of node.utm_params || []) utmMap[p.name] = p.value;
  return {
    sheet_found: true,
    title_match: norm(node.title) === norm(golden.title),
    message_match: norm(node.message) === norm(golden.message),
    url_match: norm(node.url) === norm(golden.url),
    utm_source_match: norm(utmMap.utm_source) === norm(golden.utm_source),
    utm_campaign_match: norm(utmMap.utm_campaign) === norm(golden.utm_campaign),
    utm_medium_match: norm(utmMap.utm_medium) === norm(golden.utm_medium),
  };
}

// ─── Overall status ────────────────────────────────────────────────────────
export function computeOverall(
  spell: SpellIssue[],
  gsheetSpell: SpellIssue[],
  link: LinkCheck,
  image: LinkCheck,
  utm: UtmCheck,
  content: ContentMatchResult
): "PASS" | "WARNING" | "ERROR" {
  const allSpell = [...spell, ...gsheetSpell];
  const hasError = allSpell.some((s) => s.severity === "ERROR") || link.valid === false || image.valid === false || !utm.valid;
  if (hasError) return "ERROR";
  const hasWarning = allSpell.length > 0 || link.status === "DEEPLINK" || image.status === "DEEPLINK" ||
    (content.sheet_found && (content.title_match === false || content.message_match === false || content.url_match === false || content.utm_campaign_match === false));
  if (hasWarning) return "WARNING";
  return "PASS";
}
