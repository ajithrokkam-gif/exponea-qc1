import { useState } from "react";
import type { ScanResult, GoldenRow } from "../lib/types";
import type { NodeReport } from "../lib/types";
import type { InfobipConfig } from "../lib/infobip";
import { fetchMultipleWhatsAppTemplates } from "../lib/infobip";
import {
  checkSpellingGrammar,
  checkGoldenRowSpelling,
  validateUrl,
  validateUtm,
  matchContent,
  computeOverall,
} from "../lib/agents/qcAgents";
import { channelToGoldenKey } from "../lib/gsheet";

interface Props {
  scanResult: ScanResult | null;
  goldenMap: Map<string, GoldenRow> | null;
  onReports: (reports: NodeReport[]) => void;
}

export function WhatsAppQcPanel({ scanResult, goldenMap, onReports }: Props) {
  const waNodes = (scanResult?.all_nodes || []).filter((n) => n.channel === "WhatsApp");

  // Infobip config
  const [config, setConfig] = useState<InfobipConfig>({
    baseUrl: "",
    apiKey: "",
    sender: "",
  });

  // Per-node template name inputs: Map<node_id, template_name>
  const [templateNames, setTemplateNames] = useState<Map<number | string, string>>(new Map());
  // Fill from golden sheet if available
  const [prefilled, setPrefilled] = useState(false);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auto-prefill template names from golden sheet on first render
  if (!prefilled && goldenMap && waNodes.length > 0) {
    const names = new Map<number | string, string>();
    for (const node of waNodes) {
      const chKey = channelToGoldenKey(node.channel);
      const compositeKey = `${(node.country || "").toUpperCase()}_${(node.language || "EN").toUpperCase()}_${chKey}`;
      const golden = goldenMap.get(compositeKey) || null;
      // Use golden's title as template name if available (common convention)
      if (golden?.title) names.set(node.node_id, golden.title);
    }
    setTemplateNames(names);
    setPrefilled(true);
  }

  const setTemplateName = (nodeId: number | string, name: string) => {
    setTemplateNames((prev) => {
      const next = new Map(prev);
      next.set(nodeId, name);
      return next;
    });
  };

  const runQc = async () => {
    if (!config.baseUrl || !config.apiKey || !config.sender) {
      setError("Enter Infobip API credentials first.");
      return;
    }
    if (waNodes.some((n) => !templateNames.get(n.node_id)?.trim())) {
      setError("All WhatsApp nodes must have a template name. Fill in every input field below.");
      return;
    }

    setError(null);
    setRunning(true);

    try {
      // Fetch all unique template names from Infobip (single API call)
      const uniqueNames = [...new Set(waNodes.map((n) => templateNames.get(n.node_id)!).filter(Boolean))];
      const templatesMap = await fetchMultipleWhatsAppTemplates(config, uniqueNames as string[]);

      if (templatesMap.size === 0) {
        setError("No templates found in Infobip. Check your sender number and template names.");
        setRunning(false);
        return;
      }

      // Compare each WhatsApp node against Infobip + golden sheet
      const reports: NodeReport[] = [];

      for (const node of waNodes) {
        const tmplName = templateNames.get(node.node_id) || "";
        const tmpl = templatesMap.get(tmplName) || null;

        // Golden sheet row
        const chKey = channelToGoldenKey(node.channel);
        const compositeKey = `${(node.country || "").toUpperCase()}_${(node.language || "EN").toUpperCase()}_${chKey}`;
        const golden = goldenMap?.get(compositeKey) || null;

        // Build comparison content
        const infobipBody = tmpl?.structure.body || "(not found)";
        const infobipStatus = tmpl?.status || "NOT_FOUND";
        const infobipHeader = tmpl?.structure.header?.text || tmpl?.structure.header?.mediaUrl || "";
        const infobipButtons = (tmpl?.structure.buttons || [])
          .map((b) => `${b.type}: ${b.text || b.url || ""}`)
          .join(" | ");
        const infobipPlaceholders = (tmpl?.structure.placeholders || []).join(", ");

        // Spell check on template content
        const [spellErrors, gsheetSpellErrors] = await Promise.all([
          checkSpellingGrammar({
            ...node,
            title: tmplName,
            message: infobipBody,
          }),
          checkGoldenRowSpelling(golden),
        ]);

        const linkCheck = validateUrl(node.url);
        const utmCheck = validateUtm(node, golden);
        const contentMatch = matchContent(node, golden);

        // Template-specific comparisons
        const templateFound = !!tmpl;
        const templateApproved = tmpl?.status === "APPROVED";
        void (tmpl
          ? (tmpl.structure.placeholders?.length || 0) === (golden?.message?.match(/\{\{\d+\}\}/g)?.length || 0)
          : null);

        const overall = computeOverall(spellErrors, gsheetSpellErrors, linkCheck, { url: "", scheme: "", status: "NOT_CHECKED", message: "", valid: null }, utmCheck, contentMatch);

        reports.push({
          node_id: node.node_id,
          node_name: `${node.node_name} (Template: ${tmplName})`,
          channel: "WhatsApp" as const,
          exponea_data: {
            title: `Template: ${tmplName} | Status: ${infobipStatus}`,
            message: [
              `Infobip Body: ${infobipBody.substring(0, 120)}${infobipBody.length > 120 ? "…" : ""}`,
              infobipHeader ? `Header: ${infobipHeader}` : "",
              infobipButtons ? `Buttons: ${infobipButtons}` : "",
              infobipPlaceholders ? `Placeholders: ${infobipPlaceholders}` : "",
            ].filter(Boolean).join("\n"),
            url: node.url || "",
            image: node.image || "",
            utm_params: node.utm_params || [],
          },
          gsheet_data: golden,
          qc_result: {
            spell_errors: spellErrors,
            gsheet_spell_errors: gsheetSpellErrors,
            link: linkCheck,
            image: { url: "", scheme: "", status: "NOT_CHECKED", message: "N/A for WhatsApp", valid: null },
            utm: utmCheck,
            content_match: {
              ...contentMatch,
              // Add template-specific checks
              title_match: templateFound ? templateApproved : false,
              message_match: templateFound,
            },
            overall_status: templateFound && !templateApproved ? "WARNING" : overall,
          },
        });
      }

      onReports(reports);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Infobip Credentials */}
      <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6">
        <div className="flex items-center gap-3 mb-4">
          <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-purple-100 text-purple-700 font-bold">1</span>
          <h2 className="text-lg font-bold text-slate-900">Infobip API Configuration</h2>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4 text-xs text-amber-800">
          🔐 Your API key is stored in browser memory only — sent only to Infobip.
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Base URL</label>
            <input type="text" value={config.baseUrl} onChange={(e) => setConfig({ ...config, baseUrl: e.target.value })} placeholder="https://xxxxx.api.infobip.com" className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">API Key</label>
            <input type="password" value={config.apiKey} onChange={(e) => setConfig({ ...config, apiKey: e.target.value })} placeholder="App xxxxxxxx" className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Sender Number</label>
            <input type="text" value={config.sender} onChange={(e) => setConfig({ ...config, sender: e.target.value })} placeholder="447860099299" className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          </div>
        </div>
      </div>

      {/* Template Names per Node */}
      <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6">
        <div className="flex items-center gap-3 mb-4">
          <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-cyan-100 text-cyan-700 font-bold">2</span>
          <h2 className="text-lg font-bold text-slate-900">WhatsApp Template Names</h2>
          <span className="text-xs bg-cyan-100 text-cyan-700 px-2 py-0.5 rounded-full font-semibold ml-2">{waNodes.length} node{waNodes.length !== 1 ? "s" : ""}</span>
        </div>

        {waNodes.length === 0 ? (
          <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-800">
            <p className="font-semibold">No WhatsApp nodes found.</p>
            <p>Your Exponea JSON must contain nodes with type "send-mobile-messaging-action" and message.channel = "whatsapp".</p>
          </div>
        ) : (
          <>
            <p className="text-sm text-slate-600 mb-4">
              Exponea does not export WhatsApp template names. Enter the Infobip template name for each node below.
              {goldenMap && " Names were pre-filled from your Google Sheet if available."}
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
              {waNodes.map((node) => (
                <div key={node.node_id} className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <span className="text-xs font-mono text-slate-500">#{node.node_id}</span>
                      <span className="text-sm font-semibold text-slate-800 ml-2">{node.node_name}</span>
                    </div>
                    <span className="text-[10px] bg-slate-200 text-slate-600 px-2 py-0.5 rounded-full">{node.country || "?"} · {node.language || "?"}</span>
                  </div>
                  <input
                    type="text"
                    value={templateNames.get(node.node_id) || ""}
                    onChange={(e) => setTemplateName(node.node_id, e.target.value)}
                    placeholder="e.g. order_confirmation_en"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                  {goldenMap && (
                    <p className="text-[10px] text-slate-400 mt-1">
                      Golden sheet: {(() => {
                        const chKey = channelToGoldenKey(node.channel);
                        const compositeKey = `${(node.country || "").toUpperCase()}_${(node.language || "EN").toUpperCase()}_${chKey}`;
                        const golden = goldenMap.get(compositeKey);
                        return golden?.title ? golden.title : "(no match)";
                      })()}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <button
              onClick={runQc}
              disabled={running || waNodes.some((n) => !templateNames.get(n.node_id)?.trim())}
              className="w-full bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-700 hover:to-teal-700 disabled:from-slate-300 disabled:to-slate-300 disabled:cursor-not-allowed text-white py-3 rounded-xl font-semibold transition shadow-md"
            >
              {running ? "Fetching templates from Infobip..." : "🔍 Fetch Templates & Run QC"}
            </button>
          </>
        )}

        {error && (
          <div className="mt-4 bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl text-sm">{error}</div>
        )}
      </div>
    </div>
  );
}
