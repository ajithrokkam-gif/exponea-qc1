import { useState, useRef } from "react";
import type { ScanResult } from "../lib/types";
import { CHANNEL_ICONS } from "../lib/agents/scanner";

interface Props {
  onJsonUpload: (file: File) => void;
  onLoadSheet: (url: string) => void;
  loadingSheet: boolean;
  scanResult: ScanResult | null;
  sheetRowCount: number;
}

export function FileUpload({ onJsonUpload, onLoadSheet, loadingSheet, scanResult, sheetRowCount }: Props) {
  const [sheetUrl, setSheetUrl] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file && file.name.endsWith(".json")) {
      setFileName(file.name);
      onJsonUpload(file);
    }
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setFileName(file.name);
      onJsonUpload(file);
    }
  };

  const loadDemo = () => {
    const demo = getDemoJson();
    const file = new File([JSON.stringify(demo, null, 2)], "demo_campaign.json", { type: "application/json" });
    setFileName("demo_campaign.json");
    onJsonUpload(file);
    setSheetUrl("https://docs.google.com/spreadsheets/d/1C_3yaDMfG_YAtCv5P0bbxj7mQcKARycEXES-QjMkNOE/edit?usp=sharing");
  };

  return (
    <div className="space-y-6">
      {/* JSON Upload */}
      <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6">
        <div className="flex items-center gap-3 mb-4">
          <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-100 text-blue-700 font-bold">
            1
          </span>
          <h2 className="text-lg font-bold text-slate-900">Upload Exponea Campaign JSON</h2>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all
            ${dragOver ? "border-blue-500 bg-blue-50" : "border-slate-300 hover:border-slate-400 hover:bg-slate-50"}
            ${fileName ? "border-green-500 bg-green-50" : ""}`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleFile}
            className="hidden"
          />
          <div className="text-4xl mb-2">{fileName ? "✅" : "📂"}</div>
          <p className="text-slate-900 font-semibold">
            {fileName ? fileName : "Drop JSON file here or click to browse"}
          </p>
          <p className="text-slate-500 text-sm mt-1">
            {fileName
              ? `${scanResult?.total_nodes || 0} channel nodes discovered`
              : "Bloomreach Exponea campaign export (.json)"}
          </p>
        </div>

        {scanResult && (
          <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3">
            {(Object.keys(scanResult.channels) as Array<keyof typeof scanResult.channels>).map((ch) => (
              <div key={ch} className="bg-slate-50 rounded-lg p-3 border border-slate-200">
                <div className="text-2xl">{CHANNEL_ICONS[ch]}</div>
                <div className="text-xs text-slate-500 font-medium">{ch}</div>
                <div className="text-lg font-bold text-slate-900">{scanResult.channels[ch].length}</div>
              </div>
            ))}
          </div>
        )}

        <button
          onClick={loadDemo}
          className="mt-4 text-xs text-blue-600 hover:text-blue-800 underline"
        >
          ✨ Load demo data (sample H&M MENA Push campaign)
        </button>
      </div>

      {/* Google Sheet Config */}
      <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-6">
        <div className="flex items-center gap-3 mb-4">
          <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-green-100 text-green-700 font-bold">
            2
          </span>
          <h2 className="text-lg font-bold text-slate-900">Link Golden Rule Google Sheet</h2>
        </div>

        <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 mb-4 text-xs text-blue-900">
          <p className="font-semibold mb-1">📋 Sheet requirements:</p>
          <ul className="list-disc list-inside space-y-0.5 ml-2">
            <li>Sheet must be shared as <span className="font-mono bg-blue-100 px-1 rounded">Anyone with the link can view</span></li>
            <li>Accepts H&M format: <span className="font-mono">MARKET, LANG, CHANNEL, Golden Title, Golden Message Body, Golden Expected Deeplink / URL, UTM Campaign</span></li>
            <li>Or standard format: <span className="font-mono">Country, Language, Channel, Title, Message, URL, UTM_Source, UTM_Campaign, UTM_Medium</span></li>
            <li>No API key needed — uses Google's public CSV export</li>
          </ul>
        </div>

        <div className="flex flex-col md:flex-row gap-3">
          <input
            type="url"
            value={sheetUrl}
            onChange={(e) => setSheetUrl(e.target.value)}
            placeholder="https://docs.google.com/spreadsheets/d/..."
            className="flex-1 px-4 py-3 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent"
          />
          <button
            onClick={() => onLoadSheet(sheetUrl)}
            disabled={!sheetUrl.trim() || loadingSheet || !scanResult}
            className="px-6 py-3 bg-green-600 hover:bg-green-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-semibold rounded-lg transition whitespace-nowrap"
          >
            {loadingSheet ? "Loading…" : sheetRowCount > 0 ? `✓ Reload (${sheetRowCount} rows)` : "Load Sheet"}
          </button>
        </div>

        {sheetRowCount > 0 && (
          <p className="text-green-700 text-sm mt-3">
            ✅ Loaded {sheetRowCount} golden-rule rows from Google Sheet
          </p>
        )}
      </div>
    </div>
  );
}

/** Small built-in demo so users can try the app without real data. */
function getDemoJson() {
  return {
    items: [
      {
        id: 977,
        type: "push-notification-mobile-action",
        name: "UAE - EN",
        data: JSON.stringify({
          title: "Great prices begins with H&M",
          message: "Level up your wardrobe. Shop summer essentials now!",
          url: "hmMena://catalog/category/men-summer-edits-2026",
          image: "https://brxcdn.com/alx-app-storage/ed2c70a4-2006-11ea-a384-5eb5c90936dd/media/original/e5a52a76-2479-11ee-9f68-fa675eef0245",
        }),
        url_params: [
          { name: "utm_source", value: "exponea" },
          { name: "utm_medium", value: "push" },
          { name: "utm_campaign", value: "HM_All_PN_EN_3_170723-1" },
        ],
      },
      {
        id: 876,
        type: "push-notification-mobile-action",
        name: "KSA - EN",
        data: JSON.stringify({
          title: "Great prices begins with H&M — you going to love it",
          message: "Shop now and stock you vanity! \ud83c\udfc3\u200d\u2640\ufe0f\ud83d\udca8\u2728 Level up you wardrobe with our new collection. Your going to find everything you need for a complete makeover. Click hear to explore the latest arrivals! Free shipping on all orders over AED 200.",
          url: "https://h6yn.adj.st/home?adj_t=abc123",
          image: "https://brxcdn.com/alx-app-storage/ed2c70a4-2006-11ea-a384-5eb5c90936dd/media/original/deedca76-2479-11ee-b695-a2a1d474576d",
        }),
        url_params: [
          { name: "utm_source", value: "exponea" },
          { name: "utm_medium", value: "push" },
          { name: "utm_campaign", value: "HM_All_PN_EN_3_170723-1" },
        ],
      },
      {
        id: 882,
        type: "push-notification-mobile-action",
        name: "EGY - EN",
        data: JSON.stringify({
          title: "Starting from EGP 125",
          message: "Your summer lookbook is here. Free shipping over EGP 1500.",
          url: "https://h6yn.adj.st/home?adj_t=xyz789",
          image: "https://brxcdn.com/alx-app-storage/ed2c70a4-2006-11ea-a384-5eb5c90936dd/media/original/ef163320-2479-11ee-9d80-f263506a9e44",
        }),
        url_params: [
          { name: "utm_source", value: "exponea" },
          { name: "utm_medium", value: "push" },
          { name: "utm_campaign", value: "HM_All_PN_EN_3_220323-1_All" },
        ],
      },
      {
        id: 901,
        type: "email-action",
        name: "UAE - EN - Newsletter",
        data: JSON.stringify({
          title: "Your Weekly Style Digest",
          message: "Hi {{customer.first_name}}, check out this week's picks...",
          url: "https://www.hm.com/uae-en/newsletter",
          image: "",
        }),
        url_params: [
          { name: "utm_source", value: "email" },
          { name: "utm_medium", value: "newsletter" },
          { name: "utm_campaign", value: "HM_Weekly_UAE" },
        ],
      },
      {
        id: 902,
        type: "sms-action",
        name: "KSA - EN - Flash Sale",
        data: JSON.stringify({
          title: "",
          message: "H&M Flash Sale! 30% off storewide. 24 hrs only. Shop: https://hm.ly/abc T&Cs apply. Reply STOP to opt out",
          url: "",
          image: "",
        }),
        url_params: [],
      },
      {
        id: 903,
        type: "whatsapp-action",
        name: "KWT - EN - Order Update",
        data: JSON.stringify({
          title: "Order Shipped",
          message: "Your order {{1}} has shipped! Track here: {{2}}",
          url: "https://wa.me/order/track",
          image: "",
        }),
        url_params: [
          { name: "utm_source", value: "whatsapp" },
          { name: "utm_medium", value: "transactional" },
          { name: "utm_campaign", value: "HM_OrderUpdate" },
        ],
      },
    ],
  };
}
