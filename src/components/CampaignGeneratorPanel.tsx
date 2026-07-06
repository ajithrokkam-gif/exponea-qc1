import { useState, useRef } from "react";
import type { GoldenRow } from "../lib/types";
import { validateGoldenRow } from "../lib/campaignGenerator";
import { injectGoldenContent, type InjectionResult } from "../lib/templateInjector";

interface Props {
  sheetRows: GoldenRow[];
  onGenerate: (campaignName: string, startId: number) => void;
  onDownload: () => void;
  generated: ReturnType<typeof import("../lib/campaignGenerator").generateCampaignFromSheet> | null;
  /** External sheet context so we can reuse the same golden rules for injection */
  goldenMap: Map<string, GoldenRow> | null;
}

// ─── Template Injector Sub-UI ───────────────────────────────────────────────

interface InjectorPanelProps {
  goldenMap: Map<string, GoldenRow> | null;
  goldenRows: GoldenRow[];
}

function TemplateInjectorPanel({ goldenMap, goldenRows }: InjectorPanelProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [injResult, setInjResult] = useState<InjectionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const dragRef = useRef<HTMLDivElement>(null);

  const handleFile = async (file: File) => {
    if (!goldenMap || goldenRows.length === 0) {
      setError("Load a Google Sheet first. The Golden Rule content is required before injection.");
      return;
    }
    setSelectedFile(file);
    setError(null);
    setRunning(true);
    try {
      const text = await file.text();
      const referenceJson = JSON.parse(text);
      const result = injectGoldenContent(referenceJson, goldenMap, goldenRows);
      setInjResult(result);
      if (result.summary.updatedNodes === 0) {
        setError("No nodes were updated — check that your Google Sheet keys match the node names in the JSON.");
      }
    } catch (err) {
      setError("Failed to parse JSON: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setRunning(false);
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragRef.current?.classList.remove("border-indigo-500", "bg-indigo-50");
    const file = e.dataTransfer.files[0];
    if (file && file.name.endsWith(".json")) handleFile(file);
  };

  const downloadInjected = () => {
    if (!injResult) return;
    const blob = new Blob([JSON.stringify(injResult.updatedJson, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `injected_${selectedFile?.name || "campaign"}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div
        ref={dragRef}
        onDragOver={(e) => {
          e.preventDefault();
          dragRef.current?.classList.add("border-indigo-500", "bg-indigo-50");
        }}
        onDragLeave={() =>
          dragRef.current?.classList.remove("border-indigo-500", "bg-indigo-50")
        }
        onDrop={onDrop}
        onClick={() => (document.getElementById("injector-file-input") as HTMLInputElement)?.click()}
        className="rounded-2xl border-2 border-dashed border-slate-300 p-10 text-center cursor-pointer hover:border-indigo-400 transition-all"
      >
        <input
          id="injector-file-input"
          type="file"
          accept=".json"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
          }}
          className="hidden"
        />
        <div className="text-4xl mb-2">{selectedFile ? "✅" : "📁"}</div>
        <p className="text-slate-900 font-semibold">
          {selectedFile ? selectedFile.name : "Drop Exponea campaign JSON here — or click to browse"}
        </p>
        <p className="text-slate-500 text-xs mt-1">
          {selectedFile
            ? `${injResult?.summary.updatedNodes || 0} nodes updated with Golden Rule content`
            : "The file's structure, node IDs, positions, and settings will NOT be changed — only content + UTM."}
        </p>
      </div>

      {running && (
        <div className="text-center py-4 text-sm text-indigo-600 font-medium">Reading reference JSON and injecting Google Sheet content…</div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl text-sm">{error}</div>
      )}

      {injResult && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow">
          {/* Summary */}
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-slate-900">Injection Summary</h3>
            <div className="flex items-center gap-2">
              <button
                onClick={downloadInjected}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg"
              >
                📥 Download Updated JSON
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
            <Metric label="Updated nodes" value={injResult.summary.updatedNodes} color="emerald" />
            <Metric label="Push" value={injResult.summary.pushUpdates} color="blue" />
            <Metric label="SMS" value={injResult.summary.smsUpdates} color="amber" />
            <Metric label="WhatsApp" value={injResult.summary.whatsappUpdates} color="teal" />
          </div>

          {/* Change log */}
          <div className="mb-5">
            <h4 className="font-semibold text-slate-800 text-sm mb-2">Replacements</h4>
            <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-[10px] text-slate-500 uppercase border-b">
                  <tr>
                    <th className="text-left px-3 py-2">Node</th>
                    <th className="text-left px-3 py-2">Channel</th>
                    <th className="text-left px-3 py-2">Golden Key</th>
                    <th className="text-left px-3 py-2">Changes</th>
                  </tr>
                </thead>
                <tbody>
                  {injResult.replacements.map((r) => (
                    <tr key={r.node_id} className="border-t border-slate-100 align-top">
                      <td className="px-3 py-2 font-medium text-slate-800">[{r.node_id}] {r.node_name}</td>
                      <td className="px-3 py-2 text-slate-600">{r.channel}</td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-500">{r.golden_key}</td>
                      <td className="px-3 py-2">
                        <ul className="space-y-0.5">
                          {r.changes.map((c, i) => (
                            <li key={i} className="font-mono text-[11px]">
                              <span className="text-slate-500">{c.path}: </span>
                              <span className="text-red-600 line-through">{truncateText(c.old_value, 50)}</span>
                              <span className="text-slate-400 mx-1">→</span>
                              <span className="text-emerald-600">{truncateText(c.new_value, 50)}</span>
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Output JSON preview */}
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-slate-700 mb-2">View full updated JSON</summary>
            <div className="bg-slate-900 rounded-lg p-4 overflow-auto" style={{ maxHeight: "420px" }}>
              <pre className="text-[11px] text-green-400 font-mono whitespace-pre">
{JSON.stringify(injResult.updatedJson, null, 2)}
              </pre>
            </div>
          </details>

          {/* Unmatched */}
          {(injResult.unmatchedNodes.length > 0 || injResult.unmatchedSheetRows.length > 0) && (
            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {injResult.unmatchedNodes.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                  <p className="font-semibold text-amber-800 mb-1">Unmatched JSON nodes ({injResult.unmatchedNodes.length})</p>
                  <ul className="space-y-0.5 text-amber-700">
                    {injResult.unmatchedNodes.slice(0, 6).map((u, i) => (
                      <li key={i}>• {u.extra?.node_name as string} — {u.message}</li>
                    ))}
                  </ul>
                </div>
              )}
              {injResult.unmatchedSheetRows.length > 0 && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                  <p className="font-semibold text-blue-800 mb-1">Unused sheet rows ({injResult.unmatchedSheetRows.length})</p>
                  <ul className="space-y-0.5 text-blue-700">
                    {injResult.unmatchedSheetRows.slice(0, 6).map((u, i) => (
                      <li key={i}>• {String(u.key)} — {u.message}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Metric({ label, value, color }: { label: string; value: number; color: "emerald" | "blue" | "amber" | "teal" }) {
  const styles = {
    emerald: "bg-emerald-50 border-emerald-200 text-emerald-700",
    blue: "bg-blue-50 border-blue-200 text-blue-700",
    amber: "bg-amber-50 border-amber-200 text-amber-700",
    teal: "bg-teal-50 border-teal-200 text-teal-700",
  };
  return (
    <div className={`rounded-lg border p-3 text-center ${styles[color]}`}>
      <div className="text-xl font-bold">{value}</div>
      <div className="text-xs opacity-80">{label}</div>
    </div>
  );
}

function truncateText(text: string, max: number) {
  if (text.length <= max) return text;
  return text.substring(0, max) + "…";
}

// ─── Main Container (tabs: New Build vs Inject) ───────────────────────────

export function CampaignGeneratorPanel({
  sheetRows,
  onGenerate,
  onDownload,
  generated,
  goldenMap,
}: Props) {
  const [tab, setTab] = useState<"inject" | "generate">("inject");

  return (
    <div className="space-y-6">
      {/* Mode selector */}
      <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-4">
        <div className="flex gap-2">
          <button
            onClick={() => setTab("inject")}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
              tab === "inject"
                ? "bg-indigo-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            📥 Inject into Reference JSON
          </button>
          <button
            onClick={() => setTab("generate")}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
              tab === "generate"
                ? "bg-indigo-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            ⚙️ Generate New Campaign Nodes
          </button>
        </div>

        <p className="text-xs mt-3 text-slate-600">
          {tab === "inject"
            ? "Upload a Bloomreach Exponea campaign export JSON. The agent will preserve the entire JSON structure and inject only the content + UTM from the Google Sheet."
            : "Generate a brand-new campaign JSON from Google Sheet rows. Each sheet row becomes a new node."}
        </p>
      </div>

      {/* Inject Tab */}
      {tab === "inject" && (
        <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6">
          <h2 className="text-lg font-bold text-slate-900 mb-2">Template Injector — Exponea JSON Content Update</h2>
          <p className="text-sm text-slate-600 mb-4">
            1) Load your Google Sheet (Golden Rules) → 2) Upload your reference Exponea JSON → 3) Content is injected per node (title/message/body/URL/UTM) → 4) Download updated JSON
          </p>
          <TemplateInjectorPanel
            goldenMap={goldenMap}
            goldenRows={sheetRows}
          />
        </div>
      )}

      {/* Generate Tab — the original UI moved here */}
      {tab === "generate" && <GenerateTab sheetRows={sheetRows} onGenerate={onGenerate} onDownload={onDownload} generated={generated} />}
    </div>
  );
}

// ── Re-use original generate UI as a tab ───────────────────────────────────

function GenerateTab({
  sheetRows,
  onGenerate,
  onDownload,
  generated,
}: {
  sheetRows: GoldenRow[];
  onGenerate: (campaignName: string, startId: number) => void;
  onDownload: () => void;
  generated: ReturnType<typeof import("../lib/campaignGenerator").generateCampaignFromSheet> | null;
}) {
  const [campaignName, setCampaignName] = useState(`Campaign_${new Date().toISOString().slice(0, 10)}`);
  const [startId, setStartId] = useState(100);

  const validations = sheetRows.map((row) => ({
    row: `${row.country || "?"} - ${row.language || "?"} (${row.channel || "?"})`,
    errors: validateGoldenRow(row),
  }));

  const hasErrors = validations.some((v) => v.errors.length > 0);

  return (
    <div className="space-y-6">
      {/* Config */}
      <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6">
        <div className="flex items-center gap-3 mb-4">
          <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 font-bold">1</span>
          <h2 className="text-lg font-bold text-slate-900">Campaign Generator (New Build)</h2>
        </div>

        {sheetRows.length === 0 ? (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-800">
            <p className="font-semibold">No Google Sheet data loaded.</p>
            <p>Go back, load a Google Sheet with golden rule rows, then return here to generate campaign nodes.</p>
          </div>
        ) : (
          <>
            <p className="text-sm text-slate-600 mb-4">
              Generate Exponea campaign nodes from {sheetRows.length} Google Sheet rows.
              Each row becomes a node with the correct type, content, and UTM params.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Campaign Name</label>
                <input
                  type="text"
                  value={campaignName}
                  onChange={(e) => setCampaignName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Starting Node ID</label>
                <input
                  type="number"
                  value={startId}
                  onChange={(e) => setStartId(parseInt(e.target.value) || 100)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <button
              onClick={() => onGenerate(campaignName, startId)}
              disabled={sheetRows.length === 0}
              className="w-full bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 disabled:from-slate-300 disabled:to-slate-300 disabled:cursor-not-allowed text-white py-3 rounded-xl font-semibold transition shadow-md"
            >
              ⚙️ Generate {sheetRows.length} Node{sheetRows.length !== 1 ? "s" : ""}
            </button>
          </>
        )}
      </div>

      {/* Validation Preview */}
      {sheetRows.length > 0 && (
        <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-xl">{hasErrors ? "⚠️" : "✅"}</span>
            <h3 className="font-semibold text-slate-800">Row Validation</h3>
          </div>
          <div className="space-y-1 max-h-48 overflow-y-auto">
            {validations.map((v, i) => (
              <div key={i} className={`text-xs px-3 py-1.5 rounded-lg flex items-start gap-2 ${v.errors.length === 0 ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
                <span>{v.errors.length === 0 ? "✅" : "❌"}</span>
                <div>
                  <span className="font-medium">Row {i + 1}:</span> {v.row}
                  {v.errors.length > 0 && (
                    <ul className="list-disc list-inside ml-2 mt-0.5">
                      {v.errors.map((e, j) => <li key={j}>{e}</li>)}
                    </ul>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Generated Output */}
      {generated && (
        <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <span className="text-2xl">✅</span>
              <h3 className="font-semibold text-slate-800">Generated: {generated.campaignName}</h3>
            </div>
            <button
              onClick={onDownload}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg transition"
            >
              📥 Download JSON
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <div className="bg-slate-50 rounded-lg p-3 border border-slate-200 text-center">
              <div className="text-2xl font-bold text-slate-900">{generated.nodes.length}</div>
              <div className="text-xs text-slate-500">Total Nodes</div>
            </div>
            {Object.entries(generated.channelCounts).map(([ch, count]) => (
              <div key={ch} className="bg-slate-50 rounded-lg p-3 border border-slate-200 text-center">
                <div className="text-2xl font-bold text-indigo-600">{count}</div>
                <div className="text-xs text-slate-500">{ch}</div>
              </div>
            ))}
          </div>

          <div className="bg-slate-900 rounded-lg p-4 overflow-y-auto" style={{ maxHeight: "500px" }}>
            <pre className="text-xs text-green-400 font-mono whitespace-pre-wrap">
{JSON.stringify(generated.exportJson, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
