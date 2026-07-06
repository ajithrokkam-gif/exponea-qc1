// ─────────────────────────────────────────────────────────────────────────────
// Google Sheets Client — Real Integration
// Fetches sheet data via the public CSV export endpoint.
// Sheet must be shared as "Anyone with the link can view".
// ─────────────────────────────────────────────────────────────────────────────
import Papa from "papaparse";
import type { GoldenRow } from "./types";

/** Extract spreadsheet ID from a Google Sheets URL. */
export function extractSheetId(url: string): string | null {
  const match = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : null;
}

/** Extract sheet name from URL (gid parameter or #gid= fragment). */
export function extractSheetName(url: string): string | null {
  const match = url.match(/[?&]sheet=([^&]+)/) || url.match(/#gid=(\d+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * Fetch a Google Sheet as CSV using the public export endpoint.
 * Works for sheets shared as "Anyone with the link can view".
 */
export async function fetchSheetAsCsv(
  sheetUrl: string,
  sheetName?: string
): Promise<string> {
  const sheetId = extractSheetId(sheetUrl);
  if (!sheetId) {
    throw new Error("Invalid Google Sheets URL. Expected format: https://docs.google.com/spreadsheets/d/{ID}/...");
  }

  // Try the gviz endpoint first (more reliable for public sheets)
  let url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv`;
  if (sheetName) {
    url += `&sheet=${encodeURIComponent(sheetName)}`;
  }

  let response: Response;

  try {
    response = await fetch(url);
  } catch (fetchErr: unknown) {
    // gviz CORS failure — try export endpoint
    console.warn("[gsheet] gviz fetch failed, trying /export endpoint:", fetchErr);
    url = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv`;
    if (sheetName) {
      url += `&sheet=${encodeURIComponent(sheetName)}`;
    }
    response = await fetch(url);
  }

  // Fallback to /export endpoint if gviz fails
  if (!response.ok) {
    url = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv`;
    if (sheetName) {
      url += `&sheet=${encodeURIComponent(sheetName)}`;
    }
    response = await fetch(url);
  }

  if (!response.ok) {
    throw new Error(
      `Failed to fetch sheet (HTTP ${response.status}). Make sure the sheet is shared as "Anyone with the link can view".`
    );
  }

  const text = await response.text();
  console.log(`[gsheet] Fetched ${text.length} chars from sheet`);
  return text;
}

/**
 * Parse the CSV into GoldenRow objects.
 *
 * Supports TWO column mapping strategies:
 *
 * 1) Standard: Country, Language, Channel, Title, Message, URL, UTM_Source, UTM_Campaign, UTM_Medium
 *
 * 2) The actual H&M sheet structure:
 *    MARKET (composite key like "UAE_EN_PN"),
 *    LANG, CHANNEL,
 *    Golden Title, Golden Message Body, Golden Expected Deeplink / URL,
 *    UTM Campaign
 *
 * We detect which format by looking at the first few header column names.
 */
export function parseGoldenCsv(csv: string): GoldenRow[] {
  console.log("[gsheet] Raw CSV (first 500 chars):", csv.substring(0, 500));
  const result = Papa.parse<Record<string, string>>(csv, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });

  if (result.errors.length > 0) {
    console.warn("CSV parse warnings:", result.errors);
  }

  if (result.data.length > 0) {
    console.log("[gsheet] First raw row:", result.data[0]);
    console.log("[gsheet] Headers found:", Object.keys(result.data[0]));
  }

  // Detect the column format by checking the first row's keys
  const firstRow = result.data[0];
  const headers = firstRow ? Object.keys(firstRow) : [];

  const hasMarketColumn = headers.some((h) => /^MARKET$/i.test(h));
  const hasGoldenColumns = headers.some((h) => /golden/i.test(h));

  if (hasMarketColumn) {
    // ── H&M Sheet format: MARKET, LANG, CHANNEL, Golden Title, Golden Message Body, etc. ──
    return result.data.map((row) => {
      // MARKET is the composite key: "UAE_EN_PN"
      const market = (row.MARKET || row.market || "").trim();
      const parts = market.split("_");

      // Determine country from market prefix (e.g. "UAE" from "UAE_EN_PN")
      let country = parts[0] || "";
      // Language might be in the LANG column or in the market key
      const lang = (row.LANG || row.lang || parts[1] || "").toUpperCase();
      // Channel from CHANNEL column or from market suffix
      const rawChannel = row.CHANNEL || row.channel || parts.slice(2).join("_") || "";

      return {
        country,
        language: lang,
        channel: rawChannel,
        title: row["Golden Title"] || row["golden_title"] || row["golden title"] || "",
        message: row["Golden Message Body"] || row["golden_message_body"] || row["golden message body"] || "",
        url: row["Golden Expected Deeplink / URL"]
              || row["Golden Expected Deeplink"]
              || row["golden_expected_deeplink"]
              || row["golden_expected_url"]
              || row["golden expected url"]
              || "",
        utm_source: "",
        utm_campaign: row["UTM Campaign"] || row["utm_campaign"] || row["UTM_Campaign"] || "",
        utm_medium: "",
        // Keep raw row data for reference
        ...row,
      };
    });
  } else if (hasGoldenColumns) {
    // ── Any sheet with "golden" in the column names — build from whatever columns exist ──
    return result.data.map((row) => {
      // Try to extract country/language from any "Country", "Market", "Region" etc.
      const country = row.Country || row.country || row.Market || row.market || row.REGION || "";
      const lang = row.Language || row.language || row.Lang || row.lang || row.LOCALE || "";
      const ch = row.Channel || row.channel || row.CHANNEL || "";

      return {
        country,
        language: lang,
        channel: ch,
        title: findFirstKey(row, ["Golden Title", "golden_title", "Title", "title"]),
        message: findFirstKey(row, ["Golden Message Body", "golden_message_body", "Message", "message", "Body", "body"]),
        url: findFirstKey(row, [
          "Golden Expected Deeplink / URL",
          "Golden Expected Deeplink",
          "golden_expected_deeplink",
          "Golden URL",
          "golden_url",
          "URL",
          "url",
          "Link",
          "link",
        ]),
        utm_source: findFirstKey(row, ["UTM_Source", "utm_source", "UTM Source", "Utm Source"]),
        utm_campaign: findFirstKey(row, ["UTM Campaign", "UTM_Campaign", "utm_campaign", "Utm Campaign"]),
        utm_medium: findFirstKey(row, ["UTM_Medium", "utm_medium", "UTM Medium", "Utm Medium"]),
        ...row,
      };
    });
  } else {
    // ── Standard (original) format ──
    return result.data.map((row) => ({
      country: row.Country ?? row.country ?? "",
      language: row.Language ?? row.language ?? "",
      channel: row.Channel ?? row.channel ?? "",
      title: row.Title ?? row.title ?? "",
      message: row.Message ?? row.message ?? row.Body ?? "",
      url: row.URL ?? row.url ?? row.Link ?? "",
      utm_source: row.UTM_Source ?? row.utm_source ?? "",
      utm_campaign: row.UTM_Campaign ?? row.utm_campaign ?? "",
      utm_medium: row.UTM_Medium ?? row.utm_medium ?? "",
      ...row,
    }));
  }
}

/** Find the first key that exists in the row object (case-insensitive fuzzy). */
function findFirstKey(row: Record<string, string>, keys: string[]): string {
  for (const key of keys) {
    if (row[key] !== undefined) return row[key];
    // Also try case-insensitive match
    const found = Object.keys(row).find(
      (k) => k.toLowerCase() === key.toLowerCase()
    );
    if (found) return row[found];
  }
  return "";
}

/** Build a lookup map keyed by "COUNTRY_LANGUAGE_CHANNEL". */
export function buildGoldenMap(rows: GoldenRow[]): Map<string, GoldenRow> {
  const map = new Map<string, GoldenRow>();
  for (const row of rows) {
    // Use the MARKET composite key if available (it's stored in the raw row data)
    const market = (row as Record<string, string>)["MARKET"] || (row as Record<string, string>)["market"];
    if (market) {
      const key = market.toUpperCase().trim();
      map.set(key, row);
    }

    // Also build key from country_language_channel
    const ch = normalizeChannel(row.channel);
    const key = `${row.country}_${row.language}_${ch}`.toUpperCase().replace(/\s+/g, "");
    map.set(key, row);
  }
  return map;
}

/** Normalize channel names to match our ChannelType enum and the golden sheet keys. */
function normalizeChannel(ch: string): string {
  const lower = ch.toLowerCase().replace(/[\s-]/g, "");
  if (lower.includes("push") || lower === "pn") return "PN";
  if (lower.includes("email")) return "EMAIL";
  if (lower === "sms") return "SMS";
  if (lower.includes("whatsapp") || lower === "wa") return "WHATSAPP";
  return ch.toUpperCase().replace(/\s+/g, "");
}

/** Convert our ChannelType to the normalized key used in the golden map. */
export function channelToGoldenKey(channel: string): string {
  return normalizeChannel(channel);
}

/** High-level: fetch + parse + build map in one call. */
export async function loadGoldenSheet(sheetUrl: string): Promise<{
  rows: GoldenRow[];
  map: Map<string, GoldenRow>;
  sheetId: string;
}> {
  const sheetId = extractSheetId(sheetUrl);
  if (!sheetId) throw new Error("Invalid Google Sheets URL");

  const sheetName = extractSheetName(sheetUrl);
  const csv = await fetchSheetAsCsv(sheetUrl, sheetName || undefined);
  const rows = parseGoldenCsv(csv);
  const map = buildGoldenMap(rows);

  console.log("[gsheet] Map keys:", Array.from(map.keys()));
  console.log("[gsheet] First row data:", rows.length > 0 ? rows[0] : "empty");

  return { rows, map, sheetId };
}
