// ─────────────────────────────────────────────────────────────────────────────
// PDF Report Generator
// Uses jsPDF + html2canvas to create a downloadable QC report PDF.
// ─────────────────────────────────────────────────────────────────────────────
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import type { NodeReport } from "./types";

/**
 * Generate a PDF QC report by capturing a hidden HTML element.
 * The element is rendered via buildReportHtml inside a temporary DOM node.
 */
export async function generatePdfReport(reports: NodeReport[]): Promise<void> {
  // Build report HTML
  const html = buildReportHtml(reports);

  // Create a temporary hidden container
  const container = document.createElement("div");
  container.id = "qc-pdf-capture";
  container.innerHTML = html;
  container.style.position = "absolute";
  container.style.left = "-9999px";
  container.style.top = "0";
  container.style.width = "800px";
  container.style.zIndex = "-1";
  document.body.appendChild(container);

  // Small delay for layout
  await new Promise((r) => setTimeout(r, 300));

  try {
    const canvas = await html2canvas(container, {
      scale: 2,
      useCORS: true,
      backgroundColor: "#f8fafc",
      logging: false,
    });

    const pageWidth = 210; // A4 mm
    const pageHeight = 297;
    const margin = 8;
    const imgWidth = pageWidth - margin * 2;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    const pdf = new jsPDF("p", "mm", "a4");
    const pagesNeeded = Math.ceil(imgHeight / (pageHeight - margin * 2));

    for (let p = 0; p < pagesNeeded; p++) {
      if (p > 0) pdf.addPage();

      const sourceY = p * (canvas.height / pagesNeeded);
      const sourceH = canvas.height / pagesNeeded;

      // Slice canvas
      const sliceCanvas = document.createElement("canvas");
      sliceCanvas.width = canvas.width;
      sliceCanvas.height = Math.ceil(sourceH);
      const ctx = sliceCanvas.getContext("2d")!;
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      ctx.drawImage(canvas, 0, sourceY, canvas.width, sourceH, 0, 0, canvas.width, sourceH);

      const sliceData = sliceCanvas.toDataURL("image/png");
      const sliceH = (sourceH * imgWidth) / canvas.width;

      pdf.addImage(sliceData, "PNG", margin, margin, imgWidth, Math.min(sliceH, pageHeight - margin * 2));
    }

    pdf.save(`qc_report_${new Date().toISOString().slice(0, 10)}.pdf`);
  } finally {
    document.body.removeChild(container);
  }
}

export function buildReportHtml(reports: NodeReport[]): string {
  const passCount = reports.filter((r) => r.qc_result.overall_status === "PASS").length;
  const warnCount = reports.filter((r) => r.qc_result.overall_status === "WARNING").length;
  const errorCount = reports.filter((r) => r.qc_result.overall_status === "ERROR").length;
  const totalSpell = reports.reduce((s, r) => s + r.qc_result.spell_errors.length, 0);
  const totalGsheetSpell = reports.reduce((s, r) => s + (r.qc_result.gsheet_spell_errors?.length || 0), 0);
  const totalUtm = reports.reduce((s, r) => s + r.qc_result.utm.issues.length, 0);
  const brokenLinks = reports.filter((r) => r.qc_result.link.valid === false).length;
  const deeplinks = reports.filter((r) => r.qc_result.link.status === "DEEPLINK").length;
  const now = new Date().toISOString().replace("T", " ").substring(0, 19);

  const rows = reports.map((r) => {
    const emoji = r.qc_result.overall_status === "PASS" ? "✅" : r.qc_result.overall_status === "WARNING" ? "⚠️" : "❌";
    const spellList = r.qc_result.spell_errors
      .map((e) => `${e.severity}: "${e.error_text}" → "${e.suggestions[0] || "—"}"`)
      .join("<br>");
    const gsheetSpellList = (r.qc_result.gsheet_spell_errors || [])
      .map((e) => `${e.severity}: "${e.error_text}" → "${e.suggestions[0] || "—"}"`)
      .join("<br>");
    const utmList = r.qc_result.utm.issues.join("<br>");
    const contentMatch = r.qc_result.content_match.sheet_found
      ? [
          `Title: ${r.qc_result.content_match.title_match ? "✓" : "✗"}`,
          `Msg: ${r.qc_result.content_match.message_match ? "✓" : "✗"}`,
          `URL: ${r.qc_result.content_match.url_match ? "✓" : "✗"}`,
        ].join("<br>")
      : "No golden row";

    return `
      <tr>
        <td class="td"><b>#${r.node_id}</b><br><span class="muted">${h(r.node_name)}</span><br><span class="badge">${h(r.channel)}</span></td>
        <td class="td"><div class="mini">${h(r.exponea_data.title)}</div><div class="mini">${h((r.exponea_data.message || "").substring(0, 100))}${(r.exponea_data.message?.length || 0) > 100 ? "…" : ""}</div><div class="mini">${h(r.exponea_data.url || "—")}</div></td>
        <td class="td spell">${spellList || "—"}</td>
        <td class="td spell">${gsheetSpellList || "—"}</td>
        <td class="td spell">${utmList || "—"}<br><span class="muted">${contentMatch}</span><br><span class="muted">Link: ${h(r.qc_result.link.message)}</span></td>
        <td class="td" style="text-align:center;font-size:20px;">${emoji}<br><span class="muted">${r.qc_result.overall_status}</span></td>
      </tr>`;
  }).join("");

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#f8fafc;color:#1e293b;padding:20px;width:800px}
.header{background:#1e293b;color:#fff;padding:18px 20px;border-radius:10px;margin-bottom:18px}
.header h1{font-size:20px;margin-bottom:4px}
.header p{font-size:11px;opacity:0.85}
.summary{display:flex;gap:10px;margin-bottom:18px}
.card{flex:1;background:#fff;border-radius:8px;padding:12px;text-align:center;border:1px solid #e2e8f0}
.card .num{font-size:26px;font-weight:700}
.card .lbl{font-size:9px;color:#64748b;text-transform:uppercase;letter-spacing:.5px}
.g{color:#059669}.r{color:#dc2626}.a{color:#d97706}
table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden;border:1px solid #e2e8f0}
th{background:#f1f5f9;padding:7px;font-size:8px;text-transform:uppercase;letter-spacing:.5px;color:#64748b;text-align:left;border-bottom:2px solid #e2e8f0}
.td{vertical-align:top;padding:7px;border-bottom:1px solid #e2e8f0;font-size:10px;word-break:break-word}
.spell{font-size:9px;line-height:1.3}
.mini{font-size:10px;margin-bottom:3px}
.muted{color:#64748b;font-size:9px}
.badge{font-size:8px;background:#e2e8f0;padding:1px 6px;border-radius:4px}
.footer{margin-top:18px;font-size:9px;color:#94a3b8;text-align:center}
.issues{font-size:10px;color:#64748b;margin-bottom:10px}
.issues span{margin-right:14px}
</style></head><body>
<div class="header"><h1>🔍 CRM QC Report — Bloomreach Exponea</h1><p>Generated: ${now} | ${reports.length} nodes | ✅ ${passCount} | ⚠️ ${warnCount} | ❌ ${errorCount}</p></div>
<div class="summary">
<div class="card"><div class="num">${reports.length}</div><div class="lbl">Nodes</div></div>
<div class="card"><div class="num g">${passCount}</div><div class="lbl">✅ Passed</div></div>
<div class="card"><div class="num a">${warnCount}</div><div class="lbl">⚠️ Warnings</div></div>
<div class="card"><div class="num r">${errorCount}</div><div class="lbl">❌ Errors</div></div>
<div class="card"><div class="num">${totalSpell + totalGsheetSpell + totalUtm + brokenLinks}</div><div class="lbl">Issues</div></div>
</div>
<div class="issues">
<span>🔤 Spell/Grammar: ${totalSpell} JSON + ${totalGsheetSpell} Sheet</span>
<span>🏷️ UTM: ${totalUtm}</span>
<span>🔗 Broken Links: ${brokenLinks}</span>
<span>📲 Deeplinks: ${deeplinks}</span>
</div>
<table><thead><tr>
<th style="width:13%">Node</th><th style="width:22%">Content</th><th style="width:22%">Spell — JSON</th><th style="width:18%">Spell — Sheet</th><th style="width:15%">UTM & Link</th><th style="width:10%;text-align:center">Status</th>
</tr></thead><tbody>${rows}</tbody></table>
<div class="footer">CRM QC Agent — Report auto-generated for review purposes.</div>
</body></html>`;
}

function h(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
