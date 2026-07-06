// ─────────────────────────────────────────────────────────────────────────────
// Channel-Specific QC Checklists
// Best practices and common pitfalls for each CRM channel.
// ─────────────────────────────────────────────────────────────────────────────
import type { ChannelType } from "./types";

export interface ChecklistItem {
  id: string;
  label: string;
  description?: string;
  severity: "critical" | "important" | "nice-to-have";
}

export const CHANNEL_CHECKLISTS: Record<ChannelType, ChecklistItem[]> = {
  Email: [
    {
      id: "email_subject_length",
      label: "Subject line ≤50 characters",
      description: "Optimal for mobile inbox preview",
      severity: "important",
    },
    {
      id: "email_preview_text",
      label: "Preview text populated",
      description: "Displays next to subject in inbox",
      severity: "important",
    },
    {
      id: "email_images",
      label: "All image URLs valid + alt text present",
      severity: "critical",
    },
    {
      id: "email_cta_links",
      label: "All CTA links use HTTPS (no http://)",
      severity: "critical",
    },
    {
      id: "email_utm",
      label: "UTM tags: utm_source=email, correct medium & campaign",
      severity: "critical",
    },
    {
      id: "email_unsubscribe",
      label: "Unsubscribe link present and functional",
      description: "Legal requirement (CAN-SPAM, GDPR)",
      severity: "critical",
    },
    {
      id: "email_sender",
      label: "Sender name and from-address correct",
      severity: "important",
    },
    {
      id: "email_dark_mode",
      label: "HTML renders correctly in dark mode",
      severity: "nice-to-have",
    },
    {
      id: "email_personalization",
      label: "Personalization tags ({{customer.first_name}}) have fallbacks",
      severity: "important",
    },
  ],

  SMS: [
    {
      id: "sms_char_count",
      label: "Character count ≤160 (single SMS) or flagged as multi-part",
      description: "160 chars = 1 SMS; 161+ = 2+ SMS (cost impact)",
      severity: "critical",
    },
    {
      id: "sms_plain_text",
      label: "No HTML tags in body — plain text only",
      severity: "critical",
    },
    {
      id: "sms_short_url",
      label: "Short URL used if link present",
      description: "Saves characters and looks cleaner",
      severity: "important",
    },
    {
      id: "sms_utm",
      label: "UTM tracked via redirect URL",
      severity: "important",
    },
    {
      id: "sms_spam_words",
      label: "No spam trigger words (FREE, URGENT, etc.)",
      severity: "important",
    },
    {
      id: "sms_opt_out",
      label: 'Opt-out instruction present ("Reply STOP to unsubscribe")',
      description: "Legal requirement",
      severity: "critical",
    },
    {
      id: "sms_sender_id",
      label: "Country-specific sender ID verified",
      severity: "important",
    },
  ],

  WhatsApp: [
    {
      id: "wa_template_name",
      label: "Template name matches approved Meta template exactly",
      severity: "critical",
    },
    {
      id: "wa_variables",
      label: "Variable placeholders ({{1}}, {{2}}) match correct count",
      description: "Must match template body",
      severity: "critical",
    },
    {
      id: "wa_header_media",
      label: "Header media URL is publicly accessible HTTPS",
      severity: "critical",
    },
    {
      id: "wa_cta_buttons",
      label: "CTA button URLs are valid and UTM-tagged",
      severity: "critical",
    },
    {
      id: "wa_locale",
      label: "Language code matches customer's locale",
      severity: "important",
    },
    {
      id: "wa_template_status",
      label: 'Template status is "APPROVED" (not pending or rejected)',
      severity: "critical",
    },
  ],

  "Mobile Push": [
    {
      id: "push_title_length",
      label: "Title ≤65 chars (Android) / ≤50 chars (iOS)",
      severity: "important",
    },
    {
      id: "push_message_length",
      label: "Message ≤240 characters",
      severity: "important",
    },
    {
      id: "push_deeplink",
      label: "Deeplink scheme validated",
      description: "https:// tested for 200 status; custom schemes flagged for manual QA",
      severity: "critical",
    },
    {
      id: "push_image",
      label: "Image URL resolves with correct dimensions (2:1 ratio for Android)",
      severity: "important",
    },
    {
      id: "push_utm_complete",
      label: "UTM params contain all 5 fields (source, medium, campaign, term, content)",
      severity: "critical",
    },
    {
      id: "push_platforms",
      label: "target_platforms matches intended OS (iOS vs Android separated)",
      severity: "important",
    },
    {
      id: "push_priority",
      label: "priority: high set appropriately for time-sensitive campaigns",
      severity: "nice-to-have",
    },
    {
      id: "push_ttl",
      label: "TTL configured (time-to-live for delivery window)",
      severity: "nice-to-have",
    },
    {
      id: "push_rtl",
      label: "Arabic nodes verified for RTL content — no Latin chars mixed incorrectly",
      severity: "important",
    },
  ],
};

/** Get checklist for a channel. */
export function getChecklist(channel: ChannelType): ChecklistItem[] {
  return CHANNEL_CHECKLISTS[channel] || [];
}
