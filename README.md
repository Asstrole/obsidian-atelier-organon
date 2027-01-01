<div align="center">

<img src="docs/aporia-atelier-pill.svg" width="308" alt="Aporia Atelier">
<br>
<img src="docs/aporia-atelier-orb.svg" width="140" alt="Aporia Atelier Emblem (Beta)">
<br>
<img src="docs/release-date-badge.svg" height="26" alt="Public Beta · Zotero 7–11 &amp; Obsidian">

<h1>Atelier Organon</h1>

<img src="docs/layer-badge.svg" height="26" alt="L5 · WORKBENCH">

<p><strong>Layer 5 · AI Workbench &amp; Blueprint Studio Suite Plugin for Aporia Atelier</strong><br>
<sub>Obsidian (Desktop &amp; Mobile) · <code>v1.0.12</code> · Local-First · Verbatim-Grounded · Companion: <a href="https://github.com/Asstrole/zotero-atelier-organon">Zotero 7–11 Edition</a></sub></p>

<p><sub><a href="https://github.com/Asstrole/obsidian-taxonomy-zotero-sync">L0 · Zotero Desk</a> · <a href="https://github.com/Asstrole/zotero-library-sentinel">L0 · Sentinel</a> · <a href="https://github.com/Asstrole/obsidian-taxonomy-notetaker">L1 · Note-Taker</a> · <a href="https://github.com/Asstrole/obsidian-qualitative-studio">L1.5 · Qualitative</a> · <a href="https://github.com/Asstrole/obsidian-taxonomy-triage">L2 · Triage</a> · <a href="https://github.com/Asstrole/obsidian-taxonomy-constellation">L3 · Constellation</a> · <a href="https://github.com/Asstrole/obsidian-evidence-loom">L3.5 · Loom</a> · <a href="https://github.com/Asstrole/obsidian-citation-provenance">L4 · Provenance</a> · <strong>L5 · Organon</strong> · <a href="https://github.com/Asstrole/obsidian-vault-fleet-sync">Fleet Sync</a> · <a href="https://github.com/Asstrole/aporia-atelier-mcp">MCP</a></sub></p>

<p><sub><strong>Jump to:</strong> <a href="#whats-new-in-v1012">What's New</a> · <a href="#installation--60-second-quick-start">Install</a> · <a href="#interactive-000-offline-demo-zero-api-keys-required">60s Demo &amp; Quick Start</a> · <a href="#key-capabilities">Features</a> · <a href="#security-network--privacy">Privacy &amp; Security</a> · <a href="TESTING.md">Testing &amp; Status</a> · <a href="#citing-in-academic-work-apa-7th--bibtex">Cite (APA 7)</a> · <a href="CHANGELOG.md">Changelog</a></sub></p>

</div>

<!-- AA_BETA_CALLOUTS_START -->
<table>
  <tr>
    <td width="86" align="center" valign="middle"><img src="docs/bento-beta-alert.svg" width="72" alt="Beta Alert"></td>
    <td valign="middle"><strong>ALERT:</strong> This software is in <strong>Public Beta</strong>. Core workflows are feature-complete and heavily tested, though rough edges may remain: back up your vault and Zotero library first, and press <code>F4</code> (<strong>Organon Suite Doctor</strong>) or use the built-in reporting tools to file PII-scrubbed feedback effortlessly.</td>
  </tr>
  <tr>
    <td width="86" align="center" valign="middle"><img src="docs/bento-suite-install.svg" width="72" alt="Suite Quick Install"></td>
    <td valign="middle"><strong>NOTE:</strong> Bootstrap <strong>Vault Fleet Sync</strong> or <strong>Taxonomy Triage</strong> via <strong>BRAT</strong> (or a GitHub Release <code>.xpi</code> / <code>.zip</code>), then copy companion BRAT slugs in 1 click (or download Zotero <code>.xpi</code> releases) from <strong>Vault Fleet Sync</strong> or <strong>Taxonomy Triage&#39;s Command Center (Cockpit Tab)</strong>. Suggestions and feedback are encouraged for future updates.</td>
  </tr>
</table>
<!-- AA_BETA_CALLOUTS_END -->

Multi-model AI workbench, Desktop CLI agent router, **Visual Blueprint Studio (`ao-blueprint-pack-v1`)**, diff-before-apply write guard, `$0.00` interactive offline demo, and opt-in click-to-pronounce reader (`🔊`) for Obsidian (`isDesktopOnly: false`) and the **Aporia Atelier Scholarly Research Suite**.

![Atelier Organon $0.00 Interactive Demo & Visual Blueprint Studio](docs/blueprint-studio-and-demo.gif)

![Atelier Organon Workbench & Blueprint Studio Pipeline](docs/organon-workbench-preview.svg)

### What's New in v1.0.12

- **Single-Line Royal-Violet `ATELIER ORGANON` Sidebar Accordion & Dynamic Status-Bar Clearance:** Replaced the multi-row docked sidebar header with a `28px` Royal-Violet accordion bar and added dynamic `.status-bar` bottom padding (`aa-tabs-expanded-status-pad`) so bottom composer buttons (`/` Blueprints, Model selector, `Send`) never clip behind multi-pill status bars across vaults.
- **Unified Midnight-Blue Avionics Surfaces, Violet Left-Rail Spine & Two-Tone Blueprint Key:** Unified `.ao-cmd-bezel`, `.ao-drawer`, `.ao-messages`, `.ao-cmd-palette` (`/` Blueprints popover), and `.ao-composer` onto deep midnight-blue (`#101727 → #090e1a`) panels with a `2.5px` Royal-Violet left rail, a two-tone Violet + Blueprint-Sky-Blue `Blueprint` button icon, and a `22px` machined `🧪 Sample` key.

### What's New in v1.0.11

- **`41`-Module Strictly In-Suite `L0 → L5` Component & Workspace Mode Selector (`Choose Aporia Atelier Component`):** Expanded `F4` Organon Suite Doctor & Issue Reporter's visual picker across all `41` strictly in-suite `L0 → L5` plugins and major workspace sub-modes (including symmetric Obsidian & Zotero `L0 · Living Frontier & Citation Chaser` and `L3 · Synthesis Matrix`), auto-detecting the active view and routing sub-mode bug reports or feature suggestions cleanly to their parent GitHub repositories.
- **Atomic `.tmp`/`.bak` Cross-Session 2-Mode `[🛒]` Atelier Cart Persistence, Zero-Comment `👁️ Visual Peek`, Full-Sidebar Royal Violet Mode 2 & `100%` Wayland Zero-`<select>` Selectors:** Crash-safe `.tmp` → `.bak` → `rename` persistence (`aporia-atelier-cart.json`) with boot self-healing, Study Chronicle Executive Telemetry SVG `👁️ Visual Peek`, commanding 2-Mode Bay Selector (Deep Emerald `MODE 1 · LOCAL BUNDLE` + `6-Bay Package Builder` Studio Card & 2-way latched Quick-Stage toggles vs. Royal Violet `MODE 2 · SUITE DOCTOR`), 4-Archetype Avionics Precision-Instrument de-pilling, `0` native HTML `<select>` dropdowns across Blueprint Studio & Settings (with Modal `Escape`-key popover isolation), and upgraded `[?]` Visual Studio Guides.

### What's New in v1.0.0

- **`F4` Organon Suite Doctor, 2-Compartment `[🛒]` Atelier Cart, `.ao-cmd-bezel` & `gift` Share Kit, `📜 L5 Study Chronicle` & Wrong-File Guards:** Press **`F4`** (or click the emerald stethoscope Doctor / `BETA` badge) in any Aporia Atelier plugin to run `$0.00` offline rule triage or optional AI diagnostics with clickable safe-repair buttons (`1 · Get Help` `SCOPE:` Picker + Pre-Flight bar, `📋 #1..#N PNG`, `💾 Save Report (.md)`), stage colleague research deliverables and blurred screenshots via the **2-Compartment `[🛒]` Atelier Cart** (`🎁 Colleague Share Kit` vs. `📸 Diagnostic Snaps` across all 17 UI plugins, `160+`-selector Obsidian / `110+`-selector Zotero zero-`!important` Privacy Blur Veil + DSLR shutter, explicit **`⚠️ Unredacted`** warning pill + batch **`✨ Smart Black-out (N)`**, responsive `⊞ 2-Col` Grid, `▲/▼` step reorder, `👁️ 1:1` Lightbox, undistorted 2-axis Blackout Redaction `<canvas>`, `$0.00` local `✨ Smart Black-out` `<15 ms`, `25%–500%` wheel zoom & pan, Right-Click single-bar undo, `👁` hold-to-peek, draggable stage/drawer resize handles, and `📋 Paste Clipboard` / drag-drop image intake), and route PII-scrubbed reports (`Bug Report`, `Feature Request`, `Suggestion`) across all 18 suite repositories; Obsidian Organon also adds the external **`.ao-cmd-bezel`** (`Blueprint Studio`, `$0.00` `🧪 Sample` thread, and tactile keys including the violet Lucide **Present (`gift`) Colleague Share Kit** button with fail-closed IRB scrubbing) plus collapsible **`MODEL` (`PLAN`/`WRITE`)** & **`CONTEXT` (`~N tok`)** drawers, records `L5 · WORKBENCH` Blueprint & synthesis activity to the Study Chronicle, and rejects wrong-format imports in Blueprint Studio with destination routing hints.
- **Initial Public Release (`v1.0.0` — Layer 5 AI Workbench & Visual Blueprint Studio):** Multi-provider cloud/local LLM & desktop CLI agent router (`agy`, `claude`, `gemini`, `codex`), 2-Phase Fast→Frontier Orchestrate mode, Visual Blueprint Studio (`ao-blueprint-pack-v1`), `$0.00` Interactive Offline Demo with clickable suggested follow-up prompts, `@` vault & Aporia suite context grounding, `L5 · WORKBENCH` stage navigator pill, 5-tab `Atelier Organon` + 4-tab `Blueprint Studio` + 4-tab `Suite Doctor` Dark/Light SVG Visual Studio Guides, Diff-Before-Apply guard with Citation Ghost checks, and unified `Aporia Atelier` top-right `[BETA] [🛒] [🩺] [?] [Orb]` chrome.

## Installation & 60-Second Quick Start

- **Install:** Add `Asstrole/obsidian-atelier-organon` via **BRAT** (or copy `main.js`, `manifest.json`, and `styles.css` into `<Vault>/.obsidian/plugins/atelier-organon/`) and enable **Atelier Organon** in **Settings → Community plugins**.
1. Open **Atelier Organon** from the left ribbon (`sparkles` / workbench icon) or Command Palette (**`Atelier Organon: Open Atelier Organon Workbench`**).
2. Choose any **HTTP Provider** (Gemini, Claude, OpenAI, OpenRouter, Groq, DeepSeek, local Ollama, LM Studio, or Custom) or **Desktop CLI Runner** (`agy`, `claude`, `gemini`, `codex`) in **Settings → Atelier Organon** — or let Organon inherit your existing `SecretStorage` keys read-only from **Taxonomy Triage**.
3. Click **`Blueprint Studio`** in the external **`.ao-cmd-bezel`** command bezel (alongside the Lucide **Present (`gift`) Share Kit** key, `MODEL`/`CONTEXT` drawers, and **`? Guide`** inside the studio) to try a starter slash-command blueprint (`/new-cluster`, `/literature-brief`, `/seminar-critique`), or type `@` in the chat input to ground any vault note!

## Key Capabilities

- **9 HTTP Providers + 5 Desktop CLI Agents:** Gemini, Anthropic Claude, OpenAI, OpenRouter, Groq, DeepSeek, Ollama (`localhost:11434/v1` with live `/api/tags` discovery), LM Studio (`localhost:1234/v1`), and Custom OpenAI-compatible endpoints — plus optional local `agy`, `claude`, `gemini`, `codex`, or custom CLI binaries with Flatpak `flatpak-spawn --host` wrapping and live `agy usage` quota tracking.
- **Dual-Tier Routing, `2-Phase Orchestrate` & Mid-Chat Handoff:** Switch seamlessly between `Active`, `Fast`, and `Frontier` tiers (or run a 2-phase Frontier Plan → Fast Execute pass) while carrying a compressed handoff summary of recent turns and saving resumable threads in `_Organon_Threads/`.
- **Visual Blueprint Studio (`ao-blueprint-pack-v1`):** Compose slash-command blueprints visually from 7 building blocks (`frontmatter`, `pill-cloud`, `table`, `entry-card`, `xref-strip`, `protected-notes`, `freeform`), reorder blocks, preview live `{{variable}}` Markdown and compiled prompts, install 3 generic Starter Packs (10 blueprints), import read-only vault templates (`TemplateBrowserModal`), and share packs interchangeably with **Atelier Organon for Zotero 7–11** and **Vault Fleet Sync**.
- **Diff-Before-Apply & Zero-Ghost-Link Safety Guards:** Structured `organon-action` write proposals render as colored unified diffs with Protected Folder blocking, path-traversal checks, Zero-Ghost-Link verification against real vault notes, and preserved `<!-- AO_USER_START --> ... <!-- AO_USER_END -->` blocks.
- **Opt-In Click-to-Pronounce Reader (`🔊`):** Adds pronunciation buttons to configured heading levels in Reading View and Live Preview, enables clickable `.vc-pill` spans, and pronounces headwords or selections via Obsidian `requestUrl` with Web Speech fallback.
- **Passive Aporia Atelier Integration:** Zero hard dependencies. Automatically detects companion plugins via `window.__researcherSuiteRegistry` to ground active **Zotero Desk** items, armed **Research Objectives**, and **9-slot Taxonomy Palettes**, and links directly to **Citation Provenance Auditor**.

## Interactive `$0.00` Offline Demo (Zero API Keys Required)

Explore Atelier Organon safely before configuring any cloud API key or local LLM:
1. Open **Atelier Organon** and click **`Try Offline Demo ($0.00 · No API Key)`** (or the **`Demo`** chip in the header).
2. Organon loads a grounded side-by-side **Fast (`gemini-3.5-flash-lite`) vs. Frontier (`claude-sonnet-5-5`)** qualitative rigor walkthrough citing `@caelli2003` with clickable `[p. X | @citekey]` anchors, live **Audit Claims** buttons, and a Diff Card preview.
3. Click any **suggested demo prompt chip** (`Draft §3.2 reflexive positioning`, `Compare Fast vs. Frontier on negative cases`, or `Audit draft for positivist language drift`)—or type your own question—to see live simulated responses and diff actions at `$0.00` cost. Click **`Clear Demo`** anytime to return to a clean thread.

## Visual Blueprint Studio (`ao-blueprint-pack-v1`) — Complete Authoring Guide

![Visual Blueprint Studio](docs/blueprint-studio.png)

Open **Blueprint Studio** from the Organon toolbar (or Command Palette: **`Atelier Organon: Open Visual Blueprint Studio`**) to design structured, zero-hallucination slash commands without writing raw JSON:

1. **Install Starter Packs or Import Existing Prompts:** Click one of 3 built-in starter packs (**Lexicon & Concept Cluster**, **Scholarly Synthesis**, **Knowledge Architecture**) — or import legacy `Chat_Commands.json` or any vault `.md` note template directly via **`Import Template (.md)`**.
2. **Configure Routing & Safety:** Set the `/slash-command`, icon, **Dual-Tier** (`Fast` or `Frontier`), **Mode** (`Chat`, `Write (Diff Card)`, or `Append`), optional **Provider/Model Override**, target folder, filename template (`{{topic}}.md`), and keep **`Zero-Ghost-Link Guard`** enabled to strip or flag unverified `[[wikilinks]]` before applying diffs.
3. **Drag-and-Drop 7 Structured Output Blocks:** Click or drag blocks into the active stack — **`Frontmatter`**, **`Pill Cloud`**, **`Summary Table`**, **`Entry Card`**, **`Cross-References`**, **`Protected Notes`** (`<!-- AO_USER_START -->...<!-- AO_USER_END -->` so re-runs never overwrite your prose), and **`Freeform Section`**.
4. **Live `{{variable}}` Preview & Cross-App Sharing:** Test live variable inputs in the right-hand **Markdown / Prompt** tabs, click **`Load in Workbench →`** to run immediately, or click **`Export JSON` / `Import JSON`** to share packs between **Atelier Organon for Obsidian**, **Atelier Organon for Zotero 7–11**, and **Vault Fleet Sync v2.0**.

## Starter Blueprints & Prompt Workflows

Built-in Blueprint Studio Starter Packs include 10 reusable slash-command workflows:
- **Academic Synthesis:** `/literature-brief`, `/seminar-critique`, `/methods-audit`, `/gap-matrix`
- **Knowledge & Lexicon:** `/new-cluster`, `/concept-card`, `/etymology-xref`
- **Drafting & Revision:** `/section-outline`, `/reviewer-response`, `/plain-language-abstract`

## Security, Network & Privacy

- API keys are stored strictly in Obsidian `SecretStorage` (`atelier-organon-*`), never written into Markdown notes.
- Zero telemetry or background network calls. Network requests fire **only** when you explicitly send a prompt or click `🔊`:

| Feature | Opt-In Endpoint(s) |
| :--- | :--- |
| Cloud LLM Providers | User-selected provider API (`generativelanguage.googleapis.com`, `api.anthropic.com`, `api.openai.com`, `openrouter.ai`, `api.groq.com`, `api.deepseek.com`, or Custom URL) |
| Local LLM / Desktop CLI | Loopback `http://127.0.0.1:11434` (Ollama) / `http://127.0.0.1:1234` (LM Studio) or user-configured local CLI (`agy`, `claude`, `gemini`, `codex`) |
| Click-to-Pronounce (`🔊`) | Local Web Speech API fallback or opt-in dictionary/TTS lookup via Obsidian `requestUrl` |

## Development

```bash
npm run check
npm run test
npm run pii
npm run build
```

## Citing in Academic Work (APA 7th & BibTeX)

Machine-readable citation metadata is available in [`CITATION.cff`](CITATION.cff) (used by GitHub's *Cite this repository* sidebar), and offline test scope plus Public Beta limitations are documented in [`TESTING.md`](TESTING.md).

**APA 7th Edition (§10.10 Computer Software):**
> Aporia Atelier. (2026). *Atelier Organon for Obsidian* (Version 1.0.12) [Computer software]. https://github.com/Asstrole/obsidian-atelier-organon

**BibTeX:**
```bibtex
@software{aporia_atelier_obsidian_atelier_organon_2026,
  author  = {{Aporia Atelier}},
  title   = {Atelier Organon for Obsidian},
  version = {1.0.12},
  year    = {2026},
  url     = {https://github.com/Asstrole/obsidian-atelier-organon},
  license = {MIT}
}
```

**Sample Methods-Section Transparency Note (adapt as needed):**
> Literature organization and quote-to-source verification were conducted locally using *Atelier Organon for Obsidian* (Aporia Atelier, 2026). Direct quotations and page locators were verified deterministically against local source documents prior to manuscript compilation. *(If optional LLM features were used, specify the model/provider and note that model outputs were checked against deterministic text-layer matching and researcher review; if offline mode was used, note that zero external LLM or cloud requests were executed.)*

## License

MIT — Copyright (c) 2026 Aporia Atelier.
