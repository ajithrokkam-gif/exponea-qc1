import { useState } from "react";
import { scanExponeaJson } from "./lib/agents/scanner";
import { loadGoldenSheet, channelToGoldenKey } from "./lib/gsheet";
import {
  checkSpellingGrammar,
  checkGoldenRowSpelling,
  validateUrl,
  validateUtm,
  matchContent,
  computeOverall,
} from "./lib/agents/qcAgents";
import { parseEmailHtml, extractTextFromImages } from "./lib/emailParser";
import {
  generateCampaignFromSheet,
  downloadCampaignJson,
  validateGoldenRow,
} from "./lib/campaignGenerator";
import type { GoldenRow, NodeReport, ScanResult } from "./lib/types";

import { FileUpload } from "./components/FileUpload";
import { NodeSelector } from "./components/NodeSelector";
import { ThreePanelView } from "./components/ThreePanelView";
import { SummaryCards } from "./components/SummaryCards";
import { ChecklistPanel } from "./components/ChecklistPanel";
import { generatePdfReport } from "./lib/pdfReport";
import { WhatsAppQcPanel } from "./components/WhatsAppQcPanel";
import { EmailQcPanel } from "./components/EmailQcPanel";
import { CampaignGeneratorPanel } from "./components/CampaignGeneratorPanel";
import { AiReviewPanel } from "./components/AiReviewPanel";

type FlowMode = "standard" | "whatsapp" | "email" | "campaign";

export default function App() {
  // ── Shared state ──
  const [mode, setMode] = useState<FlowMode>("standard");
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [goldenMap, setGoldenMap] = useState<Map<string, GoldenRow> | null>(null);
  const [sheetRows, setSheetRows] = useState<GoldenRow[]>([]);
  const [reports, setReports] = useState<NodeReport[]>([]);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [, setAllNodes] = useState<ScanResult["all_nodes"]>([]);

  // ── WhatsApp state ──
  const [whatsappReports, setWhatsappReports] = useState<NodeReport[]>([]);

  // ── Email state ──
  const [emailReports, setEmailReports] = useState<NodeReport[]>([]);

  // ── Campaign generator state ──
  const [campaignOutput, setCampaignOutput] = useState<ReturnType<typeof generateCampaignFromSheet> | null>(null);

  // ─── Step 1: Upload JSON ────────────────────────────────────────────────
  const handleJsonUpload = async (file: File) => {
    setError(null);
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const result = scanExponeaJson(data);
      if (result.total_nodes === 0) {
        setError("No channel nodes found in the JSON. Is this an Exponea campaign export?");
        return;
      }
      setScanResult(result);
      setAllNodes(result.all_nodes);
    } catch (err) {
      setError(`Failed to parse JSON: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  // ─── Load Google Sheet ──────────────────────────────────────────────────
  const handleLoadSheet = async (sheetUrl: string) => {
    if (!sheetUrl.trim()) { setError("Please enter a Google Sheet URL"); return; }
    setError(null);
    setLoadingSheet(true);
    try {
      const { rows, map } = await loadGoldenSheet(sheetUrl);
      setGoldenMap(map);
      setSheetRows(rows);
    } catch (err) {
      setError(`Failed to load Google Sheet: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setLoadingSheet(false);
    }
  };

  // ─── Run Standard QC ────────────────────────────────────────────────────
  const handleRunQC = async (selectedIds: Array<number | string>) => {
    if (!scanResult || !goldenMap) return;
    const selected = scanResult.all_nodes.filter((n) => selectedIds.includes(n.node_id));
    setReports([]);
    setProgress({ current: 0, total: selected.length });

    for (let i = 0; i < selected.length; i++) {
      const node = selected[i];
      const chKey = channelToGoldenKey(node.channel);
      const compositeKey = `${(node.country || "").toUpperCase()}_${(node.language || "EN").toUpperCase()}_${chKey}`;
      const nodeNameKey = node.node_name.toUpperCase().replace(/\s*[-–]\s*/g, "_") + "_" + chKey;
      const nameOnlyKey = node.node_name.toUpperCase().replace(/\s*[-–]\s*/g, "_");
      let golden = goldenMap.get(compositeKey) || goldenMap.get(nodeNameKey) || goldenMap.get(nameOnlyKey) || null;

      const [spellErrors, gsheetSpellErrors, linkCheck, imageCheck] = await Promise.all([
        checkSpellingGrammar(node),
        checkGoldenRowSpelling(golden),
        Promise.resolve(validateUrl(node.url)),
        Promise.resolve(validateUrl(node.image)),
      ]);
      const utmCheck = validateUtm(node, golden);
      const contentMatch = matchContent(node, golden);
      const overall = computeOverall(spellErrors, gsheetSpellErrors, linkCheck, imageCheck, utmCheck, contentMatch);

      const report = {
        node_id: node.node_id,
        node_name: node.node_name,
        channel: node.channel,
        exponea_data: { title: node.title, message: node.message, url: node.url, image: node.image, utm_params: node.utm_params },
        gsheet_data: golden,
        qc_result: {
          spell_errors: spellErrors,
          gsheet_spell_errors: gsheetSpellErrors,
          link: linkCheck,
          image: imageCheck,
          utm: utmCheck,
          content_match: contentMatch,
          overall_status: overall,
        },
      } as import("./lib/types").NodeReport;

      setReports((prev) => [...prev, report]);
      setProgress({ current: i + 1, total: selected.length });
      await new Promise((r) => setTimeout(r, 80));
    }
  };

  // ─── Run Email QC (HTML Test Proof) ─────────────────────────────────────
  const handleEmailQc = async (html: string) => {
    if (!scanResult || !goldenMap) { setError("Upload JSON and load Google Sheet first"); return; }
    setError(null);
    setEmailReports([]);

    const parsed = parseEmailHtml(html);
    if (!parsed.subjectLine) { setError("Could not extract subject line from the email HTML"); return; }

    // OCR text from images
    const ocrText = extractTextFromImages(parsed.images);

    // Find email nodes
    const emailNodes = scanResult.all_nodes.filter((n) => n.channel === "Email");
    if (emailNodes.length === 0) { setError("No Email nodes found in the JSON"); return; }

    for (const node of emailNodes) {
      const chKey = channelToGoldenKey(node.channel);
      const compositeKey = `${(node.country || "").toUpperCase()}_${(node.language || "EN").toUpperCase()}_${chKey}`;
      const golden = goldenMap.get(compositeKey) || null;

      // Compare subject line
      const subjectMatch = parsed.subjectLine.toLowerCase() === (golden?.title || node.title).toLowerCase();

      // Compare preheader
      const preheaderMatch = golden?.message ? parsed.preheader.toLowerCase() === golden.message.toLowerCase() : null;

      // Compare links
      const linkCheckPromises = parsed.links.map((l) => validateUrl(l.href));
      const linkChecks = await Promise.all(linkCheckPromises);

      // Grammar check on body text + OCR text
      const combinedText = `${parsed.bodyText}\n${ocrText}`;
      const spellIssues = await checkSpellingGrammar({
        ...node,
        title: parsed.subjectLine,
        message: combinedText.substring(0, 2000),
      });

      // UTM check
      const utmParams = parsed.links.filter((l) => l.utmSource).map((l) => ({ name: "utm_source", value: l.utmSource || "" }));
      const utmCheck = validateUtm({ ...node, utm_params: utmParams }, golden);

      const gsheetSpellErrors = await checkGoldenRowSpelling(golden);
      const contentMatch = matchContent(node, golden);
      const overall = computeOverall(
        spellIssues,
        gsheetSpellErrors,
        linkChecks[0] || { url: "", scheme: "", status: "NOT_CHECKED", message: "", valid: null },
        { url: "", scheme: "", status: "NOT_CHECKED", message: "", valid: null },
        utmCheck,
        contentMatch
      );

      const emailReport = {
        node_id: `email_${node.node_id}`,
        node_name: `${node.node_name} (Email Proof)`,
        channel: "Email" as const,
        exponea_data: {
          title: parsed.subjectLine,
          message: `From: ${parsed.fromName} <${parsed.fromEmail}>\nReply-To: ${parsed.replyTo}\n\nPreheader: ${parsed.preheader}\n\nBody: ${parsed.bodyText.substring(0, 200)}...`,
          url: parsed.links[0]?.href || "",
          image: parsed.images[0]?.src || "",
          utm_params: utmParams,
        },
        gsheet_data: golden,
        qc_result: {
          spell_errors: spellIssues,
          gsheet_spell_errors: gsheetSpellErrors,
          link: linkChecks[0] || { url: "", scheme: "", status: "NOT_CHECKED", message: "No links found", valid: null },
          image: { url: parsed.images[0]?.src || "", scheme: "", status: "NOT_CHECKED", message: `${parsed.images.length} images extracted`, valid: null },
          utm: utmCheck,
          content_match: {
            ...contentMatch,
            title_match: subjectMatch,
            message_match: preheaderMatch,
          },
          overall_status: overall,
        },
      } as import("./lib/types").NodeReport;

      setEmailReports((prev) => [...prev, emailReport]);
    }
  };

  // ─── Campaign Generator ─────────────────────────────────────────────────
  const handleGenerateCampaign = (campaignName: string, startId: number) => {
    if (sheetRows.length === 0) { setError("Load a Google Sheet first"); return; }

    // Validate all rows
    const allErrors: string[] = [];
    for (const row of sheetRows) {
      const errs = validateGoldenRow(row);
      allErrors.push(...errs);
    }

    const campaign = generateCampaignFromSheet(sheetRows, campaignName, startId);
    setCampaignOutput(campaign);
  };

  const handleDownloadCampaign = () => {
    if (campaignOutput) downloadCampaignJson(campaignOutput);
  };

  // ─── Reset ──────────────────────────────────────────────────────────────
  const handleReset = () => {
    setMode("standard");
    setScanResult(null);
    setGoldenMap(null);
    setSheetRows([]);
    setReports([]);
    setWhatsappReports([]);
    setEmailReports([]);
    setCampaignOutput(null);
    setError(null);
  };

  // ─── Render ─────────────────────────────────────────────────────────────
  const activeReports = mode === "whatsapp" ? whatsappReports : mode === "email" ? emailReports : reports;
  const hasReports = activeReports.length > 0;
  const isRunning = progress.total > 0 && progress.current < progress.total;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-4 md:p-6 font-sans">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <header className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6 mb-6">
          <div className="flex items-start justify-between">
            <div>
              <h1 className="text-3xl font-bold text-slate-900 mb-2 flex items-center gap-3">
                <span className="text-4xl">🔍</span>
                CRM QC Agent
              </h1>
              <p className="text-slate-600 text-sm">Multi-agent quality control for Bloomreach Exponea campaigns</p>
              <div className="flex gap-2 mt-3">
                {(["standard", "whatsapp", "email", "campaign"] as FlowMode[]).map((m) => (
                  <button
                    key={m}
                    onClick={() => setMode(m)}
                    className={`px-3 py-1 text-xs font-semibold rounded-full border transition ${
                      mode === m
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-white text-slate-600 border-slate-300 hover:border-indigo-400"
                    }`}
                  >
                    {m === "standard" ? "📋 Standard QC" : m === "whatsapp" ? "💬 WhatsApp" : m === "email" ? "📧 Email" : "⚙️ Generate"}
                  </button>
                ))}
              </div>
            </div>
            <button onClick={handleReset} className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition">← Start Over</button>
          </div>
        </header>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6 flex items-start gap-3">
            <span className="text-2xl">⚠️</span>
            <div><p className="text-red-800 font-semibold text-sm">Error</p><p className="text-red-700 text-sm">{error}</p></div>
          </div>
        )}

        {/* Upload Section (shared across modes) */}
        {!hasReports && !isRunning && (
          <FileUpload
            onJsonUpload={handleJsonUpload}
            onLoadSheet={handleLoadSheet}
            loadingSheet={loadingSheet}
            scanResult={scanResult}
            sheetRowCount={sheetRows.length}
          />
        )}

        {/* Flow-specific panels */}
        {mode === "standard" && !hasReports && !isRunning && scanResult && (
          <NodeSelector scanResult={scanResult} onRunQC={handleRunQC} />
        )}

        {mode === "whatsapp" && !hasReports && !isRunning && (
          <WhatsAppQcPanel
            scanResult={scanResult}
            goldenMap={goldenMap}
            onReports={(waReports) => {
              setWhatsappReports(waReports);
            }}
          />
        )}

        {mode === "email" && !hasReports && !isRunning && (
          <EmailQcPanel scanResult={scanResult} onRunQc={handleEmailQc} />
        )}

        {mode === "campaign" && !hasReports && !isRunning && (
          <CampaignGeneratorPanel
            sheetRows={sheetRows}
            goldenMap={goldenMap}
            onGenerate={handleGenerateCampaign}
            onDownload={handleDownloadCampaign}
            generated={campaignOutput}
          />
        )}

        {/* Running progress */}
        {isRunning && (
          <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6 mb-6">
            <h2 className="text-lg font-bold text-slate-900 mb-4">Running QC Checks...</h2>
            <div className="mb-2 flex justify-between text-sm text-slate-600">
              <span>Processing {progress.current} of {progress.total} nodes</span>
              <span>{Math.round((progress.current / progress.total) * 100)}%</span>
            </div>
            <div className="w-full bg-slate-200 rounded-full h-3 overflow-hidden">
              <div className="bg-gradient-to-r from-blue-500 to-blue-600 h-3 rounded-full transition-all duration-300" style={{ width: `${(progress.current / progress.total) * 100}%` }} />
            </div>
            {mode === "standard" && activeReports.length > 0 && (
              <div className="mt-6 space-y-4">
                {activeReports.map((r) => <ThreePanelView key={r.node_id} report={r} />)}
              </div>
            )}
          </div>
        )}

        {/* Results */}
        {hasReports && !isRunning && (
          <>
            {/* Top bar: Summary + PDF download */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
              <SummaryCards reports={activeReports} />
              <button
                onClick={() => generatePdfReport(activeReports)}
                className="shrink-0 px-5 py-3 bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold rounded-xl shadow-md transition flex items-center gap-2"
              >
                <span className="text-lg">📄</span> Download PDF Report
              </button>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
              <div className="lg:col-span-2 space-y-4">
                <h2 className="text-xl font-bold text-slate-900">
                  {mode === "whatsapp" ? "💬 WhatsApp QC Results" : mode === "email" ? "📧 Email QC Results" : "QC Results"}
                </h2>
                {activeReports.map((r) => <ThreePanelView key={r.node_id} report={r} />)}
              </div>
              <div>
                <ChecklistPanel reports={activeReports} />
              </div>
            </div>

            {/* AI Review Layer — available for standard QC results */}
            {mode === "standard" && (
              <AiReviewPanel reports={activeReports} />
            )}


          </>
        )}
      </div>
    </div>
  );
}
