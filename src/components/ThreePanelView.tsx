import type { NodeReport, SpellIssue } from "../lib/types";

interface Props {
  report: NodeReport;
}

const STATUS_STYLES = {
  PASS: { bg: "bg-emerald-100", text: "text-emerald-800", border: "border-emerald-300", icon: "✅", label: "PASS" },
  WARNING: { bg: "bg-amber-100", text: "text-amber-800", border: "border-amber-300", icon: "⚠️", label: "WARNING" },
  ERROR: { bg: "bg-red-100", text: "text-red-800", border: "border-red-300", icon: "❌", label: "ERROR" },
} as const;

const LINK_STYLES = {
  OK: { color: "text-emerald-700", icon: "✅" },
  DEEPLINK: { color: "text-amber-700", icon: "⚠️" },
  INVALID: { color: "text-red-700", icon: "❌" },
  UNREACHABLE: { color: "text-red-700", icon: "❌" },
  ERROR: { color: "text-red-700", icon: "❌" },
  NOT_CHECKED: { color: "text-slate-400", icon: "—" },
} as const;

/**
 * Render a text string with grammar / spell error ranges highlighted inline.
 */
function HighlightedText({
  text,
  issues,
  className = "",
}: {
  text: string;
  issues: SpellIssue[];
  className?: string;
}) {
  if (!text) return <span className={`text-slate-400 italic ${className}`}>—</span>;
  if (issues.length === 0) return <span className={className}>{text}</span>;

  // Group issues by character range and severity
  const segments: Array<{ start: number; end: number; severity: SpellIssue["severity"]; issue: SpellIssue }> = [];
  for (const issue of issues) {
    const start = Math.max(0, issue.offset);
    const end = Math.min(text.length, issue.offset + issue.length);
    if (end > start) segments.push({ start, end, severity: issue.severity, issue });
  }

  if (segments.length === 0) return <span className={className}>{text}</span>;

  // Merge overlapping ranges
  segments.sort((a, b) => a.start - b.start);

  const result: React.ReactNode[] = [];
  let pos = 0;
  for (const seg of segments) {
    if (seg.start > pos) {
      result.push(<span key={`p${pos}`}>{text.substring(pos, seg.start)}</span>);
    }
    const segText = text.substring(seg.start, seg.end);
    const style =
      seg.severity === "ERROR"
        ? "bg-red-300 text-red-900 underline decoration-wavy decoration-red-600 font-semibold"
        : seg.severity === "WARNING"
        ? "bg-amber-200 text-amber-900 underline decoration-wavy decoration-amber-600"
        : "bg-blue-200 text-blue-900 underline decoration-dotted decoration-blue-600";

    result.push(
      <span
        key={`e${seg.start}`}
        className={`${style} px-0.5 rounded cursor-help`}
        title={`${seg.issue.rule_id}: ${seg.issue.message}${seg.issue.suggestions.length ? "\nSuggestion: " + seg.issue.suggestions.join(", ") : ""}`}
      >
        {segText}
      </span>
    );
    pos = seg.end;
  }
  if (pos < text.length) {
    result.push(<span key={`t${pos}`}>{text.substring(pos)}</span>);
  }

  return <span className={className}>{result}</span>;
}

export function ThreePanelView({ report }: Props) {
  const { exponea_data, gsheet_data, qc_result, node_name, channel, node_id } = report;
  const status = STATUS_STYLES[qc_result.overall_status];

  // Filter spell issues per field for inline highlighting
  const expTitleIssues = qc_result.spell_errors.filter((e) => e.field === "title");
  const expMsgIssues = qc_result.spell_errors.filter((e) => e.field === "message");

  const sheetTitleIssues = qc_result.gsheet_spell_errors?.filter((e) => e.field === "title") || [];
  const sheetMsgIssues = qc_result.gsheet_spell_errors?.filter((e) => e.field === "message") || [];

  return (
    <div className="bg-white rounded-xl shadow-md border border-slate-200 overflow-hidden">
      {/* Header */}
      <div className="bg-slate-800 text-white px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono bg-slate-700 px-2 py-0.5 rounded">#{node_id}</span>
          <span className="font-semibold">{node_name}</span>
          <span className="text-xs bg-slate-700 px-2 py-0.5 rounded-full">{channel}</span>
        </div>
        <span className={`text-xs px-3 py-1 rounded-full border font-semibold ${status.bg} ${status.text} ${status.border}`}>
          {status.icon} {status.label}
        </span>
      </div>

      {/* Three-panel grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 text-sm">
        {/* Panel 1: Exponea */}
        <div className="p-4 bg-blue-50/50">
          <PanelHeader icon="📱" title="Exponea Preview" color="blue" />
          <div className="mb-2">
            <Label text="Title" />
            <div
              className={`text-xs ml-2 break-words ${
                qc_result.content_match.title_match === false
                  ? "bg-red-100 text-red-800 px-1.5 py-0.5 rounded border-l-2 border-red-400"
                  : "text-slate-800"
              }`}
            >
              <HighlightedText text={exponea_data.title} issues={expTitleIssues} />
              {expTitleIssues.length > 0 && (
                <span className="ml-1 text-[10px] bg-red-200 text-red-800 px-1 rounded font-semibold">
                  {expTitleIssues.length} issue{expTitleIssues.length !== 1 ? "s" : ""}
                </span>
              )}
            </div>
          </div>

          <div className="mb-2">
            <Label text="Message" />
            <div
              className={`text-xs ml-2 break-words whitespace-pre-wrap ${
                qc_result.content_match.message_match === false
                  ? "bg-red-100 text-red-800 px-1.5 py-0.5 rounded border-l-2 border-red-400"
                  : "text-slate-800"
              }`}
            >
              <HighlightedText text={exponea_data.message} issues={expMsgIssues} />
              {expMsgIssues.length > 0 && (
                <span className="ml-1 text-[10px] bg-red-200 text-red-800 px-1 rounded font-semibold">
                  {expMsgIssues.length} issue{expMsgIssues.length !== 1 ? "s" : ""}
                </span>
              )}
            </div>
          </div>

          <Field label="URL" value={exponea_data.url} truncate highlight={qc_result.content_match.url_match === false} />
          {/* Quick diagnostic */}
          {!exponea_data.image && channel === "Mobile Push" && (
            <p className="text-[10px] text-amber-600 ml-2 mt-1 italic">
              ⚠️ No image URL in node data — check JSON data.image field
            </p>
          )}
          {/* Show image for any channel that has one */}
          {(channel === "Mobile Push" || exponea_data.image) && (
            <div className="mb-2">
              <Label text="Push Image" />
              <div className="ml-2 mt-1">
                {exponea_data.image ? (
                    <>
                    <img
                      src={exponea_data.image}
                      alt="Push notification creative"
                      referrerPolicy="no-referrer"
                      className="rounded-lg border border-slate-300 w-full max-h-48 object-contain bg-slate-100"
                      loading="lazy"
                      onLoad={() => {
                        console.log(`[QC] ✓ Image loaded: ${exponea_data.image.substring(0, 80)}...`);
                      }}
                      onError={(e) => {
                        const el = e.target as HTMLImageElement;
                        console.warn(`[QC] ✗ Image failed: ${exponea_data.image.substring(0, 80)}...`);
                        el.style.display = "none";
                        const fallback = el.nextElementSibling as HTMLElement | null;
                        if (fallback) fallback.style.display = "flex";
                      }}
                    />
                    <div className="hidden flex-col items-center justify-center gap-2 h-32 rounded-lg border-2 border-dashed border-amber-300 bg-amber-50 text-xs px-3 text-center">
                      <span className="text-amber-700 font-semibold">🖼️ brxcdn image blocked in browser</span>
                      <span className="text-amber-600">(CDN requires auth — image works in Exponea)</span>
                      <a
                        href={exponea_data.image}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 underline hover:text-blue-800"
                      >
                        ↗ Open image in new tab to verify
                      </a>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-slate-400 italic ml-2">No image in JSON</div>
                )}
                {exponea_data.image && (
                  <div className="text-[10px] text-slate-500 mt-1 break-all">
                    {exponea_data.image}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="mt-3">
            <Label text="UTM Params" />
            {exponea_data.utm_params.length === 0 ? (
              <p className="text-xs text-slate-400 italic ml-2">None configured</p>
            ) : (
              <div className="space-y-0.5 ml-2">
                {exponea_data.utm_params.map((p) => (
                  <div key={p.name} className="text-xs flex gap-1">
                    <span className="text-slate-500 font-mono">{p.name}:</span>
                    <span className="text-slate-800 truncate">{p.value}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Panel 2: Google Sheet */}
        <div className="p-4 bg-emerald-50/50">
          <PanelHeader icon="📊" title="Golden Sheet" color="emerald" />
          {!gsheet_data ? (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-800">
              <p className="font-semibold">⚠️ No matching row</p>
              <p className="mt-1">
                Expected key:{" "}
                <span className="font-mono bg-amber-100 px-1 rounded">
                  {node_name.toUpperCase().replace(/\s*-\s*/g, "_")}_PN
                </span>
              </p>
            </div>
          ) : (
            <>
              <div className="mb-2">
                <Label text="Title" />
                <div className="text-xs ml-2 break-words text-slate-800">
                  <HighlightedText text={gsheet_data.title} issues={sheetTitleIssues} />
                  {sheetTitleIssues.length > 0 && (
                    <span className="ml-1 text-[10px] bg-red-200 text-red-800 px-1 rounded font-semibold">
                      {sheetTitleIssues.length} issue{sheetTitleIssues.length !== 1 ? "s" : ""}
                    </span>
                  )}
                </div>
              </div>

              <div className="mb-2">
                <Label text="Message" />
                <div className="text-xs ml-2 break-words whitespace-pre-wrap text-slate-800">
                  <HighlightedText text={gsheet_data.message} issues={sheetMsgIssues} />
                  {sheetMsgIssues.length > 0 && (
                    <span className="ml-1 text-[10px] bg-red-200 text-red-800 px-1 rounded font-semibold">
                      {sheetMsgIssues.length} issue{sheetMsgIssues.length !== 1 ? "s" : ""}
                    </span>
                  )}
                </div>
              </div>

              <Field label="URL" value={gsheet_data.url} truncate />
              <Field label="utm_source" value={gsheet_data.utm_source} highlight={qc_result.content_match.utm_source_match === false} />
              <Field label="utm_campaign" value={gsheet_data.utm_campaign} highlight={qc_result.content_match.utm_campaign_match === false} />
              <Field label="utm_medium" value={gsheet_data.utm_medium} highlight={qc_result.content_match.utm_medium_match === false} />
            </>
          )}
        </div>

        {/* Panel 3: QC Agent Result */}
        <div className="p-4 bg-amber-50/50 space-y-3">
          <PanelHeader icon="🔍" title="QC Agent" color="amber" />

          {/* Content match */}
          <Section title="Content Match">
            {qc_result.content_match.sheet_found ? (
              <div className="space-y-0.5">
                <CheckRow label="Title" pass={qc_result.content_match.title_match} />
                <CheckRow label="Message" pass={qc_result.content_match.message_match} />
                <CheckRow label="URL" pass={qc_result.content_match.url_match} />
                <CheckRow label="utm_source" pass={qc_result.content_match.utm_source_match} />
                <CheckRow label="utm_campaign" pass={qc_result.content_match.utm_campaign_match} />
              </div>
            ) : (
              <p className="text-xs text-amber-700 italic ml-2">Cannot match — sheet row missing</p>
            )}
          </Section>

          {/* Spell / Grammar — Exponea */}
          <Section title={`Spell & Grammar — Exponea (${qc_result.spell_errors.length})`}>
            {qc_result.spell_errors.length === 0 ? (
              <p className="text-xs text-emerald-700 ml-2">✅ No issues found</p>
            ) : (
              <div className="space-y-1.5">
                {qc_result.spell_errors.map((e, i) => (
                  <SpellDiff key={i} error={e} />
                ))}
              </div>
            )}
          </Section>

          {/* Spell / Grammar — Google Sheet */}
          {qc_result.gsheet_spell_errors && qc_result.gsheet_spell_errors.length > 0 && (
            <Section title={`Spell & Grammar — Google Sheet (${qc_result.gsheet_spell_errors.length})`}>
              <div className="space-y-1.5">
                {qc_result.gsheet_spell_errors.map((e, i) => (
                  <SpellDiff key={i} error={e} />
                ))}
              </div>
            </Section>
          )}

          {/* Link */}
          <Section title="Link Validation">
            <LinkRow check={qc_result.link} />
          </Section>

          {/* Image */}
          {qc_result.image.url && (
            <Section title="Image URL">
              <LinkRow check={qc_result.image} />
            </Section>
          )}

          {/* UTM */}
          <Section title="UTM Tags">
            {qc_result.utm.valid ? (
              <p className="text-xs text-emerald-700 ml-2">✅ All tags valid</p>
            ) : (
              <div className="space-y-0.5">
                {qc_result.utm.issues.map((issue, i) => (
                  <p key={i} className="text-xs text-red-700 ml-2">❌ {issue}</p>
                ))}
              </div>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function PanelHeader({ icon, title, color }: { icon: string; title: string; color: "blue" | "emerald" | "amber" }) {
  const colors = {
    blue: "text-blue-700",
    emerald: "text-emerald-700",
    amber: "text-amber-700",
  };
  return (
    <h3 className={`font-bold ${colors[color]} mb-3 flex items-center gap-1.5 text-sm`}>
      <span>{icon}</span>
      {title}
    </h3>
  );
}

function Field({
  label,
  value,
  truncate = false,
  highlight = false,
}: {
  label: string;
  value: string;
  truncate?: boolean;
  highlight?: boolean;
}) {
  return (
    <div className="mb-2">
      <Label text={label} />
      <div
        className={`text-xs ml-2 break-words ${
          highlight ? "bg-red-100 text-red-800 px-1.5 py-0.5 rounded border-l-2 border-red-400" : "text-slate-800"
        } ${truncate ? "truncate" : ""}`}
      >
        {value || <span className="text-slate-400 italic">—</span>}
      </div>
    </div>
  );
}

function Label({ text }: { text: string }) {
  return <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">{text}</div>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-1 last:mb-0">
      <Label text={title} />
      <div className="mt-1">{children}</div>
    </div>
  );
}

function CheckRow({ label, pass }: { label: string; pass: boolean | null }) {
  return (
    <p className={`text-xs ml-2 flex items-center gap-1 ${pass === null ? "text-slate-400" : pass ? "text-emerald-700" : "text-red-700"}`}>
      <span>{pass === null ? "—" : pass ? "✅" : "❌"}</span>
      {label}
    </p>
  );
}

function LinkRow({ check }: { check: { status: keyof typeof LINK_STYLES; url: string; message: string } }) {
  const style = LINK_STYLES[check.status];
  if (!check.url) return <p className="text-xs ml-2 text-slate-400">No URL</p>;
  return (
    <div className="ml-2">
      <p className={`text-xs flex items-start gap-1 ${style.color}`}>
        <span className="shrink-0">{style.icon}</span>
        <span className="break-all">{check.message}</span>
      </p>
    </div>
  );
}

function SpellDiff({ error }: { error: SpellIssue }) {
  const severityStyle =
    error.severity === "ERROR"
      ? "bg-red-50 border-red-400 text-red-900"
      : error.severity === "STYLE"
      ? "bg-blue-50 border-blue-400 text-blue-900"
      : "bg-amber-50 border-amber-400 text-amber-900";

  return (
    <div className={`ml-2 p-2 rounded border-l-2 ${severityStyle}`}>
      <div className="flex items-center gap-1.5 mb-0.5">
        <span className="text-[10px] font-mono font-bold uppercase opacity-70">{error.field}</span>
        <span className="text-[10px] opacity-60">{error.rule_id}</span>
      </div>
      <p className="text-xs">
        <span className="line-through font-medium">{error.error_text}</span>
        {error.suggestions.length > 0 && (
          <>
            {" → "}
            <span className="font-semibold text-emerald-700">"{error.suggestions[0]}"</span>
          </>
        )}
      </p>
      <p className="text-[11px] opacity-70 mt-0.5">{error.message}</p>
    </div>
  );
}
