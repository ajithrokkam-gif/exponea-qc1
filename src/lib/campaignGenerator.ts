// ─────────────────────────────────────────────────────────────────────────────
// Campaign Generator Module
// Generates complete Exponea campaign JSON from Google Sheet data.
// Each row in the sheet produces a fully structured node matching the
// Bloomreach Exponea export format.
// ─────────────────────────────────────────────────────────────────────────────
import type { GoldenRow } from "./types";

export interface GeneratedNode {
  id: number;
  type: string;
  name: string;
  data: string;           // JSON string (as in Exponea exports)
  url_params: Array<{ name: string; value: string }>;
  target_platforms: Record<string, boolean>;
  priority: string;
  silent: boolean;
  ttl: null | number;
  app_inbox_enabled: boolean;
  app_inbox_expiration: number;
  app_inbox_expiration_type: string;
  app_inbox_expiration_datetime: null | string;
  application_id: null | string;
  application_id_provided_by_fe: boolean;
  communication_type: string;
  concurrency_limit: null | number;
  consent_category: string;
  consent_category_tracking: null | string;
  content_sources: Array<unknown>;
  custom_event_properties: Array<unknown>;
  frequency_policy: string;
  include_iitt: boolean;
  target_devices: string;
  throughput_policy_id: null | string;
  translations: Record<string, unknown>;
  unsubscribe_list: null | string;
  version: number;
  x: number;
  y: number;
}

export interface GeneratedCampaign {
  campaignName: string;
  generatedAt: string;
  nodes: GeneratedNode[];
  channelCounts: Record<string, number>;
  exportJson: object; // The full export-ready JSON
}

/**
 * Map GoldenRow channel to Exponea node type string.
 */
function channelToNodeType(channel: string): string {
  const lower = channel.toLowerCase().replace(/[\s-]/g, "");
  if (lower.includes("push") || lower === "pn") return "push-notification-mobile-action";
  if (lower.includes("email")) return "email-action";
  if (lower === "sms") return "sms-action";
  if (lower.includes("whatsapp") || lower === "wa") return "whatsapp-action";
  return "unknown-action";
}

/**
 * Generate the Exponea `data` JSON string for a push notification node.
 */
function buildPushDataPayload(row: GoldenRow): string {
  const payload: Record<string, unknown> = {
    title: row.title || "",
    message: row.message || "",
    action: "deeplink",
    actions: [],
    url: row.url || "",
    image: row["Image_URL"] || row.image || "",
  };

  // Add custom fields if they exist in the row
  const customFields = [
    "push_notification_platforms",
    "push_notification_priority",
    "push_notification_sound",
    "push_notification_badge",
  ];
  for (const field of customFields) {
    if ((row as Record<string, string>)[field]) {
      payload[field.replace("push_notification_", "")] = (row as Record<string, string>)[field];
    }
  }

  return JSON.stringify(payload, null, 4);
}

/**
 * Build target_platforms config based on row data.
 */
function buildTargetPlatforms(channel: string, row: GoldenRow): Record<string, boolean> {
  // Default for push: all platforms
  if (channel.includes("push") || channel === "pn") {
    const platforms = (row["target_platforms"] || "").toLowerCase();
    if (platforms.includes("ios") && !platforms.includes("android")) {
      return { android: false, huawei: false, ios: true };
    }
    if (platforms.includes("android") && !platforms.includes("ios")) {
      return { android: true, huawei: false, ios: false };
    }
    return { android: true, huawei: false, ios: true };
  }
  return { android: false, huawei: false, ios: false };
}

/**
 * Build UTM url_params from a golden row.
 * Returns exactly 5 UTM params matching the reference structure.
 */
function buildUtmParams(row: GoldenRow): Array<{ name: string; value: string }> {
  return [
    { name: "utm_source", value: row.utm_source || "Promotional" },
    { name: "utm_campaign", value: row.utm_campaign || "" },
    { name: "utm_medium", value: row.utm_medium || "PN" },
    { name: "utm_term", value: (row as Record<string, string>).utm_term || "" },
    { name: "utm_content", value: (row as Record<string, string>).utm_content || "" },
  ];
}

/**
 * Calculate node position (x, y) to create a nice grid layout.
 */
function calcPosition(index: number, totalInChannel: number, channelIndex: number): { x: number; y: number } {
  // Each channel column starts at x = 400 + channelIndex * 400
  // y positions spread vertically
  const colWidth = 400;
  const rowHeight = 400;
  const x = 400 + channelIndex * colWidth;
  const y = 200 + (index % Math.min(totalInChannel, 10)) * rowHeight;
  return { x, y };
}

/**
 * Generate a complete campaign JSON structure from golden sheet rows.
 */
export function generateCampaignFromSheet(
  rows: GoldenRow[],
  campaignName?: string,
  startId: number = 100
): GeneratedCampaign {
  // Group rows by channel to assign positions
  const channelGroups: Record<string, GoldenRow[]> = {};
  for (const row of rows) {
    const ch = row.channel || "unknown";
    if (!channelGroups[ch]) channelGroups[ch] = [];
    channelGroups[ch].push(row);
  }

  const channelOrder = Object.keys(channelGroups);
  const generatedNodes: GeneratedNode[] = [];
  const channelCounts: Record<string, number> = {};
  let nextId = startId;

  for (let chIdx = 0; chIdx < channelOrder.length; chIdx++) {
    const ch = channelOrder[chIdx];
    const chNodes = channelGroups[ch];
    const nodeType = channelToNodeType(ch);

    channelCounts[ch] = chNodes.length;

    for (let nodeIdx = 0; nodeIdx < chNodes.length; nodeIdx++) {
      const row = chNodes[nodeIdx];
      const pos = calcPosition(nodeIdx, chNodes.length, chIdx);

      const nodeName = `${row.country} - ${row.language}`;
      const dataPayload = buildPushDataPayload(row);
      const utmParams = buildUtmParams(row);
      const platforms = buildTargetPlatforms(ch, row);

      const node: GeneratedNode = {
        id: nextId++,
        type: nodeType,
        name: nodeName,
        data: dataPayload,
        url_params: utmParams,
        target_platforms: platforms,
        priority: "high",
        silent: false,
        ttl: null,
        app_inbox_enabled: false,
        app_inbox_expiration: 365,
        app_inbox_expiration_type: "relative",
        app_inbox_expiration_datetime: null,
        application_id: null,
        application_id_provided_by_fe: false,
        communication_type: "",
        concurrency_limit: null,
        consent_category: "mobile_push",
        consent_category_tracking: null,
        content_sources: [],
        custom_event_properties: [],
        frequency_policy: "unlimited-policy",
        include_iitt: false,
        target_devices: "last",
        throughput_policy_id: null,
        translations: {},
        unsubscribe_list: null,
        version: 1,
        x: pos.x,
        y: pos.y,
      };

      generatedNodes.push(node);
    }
  }

  // Build the full export-ready JSON matching the reference structure
  const exportItems = generatedNodes.map((node) => ({
    id: node.id,
    type: node.type,
    name: node.name,
    data: node.data,
    app_inbox_enabled: node.app_inbox_enabled,
    app_inbox_expiration: node.app_inbox_expiration,
    app_inbox_expiration_datetime: node.app_inbox_expiration_datetime,
    app_inbox_expiration_type: node.app_inbox_expiration_type,
    application_id: node.application_id,
    application_id_provided_by_fe: node.application_id_provided_by_fe,
    communication_type: node.communication_type,
    concurrency_limit: node.concurrency_limit,
    consent_category: node.consent_category,
    consent_category_tracking: node.consent_category_tracking,
    content_sources: node.content_sources,
    custom_event_properties: node.custom_event_properties,
    frequency_policy: node.frequency_policy,
    include_iitt: node.include_iitt,
    priority: node.priority,
    silent: node.silent,
    target_devices: node.target_devices,
    target_platforms: node.target_platforms,
    throughput_policy_id: node.throughput_policy_id,
    translations: node.translations,
    ttl: node.ttl,
    unsubscribe_list: node.unsubscribe_list,
    url_params: node.url_params,
    version: node.version,
    x: node.x,
    y: node.y,
  }));

  const exportJson = { items: exportItems };

  return {
    campaignName: campaignName || `Generated_Campaign_${new Date().toISOString().slice(0, 10)}`,
    generatedAt: new Date().toISOString(),
    nodes: generatedNodes,
    channelCounts,
    exportJson,
  };
}

/**
 * Download the generated campaign as a JSON file.
 */
export function downloadCampaignJson(campaign: GeneratedCampaign): void {
  const blob = new Blob([JSON.stringify(campaign.exportJson, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${campaign.campaignName.replace(/[^a-zA-Z0-9_]/g, "_")}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Validate that a golden row has all required fields for a given channel.
 */
export function validateGoldenRow(row: GoldenRow): string[] {
  const errors: string[] = [];

  if (!row.country) errors.push("Missing country/market");
  if (!row.language) errors.push("Missing language");
  if (!row.channel) errors.push("Missing channel");

  const ch = row.channel.toLowerCase().replace(/[\s-]/g, "");
  if (ch.includes("push") || ch === "pn") {
    if (!row.title) errors.push("Push notification missing title");
    if (!row.message) errors.push("Push notification missing message body");
  }
  if (ch.includes("email")) {
    if (!row.title) errors.push("Email missing subject line");
  }
  if (ch === "sms") {
    if (!row.message) errors.push("SMS missing message body");
  }
  if (ch.includes("whatsapp") || ch === "wa") {
    if (!row.title) errors.push("WhatsApp missing template name");
  }

  return errors;
}
