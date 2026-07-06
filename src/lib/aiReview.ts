// ─────────────────────────────────────────────────────────────────────────────
// AI Review Agent — Optional, user-triggered LLM review
// Supports English (grammar/tone/brand) & Arabic (native grammar review)
// Works with any OpenAI-compatible endpoint (OpenAI, Azure, Copilot, etc.)
// API key stored in browser session ONLY — sent nowhere except the user's endpoint.
// ─────────────────────────────────────────────────────────────────────────────

import type { NodeReport } from "./types";

export interface AiConfig {
  endpoint: string;
  apiKey: string;
  model: string;
}

export interface AiReviewResult {
  node_id: number | string;
  node_name: string;
  channel: string;
  language: "en" | "ar" | "mixed";
  issues: AiIssue[];
  overall_notes: string;
  tone_assessment: string;
  brand_violations: string[];
  raw_response: string;
}

export interface AiIssue {
  field: "title" | "message" | "url" | "other";
  severity: "ERROR" | "WARNING" | "STYLE";
  original_text: string;
  suggestion: string;
  explanation: string;
  category: "grammar" | "spelling" | "tone" | "brand" | "clarity" | "localization" | "other";
}

// ── Language detection ─────────────────────────────────────────────────────

export function detectLanguage(report: NodeReport): "en" | "ar" | "mixed" {
  const text = (report.exponea_data.title + " " + report.exponea_data.message).toLowerCase();
  const arabic = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const total = text.replace(/\s/g, "").length || 1;
  const arabicRatio = arabic / total;

  if (arabicRatio > 0.7) return "ar";
  if (arabicRatio > 0.2) return "mixed";
  return "en";
}

// ── Prompt builders ─────────────────────────────────────────────────────────

function englishSystemPrompt(): string {
  return `You are a senior CRM Quality Control reviewer for Bloomreach Exponea campaigns (H&M MENA region).
Review the following push notification / SMS / Email content and flag:

1. GRAMMAR & SPELLING — exact errors with corrections
2. TONE & BRAND VOICE — is it premium fashion retail appropriate?
3. CLARITY — clear, concise, compelling
4. LOCALIZATION — appropriate for UAE/KSA/KWT/EGY/QAT markets
5. CTA EFFECTIVENESS — clear call to action

Return ONLY valid JSON (no markdown, no code fences):
{
  "issues": [
    {
      "field": "title|message|url",
      "severity": "ERROR|WARNING|STYLE",
      "original_text": "exact wrong text",
      "suggestion": "corrected text",
      "explanation": "why this is an issue",
      "category": "grammar|spelling|tone|brand|clarity|localization|other"
    }
  ],
  "overall_notes": "2-3 sentence assessment",
  "tone_assessment": "tone description and whether appropriate",
  "brand_violations": ["specific guideline violations"]
}
If NO issues: {"issues":[],"overall_notes":"Content looks good.","tone_assessment":"Appropriate.","brand_violations":[]}`;
}

function arabicSystemPrompt(): string {
  return `أنت مراقب جودة محترف لحملات Bloomreach Exponea في منطقة الشرق الأوسط.
قم بمراجعة المحتوى العربي التالي (إشعارات دفع، رسائل نصية، واتساب، بريد إلكتروني) واكتشف:

1. الأخطاء الإملائية والنحوية — حدد الخطأ بالضبط مع التصحيح
2. نبرة الصوت وملاءمتها للعلامة التجارية (H&M - أزياء راقية)
3. وضوح الرسالة — هل هي واضحة ومقنعة؟
4. ملاءمة السوق المحلي (الإمارات، السعودية، الكويت، مصر، قطر)
5. فعالية الدعوة إلى الإجراء (CTA)

ملاحظات مهمة:
- يجب أن يكون original_text هو النص العربي الخاطئ بالضبط
- يجب أن يكون suggestion هو التصحيح الصحيح
- يجب كتابة explanation باللغة الإنجليزية

أعد ONLY JSON صالح (بدون markdown، بدون code fences):
{
  "issues": [
    {
      "field": "title|message|url",
      "severity": "ERROR|WARNING|STYLE",
      "original_text": "النص الخاطئ",
      "suggestion": "النص الصحيح",
      "explanation": "شرح المشكلة بالإنجليزية",
      "category": "grammar|spelling|tone|brand|clarity|localization|other"
    }
  ],
  "overall_notes": "تقييم عام (بالإنجليزية)",
  "tone_assessment": "تقييم النبرة (بالإنجليزية)",
  "brand_violations": ["أي مخالفات لإرشادات العلامة التجارية"]
}
إذا لم توجد أخطاء: {"issues":[],"overall_notes":"المحتوى يبدو جيداً.","tone_assessment":"مناسب.","brand_violations":[]}
تنبيه: explanation و overall_notes و tone_assessment يجب أن تكون بالإنجليزية.`;
}

function buildUserPromptEn(report: NodeReport): string {
  const { exponea_data, gsheet_data, node_name, channel, node_id } = report;
  return `Review this ${channel} content (node "${node_name}", ID: ${node_id}):

--- EXPONEA ---
Title: ${exponea_data.title || "(none)"}
Message: ${exponea_data.message || "(none)"}
URL: ${exponea_data.url || "(none)"}
UTM Campaign: ${exponea_data.utm_params?.find(p => p.name === "utm_campaign")?.value || "(none)"}

--- GOLDEN SHEET ---
Title: ${gsheet_data?.title || "(no golden row)"}
Message: ${gsheet_data?.message || "(no golden row)"}
URL: ${gsheet_data?.url || "(no golden row)"}`;
}

function buildUserPromptAr(report: NodeReport): string {
  const { exponea_data, gsheet_data, node_name, channel, node_id } = report;
  return `راجع محتوى ${channel} هذا (العقدة "${node_name}"، ID: ${node_id}):

--- المحتوى من Exponea ---
العنوان: ${exponea_data.title || "(لا يوجد)"}
الرسالة: ${exponea_data.message || "(لا يوجد)"}
الرابط: ${exponea_data.url || "(لا يوجد)"}
UTM Campaign: ${exponea_data.utm_params?.find(p => p.name === "utm_campaign")?.value || "(لا يوجد)"}

--- المحتوى المتوقع (Golden Sheet) ---
العنوان: ${gsheet_data?.title || "(لا يوجد صف مطابق)"}
الرسالة: ${gsheet_data?.message || "(لا يوجد صف مطابق)"}
الرابط: ${gsheet_data?.url || "(لا يوجد صف مطابق)"}`;
}

// ── API call ────────────────────────────────────────────────────────────────

async function callAi(
  config: AiConfig,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const response = await fetch(config.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.1,
      max_tokens: 2000,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`AI API error (HTTP ${response.status}): ${errText.substring(0, 200)}`);
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message: string };
  };

  if (json.error) throw new Error(`AI API error: ${json.error.message}`);
  return json.choices?.[0]?.message?.content || "";
}

function parseAiResponse(content: string): {
  issues: AiIssue[];
  overall_notes: string;
  tone_assessment: string;
  brand_violations: string[];
} {
  let cleaned = content.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  }
  try {
    const p = JSON.parse(cleaned);
    return {
      issues: Array.isArray(p.issues) ? p.issues : [],
      overall_notes: p.overall_notes || "No assessment.",
      tone_assessment: p.tone_assessment || "Not assessed.",
      brand_violations: Array.isArray(p.brand_violations) ? p.brand_violations : [],
    };
  } catch {
    const m = content.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        const p = JSON.parse(m[0]);
        return {
          issues: Array.isArray(p.issues) ? p.issues : [],
          overall_notes: p.overall_notes || "No assessment.",
          tone_assessment: p.tone_assessment || "Not assessed.",
          brand_violations: Array.isArray(p.brand_violations) ? p.brand_violations : [],
        };
      } catch { /* ignore */ }
    }
    return {
      issues: [],
      overall_notes: `Failed to parse AI response. Raw: ${content.substring(0, 200)}`,
      tone_assessment: "Parse error",
      brand_violations: [],
    };
  }
}

// ── Public API ──────────────────────────────────────────────────────────────

/**
 * Run AI review on a single report.
 * Auto-detects language and uses the appropriate prompt (English or Arabic).
 */
export async function runAiReview(report: NodeReport, config: AiConfig): Promise<AiReviewResult> {
  const lang = detectLanguage(report);
  const systemPrompt = lang === "ar" ? arabicSystemPrompt() : englishSystemPrompt();
  const userPrompt = lang === "ar" ? buildUserPromptAr(report) : buildUserPromptEn(report);

  const content = await callAi(config, systemPrompt, userPrompt);
  const parsed = parseAiResponse(content);

  return {
    node_id: report.node_id,
    node_name: report.node_name,
    channel: report.channel,
    language: lang,
    issues: parsed.issues,
    overall_notes: parsed.overall_notes,
    tone_assessment: parsed.tone_assessment,
    brand_violations: parsed.brand_violations,
    raw_response: content,
  };
}

/**
 * Run AI review on selected nodes only (user picks which ones).
 * Reports that fail get an error entry so the batch never throws.
 */
export async function runSelectedAiReview(
  reports: NodeReport[],
  config: AiConfig,
  onProgress?: (done: number, total: number) => void
): Promise<AiReviewResult[]> {
  const results: AiReviewResult[] = [];

  for (let i = 0; i < reports.length; i++) {
    try {
      const result = await runAiReview(reports[i], config);
      results.push(result);
    } catch (err) {
      results.push({
        node_id: reports[i].node_id,
        node_name: reports[i].node_name,
        channel: reports[i].channel,
        language: detectLanguage(reports[i]),
        issues: [],
        overall_notes: `AI review failed: ${err instanceof Error ? err.message : String(err)}`,
        tone_assessment: "N/A",
        brand_violations: [],
        raw_response: "",
      });
    }
    onProgress?.(i + 1, reports.length);
    if (i < reports.length - 1) await new Promise((r) => setTimeout(r, 300));
  }

  return results;
}
