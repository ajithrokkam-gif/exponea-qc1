# 🔍 CRM QC Multi-Agent System

A React-based quality control system for Bloomreach Exponea CRM campaigns with **real Google Sheets integration** and multi-agent validation for Email, SMS, WhatsApp, and Mobile Push channels.

---

## ✨ Features

### 🤖 Multi-Agent Architecture
- **Scanner Agent** — Parses Exponea JSON exports and discovers all channel nodes
- **Spell & Grammar Agent** — Real-time validation via LanguageTool API (supports 25+ languages)
- **Link Validation Agent** — URL structure validation + deeplink detection
- **UTM Agent** — Cross-references UTM parameters against golden rules
- **Content Matcher** — Side-by-side comparison with Google Sheet source of truth

### 📊 Real Google Sheets Integration
- **No API key required** — Uses Google's public CSV export endpoint
- Works with any sheet shared as "Anyone with the link can view"
- Automatic CSV parsing and column mapping
- Supports custom sheet names via URL fragment

### 🎨 Three-Panel QC View
```
┌─────────────────┬──────────────────┬──────────────────┐
│ EXPONEA PREVIEW │ GOLDEN SHEET     │ QC AGENT RESULT  │
│ (Node content)  │ (Source of truth)│ (Validation)     │
├─────────────────┼──────────────────┼──────────────────┤
│ Title: "..."    │ Title: "..."     │ ✅ Title Match   │
│ Message: "..."  │ Message: "..."   │ ⚠️ Grammar: ...  │
│ URL: hmMena://  │ URL: hmMena://   │ ⚠️ Deeplink QA   │
│ UTM: ...        │ UTM: ...         │ ✅ UTM Valid     │
└─────────────────┴──────────────────┴──────────────────┘
```

### 📋 Channel-Specific Checklists
- **Email** — Subject length, preview text, unsubscribe links, dark mode, personalization
- **SMS** — Character count (≤160), plain text, opt-out instructions, spam words
- **WhatsApp** — Template approval, variable placeholders, media URLs, locale matching
- **Mobile Push** — Title/message length, deeplink validation, UTM completeness, RTL support

---

## 🚀 Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Run Development Server
```bash
npm run dev
```

### 3. Open in Browser
Visit `http://localhost:5173`

### 4. Try the Demo
Click **"✨ Load demo data"** to try the app with a sample H&M MENA campaign (includes Push, Email, SMS, and WhatsApp nodes).

---

## 📖 Usage Guide

### Step 1: Upload Exponea Campaign JSON
- Drag & drop or click to upload your Bloomreach Exponea campaign export (`.json`)
- The Scanner Agent automatically discovers all channel nodes
- View node counts by channel type

### Step 2: Link Google Sheet (Golden Rule)
Paste your Google Sheet URL. Requirements:
- Sheet must be shared as **"Anyone with the link can view"**
- Expected columns:
  ```
  Country | Language | Channel | Title | Message | URL | UTM_Source | UTM_Campaign | UTM_Medium
  ```
- Example row:
  ```
  UAE | EN | PN | Great prices start with H&M | Level up your wardrobe... | hmMena://... | exponea | HM_Summer_2026_UAE | push
  ```

**No API key needed** — the app uses Google's public CSV export endpoint.

### Step 3: Select Nodes for QC
- Choose specific nodes or entire channels
- Use "Select All" to run QC on the entire campaign
- Click **"🚀 Run QC"** to start validation

### Step 4: Review Results
- **Summary Cards** — Pass/Warning/Error counts at a glance
- **Three-Panel View** — Side-by-side comparison per node
- **Channel Checklists** — Manual sign-off guide with severity levels
- **Export Report** — Download full QC report as JSON

---

## 🔧 Technical Architecture

### Frontend Stack
- **React 19** + **TypeScript** — Type-safe UI components
- **Vite 7** — Fast build + HMR
- **Tailwind CSS 4** — Utility-first styling
- **PapaParse** — Robust CSV parsing

### Agent Modules

#### `src/lib/agents/scanner.ts`
Parses Exponea JSON structure and extracts channel nodes:
```typescript
scanExponeaJson(data: unknown): ScanResult
```
Handles:
- Nested `items` / `nodes` / `data` structures
- JSON string payloads in node `data` fields
- URL params in both array and object formats
- Country/language parsing from node names

#### `src/lib/agents/qcAgents.ts`
Core validation logic:

**Spell & Grammar** — Uses LanguageTool public API:
```typescript
checkSpellingGrammar(node: ChannelNode): Promise<SpellIssue[]>
```
- Strips Jinja2/Bloomreach template tags before checking
- Detects Arabic content and skips English grammar rules
- Falls back to heuristic checks if API is unavailable

**Link Validation** — URL structure + scheme detection:
```typescript
validateUrl(url: string): LinkCheck
```
- Validates HTTP/HTTPS URLs
- Detects custom app schemes (`hmMena://`, `hm://`, etc.)
- Flags deeplinks for manual QA (CORS prevents HTTP checks in browser)

**UTM Validation** — Cross-references against golden sheet:
```typescript
validateUtm(node: ChannelNode, golden?: GoldenRow): UtmCheck
```
- Checks required UTM fields (source, medium, campaign)
- Compares values against Google Sheet
- Flags mismatches and missing params

#### `src/lib/gsheet.ts`
Real Google Sheets integration:
```typescript
loadGoldenSheet(sheetUrl: string): Promise<{
  rows: GoldenRow[];
  map: Map<string, GoldenRow>;
  sheetId: string;
}>
```
- Extracts spreadsheet ID from URL
- Fetches CSV via `https://docs.google.com/spreadsheets/d/{ID}/gviz/tq?tqx=out:csv`
- Parses with PapaParse
- Builds lookup map keyed by `COUNTRY_LANGUAGE_CHANNEL`

### Component Structure

```
src/
├── App.tsx                          # Main orchestrator + state management
├── components/
│   ├── FileUpload.tsx              # JSON upload + Google Sheet config
│   ├── NodeSelector.tsx            # Channel/node picker
│   ├── ThreePanelView.tsx          # Core 3-panel QC view
│   ├── SummaryCards.tsx            # Pass/Warning/Error counts
│   └── ChecklistPanel.tsx          # Channel-specific checklists
├── lib/
│   ├── types.ts                    # TypeScript interfaces
│   ├── gsheet.ts                   # Google Sheets client
│   ├── checklists.ts               # QC checklist definitions
│   └── agents/
│       ├── scanner.ts              # Exponea JSON parser
│       └── qcAgents.ts             # Spell/link/UTM validators
```

---

## 🧪 Validation Details

### Spell & Grammar Check
- **API**: LanguageTool public endpoint (`https://api.languagetool.org/v2/check`)
- **Languages**: 25+ supported (English, Arabic, French, German, Spanish, etc.)
- **Fallback**: Heuristic checks for common CRM typos when API is unavailable
- **Skipped**: Arabic content (RTL) — requires native language model

### Link Validation
- **HTTP/HTTPS**: Validates URL structure, extracts host
- **Deeplinks**: Detects custom schemes (`hmMena://`, `myapp://`) and flags for manual QA
- **CORS Note**: Browser security prevents reliable HTTP status checks from the frontend. For full reachability testing, deploy a backend proxy.

### UTM Validation
- **Required Fields**: `utm_source`, `utm_campaign`, `utm_medium`
- **Whitespace Check**: Flags UTM values with spaces (should be encoded)
- **Golden Match**: Cross-references against Google Sheet values

### Content Matching
- **Normalization**: Case-insensitive, trimmed comparison
- **Fields Checked**: Title, Message, URL, UTM tags
- **Missing Rows**: Flags nodes with no matching Google Sheet row

---

## 📋 Google Sheet Format

### Required Columns
| Column | Type | Example |
|--------|------|---------|
| `Country` | String | `UAE`, `KSA`, `EGY` |
| `Language` | String | `EN`, `AR` |
| `Channel` | String | `PN` (Push), `EMAIL`, `SMS`, `WHATSAPP` |
| `Title` | String | `Great prices start with H&M` |
| `Message` | String | `Level up your wardrobe...` |
| `URL` | String | `hmMena://product/12345` |
| `UTM_Source` | String | `exponea` |
| `UTM_Campaign` | String | `HM_Summer_2026_UAE` |
| `UTM_Medium` | String | `push` |

### Sharing Settings
1. Open your Google Sheet
2. Click **Share** button
3. Under "General access", select **"Anyone with the link"**
4. Set role to **"Viewer"**
5. Copy the sheet URL and paste into the app

---

## 🎯 Channel-Specific Checks

### 📧 Email
- ✅ Subject line ≤50 chars (mobile inbox preview)
- ✅ Preview text populated
- ✅ All image URLs valid + alt text present
- ✅ CTA links use HTTPS (no `http://`)
- ✅ UTM tags: `utm_source=email`, correct medium & campaign
- ✅ Unsubscribe link present (CAN-SPAM / GDPR)
- ✅ Sender name and from-address correct
- ✅ HTML renders correctly in dark mode
- ✅ Personalization tags (`{{customer.first_name}}`) have fallbacks

### 📱 SMS
- ✅ Character count ≤160 (single SMS) or flagged as multi-part
- ✅ No HTML tags in body — plain text only
- ✅ Short URL used if link present
- ✅ UTM tracked via redirect URL
- ✅ No spam trigger words (FREE, URGENT, etc.)
- ✅ Opt-out instruction present ("Reply STOP to unsubscribe")
- ✅ Country-specific sender ID verified

### 💬 WhatsApp
- ✅ Template name matches approved Meta template exactly
- ✅ Variable placeholders (`{{1}}`, `{{2}}`) match correct count
- ✅ Header media URL is publicly accessible HTTPS
- ✅ CTA button URLs are valid and UTM-tagged
- ✅ Language code matches customer's locale
- ✅ Template status is "APPROVED" (not pending or rejected)

### 📲 Mobile Push
- ✅ Title ≤65 chars (Android) / ≤50 chars (iOS)
- ✅ Message ≤240 characters
- ✅ Deeplink scheme validated (HTTPS tested; custom schemes flagged)
- ✅ Image URL resolves with correct dimensions (2:1 ratio for Android)
- ✅ UTM params contain all 5 fields (source, medium, campaign, term, content)
- ✅ `target_platforms` matches intended OS (iOS vs Android separated)
- ✅ `priority: high` set appropriately for time-sensitive campaigns
- ✅ TTL configured (time-to-live for delivery window)
- ✅ Arabic nodes verified for RTL content — no Latin chars mixed incorrectly

---

## 🔐 Privacy & Security

- **No data stored** — All processing happens in your browser
- **No backend** — Pure frontend React app
- **Google Sheets** — Uses public CSV export (read-only, no OAuth)
- **LanguageTool** — Public API (text sent to `api.languagetool.org` for validation)
- **Export** — Reports download locally to your machine

---

## 🛠️ Development

### Project Setup
```bash
# Install dependencies
npm install

# Run dev server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

### Key Dependencies
- `react` / `react-dom` — UI framework
- `papaparse` — CSV parsing
- `tailwindcss` — Styling
- `typescript` — Type safety
- `vite` — Build tool

### Adding New Channels
1. Update `ChannelType` in `src/lib/types.ts`
2. Add channel detection in `src/lib/agents/scanner.ts` (`CHANNEL_TYPES` map)
3. Define checklist in `src/lib/checklists.ts`
4. Add icon in `CHANNEL_ICONS` map

### Extending Validators
Add new validation functions in `src/lib/agents/qcAgents.ts`:
```typescript
export function myCustomCheck(node: ChannelNode): MyCheckResult {
  // Your validation logic
}
```

Then integrate in `src/App.tsx` within the QC pipeline.

---

## 🐛 Troubleshooting

### "Failed to load Google Sheet"
- ✅ Check sheet is shared as "Anyone with the link can view"
- ✅ Verify URL format: `https://docs.google.com/spreadsheets/d/{ID}/...`
- ✅ Try opening the sheet in an incognito window (should work without login)

### "No channel nodes found"
- ✅ Verify JSON is a Bloomreach Exponea campaign export
- ✅ Check JSON structure contains `items` or `nodes` arrays
- ✅ Ensure nodes have `type` field matching channel types (e.g., `push-notification-mobile-action`)

### "LanguageTool API unavailable"
- The app falls back to heuristic checks automatically
- For production use, consider deploying a self-hosted LanguageTool server

### Deeplinks marked as "manual QA required"
- This is expected — browsers cannot test custom URL schemes (e.g., `hmMena://`)
- Test deeplinks manually in the target mobile app

---

## 📊 Sample Output

### QC Report Structure
```json
{
  "generated_at": "2026-01-15T10:30:00Z",
  "summary": {
    "total": 5,
    "pass": 2,
    "warning": 2,
    "error": 1
  },
  "reports": [
    {
      "node_id": 977,
      "node_name": "UAE - EN",
      "channel": "Mobile Push",
      "exponea_data": { ... },
      "gsheet_data": { ... },
      "qc_result": {
        "spell_errors": [
          {
            "field": "title",
            "error_text": "begins",
            "suggestions": ["start"],
            "message": "Possible grammar issue"
          }
        ],
        "link": { "status": "DEEPLINK", "message": "App deeplink — manual QA needed" },
        "utm": { "valid": true },
        "content_match": { "title_match": false, "message_match": true },
        "overall_status": "WARNING"
      }
    }
  ]
}
```

---

## 🚧 Future Enhancements

- **Backend API** — Deploy FastAPI backend for full HTTP link validation (bypass CORS)
- **OAuth Integration** — Support private Google Sheets via OAuth 2.0
- **Batch Processing** — Handle campaigns with 1000+ nodes
- **Diff View** — Highlight exact character differences in content mismatches
- **PDF Export** — Generate sign-off reports for stakeholders
- **Slack Integration** — Post QC summaries to team channels
- **N8N Workflow** — Auto-trigger QC on campaign export

---

## 📄 License

MIT — Use freely for your CRM operations.

---

## 🙏 Credits

- **LanguageTool** — Open-source grammar checking API
- **Bloomreach Exponea** — CRM platform (campaign export format)
- **Google Sheets** — Golden rule source of truth

---

**Built with ❤️ for CRM teams who care about quality.**
"# exponea-qc1" 
