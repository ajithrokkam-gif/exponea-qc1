// ─────────────────────────────────────────────────────────────────────────────
// Agent 1 — Scanner Agent
// Parses Bloomreach Exponea campaign export JSON and discovers channel nodes.
// ─────────────────────────────────────────────────────────────────────────────
import type { ChannelNode, ChannelType, ScanResult, UtmParam } from "../types";

export const CHANNEL_TYPES: Record<string, ChannelType> = {
  "push-notification-mobile-action": "Mobile Push",
  "push-notification-action": "Mobile Push",
  "email-action": "Email",
  "sms-action": "SMS",
  "whatsapp-action": "WhatsApp",
  // WhatsApp nodes in Exponea use "send-mobile-messaging-action" with message.channel="whatsapp"
  "send-mobile-messaging-action": "WhatsApp",
};

const CHANNEL_ICONS: Record<ChannelType, string> = {
  "Mobile Push": "📲",
  Email: "📧",
  SMS: "💬",
  WhatsApp: "🟢",
};

export { CHANNEL_ICONS };

function safeParse<T = unknown>(value: unknown): T | null {
  if (value == null) return null;
  if (typeof value === "object") return value as T;
  if (typeof value === "string") {
    try { return JSON.parse(value) as T; } catch { return null; }
  }
  return null;
}

function parseLocale(nodeName: string): { country?: string; language?: string } {
  if (!nodeName) return {};
  const m = nodeName.match(/([A-Za-z]{2,})\s*[-–]\s*([A-Za-z]{2,})/);
  if (m) return { country: m[1].toUpperCase(), language: m[2].toUpperCase() };
  if (/\bAR\b/i.test(nodeName)) return { language: "AR" };
  if (/\bEN\b/i.test(nodeName)) return { language: "EN" };
  return {};
}

function extractUtm(raw: unknown): UtmParam[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .filter((x) => x && typeof x === "object" && "name" in x)
      .map((x) => ({ name: String(x.name), value: String(x.value ?? "") }));
  }
  if (typeof raw === "object") {
    return Object.entries(raw as Record<string, unknown>).map(([name, value]) => ({
      name,
      value: String(value ?? ""),
    }));
  }
  return [];
}

function walkForChannelNodes(root: unknown, acc: ChannelNode[] = []): ChannelNode[] {
  if (!root || typeof root !== "object") return acc;
  if (Array.isArray(root)) {
    for (const item of root) walkForChannelNodes(item, acc);
    return acc;
  }

  const obj = root as Record<string, unknown>;
  const nodeType = typeof obj.type === "string" ? obj.type : "";
  let channel = CHANNEL_TYPES[nodeType];

  // ── WhatsApp detection: "send-mobile-messaging-action" with message.channel="whatsapp" ──
  if (!channel && nodeType === "send-mobile-messaging-action") {
    const msg = (obj as Record<string, unknown>).message as Record<string, unknown> | undefined;
    if (typeof msg?.channel === "string" && msg.channel.toLowerCase() === "whatsapp") {
      channel = "WhatsApp";
    }
  }

  if (channel) {
    const dataPayload = safeParse<Record<string, unknown>>(obj.data) ?? {};
    const msgObj = (obj as Record<string, unknown>).message as Record<string, unknown> | undefined;

    const title = String(dataPayload.title ?? dataPayload.template_name ?? obj.name ?? "");
    
    // For WhatsApp: extract from message.translations[""].body if available
    let message = String(dataPayload.message ?? dataPayload.body ?? dataPayload.text ?? "");
    if (!message && channel === "WhatsApp" && msgObj) {
      const translations = msgObj.translations as Record<string, unknown> | undefined;
      if (translations?.[""]) {
        const t = translations[""] as Record<string, unknown>;
        message = String(t.body ?? t.text ?? "");
      }
      // If message has type "template", the body is empty — template content comes from Infobip
      if (typeof msgObj.type === "string" && msgObj.type === "template") {
        message = message || "(template body — fetch from Infobip)";
      }
    }

    const url = String(dataPayload.url ?? dataPayload.deeplink ?? dataPayload.link ?? "");
    const image =
      String(dataPayload.image ?? dataPayload.image_url ?? "") ||
      String((obj as Record<string, unknown>).image ?? "");
    const utmRaw =
      obj.url_params ?? (obj as Record<string, unknown>).urlParams ?? dataPayload.utm_params;
    const name = String(obj.name ?? `Node ${obj.id ?? ""}`);
    const locale = parseLocale(name);

    if (image) {
      console.log(`[Scanner] ✓ Found image for ${name} (ID: ${obj.id}): ${image.substring(0, 80)}...`);
    }

    acc.push({
      node_id: (obj.id as number | string) ?? `auto_${acc.length}`,
      node_name: name,
      channel,
      type: nodeType,
      title,
      message,
      url,
      image,
      utm_params: extractUtm(utmRaw),
      target_platforms: (obj.target_platforms as Record<string, unknown>) || undefined,
      country: locale.country,
      language: locale.language,
    });
  }

  for (const key of ["items", "nodes", "data", "children", "actions", "flows", "scenarios"]) {
    if (key in obj) walkForChannelNodes(obj[key], acc);
  }
  return acc;
}

export function scanExponeaJson(data: unknown): ScanResult {
  const allNodes = walkForChannelNodes(data);
  const channels: Record<ChannelType, ChannelNode[]> = {
    "Mobile Push": [],
    Email: [],
    SMS: [],
    WhatsApp: [],
  };
  for (const n of allNodes) channels[n.channel].push(n);
  return { total_nodes: allNodes.length, channels, all_nodes: allNodes };
}
