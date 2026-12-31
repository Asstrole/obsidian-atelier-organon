"use strict";

/* Aporia Atelier — Organon Suite Doctor (F4), Workflow Capture Cart & 3-Mode GitHub Feedback Reporter
 *
 * Pure Obsidian DOM module (Desktop + Mobile safe; Node/Electron accessed strictly via
 * dynamic window.require inside !Platform.isMobileApp guards).
 * Provides:
 *  - collectLiveSuiteSnapshot(app, plugin, opts): secret-scrubbed read-only telemetry
 *  - captureRedactedSnapshotToCart(app, plugin, opts): opt-in OS-consented blurred UI snap
 *  - OrganonSuiteDoctorModal: SysPulse/Dolphin-style bottom-docked troubleshooter +
 *    3-mode GitHub Feedback Reporter (Bug / Feature Request / Suggestion) +
 *    Workflow Capture Cart (Camera snaps, Drag-and-Drop / Attach, Ctrl+V Paste,
 *    Interactive Canvas Blackout Brush, Clipboard PNG / OS Temp-Folder Reveal).
 */

const { Modal, Notice, Platform, MarkdownRenderer, requestUrl, setIcon, TFile } = require("obsidian");
const OrganonCore = require("../core/organon-core.js");
const IrbShieldCore = require("../core/irb-shield-core.js");
const {
  getUiTheme,
  mountSvg,
  renderSuiteDoctorBentoSVG,
  renderSuiteDoctorWorkflowDiagramSVG,
  renderAporiaAtelierEmblemSVG,
} = require("./bento-svg.js");
const {
  AporiaStudioGuideModal,
  openPipelineGuideModal,
  openModalInHostDoc,
  copyTextInHostWindow,
  showWindowAwareNotice,
  getObsidianChronicleRuntime,
  appendBetaBadge,
  mountGuideQuestionIcon,
  getObsidianCaptureCartStore,
  notifyCaptureCartChanged,
  readCartImageFromClipboard,
  collectSensitiveDomHintRects,
  renderTrueRatioBlackoutCanvas,
  openCaptureCartDrawer,
  appendCaptureCartButton,
  renderTargetComponentTriggerButton,
  renderDoctorPulseSvg,
  renderUnifiedHeader,
  dismissActiveWorkspaceMenu,
  containsIrbShieldSchemaText,
  UNIFIED_IRB_SCHEMA_RE,
} = require("./pipeline-guide-ui.js");

const GITHUB_PAT_SECRET_ID = "atelier-organon-github-pat";
const MAX_CART_ITEMS = 12;
const ALLOWED_CART_EXT_RE = /^(png|jpe?g|webp|gif|svg|pdf|md|txt|json|log|csv)$/i;
const RASTER_IMAGE_EXT_RE = /^(png|jpe?g|webp|gif)$/i;
const BLOCKED_IRB_FILENAME_RE = /(_IRB_Key_Local_Only|pseudonym[-_]?map|irb[-_]?key|pseudonyms\.json)/i;

/**
 * Pure Web Audio API mechanical 2-curtain DSLR camera shutter click.
 * Zero external audio files, zero network calls, auto-closes AudioContext cleanly.
 */
let _activeShutterCtx = null;

function playCameraShutterSound() {
  try {
    const AudioCtx = (typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext)) || null;
    if (!AudioCtx) return false;
    if (_activeShutterCtx && _activeShutterCtx.state !== "closed") {
      try { void _activeShutterCtx.close(); } catch (_) {}
      _activeShutterCtx = null;
    }
    const ctx = new AudioCtx();
    _activeShutterCtx = ctx;
    if (ctx.state === "suspended" && typeof ctx.resume === "function") {
      try { void ctx.resume().catch(() => {}); } catch (_) {}
    }
    const now = ctx.currentTime;
    const sr = ctx.sampleRate || 44100;

    // Helper: create a crisp bandpass-filtered mechanical curtain click + body thump
    const triggerCurtain = (offsetSec, freqHz, qVal, gainPeak, thumpStartHz, thumpEndHz, durSec) => {
      const len = Math.max(64, Math.floor(sr * durSec));
      const buf = ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, 2.6);
        data[i] = (Math.random() * 2 - 1) * env;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;

      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(freqHz, now + offsetSec);
      bp.Q.setValueAtTime(qVal, now + offsetSec);

      const gNoise = ctx.createGain();
      gNoise.gain.setValueAtTime(gainPeak, now + offsetSec);
      gNoise.gain.exponentialRampToValueAtTime(0.001, now + offsetSec + durSec);

      noise.connect(bp);
      bp.connect(gNoise);
      gNoise.connect(ctx.destination);
      noise.start(now + offsetSec);
      noise.stop(now + offsetSec + durSec);

      // Subtle damped mechanical body click
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(thumpStartHz, now + offsetSec);
      osc.frequency.exponentialRampToValueAtTime(thumpEndHz, now + offsetSec + 0.022);
      const gOsc = ctx.createGain();
      gOsc.gain.setValueAtTime(gainPeak * 0.55, now + offsetSec);
      gOsc.gain.exponentialRampToValueAtTime(0.001, now + offsetSec + 0.024);
      osc.connect(gOsc);
      gOsc.connect(ctx.destination);
      osc.start(now + offsetSec);
      osc.stop(now + offsetSec + 0.026);
    };

    // Curtain 1 (mirror up + 1st blade) + Curtain 2 (2nd blade return ~54ms later)
    triggerCurtain(0.0, 2600, 1.35, 0.24, 195, 68, 0.028);
    triggerCurtain(0.054, 1950, 1.5, 0.18, 150, 56, 0.032);

    setTimeout(() => {
      if (_activeShutterCtx === ctx) _activeShutterCtx = null;
      try { if (ctx.state !== "closed") void ctx.close(); } catch (_) {}
    }, 240);
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Eye-safe brief translucent shutter blink (dark-theme friendly, never blinding white).
 */
function triggerShutterFlash(doc) {
  try {
    const d = doc || (typeof activeDocument !== "undefined" && activeDocument) || document;
    if (!d || !d.body) return;
    const flash = d.createElement("div");
    flash.className = "ao-shutter-flash";
    d.body.appendChild(flash);
    setTimeout(() => {
      try { flash.remove(); } catch (_) {}
    }, 210);
  } catch (_) {}
}

function getDesktopElectronRemote() {
  const nodeReq = getDesktopRequire();
  if (!nodeReq) return null;
  try {
    const electron = nodeReq("electron");
    if (electron && electron.remote && typeof electron.remote.getCurrentWindow === "function") {
      return electron.remote;
    }
  } catch (_) {}
  try {
    const remote = nodeReq("@electron/remote");
    if (remote && typeof remote.getCurrentWindow === "function") {
      return remote;
    }
  } catch (_) {}
  return null;
}

function waitPaintFrames(win, extraMs) {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      try { clearTimeout(guardTimer); } catch (_) {}
      resolve();
    };
    const delayMs = Math.max(0, Number(extraMs) || 65);
    const guardTimer = setTimeout(done, Math.max(350, delayMs + 250));
    const raf = win && typeof win.requestAnimationFrame === "function"
      ? win.requestAnimationFrame.bind(win)
      : (cb) => setTimeout(cb, 16);
    try {
      raf(() => {
        if (settled) return;
        raf(() => {
          if (settled) return;
          setTimeout(done, delayMs);
        });
      });
    } catch (_) {
      setTimeout(done, delayMs);
    }
  });
}

function getDesktopRequire() {
  try {
    if (Platform && Platform.isMobileApp) return null;
    if (typeof window !== "undefined" && typeof window.require === "function") {
      return window.require;
    }
  } catch (_) {}
  return null;
}

function safeIcon(el, name, fallback) {
  try {
    setIcon(el, name);
    if (!el.firstChild && fallback) el.setText(fallback);
  } catch (_) {
    if (fallback) el.setText(fallback);
  }
}

function setTip(el, text, pos) {
  if (!el || !text) return;
  el.setAttribute("aria-label", text);
  el.setAttribute("data-tooltip-position", pos || "top");
}

function detectOsFamily() {
  try {
    if (Platform && Platform.isIosApp) return "iOS";
    if (Platform && Platform.isAndroidApp) return "Android";
    if (Platform && Platform.isMacOS) return "macOS";
    if (Platform && Platform.isWin) return "Windows";
    if (Platform && Platform.isLinux) return "Linux";
  } catch (_) {}
  try {
    // Diagnostic-only OS label fallback when Obsidian Platform flags are unavailable (never used for feature gating).
    const ua = typeof navigator !== "undefined" ? String(navigator.userAgent || "") : "";
    if (/mac/i.test(ua)) return "macOS";
    if (/win/i.test(ua)) return "Windows";
    if (/linux/i.test(ua)) return "Linux";
  } catch (_) {}
  return "Unknown";
}

function resolveTargetDocument(opts) {
  if (opts && opts.targetDoc && opts.targetDoc.body) return opts.targetDoc;
  if (opts && opts.sourceEl && opts.sourceEl.ownerDocument && opts.sourceEl.ownerDocument.body) {
    return opts.sourceEl.ownerDocument;
  }
  if (typeof activeDocument !== "undefined" && activeDocument && activeDocument.body) return activeDocument;
  return typeof document !== "undefined" ? document : null;
}

function collectAllWorkspaceDocuments(app, primaryDoc) {
  const docs = new Set();
  if (primaryDoc && primaryDoc.body) docs.add(primaryDoc);
  if (typeof document !== "undefined" && document && document.body) docs.add(document);
  if (typeof activeDocument !== "undefined" && activeDocument && activeDocument.body) docs.add(activeDocument);
  try {
    if (app && app.workspace && typeof app.workspace.iterateAllLeaves === "function") {
      app.workspace.iterateAllLeaves((leaf) => {
        const el = (leaf && leaf.view && leaf.view.containerEl) || (leaf && leaf.containerEl);
        if (el && el.ownerDocument && el.ownerDocument.body) docs.add(el.ownerDocument);
      });
    }
  } catch (_) {}
  return Array.from(docs);
}

function detectFocusedSuiteSource(app, targetDoc, sourceEl) {
  try {
    const srcEl = sourceEl && typeof sourceEl.closest === "function" ? sourceEl : null;
    if (srcEl) {
      if (srcEl.closest(".tct-bases-matrix-root")) {
        return { sourcePluginId: "obsidian-synthesis-matrix", sourcePluginName: "Synthesis Matrix", activeTab: "Synthesis Matrix (.base)" };
      }
      if (srcEl.closest(".tct-tag-tree-modal")) {
        return { sourcePluginId: "obsidian-nested-tag-tree", sourcePluginName: "Nested Tag Tree Explorer", activeTab: "Nested Tag Tree" };
      }
      if (srcEl.closest(".tnt-digest-modal, .tnt-digest-root")) {
        return { sourcePluginId: "obsidian-taxonomy-digest", sourcePluginName: "Taxonomy Digest", activeTab: "Taxonomy Digest" };
      }
      if (srcEl.closest(".tpt-radar-browser-modal")) {
        return { sourcePluginId: "obsidian-research-radar", sourcePluginName: "Research Radar", activeTab: "Research Radar" };
      }
      if (srcEl.closest(".tzs-tpl-studio-modal")) {
        return { sourcePluginId: "obsidian-zotero-pdf-reader", sourcePluginName: "Zotero Desk PDF Reader & Template Studio", activeTab: "Template Studio" };
      }
      if (srcEl.closest(".aa-fm-schema-modal")) {
        return { sourcePluginId: "obsidian-yaml-schema", sourcePluginName: "YAML Property Map & Open Schema", activeTab: "YAML Property Map" };
      }
      if (srcEl.closest(".tpt-cc-handyman-modal")) {
        return { sourcePluginId: "obsidian-command-center", sourcePluginName: "Aporia Command Center", activeTab: "Handyman" };
      }
    }
    const doc =
      targetDoc ||
      (srcEl && srcEl.ownerDocument) ||
      (typeof activeDocument !== "undefined" && activeDocument
        ? activeDocument
        : typeof document !== "undefined"
        ? document
        : null);
    if (doc && typeof doc.querySelector === "function") {
      if (doc.querySelector(".tct-tag-tree-modal")) {
        return { sourcePluginId: "obsidian-nested-tag-tree", sourcePluginName: "Nested Tag Tree Explorer", activeTab: "Nested Tag Tree" };
      }
      if (doc.querySelector(".tnt-digest-modal")) {
        return { sourcePluginId: "obsidian-taxonomy-digest", sourcePluginName: "Taxonomy Digest", activeTab: "Taxonomy Digest" };
      }
      if (doc.querySelector(".aa-fm-schema-modal")) {
        return { sourcePluginId: "obsidian-yaml-schema", sourcePluginName: "YAML Property Map & Open Schema", activeTab: "YAML Property Map" };
      }
      if (doc.querySelector(".tpt-cc-handyman-modal")) {
        return { sourcePluginId: "obsidian-command-center", sourcePluginName: "Aporia Command Center", activeTab: "Handyman" };
      }
      if (doc.querySelector(".tpt-radar-browser-modal")) {
        return { sourcePluginId: "obsidian-research-radar", sourcePluginName: "Research Radar", activeTab: "Research Radar" };
      }
      if (doc.querySelector(".tzs-tpl-studio-modal")) {
        return { sourcePluginId: "obsidian-zotero-pdf-reader", sourcePluginName: "Zotero Desk PDF Reader & Template Studio", activeTab: "Template Studio" };
      }
      if (doc.querySelector(".tzs-sync-settings-modal")) {
        return { sourcePluginId: "taxonomy-zotero-sync", sourcePluginName: "Zotero Desk", activeTab: "Sync Settings" };
      }
      if (doc.querySelector(".tzs-picker-modal-wide, .tzs-search-modal-shell")) {
        return { sourcePluginId: "taxonomy-zotero-sync", sourcePluginName: "Zotero Desk", activeTab: "" };
      }
      if (doc.querySelector(".cpa-branded-modal")) {
        return { sourcePluginId: "citation-provenance", sourcePluginName: "Citation Provenance Auditor", activeTab: "" };
      }
      if (doc.querySelector(".qs-modal, .qualitative-studio-modal")) {
        return { sourcePluginId: "qualitative-studio", sourcePluginName: "Qualitative Studio", activeTab: "" };
      }
      if (doc.querySelector(".vfs-modal-wide, .vfs-branded-modal")) {
        return { sourcePluginId: "vault-fleet-sync", sourcePluginName: "Vault Fleet Sync", activeTab: "" };
      }
    }

    const resolveFromLeaf = (leaf) => {
      const vt = leaf && leaf.view && typeof leaf.view.getViewType === "function" ? String(leaf.view.getViewType() || "") : "";
      if (!vt) return null;
      if (vt === "taxonomy-research-radar" || vt === "tpt-research-radar") {
        return { sourcePluginId: "obsidian-research-radar", sourcePluginName: "Research Radar", activeTab: "Research Radar" };
      }
      if (vt === "taxonomy-zotero-sync-sentinel" || vt === "taxonomy-zotero-sync-sentinel-sidebar") {
        return { sourcePluginId: "obsidian-library-sentinel", sourcePluginName: "Library Sentinel", activeTab: "Sentinel" };
      }
      if (vt === "taxonomy-zotero-sync-pdf" || vt === "taxonomy-zotero-sync-pdf-annotations" || vt === "taxonomy-zotero-sync-media") {
        return { sourcePluginId: "obsidian-zotero-pdf-reader", sourcePluginName: "Zotero Desk PDF Reader & Template Studio", activeTab: "PDF Reader" };
      }
      if (
        vt === "taxonomy-synthesis-matrix" ||
        (vt === "bases" &&
          ((leaf.view && leaf.view.containerEl && typeof leaf.view.containerEl.querySelector === "function" && leaf.view.containerEl.querySelector(".tct-bases-matrix-root")) ||
            (leaf.view && leaf.view.file && leaf.view.file.extension === "base")))
      ) {
        return { sourcePluginId: "obsidian-synthesis-matrix", sourcePluginName: "Synthesis Matrix", activeTab: "Synthesis Matrix (.base)" };
      }
      const activeTab = String(
        (leaf.view && leaf.view.activeTab) ||
          (leaf.view && leaf.view.plugin && leaf.view.plugin.settings && leaf.view.plugin.settings.activeTab) ||
          ""
      );
      if (vt === "taxonomy-command-center" || vt === "tpt-command-center") {
        if (/package|share/i.test(activeTab)) {
          return { sourcePluginId: "obsidian-package-builder", sourcePluginName: "6-Bay Package Builder & Share Kit", activeTab: activeTab || "Package & Share" };
        }
        if (/chronicle/i.test(activeTab)) {
          return { sourcePluginId: "obsidian-study-chronicle", sourcePluginName: "Study Chronicle", activeTab: activeTab || "Study Chronicle" };
        }
        return { sourcePluginId: "obsidian-command-center", sourcePluginName: "Aporia Command Center", activeTab };
      }
      if ((vt === "atelier-organon-view" || vt === "atelier-organon-workbench") && /blueprint/i.test(activeTab)) {
        return { sourcePluginId: "obsidian-blueprint-studio", sourcePluginName: "Visual Blueprint Studio", activeTab: "Blueprints" };
      }
      if ((vt === "taxonomy-zotero-sync-cc" || vt === "taxonomy-zotero-sync-view") && /frontier|chaser/i.test(activeTab)) {
        const subMode = String((leaf.view && leaf.view.frontierSubTab) || activeTab || "");
        return {
          sourcePluginId: "obsidian-living-frontier",
          sourcePluginName: "Living Frontier & Citation Chaser",
          activeTab: /chaser/i.test(subMode) ? "Citation Chaser" : "Living Frontier",
        };
      }
      const repo = OrganonCore.resolveSuiteRepoForPlugin(vt, "obsidian");
      if (repo && Array.isArray(repo.viewTypes) && repo.viewTypes.includes(vt)) {
        return { sourcePluginId: repo.id, sourcePluginName: repo.name, activeTab };
      }
      return null;
    };

    // Prefer the focused leaf in targetDoc (covers right/left sidebar views & popout windows cleanly)
    if (doc && app && app.workspace && typeof app.workspace.iterateAllLeaves === "function") {
      const focusedLeafEl =
        (doc.activeElement && typeof doc.activeElement.closest === "function" && doc.activeElement.closest(".workspace-leaf")) ||
        (typeof doc.querySelector === "function" && doc.querySelector(".workspace-leaf.mod-active")) ||
        null;
      if (focusedLeafEl) {
        let matched = null;
        app.workspace.iterateAllLeaves((leaf) => {
          if (matched) return;
          const cEl = (leaf && leaf.containerEl) || (leaf && leaf.view && leaf.view.containerEl);
          if (cEl && (cEl === focusedLeafEl || focusedLeafEl.contains(cEl))) {
            matched = resolveFromLeaf(leaf);
          }
        });
        if (matched) return matched;
      }
      // If targetDoc is a popout window and no focused leaf matched inside it, prefer any suite leaf in targetDoc
      // before falling back to main-window getMostRecentLeaf()
      if (typeof document !== "undefined" && doc !== document) {
        let docMatched = null;
        app.workspace.iterateAllLeaves((leaf) => {
          if (docMatched) return;
          const cEl = (leaf && leaf.containerEl) || (leaf && leaf.view && leaf.view.containerEl);
          if (cEl && cEl.ownerDocument === doc) {
            docMatched = resolveFromLeaf(leaf);
          }
        });
        if (docMatched) return docMatched;
      }
    }

    const recentLeaf = app && app.workspace && typeof app.workspace.getMostRecentLeaf === "function"
      ? app.workspace.getMostRecentLeaf()
      : null;
    const fromRecent = resolveFromLeaf(recentLeaf);
    if (fromRecent) return fromRecent;
  } catch (_) {}
  return { sourcePluginId: "atelier-organon", sourcePluginName: "Atelier Organon", activeTab: "" };
}

function isLoopbackBaseUrl(urlStr) {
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
}

function hasValidRasterMagicBytes(bytes) {
  if (!bytes || bytes.length < 4) return false;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return true;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return true;
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return true;
  }
  return false;
}

function isEditablePasteTarget(tgt) {
  if (!tgt || typeof tgt !== "object") return false;
  const tag = String(tgt.tagName || "").toUpperCase();
  if (tag === "TEXTAREA") return true;
  if (tag === "INPUT") {
    const t = String(tgt.type || "text").toLowerCase();
    return !["checkbox", "radio", "range", "file", "button", "submit", "reset", "color", "hidden"].includes(t);
  }
  return Boolean(tgt.isContentEditable);
}

function getActiveIrbStoreSync(app, plugin) {
  if (plugin && plugin._irbStoreError) {
    throw plugin._irbStoreError;
  }
  try {
    const basePath = app && app.vault && app.vault.adapter && app.vault.adapter.basePath;
    const nodeReq = getDesktopRequire();
    if (basePath && nodeReq) {
      const fs = nodeReq("fs");
      const path = nodeReq("path");
      const fullPath = path.join(String(basePath), IrbShieldCore.IRB_KEY_FOLDER, "pseudonyms.json");
      if (fs && typeof fs.existsSync === "function" && fs.existsSync(fullPath)) {
        try {
          const raw = fs.readFileSync(fullPath, "utf8");
          const parsed = JSON.parse(raw);
          if (
            !parsed ||
            typeof parsed !== "object" ||
            Array.isArray(parsed) ||
            (parsed.entries !== undefined && !Array.isArray(parsed.entries)) ||
            (parsed.participants !== undefined && !Array.isArray(parsed.participants)) ||
            (parsed.pseudonyms !== undefined && !Array.isArray(parsed.pseudonyms))
          ) {
            throw new Error("pseudonyms.json has invalid schema");
          }
          const norm = IrbShieldCore.normalizePseudonymStore(parsed);
          if (plugin) {
            plugin._cachedIrbStore = norm;
            plugin._irbStoreError = null;
          }
          return norm;
        } catch (parseErr) {
          const err = new Error(`IRB Shield fail-closed: could not parse ${IrbShieldCore.IRB_KEY_PATH} (${(parseErr && parseErr.message) || parseErr}).`);
          if (plugin) {
            plugin._cachedIrbStore = null;
            plugin._irbStoreError = err;
          }
          throw err;
        }
      }
    }
    if (plugin && plugin._cachedIrbStore && typeof plugin._cachedIrbStore === "object") {
      return plugin._cachedIrbStore;
    }
    const loaded = (app && app.plugins && app.plugins.plugins) || {};
    const qs = loaded["qualitative-studio"];
    if (qs && qs._irbStoreCache && typeof qs._irbStoreCache === "object") {
      return IrbShieldCore.normalizePseudonymStore(qs._irbStoreCache);
    }
  } catch (err) {
    if (err && /IRB Shield fail-closed/i.test(String(err.message || err))) throw err;
  }
  return null;
}

async function loadVaultIrbStoreAsync(app, plugin) {
  if (!app || !app.vault) return null;
  let raw = null;
  const irbFile = typeof app.vault.getAbstractFileByPath === "function"
    ? app.vault.getAbstractFileByPath(IrbShieldCore.IRB_KEY_PATH)
    : null;
  if (irbFile && typeof app.vault.read === "function") {
    try {
      raw = await app.vault.read(irbFile);
    } catch (err) {
      const failErr = new Error(`IRB Shield fail-closed: could not read ${IrbShieldCore.IRB_KEY_PATH} (${(err && err.message) || err}).`);
      if (plugin) {
        plugin._cachedIrbStore = null;
        plugin._irbStoreError = failErr;
      }
      throw failErr;
    }
  } else if (
    app.vault.adapter &&
    typeof app.vault.adapter.exists === "function" &&
    typeof app.vault.adapter.read === "function"
  ) {
    let exists = false;
    try {
      exists = Boolean(await app.vault.adapter.exists(IrbShieldCore.IRB_KEY_PATH));
    } catch (_) {
      exists = false;
    }
    if (exists) {
      try {
        raw = await app.vault.adapter.read(IrbShieldCore.IRB_KEY_PATH);
      } catch (err) {
        const failErr = new Error(`IRB Shield fail-closed: could not read ${IrbShieldCore.IRB_KEY_PATH} (${(err && err.message) || err}).`);
        if (plugin) {
          plugin._cachedIrbStore = null;
          plugin._irbStoreError = failErr;
        }
        throw failErr;
      }
    }
  }
  if (raw === null) {
    if (plugin) plugin._irbStoreError = null;
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed) ||
      (parsed.entries !== undefined && !Array.isArray(parsed.entries)) ||
      (parsed.participants !== undefined && !Array.isArray(parsed.participants)) ||
      (parsed.pseudonyms !== undefined && !Array.isArray(parsed.pseudonyms))
    ) {
      throw new Error("pseudonyms.json has invalid schema");
    }
    const norm = IrbShieldCore.normalizePseudonymStore(parsed);
    if (plugin) {
      plugin._cachedIrbStore = norm;
      plugin._irbStoreError = null;
    }
    return norm;
  } catch (err) {
    const failErr = new Error(`IRB Shield fail-closed: could not parse ${IrbShieldCore.IRB_KEY_PATH} (${(err && err.message) || err}).`);
    if (plugin) {
      plugin._cachedIrbStore = null;
      plugin._irbStoreError = failErr;
    }
    throw failErr;
  }
}

function scrubTextWithActiveIrbShield(app, plugin, input) {
  let out = String(input == null ? "" : input);
  let replacements = 0;
  if (!out) return { text: out, replacements: 0 };
  const store = getActiveIrbStoreSync(app, plugin);
  if (store && store.enabled && Array.isArray(store.entries) && store.entries.length > 0) {
    const res = IrbShieldCore.scrubTextWithShield(out, store);
    if (res && typeof res.text === "string") {
      out = res.text;
      replacements += Math.max(0, Number(res.replacements) || 0);
    }
  }
  const g = typeof window !== "undefined" ? window : globalThis;
  const reg = g && g.__researcherSuiteRegistry;
  if (reg && typeof reg.scrubIrbText === "function") {
    const res = reg.scrubIrbText(out);
    if (typeof res === "string") {
      if (res !== out) replacements++;
      out = res;
    } else if (res && typeof res === "object" && typeof res.text === "string") {
      out = res.text;
      replacements += Math.max(0, Number(res.replacements) || 0);
    }
  }
  return { text: out, replacements };
}

function collectLiveSuiteSnapshot(app, plugin, opts) {
  const o = opts && typeof opts === "object" ? opts : {};
  const targetDoc = resolveTargetDocument(o);
  const detected = detectFocusedSuiteSource(app, targetDoc, o.sourceEl);
  let sourcePluginId = String(o.sourcePluginId || detected.sourcePluginId || "atelier-organon");
  let promotedToSubMode = false;
  if (
    o.sourcePluginId &&
    detected.sourcePluginId &&
    detected.sourcePluginId !== o.sourcePluginId &&
    OrganonCore.resolveSuiteRepoForPlugin(detected.sourcePluginId, "obsidian").id === o.sourcePluginId
  ) {
    sourcePluginId = detected.sourcePluginId;
    promotedToSubMode = true;
  }
  const repoEntry = OrganonCore.resolveSuiteRepoForPlugin(sourcePluginId, "obsidian");
  const pipeCoreRef = typeof AporiaPipelineGuideCore !== "undefined" ? AporiaPipelineGuideCore : null;
  const visualEntry =
    pipeCoreRef && Array.isArray(pipeCoreRef.SUITE_COMPONENT_VISUAL_CATALOG)
      ? pipeCoreRef.SUITE_COMPONENT_VISUAL_CATALOG.find((c) => c && c.id === sourcePluginId)
      : null;
  const sourcePluginName = String(
    (promotedToSubMode ? detected.sourcePluginName : o.sourcePluginName) ||
      (visualEntry && visualEntry.name) ||
      (o.sourcePluginId ? repoEntry.name : detected.sourcePluginName || repoEntry.name) ||
      "Atelier Organon"
  );
  const activeTab = String(o.activeTab || detected.activeTab || "");

  const suiteIds = new Set(
    OrganonCore.SUITE_REPO_CATALOG.filter((e) => e.platform === "obsidian").map((e) => e.id)
  );
  const manifests = (app && app.plugins && app.plugins.manifests) || {};
  const enabledSet = (app && app.plugins && app.plugins.enabledPlugins) || null;
  const loadedPlugins = (app && app.plugins && app.plugins.plugins) || {};

  const installedPlugins = [];
  for (const id of suiteIds) {
    const m = manifests[id];
    if (!m) continue;
    const enabled = enabledSet && typeof enabledSet.has === "function"
      ? enabledSet.has(id)
      : Boolean(loadedPlugins[id]);
    installedPlugins.push({
      id,
      name: m.name || id,
      version: m.version || "",
      enabled,
      platform: "obsidian",
    });
  }

  let liveSync = null;
  try {
    const g = typeof window !== "undefined" ? window : globalThis;
    const reg = g.__researcherSuiteRegistry;
    const zReg = reg && typeof reg.getPlugin === "function" ? reg.getPlugin("taxonomy-zotero-sync") : null;
    const zPlug = loadedPlugins["taxonomy-zotero-sync"];
    const h =
      (zReg && typeof zReg.getHealth === "function" && zReg.getHealth()) ||
      (zPlug && typeof zPlug.getHealth === "function" && zPlug.getHealth()) ||
      null;
    if (h && typeof h === "object") {
      liveSync = {
        localPort: Number(h.localPort) || 23119,
        zoteroLocalOnline: h.zoteroLocalOnline === undefined ? null : Boolean(h.zoteroLocalOnline),
        writeBridgeOnline: h.zoteroWriteBridgeOnline === undefined ? null : Boolean(h.zoteroWriteBridgeOnline),
        writeBridgeVersion: h.writeBridgeVersion || h.zoteroWriteBridgeVersion ? String(h.writeBridgeVersion || h.zoteroWriteBridgeVersion) : "",
        pendingCount: Number(h.pendingLocalEdits || h.pendingCount || 0) || 0,
        syncQueuedCount: h.syncQueuedCount == null ? null : Math.max(0, Number(h.syncQueuedCount) || 0),
        syncErrorCount: Math.max(0, Number(h.syncErrorCount) || 0),
        syncBugErrorCount: Math.max(0, Number(h.syncBugErrorCount) || 0),
        syncUnmatchedCount: Math.max(0, Number(h.syncUnmatchedCount) || 0),
        topSyncError: h.topSyncError ? String(h.topSyncError) : "",
        backgroundAutoSync: h.backgroundAutoSync === undefined ? null : Boolean(h.backgroundAutoSync),
        hasWebApiFallback: Boolean(h.hasWebApiFallback),
      };
    }
  } catch (_) {}

  let studyChronicle = null;
  try {
    const g = typeof window !== "undefined" ? window : globalThis;
    const chronRt =
      (g && g.__aporiaStudyChronicleRuntime) ||
      (typeof getObsidianChronicleRuntime === "function" ? getObsidianChronicleRuntime(app) : null);
    if (chronRt && typeof chronRt.getTrafficLights === "function") {
      const activeChron =
        typeof chronRt.getActiveChronicle === "function"
          ? chronRt.getActiveChronicle()
          : typeof chronRt.getDisplayedChronicle === "function"
          ? chronRt.getDisplayedChronicle()
          : null;
      const lights = chronRt.getTrafficLights(activeChron || undefined);
      if (lights && typeof lights === "object") {
        const stages = Array.isArray(lights.stages) ? lights.stages : [];
        const staleLevels = Array.isArray(lights.staleLevels)
          ? lights.staleLevels
          : stages
              .filter((s) => s && (s.light === "orange" || s.status === "orange"))
              .map((s) => String(s.code || s.levelCode || "").trim())
              .filter(Boolean);
        const orangeCount =
          typeof lights.orangeCount === "number"
            ? lights.orangeCount
            : staleLevels.length;
        const greenCount =
          typeof lights.greenCount === "number"
            ? lights.greenCount
            : stages.filter((s) => s && (s.light === "green" || s.status === "green")).length;
        const rawStudyName = String(
          lights.studyName || (activeChron && activeChron.studyName) || "Active Research Study"
        );
        studyChronicle = {
          studyName: scrubTextWithActiveIrbShield(app, plugin, rawStudyName).text,
          orangeCount,
          greenCount,
          staleLevels,
        };
      }
    }
  } catch (_) {}

  let handymanTotal = 0;
  const handymanCategories = [];
  try {
    const ccLeaves = app && app.workspace ? app.workspace.getLeavesOfType("taxonomy-command-center") : [];
    const audit = ccLeaves && ccLeaves[0] && ccLeaves[0].view && ccLeaves[0].view.handymanAudit;
    if (audit && audit.byCategory) {
      for (const [catId, items] of Object.entries(audit.byCategory)) {
        const cnt = Array.isArray(items) ? items.length : 0;
        if (cnt > 0) {
          handymanTotal += cnt;
          handymanCategories.push({ id: catId, title: catId.replace(/_/g, " "), count: cnt });
        }
      }
    }
  } catch (_) {}

  let fleetDriftCount = null;
  try {
    const vfs = loadedPlugins["vault-fleet-sync"];
    if (vfs && vfs.lastSnapshot && typeof vfs.lastSnapshot.driftCount === "number") {
      fleetDriftCount = vfs.lastSnapshot.driftCount;
    }
  } catch (_) {}

  const rawErrors = Array.isArray(plugin && plugin._suiteErrorRing) ? plugin._suiteErrorRing.slice(-10) : [];
  let irbScrubCount = 0;
  const recentErrors = rawErrors.map((e) => {
    const res = scrubTextWithActiveIrbShield(app, plugin, (e && e.message) || "");
    irbScrubCount += res.replacements;
    return Object.assign({}, e, { message: res.text });
  });
  const activeIssueRes = scrubTextWithActiveIrbShield(app, plugin, String(o.activeIssue || "").trim());
  irbScrubCount += activeIssueRes.replacements;

  let hostVersion = "";
  try {
    if (typeof app !== "undefined" && app && app.appVersion) hostVersion = String(app.appVersion);
    else if (typeof navigator !== "undefined") {
      // Diagnostic-only Obsidian version fallback when app.appVersion is unavailable (never used for feature gating).
      const m = String(navigator.userAgent || "").match(/obsidian\/([0-9.]+)/i);
      if (m) hostVersion = m[1];
    }
  } catch (_) {}

  const rawSnap = {
    platform: "obsidian",
    hostVersion,
    osFamily: detectOsFamily(),
    isMobile: Boolean(Platform && Platform.isMobileApp),
    sourcePluginId,
    sourcePluginName,
    activeTab,
    activeIssue: activeIssueRes.text,
    installedPlugins,
    liveSync,
    studyChronicle,
    handymanTotal,
    handymanCategories,
    fleetDriftCount,
    recentErrors,
  };
  const scrubbed = OrganonCore.scrubSuiteSnapshot(rawSnap);
  return {
    snapshot: scrubbed.snapshot,
    scrubbedCount: scrubbed.scrubbedCount + irbScrubCount,
  };
}

function ensurePluginCart(plugin) {
  const store = typeof getObsidianCaptureCartStore === "function"
    ? getObsidianCaptureCartStore(plugin && plugin.app)
    : null;
  if (store && Array.isArray(store.items)) {
    if (plugin && Array.isArray(plugin._doctorCaptureCart) && plugin._doctorCaptureCart !== store.items) {
      store.items.length = 0;
      for (const it of plugin._doctorCaptureCart) store.items.push(it);
      plugin._doctorCaptureCart = store.items;
    } else if (plugin) {
      plugin._doctorCaptureCart = store.items;
    }
    return store.items;
  }
  if (!plugin) return [];
  if (!Array.isArray(plugin._doctorCaptureCart)) plugin._doctorCaptureCart = [];
  return plugin._doctorCaptureCart;
}

function dataUrlToUint8Array(dataUrl) {
  const parts = String(dataUrl || "").split(",");
  const b64 = parts[1] || "";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function renderRedactedPngDataUrl(origDataUrl, rects, hostDoc) {
  if (!rects || !rects.length) return origDataUrl;
  return new Promise((resolve) => {
    const doc = hostDoc || (typeof activeDocument !== "undefined" ? activeDocument : document);
    const win = (doc && doc.defaultView) || (typeof window !== "undefined" ? window : null);
    const ImgCtor = (win && win.Image) || Image;
    const img = new ImgCtor();
    img.onload = () => {
      try {
        const c = doc.createElement("canvas");
        c.width = img.naturalWidth || img.width;
        c.height = img.naturalHeight || img.height;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0);
        ctx.fillStyle = "#090b10";
        for (const r of rects) {
          ctx.fillRect(r.x * c.width, r.y * c.height, r.w * c.width, r.h * c.height);
        }
        const outUrl = c.toDataURL("image/png");
        c.width = 0;
        c.height = 0;
        resolve(outUrl);
      } catch (_) {
        resolve(origDataUrl);
      }
    };
    img.onerror = () => resolve(origDataUrl);
    img.src = origDataUrl;
  });
}

async function copyTextToClipboard(text, anchorEl) {
  return copyTextInHostWindow(anchorEl || null, String(text == null ? "" : text));
}

async function copyPngDataUrlToClipboard(dataUrl, anchorDoc) {
  try {
    const nodeReq = getDesktopRequire();
    if (nodeReq) {
      const electron = nodeReq("electron");
      if (electron && electron.clipboard && electron.nativeImage && typeof electron.clipboard.writeImage === "function") {
        const img = electron.nativeImage.createFromDataURL(dataUrl);
        if (!img.isEmpty()) {
          electron.clipboard.writeImage(img);
          return true;
        }
      }
    }
  } catch (_) {}
  try {
    const win = (anchorDoc && anchorDoc.defaultView) || (typeof window !== "undefined" ? window : null);
    const nav = (win && win.navigator) || (typeof navigator !== "undefined" ? navigator : null);
    const ClipItem = (win && win.ClipboardItem) || (typeof ClipboardItem === "function" ? ClipboardItem : null);
    if (nav && nav.clipboard && typeof nav.clipboard.write === "function" && typeof ClipItem === "function") {
      const bytes = dataUrlToUint8Array(dataUrl);
      const blob = new Blob([bytes], { type: "image/png" });
      await nav.clipboard.write([new ClipItem({ "image/png": blob })]);
      return true;
    }
  } catch (_) {}
  return false;
}

function downloadCartAttachment(doc, item, app, plugin) {
  try {
    const targetDoc = (doc && doc.body) ? doc : (typeof document !== "undefined" ? document : null);
    if (!targetDoc || !targetDoc.body || !item) return false;
    const win = targetDoc.defaultView || (typeof window !== "undefined" ? window : null);
    const UrlApi = (win && win.URL) || (typeof URL !== "undefined" ? URL : null);
    const filename = String(item.filename || "redacted-capture.png").replace(/[^a-zA-Z0-9._-]/g, "_");
    if (BLOCKED_IRB_FILENAME_RE.test(filename)) return false;
    let href = "";
    let revokeAfter = false;
    if (item.isImage && (item.redactedDataUrl || item.origDataUrl)) {
      const dataUrl = item.redactedDataUrl || item.origDataUrl;
      if (UrlApi && typeof UrlApi.createObjectURL === "function") {
        const bytes = dataUrlToUint8Array(dataUrl);
        const blob = new Blob([bytes], { type: "image/png" });
        href = UrlApi.createObjectURL(blob);
        revokeAfter = true;
      } else {
        href = dataUrl;
      }
    } else if (item.rawBytes instanceof Uint8Array) {
      if (!UrlApi || typeof UrlApi.createObjectURL !== "function") return false;
      let bytesToSave = item.rawBytes;
      const mimeStr = String(item.mimeType || "").toLowerCase();
      const isTextual =
        /^(?:text\/|application\/(?:json|xml|javascript|csv))|\+xml$/i.test(mimeStr) ||
        /\.(?:md|txt|json|log|csv|svg|xml|yml|yaml|html?)$/i.test(filename);
      if (isTextual && !item._alreadyScrubbed) {
        const rawText = new TextDecoder("utf-8", { fatal: false }).decode(item.rawBytes);
        const isIrbSchema = typeof containsIrbShieldSchemaText === "function"
          ? containsIrbShieldSchemaText(rawText)
          : (UNIFIED_IRB_SCHEMA_RE && UNIFIED_IRB_SCHEMA_RE.test(rawText));
        if (isIrbSchema) {
          showWindowAwareNotice(targetDoc, `Blocked export of ${filename}: detected IRB pseudonym-key schema.`);
          return false;
        }
        const diagScrubbed = OrganonCore.scrubDiagnosticText(rawText);
        let cleaned = typeof diagScrubbed === "string" ? diagScrubbed : String((diagScrubbed && diagScrubbed.text) || rawText);
        const irbApp = app || (typeof window !== "undefined" && window.app) || null;
        if (irbApp) {
          const irbRes = scrubTextWithActiveIrbShield(irbApp, plugin || null, cleaned);
          if (irbRes && typeof irbRes.text === "string") cleaned = irbRes.text;
        }
        bytesToSave = new TextEncoder().encode(cleaned);
      }
      const blob = new Blob([bytesToSave], { type: item.mimeType || "application/octet-stream" });
      href = UrlApi.createObjectURL(blob);
      revokeAfter = true;
    } else {
      return false;
    }
    const a = targetDoc.createElement("a");
    a.setAttribute("href", href);
    a.setAttribute("download", filename);
    a.style.display = "none";
    targetDoc.body.appendChild(a);
    a.click();
    a.remove();
    if (revokeAfter && UrlApi && typeof UrlApi.revokeObjectURL === "function") {
      const st = (win && typeof win.setTimeout === "function") ? win.setTimeout.bind(win) : setTimeout;
      st(() => {
        try { UrlApi.revokeObjectURL(href); } catch (_) {}
      }, 1500);
    }
    return true;
  } catch (_) {
    return false;
  }
}

function revealFolderInOs(dirPath) {
  if (!dirPath) return false;
  const nodeReq = getDesktopRequire();
  if (!nodeReq) return false;
  try {
    const electron = nodeReq("electron");
    if (electron && electron.shell && typeof electron.shell.openPath === "function") {
      void electron.shell.openPath(dirPath);
      return true;
    }
  } catch (_) {}
  return false;
}

async function openExternalUrlSafe(url, hostWin, hostDoc) {
  const targetUrl = String(url || "").trim();
  if (!targetUrl || !/^https:\/\//i.test(targetUrl)) return false;
  const nodeReq = getDesktopRequire();
  if (nodeReq) {
    try {
      const electron = nodeReq("electron");
      if (electron && electron.shell && typeof electron.shell.openExternal === "function") {
        await electron.shell.openExternal(targetUrl);
        return true;
      }
    } catch (_) {}
  }
  try {
    const w = hostWin || (hostDoc && hostDoc.defaultView) || (typeof window !== "undefined" ? window : null);
    if (w && typeof w.open === "function") {
      const opened = w.open(targetUrl, "_blank", "noopener,noreferrer");
      if (opened) return true;
    }
  } catch (_) {}
  try {
    const d = hostDoc || (hostWin && hostWin.document) || (typeof document !== "undefined" ? document : null);
    if (d && d.body) {
      const a = d.createElement("a");
      a.setAttribute("href", targetUrl);
      a.setAttribute("target", "_blank");
      a.setAttribute("rel", "noopener noreferrer");
      a.style.display = "none";
      d.body.appendChild(a);
      a.click();
      a.remove();
      return true;
    }
  } catch (_) {}
  return false;
}

function exportCartToTempFolderAndReveal(cart, opts) {
  const nodeReq = getDesktopRequire();
  if (!nodeReq || !Array.isArray(cart) || !cart.length) return null;
  const shouldReveal = !opts || opts.reveal !== false;
  let outDir = "";
  let fsRef = null;
  try {
    const fs = nodeReq("fs");
    fsRef = fs;
    const os = nodeReq("os");
    const path = nodeReq("path");
    outDir = fs.mkdtempSync(path.join(os.tmpdir(), "aporia-atelier-report-"));
    try { fs.chmodSync(outDir, 0o700); } catch (_) {}
    const written = [];
    const resolvedOutDir = path.resolve(outDir);
    for (let i = 0; i < cart.length; i++) {
      const item = cart[i];
      const rawBase = path.basename(String(item.filename || `0${i + 1}_capture.png`));
      const cleanBase = rawBase.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "");
      const safeName = cleanBase || `0${i + 1}_capture.png`;
      const outPath = path.resolve(resolvedOutDir, safeName);
      if (!outPath.startsWith(resolvedOutDir + path.sep)) continue;
      if (item.isImage && (item.redactedDataUrl || item.origDataUrl)) {
        const bytes = dataUrlToUint8Array(item.redactedDataUrl || item.origDataUrl);
        fs.writeFileSync(outPath, bytes, { mode: 0o600 });
        written.push(outPath);
      } else if (item.rawBytes instanceof Uint8Array) {
        let payload = item.rawBytes;
        if (/\.(md|txt|json|log|csv|svg)$/i.test(safeName)) {
          try {
            let txt = new TextDecoder("utf-8").decode(payload);
            if (OrganonCore && typeof OrganonCore.scrubDiagnosticText === "function") {
              const s = OrganonCore.scrubDiagnosticText(txt);
              txt = typeof s === "string" ? s : String((s && s.text) || txt);
            }
            if (opts && opts.app) {
              txt = scrubTextWithActiveIrbShield(opts.app, opts.plugin, txt).text;
            }
            payload = new TextEncoder().encode(txt);
          } catch (scrubErr) {
            if (scrubErr && /IRB Shield fail-closed/i.test(String(scrubErr.message || scrubErr))) {
              throw scrubErr;
            }
          }
        }
        fs.writeFileSync(outPath, payload, { mode: 0o600 });
        written.push(outPath);
      }
    }
    if (shouldReveal) {
      revealFolderInOs(outDir);
    }
    return { outDir, count: written.length };
  } catch (err) {
    if (err && /IRB Shield fail-closed/i.test(String(err.message || err))) {
      if (fsRef && outDir && typeof fsRef.rmSync === "function") {
        try { fsRef.rmSync(outDir, { recursive: true, force: true }); } catch (_) {}
      }
      throw err;
    }
    return null;
  }
}

async function captureRedactedSnapshotToCart(app, plugin, opts) {
  const cart = ensurePluginCart(plugin);
  const doc = resolveTargetDocument(opts);
  if (cart.length >= MAX_CART_ITEMS) {
    showWindowAwareNotice(doc, `Workflow Capture Cart is full (max ${MAX_CART_ITEMS} items). Remove an item or clear the cart first.`);
    return null;
  }
  const snap = collectLiveSuiteSnapshot(app, plugin, opts || {}).snapshot;
  const win = (doc && doc.defaultView) || (typeof window !== "undefined" ? window : null);
  const allDocs = collectAllWorkspaceDocuments(app, doc);
  const veiledBodies = allDocs.map((d) => d && d.body).filter((b) => Boolean(b && b.classList));
  const smartHintRects = typeof collectSensitiveDomHintRects === "function" ? collectSensitiveDomHintRects(doc) : [];
  let stream = null;
  let dataUrl = "";

  const hiddenOverlays = [];
  if (typeof dismissActiveWorkspaceMenu === "function") {
    try { dismissActiveWorkspaceMenu(doc, app); } catch (_) {}
  }

  try {
    for (const d of allDocs) {
      if (!d || typeof d.querySelectorAll !== "function") continue;
      const overlays = d.querySelectorAll(".ao-doc-lightbox-backdrop, .aa-cart-drawer-backdrop, .aa-cart-lightbox-backdrop, .ao-floating-popover, .tpt-layout-popover");
      for (let i = 0; i < overlays.length; i++) {
        const ov = overlays[i];
        if (!ov || !ov.style) continue;
        hiddenOverlays.push({ el: ov, prevVis: ov.style.visibility });
        ov.style.visibility = "hidden";
      }
    }
    for (const b of veiledBodies) {
      b.classList.add("ao-privacy-veil-active");
    }
    // Wait two animation frames + compositor settle on target window (and main window if popout)
    await waitPaintFrames(win, 80);
    if (typeof window !== "undefined" && window && win !== window) {
      await waitPaintFrames(window, 35);
    }

    // Path 1 (Desktop Primary): Native Electron capturePage() — matches target window across main & popouts
    const remote = getDesktopElectronRemote();
    if (remote) {
      let targetWin = null;
      const mainWin = typeof remote.getCurrentWindow === "function" ? remote.getCurrentWindow() : null;
      const isMainDoc = typeof document !== "undefined" && doc === document;
      if (isMainDoc && mainWin) {
        targetWin = mainWin;
      } else if (remote.BrowserWindow && typeof remote.BrowserWindow.getAllWindows === "function") {
        const allWins = (remote.BrowserWindow.getAllWindows() || []).filter((w) => {
          if (!mainWin) return true;
          try { return w.id !== mainWin.id; } catch (_) { return w !== mainWin; }
        });
        const docTitle = String((doc && doc.title) || "").trim();
        targetWin = allWins.find((w) => {
          try { return typeof w.isFocused === "function" && w.isFocused(); } catch (_) { return false; }
        }) || null;
        if (!targetWin && docTitle) {
          targetWin = allWins.find((w) => {
            try { return typeof w.getTitle === "function" && w.getTitle() === docTitle; } catch (_) { return false; }
          }) || null;
        }
        if (!targetWin && typeof remote.BrowserWindow.getFocusedWindow === "function") {
          const focused = remote.BrowserWindow.getFocusedWindow();
          if (focused && (!mainWin || focused.id !== mainWin.id)) {
            targetWin = focused;
          }
        }
        if (!targetWin && allWins.length === 1) {
          targetWin = allWins[0];
        }
      }
      const currentWin = targetWin || mainWin;
      if (currentWin && typeof currentWin.capturePage === "function") {
        const nativeImg = await currentWin.capturePage();
        if (nativeImg && typeof nativeImg.toDataURL === "function") {
          dataUrl = nativeImg.toDataURL();
        }
      }
    }

    // Path 2 (Fallback): Standard getDisplayMedia if non-Electron browser host supports it
    if (!dataUrl && typeof navigator !== "undefined" && navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === "function") {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { preferCurrentTab: true },
        audio: false,
      });
      const video = doc.createElement("video");
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      await new Promise((r) => setTimeout(r, 80));
      const w = video.videoWidth || 1280;
      const h = video.videoHeight || 720;
      const canvas = doc.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0, w, h);
      dataUrl = canvas.toDataURL("image/png");
    }

    if (!dataUrl || !dataUrl.startsWith("data:image/")) {
      showWindowAwareNotice(doc, "Screen capture is unavailable on this device — use 'Attach File(s)' or Ctrl+V paste instead.");
      return null;
    }

    playCameraShutterSound();
    triggerShutterFlash(doc);

    const entry = {
      id: "cap-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      filename: OrganonCore.buildCaptureFilename(cart.length + 1, snap.sourcePluginId, snap.activeTab, "png"),
      sourcePluginId: snap.sourcePluginId,
      sourcePluginName: snap.sourcePluginName,
      activeTab: snap.activeTab,
      caption: (opts && opts.caption) || "",
      isImage: true,
      redacted: true,
      blurVeilApplied: true,
      rects: [],
      smartHintRects,
      origDataUrl: dataUrl,
      redactedDataUrl: dataUrl,
      mimeType: "image/png",
    };
    cart.push(entry);
    try {
      const st = typeof getObsidianCaptureCartStore === "function" ? getObsidianCaptureCartStore(app) : null;
      if (st) st.lastActiveCompartment = "snaps";
    } catch (_) {}
    if (typeof notifyCaptureCartChanged === "function") notifyCaptureCartChanged(app);
    showWindowAwareNotice(doc, `📸 Captured privacy-blurred step #${cart.length} (${entry.filename}) into Capture Cart.`);
    return entry;
  } catch (err) {
    const name = err && err.name ? String(err.name) : "";
    const msg = name === "NotAllowedError"
      ? "Screen capture cancelled."
      : "Screen capture unavailable on this device — use 'Attach File(s)' or Ctrl+V paste instead.";
    showWindowAwareNotice(doc, msg);
    return null;
  } finally {
    if (stream) {
      try { stream.getTracks().forEach((t) => t.stop()); } catch (_) {}
    }
    for (const b of veiledBodies) {
      try { b.classList.remove("ao-privacy-veil-active"); } catch (_) {}
    }
    for (const h of hiddenOverlays) {
      try { h.el.style.visibility = h.prevVis; } catch (_) {}
    }
  }
}

class OrganonSuiteDoctorGuideModal extends AporiaStudioGuideModal {
  constructor(app, plugin, opts) {
    const o = opts && typeof opts === "object" ? opts : {};
    const tDoc = resolveTargetDocument(o);
    super(app, "suite-doctor", {
      targetDoc: tDoc,
      initialTab: o.initialTab || "troubleshoot",
      modalClass: "ao-help-modal-shell ao-doc-guide-modal-shell",
      onBetaClick: () => {
        this.close();
        const activeDoc = this.plugin && this.plugin._activeDoctorModal;
        if (activeDoc && activeDoc.containerEl && activeDoc.containerEl.isConnected) {
          activeDoc.activeTab = "issue";
          activeDoc.render();
        } else if (this.plugin && typeof this.plugin.openGitHubIssueReporter === "function") {
          this.plugin.openGitHubIssueReporter({ targetDoc: this.targetDoc });
        }
      },
    });
    this.plugin = plugin;
    this.targetDoc = tDoc;
  }
}

class OrganonSuiteDoctorModal extends Modal {
  constructor(app, plugin, opts) {
    super(app);
    this.plugin = plugin;
    this.opts = opts && typeof opts === "object" ? opts : {};
    this.targetDoc = resolveTargetDocument(this.opts);
    this.opts = Object.assign({}, this.opts, { targetDoc: this.targetDoc });
    this.activeTab = this.opts.initialTab === "issue" ? "issue" : "doctor";
    this.issueType = OrganonCore.normalizeIssueType(this.opts.issueType || "bug");
    this.busy = false;
    this.messages = [];
    this.editingCartItemId = null;
    this._pasteHandler = null;
    this._lightboxCleanup = null;
    this._focusTimer = null;
    this._closed = false;
    this.scrubInfo = collectLiveSuiteSnapshot(app, plugin, this.opts);
    this.snapshot = this.scrubInfo.snapshot;
    this.initialDetectedId = this.snapshot.sourcePluginId;
    this.userScopedComponent = null;

    const repoDef = OrganonCore.resolveSuiteRepoForPlugin(this.snapshot.sourcePluginId, "obsidian");
    const savedDraft = (plugin && plugin._doctorDraftState && typeof plugin._doctorDraftState === "object")
      ? plugin._doctorDraftState
      : null;
    this.issueRepoId = (savedDraft && savedDraft.issueRepoId && !this.opts.sourcePluginId)
      ? savedDraft.issueRepoId
      : (this.snapshot.sourcePluginId || repoDef.id);
    this.issueTitle = (savedDraft && savedDraft.issueTitle)
      ? savedDraft.issueTitle
      : (this.snapshot.activeIssue ? `[${this.snapshot.sourcePluginName || repoDef.name}] ${this.snapshot.activeIssue.slice(0, 72)}` : "");
    this.issueSummary = (savedDraft && savedDraft.issueSummary)
      ? savedDraft.issueSummary
      : (this.snapshot.activeIssue || "");
    this.issueSteps = (savedDraft && savedDraft.issueSteps) ? savedDraft.issueSteps : "";
    this.issueContextTags = Array.isArray(savedDraft && savedDraft.issueContextTags)
      ? savedDraft.issueContextTags.slice()
      : [];
    this.issueDoctorNotes = "";

    const initialDiag = OrganonCore.runOfflineSuiteDoctor(this.snapshot, this.opts.initialPrompt || this.snapshot.activeIssue || "");
    this.messages.push({
      role: "assistant",
      mode: "offline",
      content: initialDiag.replyMarkdown,
      actions: initialDiag.suggestedActions,
    });
    this.issueDoctorNotes = initialDiag.findings.join("\n");
  }

  persistDraftState() {
    if (!this.plugin) return;
    this.plugin._doctorDraftState = {
      issueRepoId: this.issueRepoId || "",
      issueTitle: this.issueTitle || "",
      issueSummary: this.issueSummary || "",
      issueSteps: this.issueSteps || "",
      issueContextTags: Array.isArray(this.issueContextTags) ? this.issueContextTags.slice() : [],
    };
  }

  clearDraftState() {
    const repoDef = OrganonCore.resolveSuiteRepoForPlugin(this.snapshot.sourcePluginId, "obsidian");
    this.issueRepoId = this.snapshot.sourcePluginId || repoDef.id;
    this.issueTitle = "";
    this.issueSummary = "";
    this.issueSteps = "";
    this.issueContextTags = [];
    if (this.plugin) this.plugin._doctorDraftState = null;
  }

  getCart() {
    return ensurePluginCart(this.plugin);
  }

  onOpen() {
    if (this.targetDoc && this.targetDoc.body && this.containerEl && this.containerEl.ownerDocument !== this.targetDoc) {
      try { this.targetDoc.body.appendChild(this.containerEl); } catch (_) {}
    }
    this.modalEl.addClass("ao-doctor-modal");
    if (this.containerEl && this.containerEl.classList) {
      this.containerEl.classList.add("ao-doctor-modal-container");
    }
    if (this.scope && typeof this.scope.register === "function") {
      this.scope.register([], "Escape", (ev) => {
        const doc = (this.containerEl && this.containerEl.ownerDocument) || this.targetDoc || (typeof document !== "undefined" ? document : null);
        if ((ev && ev.__aaEscapeHandled) || (doc && doc.__aaModalClosedOnTick)) {
          return false;
        }
        if (doc) {
          const allModals = Array.from(doc.querySelectorAll(".modal-container")).filter((c) => c && c.isConnected);
          const myContainer = this.containerEl || (this.modalEl && this.modalEl.closest ? this.modalEl.closest(".modal-container") : null);
          if (allModals.length > 1 && myContainer && allModals[allModals.length - 1] !== myContainer) {
            return false;
          }
          doc.__aaModalClosedOnTick = true;
          queueMicrotask(() => {
            try { doc.__aaModalClosedOnTick = false; } catch (_) {}
          });
        }
        if (ev) ev.__aaEscapeHandled = true;
        this.close();
        return false;
      });
    }
    this._pasteDoc = this.targetDoc || this.contentEl.ownerDocument;
    this._pasteHandler = (ev) => {
      if (this.activeTab !== "issue" || !ev || !ev.clipboardData) return;
      const types = Array.from(ev.clipboardData.types || []);
      const hasText = types.includes("text/plain") && Boolean(ev.clipboardData.getData && ev.clipboardData.getData("text/plain"));
      if (isEditablePasteTarget(ev.target) && hasText) return;
      const candidateFiles = [];
      const items = ev.clipboardData.items;
      if (items && items.length) {
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          if (it && ((it.type && it.type.startsWith("image/") && !/svg/i.test(it.type)) || it.kind === "file")) {
            const f = typeof it.getAsFile === "function" ? it.getAsFile() : null;
            if (f && ((f.type && f.type.startsWith("image/") && !/svg/i.test(f.type)) || /\.(png|jpe?g|webp|gif|svg)$/i.test(f.name || ""))) {
              candidateFiles.push(f);
            }
          }
        }
      }
      if (!candidateFiles.length && ev.clipboardData.files && ev.clipboardData.files.length) {
        for (let i = 0; i < ev.clipboardData.files.length; i++) {
          const f = ev.clipboardData.files[i];
          if (f && ((f.type && f.type.startsWith("image/") && !/svg/i.test(f.type)) || /\.(png|jpe?g|webp|gif|svg)$/i.test(f.name || ""))) {
            candidateFiles.push(f);
          }
        }
      }
      if (candidateFiles.length) {
        ev.preventDefault();
        void this.addFilesToCart([candidateFiles[0]]);
      }
    };
    if (this._pasteDoc) this._pasteDoc.addEventListener("paste", this._pasteHandler);
    this._cartStoreUnsub = null;
    try {
      const st = typeof getObsidianCaptureCartStore === "function"
        ? getObsidianCaptureCartStore(this.app)
        : ((typeof window !== "undefined" ? window : globalThis) || {}).__aporiaCaptureCartStore;
      if (st && st.listeners && typeof st.listeners.add === "function") {
        const onCartEvt = () => {
          if (this._closed || !this.contentEl || !this.contentEl.isConnected) {
            try { st.listeners.delete(onCartEvt); } catch (_) {}
            return;
          }
          if (this.activeTab === "issue") this.render();
        };
        st.listeners.add(onCartEvt);
        this._cartStoreUnsub = () => { try { st.listeners.delete(onCartEvt); } catch (_) {} };
      }
    } catch (_) {}
    this._closed = false;
    this.render();
    void loadVaultIrbStoreAsync(this.app, this.plugin)
      .then((store) => {
        if (this._closed || !store || !store.enabled || !store.entries.length) return;
        this.refreshTelemetry();
        if (this.activeTab === "issue") this.render();
      })
      .catch(() => {});
    if (this.opts.initialPrompt && this.opts.autoSend) {
      void this.handleUserQuestion(this.opts.initialPrompt);
    }
  }

  closeFullResLightbox() {
    if (typeof this._lightboxCleanup === "function") {
      const fn = this._lightboxCleanup;
      this._lightboxCleanup = null;
      fn();
    }
  }

  flushRedactorCleanups() {
    if (!this._redactorCleanups) return;
    for (const fn of Array.from(this._redactorCleanups)) {
      try { if (typeof fn === "function") fn(); } catch (_) {}
    }
    this._redactorCleanups.clear();
  }

  onClose() {
    this._closed = true;
    this.flushRedactorCleanups();
    this.closeFullResLightbox();
    if (typeof this._cartStoreUnsub === "function") {
      this._cartStoreUnsub();
      this._cartStoreUnsub = null;
    }
    if (this._focusTimer) {
      try {
        const win = (this.targetDoc && this.targetDoc.defaultView) || (typeof window !== "undefined" ? window : null);
        const cancel = win && typeof win.clearTimeout === "function" ? win.clearTimeout.bind(win) : clearTimeout;
        cancel(this._focusTimer);
      } catch (_) {}
      this._focusTimer = null;
    }
    if (this._pasteHandler && this._pasteDoc) {
      this._pasteDoc.removeEventListener("paste", this._pasteHandler);
    }
    this._pasteDoc = null;
    this._pasteHandler = null;
    this.contentEl.empty();
  }

  refreshTelemetry() {
    const nextOpts = this.userScopedComponent
      ? Object.assign({}, this.opts, {
          sourcePluginId: this.userScopedComponent.id,
          sourcePluginName: this.userScopedComponent.name,
        })
      : this.opts;
    this.scrubInfo = collectLiveSuiteSnapshot(this.app, this.plugin, nextOpts);
    this.snapshot = this.scrubInfo.snapshot;
  }

  async addFilesToCart(fileList) {
    const cart = this.getCart();
    const files = Array.from(fileList || []);
    const hostDoc = this.targetDoc || (this.contentEl && this.contentEl.ownerDocument);
    const IRB_TEXT_SCHEMA_RE = UNIFIED_IRB_SCHEMA_RE || /(?:"schemaVersion"\s*:\s*"irb-key|"pseudonyms"\s*:\s*\[|"entries"\s*:\s*\[|"participants"\s*:\s*\[|"(?:real|realName)"\s*:\s*"[^"]+"\s*,\s*"pseudonym"\s*:)/i;
    this._cartReservedSlots = Number(this._cartReservedSlots) || 0;
    let added = 0;
    for (const file of files) {
      if (cart.length + this._cartReservedSlots >= MAX_CART_ITEMS) {
        showWindowAwareNotice(hostDoc, `Cart limit (${MAX_CART_ITEMS}) reached.`);
        break;
      }
      const rawFileName = String((file && file.name) || "");
      const compositePath = [rawFileName, file && file.path, file && file.webkitRelativePath, file && file.mozFullPath].filter(Boolean).join(" ");
      if (BLOCKED_IRB_FILENAME_RE.test(compositePath)) {
        showWindowAwareNotice(
          hostDoc,
          `Blocked IRB-sensitive file (${rawFileName || "IRB key"}): local pseudonym mappings and IRB key files can never be attached to GitHub reports.`
        );
        continue;
      }
      if (file.size > 12 * 1024 * 1024) {
        showWindowAwareNotice(hostDoc, `Skipped ${rawFileName || "file"} (> 12 MB).`);
        continue;
      }
      const extMatch = rawFileName.match(/\.([a-z0-9]{1,8})$/i);
      const mime = String((file && file.type) || "").toLowerCase();
      let ext = extMatch ? extMatch[1].toLowerCase() : "";
      if (!ext && mime.startsWith("image/")) {
        if (mime.includes("svg")) ext = "svg";
        else if (mime.includes("jpeg") || mime.includes("jpg")) ext = "jpg";
        else if (mime.includes("webp")) ext = "webp";
        else if (mime.includes("gif")) ext = "gif";
        else if (mime.includes("png")) ext = "png";
      }
      if (!ext || !ALLOWED_CART_EXT_RE.test(ext)) {
        showWindowAwareNotice(
          hostDoc,
          `Skipped ${rawFileName || "file"}: unsupported file type (allowed: PNG, JPG, WebP, GIF, SVG, PDF, MD, TXT, JSON, LOG, CSV).`
        );
        continue;
      }
      const isRasterImage = RASTER_IMAGE_EXT_RE.test(ext) && !/svg/i.test(mime);
      const slotIdx = cart.length + this._cartReservedSlots + 1;
      const safeName = rawFileName && rawFileName !== "image.png"
        ? `${String(slotIdx).padStart(2, "0")}_${rawFileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 52)}`
        : OrganonCore.buildCaptureFilename(slotIdx, this.issueRepoId || this.snapshot.sourcePluginId, "pasted", ext);

      this._cartReservedSlots += 1;
      try {
        if (isRasterImage) {
          const headAb = await (typeof file.slice === "function" ? file.slice(0, 16) : file).arrayBuffer();
          if (!hasValidRasterMagicBytes(new Uint8Array(headAb))) {
            showWindowAwareNotice(hostDoc, `Skipped ${rawFileName || "file"}: invalid raster image signature.`);
            continue;
          }
          const dataUrl = await new Promise((resolve) => {
            const r = new FileReader();
            r.onload = () => resolve(String(r.result || ""));
            r.onerror = () => resolve("");
            r.readAsDataURL(file);
          });
          if (!dataUrl || cart.length >= MAX_CART_ITEMS) continue;
          const entry = {
            id: "att-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
            filename: safeName,
            sourcePluginId: this.issueRepoId || this.snapshot.sourcePluginId,
            sourcePluginName: this.snapshot.sourcePluginName,
            activeTab: this.snapshot.activeTab,
            caption: "",
            isImage: true,
            redacted: false,
            blurVeilApplied: false,
            rects: [],
            origDataUrl: dataUrl,
            redactedDataUrl: dataUrl,
            mimeType: file.type || "image/png",
          };
          cart.push(entry);
          this.editingCartItemId = entry.id;
          added++;
        } else {
          const ab = await file.arrayBuffer();
          const u8 = new Uint8Array(ab);
          if (/\.(json|md|txt|csv|log|svg)$/i.test(safeName)) {
            const sample = new TextDecoder("utf-8").decode(u8.subarray(0, 65536));
            if (IRB_TEXT_SCHEMA_RE.test(sample)) {
              showWindowAwareNotice(hostDoc, `Blocked ${rawFileName || "file"}: detected IRB pseudonym key schema inside file.`);
              continue;
            }
          }
          if (cart.length >= MAX_CART_ITEMS) continue;
          cart.push({
            id: "att-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
            filename: safeName,
            sourcePluginId: this.issueRepoId || this.snapshot.sourcePluginId,
            sourcePluginName: this.snapshot.sourcePluginName,
            activeTab: this.snapshot.activeTab,
            caption: "",
            isImage: false,
            redacted: false,
            rawBytes: u8,
            mimeType: file.type || (ext === "svg" ? "image/svg+xml" : "application/octet-stream"),
          });
          added++;
        }
      } finally {
        this._cartReservedSlots = Math.max(0, this._cartReservedSlots - 1);
      }
    }
    if (added > 0) {
      if (typeof notifyCaptureCartChanged === "function") notifyCaptureCartChanged(this.app);
      showWindowAwareNotice(hostDoc, `Added ${added} attachment(s) to Capture Cart.`);
      this.render();
    }
  }

  hasLiveHttpProvider() {
    const pid = this.plugin && this.plugin.settings ? this.plugin.settings.defaultProvider || "gemini" : "gemini";
    const preset = OrganonCore.getProviderPreset(pid);
    if (preset.kind !== "http") return false;
    if (pid === "ollama" || pid === "lmstudio") return true;
    return Boolean(this.plugin && typeof this.plugin.getApiKeyForProvider === "function" && this.plugin.getApiKeyForProvider(pid));
  }

  async executeDoctorAction(act) {
    if (!act || !act.action) return;
    const hostDoc = this.targetDoc || (this.contentEl && this.contentEl.ownerDocument);
    const actionId = String(act.action).trim().toLowerCase();
    if (!OrganonCore.ALLOWED_DOCTOR_ACTIONS.includes(actionId)) {
      showWindowAwareNotice(hostDoc, "Blocked non-allowlisted action.");
      return;
    }
    const cmds = (this.app && this.app.commands && this.app.commands.commands) || {};
    const execCmd = (id) => {
      if (cmds[id]) {
        this.app.commands.executeCommandById(id);
        return true;
      }
      return false;
    };
    const loaded = (this.app && this.app.plugins && this.app.plugins.plugins) || {};

    switch (act.action) {
      case "open-handyman":
      case "run-handyman-sweep": {
        this.close();
        if (!execCmd("taxonomy-pdf-triage:open-handyman-workbench")) {
          if (loaded["taxonomy-pdf-triage"] && typeof loaded["taxonomy-pdf-triage"].activateCommandCenterView === "function") {
            loaded["taxonomy-pdf-triage"].activateCommandCenterView("cockpit");
          } else {
            showWindowAwareNotice(hostDoc, "Taxonomy Triage (Command Center) is not enabled in this vault.");
          }
        }
        return;
      }
      case "open-sync-settings": {
        const z = loaded["taxonomy-zotero-sync"];
        if (z && typeof z.openSyncSettingsModal === "function") {
          this.close();
          z.openSyncSettingsModal();
          return;
        }
        if (execCmd("taxonomy-zotero-sync:open-sync-settings")) {
          this.close();
          return;
        }
        showWindowAwareNotice(hostDoc, "Zotero Desk is not enabled in this vault.");
        return;
      }
      case "flush-zotero-queue": {
        const z = loaded["taxonomy-zotero-sync"];
        if (z && typeof z.flushPendingLocalEdits === "function") {
          showWindowAwareNotice(hostDoc, "Flushing Zotero Desk 2-way sync queue…");
          try {
            await z.flushPendingLocalEdits({ interactive: true, retryFailed: true });
            this.refreshTelemetry();
            this.render();
          } catch (err) {
            showWindowAwareNotice(hostDoc, "Flush failed: " + (err && err.message ? err.message : String(err)));
          }
          return;
        }
        showWindowAwareNotice(hostDoc, "Zotero Desk is not enabled in this vault.");
        return;
      }
      case "clear-zotero-unmatched": {
        const z = loaded["taxonomy-zotero-sync"];
        if (z && typeof z.clearUnmatchedQueueEntries === "function") {
          try {
            const removed = await z.clearUnmatchedQueueEntries();
            showWindowAwareNotice(
              hostDoc,
              removed > 0
                ? `Cleared ${removed} unmatched (404) sync queue item(s). Your markdown files were not modified.`
                : "No unmatched (404) sync queue items remained."
            );
            this.refreshTelemetry();
            this.messages.push({
              role: "assistant",
              mode: "offline",
              content:
                removed > 0
                  ? `**Direct Answer:** Cleared ${removed} unmatched \`HTTP 404\` queue item(s) whose parent keys do not exist in the active Zotero library. Your vault notes were left untouched, and Zotero Desk's status indicator has refreshed.`
                  : "**Direct Answer:** No unmatched `HTTP 404` items remained in the sync queue.",
              actions: [
                { id: "open-sync-post-clear", action: "open-sync-settings", pluginId: "taxonomy-zotero-sync", label: "Open Sync Settings" },
              ],
            });
            this.render();
            this.scrollFeedToBottom();
          } catch (err) {
            showWindowAwareNotice(hostDoc, "Clear failed: " + (err && err.message ? err.message : String(err)));
          }
          return;
        }
        showWindowAwareNotice(hostDoc, "Zotero Desk is not enabled in this vault.");
        return;
      }
      case "open-plugin-settings": {
        const targetId = act.pluginId || this.snapshot.sourcePluginId || "atelier-organon";
        if (this.app && this.app.setting && typeof this.app.setting.open === "function") {
          this.close();
          this.app.setting.open();
          if (typeof this.app.setting.openTabById === "function") {
            this.app.setting.openTabById(targetId);
          }
        }
        return;
      }
      case "open-fleet-matrix": {
        const hostDoc = this.targetDoc || (this.contentEl && this.contentEl.ownerDocument);
        const vfs = loaded["vault-fleet-sync"];
        if (vfs && typeof vfs.activateMatrixView === "function") {
          this.close();
          vfs.activateMatrixView();
          return;
        }
        if (execCmd("vault-fleet-sync:open-fleet-matrix")) {
          this.close();
          return;
        }
        if (this.app && this.app.setting && typeof this.app.setting.open === "function") {
          this.close();
          this.app.setting.open();
          if (typeof this.app.setting.openTabById === "function") {
            this.app.setting.openTabById(act.pluginId || "vault-fleet-sync");
          }
          return;
        }
        showWindowAwareNotice(hostDoc, "Vault Fleet Sync is not enabled in this vault.");
        return;
      }
      case "open-command-center": {
        const cc = loaded["taxonomy-pdf-triage"];
        if (cc && typeof cc.activateCommandCenterView === "function") {
          this.close();
          cc.activateCommandCenterView(act.tab || "cockpit");
          return;
        }
        if (execCmd("taxonomy-pdf-triage:open-command-center")) {
          this.close();
          return;
        }
        new Notice("Command Center is not enabled in this vault.");
        return;
      }
      case "open-quick-guide": {
        const pid = act.pluginId || this.snapshot.sourcePluginId || "atelier-organon";
        const guideCmd = Object.keys(cmds).find((k) => k.startsWith(pid + ":") && /guide/i.test(k));
        if (guideCmd) {
          this.close();
          execCmd(guideCmd);
          return;
        }
        this.plugin.openQuickGuideModal();
        return;
      }
      case "prepare-github-issue": {
        if (act.pluginId) {
          const r = OrganonCore.resolveSuiteRepoForPlugin(act.pluginId, "obsidian");
          this.issueRepoId = r.id;
        }
        this.activeTab = "issue";
        this.render();
        return;
      }
      case "copy-redacted-bug-report": {
        const hostDoc = this.targetDoc || (this.contentEl && this.contentEl.ownerDocument);
        try {
          await loadVaultIrbStoreAsync(this.app, this.plugin);
          const draft = this.buildCurrentIssueDraft({ clipboardImageReady: false });
          const ok = await copyTextToClipboard(draft.body, this.contentEl || hostDoc);
          showWindowAwareNotice(hostDoc, ok ? "Copied privacy-scrubbed diagnostic report to clipboard." : "Could not access clipboard.");
        } catch (irbErr) {
          showWindowAwareNotice(hostDoc, String((irbErr && irbErr.message) || irbErr), 6500);
        }
        return;
      }
      default:
        showWindowAwareNotice(this.targetDoc || (this.contentEl && this.contentEl.ownerDocument), "Action not available on this host: " + act.action);
    }
  }

  buildCurrentIssueDraft(opts) {
    const o = opts && typeof opts === "object" ? opts : {};
    const cart = this.getCart();
    let irbReplacements = 0;
    const scrubIrb = (txt) => {
      const res = scrubTextWithActiveIrbShield(this.app, this.plugin, txt);
      irbReplacements += res.replacements;
      return res.text;
    };

    const snap = this.snapshot && typeof this.snapshot === "object"
      ? Object.assign({}, this.snapshot, {
          activeIssue: scrubIrb(this.snapshot.activeIssue || ""),
          recentErrors: Array.isArray(this.snapshot.recentErrors)
            ? this.snapshot.recentErrors.map((e) => Object.assign({}, e, { message: scrubIrb((e && e.message) || "") }))
            : [],
          studyChronicle:
            this.snapshot.studyChronicle && typeof this.snapshot.studyChronicle === "object"
              ? Object.assign({}, this.snapshot.studyChronicle, {
                  studyName: scrubIrb(this.snapshot.studyChronicle.studyName || ""),
                })
              : null,
        })
      : this.snapshot;

    const draft = OrganonCore.buildRedactedGitHubIssueDraft({
      issueType: this.issueType,
      sourcePluginId: this.issueRepoId || (snap && snap.sourcePluginId),
      title: scrubIrb(this.issueTitle),
      summary: scrubIrb(this.issueSummary),
      steps: scrubIrb(this.issueSteps),
      contextTags: Array.isArray(this.issueContextTags) ? this.issueContextTags : [],
      doctorNotes: scrubIrb(this.issueDoctorNotes),
      clipboardImageReady: o.clipboardImageReady === true,
      attachments: cart.map((c, idx) => ({
        index: idx + 1,
        filename: scrubIrb(c.filename || ""),
        sourcePluginName: scrubIrb(c.sourcePluginName || ""),
        activeTab: scrubIrb(c.activeTab || ""),
        caption: scrubIrb(c.caption || ""),
        isImage: Boolean(c.isImage && !/\.svg$/i.test(String(c.filename || ""))),
        redacted: Boolean(c.redacted || (c.rects && c.rects.length > 0)),
      })),
      snapshot: snap,
    });
    draft.scrubbedCount = (draft.scrubbedCount || 0) + irbReplacements;
    return draft;
  }

  async handleUserQuestion(rawQuestion) {
    const q = String(rawQuestion || "").trim();
    if (!q || this.busy) return;
    this.busy = true;
    this.refreshTelemetry();
    this.messages.push({ role: "user", content: q });
    this.render();
    this.scrollFeedToBottom();

    try {
      if (!this.hasLiveHttpProvider()) {
        const off = OrganonCore.runOfflineSuiteDoctor(this.snapshot, q);
        this.messages.push({
          role: "assistant",
          mode: "offline",
          content:
            off.replyMarkdown +
            "\n\n_Running in `$0.00` Offline Doctor mode — configure any HTTP/Ollama provider in Atelier Organon Settings for conversational AI troubleshooting._",
          actions: off.suggestedActions,
        });
        this.issueDoctorNotes = off.findings.concat(off.recommendations.slice(0, 2)).join("\n");
      } else {
        const pid = this.plugin.settings.defaultProvider || "gemini";
        const model = this.plugin.settings.defaultModel || OrganonCore.getProviderPreset(pid).defaultModel;
        const apiKey = this.plugin.getApiKeyForProvider(pid);
        const baseUrl = this.plugin.getBaseUrlForProvider(pid);
        const isLocal = (pid === "ollama" || pid === "lmstudio") && isLoopbackBaseUrl(baseUrl);
        if (!isLocal) {
          await loadVaultIrbStoreAsync(this.app, this.plugin);
        }
        const rawSysPrompt = OrganonCore.buildSuiteDoctorSystemPrompt(this.snapshot);
        const sysPrompt = isLocal ? rawSysPrompt : scrubTextWithActiveIrbShield(this.app, this.plugin, rawSysPrompt).text;
        const historyMsgs = this.messages
          .slice(-6)
          .map((m) => {
            const rawContent = String(m.content || "").slice(0, 2000);
            const cleanContent = isLocal ? rawContent : scrubTextWithActiveIrbShield(this.app, this.plugin, rawContent).text;
            return { role: m.role === "assistant" ? "assistant" : "user", content: cleanContent };
          });
        const req = OrganonCore.buildProviderHttpRequest({
          providerId: pid,
          model,
          apiKey,
          baseURL: baseUrl,
          systemPrompt: sysPrompt,
          messages: historyMsgs,
          maxTokens: 1100,
        });
        const resp = await requestUrl({
          url: req.url,
          method: req.method || "POST",
          headers: req.headers,
          body: typeof req.body === "string" ? req.body : JSON.stringify(req.body),
          throw: false,
        });
        const parsed = resp.status >= 200 && resp.status < 300
          ? OrganonCore.parseProviderHttpResponse(pid, resp.status, resp.json, resp.text)
          : { ok: false, text: "" };
        const replyText = String(parsed.text || "").trim();
        if (resp.status >= 200 && resp.status < 300 && parsed.ok && replyText) {
          const parsedActs = OrganonCore.extractDoctorActions(replyText);
          const cleanReply =
            typeof OrganonCore.stripDoctorActionBlocks === "function"
              ? OrganonCore.stripDoctorActionBlocks(replyText)
              : replyText;
          if (!parsedActs.some((a) => a.action === "prepare-github-issue")) {
            parsedActs.push({ id: "auto-issue", action: "prepare-github-issue", label: "Prepare GitHub Report" });
          }
          this.messages.push({
            role: "assistant",
            mode: "live",
            meta: `${OrganonCore.getProviderPreset(pid).label} · ${model}`,
            content: cleanReply || "Suggested repair actions are ready below.",
            actions: parsedActs,
          });
          this.issueDoctorNotes = (cleanReply || replyText).replace(/```[\s\S]*?```/g, "").trim().slice(0, 700);
        } else {
          const off = OrganonCore.runOfflineSuiteDoctor(this.snapshot, q);
          this.messages.push({
            role: "assistant",
            mode: "offline",
            content:
              `> Live provider returned ${resp.status >= 200 && resp.status < 300 ? "an empty or unparseable payload" : "HTTP " + resp.status}. Falling back to Offline Suite Doctor ($0.00):\n\n` +
              off.replyMarkdown,
            actions: off.suggestedActions,
          });
        }
      }
    } catch (err) {
      const off = OrganonCore.runOfflineSuiteDoctor(this.snapshot, q);
      const rawErr = OrganonCore.scrubDiagnosticText(err && err.message ? err.message : String(err)).text;
      const errNote = /ERR_PROXY_CONNECTION_FAILED/i.test(rawErr)
        ? `Cloud AI provider unreachable (\`ERR_PROXY_CONNECTION_FAILED\` — local proxy or network unavailable). Running **$0.00 Offline Suite Doctor** analysis instead:`
        : `Cloud AI provider unavailable (\`${rawErr}\`). Running **$0.00 Offline Suite Doctor** analysis instead:`;
      this.messages.push({
        role: "assistant",
        mode: "offline",
        content: `> ${errNote}\n\n` + off.replyMarkdown,
        actions: off.suggestedActions,
      });
    } finally {
      this.busy = false;
      this.render();
      this.scrollFeedToBottom();
    }
  }

  scrollFeedToBottom() {
    const pin = () => {
      if (this._closed || !this.contentEl) return;
      const feed = this.contentEl.querySelector(".ao-doc-feed");
      if (!feed) return;
      if (typeof feed.scrollTo === "function") {
        try {
          feed.scrollTo({ top: feed.scrollHeight, behavior: "instant" });
          return;
        } catch (_) {}
      }
      feed.scrollTop = feed.scrollHeight;
    };
    pin();
    const hostWin = (this.targetDoc && this.targetDoc.defaultView) || (typeof window !== "undefined" ? window : null);
    const raf = hostWin && typeof hostWin.requestAnimationFrame === "function" ? hostWin.requestAnimationFrame.bind(hostWin) : null;
    if (raf) {
      raf(() => {
        pin();
        raf(pin);
      });
    }
    const setT = hostWin && typeof hostWin.setTimeout === "function" ? hostWin.setTimeout.bind(hostWin) : setTimeout;
    setT(pin, 65);
  }

  enhanceDoctorMarkdownDom(mdHost) {
    if (!mdHost) return;
    const h3s = mdHost.querySelectorAll("h3");
    for (const h3 of h3s) {
      const txt = String(h3.textContent || "");
      if (/organon suite doctor/i.test(txt) && !h3.querySelector(".ao-doc-h3-icon")) {
        h3.classList.add("ao-doc-md-title");
        const doc = h3.ownerDocument;
        const iconSpan = doc.createElement("span");
        iconSpan.className = "ao-doc-h3-icon";
        if (typeof renderDoctorPulseSvg === "function") {
          mountSvg(iconSpan, renderDoctorPulseSvg(15));
        }
        h3.insertBefore(iconSpan, h3.firstChild);
      }
    }

    const bqs = mdHost.querySelectorAll("blockquote");
    for (const bq of bqs) {
      bq.classList.add("ao-doc-fallback-note");
    }

    const ls = this.snapshot && this.snapshot.liveSync;
    const hasSyncErr = Boolean(ls && ls.syncErrorCount > 0);
    const paras = Array.from(mdHost.querySelectorAll("p"));
    for (const p of paras) {
      const rawText = String(p.textContent || "").trim();
      if (/^Focused Issue:/i.test(rawText)) {
        const isErr =
          hasSyncErr ||
          /\b(error|fail|failed|404|500|bug|not found|unreachable|offline|conflict|exception|broken)\b/i.test(rawText);
        const isWarn = !isErr && /\b(warn|warning|stale|pending|queued|drift|mismatch)\b/i.test(rawText);
        p.classList.add("ao-doc-focused-callout", isErr ? "is-error" : isWarn ? "is-warn" : "is-ok");
        const strong = p.querySelector("strong");
        if (strong) strong.classList.add("ao-doc-focused-badge");
      } else if (/^Direct Answer:/i.test(rawText)) {
        p.classList.add("ao-doc-answer-callout");
        const strong = p.querySelector("strong");
        if (strong) strong.classList.add("ao-doc-answer-badge");
      } else if (/^Live Findings:?$/i.test(rawText)) {
        p.classList.add("ao-doc-sec-head", "is-findings");
        const next = p.nextElementSibling;
        if (next && next.tagName === "UL") {
          next.classList.add("ao-doc-sec-list", "is-findings");
          for (const li of Array.from(next.querySelectorAll("li"))) {
            const lt = String(li.textContent || "");
            if (/\b(error|fail|failed|404|500|unmatched|bug|unreachable|offline|disabled|not active)\b/i.test(lt)) {
              li.classList.add("is-li-error");
            } else if (/\b(stale|pending|queued|drift|handyman)\b/i.test(lt)) {
              li.classList.add("is-li-warn");
            } else if (/\b(healthy|online|no live blocking)\b/i.test(lt)) {
              li.classList.add("is-li-ok");
            }
          }
        }
      } else if (/^Recommended Next Steps:?$/i.test(rawText)) {
        p.classList.add("ao-doc-sec-head", "is-steps");
        const next = p.nextElementSibling;
        if (next && next.tagName === "UL") {
          next.classList.add("ao-doc-sec-list", "is-steps");
        }
      }
    }
  }

  async submitIssueViaPat(draft) {
    const pat = this.plugin.getOwnSecret(GITHUB_PAT_SECRET_ID);
    if (!pat) {
      showWindowAwareNotice(this.targetDoc || (this.contentEl && this.contentEl.ownerDocument), "No GitHub PAT configured in Organon Settings — use 'Open Pre-Filled on GitHub' instead.");
      return;
    }
    try {
      const resp = await requestUrl({
        url: `https://api.github.com/repos/${draft.repoFull}/issues`,
        method: "POST",
        headers: {
          Authorization: "Bearer " + pat,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        body: JSON.stringify({
          title: draft.title,
          body: draft.body,
          labels: draft.labels,
        }),
        throw: false,
      });
      if (resp.status >= 200 && resp.status < 300 && resp.json && resp.json.html_url) {
        const hostDoc = this.targetDoc || (this.contentEl && this.contentEl.ownerDocument);
        showWindowAwareNotice(hostDoc, `GitHub Issue #${resp.json.number} created on ${draft.pluginName} (${draft.repo})!`);
        try {
          const hostWin = (hostDoc && hostDoc.defaultView) || (typeof window !== "undefined" ? window : null);
          await openExternalUrlSafe(resp.json.html_url, hostWin, hostDoc);
        } catch (_) {}
      } else {
        showWindowAwareNotice(this.targetDoc || (this.contentEl && this.contentEl.ownerDocument), `GitHub API returned HTTP ${resp.status}. Use 'Open Pre-Filled on GitHub' instead.`);
      }
    } catch (err) {
      showWindowAwareNotice(this.targetDoc || (this.contentEl && this.contentEl.ownerDocument), "GitHub submit failed: " + (err && err.message ? err.message : String(err)));
    }
  }

  async triggerBlurredSnapFromModal() {
    // Hide the Doctor drawer momentarily so it does not obscure the plugin UI being captured
    const container = this.modalEl && this.modalEl.closest(".modal-container");
    if (container) container.style.visibility = "hidden";
    try {
      const entry = await captureRedactedSnapshotToCart(this.app, this.plugin, {
        targetDoc: this.targetDoc || (this.contentEl && this.contentEl.ownerDocument),
        sourcePluginId: this.issueRepoId || this.snapshot.sourcePluginId,
        sourcePluginName: this.snapshot.sourcePluginName,
        activeTab: this.snapshot.activeTab,
      });
      if (entry) {
        this.editingCartItemId = entry.id;
        this.activeTab = "issue";
      }
    } finally {
      if (container) container.style.visibility = "";
      if (!this._closed && this.contentEl && this.contentEl.isConnected) {
        this.render();
      }
    }
  }

  render() {
    this.flushRedactorCleanups();
    const box = this.contentEl;
    box.empty();
    const cart = this.getCart();
    const theme = getUiTheme(this.targetDoc || box.ownerDocument);

    // Row 1: Unified Header (76x46 Stethoscope Bento + L5 DOCTOR micro-pill under Bento + ALL-CAPS Emerald Title + Subtitle + Upper-Right Cluster)
    const uhead = renderUnifiedHeader(box, this.app, {
      variant: "modal",
      inModal: true,
      extraClass: "ao-doc-head",
      logoClass: "ao-doc-bento-box",
      rightClass: "ao-doc-brand-cluster",
      tone: "doctor",
      stageId: "l5-doctor",
      bentoSvg: renderSuiteDoctorBentoSVG(theme),
      title: "Organon Suite Doctor",
      kbdBadge: "F4",
      subtitle: `${this.snapshot.sourcePluginName}${this.snapshot.activeTab ? " · " + this.snapshot.activeTab : ""} · Live troubleshooter & feedback reporter`,
    });
    const brandCluster = uhead.rightEl;
    if (typeof appendBetaBadge === "function") {
      appendBetaBadge(brandCluster, this.app, {
        sourcePluginId: "atelier-organon",
        sourcePluginName: "Organon Suite Doctor",
        onClick: () => {
          if (this.activeTab !== "issue") {
            this.activeTab = "issue";
            this.render();
          }
        },
      });
    }
    if (typeof appendCaptureCartButton === "function") {
      appendCaptureCartButton(brandCluster, this.app, {
        compact: true,
        sourcePluginId: this.issueRepoId || this.snapshot.sourcePluginId,
        sourcePluginName: this.snapshot.sourcePluginName,
        activeTab: this.snapshot.activeTab,
      });
    }
    const helpBtn = brandCluster.createEl("button", {
      type: "button",
      cls: "aa-guide-icon-btn is-compact",
    });
    mountGuideQuestionIcon(helpBtn, 13);
    setTip(helpBtn, "Open Organon Suite Doctor Quick Guide (Privacy Veil, Capture Cart, Blackout Brush & GitHub Reporting)");
    helpBtn.addEventListener("click", () => {
      const guideModal = new OrganonSuiteDoctorGuideModal(this.app, this.plugin, { targetDoc: helpBtn.ownerDocument || this.targetDoc });
      if (typeof openModalInHostDoc === "function") {
        openModalInHostDoc(guideModal, helpBtn);
      } else {
        guideModal.open();
      }
    });

    const orbBtn = brandCluster.createEl("button", {
      type: "button",
      cls: "ao-doc-orb-btn",
    });
    mountSvg(orbBtn, renderAporiaAtelierEmblemSVG(theme, 20));
    setTip(orbBtn, "Aporia Atelier — Open Interactive Research Pipeline Guide");
    orbBtn.addEventListener("click", () => {
      openPipelineGuideModal(this.app, "l5-ai", orbBtn, "overview");
    });

    // Row 2: Unified Cohesive Mode Tabs (Left: Troubleshoot | Bug | Feature | Suggestion) + Utility Tools (Right: Re-Check | Snap | Organon)
    const navRow = box.createDiv({ cls: "ao-doc-tab-strip" });
    const navLeft = navRow.createDiv({ cls: "ao-doc-tab-left" });
    const leftTabs = navLeft.createDiv({ cls: "aa-underline-tabs" });
    const tabDoctor = leftTabs.createEl("button", {
      type: "button",
      cls: "aa-underline-tab ao-doc-tab-with-icon" + (this.activeTab === "doctor" ? " is-active" : ""),
    });
    const tabDocSvg = tabDoctor.createSpan({ cls: "ao-doc-tab-svg" });
    if (typeof renderDoctorPulseSvg === "function") mountSvg(tabDocSvg, renderDoctorPulseSvg(13));
    tabDoctor.createSpan({ text: "1 · Get Help" });
    tabDoctor.addEventListener("click", () => {
      this.activeTab = "doctor";
      this.render();
    });

    for (const [mId, mLbl] of [
      ["bug", "🐛 Report Bug"],
      ["feature", "✨ Feature Request"],
      ["suggestion", "💡 Suggestion"],
    ]) {
      const mb = leftTabs.createEl("button", {
        type: "button",
        cls: "aa-underline-tab" + (this.activeTab === "issue" && this.issueType === mId ? " is-active" : ""),
        text: mLbl,
      });
      mb.addEventListener("click", () => {
        this.activeTab = "issue";
        this.issueType = mId;
        this.render();
      });
    }

    const rightTools = navRow.createDiv({ cls: "ao-doc-nav-tools" });
    const recheckBtn = rightTools.createEl("button", {
      type: "button",
      cls: "ao-doc-quick-btn",
      text: "↻ Re-Check",
    });
    setTip(recheckBtn, "Re-scan live Zotero API, Handyman, Study Chronicle, and plugin health telemetry");
    recheckBtn.addEventListener("click", () => {
      this.refreshTelemetry();
      const freshDiag = OrganonCore.runOfflineSuiteDoctor(this.snapshot, this.snapshot.activeIssue || "");
      this.issueDoctorNotes = freshDiag.findings.join("\n");
      if (this.activeTab === "doctor") {
        this.messages.push({
          role: "assistant",
          mode: "offline",
          content: freshDiag.replyMarkdown,
          actions: freshDiag.suggestedActions,
        });
      }
      showWindowAwareNotice(recheckBtn.ownerDocument || this.targetDoc, "↻ Refreshed live suite health telemetry.");
      this.render();
    });

    const snapBtn = rightTools.createEl("button", {
      type: "button",
      cls: "ao-doc-quick-btn ao-doc-snap-btn",
      text: cart.length ? `📸 Snap (${cart.length})` : "📸 Snap Screen",
    });
    setTip(snapBtn, "Capture a privacy-blurred screenshot of the current Obsidian window into your Capture Cart");
    snapBtn.addEventListener("click", () => void this.triggerBlurredSnapFromModal());

    const handoffBtn = rightTools.createEl("button", {
      type: "button",
      cls: "ao-doc-quick-btn",
      text: "↗ Organon",
    });
    setTip(handoffBtn, "Continue troubleshooting in the full Atelier Organon sidebar with Suite Health attached");
    handoffBtn.addEventListener("click", async () => {
      this.close();
      const view = await this.plugin.activateWorkbench();
      if (view && typeof view.enableSuiteHealthContext === "function") {
        view.enableSuiteHealthContext(this.snapshot);
      }
    });

    // Live Telemetry Avionics Pre-Flight Annunciator Strip (recessed read-only cells, distinct from buttons)
    const strip = box.createDiv({ cls: "ao-doc-telemetry aa-edge-track is-emerald" });
    const stripBody = strip.createDiv({ cls: "ao-doc-telemetry-pills is-annun-strip" });
    const ls = this.snapshot.liveSync;
    const addTelCell = (kicker, val, toneCls) => {
      const cell = stripBody.createDiv({ cls: "ao-doc-tel-cell " + (toneCls || "is-ok") });
      cell.createSpan({ cls: "ao-doc-tel-kicker", text: kicker });
      const vRow = cell.createDiv({ cls: "ao-doc-tel-val" });
      vRow.createSpan({ cls: "ao-doc-tel-led " + (toneCls || "is-ok") });
      vRow.createSpan({ text: val });
    };
    const activePlugCount = this.snapshot.installedPlugins.filter((p) => p.enabled).length;
    addTelCell("SUITE", `${activePlugCount}/${this.snapshot.installedPlugins.length} ACTIVE`, "is-ok");
    if (ls) {
      addTelCell(
        "ZOTERO API",
        `:${ls.localPort} ${ls.zoteroLocalOnline === false ? "OFFLINE" : ls.zoteroLocalOnline ? "ONLINE" : "—"}`,
        ls.zoteroLocalOnline === false ? "is-warn" : "is-ok"
      );
      const errCount = Math.max(0, Number(ls.syncErrorCount) || 0);
      const queuedOnly =
        ls.syncQueuedCount != null
          ? Math.max(0, Number(ls.syncQueuedCount) || 0)
          : Math.max(0, (Number(ls.pendingCount) || 0) - errCount);
      if (errCount > 0) addTelCell("SYNC ERRORS", `${errCount} ERR`, "is-error");
      if (queuedOnly > 0) addTelCell("QUEUE", `${queuedOnly} PENDING`, "is-warn");
    }
    if (this.snapshot.handymanTotal > 0) addTelCell("HANDYMAN", `${this.snapshot.handymanTotal} FLAGGED`, "is-warn");
    if (this.snapshot.studyChronicle && this.snapshot.studyChronicle.orangeCount > 0) {
      addTelCell("CHRONICLE", `${this.snapshot.studyChronicle.orangeCount} STALE`, "is-warn");
    }
    if (this.snapshot.fleetDriftCount) addTelCell("FLEET", `${this.snapshot.fleetDriftCount} DRIFT`, "is-warn");
    if (cart.length > 0) addTelCell("CART", `${cart.length} SNAP${cart.length === 1 ? "" : "S"}`, "is-ok");
    addTelCell("PRIVACY", "SCRUBBED ✓", "is-safe");
    strip.createSpan({ cls: "aa-edge-track-kicker", text: "LIVE TELEMETRY" });

    if (this.activeTab === "issue") {
      this.renderIssueReporter(box);
    } else {
      this.renderTroubleshootTab(box);
    }
  }

  renderTroubleshootTab(box) {
    // Interactive Target Component Switcher + Engine Mode Indicator right inside Troubleshoot
    const scopeBar = box.createDiv({ cls: "ao-doc-scope-bar" });
    const scopeLeft = scopeBar.createDiv({ cls: "ao-doc-scope-left" });
    scopeLeft.createSpan({ cls: "ao-doc-scope-lbl", text: "SCOPE:" });
    renderTargetComponentTriggerButton(scopeLeft, this.app, {
      selectedId: this.snapshot.sourcePluginId,
      detectedId: this.initialDetectedId || this.snapshot.sourcePluginId,
      onSelect: (chosen) => {
        if (this.snapshot.sourcePluginId !== chosen.id) {
          this.snapshot.activeTab = "";
        }
        this.userScopedComponent = { id: chosen.id, name: chosen.name };
        this.snapshot.sourcePluginId = chosen.id;
        this.snapshot.sourcePluginName = chosen.name;
        this.issueRepoId = chosen.id;
        this.persistDraftState();
        const scopedDiag = OrganonCore.runOfflineSuiteDoctor(this.snapshot, "");
        this.messages.push({
          role: "assistant",
          mode: "offline",
          content: scopedDiag.replyMarkdown,
          actions: scopedDiag.suggestedActions,
        });
        this.issueDoctorNotes = scopedDiag.findings.join("\n");
        this.render();
      },
    });
    const isLiveAi = this.hasLiveHttpProvider();
    const pid = this.plugin && this.plugin.settings ? this.plugin.settings.defaultProvider || "gemini" : "gemini";
    const pModel = this.plugin && this.plugin.settings
      ? this.plugin.settings.defaultModel || OrganonCore.getProviderPreset(pid).defaultModel
      : "";
    const engineBadge = scopeBar.createDiv({
      cls: "ao-doc-engine-readout " + (isLiveAi ? "is-ok" : "is-safe"),
    });
    engineBadge.createSpan({ cls: "ao-doc-tel-kicker", text: "DIAGNOSTIC ENGINE" });
    const engVal = engineBadge.createDiv({ cls: "ao-doc-tel-val" });
    engVal.createSpan({ cls: "ao-doc-tel-led " + (isLiveAi ? "is-ok" : "is-safe") });
    engVal.createSpan({
      text: isLiveAi
        ? `LIVE AI · ${OrganonCore.getProviderPreset(pid).label} (${pModel})`
        : "$0.00 OFFLINE · 0 NETWORK CALLS",
    });
    setTip(
      engineBadge,
      isLiveAi
        ? "Conversational queries use your configured HTTP/local AI provider with strict PII & IRB scrubbing"
        : "Runs 100% offline deterministic diagnostics at $0.00 — configure an API key or Ollama in Organon Settings for conversational AI"
    );

    const feed = box.createDiv({ cls: "ao-doc-feed" });
    const hasConversation = this.messages.length > 1 || this.busy;
    if (hasConversation) {
      feed.createDiv({ cls: "ao-doc-feed-spacer" });
    }
    const mdPromises = [];
    for (const msg of this.messages) {
      const card = feed.createDiv({ cls: "ao-doc-msg " + (msg.role === "user" ? "is-user" : "is-bot") });
      if (msg.role === "assistant") {
        const meta = card.createDiv({ cls: "ao-doc-msg-meta" });
        meta.createSpan({ text: msg.mode === "live" ? `Organon Doctor · ${msg.meta}` : "Organon Doctor · Offline Diagnostic ($0.00)" });
      }
      const mdHost = card.createDiv({ cls: "ao-doc-md" });
      let renderedText =
        msg.role === "assistant" && typeof OrganonCore.stripDoctorActionBlocks === "function"
          ? OrganonCore.stripDoctorActionBlocks(String(msg.content || ""))
          : String(msg.content || "");
      // Avoid duplicate double-heading when .ao-doc-msg-meta already labels Organon Doctor
      if (msg.role === "assistant") {
        renderedText = renderedText.replace(/^###\s+Organon Suite Doctor[^\r\n]*\r?\n+/i, "");
      }
      try {
        const p = MarkdownRenderer.render(this.app, renderedText, mdHost, "", this.plugin);
        if (p && typeof p.then === "function") {
          mdPromises.push(
            p
              .then(() => {
                if (msg.role === "assistant") this.enhanceDoctorMarkdownDom(mdHost);
              })
              .catch(() => {})
          );
        } else if (msg.role === "assistant") {
          this.enhanceDoctorMarkdownDom(mdHost);
        }
      } catch (_) {
        mdHost.setText(String(msg.content || ""));
      }
      if (Array.isArray(msg.actions) && msg.actions.length) {
        const actRow = card.createDiv({ cls: "ao-doc-actions" });
        for (const act of msg.actions) {
          const isPrimaryFix = act.action === "clear-zotero-unmatched";
          const isHandymanAct = act.action === "run-handyman-sweep" || act.action === "open-handyman";
          const rawLbl = String(act.label || "");
          const btnLbl = isHandymanAct && !/🔧/.test(rawLbl) ? `🔧 ${rawLbl}` : rawLbl;
          const btn = actRow.createEl("button", {
            type: "button",
            cls:
              "ao-doc-act-btn" +
              (act.action === "prepare-github-issue" ? " is-issue" : "") +
              (isPrimaryFix ? " is-primary-fix" : "") +
              (isHandymanAct ? " is-handyman" : ""),
            text: btnLbl,
          });
          if (act.reason) setTip(btn, act.reason);
          btn.addEventListener("click", () => void this.executeDoctorAction(act));
        }
      }
    }
    if (this.busy) {
      feed.createDiv({ cls: "ao-doc-msg is-bot is-thinking", text: "Diagnosing…" });
    }
    if (hasConversation) {
      this.scrollFeedToBottom();
    }
    if (mdPromises.length) {
      Promise.all(mdPromises)
        .then(() => {
          if (hasConversation) this.scrollFeedToBottom();
        })
        .catch(() => {});
    }

    const quickRow = box.createDiv({ cls: "ao-doc-quick-row" });
    quickRow.createSpan({ cls: "ao-doc-scope-lbl", text: "ASK:" });
    const quickPrompts = [
      { label: "▸ Diagnose Zotero Sync", prompt: "Diagnose my Zotero 2-way sync, Local API, and Write Bridge status." },
      { label: "▸ Explain Handyman items", prompt: "Summarize my Handyman findings and tell me which repairs are safest to run first." },
      { label: "▸ Troubleshoot this plugin", prompt: `Troubleshoot common setup or workflow issues in ${this.snapshot.sourcePluginName}.` },
      { label: "✨ Suggest Feature", action: "feature" },
      { label: "🐛 Report Bug", action: "bug" },
    ];
    for (const qp of quickPrompts) {
      const b = quickRow.createEl("button", {
        type: "button",
        cls: qp.action ? "ao-doc-quick-btn is-mode-jump" : "ao-doc-prompt-chip",
        text: qp.label,
      });
      b.addEventListener("click", () => {
        if (qp.action === "bug" || qp.action === "feature") {
          this.issueType = qp.action;
          this.activeTab = "issue";
          this.render();
        } else {
          void this.handleUserQuestion(qp.prompt);
        }
      });
    }

    const comp = box.createDiv({ cls: "ao-doc-composer" });
    const input = comp.createEl("input", {
      type: "text",
      cls: "ao-doc-input",
      attr: {
        placeholder: `Ask Organon Doctor about ${this.snapshot.sourcePluginName} or any suite issue… (Enter to send)`,
        "aria-label": "Ask Organon Suite Doctor",
      },
    });
    input.disabled = this.busy;
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.shiftKey) {
        ev.preventDefault();
        const v = input.value.trim();
        if (v) {
          input.value = "";
          void this.handleUserQuestion(v);
        }
      }
    });
    const sendBtn = comp.createEl("button", {
      type: "button",
      cls: "ao-doc-send-btn",
      text: this.busy ? "…" : "Ask",
    });
    sendBtn.disabled = this.busy;
    sendBtn.addEventListener("click", () => {
      const v = input.value.trim();
      if (v) {
        input.value = "";
        void this.handleUserQuestion(v);
      }
    });
    const hostWin = (this.targetDoc && this.targetDoc.defaultView) || (typeof window !== "undefined" ? window : null);
    const cancel = hostWin && typeof hostWin.clearTimeout === "function" ? hostWin.clearTimeout.bind(hostWin) : clearTimeout;
    const sched = hostWin && typeof hostWin.setTimeout === "function" ? hostWin.setTimeout.bind(hostWin) : setTimeout;
    if (this._focusTimer) {
      try { cancel(this._focusTimer); } catch (_) {}
      this._focusTimer = null;
    }
    this._focusTimer = sched(() => {
      this._focusTimer = null;
      if (this._closed) return;
      try { input.focus(); } catch (_) {}
    }, 30);
  }

  openFullResLightbox(anchorEl, item) {
    if (!item || !item.isImage || !(item.redactedDataUrl || item.origDataUrl)) return;
    this.closeFullResLightbox();
    const doc = (anchorEl && anchorEl.ownerDocument) || this.targetDoc || (this.contentEl && this.contentEl.ownerDocument);
    if (!doc || !doc.body) return;
    const win = doc.defaultView || (typeof window !== "undefined" ? window : null);
    const dataUrl = item.redactedDataUrl || item.origDataUrl;

    const backdrop = doc.body.createDiv({ cls: "ao-doc-lightbox-backdrop" });
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.setAttribute("aria-label", `Full-resolution redacted preview: ${item.filename}`);

    const panel = backdrop.createDiv({ cls: "ao-doc-lightbox-panel" });
    const head = panel.createDiv({ cls: "ao-doc-lightbox-head" });
    const titleWrap = head.createDiv({ cls: "ao-doc-lightbox-title-wrap" });
    titleWrap.createSpan({ cls: "ao-doc-lightbox-title", text: `👁️ 1:1 Inspection · ${item.filename}` });
    const dimBadge = titleWrap.createSpan({ cls: "ao-doc-pill is-safe", text: item.redacted ? "Redacted · 100% Full-Res" : "100% Full-Res" });

    const acts = head.createDiv({ cls: "ao-doc-head-right" });
    let fitMode = false;
    const fitBtn = acts.createEl("button", { type: "button", cls: "ao-doc-quick-btn", text: "Fit Window" });
    const copyBtn = acts.createEl("button", { type: "button", cls: "ao-doc-quick-btn", text: "📋 Copy PNG" });
    const saveBtn = acts.createEl("button", { type: "button", cls: "ao-doc-quick-btn", text: "💾 Save PNG" });
    const closeBtn = acts.createEl("button", { type: "button", cls: "ao-doc-quick-btn", text: "× Close (Esc)" });

    const stage = panel.createDiv({ cls: "ao-doc-lightbox-stage" });
    const imgEl = stage.createEl("img", {
      cls: "ao-doc-lightbox-img",
      attr: { src: dataUrl, alt: item.filename },
    });
    imgEl.addEventListener("load", () => {
      if (imgEl.naturalWidth && imgEl.naturalHeight) {
        dimBadge.setText(
          `${item.redacted ? "Redacted · " : ""}${imgEl.naturalWidth}×${imgEl.naturalHeight} px (1:1)`
        );
      }
    });

    fitBtn.addEventListener("click", () => {
      fitMode = !fitMode;
      imgEl.toggleClass("is-fit", fitMode);
      fitBtn.setText(fitMode ? "1:1 Full-Res" : "Fit Window");
    });
    copyBtn.addEventListener("click", async () => {
      const ok = await copyPngDataUrlToClipboard(dataUrl, doc);
      showWindowAwareNotice(doc, ok ? `📸 Copied redacted PNG (${item.filename}) to clipboard.` : "Clipboard image copy unavailable — use 💾 Save PNG instead.");
    });
    saveBtn.addEventListener("click", () => {
      const ok = downloadCartAttachment(doc, item, this.app, this.plugin);
      showWindowAwareNotice(doc, ok ? `💾 Saved ${item.filename}` : "Could not save PNG.");
    });

    const close = () => {
      if (win && typeof win.removeEventListener === "function") {
        try { win.removeEventListener("keydown", onKey, true); } catch (_) {}
      }
      try { doc.removeEventListener("keydown", onKey, true); } catch (_) {}
      try { if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop); } catch (_) {}
      if (this._lightboxCleanup === close) this._lightboxCleanup = null;
    };

    const onKey = (ev) => {
      if (ev && ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof ev.stopImmediatePropagation === "function") ev.stopImmediatePropagation();
        close();
      }
    };
    if (win && typeof win.addEventListener === "function") {
      win.addEventListener("keydown", onKey, true);
    } else {
      doc.addEventListener("keydown", onKey, true);
    }
    backdrop.addEventListener("click", (ev) => {
      if (ev.target === backdrop) close();
    });
    closeBtn.addEventListener("click", () => close());
    this._lightboxCleanup = close;
  }

  renderBlackoutEditor(host, cartItem, onRedacted) {
    const doc = (host && host.ownerDocument) || this.targetDoc || (this.contentEl && this.contentEl.ownerDocument);
    if (!this._redactorCleanups) this._redactorCleanups = new Set();
    if (typeof renderTrueRatioBlackoutCanvas === "function") {
      const handle = renderTrueRatioBlackoutCanvas(
        doc,
        host,
        cartItem,
        (evtType) => {
          if (typeof notifyCaptureCartChanged === "function") notifyCaptureCartChanged(this.app);
          if (evtType === "done") {
            this.editingCartItemId = null;
            this.render();
          } else if (onRedacted) {
            onRedacted();
          }
        },
        {
          wideDefault: true,
          defaultHeightPx: 420,
          registerCleanup: (fn) => {
            if (typeof fn === "function") this._redactorCleanups.add(fn);
          },
        }
      );
      if (handle && typeof handle.cleanup === "function") {
        this._redactorCleanups.add(handle.cleanup);
      }
      return;
    }
  }

  renderIssueReporter(box) {
    const form = box.createDiv({ cls: "ao-doc-issue-form" });
    const cart = this.getCart();

    const modes = [
      { id: "bug", label: "🐛 Bug Report", summaryLbl: "What Happened & Expected Behavior", stepsLbl: "Steps to Reproduce (Auto-filled from Cart notes if blank)", sumPh: "Describe what happened and what you expected…", stepsPh: "1. Open plugin…\n2. Click…\n3. Observe… (or add step notes on your Capture Cart screenshots below)" },
      { id: "feature", label: "✨ Feature Request", summaryLbl: "Problem / Research Workflow Need", stepsLbl: "Proposed Workflow or Design", sumPh: "What research task or workflow gap would this solve?", stepsPh: "Describe how you'd like it to behave or attach a mockup below…" },
      { id: "suggestion", label: "💡 Suggestion", summaryLbl: "Idea / UI or UX Refinement", stepsLbl: "Affected View or Context", sumPh: "Share your suggestion or polish idea…", stepsPh: "Which view, dialog, or workflow would benefit?" },
    ];
    const activeMode = modes.find((m) => m.id === this.issueType) || modes[0];

    // Known-Fix Pre-Flight Helper Banner on Bug Report when a 1-click self-fixable state is active
    const lsCheck = this.snapshot && this.snapshot.liveSync;
    if (this.issueType === "bug" && lsCheck && (lsCheck.syncUnmatchedCount > 0 || lsCheck.zoteroLocalOnline === false)) {
      const preflight = form.createDiv({ cls: "ao-doc-preflight-bar" });
      const pfText = lsCheck.syncUnmatchedCount > 0
        ? `💡 Self-Fix Detected: ${lsCheck.syncUnmatchedCount} unmatched HTTP 404 queue item(s) can be cleared safely without modifying notes.`
        : `💡 Local Setup Check: Zotero Local API (localhost:${lsCheck.localPort}) is currently offline — start Zotero Desktop or verify Sync Settings first.`;
      preflight.createSpan({ cls: "ao-doc-preflight-txt", text: pfText });
      const pfBtn = preflight.createEl("button", {
        type: "button",
        cls: "ao-doc-quick-btn is-primary-fix",
        text: lsCheck.syncUnmatchedCount > 0 ? `Clear 404 (${lsCheck.syncUnmatchedCount})` : "Open Sync Settings",
      });
      pfBtn.addEventListener("click", () => {
        void this.executeDoctorAction({
          action: lsCheck.syncUnmatchedCount > 0 ? "clear-zotero-unmatched" : "open-sync-settings",
          pluginId: "taxonomy-zotero-sync",
        });
      });
    }

    const row1 = form.createDiv({ cls: "ao-doc-field-row" });
    const repoField = row1.createDiv({ cls: "ao-doc-field ao-doc-comp-field" });
    repoField.createEl("label", { text: "Target Aporia Atelier Component" });
    renderTargetComponentTriggerButton(repoField, this.app, {
      selectedId: this.issueRepoId,
      detectedId: this.initialDetectedId || this.snapshot.sourcePluginId,
      onSelect: (chosen) => {
        this.issueRepoId = chosen.id;
        this.persistDraftState();
        updatePreviewRef();
      },
    });

    const titleField = row1.createDiv({ cls: "ao-doc-field is-grow" });
    const titleLblRow = titleField.createDiv({ cls: "ao-doc-lbl-row" });
    titleLblRow.createEl("label", { text: "Title" });
    if (this.issueTitle || this.issueSummary || this.issueSteps || (this.issueContextTags && this.issueContextTags.length)) {
      const resetDraftBtn = titleLblRow.createEl("button", {
        type: "button",
        cls: "ao-doc-reset-link",
        text: "Reset Draft",
      });
      setTip(resetDraftBtn, "Clear saved draft text & context tags");
      resetDraftBtn.addEventListener("click", () => {
        this.clearDraftState();
        this.render();
      });
    }
    const titleIn = titleField.createEl("input", {
      type: "text",
      cls: "ao-doc-input",
      value: this.issueTitle,
      attr: { placeholder: "Short, clear summary…" },
    });

    // 1-Click Quick-Context Chips (zero-typing structured metadata)
    const chipBar = form.createDiv({ cls: "ao-doc-chip-bar" });
    chipBar.createSpan({ cls: "ao-doc-scope-lbl", text: "QUICK TAGS:" });
    const chipChoices = this.issueType === "bug"
      ? ["Always Reproducible", "Intermittent", "After Update / Reload", "Dark Mode", "Light Mode", "Pop-out Window"]
      : ["UI / Ergonomics", "Zotero ↔ Obsidian Parity", "Export / Manuscript", "Keyboard / Accessibility", "Performance"];
    for (const cTag of chipChoices) {
      const isOn = Array.isArray(this.issueContextTags) && this.issueContextTags.includes(cTag);
      const cb = chipBar.createEl("button", {
        type: "button",
        cls: "ao-doc-ctx-chip" + (isOn ? " is-active" : ""),
        text: (isOn ? "✓ " : "+ ") + cTag,
      });
      cb.addEventListener("click", () => {
        this.issueContextTags = Array.isArray(this.issueContextTags) ? this.issueContextTags : [];
        const idx = this.issueContextTags.indexOf(cTag);
        if (idx >= 0) this.issueContextTags.splice(idx, 1);
        else this.issueContextTags.push(cTag);
        this.persistDraftState();
        cb.toggleClass("is-active", idx < 0);
        cb.setText((idx < 0 ? "✓ " : "+ ") + cTag);
        updatePreviewRef();
      });
    }

    const row2 = form.createDiv({ cls: "ao-doc-field-row" });
    const sumField = row2.createDiv({ cls: "ao-doc-field is-grow" });
    sumField.createEl("label", { text: activeMode.summaryLbl });
    const sumTa = sumField.createEl("textarea", {
      cls: "ao-doc-textarea ao-doc-textarea-comfort",
      attr: { rows: "4", placeholder: activeMode.sumPh },
    });
    sumTa.value = this.issueSummary;

    const stepsField = row2.createDiv({ cls: "ao-doc-field is-grow" });
    stepsField.createEl("label", { text: activeMode.stepsLbl });
    const stepsTa = stepsField.createEl("textarea", {
      cls: "ao-doc-textarea ao-doc-textarea-comfort",
      attr: { rows: "4", placeholder: activeMode.stepsPh },
    });
    stepsTa.value = this.issueSteps;

    // Workflow Capture Cart & Drag-and-Drop Attachments
    const cartWrap = form.createDiv({ cls: "ao-doc-cart-wrap" + (cart.length > 0 ? " is-populated" : "") });
    const cartHead = cartWrap.createDiv({ cls: "ao-doc-cart-head" });
    cartHead.createSpan({
      cls: "ao-doc-cart-title",
      text: `📸 Workflow Capture Cart & Attachments (${cart.length}/${MAX_CART_ITEMS}) — drop files or press Ctrl+V`,
    });
    const cartBtns = cartHead.createDiv({ cls: "ao-doc-head-right" });

    const snapHereBtn = cartBtns.createEl("button", { type: "button", cls: "ao-doc-quick-btn", text: "📸 Snap Blurred UI" });
    setTip(snapHereBtn, "Blur sensitive note/Zotero content, capture the Obsidian window with DSLR shutter feedback, and add to Cart");
    snapHereBtn.addEventListener("click", () => void this.triggerBlurredSnapFromModal());

    const pasteHereBtn = cartBtns.createEl("button", { type: "button", cls: "ao-doc-quick-btn", text: "📋 Paste Image" });
    setTip(pasteHereBtn, "Paste a screenshot directly from your system clipboard (or press Ctrl+V / Cmd+V)");
    pasteHereBtn.addEventListener("click", async () => {
      const hostDoc = pasteHereBtn.ownerDocument || this.targetDoc;
      if (cart.length >= MAX_CART_ITEMS) {
        showWindowAwareNotice(hostDoc, `Cart limit (${MAX_CART_ITEMS}) reached.`);
        return;
      }
      const url = typeof readCartImageFromClipboard === "function" ? await readCartImageFromClipboard(hostDoc) : "";
      if (!url) {
        showWindowAwareNotice(hostDoc, "No image detected on system clipboard — copy a screenshot first or press Ctrl+V / Cmd+V.");
        return;
      }
      const fn = OrganonCore.buildCaptureFilename(cart.length + 1, this.issueRepoId || this.snapshot.sourcePluginId, "pasted", "png");
      const entry = {
        id: "att-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        filename: fn,
        sourcePluginId: this.issueRepoId || this.snapshot.sourcePluginId,
        sourcePluginName: this.snapshot.sourcePluginName,
        activeTab: this.snapshot.activeTab,
        caption: "",
        isImage: true,
        redacted: false,
        blurVeilApplied: false,
        rects: [],
        origDataUrl: url,
        redactedDataUrl: url,
        mimeType: "image/png",
      };
      cart.push(entry);
      this.editingCartItemId = entry.id;
      if (typeof notifyCaptureCartChanged === "function") notifyCaptureCartChanged(this.app);
      showWindowAwareNotice(hostDoc, `📋 Pasted screenshot (${fn}) into Capture Cart.`);
      this.render();
    });

    const fileInput = cartBtns.createEl("input", {
      type: "file",
      attr: { multiple: "true", accept: "image/*,.svg,.pdf,.md,.txt,.json,.log,.csv", style: "display:none;" },
    });
    fileInput.addEventListener("change", () => {
      if (fileInput.files && fileInput.files.length) void this.addFilesToCart(fileInput.files);
      fileInput.value = "";
    });
    const attachBtn = cartBtns.createEl("button", { type: "button", cls: "ao-doc-quick-btn", text: "📎 Attach File(s)" });
    attachBtn.addEventListener("click", () => fileInput.click());

    const countUnredactedDoctorImgs = () =>
      cart.filter(
        (it) => it && it.isImage && !it.blurVeilApplied && (!Array.isArray(it.rects) || it.rects.length === 0) && !/\.svg$/i.test(String(it.filename || ""))
      );
    const smartAllBtn = cartBtns.createEl("button", {
      type: "button",
      cls: "ao-doc-quick-btn is-warn-glow",
    });
    setTip(smartAllBtn, "Scan all unredacted pasted/attached images locally ($0.00, 0 pixels sent off-device) and place starting blackout bars");
    const syncSmartAllBtn = () => {
      const pending = countUnredactedDoctorImgs();
      if (pending.length > 0) {
        smartAllBtn.style.display = "";
        smartAllBtn.setText(`✨ Smart Black-out Unredacted (${pending.length})`);
      } else {
        smartAllBtn.style.display = "none";
      }
    };
    syncSmartAllBtn();
    smartAllBtn.addEventListener("click", async () => {
      const pending = countUnredactedDoctorImgs();
      if (!pending.length) return;
      const hostDoc = smartAllBtn.ownerDocument || this.targetDoc;
      const pipeUiRef = require("./pipeline-guide-ui.js");
      if (pipeUiRef && typeof pipeUiRef.autoSmartBlackoutCartItems === "function") {
        const count = await pipeUiRef.autoSmartBlackoutCartItems(pending, hostDoc);
        if (typeof notifyCaptureCartChanged === "function") notifyCaptureCartChanged(this.app);
        showWindowAwareNotice(
          hostDoc,
          count > 0
            ? `✨ Smart Black-out ($0 Local) redacted ${count} pasted image(s) — review with 👁️ 1:1 before submitting.`
            : "No dense text regions detected — open ⬛ Blackout Brush to drag manual bars if needed."
        );
        this.render();
      }
    });
    if (cart.length > 0) {
      const clearCartBtn = cartBtns.createEl("button", { type: "button", cls: "ao-doc-quick-btn", text: "Clear Cart" });
      clearCartBtn.addEventListener("click", () => {
        cart.length = 0;
        this.editingCartItemId = null;
        if (typeof notifyCaptureCartChanged === "function") notifyCaptureCartChanged(this.app);
        this.render();
      });
    }

    cartWrap.addEventListener("dragover", (ev) => {
      ev.preventDefault();
      cartWrap.addClass("is-dragover");
    });
    cartWrap.addEventListener("dragleave", () => cartWrap.removeClass("is-dragover"));
    cartWrap.addEventListener("drop", (ev) => {
      ev.preventDefault();
      cartWrap.removeClass("is-dragover");
      if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length) {
        void this.addFilesToCart(ev.dataTransfer.files);
      }
    });

    let updatePreviewRef = () => this.buildCurrentIssueDraft();

    if (cart.length > 0) {
      const isDesktopHost = Boolean(getDesktopRequire());
      const isSingleRaster =
        cart.length === 1 &&
        Boolean(cart[0].isImage) &&
        Boolean(cart[0].redactedDataUrl || cart[0].origDataUrl) &&
        !/\.svg$/i.test(String(cart[0].filename || ""));
      const hintText = isSingleRaster && isDesktopHost
        ? "Click Open Pre-Filled on GitHub below to open GitHub and copy your redacted PNG to clipboard — then press Ctrl+V in GitHub's issue box (or use 👁️ 1:1 / 💾 Save PNG below)."
        : isDesktopHost
        ? `Click Open Pre-Filled on GitHub below to open GitHub and silently export all ${cart.length} redacted file(s) into a private folder that pops open for drag-and-drop — zero save prompts (or use 💾 Save PNG individually).`
        : "Tap 💾 Save PNG on each image below, then click Open Pre-Filled on GitHub and attach your saved file(s).";
      const nextStepBanner = cartWrap.createDiv({ cls: "ao-doc-cart-nextstep" });
      nextStepBanner.createSpan({ cls: "ao-doc-nextstep-badge", text: "NEXT STEP" });
      nextStepBanner.createSpan({ cls: "ao-doc-nextstep-text", text: hintText });

      const strip = cartWrap.createDiv({ cls: "ao-doc-cart-strip" });
      cart.forEach((item, idx) => {
        const card = strip.createDiv({ cls: "ao-doc-cart-card" + (this.editingCartItemId === item.id ? " is-editing" : "") });
        if (item.isImage && (item.redactedDataUrl || item.origDataUrl)) {
          const thumb = card.createEl("img", {
            cls: "ao-doc-cart-thumb",
            attr: { src: item.redactedDataUrl || item.origDataUrl, alt: item.filename },
          });
          setTip(thumb, "Click to open blackout redaction brush");
          thumb.addEventListener("click", () => {
            this.editingCartItemId = this.editingCartItemId === item.id ? null : item.id;
            this.render();
          });
        } else {
          card.createDiv({ cls: "ao-doc-cart-file-badge", text: "📄 " + item.filename });
        }
        const meta = card.createDiv({ cls: "ao-doc-cart-meta" });
        const nameRow = meta.createDiv({ cls: "ao-doc-cart-name-row" });
        nameRow.createSpan({ cls: "ao-doc-cart-step", text: `#${idx + 1}` });
        nameRow.createSpan({ cls: "ao-doc-cart-fn", text: item.filename });
        const statusPill = nameRow.createSpan({ cls: "ao-doc-pill" });
        const syncCardStatusPill = () => {
          const bCnt = Array.isArray(item.rects) ? item.rects.length : 0;
          if (item.blurVeilApplied) {
            statusPill.className = "ao-doc-pill is-safe";
            statusPill.setText(bCnt > 0 ? `Blurred + ${bCnt}⬛` : "Blurred ✓");
            statusPill.removeAttribute("aria-label");
          } else if (bCnt > 0 || item.redacted) {
            statusPill.className = "ao-doc-pill is-safe";
            statusPill.setText(bCnt > 0 ? `Redacted (${bCnt})` : "Redacted ✓");
            statusPill.removeAttribute("aria-label");
          } else if (item.isImage) {
            statusPill.className = "ao-doc-pill is-warn";
            statusPill.setText("⚠️ Unredacted");
            setTip(statusPill, "External pasted/attached screenshot has no auto-blur or blackout bars yet — click ⬛ Blackout Brush or ✨ Smart Black-out if it shows personal paths/notes");
          } else {
            statusPill.style.display = "none";
          }
        };
        syncCardStatusPill();
        item.__syncDoctorCardPill = syncCardStatusPill;
        if (cart.length > 1) {
          const moveItem = (delta) => {
            const targetIdx = idx + delta;
            if (targetIdx < 0 || targetIdx >= cart.length) return;
            const tmp = cart[idx];
            cart[idx] = cart[targetIdx];
            cart[targetIdx] = tmp;
            if (typeof OrganonCore.renumberCaptureFilename === "function") {
              cart.forEach((it, i) => {
                it.filename = OrganonCore.renumberCaptureFilename(it.filename, i + 1);
              });
            }
            if (typeof notifyCaptureCartChanged === "function") notifyCaptureCartChanged(this.app);
            this.render();
          };
          if (idx > 0) {
            const upB = nameRow.createEl("button", { type: "button", cls: "ao-doc-cart-mv", text: "▲" });
            setTip(upB, "Move step earlier");
            upB.addEventListener("click", () => moveItem(-1));
          }
          if (idx < cart.length - 1) {
            const dnB = nameRow.createEl("button", { type: "button", cls: "ao-doc-cart-mv", text: "▼" });
            setTip(dnB, "Move step later");
            dnB.addEventListener("click", () => moveItem(1));
          }
        }
        const rmBtn = nameRow.createEl("button", { type: "button", cls: "ao-doc-cart-rm", text: "×" });
        setTip(rmBtn, "Remove from Cart");
        rmBtn.addEventListener("click", () => {
          cart.splice(idx, 1);
          if (typeof OrganonCore.renumberCaptureFilename === "function") {
            cart.forEach((it, i) => {
              it.filename = OrganonCore.renumberCaptureFilename(it.filename, i + 1);
            });
          }
          if (this.editingCartItemId === item.id) this.editingCartItemId = null;
          if (typeof notifyCaptureCartChanged === "function") notifyCaptureCartChanged(this.app);
          this.render();
        });

        const capIn = meta.createEl("input", {
          type: "text",
          cls: "ao-doc-input ao-doc-cart-cap",
          value: item.caption || "",
          attr: { placeholder: "Optional step caption…" },
        });
        capIn.addEventListener("input", () => {
          item.caption = capIn.value;
          updatePreviewRef();
        });
        const cardActs = meta.createDiv({ cls: "ao-doc-cart-card-acts" });
        if (item.isImage && (item.redactedDataUrl || item.origDataUrl)) {
          const editBtn = cardActs.createEl("button", {
            type: "button",
            cls: "ao-doc-quick-btn",
            text: this.editingCartItemId === item.id ? "Hide Redactor" : "⬛ Blackout Brush",
          });
          editBtn.addEventListener("click", () => {
            this.editingCartItemId = this.editingCartItemId === item.id ? null : item.id;
            this.render();
          });
          const viewBtn = cardActs.createEl("button", {
            type: "button",
            cls: "ao-doc-quick-btn",
            text: "👁️ 1:1",
          });
          setTip(viewBtn, "Inspect full-resolution redacted PNG at 100% scale before opening GitHub");
          viewBtn.addEventListener("click", () => this.openFullResLightbox(viewBtn, item));

          const cpPngBtn = cardActs.createEl("button", {
            type: "button",
            cls: "ao-doc-quick-btn",
            text: "📋 Copy PNG",
          });
          setTip(cpPngBtn, "Copy this redacted PNG directly to your clipboard for Ctrl+V in GitHub");
          cpPngBtn.addEventListener("click", async () => {
            const doc = cpPngBtn.ownerDocument || this.targetDoc;
            const ok = await copyPngDataUrlToClipboard(item.redactedDataUrl || item.origDataUrl, doc);
            showWindowAwareNotice(doc, ok ? `📸 Copied ${item.filename} to clipboard — press Ctrl+V in GitHub.` : "Clipboard image copy unavailable — tap 💾 Save PNG instead.");
          });

          const savePngBtn = cardActs.createEl("button", {
            type: "button",
            cls: "ao-doc-quick-btn",
            text: "💾 Save PNG",
          });
          setTip(savePngBtn, "Download this locally redacted PNG (works on Desktop and Mobile)");
          savePngBtn.addEventListener("click", () => {
            const doc = savePngBtn.ownerDocument || this.targetDoc;
            const ok = downloadCartAttachment(doc, item, this.app, this.plugin);
            showWindowAwareNotice(doc, ok ? `💾 Saved ${item.filename}` : "Could not download PNG.");
          });
        } else if (item.rawBytes instanceof Uint8Array) {
          const saveFileBtn = cardActs.createEl("button", {
            type: "button",
            cls: "ao-doc-quick-btn",
            text: "💾 Save File",
          });
          setTip(saveFileBtn, "Download this attachment file for GitHub drag-and-drop");
          saveFileBtn.addEventListener("click", () => {
            const doc = saveFileBtn.ownerDocument || this.targetDoc;
            const ok = downloadCartAttachment(doc, item, this.app, this.plugin);
            showWindowAwareNotice(doc, ok ? `💾 Saved ${item.filename}` : "Could not download file.");
          });
        }
      });

      const editingItem = cart.find((c) => c.id === this.editingCartItemId && c.isImage && c.origDataUrl);
      if (editingItem) {
        this.renderBlackoutEditor(cartWrap, editingItem, () => {
          const thumbEl = cartWrap.querySelector(".ao-doc-cart-card.is-editing .ao-doc-cart-thumb");
          if (thumbEl && editingItem.redactedDataUrl) thumbEl.setAttribute("src", editingItem.redactedDataUrl);
          if (typeof editingItem.__syncDoctorCardPill === "function") editingItem.__syncDoctorCardPill();
          syncSmartAllBtn();
          if (typeof notifyCaptureCartChanged === "function") notifyCaptureCartChanged(this.app);
          updatePreviewRef();
        });
      }
    }

    // Live scrubbed preview
    const prevWrap = form.createDiv({ cls: "ao-doc-preview-wrap" });
    const prevHead = prevWrap.createDiv({ cls: "ao-doc-preview-head" });
    const prevTitle = prevHead.createSpan({ text: "Privacy-Scrubbed Markdown Preview" });
    const scrubBadge = prevHead.createSpan({ cls: "ao-doc-pill is-safe" });
    const prevPre = prevWrap.createEl("pre", { cls: "ao-doc-preview-pre" });

    const updatePreview = (draftOpts) => {
      try {
        const draft = this.buildCurrentIssueDraft(draftOpts || { clipboardImageReady: false });
        prevTitle.setText(`Preview (${draft.issueType}) → ${draft.pluginName} (${draft.repo})`);
        scrubBadge.className = "ao-doc-pill is-safe";
        scrubBadge.setText(
          draft.scrubbedCount > 0
            ? `Privacy Scrubbed ✓ (${draft.scrubbedCount} secret/path redactions)`
            : "Privacy Scrubbed ✓ (0 paths · 0 keys · 0 note prose)"
        );
        prevPre.setText(draft.body);
        return draft;
      } catch (irbErr) {
        scrubBadge.className = "ao-doc-pill is-warn";
        scrubBadge.setText("IRB Shield Fail-Closed Block");
        prevPre.setText(String((irbErr && irbErr.message) || irbErr));
        return null;
      }
    };
    updatePreviewRef = updatePreview;

    titleIn.addEventListener("input", () => { this.issueTitle = titleIn.value; this.persistDraftState(); updatePreview(); });
    sumTa.addEventListener("input", () => { this.issueSummary = sumTa.value; this.persistDraftState(); updatePreview(); });
    stepsTa.addEventListener("input", () => { this.issueSteps = stepsTa.value; this.persistDraftState(); updatePreview(); });

    updatePreview();

    const downloadAllCartFiles = (hostDoc) => {
      let saved = 0;
      for (const item of cart) {
        if (downloadCartAttachment(hostDoc, item, this.app, this.plugin)) saved++;
      }
      return saved;
    };

    const ensureFailClosedIrbReady = async (hostDoc) => {
      try {
        await loadVaultIrbStoreAsync(this.app, this.plugin);
        return true;
      } catch (irbErr) {
        showWindowAwareNotice(hostDoc, String((irbErr && irbErr.message) || irbErr), 6500);
        updatePreview();
        return false;
      }
    };

    const foot = form.createDiv({ cls: "ao-doc-issue-foot" });
    const openGhBtn = foot.createEl("button", {
      type: "button",
      cls: "ao-doc-send-btn",
      text: "↗ Open Pre-Filled on GitHub",
    });
    setTip(openGhBtn, "Opens GitHub's New Issue page in your browser pre-filled with your scrubbed report; copies single redacted PNG to clipboard or silently exports multi-file carts into a private temp folder for drag-and-drop");
    openGhBtn.addEventListener("click", async () => {
      const hostDoc = openGhBtn.ownerDocument || this.targetDoc || (this.contentEl && this.contentEl.ownerDocument);
      if (!(await ensureFailClosedIrbReady(hostDoc))) return;
      const hostWin = (hostDoc && hostDoc.defaultView) || (typeof window !== "undefined" ? window : null);
      const isDesktop = Boolean(getDesktopRequire());
      let draft = updatePreview({ clipboardImageReady: false });
      if (!draft) return;
      const isSingleRaster =
        cart.length === 1 &&
        Boolean(cart[0].isImage) &&
        Boolean(cart[0].redactedDataUrl || cart[0].origDataUrl) &&
        !/\.svg$/i.test(String(cart[0].filename || ""));

      let tempExport = null;
      let noticeMsg = "";

      if (draft.urlTruncated) {
        await copyTextToClipboard(draft.body, openGhBtn);
        if (cart.length >= 1) {
          if (isDesktop) {
            tempExport = exportCartToTempFolderAndReveal(cart, { reveal: false, app: this.app, plugin: this.plugin });
          }
          if (tempExport && tempExport.count > 0) {
            noticeMsg = `↗ Opened GitHub, copied full report to clipboard (Ctrl+V), AND exported ${tempExport.count} redacted file(s) to a private folder for drag-and-drop!`;
          } else {
            const saved = downloadAllCartFiles(hostDoc);
            noticeMsg = saved
              ? `Full report copied to clipboard (Ctrl+V on GitHub) AND saved ${saved} redacted file(s) for drag-and-drop!`
              : "Full report copied to clipboard — press Ctrl+V on GitHub, and use 💾 Save PNG below to attach screenshots.";
          }
        } else {
          noticeMsg = "Full report copied to clipboard — press Ctrl+V on GitHub!";
        }
      } else if (isSingleRaster) {
        const okImg = await copyPngDataUrlToClipboard(cart[0].redactedDataUrl || cart[0].origDataUrl, hostDoc);
        if (okImg) {
          const clipDraft = updatePreview({ clipboardImageReady: true });
          if (clipDraft.urlTruncated) {
            draft = updatePreview({ clipboardImageReady: false });
            await copyTextToClipboard(draft.body, openGhBtn);
            if (isDesktop) {
              tempExport = exportCartToTempFolderAndReveal(cart, { reveal: false, app: this.app, plugin: this.plugin });
            } else {
              downloadAllCartFiles(hostDoc);
            }
            noticeMsg = "↗ Opened GitHub, copied full report to clipboard (Ctrl+V), AND exported your redacted screenshot!";
          } else {
            draft = clipDraft;
            noticeMsg = "📸 Opened GitHub & copied redacted screenshot to clipboard — press Ctrl+V in GitHub!";
          }
        } else {
          if (isDesktop) {
            tempExport = exportCartToTempFolderAndReveal(cart, { reveal: false, app: this.app, plugin: this.plugin });
          }
          if (tempExport && tempExport.count > 0) {
            noticeMsg = `↗ Opened GitHub & exported ${cart[0].filename} to a private folder — drag & drop it onto GitHub!`;
          } else {
            const saved = downloadAllCartFiles(hostDoc);
            noticeMsg = saved
              ? `💾 Saved ${cart[0].filename} — drag & drop it onto GitHub!`
              : "Click 💾 Save PNG on your screenshot below, then drag & drop it onto GitHub.";
          }
        }
      } else if (cart.length >= 1) {
        if (isDesktop) {
          tempExport = exportCartToTempFolderAndReveal(cart, { reveal: false, app: this.app, plugin: this.plugin });
        }
        if (tempExport && tempExport.count > 0) {
          noticeMsg = `↗ Opened GitHub & exported ${tempExport.count} redacted file(s) into a private folder — drag & drop them onto the GitHub issue!`;
        } else {
          const saved = downloadAllCartFiles(hostDoc);
          noticeMsg = saved
            ? `💾 Saved ${saved} redacted file(s) — drag & drop them onto GitHub!`
            : "Use 💾 Save PNG / 💾 Save File on your Cart items below to attach them on GitHub.";
        }
      }

      const opened = await openExternalUrlSafe(draft.url, hostWin, hostDoc);
      if (tempExport && tempExport.outDir) {
        const st = (hostWin && typeof hostWin.setTimeout === "function") ? hostWin.setTimeout.bind(hostWin) : setTimeout;
        st(() => revealFolderInOs(tempExport.outDir), 220);
      }
      if (opened) {
        if (noticeMsg) showWindowAwareNotice(hostDoc, noticeMsg);
      } else {
        await copyTextToClipboard(draft.body, openGhBtn);
        showWindowAwareNotice(
          hostDoc,
          `Could not launch browser automatically — copied scrubbed report to clipboard; open ${draft.pluginName} (${draft.repo}) on GitHub manually.`
        );
      }
    });

    const copyBtn = foot.createEl("button", {
      type: "button",
      cls: "ao-doc-act-btn",
      text: "📋 Copy Markdown",
    });
    copyBtn.addEventListener("click", async () => {
      const hostDoc = copyBtn.ownerDocument || this.targetDoc;
      if (!(await ensureFailClosedIrbReady(hostDoc))) return;
      const draft = updatePreview({ clipboardImageReady: false });
      if (!draft) return;
      const ok = await copyTextToClipboard(draft.body, copyBtn);
      showWindowAwareNotice(hostDoc, ok ? `Copied scrubbed report for ${draft.pluginName} (${draft.repo}).` : "Clipboard copy failed.");
    });

    const saveMdBtn = foot.createEl("button", {
      type: "button",
      cls: "ao-doc-act-btn",
      text: "💾 Save Report (.md)",
    });
    setTip(saveMdBtn, "Download this privacy-scrubbed diagnostic Markdown report as a local .md file");
    saveMdBtn.addEventListener("click", async () => {
      const hostDoc = saveMdBtn.ownerDocument || this.targetDoc;
      if (!(await ensureFailClosedIrbReady(hostDoc))) return;
      const draft = updatePreview({ clipboardImageReady: false });
      if (!draft) return;
      const fn = `${draft.repo}_${draft.issueType}_report.md`;
      const ok = downloadCartAttachment(hostDoc, {
        filename: fn,
        isImage: false,
        rawBytes: new TextEncoder().encode(draft.body),
        mimeType: "text/markdown",
        _alreadyScrubbed: true,
      }, this.app, this.plugin);
      showWindowAwareNotice(hostDoc, ok ? `💾 Saved ${fn}` : "Could not save diagnostic .md file.");
    });

    const rasterCartImgs = cart.filter((it) => it && it.isImage && (it.redactedDataUrl || it.origDataUrl) && !/\.svg$/i.test(String(it.filename || "")));
    if (rasterCartImgs.length > 1 && rasterCartImgs.length <= 6) {
      rasterCartImgs.forEach((imgIt, rIdx) => {
        const qCopy = foot.createEl("button", {
          type: "button",
          cls: "ao-doc-act-btn",
          text: `📋 #${rIdx + 1} PNG`,
        });
        setTip(qCopy, `Copy redacted image #${rIdx + 1} (${imgIt.filename}) to clipboard for rapid Ctrl+V pasting on GitHub`);
        qCopy.addEventListener("click", async () => {
          const hostDoc = qCopy.ownerDocument || this.targetDoc;
          const ok = await copyPngDataUrlToClipboard(imgIt.redactedDataUrl || imgIt.origDataUrl, hostDoc);
          showWindowAwareNotice(hostDoc, ok ? `📸 Copied #${rIdx + 1} (${imgIt.filename}) — press Ctrl+V on GitHub!` : "Use 📂 Export to Folder or 💾 Save PNG.");
        });
      });
    }

    const viewCartBtn = foot.createEl("button", {
      type: "button",
      cls: "ao-doc-act-btn",
      text: `🛒 Open Capture Cart (${cart.length})`,
    });
    setTip(viewCartBtn, "Open the in-app visual Capture Cart drawer to inspect, redact, or manage your screenshots");
    viewCartBtn.addEventListener("click", () => {
      const hostDoc = viewCartBtn.ownerDocument || this.targetDoc;
      if (typeof openCaptureCartDrawer === "function") {
        openCaptureCartDrawer(this.app, {
          targetDoc: hostDoc,
          sourcePluginId: this.issueRepoId || this.snapshot.sourcePluginId,
          sourcePluginName: this.snapshot.sourcePluginName,
        });
      }
    });

    if (cart.length > 0) {
      const isDesktopExport = Boolean(getDesktopRequire());
      const dlCartBtn = foot.createEl("button", {
        type: "button",
        cls: "ao-doc-act-btn",
        text: isDesktopExport ? `📂 Export to Folder (${cart.length})` : `💾 Save PNG(s) (${cart.length})`,
      });
      setTip(
        dlCartBtn,
        isDesktopExport
          ? "Silently export all redacted Capture Cart files into a private temp folder and open it for drag-and-drop (zero save prompts)"
          : "Save redacted Capture Cart attachments for GitHub upload"
      );
      dlCartBtn.addEventListener("click", async () => {
        const hostDoc = dlCartBtn.ownerDocument || this.targetDoc;
        if (!(await ensureFailClosedIrbReady(hostDoc))) return;
        if (isDesktopExport) {
          const exp = exportCartToTempFolderAndReveal(cart, { reveal: true, app: this.app, plugin: this.plugin });
          if (exp && exp.count > 0) {
            showWindowAwareNotice(hostDoc, `📂 Exported ${exp.count} redacted file(s) to a private folder — drag & drop them onto GitHub!`);
            return;
          }
        }
        const saved = downloadAllCartFiles(hostDoc);
        showWindowAwareNotice(hostDoc, saved ? `💾 Saved ${saved} redacted file(s).` : "Could not export Cart files.");
      });
    }

    const hasPat = Boolean(this.plugin.getOwnSecret(GITHUB_PAT_SECRET_ID));
    if (hasPat) {
      const directBtn = foot.createEl("button", {
        type: "button",
        cls: "ao-doc-act-btn is-issue",
        text: "🚀 Submit Directly via PAT",
      });
      setTip(directBtn, "Creates the GitHub Issue directly using your optional SecretStorage PAT");
      directBtn.addEventListener("click", async () => {
        const hostDoc = directBtn.ownerDocument || this.targetDoc;
        if (!(await ensureFailClosedIrbReady(hostDoc))) return;
        const draft = updatePreview();
        if (!draft) return;
        void this.submitIssueViaPat(draft);
      });
    }
  }
}

module.exports = {
  GITHUB_PAT_SECRET_ID,
  ALLOWED_CART_EXT_RE,
  BLOCKED_IRB_FILENAME_RE,
  playCameraShutterSound,
  collectLiveSuiteSnapshot,
  captureRedactedSnapshotToCart,
  exportCartToTempFolderAndReveal,
  openExternalUrlSafe,
  downloadCartAttachment,
  scrubTextWithActiveIrbShield,
  OrganonSuiteDoctorGuideModal,
  OrganonSuiteDoctorModal,
};
