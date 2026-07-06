import { useState, useRef } from "react";
import type { ScanResult } from "../lib/types";

interface Props {
  scanResult: ScanResult | null;
  onRunQc: (html: string) => void;
}

export function EmailQcPanel({ scanResult, onRunQc }: Props) {
  const [pasteMode, setPasteMode] = useState<"paste" | "upload">("upload");
  const [htmlInput, setHtmlInput] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const emailCount = scanResult?.all_nodes.filter((n) => n.channel === "Email").length || 0;

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setFileName(file.name);
      const reader = new FileReader();
      reader.onload = () => {
        setHtmlInput(reader.result as string);
      };
      reader.readAsText(file);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6">
        <div className="flex items-center gap-3 mb-4">
          <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-orange-100 text-orange-700 font-bold">1</span>
          <h2 className="text-lg font-bold text-slate-900">Email Test Proof</h2>
        </div>

        {emailCount === 0 ? (
          <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-800">
            <p className="font-semibold">No Email nodes found in the uploaded JSON.</p>
            <p>Upload an Exponea campaign JSON that contains Email nodes.</p>
          </div>
        ) : (
          <>
            <p className="text-sm text-slate-600 mb-4">
              {emailCount} Email node{emailCount !== 1 ? "s" : ""} detected. Upload or paste the HTML of the test email proof.
              The tool will extract: subject line, from name/email, reply-to, preheader, all links &amp; images, and body text.
              Images will be scanned for text using alt text + filename analysis.
            </p>

            {/* Mode toggle */}
            <div className="flex gap-2 mb-4">
              <button
                onClick={() => setPasteMode("upload")}
                className={`px-4 py-2 text-sm font-medium rounded-lg border transition ${pasteMode === "upload" ? "bg-orange-600 text-white border-orange-600" : "bg-white text-slate-600 border-slate-300"}`}
              >
                📤 Upload HTML
              </button>
              <button
                onClick={() => setPasteMode("paste")}
                className={`px-4 py-2 text-sm font-medium rounded-lg border transition ${pasteMode === "paste" ? "bg-orange-600 text-white border-orange-600" : "bg-white text-slate-600 border-slate-300"}`}
              >
                📝 Paste HTML
              </button>
            </div>

            {pasteMode === "upload" ? (
              <div
                onClick={() => fileRef.current?.click()}
                className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center cursor-pointer hover:border-orange-400 hover:bg-orange-50 transition"
              >
                <input ref={fileRef} type="file" accept=".html,.htm" onChange={handleFile} className="hidden" />
                <div className="text-3xl mb-2">{fileName ? "✅" : "📧"}</div>
                <p className="text-slate-900 font-semibold">{fileName || "Click to upload email HTML file"}</p>
                <p className="text-slate-500 text-xs mt-1">.html or .htm (save email as HTML from your email client)</p>
              </div>
            ) : (
              <textarea
                value={htmlInput}
                onChange={(e) => setHtmlInput(e.target.value)}
                placeholder={`Paste the full HTML of your test email here...

Tip: In your email client, choose "Show Original" or "View Source",
then copy the entire HTML content.`}
                className="w-full h-64 px-4 py-3 border border-slate-300 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-orange-500 resize-y"
              />
            )}

            <button
              onClick={() => onRunQc(htmlInput)}
              disabled={!htmlInput.trim()}
              className="mt-4 w-full bg-gradient-to-r from-orange-600 to-rose-600 hover:from-orange-700 hover:to-rose-700 disabled:from-slate-300 disabled:to-slate-300 disabled:cursor-not-allowed text-white py-3 rounded-xl font-semibold transition shadow-md"
            >
              🔍 Analyze Email ({htmlInput.length.toLocaleString()} chars)
            </button>
          </>
        )}
      </div>

      <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6">
        <div className="flex items-center gap-2 mb-3">
          <span className="text-xl">💡</span>
          <h3 className="font-semibold text-slate-800">How the Email Agent Works</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div className="bg-green-50 border border-green-200 rounded-lg p-3">
            <p className="font-semibold text-green-800 text-xs mb-1">📄 HTML Parsing</p>
            <ul className="text-xs text-green-700 space-y-0.5 list-disc list-inside">
              <li>Subject line (&lt;title&gt;)</li>
              <li>From name / email (meta/comments)</li>
              <li>Reply-to address</li>
              <li>Preheader (hidden text)</li>
            </ul>
          </div>
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
            <p className="font-semibold text-blue-800 text-xs mb-1">🔗 Content Extraction</p>
            <ul className="text-xs text-blue-700 space-y-0.5 list-disc list-inside">
              <li>All links with href + text</li>
              <li>CTA detection (buttons)</li>
              <li>All images with src + alt</li>
              <li>UTM parameter parsing</li>
              <li>OCR text from alt &amp; filenames</li>
            </ul>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
            <p className="font-semibold text-amber-800 text-xs mb-1">✅ Cross-Ref Checks</p>
            <ul className="text-xs text-amber-700 space-y-0.5 list-disc list-inside">
              <li>Subject vs golden rule</li>
              <li>Preheader vs golden</li>
              <li>Grammar on body+OCR text</li>
              <li>Link validation (HTTP/scheme)</li>
              <li>UTM tag validation</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
