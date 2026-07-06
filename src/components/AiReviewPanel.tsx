import { useState, useMemo } from "react";
import type { NodeReport } from "../lib/types";
import type { AiConfig, AiReviewResult } from "../lib/aiReview";
import { runSelectedAiReview, detectLanguage } from "../lib/aiReview";

interface Props { reports: NodeReport[] }

const DEFAULT_CONFIG: AiConfig = {
  endpoint: "https://api.openai.com/v1/chat/completions",
  apiKey: "",
  model: "gpt-4o-mini",
};

export function AiReviewPanel({ reports }: Props) {
  const [config, setConfig] = useState<AiConfig>(DEFAULT_CONFIG);
  const [results, setResults] = useState<AiReviewResult[] | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<number | string>>(new Set());

  const nodesWithLang = useMemo(
    () => reports.map((r) => ({ report: r, language: detectLanguage(r) })),
    [reports]
  );

  const arNodes = nodesWithLang.filter((n) => n.language === "ar" || n.language === "mixed");

  // Pre-select Arabic nodes by default
  const [selectedIds, setSelectedIds] = useState<Set<number | string>>(
    () => new Set(arNodes.map((n) => n.report.node_id))
  );

  const toggleNode = (id: number | string) => setSelectedIds((prev) => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });
  const selectAll = () => setSelectedIds(new Set(reports.map((r) => r.node_id)));
  const selectArabic = () => setSelectedIds(new Set(arNodes.map((n) => n.report.node_id)));
  const clearSelection = () => setSelectedIds(new Set());

  const toggleExpand = (id: number | string) => setExpanded((prev) => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const runReview = async () => {
    if (!config.apiKey.trim()) { setError("Please enter your API key."); return; }
    const selected = reports.filter((r) => selectedIds.has(r.node_id));
    if (selected.length === 0) { setError("No nodes selected."); return; }

    setError(null);
    setRunning(true);
    setResults(null);
    setProgress({ done: 0, total: selected.length });

    try {
      const res = await runSelectedAiReview(selected, config, (done, total) =>
        setProgress({ done, total })
      );
      setResults(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  const totalIssues = results?.reduce((s, r) => s + r.issues.length, 0) ?? 0;
  const errorIssues = results?.reduce((s, r) => s + r.issues.filter((i) => i.severity === "ERROR").length, 0) ?? 0;
  const warnIssues = results?.reduce((s, r) => s + r.issues.filter((i) => i.severity === "WARNING").length, 0) ?? 0;

  return (
    <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6 mb-6">
      <div className="flex items-center gap-2 mb-4">
        <span className="text-2xl">🤖</span>
        <h2 className="text-lg font-bold text-slate-900">AI-Powered Content Review</h2>
        {results && (
          <span className="ml-auto text-xs bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full font-semibold">
            {totalIssues} issue{totalIssues !== 1 ? "s" : ""}
          </span>
        )}
      </div>

      <p className="text-xs text-slate-600 mb-4">
        <strong>Optional — user triggered.</strong> Uses an LLM (GPT-4o-mini, Copilot, or any OpenAI-compatible endpoint)
        to review content. Your API key stays in your browser.
      </p>

      {/* Arabic callout */}
      {arNodes.length > 0 && !results && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 mb-4 text-xs">
          <p className="font-semibold text-emerald-800 mb-1">
            🕌 {arNodes.length} Arabic node{arNodes.length !== 1 ? "s" : ""} detected — pre-selected for review
          </p>
          <p className="text-emerald-700">
            The AI agent sends a native Arabic prompt (الإملاء والنحو) for grammar review.
            Arabic nodes are pre-selected below.
          </p>
        </div>
      )}

      {/* Config + node selector — shown before running */}
      {!results && (
        <>
          {/* Quick select buttons */}
          <div className="flex gap-2 mb-3">
            <button onClick={selectAll} className="text-[10px] px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded font-medium text-slate-700">Select All</button>
            {arNodes.length > 0 && (
              <button onClick={selectArabic} className="text-[10px] px-2 py-1 bg-emerald-100 hover:bg-emerald-200 rounded font-medium text-emerald-700">Arabic Only</button>
            )}
            <button onClick={clearSelection} className="text-[10px] px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded font-medium text-slate-500">Clear</button>
            <span className="text-[10px] text-slate-400 self-center ml-auto">{selectedIds.size} of {reports.length} selected</span>
          </div>

          {/* Node checklist */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-1.5 mb-4 max-h-32 overflow-y-auto border border-slate-200 rounded-lg p-2">
            {nodesWithLang.map(({ report: r, language }) => (
              <label
                key={r.node_id}
                className={`flex items-center gap-2 px-2 py-1.5 rounded border cursor-pointer text-xs ${
                  selectedIds.has(r.node_id) ? "border-indigo-400 bg-indigo-50" : "border-slate-200 hover:border-slate-300"
                }`}
              >
                <input type="checkbox" checked={selectedIds.has(r.node_id)} onChange={() => toggleNode(r.node_id)} className="accent-indigo-600 w-3 h-3" />
                <span className="text-slate-700 truncate flex-1">[{r.node_id}] {r.node_name}</span>
                <span className={`text-[9px] font-bold px-1 py-0.5 rounded ${
                  language === "ar" ? "bg-emerald-100 text-emerald-700" : language === "mixed" ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-500"
                }`}>
                  {language.toUpperCase()}
                </span>
              </label>
            ))}
          </div>

          {/* API Key + Model + Run */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1">API Key</label>
              <input type="password" value={config.apiKey} onChange={(e) => setConfig({ ...config, apiKey: e.target.value })} placeholder="sk-..." className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1">Model</label>
              <input type="text" value={config.model} onChange={(e) => setConfig({ ...config, model: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            </div>
            <div className="flex items-end">
              <button onClick={runReview} disabled={running || !config.apiKey.trim() || selectedIds.size === 0}
                className="w-full px-4 py-2 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 disabled:from-slate-300 disabled:to-slate-300 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg transition">
                {running ? `Reviewing... (${progress.done}/${progress.total})` : `🤖 Run AI Review (${selectedIds.size})`}
              </button>
            </div>
          </div>
        </>
      )}

      {/* Progress bar */}
      {running && (
        <div className="mb-4 mt-4">
          <div className="flex justify-between text-xs text-slate-600 mb-1">
            <span>AI reviewing {progress.total} node{progress.total !== 1 ? "s" : ""}...</span>
            <span>{Math.round((progress.done / progress.total) * 100)}%</span>
          </div>
          <div className="w-full bg-slate-200 rounded-full h-2">
            <div className="bg-gradient-to-r from-indigo-500 to-purple-500 h-2 rounded-full transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
          </div>
        </div>
      )}

      {error && <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl text-sm mb-4">{error}</div>}

      {/* Summary */}
      {results && (
        <>
          <div className="grid grid-cols-4 gap-3 mb-4">
            <div className="bg-slate-50 rounded-lg p-3 border text-center"><div className="text-lg font-bold text-slate-900">{results.length}</div><div className="text-[10px] text-slate-500">Reviewed</div></div>
            <div className="bg-red-50 rounded-lg p-3 border text-center"><div className="text-lg font-bold text-red-600">{errorIssues}</div><div className="text-[10px] text-red-500">❌ Errors</div></div>
            <div className="bg-amber-50 rounded-lg p-3 border text-center"><div className="text-lg font-bold text-amber-600">{warnIssues}</div><div className="text-[10px] text-amber-500">⚠️ Warnings</div></div>
            <div className="bg-emerald-50 rounded-lg p-3 border text-center"><div className="text-lg font-bold text-emerald-600">{totalIssues - errorIssues - warnIssues}</div><div className="text-[10px] text-emerald-500">Style Notes</div></div>
          </div>

          {/* Per-node results */}
          <div className="space-y-3 max-h-[60vh] overflow-y-auto">
            {results.map((r) => (
              <div key={r.node_id} className="border border-slate-200 rounded-lg overflow-hidden">
                <button onClick={() => toggleExpand(r.node_id)} className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50 transition">
                  <div className="flex items-center gap-2">
                    <span className={r.issues.some((i) => i.severity === "ERROR") ? "text-red-500" : r.issues.length > 0 ? "text-amber-500" : "text-emerald-500"}>
                      {r.issues.some((i) => i.severity === "ERROR") ? "❌" : r.issues.length > 0 ? "⚠️" : "✅"}
                    </span>
                    <span className="text-sm font-medium text-slate-800">[{r.node_id}] {r.node_name}</span>
                    <span className="text-xs bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">{r.channel}</span>
                    <span className={`text-[9px] font-bold px-1 py-0.5 rounded ${r.language === "ar" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{r.language.toUpperCase()}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {r.issues.length > 0 && <span className="text-xs bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full">{r.issues.length} issue{r.issues.length !== 1 ? "s" : ""}</span>}
                    <span className={`text-slate-400 transition-transform ${expanded.has(r.node_id) ? "rotate-180" : ""}`}>▼</span>
                  </div>
                </button>

                {expanded.has(r.node_id) && (
                  <div className="border-t border-slate-200 p-4 bg-slate-50 space-y-3">
                    <div>
                      <div className="text-[10px] font-semibold text-slate-500 uppercase mb-1">Overall</div>
                      <p className="text-xs text-slate-700">{r.overall_notes}</p>
                    </div>
                    <div>
                      <div className="text-[10px] font-semibold text-slate-500 uppercase mb-1">Tone</div>
                      <p className="text-xs text-slate-700">{r.tone_assessment}</p>
                    </div>

                    {r.issues.length > 0 && (
                      <div>
                        <div className="text-[10px] font-semibold text-slate-500 uppercase mb-2">Issues ({r.issues.length})</div>
                        <div className="space-y-2">
                          {r.issues.map((issue, i) => {
                            const sev = issue.severity === "ERROR" ? "border-red-300 bg-red-50" : issue.severity === "WARNING" ? "border-amber-300 bg-amber-50" : "border-blue-300 bg-blue-50";
                            const sevBadge = issue.severity === "ERROR" ? "bg-red-200 text-red-800" : issue.severity === "WARNING" ? "bg-amber-200 text-amber-800" : "bg-blue-200 text-blue-800";
                            return (
                              <div key={i} className={`border-l-2 rounded p-2 ${sev}`}>
                                <div className="flex items-center gap-2 mb-1">
                                  <span className="text-[9px] font-bold uppercase px-1 py-0.5 rounded bg-white border">{issue.category}</span>
                                  <span className="text-[9px] font-bold uppercase opacity-70">{issue.field}</span>
                                  <span className={`text-[9px] font-bold px-1 py-0.5 rounded ${sevBadge}`}>{issue.severity}</span>
                                </div>
                                <p className="text-xs">
                                  <span className="line-through text-red-500 font-medium">{issue.original_text}</span>
                                  {issue.suggestion && <><span className="text-slate-400 mx-1">→</span><span className="text-emerald-600 font-semibold">{issue.suggestion}</span></>}
                                </p>
                                <p className="text-[11px] text-slate-600 mt-1">{issue.explanation}</p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {r.brand_violations.length > 0 && (
                      <div>
                        <div className="text-[10px] font-semibold text-red-600 uppercase mb-1">⚠️ Brand Violations</div>
                        <ul className="list-disc list-inside text-xs text-red-700 space-y-0.5">
                          {r.brand_violations.map((v, j) => <li key={j}>{v}</li>)}
                        </ul>
                      </div>
                    )}

                    <details>
                      <summary className="text-[10px] text-slate-400 cursor-pointer hover:text-slate-600">View raw AI response</summary>
                      <pre className="text-[10px] text-slate-500 mt-1 whitespace-pre-wrap bg-slate-100 p-2 rounded">{r.raw_response}</pre>
                    </details>
                  </div>
                )}
              </div>
            ))}
          </div>

          <button onClick={() => { setResults(null); setError(null); }} className="mt-4 text-xs text-indigo-600 hover:text-indigo-800 underline">
            ← Change selection / re-run
          </button>
        </>
      )}
    </div>
  );
}
