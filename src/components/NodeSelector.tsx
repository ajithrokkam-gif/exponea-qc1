import { useState } from "react";
import type { ScanResult } from "../lib/types";
import { CHANNEL_ICONS } from "../lib/agents/scanner";

interface Props {
  scanResult: ScanResult;
  onRunQC: (selectedIds: Array<number | string>) => void;
}

export function NodeSelector({ scanResult, onRunQC }: Props) {
  const [selected, setSelected] = useState<Array<number | string>>([]);

  const toggle = (id: number | string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const selectAllChannel = (ids: Array<number | string>) => {
    setSelected((prev) => {
      const merged = new Set(prev);
      for (const id of ids) merged.add(id);
      return Array.from(merged);
    });
  };

  const deselectAllChannel = (ids: Array<number | string>) => {
    const idSet = new Set(ids);
    setSelected((prev) => prev.filter((x) => !idSet.has(x)));
  };

  const selectAll = () => setSelected(scanResult.all_nodes.map((n) => n.node_id));
  const clearAll = () => setSelected([]);

  return (
    <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6 mb-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-6">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-purple-100 text-purple-700 font-bold">
              3
            </span>
            <h2 className="text-lg font-bold text-slate-900">Select Nodes for QC</h2>
          </div>
          <p className="text-sm text-slate-500 ml-11">
            Pick specific nodes or channels to run quality checks on
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={selectAll} className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg">
            Select All ({scanResult.total_nodes})
          </button>
          <button onClick={clearAll} className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg">
            Clear
          </button>
        </div>
      </div>

      <div className="space-y-6">
        {(Object.keys(scanResult.channels) as Array<keyof typeof scanResult.channels>).map((ch) => {
          const nodes = scanResult.channels[ch];
          if (nodes.length === 0) return null;
          const channelSelected = nodes.filter((n) => selected.includes(n.node_id)).length;
          const allIds = nodes.map((n) => n.node_id);
          const allSelected = channelSelected === nodes.length;

          return (
            <div key={ch}>
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-slate-700 flex items-center gap-2">
                  <span className="text-xl">{CHANNEL_ICONS[ch]}</span>
                  {ch}
                  <span className="text-xs font-normal text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                    {channelSelected} / {nodes.length}
                  </span>
                </h3>
                <button
                  onClick={() => (allSelected ? deselectAllChannel(allIds) : selectAllChannel(allIds))}
                  className="text-xs text-blue-600 hover:text-blue-800 font-medium"
                >
                  {allSelected ? "Deselect all" : "Select all"}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                {nodes.map((node) => {
                  const isSelected = selected.includes(node.node_id);
                  return (
                    <label
                      key={node.node_id}
                      className={`flex items-start gap-2 p-3 rounded-lg border cursor-pointer transition-all
                        ${isSelected ? "border-blue-500 bg-blue-50 shadow-sm" : "border-slate-200 hover:border-slate-400 bg-white"}`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggle(node.node_id)}
                        className="mt-0.5 accent-blue-600 w-4 h-4"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-mono text-slate-500">#{node.node_id}</div>
                        <div className="text-sm font-medium text-slate-900 truncate">{node.node_name}</div>
                        {node.title && (
                          <div className="text-xs text-slate-600 truncate mt-0.5">{node.title}</div>
                        )}
                        {node.image && (
                          <div className="text-[10px] text-blue-600 truncate mt-0.5 flex items-center gap-1">
                            <span>🖼️</span> Image extracted
                          </div>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <button
        disabled={selected.length === 0}
        onClick={() => onRunQC(selected)}
        className="mt-6 w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:from-slate-300 disabled:to-slate-300 disabled:cursor-not-allowed text-white py-3 rounded-xl font-semibold transition shadow-md"
      >
        🚀 Run QC on {selected.length} node{selected.length !== 1 ? "s" : ""}
      </button>
    </div>
  );
}
