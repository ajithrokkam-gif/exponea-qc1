// ─────────────────────────────────────────────────────────────────────────────
// Infobip WhatsApp API Client
// Fetches WhatsApp template content by template name.
//
// Primary endpoint (account-level, filter by name):
//   GET /whatsapp/2/templates?name={templateName}
//   Docs: https://www.infobip.com/docs/api/channels/whatsapp/whatsapp-service-management/whatsapp-template-management/get-account-whatsapp-templates
//
// Fallback endpoint (sender-level, fetch all then filter client-side):
//   GET /whatsapp/2/senders/{sender}/templates
// ─────────────────────────────────────────────────────────────────────────────

export interface InfobipConfig {
  baseUrl: string;     // "https://xxxxx.api.infobip.com"
  apiKey: string;      // "App xxxxx" or "xxxxx" — we auto-prefix "App " if missing
  sender: string;      // WhatsApp sender number e.g. "447860099299"
}

export interface WhatsAppTemplateStructure {
  body: string;
  header?: Record<string, string | undefined>;
  footer?: string;
  buttons?: Array<Record<string, string | undefined>>;
  placeholders: string[];
  language: string;
}

export interface WhatsAppTemplate {
  id: string;
  name: string;
  language: string;
  status: string;
  category: string;
  structure: WhatsAppTemplateStructure;
  created_at: string;
}

// ── Helpers ────────────────────────────────────────────────────────────────

function authHeader(apiKey: string): string {
  return apiKey.startsWith("App ") ? apiKey : `App ${apiKey}`;
}

function commonHeaders(apiKey: string): Record<string, string> {
  return {
    Authorization: authHeader(apiKey),
    Accept: "application/json",
  };
}

async function fetchJson(url: string, headers: Record<string, string>): Promise<unknown> {
  const res = await fetch(url, { method: "GET", headers });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Infobip API error (HTTP ${res.status}): ${errText.substring(0, 200)}`);
  }
  return res.json();
}

// ── Template lookup — account level (filter by name) ──────────────────────

interface InfobipRawTemplate {
  id: string;
  name: string;
  language: string;
  status: string;
  category: string;
  structure: Record<string, unknown>;
  createdAt: string;
}

/**
 * Fetch a SINGLE template by name using the account-level endpoint.
 * GET /whatsapp/2/templates?name={templateName}
 */
export async function fetchWhatsAppTemplateByName(
  config: InfobipConfig,
  templateName: string
): Promise<WhatsAppTemplate | null> {
  const encoded = encodeURIComponent(templateName);
  const url = `${config.baseUrl}/whatsapp/2/templates?name=${encoded}`;

  const json = (await fetchJson(url, commonHeaders(config.apiKey))) as {
    templates?: InfobipRawTemplate[];
  };

  const templates = json.templates || [];
  if (templates.length === 0) return null;

  // Exact name match
  const match = templates.find((t) => t.name === templateName);
  return match ? transformTemplate(match) : null;
}

/**
 * Fetch MULTIPLE templates by name using the account-level endpoint.
 * Calls the endpoint once for all names and filters client-side.
 */
export async function fetchMultipleWhatsAppTemplates(
  config: InfobipConfig,
  templateNames: string[]
): Promise<Map<string, WhatsAppTemplate>> {
  const map = new Map<string, WhatsAppTemplate>();

  if (templateNames.length === 0) return map;

  const nameSet = new Set(templateNames);

  // Try account-level first (no name filter when fetching all — just get all templates)
  // The account-level endpoint supports ?name= but not multiple names.
  // Better approach: fetch all templates for the account, filter client-side.
  // This is efficient because one API call covers all template names.
  try {
    const url = `${config.baseUrl}/whatsapp/2/templates`;
    const json = (await fetchJson(url, commonHeaders(config.apiKey))) as {
      templates?: InfobipRawTemplate[];
    };

    for (const t of json.templates || []) {
      if (nameSet.has(t.name)) {
        map.set(t.name, transformTemplate(t));
      }
    }

    // Check if any names were missing — try sender-level fallback for those
    const missing = templateNames.filter((n) => !map.has(n));
    if (missing.length > 0 && config.sender) {
      await fetchTemplatesBySenderFallback(config, missing, map);
    }
  } catch {
    // Account-level failed — fall back to sender-level
    if (config.sender) {
      await fetchTemplatesBySenderFallback(config, templateNames, map);
    }
  }

  return map;
}

/**
 * Fallback: fetch templates from the sender-level endpoint.
 * GET /whatsapp/2/senders/{sender}/templates
 */
async function fetchTemplatesBySenderFallback(
  config: InfobipConfig,
  names: string[],
  map: Map<string, WhatsAppTemplate>
): Promise<void> {
  const nameSet = new Set(names);
  const url = `${config.baseUrl}/whatsapp/2/senders/${config.sender}/templates`;

  const json = (await fetchJson(url, commonHeaders(config.apiKey))) as {
    templates?: InfobipRawTemplate[];
  };

  for (const t of json.templates || []) {
    if (nameSet.has(t.name) && !map.has(t.name)) {
      map.set(t.name, transformTemplate(t));
    }
  }
}

// ── Legacy single-template lookup (convenience wrapper) ───────────────────

export async function fetchWhatsAppTemplate(
  config: InfobipConfig,
  templateName: string
): Promise<WhatsAppTemplate | null> {
  return fetchWhatsAppTemplateByName(config, templateName);
}

// ── Transform raw API response → our typed structure ──────────────────────

function transformTemplate(raw: InfobipRawTemplate): WhatsAppTemplate {
  const struct = raw.structure as Record<string, unknown>;
  const bodyObj = struct.body as Record<string, unknown> | undefined;
  const headerObj = struct.header as Record<string, unknown> | undefined;
  const footerObj = struct.footer as Record<string, unknown> | undefined;
  const buttonsArr = struct.buttons as Array<Record<string, unknown>> | undefined;

  // Placeholders extracted from body.placeholders array
  const placeholders: string[] = [];
  if (bodyObj?.placeholders && Array.isArray(bodyObj.placeholders)) {
    for (const ph of bodyObj.placeholders) placeholders.push(String(ph));
  }

  // Buttons
  const buttons: Array<Record<string, string | undefined>> = [];
  if (buttonsArr) {
    for (const btn of buttonsArr) {
      buttons.push({
        type: String(btn.type || ""),
        text: String(btn.text || ""),
        url: btn.url ? String(btn.url) : undefined,
        phoneNumber: btn.phoneNumber ? String(btn.phoneNumber) : undefined,
      });
    }
  }

  // Header (text, image, video, document, location)
  let header: Record<string, string | undefined> | undefined;
  if (headerObj) {
    header = {
      type: String(headerObj.type || "TEXT"),
      text: headerObj.text ? String(headerObj.text) : undefined,
      mediaUrl: headerObj.mediaUrl
        ? String(headerObj.mediaUrl)
        : headerObj.url
          ? String(headerObj.url)
          : undefined,
    };
  }

  return {
    id: raw.id,
    name: raw.name,
    language: raw.language,
    status: raw.status,
    category: raw.category,
    structure: {
      body: String(bodyObj?.text || ""),
      header,
      footer: footerObj?.text ? String(footerObj.text) : undefined,
      buttons,
      placeholders,
      language: raw.language,
    },
    created_at: raw.createdAt,
  };
}
