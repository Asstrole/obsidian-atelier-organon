/* Atelier Organon for Obsidian (MIT)
 * Multi-model AI workbench, CLI agent router, Visual Blueprint Studio,
 * diff-before-apply guard, and click-to-pronounce reader.
 */
"use strict";

const {
  Plugin,
  ItemView,
  Notice,
  Modal,
  PluginSettingTab,
  Setting,
  FuzzySuggestModal,
  MarkdownRenderer,
  Platform,
  TFile,
  requestUrl,
  setIcon,
  normalizePath,
} = require("obsidian");

const OrganonCore = require("./core/organon-core.js");
const BlueprintCore = require("./core/blueprint-core.js");
const IrbShieldCore = require("./core/irb-shield-core.js");
const {
  appendPipelineStagePill,
  appendSuiteDoctorButton,
  appendBetaBadge,
  mountGuideQuestionIcon,
  openPipelineGuideModal,
  openStudioGuideModal,
  openModalInHostDoc,
  copyTextInHostWindow,
  showWindowAwareNotice,
  getObsidianCaptureCartStore,
  renderUnifiedHeader,
  openWorkspaceMoreMenu,
  renderDoctorPulseSvg,
  dismissActiveWorkspaceMenu,
  teardownFloatingSuiteDocks,
  teardownSuiteWorkspaceHistoryIfEmpty,
  installSuiteMultiWindowMenuGuard,
  teardownSuiteMultiWindowMenuGuard,
  captureSidebarStackPreState,
  finalizeOpenedSidebarLeaf,
  createAvionicsSelect,
  replaceSettingDropdownWithAvionicsSelect,
  createAvionicsRockerSwitch,
  bindObsidianShareKitToggle,
  stageUniversalShareKitAssets,
} = require("./ui/pipeline-guide-ui.js");
const {
  getUiTheme,
  mountSvg,
  setObsTip,
  renderOrganonLogoBentoSVG,
  renderOrganonBannerSVG,
  renderBlueprintIconSVG,
  renderAporiaAtelierEmblemSVG,
} = require("./ui/bento-svg.js");
const { BlueprintStudioModal } = require("./ui/blueprint-studio-modal.js");
const { OrganonPronunciationEngine } = require("./ui/pronunciation-engine.js");
const {
  GITHUB_PAT_SECRET_ID,
  collectLiveSuiteSnapshot,
  captureRedactedSnapshotToCart,
  OrganonSuiteDoctorModal,
} = require("./ui/suite-doctor-modal.js");

const VIEW_TYPE_ORGANON = "atelier-organon-view";

const DEFAULT_SETTINGS = {
  defaultProvider: "gemini",
  defaultModel: "gemini-3.5-flash-lite",
  defaultTier: "active",
  orchestrateTwoPhase: false,
  fastProvider: "gemini",
  fastModel: "gemini-3.5-flash-lite",
  frontierProvider: "anthropic",
  frontierModel: "claude-sonnet-5-5",
  ollamaBaseURL: "http://localhost:11434/v1",
  ollamaDiscoveredModels: [],
  lmstudioBaseURL: "http://localhost:1234/v1",
  customBaseURL: "",
  customModel: "",
  temperature: 0.3,
  maxTokens: 4096,
  // SecretStorage / Suite interoperability
  useSharedSuiteKeys: true,
  // Desktop CLI options
  enableCliProviders: true,
  useFlatpakHost: false,
  cliCustomBinary: "",
  cliCustomArgs: "-p {{prompt}}",
  cliAgyBinary: "agy",
  cliClaudeBinary: "claude",
  cliGeminiBinary: "gemini",
  cliCodexBinary: "codex",
  // Grounding & safety
  injectAgentsMd: true,
  protectedFolders: "_Archive",
  includeActiveNoteByDefault: true,
  includeSuiteContextByDefault: true,
  threadsFolder: "_Organon_Threads",
  // Compact drawer states
  drawerModelOpen: false,
  drawerContextOpen: false,
  drawerVarsOpen: true,
  messagesPaneHeight: 0,
  // Pronunciation reader
  pronunciationEnabled: true,
  pronunciationAllNotes: false,
  pronunciationCssClasses: "vocab-page",
  pronunciationFolders: "",
  pronunciationHeadingLevel: 3,
  pronunciationPillSelector: ".vc-pill",
  // User-saved Blueprints
  blueprints: [],
  starterPacksSeeded: false,
};

function getNodeRequire() {
  if (!Platform || !Platform.isDesktopApp) return null;
  return typeof globalThis.require === "function" ? globalThis.require : null;
}

const SAFE_CUSTOM_CLI_ENV_KEYS = new Set([
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "LANG",
  "TERM",
  "COLORTERM",
  "TMPDIR",
  "TMP",
  "TEMP",
  "TZ",
  "USERPROFILE",
  "APPDATA",
  "LOCALAPPDATA",
  "SYSTEMROOT",
  "COMSPEC",
  "PATHEXT",
  "WINDIR",
  "HOMEDRIVE",
  "HOMEPATH",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
]);

function isSafeCustomCliEnvKey(key) {
  const up = String(key || "").toUpperCase();
  if (!up) return false;
  if (SAFE_CUSTOM_CLI_ENV_KEYS.has(up)) return true;
  return up.startsWith("LC_") || up.startsWith("XDG_");
}

function buildDesktopCliEnv(nodeRequire, spec, providerId) {
  const rawParentEnv = (typeof process !== "undefined" && process.env) || {};
  let baseEnv;
  if (providerId === "cli-custom") {
    baseEnv = {};
    for (const [k, v] of Object.entries(rawParentEnv)) {
      if (isSafeCustomCliEnvKey(k) && v !== undefined) {
        baseEnv[k] = v;
      }
    }
  } else {
    baseEnv = Object.assign({}, rawParentEnv);
  }
  if (spec && Array.isArray(spec.unsetEnv)) {
    for (const k of spec.unsetEnv) delete baseEnv[k];
  }
  if (spec && spec.envPatch) {
    const secretSet = new Set(Array.isArray(spec.flatpakSecretEnvKeys) ? spec.flatpakSecretEnvKeys : []);
    for (const [k, v] of Object.entries(spec.envPatch)) {
      if (spec.requiresEnvFd && secretSet.has(k)) continue;
      baseEnv[k] = v;
    }
  }
  try {
    const os = nodeRequire("os");
    const path = nodeRequire("path");
    const isWin = Boolean(Platform && Platform.isWin);
    const sep = (path && path.delimiter) || (isWin ? ";" : ":");
    const home = os && typeof os.homedir === "function" ? os.homedir() : "";
    if (!isWin && home && path && typeof path.join === "function") {
      const extra = [path.join(home, ".gemini", "bin"), path.join(home, ".local", "bin"), "/usr/local/bin", "/usr/bin", "/bin"];
      const cur = String(baseEnv.PATH || "").split(sep).filter(Boolean);
      const merged = Array.from(new Set(extra.concat(cur)));
      baseEnv.PATH = merged.join(sep);
    }
  } catch (_err) {}
  return baseEnv;
}

function posToTextOffset(docText, pos) {
  if (!pos || typeof pos.line !== "number") return 0;
  const lines = String(docText || "").split("\n");
  const targetLine = Math.max(0, Math.min(lines.length - 1, pos.line));
  let offset = 0;
  for (let i = 0; i < targetLine; i++) offset += lines[i].length + 1;
  return Math.min(docText.length, offset + Math.max(0, Number(pos.ch) || 0));
}

function isCursorRangeProtected(docText, selStart, selEnd, replacementText) {
  const src = String(docText || "");
  const start = Math.max(0, Math.min(src.length, Number(selStart) || 0));
  const end = Math.max(start, Math.min(src.length, Number(selEnd) || start));
  const startTag = OrganonCore.USER_BLOCK_START;
  const endTag = OrganonCore.USER_BLOCK_END;

  let idx = 0;
  while (idx < src.length) {
    const s = src.indexOf(startTag, idx);
    if (s === -1) break;
    const e = src.indexOf(endTag, s + startTag.length);
    const blockEnd = e === -1 ? src.length : e + endTag.length;
    if (start === end) {
      if (start > s && start < blockEnd) return true;
    } else {
      if (start < blockEnd && end > s) return true;
    }
    if (e === -1) break;
    idx = blockEnd;
  }

  const beforeBlocks = OrganonCore.extractUserProtectedBlocks(src);
  if (beforeBlocks.length > 0) {
    const simulated = src.slice(0, start) + String(replacementText || "") + src.slice(end);
    const afterBlocks = OrganonCore.extractUserProtectedBlocks(simulated);
    if (afterBlocks.length < beforeBlocks.length) return true;
    for (let i = 0; i < beforeBlocks.length; i++) {
      if (afterBlocks[i] !== beforeBlocks[i]) return true;
    }
  }
  return false;
}

function safeSetIcon(el, iconName, fallbackText) {
  if (typeof setIcon === "function" && iconName) {
    try {
      setIcon(el, iconName);
      if (el.childNodes && el.childNodes.length > 0) return;
    } catch (_err) {}
  }
  el.setText(fallbackText || "•");
}

function ensureSuiteRegistry() {
  const g = typeof window !== "undefined" ? window : globalThis;
  if (!g.__researcherSuiteRegistry || typeof g.__researcherSuiteRegistry.registerPlugin !== "function") {
    const plugins = new Map();
    g.__researcherSuiteRegistry = {
      plugins,
      registerPlugin(spec) {
        if (!spec || !spec.id) return null;
        plugins.set(String(spec.id), spec);
        return spec;
      },
      unregisterPlugin(id) {
        plugins.delete(String(id));
      },
      getPlugin(id) {
        return plugins.get(String(id)) || null;
      },
      listPlugins() {
        return Array.from(plugins.values());
      },
    };
  }
  return g.__researcherSuiteRegistry;
}

function openAoModal(modal, sourceEl) {
  if (typeof openModalInHostDoc === "function") {
    return openModalInHostDoc(modal, sourceEl);
  }
  if (modal && typeof modal.open === "function") modal.open();
  return modal;
}

function getAoDoc(el) {
  if (!el) return typeof document !== "undefined" ? document : null;
  if (el.nodeType === 9) return el;
  return el.ownerDocument || (typeof document !== "undefined" ? document : null);
}

function focusRevealedAoLeaf(leaf, sourceDoc, label) {
  try {
    const viewEl = leaf && leaf.view && leaf.view.containerEl;
    const leafDoc = (viewEl && viewEl.ownerDocument) || (leaf && leaf.containerEl && leaf.containerEl.ownerDocument);
    const leafWin = leafDoc && leafDoc.defaultView;
    if (leafWin && typeof leafWin.focus === "function") {
      leafWin.focus();
    }
    if (sourceDoc && leafDoc && sourceDoc !== leafDoc) {
      if (typeof showWindowAwareNotice === "function") {
        showWindowAwareNotice(sourceDoc, `Focused existing ${label || "workspace"} window.`, 2800);
      } else {
        new Notice(`Focused existing ${label || "workspace"} window.`);
      }
    }
  } catch (_err) {}
}

function renderAoSuiteIconDock(host, app, selfTarget) {
  const plugins = (app && app.plugins && app.plugins.plugins) || {};
  const cmds = (app && app.commands && app.commands.commands) || {};
  const execCmd = (id) => {
    if (cmds[id] && app && app.commands && typeof app.commands.executeCommandById === "function") {
      app.commands.executeCommandById(id);
      return true;
    }
    return false;
  };
  const focusIfCrossWindow = (viewTypes, sourceBtn, label) => {
    try {
      const ws = app && app.workspace;
      if (!ws || typeof ws.getLeavesOfType !== "function") return;
      const srcDoc = sourceBtn && sourceBtn.ownerDocument;
      for (const vt of viewTypes || []) {
        const leaves = ws.getLeavesOfType(vt) || [];
        if (leaves.length) {
          focusRevealedAoLeaf(leaves[0], srcDoc, label);
          return;
        }
      }
    } catch (_err) {}
  };
  const defs = [
    { target: "zotero-desk", pluginId: "taxonomy-zotero-sync", viewTypes: ["taxonomy-zotero-sync-cc"], icon: "library", tone: "crimson", label: "Zotero Desk", tip: "L0 · Zotero Desk — Open Library & Sync", run: () => { const p = plugins["taxonomy-zotero-sync"]; if (p && typeof p.openCommandCenter === "function") return p.openCommandCenter("sync"); execCmd("taxonomy-zotero-sync:open-command-center"); } },
    { target: "library-sentinel", pluginId: "taxonomy-zotero-sync", viewTypes: ["taxonomy-zotero-sync-sentinel"], icon: "shield-check", tone: "sentinel", label: "Library Sentinel", tip: "L0 · Library Sentinel — Open Right Sidebar (APA 7, Preprints, Filenames & Hygiene)", run: () => { const p = plugins["taxonomy-zotero-sync"]; if (p && typeof p.openSentinelSidebar === "function") return p.openSentinelSidebar(); execCmd("taxonomy-zotero-sync:open-sentinel-sidebar"); } },
    { target: "taxonomy-notetaker", pluginId: "taxonomy-notetaker", viewTypes: [], icon: "highlighter", tone: "notetaker", label: "Taxonomy Note-Taker", tip: "L1 · Taxonomy Note-Taker — Open 9-Slot Coding Quick-Start Guide", run: () => { const p = plugins["taxonomy-notetaker"]; if (p && typeof p.openQuickStartGuide === "function") return p.openQuickStartGuide(); execCmd("taxonomy-notetaker:taxonomy-quick-start-guide"); } },
    { target: "qualitative-studio", pluginId: "qualitative-studio", viewTypes: ["qualitative-studio-workspace", "qualitative-studio-view"], icon: "tags", tone: "fuchsia", label: "Qualitative Studio", tip: "L1.5 · Qualitative Studio — Open CAQDAS Workspace", run: () => { const p = plugins["qualitative-studio"]; if (p && typeof p.activateView === "function") return p.activateView(); execCmd("qualitative-studio:open-qualitative-studio"); } },
    { target: "command-center", pluginId: "taxonomy-pdf-triage", viewTypes: ["taxonomy-command-center"], icon: "layout-dashboard", tone: "cyan", label: "Command Center", tip: "Aporia Atelier Command Center", run: () => { const p = plugins["taxonomy-pdf-triage"]; if (p && typeof p.activateCommandCenterView === "function") return p.activateCommandCenterView("objectives"); execCmd("taxonomy-pdf-triage:open-command-center"); } },
    { target: "research-radar", pluginId: "taxonomy-pdf-triage", viewTypes: ["taxonomy-research-radar"], icon: "radar", tone: "teal", label: "Research Radar", tip: "L2 · Taxonomy Triage — Open Research Radar", run: () => { const p = plugins["taxonomy-pdf-triage"]; if (p && typeof p.activateResearchRadarView === "function") return p.activateResearchRadarView(); execCmd("taxonomy-pdf-triage:open-research-radar"); } },
    { target: "taxonomy-constellation", pluginId: "taxonomy-constellation", viewTypes: ["taxonomy-constellation-view"], icon: "sparkles", tone: "violet", label: "Taxonomy Constellation", tip: "L3 · Taxonomy Constellation — Open Visual Literature Canvas", run: () => { const p = plugins["taxonomy-constellation"]; if (p && typeof p.activateView === "function") return p.activateView(); execCmd("taxonomy-constellation:open-constellation"); } },
    { target: "evidence-loom", pluginId: "evidence-loom", viewTypes: ["evidence-loom-workspace", "evidence-loom-view"], icon: "layers", tone: "copper", label: "Evidence Loom", tip: "L3.5 · Evidence Loom — Open Manuscript Outliner", run: () => { const p = plugins["evidence-loom"]; if (p && typeof p.activateView === "function") return p.activateView(); execCmd("evidence-loom:open-evidence-loom"); } },
    { target: "citation-provenance", pluginId: "citation-provenance", viewTypes: ["citation-provenance-audit"], icon: "shield-check", tone: "amber", label: "Citation Provenance Auditor", tip: "L4 · Citation Provenance Auditor — Open Audit Sidebar", run: () => { const p = plugins["citation-provenance"]; if (p && typeof p.activateView === "function") return p.activateView(); execCmd("citation-provenance:open-sidebar"); } },
    { target: "atelier-organon", pluginId: "atelier-organon", viewTypes: [VIEW_TYPE_ORGANON], icon: "compass", tone: "organon", label: "Atelier Organon", tip: "L5 · Atelier Organon — Open AI Workbench", run: (btn) => { const p = plugins["atelier-organon"]; if (p && typeof p.activateWorkbench === "function") return p.activateWorkbench(btn); execCmd("atelier-organon:open-workbench"); } },
    { target: "vault-fleet-sync", pluginId: "vault-fleet-sync", viewTypes: ["vault-fleet-matrix-view"], icon: "folder-sync", tone: "fleet", label: "Vault Fleet Sync", tip: "L5 · Vault Fleet Sync — Open Fleet Matrix", run: () => { const p = plugins["vault-fleet-sync"]; if (p && typeof p.activateMatrixView === "function") return p.activateMatrixView(); execCmd("vault-fleet-sync:open-fleet-matrix"); } },
  ];
  const items = defs.filter((d) => d.target !== selfTarget && Boolean(plugins[d.pluginId]));
  if (!items.length) return;
  const dock = host.createDiv({ cls: "ao-suite-dock" });
  for (const item of items) {
    const sb = dock.createEl("button", {
      type: "button",
      cls: "ao-suite-btn is-tone-" + item.tone,
    });
    sb.setAttribute("data-suite-target", item.target);
    sb.setAttribute("aria-label", item.tip);
    setObsTip(sb, item.tip);
    safeSetIcon(sb, item.icon, item.label[0]);
    sb.addEventListener("click", () => {
      Promise.resolve(item.run(sb)).then(() => focusIfCrossWindow(item.viewTypes, sb, item.label)).catch(() => {});
    });
  }
}

function sanitizeFileSlug(raw) {
  return String(raw || "thread")
    .replace(/[\\/:*?"<>|#^[\]]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64) || "thread";
}

class NoteMentionModal extends FuzzySuggestModal {
  constructor(app, onChoose) {
    super(app);
    this.onChoose = onChoose;
    this.setPlaceholder("Mention a vault note to ground the next turn…");
  }
  getItems() {
    return this.app.vault.getMarkdownFiles();
  }
  getItemText(file) {
    return file.path;
  }
  onChooseItem(file) {
    if (typeof this.onChoose === "function") this.onChoose(file);
  }
}

class OrganonQuickGuideModal extends Modal {
  constructor(app, plugin, initialTab = "routing") {
    super(app);
    this.plugin = plugin;
    this.activeTab = initialTab || "routing";
  }
  open() {
    if (typeof openStudioGuideModal === "function") {
      const actions = [];
      const reg = typeof window !== "undefined" ? window.__researcherSuiteRegistry : null;
      if (reg && typeof reg.createLivingMicroStudy === "function") {
        actions.push({
          label: "Create Living Micro-Study",
          closeOnClick: true,
          onClick: () => { void reg.createLivingMicroStudy(); },
        });
      }
      actions.push(
        {
          label: "🧪 Offline Demo ($0.00)",
          accent: true,
          closeOnClick: true,
          onClick: async () => {
            if (this.plugin && typeof this.plugin.activateWorkbench === "function") {
              const view = await this.plugin.activateWorkbench();
              if (view && typeof view.loadDemoThread === "function") view.loadDemoThread();
            }
          },
        },
        {
          label: "Blueprint Studio",
          closeOnClick: true,
          onClick: () => {
            if (this.plugin && typeof this.plugin.openBlueprintStudio === "function") {
              this.plugin.openBlueprintStudio(null, null, null);
            }
          },
        }
      );
      return openStudioGuideModal(this.app, "atelier-organon", {
        initialTab: this.activeTab,
        actions,
        targetDoc: this.hostDoc,
        sourceEl: this.sourceEl,
      });
    }
    return super.open();
  }
  onOpen() {
    const doc = this.contentEl.ownerDocument;
    const theme = getUiTheme(doc);
    const isLight = theme === "light";
    this.contentEl.empty();
    this.contentEl.addClass("ao-thread-modal");
    if (this.modalEl) this.modalEl.addClass("ao-guide-modal-wide");
    const head = this.contentEl.createDiv({ cls: "ao-thread-modal-head" });
    const leftBrand = head.createDiv({ cls: "ao-thread-brand-left" });
    const logoBox = leftBrand.createDiv({ cls: "ao-logo-box ao-modal-bento-box" });
    mountSvg(logoBox, renderOrganonLogoBentoSVG(theme));
    leftBrand.createDiv({ cls: "ao-thread-modal-title", text: "Atelier Organon — 60-Second Workbench Guide" });
    const right = head.createDiv({ cls: "ao-studio-head-actions" });
    if (typeof appendBetaBadge === "function") {
      appendBetaBadge(right, this.app, {
        sourcePluginId: "atelier-organon",
        sourcePluginName: "Atelier Organon Quick Guide",
      });
    }
    appendSuiteDoctorButton(right, this.app, {
      compact: true,
      sourcePluginId: "atelier-organon",
      sourcePluginName: "Atelier Organon Quick Guide",
    });
    const seal = right.createEl("button", { type: "button", cls: "ao-modal-seal ao-seal-btn" });
    setObsTip(seal, "Aporia Atelier — Open Interactive Research Pipeline Guide (L0–L5)");
    mountSvg(seal, renderAporiaAtelierEmblemSVG(theme, 24));
    seal.addEventListener("click", () => openPipelineGuideModal(this.app, "l5-ai", seal));

    const tabs = [
      { id: "anatomy", label: "Visual Anatomy" },
      { id: "recipes", label: "Run-Now Recipes" },
      { id: "syntax", label: "Commands & Safety" },
    ];
    const tabRow = this.contentEl.createDiv({ cls: "ao-studio-head-actions" });
    const stage = this.contentEl.createDiv();

    const drawSvg = (host) => {
      const svg = host.createSvg("svg", { attr: { viewBox: "0 0 640 128", width: "100%", height: "128", role: "img", "aria-label": "Atelier Organon Workbench Flow" } });
      svg.createSvg("rect", { attr: { x: "2", y: "2", width: "636", height: "124", rx: "10", fill: isLight ? "#f8fafc" : "#0b101b", stroke: isLight ? "#cbd5e1" : "#24324a" } });
      const boxes = [
        { x: 16, c: "#818cf8", k: "1 · ROUTE & GROUND", t: "9 APIs + 5 CLIs + @", s: "2-Phase Fast -> Frontier + IRB Shield" },
        { x: 224, c: "#38bdf8", k: "2 · BLUEPRINT STUDIO", t: "/ Slash Pipelines", s: "7 Blocks + {{vars}} + Pack Sync" },
        { x: 432, c: "#10b981", k: "3 · GUARDED WRITE", t: "Diff-Before-Apply", s: "Zero-Ghost-Links + Protected Folders" },
      ];
      for (const bx of boxes) {
        svg.createSvg("rect", { attr: { x: String(bx.x), y: "18", width: "192", height: "92", rx: "8", fill: isLight ? "#ffffff" : "#111827", stroke: bx.c } });
        const kEl = svg.createSvg("text", { attr: { x: String(bx.x + 12), y: "41", fill: bx.c, "font-size": "10", "font-weight": "700", "font-family": "ui-monospace, monospace" } });
        kEl.textContent = bx.k;
        const tEl = svg.createSvg("text", { attr: { x: String(bx.x + 12), y: "66", fill: isLight ? "#0f172a" : "#f8fafc", "font-size": "13", "font-weight": "700", "font-family": "Inter, system-ui, sans-serif" } });
        tEl.textContent = bx.t;
        const sEl = svg.createSvg("text", { attr: { x: String(bx.x + 12), y: "90", fill: isLight ? "#475569" : "#94a3b8", "font-size": "10.5", "font-family": "Inter, system-ui, sans-serif" } });
        sEl.textContent = bx.s;
      }
    };

    const renderBody = () => {
      stage.empty();
      if (this.activeTab === "anatomy") {
        drawSvg(stage);
        stage.createDiv({
          cls: "ao-guide-intro",
          text: "Atelier Organon pairs multi-provider cloud/local LLMs and desktop CLI agents with grounded vault context, reusable Visual Blueprints, automatic IRB Pseudonym Shield egress scrubbing, and a strict Diff-Before-Apply guard.",
        });
      } else if (this.activeTab === "recipes") {
        const grid = stage.createDiv({ cls: "ao-guide-grid" });
        const cards = [
          {
            kicker: "RECIPE 1 · MODEL & 2-PHASE ORCHESTRATE",
            title: "Route Fast Triage -> Frontier Synthesis",
            body: "Expand the Model drawer to choose Cloud APIs (Gemini, Anthropic, OpenAI, OpenRouter), Local Ollama/LM Studio, or Desktop CLIs (agy, claude, gemini, codex), or arm 2-Phase Orchestrate.",
          },
          {
            kicker: "RECIPE 2 · VISUAL BLUEPRINT STUDIO & $0.00 DEMO",
            title: "Build drag-and-drop /slash pipelines or test offline",
            body: "Click Blueprint Studio to drag 7 structured blocks (Frontmatter, Pill Cloud, Summary Table, Entry Card, Cross-References, Protected Notes, Freeform), import .md templates, enable Zero-Ghost-Link Guard, and export JSON packs — or click Demo in the header to test Fast vs. Frontier prompts at $0.00 with zero API key.",
          },
          {
            kicker: "RECIPE 3 · @ VAULT & SUITE GROUNDING",
            title: "Pin notes, folders, & live Aporia context",
            body: "Type @ in the prompt box or open the Context drawer to attach specific vault notes, active selections, AGENTS.md rules, and live Zotero Desk / Taxonomy Triage objectives.",
          },
          {
            kicker: "RECIPE 4 · DIFF-BEFORE-APPLY & IRB SHIELD",
            title: "Inspect line-by-line diffs & scrub PII",
            body: "Every proposed edit renders an interactive diff card with Protected Folder checks and Zero-Ghost-Link warnings. When IRB Shield is active, participant names are scrubbed before leaving your device.",
          },
        ];
        for (const c of cards) {
          const box = grid.createDiv({ cls: "ao-guide-card" });
          box.createDiv({ cls: "ao-guide-kicker", text: c.kicker });
          box.createDiv({ cls: "ao-guide-title", text: c.title });
          box.createDiv({ cls: "ao-guide-body", text: c.body });
        }
      } else {
        const grid = stage.createDiv({ cls: "ao-guide-grid" });
        const refs = [
          { kicker: "CONTEXT MENTIONS", title: "@note · @folder · @selection", body: "Type @ anywhere in the composer to ground specific vault notes or folders without copy-pasting." },
          { kicker: "SLASH BLUEPRINTS", title: "/literature-brief · /seminar-critique", body: "Type / to invoke any of the 10 starter blueprints or your custom ao-blueprint-pack-v1 templates, or stage packs directly into the Colleague Share Kit." },
          { kicker: "F4 SUITE DOCTOR", title: "Organon Suite Doctor (F4)", body: "Press F4 anywhere for $0.00 offline diagnostics, Privacy Blur Veil, DSLR Capture Cart, interactive Blackout Brush redaction, and the zero-login 3-mode GitHub Reporter (Bug, Feature Request, Suggestion)." },
          { kicker: "STUDY CHRONICLE (L5)", title: "📜 Study Chronicle & Provenance", body: "Records active Visual Blueprints and saved synthesis threads (_Organon_Threads) into the cross-suite L0–L5 Study Chronicle ledger and Colleague Share Kit." },
          { kicker: "EXTERNAL MCP SERVER", title: "aporia-atelier-mcp (33 tools · 6 resources)", body: "Connect Claude Code, Gemini CLI, Codex, or Antigravity to your local Zotero + Obsidian suite via aporia-atelier-mcp with 33 read/audit tools and 6 grounded resources." },
          { kicker: "WRITE & AUDIO", title: "Plan vs. Write + Click-to-Pronounce (🔊)", body: "Plan mode is 100% read-only; Write mode preserves <!-- AO_USER_START --> ... <!-- AO_USER_END --> blocks. Enable heading 🔊 buttons in Settings for pronunciation playback." },
        ];
        for (const r of refs) {
          const box = grid.createDiv({ cls: "ao-guide-card" });
          box.createDiv({ cls: "ao-guide-kicker", text: r.kicker });
          box.createDiv({ cls: "ao-guide-title", text: r.title });
          box.createDiv({ cls: "ao-guide-body", text: r.body });
        }
      }
    };

    const drawTabs = () => {
      tabRow.empty();
      for (const t of tabs) {
        const b = tabRow.createEl("button", { type: "button", cls: "ao-btn" + (this.activeTab === t.id ? " ao-btn-primary" : ""), text: t.label });
        b.addEventListener("click", () => {
          this.activeTab = t.id;
          drawTabs();
          renderBody();
        });
      }
    };
    drawTabs();
    renderBody();

    const footer = this.contentEl.createDiv({ cls: "ao-studio-foot ao-guide-footer" });
    const reg = typeof window !== "undefined" ? window.__researcherSuiteRegistry : null;
    if (reg && typeof reg.createLivingMicroStudy === "function") {
      const demoBtn = footer.createEl("button", { type: "button", cls: "ao-btn", text: "Create Living Micro-Study" });
      demoBtn.addEventListener("click", async () => {
        this.close();
        await reg.createLivingMicroStudy();
      });
    }
    const openDemo = footer.createEl("button", { type: "button", cls: "ao-btn", text: "🧪 Try Offline Demo ($0.00)" });
    openDemo.addEventListener("click", async () => {
      this.close();
      const view = await this.plugin.activateWorkbench();
      if (view && typeof view.loadDemoThread === "function") view.loadDemoThread();
    });
    const openBp = footer.createEl("button", { type: "button", cls: "ao-btn", text: "Open Blueprint Studio" });
    openBp.addEventListener("click", () => {
      this.close();
      if (this.plugin && typeof this.plugin.openBlueprintStudio === "function") {
        this.plugin.openBlueprintStudio(null, null, openBp);
      }
    });
    const closeBtn = footer.createEl("button", { type: "button", cls: "ao-btn ao-btn-primary mod-cta", text: "Close guide" });
    closeBtn.addEventListener("click", () => this.close());
  }
}

class ThreadPickerModal extends Modal {
  constructor(app, plugin, onSelect) {
    super(app);
    this.plugin = plugin;
    this.onSelect = onSelect;
  }
  async onOpen() {
    const doc = this.contentEl.ownerDocument;
    const theme = getUiTheme(doc);
    this.contentEl.empty();
    this.contentEl.addClass("ao-thread-modal");
    const uhead = renderUnifiedHeader(this.contentEl, this.app, {
      variant: "modal",
      inModal: true,
      extraClass: "ao-thread-modal-head",
      tone: "organon",
      stageId: "l5-ai",
      bentoSvg: renderOrganonLogoBentoSVG(theme),
      title: "Resumable Organon Threads",
      subtitle: "Reload any saved Markdown synthesis thread back into the Atelier Organon workbench",
      rightClass: "ao-studio-head-actions",
    });
    const right = uhead.rightEl;
    if (typeof appendBetaBadge === "function") {
      appendBetaBadge(right, this.app, {
        sourcePluginId: "atelier-organon",
        sourcePluginName: "Resumable Organon Threads",
      });
    }
    appendSuiteDoctorButton(right, this.app, {
      compact: true,
      sourcePluginId: "atelier-organon",
      sourcePluginName: "Resumable Organon Threads",
    });
    if (typeof openStudioGuideModal === "function") {
      const helpBtn = right.createEl("button", {
        type: "button",
        cls: "aa-guide-icon-btn is-compact",
        attr: { "aria-label": "Open Atelier Organon Threads Guide" },
      });
      if (typeof mountGuideQuestionIcon === "function") mountGuideQuestionIcon(helpBtn, 13);
      else helpBtn.textContent = "?";
      setObsTip(helpBtn, "Open Atelier Organon Visual Guide (Saved Threads & Share Kit)");
      helpBtn.addEventListener("click", () => {
        openStudioGuideModal(this.app, "atelier-organon", {
          initialTab: "doctor-mcp-chronicle",
          sourceEl: helpBtn,
        });
      });
    }
    const seal = right.createEl("button", { type: "button", cls: "ao-modal-seal ao-seal-btn" });
    setObsTip(seal, "Aporia Atelier · Click to open Research Pipeline Guide");
    mountSvg(seal, renderAporiaAtelierEmblemSVG(theme, 24));
    seal.addEventListener("click", () => openPipelineGuideModal(this.app, "l5-ai", seal));

    const folder = normalizePath(this.plugin.settings.threadsFolder || "_Organon_Threads");
    const files = this.app.vault
      .getMarkdownFiles()
      .filter((f) => f.path.startsWith(folder + "/"))
      .sort((a, b) => (b.stat.mtime || 0) - (a.stat.mtime || 0));

    if (!files.length) {
      this.contentEl.createDiv({
        cls: "ao-empty-hint",
        text: "No saved threads in " + folder + " yet. Click Save Thread inside the workbench.",
      });
      return;
    }

    const list = this.contentEl.createDiv({ cls: "ao-thread-list" });
    for (const file of files) {
      const row = list.createDiv({ cls: "ao-thread-row" });
      row.createDiv({ cls: "ao-thread-row-title", text: file.basename });
      row.createDiv({ cls: "ao-thread-row-meta", text: file.path });
      row.addEventListener("click", async () => {
        const md = await this.app.vault.read(file);
        const parsed = OrganonCore.parseThreadFromMarkdown(md);
        parsed.filePath = file.path;
        if (typeof this.onSelect === "function") this.onSelect(parsed);
        this.close();
      });
    }
  }
  onClose() {
    this.contentEl.empty();
  }
}

class OrganonView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.providerId = plugin.settings.defaultProvider || "gemini";
    this.model = plugin.settings.defaultModel || OrganonCore.getProviderPreset(this.providerId).defaultModel;
    this.tier = ["auto", "active", "fast", "frontier"].includes(plugin.settings.defaultTier) ? plugin.settings.defaultTier : "active";
    this.orchestrateMode = Boolean(plugin.settings.orchestrateTwoPhase);
    this.mode = "plan";   // "plan" | "write"
    this.includeActiveNote = plugin.settings.includeActiveNoteByDefault !== false;
    this.includeZotero = plugin.settings.includeSuiteContextByDefault !== false;
    this.excludedObjectiveIds = new Set();
    this.excludedPaletteKeys = new Set();
    this.mentions = [];
    this.turnHistory = [];
    this.threadId = "thread-" + Date.now();
    this.threadTitle = "New Organon Session";
    this.activeBlueprint = null;
    this.activeBlueprintVars = {};
    this.cmdPaletteOpen = false;
    this.cmdActiveIdx = 0;
    this.cmdFiltered = [];
    this.isRunning = false;
    this.activeProc = null;
    this.hasCliSession = false;
    this.quotaSummary = "";
    this.quotaTooltip = "Click to refresh AGY quota";
    this.lastActiveFilePath = "";
    this._drawerModelOpen = Boolean(plugin.settings.drawerModelOpen);
    this._drawerContextOpen = Boolean(plugin.settings.drawerContextOpen);
    this._drawerVarsOpen = plugin.settings.drawerVarsOpen !== false;
    this._activePopoverEl = null;
    this._activePopoverCleanup = null;
    this._splitterCleanup = null;
    this._uiTimers = new Set();
  }

  getViewType() {
    return VIEW_TYPE_ORGANON;
  }

  getDisplayText() {
    return "Atelier Organon";
  }

  getIcon() {
    return "compass";
  }

  async onOpen() {
    this.renderShell();
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", () => this.updateContextChips())
    );
    this.registerEvent(
      this.app.workspace.on("file-open", () => this.updateContextChips())
    );
    this.registerEvent(
      this.app.workspace.on("css-change", () => this.renderBrandIcons())
    );
    this.updateContextChips();
    this.refreshAgyQuotaIfApplicable(false);
  }

  scheduleUiTimer(fn, ms) {
    const win = (this.contentEl && this.contentEl.ownerDocument && this.contentEl.ownerDocument.defaultView) || (typeof window !== "undefined" ? window : null);
    const setT = win && typeof win.setTimeout === "function" ? win.setTimeout.bind(win) : setTimeout;
    const clearT = win && typeof win.clearTimeout === "function" ? win.clearTimeout.bind(win) : clearTimeout;
    let entry = null;
    const id = setT(() => {
      if (entry) this._uiTimers.delete(entry);
      try { fn(); } catch (_err) {}
    }, ms);
    entry = { id, clearT };
    this._uiTimers.add(entry);
    return id;
  }

  clearUiTimers() {
    if (!this._uiTimers) return;
    for (const entry of Array.from(this._uiTimers)) {
      try { entry.clearT(entry.id); } catch (_err) {}
    }
    this._uiTimers.clear();
  }

  async onClose() {
    this.clearUiTimers();
    this.closeActivePopover();
    if (this._splitterCleanup) {
      this._splitterCleanup();
      this._splitterCleanup = null;
    }
    this.stopActiveRun();
    this.contentEl.empty();
  }

  closeActivePopover() {
    if (this._activePopoverEl) {
      this._activePopoverEl.remove();
      this._activePopoverEl = null;
    }
    if (this._activePopoverCleanup) {
      this._activePopoverCleanup();
      this._activePopoverCleanup = null;
    }
  }

  openAnchoredPopover(anchorEl, buildFn) {
    this.closeActivePopover();
    const doc = anchorEl.ownerDocument;
    const pop = doc.body.createDiv({ cls: "ao-floating-popover" });
    buildFn(pop);

    const rect = anchorEl.getBoundingClientRect();
    const vw = doc.defaultView.innerWidth;
    const vh = doc.defaultView.innerHeight;
    const pw = Math.min(290, vw - 16);
    pop.style.width = pw + "px";
    const ph = Math.min(340, pop.scrollHeight || 220);
    const left = Math.max(8, Math.min(vw - pw - 8, rect.left));
    const belowSpace = vh - rect.bottom - 10;
    const top = belowSpace >= Math.min(180, ph)
      ? Math.min(vh - ph - 8, rect.bottom + 6)
      : Math.max(8, rect.top - ph - 6);
    pop.style.left = left + "px";
    pop.style.top = top + "px";
    this._activePopoverEl = pop;

    const onDown = (e) => {
      if (!pop.contains(e.target) && e.target !== anchorEl && !anchorEl.contains(e.target)) {
        this.closeActivePopover();
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();
        this.closeActivePopover();
      }
    };
    const win = (doc && doc.defaultView) || (typeof window !== "undefined" ? window : null);
    let disposed = false;
    const sched = win && typeof win.setTimeout === "function" ? win.setTimeout.bind(win) : setTimeout;
    const cancel = win && typeof win.clearTimeout === "function" ? win.clearTimeout.bind(win) : clearTimeout;
    const timer = sched(() => {
      if (disposed) return;
      doc.addEventListener("mousedown", onDown, true);
      if (win && typeof win.addEventListener === "function") {
        win.addEventListener("keydown", onKey, true);
      } else {
        doc.addEventListener("keydown", onKey, true);
      }
    }, 0);
    this._activePopoverCleanup = () => {
      disposed = true;
      try {
        cancel(timer);
      } catch (_err) {}
      doc.removeEventListener("mousedown", onDown, true);
      if (win && typeof win.removeEventListener === "function") {
        try { win.removeEventListener("keydown", onKey, true); } catch (_err) {}
      }
      doc.removeEventListener("keydown", onKey, true);
    };
  }

  renderBrandIcons() {
    const doc = this.contentEl.ownerDocument;
    const theme = getUiTheme(doc);
    if (this.logoHostEl) {
      this.logoHostEl.empty();
      mountSvg(this.logoHostEl, renderOrganonLogoBentoSVG(theme));
    }
    if (this.sealHostEl) {
      this.sealHostEl.empty();
      mountSvg(this.sealHostEl, renderAporiaAtelierEmblemSVG(theme, 16));
    }
    if (this.studioBtnIconEl) {
      this.studioBtnIconEl.empty();
      mountSvg(this.studioBtnIconEl, renderBlueprintIconSVG(theme, 14));
    }
    const emptyBanner = this.contentEl && this.contentEl.querySelector(".ao-empty-banner");
    if (emptyBanner) {
      emptyBanner.empty();
      mountSvg(emptyBanner, renderOrganonBannerSVG("workbench", theme));
    }
  }

  renderShell() {
    this.contentEl.empty();
    this.contentEl.addClass("ao-view-root");

    // 1. Unified Header (supports both full-tab workspace & narrow sidebar automatically)
    const isFullTab = Boolean(
      this.leaf &&
        this.app &&
        this.app.workspace &&
        this.app.workspace.rootSplit &&
        typeof this.leaf.getRoot === "function" &&
        this.leaf.getRoot() === this.app.workspace.rootSplit
    );
    this.contentEl.toggleClass("is-full-tab", isFullTab);
    const header = this.contentEl.createDiv({ cls: "ao-header" });
    const uhead = renderUnifiedHeader(header, this.app, {
      variant: isFullTab ? "workspace" : "sidebar",
      extraClass: "ao-header-top",
      logoClass: "ao-logo-box",
      titleClass: isFullTab ? "" : "ao-title",
      subtitleClass: "ao-subtitle",
      rightClass: "ao-header-top-right",
      dockClass: "ao-suite-dock",
      tone: "organon",
      stageId: "l5-ai",
      selfTarget: "atelier-organon",
      bentoSvg: renderOrganonLogoBentoSVG(getUiTheme(this.contentEl.ownerDocument)),
      title: "Atelier Organon",
      subtitle: isFullTab ? "" : "Multi-Model Workbench · Blueprints",
      pathChip: isFullTab
        ? (() => {
            const af = this.app && this.app.workspace && typeof this.app.workspace.getActiveFile === "function" ? this.app.workspace.getActiveFile() : null;
            return af && af.path ? { path: af.path, icon: "file-text" } : { path: "_Organon_Threads", label: "_Organon_Threads/", icon: "folder" };
          })()
        : null,
      navView: isFullTab ? this : null,
    });
    this.logoHostEl = uhead.logoHostEl;
    const topRight = uhead.rightEl;
    if (isFullTab && typeof appendBetaBadge === "function") {
      appendBetaBadge(topRight, this.app, {
        sourcePluginId: "atelier-organon",
        sourcePluginName: "Atelier Organon",
      });
    }
    appendSuiteDoctorButton(topRight, this.app, {
      compact: true,
      sourcePluginId: "atelier-organon",
      sourcePluginName: "Atelier Organon",
    });
    const guideBtn = topRight.createEl("button", { type: "button", cls: "aa-guide-icon-btn is-compact" });
    guideBtn.setAttribute("aria-label", "Open Atelier Organon 60-second quick guide");
    setObsTip(guideBtn, "Open Atelier Organon 60-second quick guide");
    mountGuideQuestionIcon(guideBtn, 13);
    guideBtn.addEventListener("click", () => this.plugin.openQuickGuideModal(guideBtn));
    const sealBtn = topRight.createEl("button", {
      type: "button",
      cls: "ao-header-seal-btn",
      attr: {
        "aria-label": "Aporia Atelier — Click for Suite Cockpit & Plugins · Right-click for Organon Suite Doctor",
        "data-tooltip-position": "top",
        "data-tooltip-delay": "160",
      },
    });
    this.sealHostEl = sealBtn;
    sealBtn.addEventListener("click", () => this.plugin.openCommandCenterOrSettings());
    if (isFullTab && typeof openWorkspaceMoreMenu === "function") {
      const moreBtn = topRight.createEl("button", {
        type: "button",
        cls: "aa-ws-nav-btn",
        attr: { "aria-label": "More options (pane & view actions)" },
      });
      if (typeof setIcon === "function") setIcon(moreBtn, "more-vertical");
      else moreBtn.textContent = "⋮";
      setObsTip(moreBtn, "More options (pane & view actions)");
      moreBtn.addEventListener("click", (ev) => {
        openWorkspaceMoreMenu(this.app, this, ev, {
          anchorEl: moreBtn,
          sourcePluginId: "atelier-organon",
          sourcePluginName: "Atelier Organon",
          onOpenGuide: () => this.plugin.openQuickGuideModal(moreBtn),
        });
      });
    }

    const quickRow = this.contentEl.createDiv({ cls: "ao-cmd-bezel ao-header-actions" });
    const studioBtn = quickRow.createEl("button", {
      type: "button",
      cls: "ao-icon-btn is-blueprint-studio ao-studio-launch-btn",
      attr: {
        "aria-label": "Blueprint Studio — Build, reorder, and import prompt templates",
      },
    });
    setObsTip(studioBtn, "Blueprint Studio — Build, reorder, and import prompt templates");
    this.studioBtnIconEl = studioBtn.createSpan({ cls: "ao-btn-inline-svg" });
    studioBtn.addEventListener("click", () => {
      this.plugin.openBlueprintStudio(null, (bp, vars) => this.loadBlueprint(bp, vars, true), studioBtn);
    });

    const quickIcons = quickRow.createDiv({ cls: "ao-cmd-icon-rail" });

    const sampleBtn = quickIcons.createEl("button", {
      type: "button",
      cls: "ao-btn ao-btn-sm ao-sample-thread-btn",
      text: "🧪 Sample",
    });
    sampleBtn.setAttribute("aria-label", "Load a $0.00 offline multi-paper sample synthesis thread ([p. 14 | @newman2019], [p. 8 | @lincoln1985])");
    setObsTip(sampleBtn, "Load a $0.00 offline multi-paper sample synthesis thread ([p. 14 | @newman2019], [p. 8 | @lincoln1985]) to test Save, Threads, Share Kit & Speak with zero API key");
    sampleBtn.addEventListener("click", () => {
      if (this.isDemoMode && this.threadId === "sample-multi-paper-synthesis") {
        this.clearDemoThread();
      } else {
        this.loadSampleSynthesisThread();
      }
    });

    const saveThreadBtn = quickIcons.createEl("button", { type: "button", cls: "ao-icon-btn" });
    saveThreadBtn.setAttribute("aria-label", "Save current thread as Markdown");
    setObsTip(saveThreadBtn, "Save current thread as Markdown");
    safeSetIcon(saveThreadBtn, "save", "S");
    saveThreadBtn.addEventListener("click", () => void this.saveCurrentThread({ sourceEl: saveThreadBtn }));

    const shareThreadBtn = quickIcons.createEl("button", {
      type: "button",
      cls: "ao-btn ao-btn-sm ao-share-thread-btn is-share-kit",
      text: "🎁 + Share Kit",
    });
    if (typeof bindObsidianShareKitToggle === "function") {
      bindObsidianShareKitToggle(shareThreadBtn, this.app, {
        labelIdle: "🎁 + Share Kit",
        labelLoaded: "✓ Share Kit",
        tipIdle: "Save current synthesis thread to vault and stage into the Colleague Share Kit Cart",
        tipLoaded: "Synthesis thread staged in Colleague Share Kit — click again to unload",
        matchItem: (it) =>
          Boolean(
            it &&
              (it.sourcePluginId === "atelier-organon" ||
                String(it.relPath || "").startsWith(
                  normalizePath(this.plugin.settings.threadsFolder || "_Organon_Threads") + "/"
                )) &&
              String(it.fileName || it.relPath || "").endsWith(".md")
          ),
        buildAssets: async () => {
          const saved = await this.saveCurrentThread({
            stageInShareKit: true,
            skipExternalStage: true,
            sourceEl: shareThreadBtn,
          });
          return saved ? [saved] : [];
        },
        sourcePluginId: "atelier-organon",
        sourcePluginName: "Atelier Organon",
        stageId: "l5-ai",
      });
    } else {
      shareThreadBtn.setAttribute("aria-label", "Save current synthesis thread to vault and stage into the Colleague Share Kit Cart");
      setObsTip(shareThreadBtn, "Save current synthesis thread to vault and stage into the Colleague Share Kit Cart");
      shareThreadBtn.addEventListener("click", () => void this.saveCurrentThread({ stageInShareKit: true, sourceEl: shareThreadBtn }));
    }

    const threadsBtn = quickIcons.createEl("button", { type: "button", cls: "ao-icon-btn" });
    threadsBtn.setAttribute("aria-label", "Load a saved thread");
    setObsTip(threadsBtn, "Load a saved thread");
    safeSetIcon(threadsBtn, "history", "H");
    threadsBtn.addEventListener("click", () => {
      openAoModal(new ThreadPickerModal(this.app, this.plugin, (thread) => this.loadThread(thread)), threadsBtn);
    });

    const newBtn = quickIcons.createEl("button", { type: "button", cls: "ao-icon-btn" });
    newBtn.setAttribute("aria-label", "Start a new blank thread");
    setObsTip(newBtn, "Start a new blank thread");
    safeSetIcon(newBtn, "square-pen", "+");
    newBtn.addEventListener("click", () => this.resetThread());

    const settingsBtn = quickIcons.createEl("button", { type: "button", cls: "ao-icon-btn" });
    settingsBtn.setAttribute("aria-label", "Open Atelier Organon settings");
    setObsTip(settingsBtn, "Open Atelier Organon settings");
    safeSetIcon(settingsBtn, "settings", "⚙");
    settingsBtn.addEventListener("click", () => this.plugin.openSettingsTab());

    this.renderBrandIcons();

    // 2. Collapsible Twirl Drawer 1 — Model & Mode
    const modelDrawer = this.contentEl.createDiv({ cls: "ao-drawer" });
    const modelHead = modelDrawer.createDiv({ cls: "ao-drawer-head" });
    const modelToggle = modelHead.createEl("button", { type: "button", cls: "ao-drawer-toggle" });
    modelToggle.setAttribute("aria-expanded", String(this._drawerModelOpen));
    setObsTip(modelToggle, "Expand or collapse AI provider, model, and tier controls");
    this.modelToggleEl = modelToggle;
    this.modelChevronEl = modelToggle.createSpan({ cls: "ao-drawer-chev", text: this._drawerModelOpen ? "▾" : "▸" });
    modelToggle.createSpan({ cls: "ao-drawer-title", text: "Model" });
    this.modelSummaryEl = modelToggle.createSpan({ cls: "ao-drawer-summary" });
    modelToggle.addEventListener("click", () => {
      this._drawerModelOpen = !this._drawerModelOpen;
      this.plugin.settings.drawerModelOpen = this._drawerModelOpen;
      this.plugin.saveSettings();
      this.syncDrawers();
    });

    const modelHeadRight = modelHead.createDiv({ cls: "ao-drawer-head-right" });
    this.modeQuickBtn = modelHeadRight.createEl("button", { type: "button", cls: "ao-drawer-pill-btn is-plan", text: "Plan" });
    setObsTip(this.modeQuickBtn, "Toggle Plan (read-only) vs Write (Diff-Before-Apply card)");
    this.modeQuickBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.mode = this.mode === "plan" ? "write" : "plan";
      this.syncModeButton();
    });
    this.quotaPillEl = modelHeadRight.createEl("button", {
      type: "button",
      cls: "ao-quota-pill is-hidden",
      text: "AGY Pool",
    });
    setObsTip(this.quotaPillEl, this.quotaTooltip);
    this.quotaPillEl.addEventListener("click", (e) => {
      e.stopPropagation();
      this.refreshAgyQuotaIfApplicable(true);
    });

    this.modelBodyEl = modelDrawer.createDiv({ cls: "ao-drawer-body" });
    const mRow1 = this.modelBodyEl.createDiv({ cls: "ao-drawer-row" });
    this.providerSelect = createAvionicsSelect(mRow1, {
      app: this.app,
      cls: "ao-select ao-provider-select",
      compact: true,
      kicker: "ENGINE",
      heading: "AI PROVIDER / CLI RUNNER",
      tip: "Choose AI API provider or Desktop CLI runner",
      value: this.providerId,
      options: this.buildProviderAvionicsOptions(),
      onChange: (val) => this.setProvider(val),
    });

    this.modelSelect = createAvionicsSelect(mRow1, {
      app: this.app,
      cls: "ao-select ao-model-select",
      compact: true,
      kicker: "MODEL",
      heading: "ACTIVE MODEL",
      tip: "Choose model for the active provider",
      value: this.model,
      options: [],
      allowUnlistedValue: true,
      onChange: (val) => {
        if (val === "__custom__") {
          this.modelCustomInput.removeClass("is-hidden");
          this.modelCustomInput.value = this.model || "";
          this.modelCustomInput.focus();
          return;
        }
        this.model = val;
        if (this.modelCustomInput) this.modelCustomInput.value = this.model;
        this.updateTargetBadge();
      },
    });
    this.populateModelOptions();

    this.modelCustomInput = mRow1.createEl("input", {
      type: "text",
      cls: "ao-input ao-model-custom is-hidden",
      value: this.model,
      attr: { placeholder: "Custom model slug" },
    });
    this.modelCustomInput.addEventListener("input", () => {
      this.model = this.modelCustomInput.value.trim();
      this.updateTargetBadge();
    });

    this.refreshOllamaBtn = mRow1.createEl("button", { type: "button", cls: "ao-icon-btn", text: "↻" });
    setObsTip(this.refreshOllamaBtn, "Discover locally installed Ollama models");
    this.refreshOllamaBtn.addEventListener("click", () => this.discoverOllamaModels());

    const mRow2 = this.modelBodyEl.createDiv({ cls: "ao-drawer-row" });
    const tierSeg = mRow2.createDiv({ cls: "ao-seg ao-tier-seg" });
    this.tierButtons = {};
    for (const [id, lbl, tip] of [
      ["auto", "Auto", "Auto-route each prompt between Fast and Frontier using local heuristics (zero extra API cost)"],
      ["active", "Active", "Use the selected provider and model above"],
      ["fast", "Fast", "Route to Fast tier defaults from Settings"],
      ["frontier", "Frontier", "Route to Frontier tier defaults from Settings"],
    ]) {
      const isTierActive = this.tier === id;
      const btn = tierSeg.createEl("button", {
        type: "button",
        cls: "ao-seg-btn" + (isTierActive ? " is-active" : ""),
        text: lbl,
        attr: { "aria-pressed": isTierActive ? "true" : "false" },
      });
      setObsTip(btn, tip);
      btn.addEventListener("click", () => this.setTier(id));
      this.tierButtons[id] = btn;
    }
    this.orchBtn = mRow2.createEl("button", {
      type: "button",
      cls: "ao-btn ao-btn-sm ao-orch-btn ao-toggle-chip",
    });
    this.syncOrchButton();
    this.orchBtn.addEventListener("click", () => {
      this.orchestrateMode = !this.orchestrateMode;
      this.syncOrchButton();
      this.updateTargetBadge();
    });
    this.modeBtn = null;

    // 3. Collapsible Twirl Drawer 2 — Context & Suite
    const ctxDrawer = this.contentEl.createDiv({ cls: "ao-drawer" });
    const ctxHead = ctxDrawer.createDiv({ cls: "ao-drawer-head" });
    const ctxToggle = ctxHead.createEl("button", { type: "button", cls: "ao-drawer-toggle" });
    ctxToggle.setAttribute("aria-expanded", String(this._drawerContextOpen));
    setObsTip(ctxToggle, "Expand or collapse active note, @mentions, and suite context chips");
    this.ctxToggleEl = ctxToggle;
    this.ctxChevronEl = ctxToggle.createSpan({ cls: "ao-drawer-chev", text: this._drawerContextOpen ? "▾" : "▸" });
    ctxToggle.createSpan({ cls: "ao-drawer-title", text: "Context" });
    this.ctxSummaryEl = ctxToggle.createSpan({ cls: "ao-drawer-summary" });
    ctxToggle.addEventListener("click", () => {
      this._drawerContextOpen = !this._drawerContextOpen;
      this.plugin.settings.drawerContextOpen = this._drawerContextOpen;
      this.plugin.saveSettings();
      this.syncDrawers();
    });

    const ctxHeadRight = ctxHead.createDiv({ cls: "ao-drawer-head-right" });
    this.pronQuickBtn = ctxHeadRight.createEl("button", { type: "button", cls: "ao-icon-btn ao-icon-btn-sm", text: "🔊" });
    setObsTip(this.pronQuickBtn, "Pronounce selected text or cursor heading");
    this.pronQuickBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.plugin.pronunciation.pronounceSelectionOrHeadword();
    });
    this.tokenPillEl = ctxHeadRight.createSpan({ cls: "ao-token-pill", text: "~0 tok" });

    this.ctxBodyEl = ctxDrawer.createDiv({ cls: "ao-drawer-body" });
    this.contextBar = this.ctxBodyEl.createDiv({ cls: "ao-context-bar" });
    this.activeNoteChip = this.contextBar.createEl("button", { type: "button", cls: "ao-ctx-chip ao-toggle-chip is-on" });
    this.activeNoteChip.addEventListener("click", () => {
      this.includeActiveNote = !this.includeActiveNote;
      this.updateContextChips();
    });

    const mentionBtn = this.contextBar.createEl("button", { type: "button", cls: "ao-ctx-chip is-action", text: "+ @ Mention" });
    setObsTip(mentionBtn, "Action: Attach another vault note as grounding context");
    mentionBtn.addEventListener("click", () => {
      openAoModal(new NoteMentionModal(this.app, (file) => {
        if (file && !this.mentions.some((m) => m.path === file.path)) {
          this.mentions.push(file);
          this.updateContextChips();
        }
      }), mentionBtn);
    });

    this.suiteChipZotero = this.contextBar.createEl("button", { type: "button", cls: "ao-ctx-chip ao-ctx-suite ao-toggle-chip is-hidden" });
    this.suiteChipZotero.addEventListener("click", (e) => {
      e.stopPropagation();
      this.openZoteroPopover(this.suiteChipZotero);
    });

    this.suiteChipObjectives = this.contextBar.createEl("button", { type: "button", cls: "ao-ctx-chip ao-ctx-suite ao-toggle-chip is-hidden" });
    this.suiteChipObjectives.addEventListener("click", (e) => {
      e.stopPropagation();
      this.openObjectivesPopover(this.suiteChipObjectives);
    });

    this.suiteChipPalette = this.contextBar.createEl("button", { type: "button", cls: "ao-ctx-chip ao-ctx-suite ao-toggle-chip is-hidden" });
    this.suiteChipPalette.addEventListener("click", (e) => {
      e.stopPropagation();
      this.openPalettePopover(this.suiteChipPalette);
    });

    this.includeSuiteHealth = false;
    this._customDoctorSnapshot = null;
    this.suiteChipDoctor = this.contextBar.createEl("button", { type: "button", cls: "ao-ctx-chip ao-ctx-doctor ao-toggle-chip" });
    this.syncDoctorChip();
    this.suiteChipDoctor.addEventListener("click", (e) => {
      e.stopPropagation();
      this.includeSuiteHealth = !this.includeSuiteHealth;
      this.syncDoctorChip();
      this.updateTokenEstimate();
    });

    this.rulesChip = this.contextBar.createSpan({ cls: "ao-ctx-chip is-static" });
    this.mentionsWrap = this.ctxBodyEl.createDiv({ cls: "ao-mentions-strip is-hidden" });

    // 4. Messages wrap (hosts floating `/` palette anchored cleanly at TOP of output!)
    this.messagesWrapEl = this.contentEl.createDiv({ cls: "ao-messages-wrap" });
    if (this.plugin.settings.messagesPaneHeight > 120) {
      this.messagesWrapEl.style.flex = "0 1 " + this.plugin.settings.messagesPaneHeight + "px";
    }
    this.messagesEl = this.messagesWrapEl.createDiv({ cls: "ao-messages" });
    this.renderEmptyState();

    // Floating `/` Blueprint Palette anchored at TOP of output area (separated from Variables & Composer)
    this.cmdPaletteEl = this.messagesWrapEl.createDiv({ cls: "ao-cmd-palette is-hidden" });
    const cpHead = this.cmdPaletteEl.createDiv({ cls: "ao-cmd-palette-head" });
    this.cmdSearchEl = cpHead.createEl("input", {
      type: "text",
      cls: "ao-input ao-cmd-search",
      attr: { placeholder: "Search blueprints & slash commands…" },
    });
    this.cmdSearchEl.addEventListener("input", () => this.renderCommandPalette(this.cmdSearchEl.value));
    this.cmdSearchEl.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        this.cmdActiveIdx = Math.min(this.cmdFiltered.length - 1, this.cmdActiveIdx + 1);
        this.highlightPaletteItem();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        this.cmdActiveIdx = Math.max(0, this.cmdActiveIdx - 1);
        this.highlightPaletteItem();
      } else if (e.key === "Enter" && this.cmdFiltered[this.cmdActiveIdx]) {
        e.preventDefault();
        this.selectBlueprint(this.cmdFiltered[this.cmdActiveIdx]);
      } else if (e.key === "Escape") {
        e.preventDefault();
        this.closeCommandPalette();
      }
    });
    const cpClose = cpHead.createEl("button", { type: "button", cls: "ao-icon-btn", text: "×" });
    setObsTip(cpClose, "Close Blueprint palette");
    cpClose.addEventListener("click", () => this.closeCommandPalette());
    this.cmdListEl = this.cmdPaletteEl.createDiv({ cls: "ao-cmd-list" });
    this.cmdFootEl = this.cmdPaletteEl.createDiv({ cls: "ao-cmd-foot" });

    // 5. Draggable horizontal splitter to resize output pane
    this.splitterEl = this.contentEl.createDiv({ cls: "ao-pane-splitter" });
    setObsTip(this.splitterEl, "Drag up or down to resize output history pane");
    this.bindPaneSplitter();

    // 6. Collapsible Twirl Drawer 3 — Active Blueprint Variables
    this.varFormEl = this.contentEl.createDiv({ cls: "ao-drawer ao-var-drawer is-hidden" });

    // 7. Composer
    this.composerEl = this.contentEl.createDiv({ cls: "ao-composer" });
    this.textarea = this.composerEl.createEl("textarea", {
      cls: "ao-textarea ao-composer-input",
      attr: {
        rows: "3",
        placeholder: "Ask anything, or type / for Visual Blueprints (Ctrl+Enter to send)…",
      },
    });
    this.textarea.addEventListener("input", () => {
      const val = this.textarea.value;
      if (val.startsWith("/") && !val.includes(" ") && !val.includes("\n")) {
        this.openCommandPalette(val.slice(1), false);
      } else if (this.cmdPaletteOpen && !val.startsWith("/")) {
        this.closeCommandPalette();
      }
      this.updateTokenEstimate();
      if (this.tier === "auto") this.updateTargetBadge();
    });
    this.textarea.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        this.sendPrompt();
      } else if (e.key === "Escape" && this.cmdPaletteOpen) {
        this.closeCommandPalette();
      }
    });

    const compBar = this.composerEl.createDiv({ cls: "ao-composer-bar" });
    const compLeft = compBar.createDiv({ cls: "ao-composer-left" });
    this.slashBtn = compLeft.createEl("button", { type: "button", cls: "ao-btn ao-btn-sm", text: "/ Blueprints" });
    setObsTip(this.slashBtn, "Open or close the Blueprint & slash-command palette over the output area");
    this.slashBtn.addEventListener("click", () => {
      if (this.cmdPaletteOpen) this.closeCommandPalette();
      else this.openCommandPalette("", true);
    });

    this.activeTargetBadge = compLeft.createSpan({ cls: "ao-target-badge" });

    const compRight = compBar.createDiv({ cls: "ao-composer-right" });
    this.stopBtn = compRight.createEl("button", { type: "button", cls: "ao-btn ao-btn-sm ao-btn-danger is-hidden", text: "Stop" });
    setObsTip(this.stopBtn, "Stop the active CLI or request");
    this.stopBtn.disabled = true;
    this.stopBtn.addEventListener("click", () => this.stopActiveRun());

    this.sendBtn = compRight.createEl("button", { type: "button", cls: "ao-btn ao-btn-sm ao-btn-primary", text: "Send" });
    setObsTip(this.sendBtn, "Send prompt (Ctrl+Enter)");
    this.sendBtn.addEventListener("click", () => this.sendPrompt());

    this.syncProviderDependentControls();
    this.syncModeButton();
    this.syncDrawers();
    this.updateTargetBadge();
  }

  bindPaneSplitter() {
    if (this._splitterCleanup) this._splitterCleanup();
    const doc = this.splitterEl.ownerDocument;
    const win = (doc && doc.defaultView) || (typeof window !== "undefined" ? window : null);
    let activeDragCleanup = null;

    const onDown = (e) => {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      if (activeDragCleanup) activeDragCleanup(false);
      const startY = e.clientY;
      const startH = this.messagesWrapEl.getBoundingClientRect().height;
      const pointerId = e.pointerId;
      this.splitterEl.addClass("is-dragging");
      if (pointerId !== undefined && typeof this.splitterEl.setPointerCapture === "function") {
        try { this.splitterEl.setPointerCapture(pointerId); } catch (_err) {}
      }

      const onMove = (me) => {
        const nextH = Math.max(96, Math.min(720, Math.round(startH + (me.clientY - startY))));
        this.messagesWrapEl.style.flex = "0 1 " + nextH + "px";
      };
      const finishDrag = (persist) => {
        this.splitterEl.removeClass("is-dragging");
        doc.removeEventListener("pointermove", onMove, true);
        doc.removeEventListener("pointerup", onUp, true);
        doc.removeEventListener("pointercancel", onCancel, true);
        if (win && typeof win.removeEventListener === "function") {
          win.removeEventListener("blur", onCancel);
        }
        if (pointerId !== undefined && typeof this.splitterEl.releasePointerCapture === "function") {
          try { this.splitterEl.releasePointerCapture(pointerId); } catch (_err) {}
        }
        activeDragCleanup = null;
        if (persist) {
          const finalH = Math.round(this.messagesWrapEl.getBoundingClientRect().height);
          this.plugin.settings.messagesPaneHeight = finalH;
          this.plugin.saveSettings();
        }
      };
      const onUp = () => finishDrag(true);
      const onCancel = () => finishDrag(false);

      activeDragCleanup = finishDrag;
      doc.addEventListener("pointermove", onMove, true);
      doc.addEventListener("pointerup", onUp, true);
      doc.addEventListener("pointercancel", onCancel, true);
      if (win && typeof win.addEventListener === "function") {
        win.addEventListener("blur", onCancel);
      }
    };
    this.splitterEl.addEventListener("pointerdown", onDown);
    this._splitterCleanup = () => {
      if (activeDragCleanup) activeDragCleanup(false);
      this.splitterEl.removeEventListener("pointerdown", onDown);
    };
  }

  syncDrawers() {
    if (this.modelChevronEl) this.modelChevronEl.setText(this._drawerModelOpen ? "▾" : "▸");
    if (this.modelToggleEl) this.modelToggleEl.setAttribute("aria-expanded", String(this._drawerModelOpen));
    if (this.modelBodyEl) this.modelBodyEl.toggleClass("is-hidden", !this._drawerModelOpen);
    if (this.ctxChevronEl) this.ctxChevronEl.setText(this._drawerContextOpen ? "▾" : "▸");
    if (this.ctxToggleEl) this.ctxToggleEl.setAttribute("aria-expanded", String(this._drawerContextOpen));
    if (this.ctxBodyEl) this.ctxBodyEl.toggleClass("is-hidden", !this._drawerContextOpen);
  }

  openZoteroPopover(anchorEl) {
    const snap = this.plugin.getPassiveSuiteDetail();
    this.openAnchoredPopover(anchorEl, (pop) => {
      pop.createDiv({ cls: "ao-popover-head", text: "Zotero Desk Context" });
      if (!snap.zoteroItem) {
        pop.createDiv({ cls: "ao-empty-hint", text: "No active Zotero Desk item detected." });
        return;
      }
      const row = pop.createEl("label", { cls: "ao-popover-check-row" });
      const cb = row.createEl("input", { type: "checkbox" });
      cb.checked = this.includeZotero;
      cb.addEventListener("change", () => {
        this.includeZotero = cb.checked;
        this.updateContextChips();
      });
      row.createSpan({ text: snap.zoteroItem });
      const foot = pop.createDiv({ cls: "ao-popover-foot-row" });
      const openBtn = foot.createEl("button", { type: "button", cls: "ao-link-btn", text: "Open Zotero Desk ↗" });
      openBtn.addEventListener("click", () => {
        this.closeActivePopover();
        this.plugin.openSuiteCompanion({ commandId: "taxonomy-zotero-sync:open-command-center", label: "Zotero Desk" });
      });
    });
  }

  openObjectivesPopover(anchorEl) {
    const snap = this.plugin.getPassiveSuiteDetail();
    this.openAnchoredPopover(anchorEl, (pop) => {
      const head = pop.createDiv({ cls: "ao-popover-head-row" });
      head.createSpan({ cls: "ao-popover-head", text: "Armed Research Objectives" });
      const allBtn = head.createEl("button", { type: "button", cls: "ao-link-btn", text: "All" });
      const noneBtn = head.createEl("button", { type: "button", cls: "ao-link-btn", text: "None" });
      const list = pop.createDiv({ cls: "ao-popover-list" });
      const checkboxes = [];
      for (const obj of snap.objectiveItems) {
        const row = list.createEl("label", { cls: "ao-popover-check-row" });
        const cb = row.createEl("input", { type: "checkbox" });
        cb.checked = !this.excludedObjectiveIds.has(obj.id);
        cb.addEventListener("change", () => {
          if (cb.checked) this.excludedObjectiveIds.delete(obj.id);
          else this.excludedObjectiveIds.add(obj.id);
          this.updateContextChips();
        });
        checkboxes.push({ cb, id: obj.id });
        const txt = row.createDiv({ cls: "ao-popover-item-copy" });
        txt.createSpan({ text: obj.title });
        txt.createSpan({ cls: "ao-tier-pill", text: obj.armed ? "Armed" : "Active" });
      }
      allBtn.addEventListener("click", () => {
        for (const x of checkboxes) { x.cb.checked = true; this.excludedObjectiveIds.delete(x.id); }
        this.updateContextChips();
      });
      noneBtn.addEventListener("click", () => {
        for (const x of checkboxes) { x.cb.checked = false; this.excludedObjectiveIds.add(x.id); }
        this.updateContextChips();
      });
      const foot = pop.createDiv({ cls: "ao-popover-foot-row" });
      const openBtn = foot.createEl("button", { type: "button", cls: "ao-link-btn", text: "Open Command Center ↗" });
      openBtn.addEventListener("click", () => {
        this.closeActivePopover();
        this.plugin.openCommandCenterOrSettings();
      });
    });
  }

  openPalettePopover(anchorEl) {
    const snap = this.plugin.getPassiveSuiteDetail();
    this.openAnchoredPopover(anchorEl, (pop) => {
      const head = pop.createDiv({ cls: "ao-popover-head-row" });
      head.createSpan({ cls: "ao-popover-head", text: "9-Slot Taxonomy Palette" });
      const allBtn = head.createEl("button", { type: "button", cls: "ao-link-btn", text: "All" });
      const noneBtn = head.createEl("button", { type: "button", cls: "ao-link-btn", text: "None" });
      const list = pop.createDiv({ cls: "ao-popover-list" });
      const checkboxes = [];
      for (const s of snap.paletteSlots) {
        const key = s.key;
        const row = list.createEl("label", { cls: "ao-popover-check-row" });
        const cb = row.createEl("input", { type: "checkbox" });
        cb.checked = !this.excludedPaletteKeys.has(key);
        cb.addEventListener("change", () => {
          if (cb.checked) this.excludedPaletteKeys.delete(key);
          else this.excludedPaletteKeys.add(key);
          this.updateContextChips();
        });
        checkboxes.push({ cb, key });
        const dot = row.createSpan({ cls: "ao-palette-dot" });
        dot.style.backgroundColor = s.hex || "#94a3b8";
        row.createSpan({ text: s.label });
        if (s.hex) row.createSpan({ cls: "ao-palette-hex", text: s.hex });
      }
      allBtn.addEventListener("click", () => {
        for (const x of checkboxes) { x.cb.checked = true; this.excludedPaletteKeys.delete(x.key); }
        this.updateContextChips();
      });
      noneBtn.addEventListener("click", () => {
        for (const x of checkboxes) { x.cb.checked = false; this.excludedPaletteKeys.add(x.key); }
        this.updateContextChips();
      });
    });
  }

  buildProviderAvionicsOptions() {
    const allowCli = Boolean(Platform && Platform.isDesktopApp && this.plugin.settings.enableCliProviders);
    const opts = [];
    for (const p of OrganonCore.PROVIDER_LIST) {
      if (p.kind === "cli" && !allowCli) continue;
      const hasKey =
        p.kind === "http" && p.secretId && this.plugin && typeof this.plugin.getApiKeyForProvider === "function"
          ? Boolean(this.plugin.getApiKeyForProvider(p.id))
          : false;
      const isLocal = p.id === "ollama" || p.id === "lmstudio";
      const badge =
        p.kind === "cli"
          ? "CLI"
          : isLocal
          ? "LOCAL"
          : hasKey
          ? "HTTP · KEY ✓"
          : "HTTP";
      const desc =
        p.kind === "cli"
          ? "Desktop CLI Agent Runner"
          : isLocal
          ? "Local OpenAI-compatible Endpoint"
          : p.label || "Cloud HTTP API";
      opts.push({
        value: p.id,
        label: p.shortLabel,
        badge,
        desc,
      });
    }
    return opts;
  }

  populateProviderOptions() {
    if (!this.providerSelect) return;
    const opts = this.buildProviderAvionicsOptions();
    if (typeof this.providerSelect.setAvionicsOptions === "function") {
      this.providerSelect.setAvionicsOptions(opts, this.providerId);
    }
  }

  populateModelOptions() {
    if (!this.modelSelect) return;
    const preset = OrganonCore.getProviderPreset(this.providerId);
    const models = preset.id === "ollama" && Array.isArray(this.plugin.settings.ollamaDiscoveredModels) && this.plugin.settings.ollamaDiscoveredModels.length
      ? this.plugin.settings.ollamaDiscoveredModels
      : OrganonCore.getDefaultModelsForProvider(this.providerId);

    const opts = models.map((m) => ({ value: m, label: m }));
    if (this.model && !models.includes(this.model)) {
      opts.push({ value: this.model, label: this.model, badge: "ACTIVE" });
    }
    opts.push({
      value: "__custom__",
      label: "Custom…",
      badge: "SLUG",
      desc: "Enter a custom model identifier",
    });
    const activeVal = this.model || "__custom__";
    if (typeof this.modelSelect.setAvionicsOptions === "function") {
      this.modelSelect.setAvionicsOptions(opts, activeVal);
    }
  }

  setProvider(providerId) {
    const preset = OrganonCore.getProviderPreset(providerId);
    this.providerId = preset.id;
    this.providerSelect.value = preset.id;
    const savedOllama = preset.id === "ollama" && Array.isArray(this.plugin.settings.ollamaDiscoveredModels)
      ? this.plugin.settings.ollamaDiscoveredModels[0]
      : "";
    this.model = preset.id === "custom"
      ? (this.plugin.settings.customModel || preset.defaultModel)
      : (savedOllama || preset.defaultModel);
    this.hasCliSession = false;
    this.populateModelOptions();
    this.syncProviderDependentControls();
    this.updateTargetBadge();
    this.refreshAgyQuotaIfApplicable(false);
  }

  setTier(tier) {
    this.tier = ["auto", "fast", "frontier"].includes(tier) ? tier : "active";
    for (const [k, btn] of Object.entries(this.tierButtons || {})) {
      const on = k === this.tier;
      btn.toggleClass("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    }
    this.updateTargetBadge();
  }

  syncProviderDependentControls() {
    const showCustom = this.providerId === "custom" || this.providerId === "cli-custom" || !OrganonCore.getDefaultModelsForProvider(this.providerId).length;
    this.modelCustomInput.toggleClass("is-hidden", !showCustom);
    if (this.modelSelect && this.modelSelect.classList) {
      this.modelSelect.classList.toggle("is-hidden", this.providerId === "custom" || this.providerId === "cli-custom");
    }
    this.refreshOllamaBtn.toggleClass("is-hidden", this.providerId !== "ollama");
    this.quotaPillEl.toggleClass("is-hidden", this.providerId !== "cli-agy");
  }

  syncModeButton() {
    const isWrite = this.mode === "write";
    const txt = isWrite ? "Write (Diff)" : "Plan";
    if (this.modeBtn) {
      this.modeBtn.setText(txt);
      this.modeBtn.toggleClass("is-write", isWrite);
      this.modeBtn.toggleClass("is-plan", !isWrite);
    }
    if (this.modeQuickBtn) {
      this.modeQuickBtn.setText(isWrite ? "Write" : "Plan");
      this.modeQuickBtn.toggleClass("is-write", isWrite);
      this.modeQuickBtn.toggleClass("is-plan", !isWrite);
    }
  }

  getRoutingContext(promptOverride) {
    const prompt = promptOverride !== undefined ? String(promptOverride) : String((this.textarea && this.textarea.value) || "");
    const detail = this.plugin.getPassiveSuiteDetail();
    const objSelected = detail.objectiveItems.filter((o) => !this.excludedObjectiveIds.has(o.id)).length;
    const estTok = OrganonCore.estimateTokens(prompt) + this.mentions.length * 400 + (this.includeActiveNote ? 300 : 0);
    return {
      prompt,
      mode: this.mode,
      mentionCount: this.mentions.length,
      estimatedTokens: estTok,
      hasZoteroContext: Boolean(this.includeZotero && detail.zoteroItem),
      objectiveCount: objSelected,
    };
  }

  updateTargetBadge() {
    const rc = this.getRoutingContext();
    if (this.orchestrateMode) {
      const fTarget = OrganonCore.resolveExecutionTarget({ tier: "frontier", settings: this.plugin.settings });
      const sTarget = OrganonCore.resolveExecutionTarget({ tier: "fast", settings: this.plugin.settings });
      const fShort = OrganonCore.getProviderPreset(fTarget.providerId).shortLabel;
      const sShort = OrganonCore.getProviderPreset(sTarget.providerId).shortLabel;
      if (this.activeTargetBadge) this.activeTargetBadge.setText("2-Phase: " + fShort + " → " + sShort);
      if (this.modelSummaryEl) this.modelSummaryEl.setText("2-Phase: Frontier → Fast");
      return;
    }

    const t = OrganonCore.resolveExecutionTarget(Object.assign({
      tier: this.tier,
      activeProvider: this.providerId,
      activeModel: this.model,
      blueprint: this.activeBlueprint,
      settings: this.plugin.settings,
    }, rc));
    const preset = OrganonCore.getProviderPreset(t.providerId);
    const label = this.tier === "auto"
      ? "Auto → " + (t.resolvedTier === "frontier" ? "Frontier" : "Fast") + " · " + (t.model || preset.shortLabel)
      : preset.shortLabel + (t.model ? " · " + t.model : "");
    if (this.activeTargetBadge) this.activeTargetBadge.setText(label);
    if (this.modelSummaryEl) {
      const shortModel = t.model ? t.model.replace(/^claude-|^gemini-/, "") : "";
      const prefix = this.tier === "auto"
        ? "Auto → " + (t.resolvedTier === "frontier" ? "Frontier" : "Fast") + " · "
        : preset.shortLabel + (shortModel ? " · " : "");
      const tierTag = this.tier === "fast" || this.tier === "frontier"
        ? " · " + (this.tier === "frontier" ? "Frontier" : "Fast")
        : "";
      this.modelSummaryEl.setText(prefix + shortModel + tierTag);
    }
    if (this.tier !== "auto") {
      if (this.providerSelect && this.providerSelect.value !== t.providerId) {
        this.providerId = t.providerId;
        this.providerSelect.value = t.providerId;
        this.model = t.model || preset.defaultModel;
        this.populateModelOptions();
        this.syncProviderDependentControls();
      } else if (this.modelSelect && t.model && this.modelSelect.value !== t.model) {
        this.model = t.model;
        this.populateModelOptions();
      }
    }
  }

  syncToggleChip(btn, isOn, labelText, tipText, iconRenderFn) {
    if (!btn) return;
    const on = Boolean(isOn);
    btn.empty();
    btn.addClass("ao-toggle-chip");
    btn.toggleClass("is-on", on);
    btn.toggleClass("is-off", !on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.createSpan({ cls: "ao-ctx-led", text: on ? "●" : "○", attr: { "aria-hidden": "true" } });
    if (typeof iconRenderFn === "function") iconRenderFn(btn);
    btn.createSpan({ cls: "ao-ctx-label", text: labelText });
    if (tipText) setObsTip(btn, tipText);
  }

  syncOrchButton() {
    if (!this.orchBtn) return;
    const on = Boolean(this.orchestrateMode);
    this.orchBtn.toggleClass("is-active", on);
    this.syncToggleChip(
      this.orchBtn,
      on,
      "2-Phase",
      on
        ? "2-Phase Orchestrate: ON (Frontier model plans first, Fast model drafts) — click to disable"
        : "2-Phase Orchestrate: OFF (single-pass execution) — click to enable Frontier → Fast 2-Phase mode"
    );
  }

  syncDoctorChip() {
    if (!this.suiteChipDoctor) return;
    const on = Boolean(this.includeSuiteHealth);
    this.syncToggleChip(
      this.suiteChipDoctor,
      on,
      "Suite Health",
      on
        ? "Suite Health Diagnostics: ON (included in prompt context) — click to exclude"
        : "Suite Health Diagnostics: OFF (excluded · 0 token tax) — click to include",
      (el) => {
        if (typeof renderDoctorPulseSvg === "function") {
          const ico = el.createSpan({ cls: "ao-doc-h3-icon" });
          mountSvg(ico, renderDoctorPulseSvg(12));
        }
      }
    );
  }

  updateContextChips() {
    const f = this.app.workspace.getActiveFile();
    if (f) this.lastActiveFilePath = f.path;
    const noteOn = Boolean(this.includeActiveNote);
    this.syncToggleChip(
      this.activeNoteChip,
      noteOn,
      noteOn ? (f ? "📎 " + f.basename : "📎 No note") : "📎 Note off",
      noteOn
        ? "Active Note" + (f ? " (" + f.path + ")" : "") + ": ON (included in prompt) — click to exclude"
        : "Active Note" + (f ? " (" + f.path + ")" : "") + ": OFF (excluded from prompt) — click to include"
    );

    const snap = this.plugin.getPassiveSuiteDetail();
    const hasZot = Boolean(snap.zoteroItem);
    const objTotal = snap.objectiveItems.length;
    const objSelected = snap.objectiveItems.filter((o) => !this.excludedObjectiveIds.has(o.id)).length;
    const palTotal = snap.paletteSlots.length;
    const palSelected = snap.paletteSlots.filter((s) => !this.excludedPaletteKeys.has(s.key)).length;

    const zotOn = Boolean(this.includeZotero && hasZot);
    this.suiteChipZotero.toggleClass("is-hidden", !hasZot);
    if (hasZot) {
      this.syncToggleChip(
        this.suiteChipZotero,
        zotOn,
        "📚 Zotero",
        "Zotero Desk Context (" + snap.zoteroItem + "): " + (zotOn ? "ON (included)" : "OFF (excluded)") + " — click to configure"
      );
    }

    const objOn = objSelected > 0;
    this.suiteChipObjectives.toggleClass("is-hidden", !objTotal);
    if (objTotal) {
      this.syncToggleChip(
        this.suiteChipObjectives,
        objOn,
        "🎯 Objectives (" + objSelected + "/" + objTotal + ")",
        "Armed Research Objectives: " + (objOn ? "ON (" + objSelected + "/" + objTotal + " included)" : "OFF (0/" + objTotal + " included)") + " — click to choose objectives"
      );
    }

    const palOn = palSelected > 0;
    this.suiteChipPalette.toggleClass("is-hidden", !palTotal);
    if (palTotal) {
      this.syncToggleChip(
        this.suiteChipPalette,
        palOn,
        "🎨 Palette (" + palSelected + "/" + palTotal + ")",
        "9-Slot Taxonomy Palette: " + (palOn ? "ON (" + palSelected + "/" + palTotal + " included)" : "OFF (0/" + palTotal + " included)") + " — click to choose slots"
      );
    }

    const hasAgents = Boolean(this.plugin.settings.injectAgentsMd && this.app.vault.getAbstractFileByPath("AGENTS.md"));
    const protCount = OrganonCore.normalizeProtectedFolders(this.plugin.settings.protectedFolders).length;
    this.rulesChip.setText(hasAgents ? "🛡️ AGENTS.md + " + protCount : "🛡️ " + protCount + " guard");
    setObsTip(
      this.rulesChip,
      hasAgents
        ? "Workspace AGENTS.md and Protected Folders are injected into context."
        : "Protected Folders guard active (" + protCount + " folder(s))."
    );

    if (this.ctxSummaryEl) {
      const parts = [];
      parts.push(this.includeActiveNote && f ? f.basename.slice(0, 14) : "Note off");
      if (hasZot && this.includeZotero) parts.push("📚");
      if (objSelected > 0) parts.push("🎯" + objSelected);
      if (palSelected > 0) parts.push("🎨" + palSelected);
      if (this.mentions.length) parts.push("@" + this.mentions.length);
      this.ctxSummaryEl.setText(parts.join(" · "));
    }

    this.mentionsWrap.empty();
    this.mentionsWrap.toggleClass("is-hidden", !this.mentions.length);
    for (const mf of this.mentions) {
      const chip = this.mentionsWrap.createSpan({ cls: "ao-mention-pill", text: "@" + mf.basename + " " });
      const rm = chip.createEl("button", { type: "button", cls: "ao-mention-rm", text: "×" });
      setObsTip(rm, "Remove " + mf.basename + " from context");
      rm.addEventListener("click", () => {
        this.mentions = this.mentions.filter((x) => x.path !== mf.path);
        this.updateContextChips();
      });
    }
    this.updateTokenEstimate();
  }

  updateTokenEstimate() {
    if (!this.tokenPillEl) return;
    const raw = (this.textarea && this.textarea.value) || "";
    const tok = OrganonCore.estimateTokens(raw) + this.mentions.length * 400 + (this.includeActiveNote ? 300 : 0);
    this.tokenPillEl.setText("~" + tok + " tok");
  }

  renderEmptyState() {
    this.messagesEl.empty();
    const card = this.messagesEl.createDiv({ cls: "ao-empty-state" });
    const banner = card.createDiv({ cls: "ao-empty-banner" });
    mountSvg(banner, renderOrganonBannerSVG("workbench", getUiTheme(this.contentEl.ownerDocument)));
    card.createDiv({ cls: "ao-empty-title", text: "Ready to think, draft, or blueprint." });
    card.createDiv({
      cls: "ao-empty-desc",
      text: "Switch providers mid-chat with context handoff, type / for Visual Blueprints, or explore a $0.00 offline multi-model session below.",
    });

    const demoRow = card.createDiv({ cls: "ao-empty-demo-row" });
    const demoBtn = demoRow.createEl("button", {
      type: "button",
      cls: "ao-btn ao-btn-primary ao-btn-sm",
      text: "🧪 Try Offline Demo ($0.00 · No API Key)",
    });
    setObsTip(demoBtn, "Load an instant offline multi-model demo thread showing Context Chips, Fast vs. Frontier synthesis, provenance anchors, and Diff-Before-Apply");
    demoBtn.addEventListener("click", () => this.loadDemoThread());

    const starters = card.createDiv({ cls: "ao-starter-grid" });
    const picks = this.plugin.getMergedBlueprints().slice(0, 4);
    for (const bp of picks) {
      const btn = starters.createEl("button", { type: "button", cls: "ao-starter-card" });
      setObsTip(btn, "Load " + bp.cmd + " into the prompt composer");
      btn.createSpan({ cls: "ao-starter-icon", text: bp.icon || "🧩" });
      const txt = btn.createDiv({ cls: "ao-starter-copy" });
      txt.createDiv({ cls: "ao-starter-name", text: bp.cmd + " · " + bp.title });
      txt.createDiv({ cls: "ao-starter-desc", text: bp.desc || "" });
      btn.addEventListener("click", () => this.selectBlueprint(bp));
    }
  }

  async openCommandPalette(initialQuery, focusInput) {
    await this.plugin.refreshLegacyVaultCommands();
    const doctorSlash = {
      id: "builtin-suite-doctor",
      cmd: "/troubleshoot",
      icon: "✦",
      title: "Organon Suite Doctor (Software Diagnostics)",
      desc: "Attach live privacy-scrubbed Aporia Atelier telemetry & KB to troubleshoot any plugin issue or draft a GitHub bug report.",
      tier: "active",
      mode: "plan",
      isDoctorCommand: true,
      blocks: [
        { type: "instruction", content: "Diagnose the active Aporia Atelier suite issue using the attached live telemetry and Suite Troubleshooting Knowledge Base. Give concise step-by-step fixes and safe 1-click action cards." },
      ],
    };
    this.allPaletteItems = [doctorSlash].concat(this.plugin.getMergedBlueprints());
    this.cmdPaletteOpen = true;
    this.cmdPaletteEl.removeClass("is-hidden");
    this.slashBtn.addClass("is-active");
    this.cmdSearchEl.value = initialQuery || "";
    this.renderCommandPalette(initialQuery || "");
    if (focusInput) this.scheduleUiTimer(() => { if (this.cmdSearchEl) this.cmdSearchEl.focus(); }, 10);
  }

  closeCommandPalette() {
    this.cmdPaletteOpen = false;
    if (this.cmdPaletteEl) this.cmdPaletteEl.addClass("is-hidden");
    if (this.slashBtn) this.slashBtn.removeClass("is-active");
  }

  renderCommandPalette(query) {
    const q = String(query || "").trim().toLowerCase();
    const list = this.allPaletteItems || this.plugin.getMergedBlueprints();
    this.cmdFiltered = list.filter((bp) => {
      if (!q) return true;
      const hay = (bp.cmd + " " + bp.title + " " + bp.desc + " " + (bp.tags || []).join(" ")).toLowerCase();
      return q.split(/\s+/).every((tok) => hay.includes(tok));
    });
    this.cmdActiveIdx = 0;
    this.cmdListEl.empty();

    if (!this.cmdFiltered.length) {
      this.cmdListEl.createDiv({ cls: "ao-empty-hint", text: 'No blueprints match "' + query + '".' });
    } else {
      this.cmdFiltered.forEach((bp, idx) => {
        const row = this.cmdListEl.createDiv({
          cls: "ao-cmd-row" + (idx === 0 ? " is-selected" : ""),
        });
        const top = row.createDiv({ cls: "ao-cmd-row-top" });
        top.createSpan({ cls: "ao-cmd-icon", text: bp.icon || "🧩" });
        top.createEl("code", { cls: "ao-cmd-slug", text: bp.cmd || "/bp" });
        top.createSpan({ cls: "ao-cmd-title", text: bp.title || "" });
        const badges = top.createDiv({ cls: "ao-cmd-badges" });
        if (bp.legacySource) badges.createSpan({ cls: "ao-tier-pill is-vault", text: "Vault" });
        badges.createSpan({ cls: "ao-tier-pill", text: bp.tier === "frontier" ? "Frontier" : bp.tier === "fast" ? "Fast" : "Active" });
        badges.createSpan({ cls: "ao-tier-pill is-mode", text: bp.mode === "write" ? "Write" : "Plan" });
        if (bp.desc) row.createDiv({ cls: "ao-cmd-desc", text: bp.desc });

        row.addEventListener("mouseenter", () => {
          this.cmdActiveIdx = idx;
          this.highlightPaletteItem();
        });
        row.addEventListener("click", () => this.selectBlueprint(bp));
      });
    }

    this.cmdFootEl.empty();
    this.cmdFootEl.createSpan({ text: this.cmdFiltered.length + "/" + list.length + " blueprints" });
    const openStudio = this.cmdFootEl.createEl("button", { type: "button", cls: "ao-link-btn", text: "Open Blueprint Studio →" });
    openStudio.addEventListener("click", () => {
      this.closeCommandPalette();
      this.plugin.openBlueprintStudio(null, (bp, vars) => this.loadBlueprint(bp, vars, true), openStudio);
    });
  }

  highlightPaletteItem() {
    const rows = this.cmdListEl.querySelectorAll(".ao-cmd-row");
    rows.forEach((r, i) => {
      r.classList.toggle("is-selected", i === this.cmdActiveIdx);
      if (i === this.cmdActiveIdx) r.scrollIntoView({ block: "nearest" });
    });
  }

  selectBlueprint(bp) {
    this.closeCommandPalette();
    if (bp && bp.isDoctorCommand) {
      this.enableSuiteHealthContext(null);
      if (this.inputEl) {
        if (!this.inputEl.value.trim()) {
          this.inputEl.value = "Diagnose any issues in my Aporia Atelier suite and recommend fixes.";
        }
        this.inputEl.focus();
      }
      return;
    }
    this.loadBlueprint(bp, {}, false);
  }

  enableSuiteHealthContext(snap) {
    this.includeSuiteHealth = true;
    this._customDoctorSnapshot = snap || null;
    this.syncDoctorChip();
    if (this.updateTokenEstimate) this.updateTokenEstimate();
  }

  loadBlueprint(bp, presetVars, fromStudio) {
    if (!bp) return;
    this.activeBlueprint = bp;
    this.activeBlueprintVars = Object.assign({}, presetVars || {});
    if (bp.mode === "write" || bp.mode === "plan") {
      this.mode = bp.mode;
      this.syncModeButton();
    }
    if (bp.tier === "fast" || bp.tier === "frontier") {
      this.tier = bp.tier;
      for (const [k, btn] of Object.entries(this.tierButtons || {})) {
        const on = k === this.tier;
        btn.toggleClass("is-active", on);
        btn.setAttribute("aria-pressed", on ? "true" : "false");
      }
    }
    this.updateTargetBadge();

    const vars = BlueprintCore.extractVariablesFromBlueprint(bp);
    this.varFormEl.empty();
    if (vars.length > 0) {
      this.varFormEl.removeClass("is-hidden");
      const vHead = this.varFormEl.createDiv({ cls: "ao-drawer-head" });
      const vToggle = vHead.createEl("button", { type: "button", cls: "ao-drawer-toggle" });
      vToggle.setAttribute("aria-expanded", String(this._drawerVarsOpen));
      setObsTip(vToggle, "Expand or collapse variables for " + bp.cmd);
      const chev = vToggle.createSpan({ cls: "ao-drawer-chev", text: this._drawerVarsOpen ? "▾" : "▸" });
      vToggle.createSpan({ cls: "ao-drawer-title", text: (bp.icon || "🧩") + " " + bp.cmd });
      vToggle.createSpan({ cls: "ao-drawer-summary", text: vars.length + " variable(s)" });

      const clearBtn = vHead.createEl("button", { type: "button", cls: "ao-icon-btn ao-icon-btn-sm", text: "×" });
      setObsTip(clearBtn, "Clear active blueprint");
      clearBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.activeBlueprint = null;
        this.activeBlueprintVars = {};
        this.varFormEl.addClass("is-hidden");
        this.updateTargetBadge();
      });

      const vBody = this.varFormEl.createDiv({ cls: "ao-drawer-body" + (this._drawerVarsOpen ? "" : " is-hidden") });
      vToggle.addEventListener("click", () => {
        this._drawerVarsOpen = !this._drawerVarsOpen;
        this.plugin.settings.drawerVarsOpen = this._drawerVarsOpen;
        this.plugin.saveSettings();
        chev.setText(this._drawerVarsOpen ? "▾" : "▸");
        vToggle.setAttribute("aria-expanded", String(this._drawerVarsOpen));
        vBody.toggleClass("is-hidden", !this._drawerVarsOpen);
      });

      const grid = vBody.createDiv({ cls: "ao-var-grid" });
      for (const name of vars) {
        const field = grid.createDiv({ cls: "ao-field" });
        field.createDiv({ cls: "ao-field-label", text: name.replace(/_/g, " ") });
        const inp = field.createEl("input", {
          type: "text",
          cls: "ao-input ao-var-input",
          value: this.activeBlueprintVars[name] || "",
          attr: { placeholder: "{{" + name + "}}" },
        });
        setObsTip(inp, "Fill value for {{" + name + "}}");
        inp.addEventListener("input", () => {
          this.activeBlueprintVars[name] = inp.value;
          this.textarea.value = BlueprintCore.compileBlueprintToPrompt(bp, this.activeBlueprintVars);
          this.textarea.scrollTop = 0;
          this.updateTokenEstimate();
        });
      }
    } else {
      this.varFormEl.addClass("is-hidden");
    }

    this.textarea.value = BlueprintCore.compileBlueprintToPrompt(bp, this.activeBlueprintVars);
    this.textarea.focus();
    if (typeof this.textarea.setSelectionRange === "function") {
      this.textarea.setSelectionRange(0, 0);
    }
    this.textarea.scrollTop = 0;
    this.updateTokenEstimate();

    if (fromStudio) {
      this.composerEl.addClass("is-just-loaded");
      this.scheduleUiTimer(() => { if (this.composerEl) this.composerEl.removeClass("is-just-loaded"); }, 1100);
      new Notice("Loaded " + bp.cmd + " into Atelier Organon prompt composer.");
    }
  }

  async discoverOllamaModels() {
    this.refreshOllamaBtn.disabled = true;
    try {
      const url = OrganonCore.buildOllamaTagsUrl(this.plugin.settings.ollamaBaseURL);
      const res = await requestUrl({ url, method: "GET", throw: false });
      if (res.status !== 200) {
        new Notice("Ollama not reachable at " + url + " (HTTP " + res.status + ").");
        return;
      }
      const models = OrganonCore.parseOllamaTagsResponse(res.json);
      if (!models.length) {
        new Notice("Ollama responded, but no models are pulled yet.");
        return;
      }
      this.plugin.settings.ollamaDiscoveredModels = models;
      await this.plugin.saveSettings();
      this.model = models[0];
      this.populateModelOptions();
      this.updateTargetBadge();
      new Notice("Discovered " + models.length + " Ollama model(s).");
    } catch (_err) {
      new Notice("Could not reach Ollama at " + this.plugin.settings.ollamaBaseURL + ".");
    } finally {
      this.refreshOllamaBtn.disabled = false;
    }
  }

  refreshAgyQuotaIfApplicable(notifyUser) {
    if (this.providerId !== "cli-agy") return;
    const nodeRequire = getNodeRequire();
    if (!nodeRequire) return;
    try {
      const cp = nodeRequire("child_process");
      const bin = this.plugin.settings.cliAgyBinary || "agy";
      const spawnBin = this.plugin.settings.useFlatpakHost ? "flatpak-spawn" : bin;
      const spawnArgs = this.plugin.settings.useFlatpakHost ? ["--host", "--", bin, "usage"] : ["usage"];
      let out = "";
      const p = cp.spawn(spawnBin, spawnArgs, { env: buildDesktopCliEnv(nodeRequire, null, "cli-agy") });
      p.stdout.on("data", (d) => { out += d.toString(); });
      p.stderr.on("data", (d) => { out += d.toString(); });
      p.on("error", () => {
        this.quotaPillEl.setText("AGY n/a");
      });
      p.on("close", () => {
        const parsed = OrganonCore.parseAgyUsageOutput(out);
        if (parsed.ok) {
          this.quotaSummary = parsed.summary;
          this.quotaPillEl.setText(parsed.summary);
          setObsTip(
            this.quotaPillEl,
            "5-Hour: " + parsed.fiveHourPct + " (" + parsed.fiveHourReset + ") · Weekly: " + parsed.weeklyPct + " (" + parsed.weeklyReset + ")"
          );
          if (notifyUser) new Notice(parsed.summary);
        } else {
          this.quotaPillEl.setText("AGY Pool");
        }
      });
    } catch (_err) {
      this.quotaPillEl.setText("AGY n/a");
    }
  }

  resetThread() {
    this.stopActiveRun();
    this.closeCommandPalette();
    this.isDemoMode = false;
    this.turnHistory = [];
    this.threadId = "thread-" + Date.now();
    this.threadTitle = "New Organon Session";
    this.hasCliSession = false;
    this.activeBlueprint = null;
    this.activeBlueprintVars = {};
    this.mode = "plan";
    this.tier = ["auto", "active", "fast", "frontier"].includes(this.plugin.settings.defaultTier) ? this.plugin.settings.defaultTier : "active";
    this.orchestrateMode = Boolean(this.plugin.settings.orchestrateTwoPhase);
    this.syncOrchButton();
    this.providerId = this.plugin.settings.defaultProvider || "gemini";
    this.model = this.plugin.settings.defaultModel || OrganonCore.getProviderPreset(this.providerId).defaultModel;
    if (this.providerSelect) this.providerSelect.value = this.providerId;
    this.populateModelOptions();
    this.syncProviderDependentControls();
    for (const [k, btn] of Object.entries(this.tierButtons || {})) {
      const on = k === this.tier;
      btn.toggleClass("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    }
    this.syncModeButton();
    if (this.textarea) this.textarea.value = "";
    this.varFormEl.addClass("is-hidden");
    this.renderEmptyState();
    this.updateTargetBadge();
    this.updateTokenEstimate();
  }

  async saveCurrentThread(opts) {
    const o = opts && typeof opts === "object" ? opts : {};
    const targetDoc = getAoDoc(o.sourceEl || this.contentEl);
    if (!this.turnHistory.length) {
      if (typeof showWindowAwareNotice === "function") {
        showWindowAwareNotice(targetDoc, "No turns to save yet.");
      } else {
        new Notice("No turns to save yet.");
      }
      return null;
    }
    const folder = normalizePath(this.plugin.settings.threadsFolder || "_Organon_Threads");
    let effectiveTitle = this.threadTitle;
    let scrubShareText = (s) => String(s == null ? "" : s);
    if (o.stageInShareKit) {
      let directStore = null;
      let rawIrb = null;
      const irbFile = this.app && this.app.vault && typeof this.app.vault.getAbstractFileByPath === "function"
        ? this.app.vault.getAbstractFileByPath(IrbShieldCore.IRB_KEY_PATH)
        : null;
      if (irbFile && typeof this.app.vault.read === "function") {
        try {
          rawIrb = await this.app.vault.read(irbFile);
        } catch (irbErr) {
          const blockMsg = `IRB Shield fail-closed: blocked Share Kit thread export because ${IrbShieldCore.IRB_KEY_PATH} could not be read (${(irbErr && irbErr.message) || irbErr}).`;
          if (typeof showWindowAwareNotice === "function") showWindowAwareNotice(targetDoc, blockMsg, 6500);
          else new Notice(blockMsg, 6500);
          return null;
        }
      } else if (
        this.app &&
        this.app.vault &&
        this.app.vault.adapter &&
        typeof this.app.vault.adapter.exists === "function" &&
        typeof this.app.vault.adapter.read === "function"
      ) {
        let exists = false;
        try { exists = Boolean(await this.app.vault.adapter.exists(IrbShieldCore.IRB_KEY_PATH)); } catch (_) { exists = false; }
        if (exists) {
          try {
            rawIrb = await this.app.vault.adapter.read(IrbShieldCore.IRB_KEY_PATH);
          } catch (irbErr) {
            const blockMsg = `IRB Shield fail-closed: blocked Share Kit thread export because ${IrbShieldCore.IRB_KEY_PATH} could not be read (${(irbErr && irbErr.message) || irbErr}).`;
            if (typeof showWindowAwareNotice === "function") showWindowAwareNotice(targetDoc, blockMsg, 6500);
            else new Notice(blockMsg, 6500);
            return null;
          }
        }
      }
      if (rawIrb !== null) {
        try {
          const parsedIrb = JSON.parse(rawIrb);
          if (
            !parsedIrb ||
            typeof parsedIrb !== "object" ||
            (!Array.isArray(parsedIrb) &&
              ((parsedIrb.entries !== undefined && !Array.isArray(parsedIrb.entries)) ||
                (parsedIrb.participants !== undefined && !Array.isArray(parsedIrb.participants)) ||
                (parsedIrb.pseudonyms !== undefined && !Array.isArray(parsedIrb.pseudonyms)) ||
                (parsedIrb.realToPseudo !== undefined && (!parsedIrb.realToPseudo || typeof parsedIrb.realToPseudo !== "object" || Array.isArray(parsedIrb.realToPseudo))) ||
                (parsedIrb.pseudoToReal !== undefined && (!parsedIrb.pseudoToReal || typeof parsedIrb.pseudoToReal !== "object" || Array.isArray(parsedIrb.pseudoToReal)))))
          ) {
            throw new Error("pseudonyms.json has invalid schema");
          }
          directStore = IrbShieldCore.normalizePseudonymStore(parsedIrb);
        } catch (irbErr) {
          const blockMsg = `IRB Shield fail-closed: blocked Share Kit thread export because ${IrbShieldCore.IRB_KEY_PATH} could not be parsed (${(irbErr && irbErr.message) || irbErr}).`;
          if (typeof showWindowAwareNotice === "function") showWindowAwareNotice(targetDoc, blockMsg, 6500);
          else new Notice(blockMsg, 6500);
          return null;
        }
      }
      const g = typeof window !== "undefined" ? window : globalThis;
      const reg = g && g.__researcherSuiteRegistry;
      scrubShareText = (rawVal) => {
        let txt = String(rawVal == null ? "" : rawVal);
        if (!txt) return txt;
        if (directStore && directStore.enabled && Array.isArray(directStore.entries) && directStore.entries.length > 0) {
          const sr = IrbShieldCore.scrubTextWithShield(txt, directStore);
          if (sr && typeof sr.text === "string") txt = sr.text;
        }
        if (reg && typeof reg.scrubIrbText === "function") {
          const rr = reg.scrubIrbText(txt);
          if (typeof rr === "string") txt = rr;
          else if (rr && typeof rr.text === "string") txt = rr.text;
        }
        const diag = OrganonCore.scrubDiagnosticText(txt);
        return typeof diag === "string" ? diag : String((diag && diag.text) || txt);
      };
      effectiveTitle = scrubShareText(this.threadTitle);
    }
    if (!this.app.vault.getAbstractFileByPath(folder)) {
      await this.app.vault.createFolder(folder);
    }
    const slug = sanitizeFileSlug(effectiveTitle);
    const filePath = normalizePath(folder + "/" + slug + ".md");
    const nowIso = new Date().toISOString();
    this.plugin._lastRunAt = nowIso;
    const md = OrganonCore.serializeThreadToMarkdown({
      id: this.threadId,
      title: effectiveTitle,
      providerId: this.providerId,
      model: this.model,
      updatedAt: nowIso,
      messages: this.turnHistory.flatMap((t) => [
        { role: "user", providerId: t.providerId, model: t.model, timestamp: t.timestamp, content: scrubShareText(t.prompt) },
        { role: "assistant", providerId: t.providerId, model: t.model, timestamp: t.timestamp, content: scrubShareText(t.reply) },
      ]),
    });
    const existing = this.app.vault.getAbstractFileByPath(filePath);
    if (existing instanceof TFile) await this.app.vault.modify(existing, md);
    else await this.app.vault.create(filePath, md);
    if (o.stageInShareKit && !o.skipExternalStage && this.plugin && typeof this.plugin.stagePathsInShareKit === "function") {
      this.plugin.stagePathsInShareKit([filePath], { openDrawer: true, sourceEl: o.sourceEl || this.contentEl });
    } else if (!o.skipExternalStage && typeof showWindowAwareNotice === "function") {
      showWindowAwareNotice(targetDoc, "Saved thread to " + filePath);
    } else if (!o.skipExternalStage) {
      new Notice("Saved thread to " + filePath);
    }
    return filePath;
  }

  loadDemoThread() {
    this.stopActiveRun();
    this.closeCommandPalette();
    const demo = OrganonCore.buildDemoWorkbenchThread();
    this.isDemoMode = true;
    this.threadId = demo.id;
    this.threadTitle = demo.title;
    this.turnHistory = [];
    this.messagesEl.empty();

    const banner = this.messagesEl.createDiv({ cls: "ao-demo-banner" });
    const bannerCopy = banner.createDiv({ cls: "ao-demo-banner-copy" });
    bannerCopy.createDiv({
      cls: "ao-demo-banner-title",
      text: "🧪 Demo Mode · $0.00 Offline Session (Context Chips · Fast vs. Frontier · Diff Card)",
    });
    const chipRow = bannerCopy.createDiv({ cls: "ao-demo-chips" });
    for (const c of demo.contextChips || []) {
      chipRow.createSpan({ cls: "ao-demo-chip", text: c });
    }
    const prompts = Array.isArray(demo.suggestedPrompts) ? demo.suggestedPrompts : [];
    if (prompts.length) {
      const promptWrap = bannerCopy.createDiv({ cls: "ao-demo-prompts" });
      promptWrap.createSpan({ cls: "ao-demo-prompts-lbl", text: "Try sending ($0.00):" });
      for (const sp of prompts) {
        const pBtn = promptWrap.createEl("button", {
          type: "button",
          cls: "ao-demo-prompt-btn",
          text: "↗ " + sp.label,
        });
        setObsTip(pBtn, 'Load "' + sp.prompt + '" into the prompt box');
        pBtn.addEventListener("click", () => {
          if (this.textarea) {
            this.textarea.value = sp.prompt;
            this.textarea.focus();
            this.updateTokenEstimate();
          }
        });
      }
      if (this.textarea && !this.textarea.value.trim()) {
        this.textarea.value = prompts[0].prompt;
        this.updateTokenEstimate();
      }
    }
    const clearBtn = banner.createEl("button", { type: "button", cls: "ao-mini-btn ao-demo-clear-btn", text: "Clear Demo" });
    clearBtn.addEventListener("click", () => this.clearDemoThread());

    const msgs = Array.isArray(demo.messages) ? demo.messages : [];
    let lastUserPrompt = "";
    for (const m of msgs) {
      if (!m) continue;
      if (m.role === "user") {
        lastUserPrompt = m.content;
        this.appendUserBubble(m.content);
      } else if (m.role === "assistant") {
        this.appendAssistantBubble(m.content, m.providerId || this.providerId, m.model || this.model, {
          usage: m.usage || null,
          planText: m.planText || "",
          planLabel: m.planLabel || "",
        });
        this.turnHistory.push({
          providerId: m.providerId || this.providerId,
          model: m.model || this.model,
          prompt: lastUserPrompt,
          reply: m.content,
          timestamp: m.timestamp || "",
        });
      }
    }
    this.messagesEl.scrollTop = 0;
    new Notice("Loaded Offline Atelier Organon Demo ($0.00 · zero API calls or vault writes).");
  }

  loadSampleSynthesisThread() {
    this.stopActiveRun();
    this.closeCommandPalette();
    this.isDemoMode = true;
    this.threadId = "sample-multi-paper-synthesis";
    this.threadTitle = "Sample Multi-Paper Synthesis (@newman2019 & @lincoln1985)";
    this.turnHistory = [];
    this.messagesEl.empty();

    const banner = this.messagesEl.createDiv({ cls: "ao-demo-banner" });
    const bannerCopy = banner.createDiv({ cls: "ao-demo-banner-copy" });
    bannerCopy.createDiv({
      cls: "ao-demo-banner-title",
      text: "🧪 Sample Thread · $0.00 Offline Demo (Zero API Key · Ready for 💾 Save, 📂 Threads, 🎁 Share Kit & 🔊 Speak)",
    });
    const chipRow = bannerCopy.createDiv({ cls: "ao-demo-chips" });
    for (const c of [
      "@newman2019 · The Psychology of Authenticity",
      "@lincoln1985 · Naturalistic Inquiry",
      "9-Slot Taxonomy Palette",
    ]) {
      chipRow.createSpan({ cls: "ao-demo-chip", text: c });
    }
    const clearBtn = banner.createEl("button", { type: "button", cls: "ao-mini-btn ao-demo-clear-btn", text: "Clear Sample" });
    clearBtn.addEventListener("click", () => this.clearDemoThread());

    const samplePrompt = "/compare-selected — Synthesize custodial provenance vs. constructivist trustworthiness across @newman2019 and @lincoln1985";
    const sampleReply = [
      "### Multi-Paper Sample Synthesis (`$0.00` Offline Demo · Zero API Key)",
      "",
      "- **Historical Contagion & Provenance Lineage:** Evaluators construct perceived authenticity by tracing unbroken custodial lineage back to the creator's origin point `[p. 14 | @newman2019]`.",
      "- **Constructivist Trustworthiness & Auditability:** Qualitative credibility and confirmability rest on transparent audit trails linking analytic interpretations directly to source records `[p. 8 | @lincoln1985]`.",
      "",
      "| Dimension | `@newman2019` | `@lincoln1985` |",
      "| :--- | :--- | :--- |",
      "| Core Mechanism | Origin lineage & historical provenance (`@newman2019`, p. 14) | Dependability & confirmability audit trail (`@lincoln1985`, p. 8) |",
      "| Suite Handoff | L2 Taxonomy Slot 4 (Evidence) | L1.5 Reflexive Memo & L4 Quote Verification |",
      "",
      "> *Sample synthesis thread loaded locally at `$0.00` with zero network traffic. Click `💾` to save, `🎁` to stage into the Colleague Share Kit, `📂` to load threads, or `🔊` to pronounce.*",
    ].join("\n");
    const ts = new Date().toISOString().slice(11, 16);
    this.appendUserBubble(samplePrompt);
    this.appendAssistantBubble(sampleReply, "offline-sample", "🧪 Sample ($0.00 Offline Demo)", {
      planText: "1. Contrast historical/contagion provenance cues (@newman2019) with naturalistic trustworthiness criteria (@lincoln1985).\n2. Anchor every claim to page-level [p. X | @citekey] locators.",
      planLabel: "🧪 Sample Architect Plan ($0.00)",
    });
    this.turnHistory.push({
      providerId: "offline-sample",
      model: "🧪 Sample ($0.00 Offline Demo)",
      prompt: samplePrompt,
      reply: sampleReply,
      timestamp: ts,
    });
    this.messagesEl.scrollTop = 0;
    new Notice("Loaded 🧪 Sample Synthesis Thread ($0.00 · zero API calls).");
  }

  clearDemoThread() {
    this.resetThread();
    new Notice("Cleared Atelier Organon Offline Demo.");
  }

  loadThread(thread) {
    if (!thread) return;
    this.isDemoMode = Boolean(thread.isDemo);
    this.threadId = thread.id || ("thread-" + Date.now());
    this.threadTitle = thread.title || "Loaded Thread";
    if (thread.providerId) this.setProvider(thread.providerId);
    if (thread.model) {
      this.model = thread.model;
      this.populateModelOptions();
    }
    this.turnHistory = [];
    this.messagesEl.empty();

    const msgs = Array.isArray(thread.messages) ? thread.messages : [];
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      if (!m) continue;
      if (m.role === "user") {
        this.appendUserBubble(m.content);
        const next = msgs[i + 1];
        if (next && next.role === "assistant") {
          this.appendAssistantBubble(next.content, next.providerId || this.providerId, next.model || this.model);
          this.turnHistory.push({
            providerId: next.providerId || this.providerId,
            model: next.model || this.model,
            prompt: m.content,
            reply: next.content,
            timestamp: next.timestamp || "",
          });
          i++;
        }
      } else if (m.role === "assistant") {
        this.appendAssistantBubble(m.content, m.providerId || this.providerId, m.model || this.model);
      }
    }
    if (!this.messagesEl.childNodes.length) this.renderEmptyState();
    new Notice("Loaded thread: " + this.threadTitle);
  }

  appendUserBubble(text) {
    if (this.messagesEl.querySelector(".ao-empty-state")) this.messagesEl.empty();
    const bubble = this.messagesEl.createDiv({ cls: "ao-msg ao-msg-user" });
    bubble.createDiv({ cls: "ao-msg-body", text: String(text || "") });
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
    return bubble;
  }

  appendAssistantBubble(replyText, providerId, model, opts) {
    if (this.messagesEl.querySelector(".ao-empty-state")) this.messagesEl.empty();
    const preset = OrganonCore.getProviderPreset(providerId);
    const bubble = this.messagesEl.createDiv({ cls: "ao-msg ao-msg-assistant" });
    const meta = bubble.createDiv({ cls: "ao-msg-meta" });
    meta.createSpan({ cls: "ao-msg-badge", text: preset.shortLabel + (model ? " · " + model : "") });
    if (opts && opts.usage && opts.usage.totalTokens) {
      meta.createSpan({ cls: "ao-msg-usage", text: opts.usage.totalTokens + " tok" });
    }
    const body = bubble.createDiv({ cls: "ao-msg-body markdown-rendered" });
    if (opts && opts.planText) {
      const det = body.createEl("details", { cls: "ao-orch-plan" });
      det.createEl("summary", { text: opts.planLabel || "Phase 1 · Frontier Architect Plan" });
      const planBody = det.createDiv({ cls: "ao-orch-plan-body" });
      planBody.setText(opts.planText);
    }
    if (MarkdownRenderer && typeof MarkdownRenderer.render === "function") {
      try {
        MarkdownRenderer.render(this.app, String(replyText || ""), body, this.lastActiveFilePath || "", this);
      } catch (_err) {
        body.setText(String(replyText || ""));
      }
    } else {
      body.setText(String(replyText || ""));
    }

    const actions = bubble.createDiv({ cls: "ao-msg-actions" });
    const copyBtn = actions.createEl("button", { type: "button", cls: "ao-mini-btn", text: "Copy" });
    setObsTip(copyBtn, "Copy reply Markdown to clipboard");
    copyBtn.addEventListener("click", async () => {
      const ok = await copyTextInHostWindow(copyBtn, replyText);
      showWindowAwareNotice(getAoDoc(copyBtn), ok ? "Copied reply." : "Clipboard unavailable.");
    });

    const insBtn = actions.createEl("button", { type: "button", cls: "ao-mini-btn", text: "Insert" });
    setObsTip(insBtn, "Insert reply at active editor cursor");
    insBtn.addEventListener("click", () => {
      const ed = this.app.workspace.activeEditor && this.app.workspace.activeEditor.editor;
      if (ed) {
        ed.replaceSelection(replyText);
        new Notice("Inserted reply at cursor.");
      } else {
        new Notice("Open a Markdown note first.");
      }
    });

    const appendBtn = actions.createEl("button", { type: "button", cls: "ao-mini-btn", text: "Append" });
    setObsTip(appendBtn, "Append reply to the active Markdown note (guarded)");
    appendBtn.addEventListener("click", async () => {
      const f = this.app.workspace.getActiveFile();
      if (!f) {
        new Notice("Open a Markdown note first.");
        return;
      }
      if (OrganonCore.isPathProtected(f.path, this.plugin.settings.protectedFolders)) {
        new Notice("Blocked: " + f.path + " is inside a Protected Folder.");
        return;
      }
      const cur = await this.app.vault.read(f);
      await this.app.vault.modify(f, cur.replace(/\s+$/, "") + "\n\n" + replyText + "\n");
      new Notice("Appended to " + f.basename);
    });

    const readBtn = actions.createEl("button", { type: "button", cls: "ao-mini-btn", text: "🔊" });
    setObsTip(readBtn, "Read reply aloud");
    readBtn.addEventListener("click", () => {
      this.plugin.pronunciation.playWord(String(replyText || "").slice(0, 180), readBtn);
    });

    if (this.plugin.hasCitationProvenance()) {
      const auditBtn = actions.createEl("button", { type: "button", cls: "ao-mini-btn ao-mini-accent", text: "Audit Claims" });
      setObsTip(auditBtn, "Open Citation Provenance to verify attributed claims");
      auditBtn.addEventListener("click", () => this.plugin.openCitationProvenanceAudit());
    }

    const parsedActions = OrganonCore.extractOrganonActions(replyText);
    for (const act of parsedActions) this.renderActionDiffCard(bubble, act);

    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
    return bubble;
  }

  async renderActionDiffCard(parent, act) {
    const card = parent.createDiv({ cls: "ao-diff-card" });
    const head = card.createDiv({ cls: "ao-diff-head" });
    head.createSpan({ cls: "ao-diff-action", text: act.action.toUpperCase() });
    head.createEl("code", { cls: "ao-diff-path", text: act.path || "(active cursor)" });

    if (act.action === "invalid") {
      card.createDiv({ cls: "ao-diff-blocked", text: "Malformed organon-action JSON: " + (act.error || "invalid") });
      return;
    }

    const activeFile = act.action === "insert-cursor"
      ? ((this.app.workspace.activeEditor && this.app.workspace.activeEditor.file) || this.app.workspace.getActiveFile())
      : null;
    const isBlocked = act.action === "insert-cursor"
      ? Boolean(activeFile && activeFile.path && (!OrganonCore.isPathSafe(activeFile.path) || OrganonCore.isPathProtected(activeFile.path, this.plugin.settings.protectedFolders)))
      : (!OrganonCore.isPathSafe(act.path || "") || OrganonCore.isPathProtected(act.path, this.plugin.settings.protectedFolders));
    const existingFile = act.path ? this.app.vault.getAbstractFileByPath(normalizePath(act.path)) : null;
    const beforeText = existingFile instanceof TFile ? await this.app.vault.read(existingFile) : "";
    const evalRes = OrganonCore.applyWriteActionToText(beforeText, act, {
      protectedFolders: this.plugin.settings.protectedFolders,
    });
    const knownNotes = this.plugin.getVaultNoteIndex();
    const ghostAudit = BlueprintCore.auditGhostLinks(act.content, knownNotes);

    const badges = card.createDiv({ cls: "ao-diff-badges" });
    if (isBlocked) badges.createSpan({ cls: "ao-meta-pill is-danger", text: "Protected Folder Blocked" });
    else if (!evalRes.ok) badges.createSpan({ cls: "ao-meta-pill is-warn", text: evalRes.error });
    else if (evalRes.diff) badges.createSpan({ cls: "ao-meta-pill is-ok", text: "+" + evalRes.diff.added + " / -" + evalRes.diff.removed });

    if (ghostAudit.ghostLinks.length > 0) {
      badges.createSpan({
        cls: "ao-meta-pill is-warn",
        text: ghostAudit.ghostLinks.length + " ghost link(s): " + ghostAudit.ghostLinks.slice(0, 3).join(", "),
      });
    } else if (ghostAudit.totalLinks > 0) {
      badges.createSpan({ cls: "ao-meta-pill is-ok", text: ghostAudit.totalLinks + " link(s) verified" });
    }

    const summary = card.createDiv({ cls: "ao-diff-summary", text: act.summary || "" });
    if (!act.summary) summary.addClass("is-hidden");

    const pre = card.createDiv({ cls: "ao-diff-lines" });
    for (const dl of ((evalRes.diff && evalRes.diff.lines) || []).slice(0, 40)) {
      const row = pre.createDiv({ cls: "ao-diff-line is-" + dl.type });
      row.setText((dl.type === "add" ? "+" : dl.type === "del" ? "-" : " ") + " " + dl.text);
    }

    const foot = card.createDiv({ cls: "ao-diff-foot" });
    let stripGhosts = false;
    if (ghostAudit.ghostLinks.length > 0) {
      const ghostCbLabel = foot.createEl("label", { cls: "ao-diff-toggle" });
      const ghostCb = ghostCbLabel.createEl("input", { type: "checkbox" });
      ghostCb.checked = true;
      stripGhosts = true;
      ghostCb.addEventListener("change", () => { stripGhosts = ghostCb.checked; });
      ghostCbLabel.createSpan({ text: "Strip ghost links" });
    }

    const applyBtn = foot.createEl("button", {
      type: "button",
      cls: "ao-btn ao-btn-sm ao-btn-primary",
      text: isBlocked ? "Blocked by Guard" : "Apply Patch",
    });
    applyBtn.disabled = Boolean(isBlocked || !evalRes.ok);
    applyBtn.addEventListener("click", async () => {
      const finalAct = Object.assign({}, act, { content: stripGhosts ? ghostAudit.cleanedMarkdown : act.content });
      await this.plugin.executeWriteAction(finalAct);
      applyBtn.disabled = true;
      applyBtn.setText("Applied");
    });
  }

  async scrubForIrbIfExternal(text, providerId) {
    const raw = String(text == null ? "" : text);
    const pid = String(providerId || "").trim().toLowerCase();
    const isLoopbackUrl = (urlStr) => {
      const s = String(urlStr || "").trim();
      if (!s) return false;
      try {
        const u = new URL(s);
        if (u.protocol !== "http:" && u.protocol !== "https:") return false;
        const host = String(u.hostname || "").toLowerCase();
        return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
      } catch (_) {
        return false;
      }
    };
    // Only Ollama and LM Studio pointed at strict loopback hosts are local; remote endpoints & all cli-* runners are external (B2-W2-FA-19).
    const configuredBaseUrl =
      this.plugin && typeof this.plugin.getBaseUrlForProvider === "function"
        ? String(this.plugin.getBaseUrlForProvider(pid) || "").trim()
        : "";
    const effectiveBaseUrl =
      configuredBaseUrl ||
      (typeof OrganonCore.getProviderPreset === "function" && OrganonCore.getProviderPreset(pid)?.baseURL) ||
      "";
    if ((pid === "ollama" || pid === "lmstudio") && isLoopbackUrl(effectiveBaseUrl)) {
      return { text: raw, scrubbed: false, replacements: 0 };
    }
    let out = raw;
    let replacements = 0;

    // 1. Direct fail-closed vault read of _IRB_Key_Local_Only/pseudonyms.json via IrbShieldCore (with adapter.exists fallback)
    let rawJson = null;
    const irbFile =
      this.app && this.app.vault && typeof this.app.vault.getAbstractFileByPath === "function"
        ? this.app.vault.getAbstractFileByPath(IrbShieldCore.IRB_KEY_PATH)
        : null;
    if (irbFile && (irbFile instanceof TFile || typeof irbFile.path === "string")) {
      try {
        rawJson = await this.app.vault.read(irbFile);
      } catch (err) {
        throw new Error(
          "IRB Pseudonym Shield fail-closed: " +
            IrbShieldCore.IRB_KEY_PATH +
            " exists but could not be read (" +
            (err && err.message ? err.message : String(err)) +
            "). External AI egress blocked to protect participant confidentiality."
        );
      }
    } else if (
      this.app &&
      this.app.vault &&
      this.app.vault.adapter &&
      typeof this.app.vault.adapter.exists === "function" &&
      typeof this.app.vault.adapter.read === "function"
    ) {
      let exists = false;
      try { exists = Boolean(await this.app.vault.adapter.exists(IrbShieldCore.IRB_KEY_PATH)); } catch (_) { exists = false; }
      if (exists) {
        try {
          rawJson = await this.app.vault.adapter.read(IrbShieldCore.IRB_KEY_PATH);
        } catch (err) {
          throw new Error(
            "IRB Pseudonym Shield fail-closed: " +
              IrbShieldCore.IRB_KEY_PATH +
              " exists but could not be read (" +
              (err && err.message ? err.message : String(err)) +
              "). External AI egress blocked to protect participant confidentiality."
          );
        }
      }
    }
    if (rawJson !== null) {
      let parsed;
      try {
        parsed = JSON.parse(rawJson);
      } catch (err) {
        throw new Error(
          "IRB Pseudonym Shield fail-closed: " +
            IrbShieldCore.IRB_KEY_PATH +
            " exists but could not be parsed (" +
            (err && err.message ? err.message : String(err)) +
            "). External AI egress blocked to protect participant confidentiality."
        );
      }
      if (
        !parsed ||
        typeof parsed !== "object" ||
        Array.isArray(parsed) ||
        (parsed.entries !== undefined && !Array.isArray(parsed.entries)) ||
        (parsed.participants !== undefined && !Array.isArray(parsed.participants)) ||
        (parsed.pseudonyms !== undefined && !Array.isArray(parsed.pseudonyms))
      ) {
        throw new Error(
          "IRB Pseudonym Shield fail-closed: " +
            IrbShieldCore.IRB_KEY_PATH +
            " is malformed. External AI egress blocked to protect participant confidentiality."
        );
      }
      const st = IrbShieldCore.normalizePseudonymStore(parsed);
      if (st.enabled && st.entries.length > 0 && out) {
        const sc = IrbShieldCore.scrubTextWithShield(out, st);
        if (sc && typeof sc.text === "string") {
          out = sc.text;
          replacements += Math.max(0, Number(sc.replacements) || 0);
        }
      }
    }

    // 2. Also apply live Qualitative Studio registry scrubber if armed in memory
    try {
      const g = typeof window !== "undefined" ? window : globalThis;
      const reg = g && g.__researcherSuiteRegistry;
      if (reg && typeof reg.scrubIrbText === "function" && out) {
        const res = reg.scrubIrbText(out);
        if (typeof res === "string") {
          if (res !== out) replacements++;
          out = res;
        } else if (res && typeof res === "object" && typeof res.text === "string") {
          out = res.text;
          replacements += Math.max(0, Number(res.replacements) || 0);
        }
      }
    } catch (regErr) {
      if (regErr && /IRB.*fail-closed|confidentiality/i.test(String(regErr.message || regErr))) {
        throw regErr;
      }
    }

    return { text: out, scrubbed: replacements > 0, replacements };
  }

  async scrubComposedForIrbIfExternal(composed, providerId) {
    const src = composed && typeof composed === "object" ? composed : { systemPrompt: "", userPrompt: String(composed || ""), fullPrompt: String(composed || "") };
    const sysRes = await this.scrubForIrbIfExternal(src.systemPrompt || "", providerId);
    const usrRes = await this.scrubForIrbIfExternal(src.userPrompt || "", providerId);
    const fullRes = await this.scrubForIrbIfExternal(src.fullPrompt || "", providerId);
    return Object.assign({}, src, {
      systemPrompt: sysRes.text,
      userPrompt: usrRes.text,
      fullPrompt: fullRes.text,
      irbReplacements: sysRes.replacements + usrRes.replacements + fullRes.replacements,
    });
  }

  async executeSingleModelTurn(target, composed, statusBubble) {
    const safeComposed = await this.scrubComposedForIrbIfExternal(composed, target.providerId);
    const preset = OrganonCore.getProviderPreset(target.providerId);
    if (preset.kind === "cli") {
      const cliRes = await this.runCliRequest(target, safeComposed.fullPrompt, statusBubble);
      if (!cliRes.ok) throw new Error(cliRes.error || "CLI execution failed.");
      this.hasCliSession = true;
      return { text: cliRes.text, usage: null };
    }
    const apiKey = this.plugin.getApiKeyForProvider(target.providerId);
    const baseURL = this.plugin.getBaseUrlForProvider(target.providerId);
    const messages = await this.buildApiMessages(safeComposed.userPrompt, target.providerId);
    const reqSpec = OrganonCore.buildProviderHttpRequest({
      providerId: target.providerId,
      model: target.model,
      baseURL,
      apiKey,
      systemPrompt: safeComposed.systemPrompt,
      messages,
      temperature: Number(this.plugin.settings.temperature),
      maxTokens: Number(this.plugin.settings.maxTokens),
    });
    const httpRes = await requestUrl({
      url: reqSpec.url,
      method: reqSpec.method,
      headers: reqSpec.headers,
      body: JSON.stringify(reqSpec.body),
      throw: false,
    });
    const parsed = OrganonCore.parseProviderHttpResponse(
      target.providerId,
      httpRes.status,
      httpRes.json,
      httpRes.text
    );
    if (!parsed.ok) throw new Error(parsed.error || "Provider returned an error.");
    return { text: parsed.text, usage: parsed.usage };
  }

  async sendPrompt() {
    if (this.isRunning) {
      new Notice("A request is already running.");
      return;
    }
    const rawPrompt = this.textarea.value.trim();
    if (!rawPrompt) return;

    this.closeCommandPalette();
    const rc = this.getRoutingContext(rawPrompt);
    const target = OrganonCore.resolveExecutionTarget(Object.assign({
      tier: this.tier,
      activeProvider: this.providerId,
      activeModel: this.model,
      blueprint: this.activeBlueprint,
      settings: this.plugin.settings,
    }, rc));
    const preset = OrganonCore.getProviderPreset(target.providerId);

    if (this.turnHistory.length === 0) this.threadTitle = rawPrompt.slice(0, 48).replace(/\s+/g, " ");

    if (this.isDemoMode) {
      this.textarea.value = "";
      this.updateTokenEstimate();
      this.appendUserBubble(rawPrompt);
      const statusBubble = this.messagesEl.createDiv({ cls: "ao-msg ao-msg-status" });
      statusBubble.setText("🧪 Demo Mode · simulating offline grounded reply ($0.00 · no network call)…");
      this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
      this.isRunning = true;
      this.sendBtn.disabled = true;
      try {
        await new Promise((r) => this.scheduleUiTimer(r, 260));
        const reply = OrganonCore.buildDemoInteractiveReply(rawPrompt);
        statusBubble.remove();
        this.appendAssistantBubble(reply.content, reply.providerId, reply.model, {
          usage: reply.usage,
          planText: reply.planText || "",
          planLabel: reply.planLabel || "",
        });
        this.turnHistory.push({
          providerId: reply.providerId,
          model: reply.model,
          prompt: rawPrompt,
          reply: reply.content,
          timestamp: reply.timestamp || "",
        });
      } finally {
        this.isRunning = false;
        this.sendBtn.disabled = false;
      }
      return;
    }

    this.textarea.value = "";
    this.appendUserBubble(rawPrompt);

    const statusBubble = this.messagesEl.createDiv({ cls: "ao-msg ao-msg-status" });
    statusBubble.setText(
      this.orchestrateMode
        ? "Phase 1/2 · Frontier planning…"
        : preset.shortLabel + (target.model ? " · " + target.model : "") + " · running…"
    );
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;

    this.isRunning = true;
    this.sendBtn.disabled = true;
    this.stopBtn.disabled = false;
    this.stopBtn.removeClass("is-hidden");

    try {
      if (this.orchestrateMode) {
        const planTarget = OrganonCore.resolveExecutionTarget({ tier: "frontier", settings: this.plugin.settings });
        const execTarget = OrganonCore.resolveExecutionTarget({ tier: "fast", settings: this.plugin.settings });
        const pPreset = OrganonCore.getProviderPreset(planTarget.providerId);
        const ePreset = OrganonCore.getProviderPreset(execTarget.providerId);
        statusBubble.setText("Phase 1/2 · " + pPreset.shortLabel + " (" + planTarget.model + ") planning…");
        const planPrompt = OrganonCore.buildOrchestratorPlanPrompt({ prompt: rawPrompt, mode: this.mode });
        const planComposed = await this.buildRuntimePrompt(planPrompt, planTarget.providerId);
        const planOut = await this.executeSingleModelTurn(planTarget, planComposed, statusBubble);
        if (!this.isRunning) return;

        statusBubble.setText("Phase 2/2 · " + ePreset.shortLabel + " (" + execTarget.model + ") executing…");
        const execPrompt = OrganonCore.buildOrchestratorExecutePrompt({ prompt: rawPrompt, planText: planOut.text });
        const execComposed = await this.buildRuntimePrompt(execPrompt, execTarget.providerId);
        const execOut = await this.executeSingleModelTurn(execTarget, execComposed, statusBubble);

        statusBubble.remove();
        this.appendAssistantBubble(execOut.text, execTarget.providerId, execTarget.model + " (2-Phase)", {
          usage: execOut.usage,
          planText: planOut.text,
          planLabel: "Phase 1 Plan · " + pPreset.shortLabel + " (" + planTarget.model + ")",
        });
        const historyProviderId =
          execTarget.providerId !== "ollama" && execTarget.providerId !== "lmstudio"
            ? execTarget.providerId
            : planTarget.providerId;
        const storedPrompt = (await this.scrubForIrbIfExternal(rawPrompt, historyProviderId)).text;
        this.turnHistory.push({
          providerId: execTarget.providerId,
          model: execTarget.model,
          prompt: storedPrompt,
          reply: execOut.text,
          timestamp: new Date().toISOString(),
        });
      } else {
        const composed = await this.buildRuntimePrompt(rawPrompt, target.providerId);
        const out = await this.executeSingleModelTurn(target, composed, statusBubble);
        statusBubble.remove();
        const labelModel = target.tier === "auto"
          ? target.model + " (Auto → " + target.resolvedTier + (target.reason ? ": " + target.reason : "") + ")"
          : target.model;
        this.appendAssistantBubble(out.text, target.providerId, labelModel, { usage: out.usage });
        const storedPrompt = (await this.scrubForIrbIfExternal(rawPrompt, target.providerId)).text;
        this.turnHistory.push({
          providerId: target.providerId,
          model: target.model,
          prompt: storedPrompt,
          reply: out.text,
          timestamp: new Date().toISOString(),
        });
      }
    } catch (err) {
      statusBubble.addClass("is-error");
      statusBubble.setText("Error (" + preset.shortLabel + "): " + (err && err.message ? err.message : String(err)));
    } finally {
      this.isRunning = false;
      this.sendBtn.disabled = false;
      if (this.stopBtn) {
        this.stopBtn.disabled = true;
        this.stopBtn.addClass("is-hidden");
      }
      this.activeProc = null;
      this.updateTokenEstimate();
    }
  }

  async buildApiMessages(currentUserPrompt, providerId) {
    const msgs = [];
    for (const t of this.turnHistory.slice(-8)) {
      const uRes = await this.scrubForIrbIfExternal(t.prompt, providerId);
      const aRes = await this.scrubForIrbIfExternal(t.reply, providerId);
      msgs.push({ role: "user", content: uRes.text });
      msgs.push({ role: "assistant", content: aRes.text });
    }
    const curRes = await this.scrubForIrbIfExternal(currentUserPrompt, providerId);
    msgs.push({ role: "user", content: curRes.text });
    return msgs;
  }

  async buildRuntimePrompt(rawPrompt, providerId) {
    const readCachedOrDirect = async (file) => {
      if (typeof this.app.vault.cachedRead === "function") {
        return await this.app.vault.cachedRead(file);
      }
      return await this.app.vault.read(file);
    };
    let agentsMd = "";
    if (this.plugin.settings.injectAgentsMd) {
      const af = this.app.vault.getAbstractFileByPath("AGENTS.md");
      if (af instanceof TFile) {
        try { agentsMd = await readCachedOrDirect(af); } catch (_err) {}
      }
    }

    const isBlockedIrbVaultPath = (p) =>
      /(?:^|\/)_IRB_Key_Local_Only(?:\/|$)|pseudonyms\.json$/i.test(String(p || "").replace(/\\/g, "/"));
    let activeNotePath = "";
    let activeNoteSelection = "";
    let activeNoteExcerpt = "";
    if (this.includeActiveNote) {
      const f = this.app.workspace.getActiveFile();
      if (f instanceof TFile && !isBlockedIrbVaultPath(f.path)) {
        activeNotePath = f.path;
        const ed = this.app.workspace.activeEditor && this.app.workspace.activeEditor.editor;
        const sel = ed && typeof ed.getSelection === "function" ? String(ed.getSelection() || "").trim() : "";
        if (sel) activeNoteSelection = sel;
        else {
          try { activeNoteExcerpt = (await readCachedOrDirect(f)).slice(0, 6000); } catch (_err) {}
        }
      }
    }

    const mentionPayloads = [];
    for (const mf of this.mentions) {
      if (mf instanceof TFile && !isBlockedIrbVaultPath(mf.path)) {
        try { mentionPayloads.push({ path: mf.path, content: await readCachedOrDirect(mf) }); } catch (_err) {}
      }
    }

    const detail = this.plugin.getPassiveSuiteDetail();
    const selObjectives = detail.objectiveItems.filter((o) => !this.excludedObjectiveIds.has(o.id)).map((o) => o.title).join("; ");
    const selPalette = detail.paletteSlots.filter((s) => !this.excludedPaletteKeys.has(s.key)).map((s) => s.label + (s.hex ? " (" + s.hex + ")" : "")).join(", ");

    let doctorSnapshot = null;
    if (this.includeSuiteHealth) {
      doctorSnapshot = this._customDoctorSnapshot || collectLiveSuiteSnapshot(this.app, this.plugin, {}).snapshot;
    }

    return OrganonCore.buildComposedPrompt({
      providerId,
      mode: this.mode,
      agentsMd,
      protectedFolders: this.plugin.settings.protectedFolders,
      history: this.turnHistory,
      suiteContext: {
        zoteroItem: this.includeZotero ? detail.zoteroItem : "",
        objectives: selObjectives,
        palette: selPalette,
        doctorSnapshot,
      },
      activeNotePath,
      activeNoteSelection,
      activeNoteExcerpt,
      mentions: mentionPayloads,
      prompt: rawPrompt,
    });
  }

  runCliRequest(target, fullPrompt, statusBubble) {
    return new Promise((resolve) => {
      const nodeRequire = getNodeRequire();
      if (!nodeRequire) {
        resolve({ ok: false, error: "Desktop CLI runners require Obsidian Desktop." });
        return;
      }
      const binMap = {
        "cli-agy": this.plugin.settings.cliAgyBinary || "agy",
        "cli-claude": this.plugin.settings.cliClaudeBinary || "claude",
        "cli-gemini": this.plugin.settings.cliGeminiBinary || "gemini",
        "cli-codex": this.plugin.settings.cliCodexBinary || "codex",
        "cli-custom": this.plugin.settings.cliCustomBinary || "",
      };
      let spec;
      try {
        spec = OrganonCore.buildCliSpawnSpec({
          providerId: target.providerId,
          model: target.model,
          mode: this.mode,
          prompt: fullPrompt,
          resumeSession: this.hasCliSession,
          useFlatpakHost: Boolean(this.plugin.settings.useFlatpakHost),
          binaryPath: binMap[target.providerId],
          customArgsTemplate: this.plugin.settings.cliCustomArgs,
          apiKey: this.plugin.getApiKeyForProvider(target.providerId),
        });
      } catch (err) {
        resolve({ ok: false, error: err && err.message ? err.message : String(err) });
        return;
      }

      let out = "";
      let errBuf = "";
      let envFd = null;
      let envTmpDir = "";
      let envTmpFile = "";
      let fsMod = null;
      let cleanedUp = false;
      const cleanupEnvFd = () => {
        if (cleanedUp) return;
        cleanedUp = true;
        if (fsMod) {
          if (envFd !== null) {
            try { fsMod.closeSync(envFd); } catch (_err) {}
            envFd = null;
          }
          if (envTmpFile) {
            try { fsMod.unlinkSync(envTmpFile); } catch (_err) {}
            envTmpFile = "";
          }
          if (envTmpDir) {
            try {
              if (typeof fsMod.rmSync === "function") fsMod.rmSync(envTmpDir, { recursive: true, force: true });
              else fsMod.rmdirSync(envTmpDir);
            } catch (_err) {}
            envTmpDir = "";
          }
        }
      };

      try {
        const cp = nodeRequire("child_process");
        const baseEnv = buildDesktopCliEnv(nodeRequire, spec, target.providerId);
        const cwd = (this.app.vault.adapter && this.app.vault.adapter.basePath) || undefined;
        let spawnArgs = Array.isArray(spec.args) ? spec.args.slice() : [];
        const spawnOpts = { cwd, env: baseEnv };

        if (spec.isFlatpakWrapped && spec.requiresEnvFd && spec.flatpakEnvPatch) {
          fsMod = nodeRequire("fs");
          const osMod = nodeRequire("os");
          const pathMod = nodeRequire("path");
          envTmpDir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), "aporia-envfd-"));
          try { fsMod.chmodSync(envTmpDir, 0o700); } catch (_err) {}
          envTmpFile = pathMod.join(envTmpDir, "env");
          const secretKeys = Array.isArray(spec.flatpakSecretEnvKeys) && spec.flatpakSecretEnvKeys.length
            ? spec.flatpakSecretEnvKeys
            : Object.keys(spec.flatpakEnvPatch);
          const payload = secretKeys
            .filter((k) => spec.flatpakEnvPatch[k] !== undefined)
            .map((k) => String(k).replace(/\0/g, "") + "=" + String(spec.flatpakEnvPatch[k]).replace(/\0/g, "") + "\0")
            .join("");
          fsMod.writeFileSync(envTmpFile, payload, { encoding: "utf8", mode: 0o600 });
          envFd = fsMod.openSync(envTmpFile, "r");
          const hostIdx = spawnArgs.indexOf("--host");
          if (hostIdx !== -1) {
            spawnArgs.splice(hostIdx + 1, 0, "--env-fd=3");
          } else {
            spawnArgs.unshift("--env-fd=3");
          }
          spawnOpts.stdio = ["pipe", "pipe", "pipe", envFd];
        }

        const proc = cp.spawn(spec.bin, spawnArgs, spawnOpts);
        this.activeProc = proc;
        proc.stdout.on("data", (chunk) => {
          out += chunk.toString();
          const disp = target.providerId === "cli-gemini"
            ? OrganonCore.cleanGeminiCliNoise(out)
            : OrganonCore.stripAnsi(out);
          statusBubble.setText(disp.slice(-1600) || "Running CLI…");
        });
        proc.stderr.on("data", (chunk) => { errBuf += chunk.toString(); });
        proc.on("error", (err) => {
          cleanupEnvFd();
          resolve({ ok: false, error: err && err.message ? err.message : String(err) });
        });
        proc.on("close", (code) => {
          cleanupEnvFd();
          const text = target.providerId === "cli-gemini"
            ? OrganonCore.cleanGeminiCliNoise(out)
            : OrganonCore.stripAnsi(out).trim();
          if (code === 0 && text) resolve({ ok: true, text });
          else resolve({ ok: false, error: (OrganonCore.stripAnsi(errBuf) || text || ("Exit code " + code)).slice(0, 320) });
        });
      } catch (err) {
        cleanupEnvFd();
        resolve({ ok: false, error: err && err.message ? err.message : String(err) });
      }
    });
  }

  stopActiveRun() {
    if (this.activeProc) {
      try { this.activeProc.kill("SIGTERM"); } catch (_err) {}
      this.activeProc = null;
    }
    this.isRunning = false;
    if (this.sendBtn) this.sendBtn.disabled = false;
    if (this.stopBtn) {
      this.stopBtn.disabled = true;
      this.stopBtn.addClass("is-hidden");
    }
  }

  previewMockReply(markdown, labelProviderId, labelModel) {
    return this.appendAssistantBubble(markdown, labelProviderId || this.providerId, labelModel || this.model);
  }
}

class OrganonSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  renderTab() {
    this.display();
  }

  getElementForDefinition(def) {
    if (!def || !this.containerEl) return null;
    if (def.id) {
      const safeId = String(def.id).replace(/["\\]/g, "\\$&");
      const byId = this.containerEl.querySelector(`.setting-item[data-setting-id="${safeId}"]`);
      if (byId) return byId;
    }
    const want = String(def.name || "").trim().toLowerCase();
    if (!want) return null;
    const items = Array.from(this.containerEl.querySelectorAll(".setting-item"));
    let partial = null;
    for (const item of items) {
      const nameEl = item.querySelector(".setting-item-name");
      const txt = String((nameEl && nameEl.textContent) || "").trim().toLowerCase();
      if (!txt) continue;
      if (txt === want) return item;
      if (!partial && (txt.includes(want) || want.includes(txt))) partial = item;
    }
    return partial;
  }

  getSettingDefinitions() {
    return [
      { id: "defaultTier", name: "Default routing tier", type: "select" },
      { id: "fastProvider", name: "Fast tier provider", type: "select" },
      { id: "frontierProvider", name: "Frontier tier provider", type: "select" },
      { id: "ollamaBaseURL", name: "Ollama base URL", type: "text" },
      { id: "useSharedSuiteKeys", name: "Read-only fallback to Taxonomy Triage keys", type: "toggle" },
      { id: "protectedFolders", name: "Protected read-only folders", type: "textarea" },
      { id: "threadsFolder", name: "Threads archive folder", type: "text" },
      { id: "pronunciationEnabled", name: "Enable pronunciation buttons & cursor command", type: "toggle" },
    ];
  }

  display() {
    const { containerEl } = this;
    const doc = containerEl.ownerDocument;
    const theme = getUiTheme(doc);
    containerEl.empty();

    const uhead = renderUnifiedHeader(containerEl, this.app, {
      variant: "modal",
      extraClass: "ao-settings-brand",
      tone: "organon",
      stageId: "l5-ai",
      bentoSvg: renderOrganonLogoBentoSVG(theme),
      title: "Atelier Organon",
      subtitle: "Multi-model workbench, CLI agent router, Blueprint Studio & pronunciation reader",
      rightClass: "ao-studio-head-actions",
    });
    const brandRight = uhead.rightEl;
    if (typeof appendBetaBadge === "function") {
      appendBetaBadge(brandRight, this.app, {
        sourcePluginId: "atelier-organon",
        sourcePluginName: "Atelier Organon Settings",
      });
    }
    appendSuiteDoctorButton(brandRight, this.app, {
      compact: true,
      sourcePluginId: "atelier-organon",
      sourcePluginName: "Atelier Organon Settings",
    });
    const guideBtn = brandRight.createEl("button", { type: "button", cls: "aa-guide-icon-btn is-compact" });
    guideBtn.setAttribute("aria-label", "Open Atelier Organon 60-second quick guide");
    setObsTip(guideBtn, "Open Atelier Organon 60-second quick guide");
    mountGuideQuestionIcon(guideBtn, 13);
    guideBtn.addEventListener("click", () => this.plugin.openQuickGuideModal(guideBtn));
    const seal = brandRight.createEl("button", { type: "button", cls: "ao-modal-seal ao-seal-btn" });
    setObsTip(seal, "Aporia Atelier — Open Interactive Research Pipeline Guide");
    mountSvg(seal, renderAporiaAtelierEmblemSVG(theme, 24));
    seal.addEventListener("click", () => openPipelineGuideModal(this.app, "l5-ai", seal));

    const tagSetting = (setting, id) => {
      if (id && setting && setting.settingEl && setting.settingEl.dataset) {
        setting.settingEl.dataset.settingId = id;
      }
      return setting;
    };

    new Setting(containerEl).setName("API Keys (Obsidian SecretStorage)").setHeading();
    tagSetting(new Setting(containerEl), "useSharedSuiteKeys")
      .setName("Read-only fallback to Taxonomy Triage keys")
      .setDesc("If an Atelier Organon key is empty, optionally read the matching shared SecretStorage key without modifying it.")
      .addToggle((t) =>
        t.setValue(this.plugin.settings.useSharedSuiteKeys !== false).onChange(async (v) => {
          this.plugin.settings.useSharedSuiteKeys = v;
          await this.plugin.saveSettings();
        })
      );

    for (const p of OrganonCore.PROVIDER_LIST) {
      if (p.kind !== "http" || !p.secretId) continue;
      const existingOwn = this.plugin.getOwnSecret(p.secretId);
      const existingShared = !existingOwn && p.sharedFallbackSecretId && this.plugin.settings.useSharedSuiteKeys
        ? this.plugin.getOwnSecret(p.sharedFallbackSecretId)
        : "";
      tagSetting(new Setting(containerEl), "apiKey-" + p.id)
        .setName(p.label + " key")
        .setDesc(
          existingOwn
            ? "Stored in SecretStorage (" + p.secretId + ")."
            : existingShared
            ? "Using shared read-only key from Taxonomy Triage (" + p.sharedFallbackSecretId + ")."
            : "Stored securely inside Obsidian SecretStorage (" + p.secretId + ")."
        )
        .addText((t) => {
          t.inputEl.type = "password";
          t.setPlaceholder(existingOwn || existingShared ? "•••••••• (configured)" : "Enter API key");
          t.onChange(async (val) => {
            await this.plugin.setOwnSecret(p.secretId, val.trim());
          });
        });
    }

    new Setting(containerEl).setName("Suite Doctor & GitHub Issue Reporter").setHeading();
    const existingGhPat = this.plugin.getOwnSecret(GITHUB_PAT_SECRET_ID);
    tagSetting(new Setting(containerEl), "githubPat")
      .setName("GitHub Personal Access Token (Optional)")
      .setDesc(
        existingGhPat
          ? "Configured in SecretStorage (" + GITHUB_PAT_SECRET_ID + "). Enables optional direct in-app GitHub issue submission."
          : "Optional — Organon Doctor's GitHub Issue Reporter works with zero login by opening a pre-filled browser tab. Add a fine-grained 'Issues: Read & Write' PAT only if you want 1-click direct in-app submission."
      )
      .addText((t) => {
        t.inputEl.type = "password";
        t.setPlaceholder(existingGhPat ? "•••••••• (configured)" : "Optional github_pat_…");
        t.onChange(async (val) => {
          await this.plugin.setOwnSecret(GITHUB_PAT_SECRET_ID, val.trim());
        });
      });

    new Setting(containerEl).setName("Dual-Tier Routing").setHeading();
    replaceSettingDropdownWithAvionicsSelect(
      tagSetting(new Setting(containerEl), "defaultTier")
        .setName("Default routing tier")
        .setDesc("Auto inspects each prompt locally (zero extra API cost) to pick Fast or Frontier."),
      (d) =>
        d
          .addOptions({ active: "Active", auto: "Auto (Heuristic)", fast: "Fast", frontier: "Frontier" })
          .setValue(this.plugin.settings.defaultTier || "active")
          .onChange(async (v) => {
            this.plugin.settings.defaultTier = v;
            await this.plugin.saveSettings();
          }),
      { app: this.app }
    );
    tagSetting(new Setting(containerEl), "orchestrateTwoPhase")
      .setName("2-Phase Orchestrate by default")
      .setDesc("Frontier model writes a concise plan first, then Fast model executes the draft or diff card.")
      .addToggle((t) =>
        t.setValue(Boolean(this.plugin.settings.orchestrateTwoPhase)).onChange(async (v) => {
          this.plugin.settings.orchestrateTwoPhase = v;
          await this.plugin.saveSettings();
        })
      );
    const httpOpts = {};
    for (const p of OrganonCore.PROVIDER_LIST) httpOpts[p.id] = p.label;

    replaceSettingDropdownWithAvionicsSelect(
      tagSetting(new Setting(containerEl), "fastProvider").setName("Fast tier provider"),
      (d) =>
        d.addOptions(httpOpts).setValue(this.plugin.settings.fastProvider || "gemini").onChange(async (v) => {
          this.plugin.settings.fastProvider = v;
          await this.plugin.saveSettings();
        }),
      { app: this.app }
    );
    tagSetting(new Setting(containerEl), "fastModel")
      .setName("Fast tier model")
      .addText((t) =>
        t.setValue(this.plugin.settings.fastModel || "").onChange(async (v) => {
          this.plugin.settings.fastModel = v.trim();
          await this.plugin.saveSettings();
        })
      );
    replaceSettingDropdownWithAvionicsSelect(
      tagSetting(new Setting(containerEl), "frontierProvider").setName("Frontier tier provider"),
      (d) =>
        d.addOptions(httpOpts).setValue(this.plugin.settings.frontierProvider || "anthropic").onChange(async (v) => {
          this.plugin.settings.frontierProvider = v;
          await this.plugin.saveSettings();
        }),
      { app: this.app }
    );
    tagSetting(new Setting(containerEl), "frontierModel")
      .setName("Frontier tier model")
      .addText((t) =>
        t.setValue(this.plugin.settings.frontierModel || "").onChange(async (v) => {
          this.plugin.settings.frontierModel = v.trim();
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl).setName("Local & Custom Endpoints").setHeading();
    tagSetting(new Setting(containerEl), "ollamaBaseURL")
      .setName("Ollama base URL")
      .setDesc("OpenAI-compatible Ollama endpoint (default http://localhost:11434/v1).")
      .addText((t) =>
        t.setValue(this.plugin.settings.ollamaBaseURL || "http://localhost:11434/v1").onChange(async (v) => {
          this.plugin.settings.ollamaBaseURL = v.trim();
          await this.plugin.saveSettings();
        })
      )
      .addButton((b) =>
        b.setButtonText("Refresh Models").onClick(async () => {
          const view = this.plugin.getOpenView();
          if (view) await view.discoverOllamaModels();
          else new Notice("Open Atelier Organon workbench to refresh Ollama models.");
        })
      );

    tagSetting(new Setting(containerEl), "customBaseURL")
      .setName("Custom OpenAI-compatible URL")
      .addText((t) =>
        t.setValue(this.plugin.settings.customBaseURL || "").setPlaceholder("https://your-host/v1").onChange(async (v) => {
          this.plugin.settings.customBaseURL = v.trim();
          await this.plugin.saveSettings();
        })
      );
    tagSetting(new Setting(containerEl), "customModel")
      .setName("Custom model slug")
      .addText((t) =>
        t.setValue(this.plugin.settings.customModel || "").onChange(async (v) => {
          this.plugin.settings.customModel = v.trim();
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl).setName("Optional Desktop CLI Runners").setHeading();
    tagSetting(new Setting(containerEl), "enableCliProviders")
      .setName("Enable Desktop CLI providers")
      .setDesc("Allows routing turns to local agy, claude, gemini, codex, or custom CLI binaries (Desktop only).")
      .addToggle((t) =>
        t.setValue(Boolean(this.plugin.settings.enableCliProviders)).onChange(async (v) => {
          this.plugin.settings.enableCliProviders = v;
          await this.plugin.saveSettings();
        })
      );
    tagSetting(new Setting(containerEl), "useFlatpakHost")
      .setName("Wrap CLI calls with flatpak-spawn --host")
      .setDesc("Enable when Obsidian runs inside Flatpak on Linux.")
      .addToggle((t) =>
        t.setValue(Boolean(this.plugin.settings.useFlatpakHost)).onChange(async (v) => {
          this.plugin.settings.useFlatpakHost = v;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl).setName("Safety & Workspace Guardrails").setHeading();
    tagSetting(new Setting(containerEl), "injectAgentsMd")
      .setName("Inject workspace AGENTS.md rules")
      .addToggle((t) =>
        t.setValue(this.plugin.settings.injectAgentsMd !== false).onChange(async (v) => {
          this.plugin.settings.injectAgentsMd = v;
          await this.plugin.saveSettings();
        })
      );
    tagSetting(new Setting(containerEl), "protectedFolders")
      .setName("Protected read-only folders")
      .setDesc("Comma- or newline-separated folder paths that Diff-Before-Apply will refuse to modify.")
      .addTextArea((t) =>
        t.setValue(this.plugin.settings.protectedFolders || "").onChange(async (v) => {
          this.plugin.settings.protectedFolders = v;
          await this.plugin.saveSettings();
        })
      );
    tagSetting(new Setting(containerEl), "threadsFolder")
      .setName("Threads archive folder")
      .addText((t) =>
        t.setValue(this.plugin.settings.threadsFolder || "_Organon_Threads").onChange(async (v) => {
          this.plugin.settings.threadsFolder = v.trim() || "_Organon_Threads";
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl).setName("Click-to-Pronounce Reader").setHeading();
    tagSetting(new Setting(containerEl), "pronunciationEnabled")
      .setName("Enable pronunciation buttons & cursor command")
      .setDesc("Injects 🔊 buttons on matching notes in Reading View and Live Preview; uses Obsidian requestUrl + Web Speech fallback.")
      .addToggle((t) =>
        t.setValue(this.plugin.settings.pronunciationEnabled !== false).onChange(async (v) => {
          this.plugin.settings.pronunciationEnabled = v;
          await this.plugin.saveSettings();
        })
      );
    tagSetting(new Setting(containerEl), "pronunciationCssClasses")
      .setName("Match cssclasses")
      .setDesc("Comma-separated frontmatter cssclasses (default: vocab-page).")
      .addText((t) =>
        t.setValue(this.plugin.settings.pronunciationCssClasses || "vocab-page").onChange(async (v) => {
          this.plugin.settings.pronunciationCssClasses = v;
          await this.plugin.saveSettings();
        })
      );
    tagSetting(new Setting(containerEl), "pronunciationFolders")
      .setName("Match folders")
      .setDesc("Optional comma-separated folder prefixes (leave blank to match cssclasses only).")
      .addText((t) =>
        t.setValue(this.plugin.settings.pronunciationFolders || "").onChange(async (v) => {
          this.plugin.settings.pronunciationFolders = v;
          await this.plugin.saveSettings();
        })
      );
    replaceSettingDropdownWithAvionicsSelect(
      tagSetting(new Setting(containerEl), "pronunciationHeadingLevel").setName("Heading level"),
      (d) =>
        d
          .addOptions({ "2": "H2", "3": "H3", "4": "H4" })
          .setValue(String(this.plugin.settings.pronunciationHeadingLevel || 3))
          .onChange(async (v) => {
            this.plugin.settings.pronunciationHeadingLevel = Number(v) || 3;
            await this.plugin.saveSettings();
          }),
      { app: this.app }
    );
  }
}

class AtelierOrganonPlugin extends Plugin {
  async onload() {
    await this.loadSettings();
    if (typeof installSuiteMultiWindowMenuGuard === "function") {
      installSuiteMultiWindowMenuGuard(this.app, (this.manifest && this.manifest.id) || "atelier-organon");
    }
    this._cachedLegacyCommands = [];
    await this.refreshLegacyVaultCommands();
    this.pronunciation = new OrganonPronunciationEngine(this);
    this.pronunciation.install();

    this.registerView(VIEW_TYPE_ORGANON, (leaf) => new OrganonView(leaf, this));

    this.addRibbonIcon("compass", "Open Atelier Organon", () => {
      this.activateWorkbench();
    });

    this.addCommand({
      id: "open-workbench",
      name: "Open workbench",
      callback: () => this.activateWorkbench(),
    });

    this.addCommand({
      id: "open-blueprint-studio",
      name: "Open visual blueprint studio",
      callback: () => this.openBlueprintStudio(),
    });

    this.addCommand({
      id: "pronounce-selection-or-headword",
      name: "Pronounce selection or cursor headword",
      editorCallback: (editor) => {
        this.pronunciation.pronounceSelectionOrHeadword(editor);
      },
    });

    this.addCommand({
      id: "open-quick-guide",
      name: "Open 60-second quick guide",
      callback: () => this.openQuickGuideModal(),
    });

    this.addCommand({
      id: "open-suite-doctor",
      name: "Open Suite Doctor (F4 troubleshooter)",
      callback: () => {
        if (this._activeDoctorModal) {
          this._activeDoctorModal.close();
          this._activeDoctorModal = null;
        } else {
          const d = (typeof activeDocument !== "undefined" && activeDocument) || document;
          this.openSuiteDoctor({ targetDoc: d });
        }
      },
    });

    this.addCommand({
      id: "report-github-issue",
      name: "Report privacy-scrubbed bug, feature, or suggestion",
      callback: () => this.openGitHubIssueReporter({}),
    });

    this.addCommand({
      id: "snap-redacted-screenshot",
      name: "Snap privacy-blurred screenshot to capture cart",
      callback: () => void this.snapToDoctorCart({}),
    });

    this._suiteErrorRing = [];
    this._doctorCaptureCart = typeof getObsidianCaptureCartStore === "function"
      ? getObsidianCaptureCartStore(this.app).items
      : [];
    this._activeDoctorModal = null;
    this._boundF4Docs = new WeakSet();

    // SysPulse / Dolphin-style F4 capture-phase toggle across main window + popout windows (also works inside open modals)
    const bindDoctorF4OnDoc = (doc) => {
      if (!doc || this._boundF4Docs.has(doc)) return;
      this._boundF4Docs.add(doc);
      const onF4Capture = (ev) => {
        if (ev.key === "F4" && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !ev.shiftKey) {
          ev.preventDefault();
          ev.stopPropagation();
          if (this._activeDoctorModal) {
            this._activeDoctorModal.close();
            this._activeDoctorModal = null;
          } else {
            this.openSuiteDoctor({ targetDoc: doc });
          }
        }
      };
      this.registerDomEvent(doc, "keydown", onF4Capture, { capture: true });
    };
    bindDoctorF4OnDoc(document);
    if (this.app && this.app.workspace) {
      if (typeof this.app.workspace.iterateAllLeaves === "function") {
        this.app.workspace.iterateAllLeaves((leaf) => {
          const d = leaf && leaf.containerEl && leaf.containerEl.ownerDocument;
          if (d) bindDoctorF4OnDoc(d);
        });
      }
      if (typeof this.app.workspace.on === "function") {
        this.registerEvent(
          this.app.workspace.on("window-open", (win) => {
            const d = (win && win.doc) || (win && win.win && win.win.document);
            if (d) bindDoctorF4OnDoc(d);
          })
        );
      }
    }

    this.addSettingTab(new OrganonSettingTab(this.app, this));

    const reg = ensureSuiteRegistry();
    reg.registerPlugin({
      id: "atelier-organon",
      name: "Atelier Organon",
      layer: 5,
      version: this.manifest.version,
      getHealth: () => ({ ok: true, blueprints: this.getBlueprints().length, provider: this.settings.defaultProvider }),
      getAssetFolders: () => [this.settings.threadsFolder || "_Organon_Threads"],
      getChronicleLevelReport: (opts) => this.getChronicleLevelReport(opts),
      getActions: () => [
        { id: "open-workbench", label: "Open Workbench", run: () => this.activateWorkbench() },
        { id: "open-blueprint-studio", label: "Open Blueprint Studio", run: () => this.openBlueprintStudio() },
        { id: "open-suite-doctor", label: "Open Suite Doctor (F4)", run: () => this.openSuiteDoctor({}) },
      ],
      openWorkbench: (sourceEl) => this.activateWorkbench(sourceEl),
      activateView: (sourceEl) => this.activateWorkbench(sourceEl),
      openBlueprintStudio: (id, onLoad, sourceEl) => this.openBlueprintStudio(id, onLoad, sourceEl),
      openSuiteDoctor: (opts) => this.openSuiteDoctor(opts),
      openGitHubIssueReporter: (opts) => this.openGitHubIssueReporter(opts),
      snapToDoctorCart: (opts) => this.snapToDoctorCart(opts),
      captureBlurredSnapshot: (opts) => this.snapToDoctorCart(opts),
      getDoctorCartCount: () => (Array.isArray(this._doctorCaptureCart) ? this._doctorCaptureCart.length : 0),
      recordSuiteError: (pluginId, msg) => this.recordSuiteError(pluginId, msg),
      pronounce: (word) => this.pronunciation.playWord(word),
      getBlueprints: () => this.getBlueprints(),
    });
  }

  getSavedThreadPaths() {
    const folder = String((this.settings && this.settings.threadsFolder) || "_Organon_Threads").replace(/^\/+|\/+$/g, "");
    const prefix = folder + "/";
    const vault = this.app && this.app.vault;
    if (!vault || typeof vault.getMarkdownFiles !== "function") return [];
    return (vault.getMarkdownFiles() || [])
      .filter((f) => f && typeof f.path === "string" && f.path.startsWith(prefix))
      .map((f) => f.path);
  }

  getChronicleLevelReport(_opts) {
    const allBps = this.getBlueprints();
    const bpCount = Array.isArray(allBps) ? allBps.length : 0;
    const threadPaths = this.getSavedThreadPaths();
    const threadCount = threadPaths.length;
    const plugs = (this.app && this.app.plugins && this.app.plugins.plugins) || {};
    const vfs = Boolean(plugs["vault-fleet-sync"]);
    const hasActivity = bpCount > 0 || threadCount > 0 || Boolean(this._lastRunAt);
    return {
      levelCode: "L5",
      hasRun: hasActivity,
      runAt: hasActivity ? (this._lastRunAt || new Date().toISOString()) : "",
      pluginId: "atelier-organon",
      pluginName: "Atelier Organon & Vault Fleet",
      platform: "obsidian",
      headline: hasActivity
        ? `Organon active (${bpCount} blueprints${threadCount > 0 ? ` · ${threadCount} saved threads` : ""}) · Fleet Sync ${vfs ? "active (Chronicles isolated)" : "optional"}`
        : "No Atelier Organon synthesis run recorded yet",
      metrics: hasActivity
        ? {
            organonActive: true,
            activeBlueprints: bpCount,
            savedThreads: threadCount,
            fleetSyncActive: vfs,
          }
        : {},
      artifacts: threadPaths.slice(0, 25),
    };
  }

  stagePathsInShareKit(paths, opts) {
    const o = opts && typeof opts === "object" ? opts : {};
    const clean = (Array.isArray(paths) ? paths : []).map((p) => String(p || "").trim()).filter(Boolean);
    if (!clean.length) return false;
    const g = typeof window !== "undefined" ? window : globalThis;
    const reg = g && g.__researcherSuiteRegistry;
    if (reg && typeof reg.stageAssetsInShareKit === "function") {
      try {
        reg.stageAssetsInShareKit(clean, { openDrawer: o.openDrawer !== false });
        return true;
      } catch (_err) {}
    }
    if (typeof stageUniversalShareKitAssets === "function") {
      try {
        void stageUniversalShareKitAssets(this.app, clean, {
          openDrawer: o.openDrawer !== false,
          sourcePluginId: "atelier-organon",
          sourcePluginName: "Atelier Organon",
          stageId: "l5-ai",
        });
        return true;
      } catch (_err) {}
    }
    const msg = `Saved ${clean.join(", ")} in vault. Install or enable Taxonomy Triage (Command Center → Share & Diff) to bundle into a Colleague Share Kit (.zip).`;
    if (typeof showWindowAwareNotice === "function") {
      showWindowAwareNotice(getAoDoc(o.sourceEl), msg, 4200);
    } else {
      new Notice(msg);
    }
    return false;
  }

  async exportBlueprintPackToVault(blueprints, opts) {
    const o = opts && typeof opts === "object" ? opts : {};
    const list = Array.isArray(blueprints) ? blueprints : this.getBlueprints();
    let pack = BlueprintCore.exportBlueprintPack(list, { name: "Atelier Organon Blueprints" });
    if (o.stageInShareKit) {
      let directStore = null;
      let rawIrb = null;
      const irbFile = this.app && this.app.vault && typeof this.app.vault.getAbstractFileByPath === "function"
        ? this.app.vault.getAbstractFileByPath(IrbShieldCore.IRB_KEY_PATH)
        : null;
      if (irbFile && typeof this.app.vault.read === "function") {
        try {
          rawIrb = await this.app.vault.read(irbFile);
        } catch (irbErr) {
          const blockMsg = `IRB Shield fail-closed: blocked Share Kit blueprint export because ${IrbShieldCore.IRB_KEY_PATH} could not be read (${(irbErr && irbErr.message) || irbErr}).`;
          if (typeof showWindowAwareNotice === "function") showWindowAwareNotice(getAoDoc(o.sourceEl), blockMsg, 6500);
          else new Notice(blockMsg, 6500);
          return null;
        }
      } else if (
        this.app &&
        this.app.vault &&
        this.app.vault.adapter &&
        typeof this.app.vault.adapter.exists === "function" &&
        typeof this.app.vault.adapter.read === "function"
      ) {
        let exists = false;
        try { exists = Boolean(await this.app.vault.adapter.exists(IrbShieldCore.IRB_KEY_PATH)); } catch (_) { exists = false; }
        if (exists) {
          try {
            rawIrb = await this.app.vault.adapter.read(IrbShieldCore.IRB_KEY_PATH);
          } catch (irbErr) {
            const blockMsg = `IRB Shield fail-closed: blocked Share Kit blueprint export because ${IrbShieldCore.IRB_KEY_PATH} could not be read (${(irbErr && irbErr.message) || irbErr}).`;
            if (typeof showWindowAwareNotice === "function") showWindowAwareNotice(getAoDoc(o.sourceEl), blockMsg, 6500);
            else new Notice(blockMsg, 6500);
            return null;
          }
        }
      }
      if (rawIrb !== null) {
        try {
          const parsedIrb = JSON.parse(rawIrb);
          if (
            !parsedIrb ||
            typeof parsedIrb !== "object" ||
            (!Array.isArray(parsedIrb) &&
              ((parsedIrb.entries !== undefined && !Array.isArray(parsedIrb.entries)) ||
                (parsedIrb.participants !== undefined && !Array.isArray(parsedIrb.participants)) ||
                (parsedIrb.pseudonyms !== undefined && !Array.isArray(parsedIrb.pseudonyms)) ||
                (parsedIrb.realToPseudo !== undefined && (!parsedIrb.realToPseudo || typeof parsedIrb.realToPseudo !== "object" || Array.isArray(parsedIrb.realToPseudo))) ||
                (parsedIrb.pseudoToReal !== undefined && (!parsedIrb.pseudoToReal || typeof parsedIrb.pseudoToReal !== "object" || Array.isArray(parsedIrb.pseudoToReal)))))
          ) {
            throw new Error("pseudonyms.json has invalid schema");
          }
          directStore = IrbShieldCore.normalizePseudonymStore(parsedIrb);
        } catch (irbErr) {
          const blockMsg = `IRB Shield fail-closed: blocked Share Kit blueprint export because ${IrbShieldCore.IRB_KEY_PATH} could not be parsed (${(irbErr && irbErr.message) || irbErr}).`;
          if (typeof showWindowAwareNotice === "function") showWindowAwareNotice(getAoDoc(o.sourceEl), blockMsg, 6500);
          else new Notice(blockMsg, 6500);
          return null;
        }
      }
      const g = typeof window !== "undefined" ? window : globalThis;
      const reg = g && g.__researcherSuiteRegistry;
      const scrubStr = (val) => {
        let out = String(val == null ? "" : val);
        if (!out) return out;
        if (directStore && directStore.enabled && Array.isArray(directStore.entries) && directStore.entries.length > 0) {
          const sr = IrbShieldCore.scrubTextWithShield(out, directStore);
          if (sr && typeof sr.text === "string") out = sr.text;
        }
        if (reg && typeof reg.scrubIrbText === "function") {
          const rr = reg.scrubIrbText(out);
          if (typeof rr === "string") out = rr;
          else if (rr && typeof rr.text === "string") out = rr.text;
        }
        return out;
      };
      const deepScrub = (node) => {
        if (typeof node === "string") return scrubStr(node);
        if (Array.isArray(node)) return node.map(deepScrub);
        if (node && typeof node === "object") {
          const copy = {};
          for (const [k, v] of Object.entries(node)) copy[k] = deepScrub(v);
          return copy;
        }
        return node;
      };
      pack = deepScrub(pack);
    }
    const json = JSON.stringify(pack, null, 2);
    const folder = normalizePath((this.settings && this.settings.threadsFolder) || "_Organon_Threads");
    if (!this.app.vault.getAbstractFileByPath(folder)) {
      await this.app.vault.createFolder(folder);
    }
    const filePath = normalizePath(folder + "/Atelier_Organon_Blueprints.json");
    const existing = this.app.vault.getAbstractFileByPath(filePath);
    if (existing && typeof this.app.vault.modify === "function") {
      await this.app.vault.modify(existing, json);
    } else {
      await this.app.vault.create(filePath, json);
    }
    this._lastRunAt = new Date().toISOString();
    if (o.stageInShareKit && !o.skipExternalStage) {
      this.stagePathsInShareKit([filePath], { openDrawer: true, sourceEl: o.sourceEl });
    } else if (!o.skipExternalStage && typeof showWindowAwareNotice === "function") {
      showWindowAwareNotice(getAoDoc(o.sourceEl), "Saved Blueprint Pack to " + filePath);
    } else if (!o.skipExternalStage) {
      new Notice("Saved Blueprint Pack to " + filePath);
    }
    return filePath;
  }

  recordSuiteError(pluginId, msg) {
    if (!Array.isArray(this._suiteErrorRing)) this._suiteErrorRing = [];
    const cleaned = OrganonCore.scrubDiagnosticText(String(msg || "")).text.slice(0, 220);
    if (!cleaned) return;
    this._suiteErrorRing.push({
      pluginId: String(pluginId || "suite"),
      message: cleaned,
      at: new Date().toISOString().slice(11, 19),
    });
    if (this._suiteErrorRing.length > 10) this._suiteErrorRing.shift();
  }

  openSuiteDoctor(opts) {
    if (this._activeDoctorModal) {
      try { this._activeDoctorModal.close(); } catch (_) {}
      this._activeDoctorModal = null;
    }
    const modal = new OrganonSuiteDoctorModal(this.app, this, opts || {});
    const origClose = modal.onClose.bind(modal);
    modal.onClose = () => {
      if (this._activeDoctorModal === modal) this._activeDoctorModal = null;
      origClose();
    };
    this._activeDoctorModal = modal;
    const srcTarget = (opts && (opts.sourceEl || opts.targetDoc)) || null;
    openAoModal(modal, srcTarget);
    return modal;
  }

  openGitHubIssueReporter(opts) {
    return this.openSuiteDoctor(Object.assign({}, opts || {}, { initialTab: "issue" }));
  }

  async snapToDoctorCart(opts) {
    return captureRedactedSnapshotToCart(this.app, this, opts || {});
  }

  async captureBlurredSnapshot(opts) {
    return this.snapToDoctorCart(opts);
  }

  onunload() {
    if (this._activeDoctorModal) {
      try { this._activeDoctorModal.close(); } catch (_) {}
      this._activeDoctorModal = null;
    }
    if (typeof dismissActiveWorkspaceMenu === "function") {
      try { dismissActiveWorkspaceMenu(null, this.app); } catch (_) {}
    }
    if (typeof teardownFloatingSuiteDocks === "function") {
      try { teardownFloatingSuiteDocks(this.app); } catch (_) {}
    }
    if (typeof teardownSuiteWorkspaceHistoryIfEmpty === "function") {
      try { teardownSuiteWorkspaceHistoryIfEmpty(this.app); } catch (_) {}
    }
    if (typeof teardownSuiteMultiWindowMenuGuard === "function") {
      try { teardownSuiteMultiWindowMenuGuard(this.app, (this.manifest && this.manifest.id) || "atelier-organon"); } catch (_) {}
    }
    if (this.pronunciation) this.pronunciation.destroy();
    const g = typeof window !== "undefined" ? window : globalThis;
    if (g.__researcherSuiteRegistry && typeof g.__researcherSuiteRegistry.unregisterPlugin === "function") {
      g.__researcherSuiteRegistry.unregisterPlugin("atelier-organon");
    }
  }

  async loadSettings() {
    const raw = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, raw || {});
    let migrated = false;
    for (const k of ["defaultModel", "fastModel", "frontierModel"]) {
      const prev = this.settings[k];
      const next = OrganonCore.migrateDeprecatedModelSlug(prev);
      if (next !== prev) {
        this.settings[k] = next;
        migrated = true;
      }
    }
    if (!Array.isArray(this.settings.blueprints) || (!this.settings.blueprints.length && !this.settings.starterPacksSeeded)) {
      this.settings.blueprints = BlueprintCore.getAllStarterBlueprints();
      this.settings.starterPacksSeeded = true;
      migrated = true;
    }
    if (migrated) await this.saveSettings();
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  hasSecretStorage() {
    return Boolean(
      this.app.secretStorage &&
        typeof this.app.secretStorage.getSecret === "function" &&
        typeof this.app.secretStorage.setSecret === "function"
    );
  }

  getOwnSecret(secretId) {
    if (!secretId || !this.hasSecretStorage()) return "";
    try { return String(this.app.secretStorage.getSecret(secretId) || ""); } catch (_err) { return ""; }
  }

  async setOwnSecret(secretId, value) {
    if (!secretId || !this.hasSecretStorage()) {
      new Notice("Obsidian SecretStorage is unavailable in this app version.");
      return;
    }
    await this.app.secretStorage.setSecret(secretId, String(value || ""));
  }

  getApiKeyForProvider(providerId) {
    const preset = OrganonCore.getProviderPreset(providerId);
    if (!preset.secretId) return "";
    const own = this.getOwnSecret(preset.secretId);
    if (own) return own;
    if (this.settings.useSharedSuiteKeys && preset.sharedFallbackSecretId) {
      return this.getOwnSecret(preset.sharedFallbackSecretId);
    }
    return "";
  }

  getBaseUrlForProvider(providerId) {
    const preset = OrganonCore.getProviderPreset(providerId);
    if (providerId === "ollama") return this.settings.ollamaBaseURL || preset.baseURL;
    if (providerId === "lmstudio") return this.settings.lmstudioBaseURL || preset.baseURL;
    if (providerId === "custom") return this.settings.customBaseURL || "";
    return preset.baseURL;
  }

  getBlueprints() {
    return Array.isArray(this.settings.blueprints) && this.settings.blueprints.length
      ? this.settings.blueprints
      : BlueprintCore.getAllStarterBlueprints();
  }

  async saveBlueprints(list) {
    this.settings.blueprints = Array.isArray(list) ? list : [];
    this.settings.starterPacksSeeded = true;
    await this.saveSettings();
  }

  async refreshLegacyVaultCommands() {
    const raw = await this.readLegacyVaultChatCommands();
    this._cachedLegacyCommands = BlueprintCore.importLegacyChatCommands(raw);
    return this._cachedLegacyCommands;
  }

  getMergedBlueprints() {
    const base = this.getBlueprints();
    const vaultCmds = Array.isArray(this._cachedLegacyCommands) ? this._cachedLegacyCommands : [];
    if (!vaultCmds.length) return base;
    const seen = new Set();
    const merged = [];
    for (const c of vaultCmds) {
      const slug = String(c.cmd || "").toLowerCase();
      if (slug && !seen.has(slug)) { seen.add(slug); merged.push(c); }
    }
    for (const bp of base) {
      const slug = String(bp.cmd || "").toLowerCase();
      if (!slug || !seen.has(slug)) { if (slug) seen.add(slug); merged.push(bp); }
    }
    return merged;
  }

  async readLegacyVaultChatCommands() {
    const file = this.app.vault.getAbstractFileByPath("_AI_Context/Chat_Commands.json");
    if (!(file instanceof TFile)) return [];
    try {
      const parsed = JSON.parse(await this.app.vault.read(file));
      return Array.isArray(parsed) ? parsed : [];
    } catch (_err) {
      return [];
    }
  }

  getVaultNoteIndex() {
    return this.app.vault.getMarkdownFiles().map((f) => f.path);
  }

  getOpenView() {
    const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_ORGANON);
    return leaves.length ? leaves[0].view : null;
  }

  activateView(sourceEl) {
    return this.activateWorkbench(sourceEl);
  }

  async activateWorkbench(sourceEl, opts = null) {
    const sourceDoc = sourceEl && (sourceEl.nodeType === 9 ? sourceEl : sourceEl.ownerDocument);
    const preState =
      typeof captureSidebarStackPreState === "function" ? captureSidebarStackPreState(this.app) : null;
    let leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_ORGANON);
    const wasExisting = leaves.length > 0;
    if (!leaves.length) {
      const leaf = this.app.workspace.getRightLeaf(false) || this.app.workspace.getLeaf("tab");
      await leaf.setViewState({ type: VIEW_TYPE_ORGANON, active: true });
      leaves = [leaf];
    }
    this.app.workspace.revealLeaf(leaves[0]);
    if (typeof finalizeOpenedSidebarLeaf === "function" && leaves[0]) {
      leaves[0] = finalizeOpenedSidebarLeaf(this.app, leaves[0], preState, {
        forceStack: Boolean(opts && opts.forceStack),
        forceTab: Boolean(opts && opts.forceTab),
      }) || leaves[0];
    }
    if (wasExisting) {
      focusRevealedAoLeaf(leaves[0], sourceDoc, "Atelier Organon");
    }
    return leaves[0].view;
  }

  openBlueprintStudio(blueprintId, onLoad, sourceEl) {
    const modal = new BlueprintStudioModal(this.app, this, {
      blueprintId: blueprintId || "",
      onLoadInWorkbench: async (bp, vars) => {
        if (typeof onLoad === "function") onLoad(bp, vars);
        else {
          const view = await this.activateWorkbench();
          if (view && typeof view.loadBlueprint === "function") view.loadBlueprint(bp, vars, true);
        }
      },
    });
    return openAoModal(modal, sourceEl);
  }

  openQuickGuideModal(sourceEl) {
    return openAoModal(new OrganonQuickGuideModal(this.app, this), sourceEl);
  }

  openCommandCenterOrSettings() {
    const cmds = (this.app.commands && this.app.commands.commands) || {};
    if (cmds["taxonomy-pdf-triage:open-command-center"]) {
      this.app.commands.executeCommandById("taxonomy-pdf-triage:open-command-center");
      return;
    }
    this.openQuickGuideModal();
  }

  openSettingsTab() {
    try {
      this.app.setting.open();
      this.app.setting.openTabById(this.manifest.id);
    } catch (_err) {
      new Notice("Open Settings → Community Plugins → Atelier Organon.");
    }
  }

  openSuiteCompanion(comp) {
    if (!comp) return;
    if (comp.pluginId === "citation-provenance") {
      this.openCitationProvenanceAudit();
      return;
    }
    if (!comp.commandId) return;
    try { this.app.commands.executeCommandById(comp.commandId); } catch (_err) { new Notice("Could not launch " + comp.label + "."); }
  }

  hasCitationProvenance() {
    return Boolean(this.app.plugins && this.app.plugins.plugins && this.app.plugins.plugins["citation-provenance"]);
  }

  openCitationProvenanceAudit() {
    const g = typeof window !== "undefined" ? window : globalThis;
    const reg = g && g.__researcherSuiteRegistry;
    const cpa = reg && typeof reg.getPlugin === "function" ? reg.getPlugin("citation-provenance") : null;
    if (cpa && typeof cpa.openFullView === "function") {
      try { cpa.openFullView(); return; } catch (_err) {}
    }
    try { this.app.commands.executeCommandById("citation-provenance:audit-active-draft"); } catch (_err) { new Notice("Citation Provenance Auditor command unavailable."); }
  }

  getPassiveSuiteDetail() {
    const out = { zoteroItem: "", objectiveItems: [], paletteSlots: [] };
    const g = typeof window !== "undefined" ? window : globalThis;
    const reg = g && g.__researcherSuiteRegistry;
    const plugins = (this.app.plugins && this.app.plugins.plugins) || {};

    try {
      const zotPlugin = plugins["taxonomy-zotero-sync"];
      const zotReg = reg && typeof reg.getPlugin === "function" ? reg.getPlugin("taxonomy-zotero-sync") : null;
      const item =
        (zotPlugin && typeof zotPlugin.getActiveInspectorItem === "function" && zotPlugin.getActiveInspectorItem()) ||
        (zotReg && typeof zotReg.getActiveInspectorItem === "function" && zotReg.getActiveInspectorItem()) ||
        null;
      if (item) {
        const title = item.title || item.displayTitle || item.citationKey || "";
        const key = item.key || "";
        out.zoteroItem = [title, key ? "Key: " + key : "", item.year || ""].filter(Boolean).join(" | ");
      } else if (zotReg && typeof zotReg.getHealth === "function") {
        const h = zotReg.getHealth();
        if (h && h.itemCount) out.zoteroItem = "Zotero Desk library connected (" + h.itemCount + " items)";
      }
    } catch (_err) {}

    try {
      const triagePlugin = plugins["taxonomy-pdf-triage"];
      const profiles = triagePlugin && triagePlugin.settings && Array.isArray(triagePlugin.settings.researchProfiles)
        ? triagePlugin.settings.researchProfiles
        : [];
      out.objectiveItems = profiles
        .filter((p) => p && !p.archived)
        .map((p, idx) => ({
          id: String(p.id || p.title || idx),
          title: String(p.title || p.name || p.id || "Objective " + (idx + 1)),
          armed: Boolean(p.armedInBatch !== false || p.trackAEnabled !== false),
        }));
    } catch (_err) {}

    try {
      const nt = reg && typeof reg.getPlugin === "function" ? reg.getPlugin("taxonomy-notetaker") : null;
      if (nt && typeof nt.getPalette === "function") {
        const pal = nt.getPalette();
        const slots = Array.isArray(pal) ? pal : pal && Array.isArray(pal.slots) ? pal.slots : [];
        out.paletteSlots = slots.map((s, idx) => ({
          key: String(s.slot || s.hex || idx),
          label: String(s.name || s.label || s.hex || "Slot " + (idx + 1)),
          hex: String(s.hex || ""),
        }));
      }
    } catch (_err) {}

    return out;
  }

  getPassiveSuiteSnapshot() {
    const d = this.getPassiveSuiteDetail();
    return {
      zoteroItem: d.zoteroItem,
      objectives: d.objectiveItems.map((o) => o.title).join("; "),
      palette: d.paletteSlots.map((s) => s.label + (s.hex ? " (" + s.hex + ")" : "")).join(", "),
    };
  }

  async executeWriteAction(act) {
    if (!act) return;
    if (act.action === "insert-cursor") {
      const ed = this.app.workspace.activeEditor && this.app.workspace.activeEditor.editor;
      if (!ed) { new Notice("Open a Markdown note to insert at cursor."); return; }
      const activeFile =
        (this.app.workspace.activeEditor && this.app.workspace.activeEditor.file) ||
        (typeof this.app.workspace.getActiveFile === "function" ? this.app.workspace.getActiveFile() : null);
      if (activeFile && activeFile.path) {
        if (!OrganonCore.isPathSafe(activeFile.path) || OrganonCore.isPathProtected(activeFile.path, this.settings.protectedFolders)) {
          new Notice("Blocked by Protected Folders / Safety guard: " + activeFile.path);
          return;
        }
      }
      if (typeof ed.getValue === "function") {
        const docText = String(ed.getValue() || "");
        let selStart = 0;
        let selEnd = 0;
        if (typeof ed.getCursor === "function") {
          const fromPos = ed.getCursor("from");
          const toPos = ed.getCursor("to");
          const fromOff = typeof ed.posToOffset === "function" ? ed.posToOffset(fromPos) : posToTextOffset(docText, fromPos);
          const toOff = typeof ed.posToOffset === "function" ? ed.posToOffset(toPos) : posToTextOffset(docText, toPos);
          selStart = Math.min(fromOff, toOff);
          selEnd = Math.max(fromOff, toOff);
        }
        if (isCursorRangeProtected(docText, selStart, selEnd, act.content || "")) {
          new Notice("Blocked: cursor or selection overlaps a protected AO_USER_START..AO_USER_END block.");
          return;
        }
      }
      ed.replaceSelection(act.content || "");
      new Notice("Inserted content at cursor.");
      return;
    }

    const rawPath = String(act.path || "").trim();
    const norm = normalizePath(rawPath);
    if (!OrganonCore.isPathSafe(rawPath) || !OrganonCore.isPathSafe(norm) || OrganonCore.isPathProtected(norm, this.settings.protectedFolders)) {
      new Notice("Blocked by Protected Folders / Safety guard: " + (norm || rawPath));
      return;
    }

    const existing = this.app.vault.getAbstractFileByPath(norm);
    const before = existing instanceof TFile ? await this.app.vault.read(existing) : "";
    const res = OrganonCore.applyWriteActionToText(before, act, {
      protectedFolders: this.settings.protectedFolders,
    });
    if (!res.ok) { new Notice("Write blocked: " + res.error); return; }

    if (existing instanceof TFile) await this.app.vault.modify(existing, res.nextText);
    else {
      const slash = norm.lastIndexOf("/");
      if (slash !== -1) {
        const dir = norm.slice(0, slash);
        if (!this.app.vault.getAbstractFileByPath(dir)) await this.app.vault.createFolder(dir);
      }
      await this.app.vault.create(norm, res.nextText);
    }
    new Notice("Applied " + act.action + " → " + norm);
  }
}

AtelierOrganonPlugin._internal = {
  OrganonView,
  OrganonSettingTab,
  buildDesktopCliEnv,
  isSafeCustomCliEnvKey,
  isCursorRangeProtected,
};

module.exports = AtelierOrganonPlugin;
