import { useState } from "react";
import type { NodeReport, ChannelType } from "../lib/types";
import { CHANNEL_CHECKLISTS } from "../lib/checklists";
import { generatePdfReport } from "../lib/pdfReport";

interface Props {
  reports: NodeReport[];
}

export function ChecklistPanel({ reports }: Props) {
  // Group reports by channel to show relevant checklists
  const channels = Array.from(new Set(reports.map((r) => r.channel))) as ChannelType[];
  const [expanded, setExpanded] = useState<ChannelType | null>(channels[0] || null);

  return (
    <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6 sticky top-6">
      <div className="flex items-center gap-2 mb-4">
        <span className="text-2xl">📋</span>
        <h2 className="text-lg font-bold text-slate-900">Channel QC Checklists</h2>
      </div>
      <p className="text-xs text-slate-500 mb-4">
        Best-practice checks for each CRM channel. Use these as a manual sign-off guide.
      </p>

      <div className="space-y-2">
        {channels.map((ch) => {
          const items = CHANNEL_CHECKLISTS[ch] || [];
          const isOpen = expanded === ch;
          const chReports = reports.filter((r) => r.channel === ch);
          const chErrors = chReports.filter((r) => r.qc_result.overall_status === "ERROR").length;
          const chWarns = chReports.filter((r) => r.qc_result.overall_status === "WARNING").length;

          return (
            <div key={ch} className="border border-slate-200 rounded-lg overflow-hidden">
              <button
                onClick={() => setExpanded(isOpen ? null : ch)}
                className="w-full px-4 py-3 flex items-center justify-between hover:bg-slate-50 transition"
              >
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm text-slate-900">{ch}</span>
                  <span className="text-xs text-slate-500">({chReports.length})</span>
                  {chErrors > 0 && (
                    <span className="text-xs bg-red-100 text-red-700 px-1.5 py-0.5 rounded">
                      {chErrors} err
                    </span>
                  )}
                  {chWarns > 0 && chErrors === 0 && (
                    <span className="text-xs bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded">
                      {chWarns} warn
                    </span>
                  )}
                </div>
                <span className={`text-slate-400 transition-transform ${isOpen ? "rotate-180" : ""}`}>
                  ▼
                </span>
              </button>

              {isOpen && (
                <div className="border-t border-slate-200 bg-slate-50 p-3">
                  <ul className="space-y-2">
                    {items.map((item) => (
                      <li key={item.id} className="flex items-start gap-2 text-xs">
                        <input
                          type="checkbox"
                          className="mt-0.5 accent-indigo-600 w-3.5 h-3.5 shrink-0"
                        />
                        <div>
                          <div className="flex items-center gap-1.5">
                            <SeverityBadge severity={item.severity} />
                            <span className="text-slate-800 font-medium">{item.label}</span>
                          </div>
                          {item.description && (
                            <p className="text-slate-500 mt-0.5">{item.description}</p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-4 pt-4 border-t border-slate-200 space-y-2">
        <button
          onClick={() => generatePdfReport(reports)}
          className="w-full px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold rounded-lg transition"
        >
          📄 Download PDF Report
        </button>
        <button
          onClick={() => exportReport(reports)}
          className="w-full px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg transition"
        >
          📥 Export JSON (raw data)
        </button>
      </div>
    </div>
  );
}

function SeverityBadge({ severity }: { severity: "critical" | "important" | "nice-to-have" }) {
  const styles = {
    critical: "bg-red-100 text-red-700 border-red-300",
    important: "bg-amber-100 text-amber-700 border-amber-300",
    "nice-to-have": "bg-blue-100 text-blue-700 border-blue-300",
  };
  const label = {
    critical: "CRIT",
    important: "IMP",
    "nice-to-have": "NICE",
  };
  return (
    <span className={`text-[9px] font-bold px-1 py-0.5 rounded border ${styles[severity]}`}>
      {label[severity]}
    </span>
  );
}

function exportReport(reports: NodeReport[]) {
  const data = {
    generated_at: new Date().toISOString(),
    summary: {
      total: reports.length,
      pass: reports.filter((r) => r.qc_result.overall_status === "PASS").length,
      warning: reports.filter((r) => r.qc_result.overall_status === "WARNING").length,
      error: reports.filter((r) => r.qc_result.overall_status === "ERROR").length,
    },
    reports,
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `qc_report_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
