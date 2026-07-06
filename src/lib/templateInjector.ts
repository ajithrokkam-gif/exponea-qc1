// ─────────────────────────────────────────────────────────────────────────────
// Template Injector Module
// Takes a REFERENCE Bloomerach Exponea JSON file and updates ONLY the
// content portions (title, message/body, URL, UTM params) based on a
// Google Sheet. Everything else (node IDs, x/y positions, consent_category,
// frequency_policy, target_platforms, ttl, …) is preserved 1:1 from the
// reference JSON.
// ─────────────────────────────────────────────────────────────────────────────

import type { GoldenRow } from "./types";

type JSONValue =
  | string
  | number
  | boolean
  | null
  | JSONValue[]
  | { [key: string]: JSONValue };

type ExponeaJSON = Record<string, JSONValue>;

export interface InjectionResult {
  updatedJson: ExponeaJSON;
  replacements: InjectionLog[];
  unmatchedNodes: UnmatchedLog[];
  unmatchedSheetRows: UnmatchedLog[];
  summary: {
    totalNodes: number;
    updatedNodes: number;
    unchangedNodes: number;
    pushUpdates: number;
    smsUpdates: number;
    whatsappUpdates: number;
    emailUpdates: number;
  };
}

export interface InjectionLog {
  node_id: number | string;
  node_name: string;
  channel: string;
  node_type: string;
  golden_key: string;
  changes: Array<{
    path: string;
    old_value: string;
    new_value: string;
  }>;
}

export interface UnmatchedLog {
  key: string;
  message: string;
  /** Extra details */
  extra?: Record<string, unknown>;
}

// ── Helpers ────────────────────────────────────────────────────────────────

/** Is a value a plain JS object (not array, not null)? */
function isObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/** Deep clone a JSON value. */
// function deepClone<T extends JSONValue>(v: T): T {
//   return JSON.parse(JSON.stringify(v)) as T;
// }

/** Safely parse a value that may be a JSON string. */
function parseMaybeJson<T = unknown>(value: unknown): T | null {
  if (value == null) return null;
  if (typeof value === "object") return value as T;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  }
  return null;
}

/** Channel type detection from Exponea node type strings. */
function nodeTypeToChannel(nodeType: string): string {
  const t = nodeType.toLowerCase();
  if (t.includes("push-notification-mobile-action") || t.includes("push") || t.includes("mobile-action"))
    return "Mobile Push";
  if (t.includes("email-action") || t.includes("email")) return "Email";
  if (t.includes("sms-action") || t === "sms" || t.includes("sms")) return "SMS";
  if (t.includes("whatsapp") || t.includes("wa-action") || t.includes("whatsapp") ) return "WhatsApp";
  // Fallback: look for keywords
  if (t.includes("push")) return "Mobile Push";
  if (t.includes("email")) return "Email";
  return nodeType;
}

/** Channel → PN/EMAIL/SMS/WHATSAPP key normalizer */
function normalizeChannel(ch: string): string {
  const lower = ch.toLowerCase().replace(/[\s-]/g, "");
  if (lower.includes("push") || lower === "pn") return "PN";
  if (lower.includes("email")) return "EMAIL";
  if (lower === "sms") return "SMS";
  if (lower.includes("whatsapp") || lower === "wa") return "WHATSAPP";
  return ch.toUpperCase();
}

/** Extract country/lan cues from a node name (e.g. "UAE - EN"). */
function extractLocaleHints(nodeName: string): { country?: string; language?: string } {
  if (!nodeName) return {};
  const match = nodeName.match(/([A-Za-z]{2,})\s*[-–_]\s*([A-Za-z]{2,})/);
  if (match) {
    return { country: match[1].toUpperCase(), language: match[2].toUpperCase() };
  }
  const out: { country?: string; language?: string } = {};
  // Look for country codes / market IDs inside the name
  const knownMarkets = ["UAE", "KSA", "SA", "KWT", "KW", "EGY", "EG", "QAT", "QA", "BH", "OM"];
  for (const m of knownMarkets) {
    if (nodeName.toUpperCase().includes(m)) {
      out.country = m.replace("SA", "KSA").replace("KW", "KWT").replace("EG", "EGY");
      break;
    }
  }
  // Language hint
  if (/\bAR\b/i.test(nodeName)) out.language = "AR";
  if (/\bEN\b/i.test(nodeName)) out.language = "EN";
  return out;
}

/**
 * Find a golden row that matches a given node by trying several key strategies.
 * Returns: match, and the key that matched.
 */
function findGolden(
  nodeName: string,
  nodeType: string,
  goldenMap: Map<string, GoldenRow>
): { row: GoldenRow | null; key: string } {
  const channel = nodeTypeToChannel(nodeType);
  const chKey = normalizeChannel(channel);
  const locale = extractLocaleHints(nodeName);

  const candidates: string[] = [];

  // 1. Full composite: COUNTRY_LANG_CHANNEL
  if (locale.country && locale.language) {
    candidates.push(`${locale.country}_${locale.language}_${chKey}`.toUpperCase());
  }
  // 2. Node name with dashes/underscores normalized
  candidates.push(`${nodeName.toUpperCase().replace(/[-\s]+/g, "_")}_${chKey}`);
  // 3. MARKET style (spaces removed): UAEE N -> UAE_EN
  candidates.push(`${nodeName.replace(/\s*[-–]\s*/g, "_").toUpperCase()}_${chKey}`);
  // 4. Remove channel suffix entirely
  candidates.push(nodeName.replace(/[-–\s]/g, "_").toUpperCase());
  // 5. Node name raw (no channel suffix)
  candidates.push(nodeName.toUpperCase().replace(/[-\s]+/g, "_"));
  // 6. Just country_lang
  if (locale.country && locale.language) {
    candidates.push(`${locale.country}_${locale.language}`.toUpperCase());
  }

  for (const key of candidates) {
    const hit = goldenMap.get(key);
    if (hit) return { row: hit, key };
  }
  return { row: null, key: candidates[0] || nodeName };
}

// ── Content Injection ──────────────────────────────────────────────────────

interface NodeInjectionPatch {
  /** Dotted path to a field inside the parsed `data` object, e.g. "title" or "message" */
  dataField?: string;
  /** Field at the node root leve, e.g. "name" */
  rootField?: string;
  value: string;
}

/**
 * Build the list of content updates for a single node based on its channel and golden row.
 */
function buildNodePatches(
  nodeType: string,
  golden: GoldenRow
): { dataPatches: NodeInjectionPatch[]; utmPatches: Array<{ name: string; value: string }> } {
  const channel = nodeTypeToChannel(nodeType);

  const dataPatches: NodeInjectionPatch[] = [];

  if (channel === "Mobile Push") {
    if (golden.title)   dataPatches.push({ dataField: "title", value: golden.title });
    if (golden.message) dataPatches.push({ dataField: "message", value: golden.message });
    if (golden.url)     dataPatches.push({ dataField: "url", value: golden.url });
    // Image for push
    if ((golden as unknown as Record<string, string>).image_url) {
      dataPatches.push({ dataField: "image", value: (golden as unknown as Record<string, string>).image_url });
    }
  } else if (channel === "SMS") {
    // SMS typically uses plain body/text field
    if (golden.message) {
      dataPatches.push({ dataField: "message", value: golden.message });
      dataPatches.push({ dataField: "text", value: golden.message });
      dataPatches.push({ dataField: "body", value: golden.message });
    }
  } else if (channel === "WhatsApp") {
    // WhatsApp template content (Infobip style fields within Exponea)
    if (golden.title)   dataPatches.push({ dataField: "template_name", value: golden.title });
    if (golden.message) dataPatches.push({ dataField: "message", value: golden.message });
    // Also set body/template_data if present
    if (golden.message) {
      dataPatches.push({ dataField: "body", value: golden.message });
    }
  } else if (channel === "Email") {
    if (golden.title)   dataPatches.push({ dataField: "subject", value: golden.title });
    if (golden.message) dataPatches.push({ dataField: "preheader", value: golden.message.substring(0, 150) });
  }

  // UTM params (applies to all channels)
  const utmPatches: Array<{ name: string; value: string }> = [];
  if (golden.utm_source)   utmPatches.push({ name: "utm_source",   value: golden.utm_source });
  if (golden.utm_campaign) utmPatches.push({ name: "utm_campaign", value: golden.utm_campaign });
  if (golden.utm_medium)   utmPatches.push({ name: "utm_medium",   value: golden.utm_medium });
  // Optional extra UTM fields
  const extraUtm = ["utm_term", "utm_content"] as const;
  for (const k of extraUtm) {
    const v = (golden as unknown as Record<string, string>)[k];
    if (v) utmPatches.push({ name: k, value: v });
  }

  return { dataPatches, utmPatches };
}

/**
 * Apply content patches to a node's `data` object (stringified JSON or plain object).
 * Returns: updated data object + list of changes that actually occurred.
 */
function applyDataPatches(
  dataRaw: JSONValue,
  patches: NodeInjectionPatch[]
): { data: unknown; changes: Array<{ path: string; old_value: string; new_value: string }> } {
  const changes: Array<{ path: string; old_value: string; new_value: string }> = [];

  const parsed = parseMaybeJson<Record<string, unknown>>(dataRaw) ?? (dataRaw as Record<string, unknown>) ?? {};

  // Copy
  const updated = { ...parsed };

  for (const p of patches) {
    if (!p.dataField) continue;
    const field = p.dataField;
    const oldVal = updated[field] !== undefined ? String(updated[field]) : "";
    if (oldVal === p.value) continue; // no change
    updated[field] = p.value;
    changes.push({ path: `data.${field}`, old_value: oldVal, new_value: p.value });
  }

  return { data: updated, changes };
}

/**
 * Update UTM params in node.url_params array (in place with logging).
 */
function applyUtmPatches(
  urlParams: Array<{ name: string; value: string }> | unknown,
  patches: Array<{ name: string; value: string }>
): { params: Array<{ name: string; value: string }>; changes: Array<{ path: string; old_value: string; new_value: string }> } {
  const changes: Array<{ path: string; old_value: string; new_value: string }> = [];
  const result: Array<{ name: string; value: string }> = Array.isArray(urlParams) ? [...urlParams] : [];

  for (const patch of patches) {
    const idx = result.findIndex((x) => x.name === patch.name);
    if (idx >= 0) {
      const old = result[idx].value;
      if (old !== patch.value) {
        result[idx].value = patch.value;
        changes.push({ path: `url_params.${patch.name}`, old_value: old, new_value: patch.value });
      }
    } else {
      result.push({ name: patch.name, value: patch.value });
      changes.push({ path: `url_params.${patch.name}`, old_value: "", new_value: patch.value });
    }
  }

  return { params: result, changes };
}

/**
 * Recursively walk any JSON tree and patch every node that matches a channel type.
 */
function injectRecursively(
  obj: JSONValue,
  goldenMap: Map<string, GoldenRow>,
  logs: InjectionLog[],
  unmatched: UnmatchedLog[],
  stats: InjectionResult["summary"]
): JSONValue {
  if (Array.isArray(obj)) {
    return obj.map((item) =>
      injectRecursively(item, goldenMap, logs, unmatched, stats)
    );
  }

  if (!isObject(obj)) return obj;

  stats.totalNodes++;

  // Is this a channel node?
  const type = obj.type;
  if (typeof type === "string") {
    const channel = nodeTypeToChannel(type);
    const isChannel =
      channel === "Mobile Push" ||
      channel === "Email" ||
      channel === "SMS" ||
      channel === "WhatsApp";

    if (isChannel) {
      const nodeName =
        typeof obj.name === "string" ? obj.name : `Node ${obj.id ?? ""}`;
      const { row: golden, key } = findGolden(nodeName, type, goldenMap);

      if (!golden) {
        unmatched.push({
          key,
          message: "No matching Google Sheet row",
          extra: {
            node_id: obj.id,
            node_name: nodeName,
            channel,
          },
        });
        stats.unchangedNodes++;
        // Still recurse into potential children
        return obj;
      }

      // Build patches
      const { dataPatches, utmPatches } = buildNodePatches(type, golden);
      if (dataPatches.length === 0 && utmPatches.length === 0) {
        stats.unchangedNodes++;
        return obj;
      }

      const log: InjectionLog = {
        node_id: (obj.id as number | string) ?? "",
        node_name: nodeName,
        channel,
        node_type: type,
        golden_key: key,
        changes: [],
      };

      // Clone node
      const next = { ...obj };

      // Apply data patches
      if (dataPatches.length > 0 && "data" in next) {
        const { data, changes } = applyDataPatches(next.data as JSONValue, dataPatches);
        if (typeof next.data === "string") {
          next.data = JSON.stringify(data, null, 4);
        } else {
          next.data = data as JSONValue;
        }
        log.changes.push(...changes);
      }

      // Apply UTM patches
      if (utmPatches.length > 0 && "url_params" in next) {
        const { params, changes } = applyUtmPatches(next.url_params, utmPatches);
        next.url_params = params as unknown as JSONValue;
        log.changes.push(...changes);
      }

      if (log.changes.length > 0) {
        logs.push(log);
        stats.updatedNodes++;
        if (channel === "Mobile Push") stats.pushUpdates++;
        else if (channel === "SMS") stats.smsUpdates++;
        else if (channel === "WhatsApp") stats.whatsappUpdates++;
        else if (channel === "Email") stats.emailUpdates++;
        // Recurse children of this node (if any)
        for (const k of Object.keys(next)) {
          next[k] = injectRecursively(next[k] as JSONValue, goldenMap, logs, unmatched, stats);
        }
        return next;
      } else {
        stats.unchangedNodes++;
      }
    }
  }

  // Recurse all object values
  const out: Record<string, JSONValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = injectRecursively(v, goldenMap, logs, unmatched, stats);
  }
  return out;
}

// ── Public API ─────────────────────────────────────────────────────────────

export function injectGoldenContent(
  referenceJson: ExponeaJSON,
  goldenMap: Map<string, GoldenRow>,
  _goldenRows: GoldenRow[] = []
): InjectionResult {
  const logs: InjectionLog[] = [];
  const unmatched: UnmatchedLog[] = [];
  const stats: InjectionResult["summary"] = {
    totalNodes: 0,
    updatedNodes: 0,
    unchangedNodes: 0,
    pushUpdates: 0,
    smsUpdates: 0,
    whatsappUpdates: 0,
    emailUpdates: 0,
  };

  const updatedJson = injectRecursively(
    referenceJson as JSONValue,
    goldenMap,
    logs,
    unmatched,
    stats
  ) as ExponeaJSON;

  // Find which golden rows were never matched
  const usedKeys = new Set(logs.map((l) => l.golden_key));

  const unmatchedSheet: UnmatchedLog[] = [];
  for (const [key, row] of goldenMap.entries()) {
    // If key was never used, flag it
    if (!usedKeys.has(key)) {
      unmatchedSheet.push({
        key,
        message: "Golden row has no matching node in reference JSON",
        extra: {
          country: row.country,
          language: row.language,
          channel: row.channel,
          title: row.title?.substring(0, 60) + (row.title.length > 60 ? "…" : ""),
        },
      });
    }
  }

  return {
    updatedJson,
    replacements: logs,
    unmatchedNodes: unmatched,
    unmatchedSheetRows: unmatchedSheet,
    summary: stats,
  };
}
