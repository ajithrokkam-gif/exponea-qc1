// ─────────────────────────────────────────────────────────────────────────────
// Email HTML Parser
// Parses the HTML content sent as a test email proof.
// Extracts: Subject line, From name, From address, Reply-to, Preheader,
//           Body text (for grammar check), All links, Image alt texts
// ─────────────────────────────────────────────────────────────────────────────

export interface EmailProof {
  subjectLine: string;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  preheader: string;
  bodyText: string;       // Plain text extracted from HTML (for grammar check)
  bodyHtml: string;        // Raw HTML
  links: EmailLink[];
  images: EmailImage[];
  metadata: Record<string, string>;
}

export interface EmailLink {
  href: string;
  text: string;
  isCta: boolean;       // Heuristic: button-style link
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmTerm?: string;
  utmContent?: string;
}

export interface EmailImage {
  src: string;
  alt: string;
}

/**
 * Parse email HTML content into structured data.
 * Extracts from <head> (subject), <body> (links, images, text).
 */
export function parseEmailHtml(html: string): EmailProof {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");

  // ── Subject line ──
  const subjectTag = doc.querySelector("title");
  const subjectLine = subjectTag?.textContent?.trim() || "";

  // ── Preheader ──
  // Often in a <div style="display:none"> or a meta tag with "preheader"
  let preheader = "";
  const hiddenDivs = doc.querySelectorAll('div[style*="display:none"], div[style*="display: none"], .preheader, [data-preheader]');
  for (const div of hiddenDivs) {
    const text = div.textContent?.trim();
    if (text && text.length > 0 && text.length < 200) {
      preheader = text;
      break;
    }
  }
  // Fallback: look for meta[name="preheader"] or <!-- preheader -->
  if (!preheader) {
    const metaPreheader = doc.querySelector('meta[name="preheader"], meta[name="x-preheader"]');
    if (metaPreheader) preheader = metaPreheader.getAttribute("content") || "";
  }
  // Look in HTML comments
  if (!preheader) {
    const regex = /<!--\s*preheader\s*:\s*([\s\S]*?)-->/i;
    const match = html.match(regex);
    if (match) preheader = match[1].trim();
  }

  // ── From name / email ──
  // Often embedded in meta tags or HTML comments
  let fromName = "";
  let fromEmail = "";
  const metaFrom = doc.querySelector('meta[name="from"], meta[name="x-from"]');
  if (metaFrom) {
    const content = metaFrom.getAttribute("content") || "";
    const emailMatch = content.match(/(.*?)\s*<([^>]+)>/);
    if (emailMatch) {
      fromName = emailMatch[1].trim();
      fromEmail = emailMatch[2].trim();
    } else if (content.includes("@")) {
      fromEmail = content.trim();
    } else {
      fromName = content.trim();
    }
  }

  // Also check HTML comments
  if (!fromName && !fromEmail) {
    const fMatch = html.match(/<!--\s*from\s*:\s*(.*?)\s*-->/i);
    if (fMatch) {
      const content = fMatch[1].trim();
      const emailMatch = content.match(/(.*?)\s*<([^>]+)>/);
      if (emailMatch) {
        fromName = emailMatch[1].trim();
        fromEmail = emailMatch[2].trim();
      } else if (content.includes("@")) {
        fromEmail = content;
      } else {
        fromName = content;
      }
    }
  }

  // ── Reply-to ──
  let replyTo = "";
  const metaReply = doc.querySelector('meta[name="reply-to"], meta[name="x-reply-to"]');
  if (metaReply) replyTo = metaReply.getAttribute("content") || "";
  if (!replyTo) {
    const rMatch = html.match(/<!--\s*reply-?to\s*:\s*(.*?)\s*-->/i);
    if (rMatch) replyTo = rMatch[1].trim();
  }

  // ── Extract body text (strip HTML tags) ──
  const body = doc.body;
  let bodyText = "";
  if (body) {
    // Clone body to manipulate
    const clone = body.cloneNode(true) as HTMLElement;
    // Remove <style> tags
    clone.querySelectorAll("style, script").forEach((el) => el.remove());
    bodyText = clone.textContent?.replace(/\s+/g, " ").trim() || "";
  }

  // ── Extract links ──
  const links: EmailLink[] = [];
  const anchorTags = doc.querySelectorAll("a[href]");
  for (const a of anchorTags) {
    const href = a.getAttribute("href") || "";
    if (!href || href.startsWith("#") || href.startsWith("mailto:")) continue;

    const text = a.textContent?.trim() || "";
    // Heuristic: button-style links (often have background/border classes)
    const isCta = isCtaLink(a);

    // Extract UTM params
    const utm = parseUtmFromUrl(href);

    links.push({ href, text, isCta, ...utm });
  }

  // ── Extract images ──
  const images: EmailImage[] = [];
  const imgTags = doc.querySelectorAll("img[src]");
  for (const img of imgTags) {
    const src = img.getAttribute("src") || "";
    const alt = img.getAttribute("alt") || "";
    images.push({ src, alt });
  }

  // ── Gather metadata ──
  const metadata: Record<string, string> = {};
  const metaTags = doc.querySelectorAll("meta");
  for (const meta of metaTags) {
    const name = meta.getAttribute("name") || meta.getAttribute("property") || "";
    const content = meta.getAttribute("content") || "";
    if (name && content) metadata[name] = content;
  }

  return {
    subjectLine,
    fromName,
    fromEmail,
    replyTo,
    preheader,
    bodyText,
    bodyHtml: html,
    links,
    images,
    metadata,
  };
}

/**
 * Heuristic to determine if a link is a CTA button.
 */
function isCtaLink(el: Element): boolean {
  const html = el.outerHTML.toLowerCase();
  // Check for common CTA patterns
  const patterns = [
    /display:\s*(inline-)?block/,
    /background-?color/,
    /padding[:\s]/,
    /border-?radius/,
    /class=[^"]*(?:btn|button|cta|primary|cta-button)[^"]*/,
    /role\s*=\s*["']button["']/,
  ];
  return patterns.some((p) => p.test(html));
}

/**
 * Parse UTM parameters from a URL.
 */
function parseUtmFromUrl(url: string): {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmTerm?: string;
  utmContent?: string;
} {
  try {
    const parsed = new URL(url);
    const params = parsed.searchParams;
    return {
      utmSource: params.get("utm_source") || undefined,
      utmMedium: params.get("utm_medium") || undefined,
      utmCampaign: params.get("utm_campaign") || undefined,
      utmTerm: params.get("utm_term") || undefined,
      utmContent: params.get("utm_content") || undefined,
    };
  } catch {
    return {};
  }
}

/**
 * Extract text from images using OCR-like heuristics.
 * In a real implementation, you would use Tesseract.js or a cloud OCR API.
 * Here we extract alt text and any text embedded in image URLs.
 */
export function extractTextFromImages(images: EmailImage[]): string {
  const texts: string[] = [];

  for (const img of images) {
    // Alt text
    if (img.alt && img.alt.length > 1) {
      texts.push(`[alt text] ${img.alt}`);
    }

    // Try to extract text from image URL filename
    try {
      const url = new URL(img.src);
      const pathParts = url.pathname.split("/");
      const filename = pathParts[pathParts.length - 1] || "";
      // Remove extension
      const base = filename.replace(/\.\w+$/, "");
      // Replace common separators with spaces
      const readable = base
        .replace(/[-_]/g, " ")
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .trim();
      if (readable.length > 3 && !/^[0-9a-f]{8,}$/i.test(readable)) {
        texts.push(`[filename] ${readable}`);
      }
    } catch {
      // Ignore invalid URLs
    }
  }

  return texts.join("\n");
}
