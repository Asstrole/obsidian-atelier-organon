"use strict";

const { Modal, Notice, TFile, TFolder, Scope, setIcon } = require("obsidian");
const OrganonCore = require("../core/organon-core.js");
const BlueprintCore = require("../core/blueprint-core.js");
const {
  getUiTheme,
  mountSvg,
  setObsTip,
  renderOrganonLogoBentoSVG,
  renderStudioWorkflowDiagramSVG,
  renderAporiaAtelierEmblemSVG,
} = require("./bento-svg.js");
const { copyTextInHostWindow, showWindowAwareNotice } = require("./pipeline-guide-ui.js");

const CURATED_ICON_GROUPS = [
  { label: "Study", icons: ["📖", "📚", "🔬", "🧪", "🧭", "🎓", "📐", "🔍", "💡", "🧠", "📌", "🎯"] },
  { label: "Structure", icons: ["🗂️", "📋", "📊", "🧩", "🗺️", "🏛️", "🔗", "🏷️", "📁", "🧾", "🧱", "🪜"] },
  { label: "Lexicon", icons: ["✍️", "📝", "🗣️", "🔤", "⚖️", "📜", "💬", "✨", "🪞", "🎭", "🌿", "🔎"] },
  { label: "Actions", icons: ["⚡", "🚀", "🛡️", "🔧", "↻", "➕", "🎨", "🌐", "⏱️", "⭐", "💎", "🔥"] },
];

function applyLucide(el, name, fallback) {
  if (!el) return;
  if (typeof setIcon === "function" && name) {
    try {
      setIcon(el, name);
      if (el.childNodes && el.childNodes.length > 0) return;
    } catch (_err) {}
  }
  el.setText(fallback || "•");
}

function buildBlueprintFromTemplateMarkdown(basename, rawMarkdown) {
  const src = String(rawMarkdown || "");
  const blocks = [];
  let body = src;
  if (src.startsWith("---\n")) {
    const end = src.indexOf("\n---\n", 4);
    if (end !== -1) {
      blocks.push(BlueprintCore.createBlock("frontmatter", {
        title: "Frontmatter",
        content: src.slice(4, end).trim(),
      }));
      body = src.slice(end + 5).trim();
    }
  }
  const sections = body.split(/\n(?=##\s+)/);
  for (const sec of sections) {
    const trimmed = sec.trim();
    if (!trimmed) continue;
    const nl = trimmed.indexOf("\n");
    if (trimmed.startsWith("## ")) {
      const heading = (nl === -1 ? trimmed.slice(3) : trimmed.slice(3, nl)).trim();
      const content = nl === -1 ? "" : trimmed.slice(nl + 1).trim();
      const type = /vc-cloud|pill/i.test(content)
        ? "pill-cloud"
        : /^\|.+\|/m.test(content)
        ? "table"
        : /AO_USER_START/i.test(content)
        ? "protected-notes"
        : /^###\s+/m.test(content)
        ? "entry-card"
        : "freeform";
      blocks.push(BlueprintCore.createBlock(type, { title: heading, content }));
    } else {
      const type = /vc-cloud|pill/i.test(trimmed)
        ? "pill-cloud"
        : /AO_USER_START/i.test(trimmed)
        ? "protected-notes"
        : "freeform";
      blocks.push(BlueprintCore.createBlock(type, { title: "Lead Section", content: trimmed }));
    }
  }
  if (!blocks.length) blocks.push(BlueprintCore.createBlock("freeform", { title: "Template Body", content: src.trim() }));
  const slug = "/" + String(basename || "template")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
  return BlueprintCore.createEmptyBlueprint({
    cmd: slug || "/template",
    icon: "📄",
    title: String(basename || "Imported Template"),
    desc: "Imported read-only from vault template " + basename + ".md",
    tags: ["template", "imported"],
    mode: "write",
    promptLead: "Follow the imported template structure faithfully, preserving existing user notes and verifying every [[wikilink]].",
    blocks,
  });
}

function mountModalBrandSeal(parent, theme, plugin, sourceLabel) {
  const pipeUi = require("./pipeline-guide-ui.js");
  const appRef = plugin && plugin.app;
  const openPipe = (btn) => {
    if (pipeUi && typeof pipeUi.openPipelineGuideModal === "function" && appRef) {
      pipeUi.openPipelineGuideModal(appRef, "l5-ai", btn);
      return;
    }
    if (plugin && typeof plugin.openCommandCenterOrSettings === "function") {
      plugin.openCommandCenterOrSettings();
    }
  };
  if (
    pipeUi &&
    typeof pipeUi.appendSuiteDoctorButton === "function" &&
    appRef &&
    !(parent && typeof parent.querySelector === "function" && parent.querySelector(".aa-doctor-icon-btn"))
  ) {
    pipeUi.appendSuiteDoctorButton(parent, appRef, {
      compact: true,
      sourcePluginId: "atelier-organon",
      sourcePluginName: typeof sourceLabel === "string" && sourceLabel ? sourceLabel : "Visual Blueprint Studio",
    });
  }
  if (
    pipeUi &&
    typeof pipeUi.openStudioGuideModal === "function" &&
    appRef &&
    !/Guide/i.test(String(sourceLabel || "")) &&
    !(parent && typeof parent.querySelector === "function" && parent.querySelector(".aa-guide-icon-btn"))
  ) {
    const helpBtn = parent.createEl("button", {
      type: "button",
      cls: "aa-guide-icon-btn is-compact",
      attr: { "aria-label": `Open Blueprint Studio Guide (${sourceLabel || "Blueprint Studio"})` },
    });
    if (typeof pipeUi.mountGuideQuestionIcon === "function") pipeUi.mountGuideQuestionIcon(helpBtn, 13);
    else helpBtn.textContent = "?";
    setObsTip(helpBtn, `Open Visual Blueprint Studio Guide (${sourceLabel || "Blueprint Studio"})`);
    helpBtn.addEventListener("click", () => {
      pipeUi.openStudioGuideModal(appRef, "blueprint-studio", {
        initialTab: /Import|Template/i.test(String(sourceLabel || "")) ? "import-packs-sync" : "workflow-starters",
        sourceEl: helpBtn,
        targetDoc: helpBtn.ownerDocument,
      });
    });
  }
  const sealBtn = parent.createEl("button", {
    type: "button",
    cls: "ao-modal-seal ao-seal-btn",
  });
  setObsTip(sealBtn, "Aporia Atelier — Open Interactive Research Pipeline Guide (L0–L5)");
  mountSvg(sealBtn, renderAporiaAtelierEmblemSVG(theme, 24));
  sealBtn.addEventListener("click", () => openPipe(sealBtn));
  return sealBtn;
}

class BlueprintHelpModal extends Modal {
  constructor(app, plugin, onTrySample) {
    super(app);
    this.plugin = plugin;
    this.onTrySample = typeof onTrySample === "function" ? onTrySample : null;
  }

  open() {
    const pipeUiHelp = require("./pipeline-guide-ui.js");
    if (pipeUiHelp && typeof pipeUiHelp.openStudioGuideModal === "function") {
      const actions = [];
      if (this.onTrySample) {
        actions.push({
          label: "🧪 Try Sample Blueprint",
          accent: true,
          closeOnClick: true,
          onClick: () => this.onTrySample(),
        });
      }
      return pipeUiHelp.openStudioGuideModal(this.app, "blueprint-studio", {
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
    this.modalEl.addClass("ao-help-modal-shell");
    this.contentEl.empty();
    this.contentEl.addClass("ao-help-modal");

    const pipeUiHelp = require("./pipeline-guide-ui.js");
    let right;
    if (pipeUiHelp && typeof pipeUiHelp.renderUnifiedHeader === "function") {
      const helpUhead = pipeUiHelp.renderUnifiedHeader(this.contentEl, this.app, {
        variant: "modal",
        inModal: true,
        extraClass: "ao-studio-header",
        tone: "organon",
        stageId: "l5-ai",
        bentoSvg: renderOrganonLogoBentoSVG(theme),
        title: "Blueprint Studio Quick-Start Guide",
        subtitle: "Visual prompt & Markdown builder — zero Nunjucks or template syntax required",
        rightClass: "ao-studio-head-actions",
      });
      right = helpUhead.rightEl;
    } else {
      const head = this.contentEl.createDiv({ cls: "ao-studio-header" });
      const brand = head.createDiv({ cls: "ao-studio-brand" });
      const logoBox = brand.createDiv({ cls: "ao-logo-box" });
      mountSvg(logoBox, renderOrganonLogoBentoSVG(theme));
      const tw = brand.createDiv({ cls: "ao-studio-title-wrap" });
      tw.createDiv({ cls: "ao-studio-title", text: "Blueprint Studio Quick-Start Guide" });
      tw.createDiv({ cls: "ao-studio-sub", text: "Visual prompt & Markdown builder — zero Nunjucks or template syntax required" });
      right = head.createDiv({ cls: "ao-studio-head-actions" });
    }
    if (pipeUiHelp && typeof pipeUiHelp.appendBetaBadge === "function") {
      pipeUiHelp.appendBetaBadge(right, this.app, {
        sourcePluginId: "atelier-organon",
        sourcePluginName: "Blueprint Studio Quick-Start Guide",
      });
    }
    mountModalBrandSeal(right, theme, this.plugin, "Blueprint Studio Quick-Start Guide");

    const stepsGrid = this.contentEl.createDiv({ cls: "ao-help-grid" });
    const steps = [
      {
        num: 1,
        title: "1. Choose or Import",
        text: "Start from a Starter Pack, click + New, or import an existing vault Markdown template or Chat_Commands.json (strictly read-only).",
      },
      {
        num: 2,
        title: "2. Add & Reorder Blocks",
        text: "Click or drag any block chip (+ Frontmatter, + Entry Card, etc.) straight into the Active Blocks stack, then drag its ⠿ handle or click ↑ ↓.",
      },
      {
        num: 3,
        title: "3. Variables & Live Preview",
        text: "Wrap any placeholder in {{double_braces}}. Sample inputs appear automatically so you can inspect Markdown, prompt output, and ghost-link checks live.",
      },
      {
        num: 4,
        title: "4. Load & Diff-Before-Apply",
        text: "Click Load in Workbench → to drop the compiled prompt into the sidebar. In Write mode, edits always render as a guarded diff before touching notes.",
      },
    ];
    for (const s of steps) {
      const card = stepsGrid.createDiv({ cls: "ao-help-card" });
      const diag = card.createDiv({ cls: "ao-help-diagram" });
      mountSvg(diag, renderStudioWorkflowDiagramSVG(s.num, theme));
      card.createDiv({ cls: "ao-help-card-title", text: s.title });
      card.createDiv({ cls: "ao-help-card-text", text: s.text });
    }

    this.contentEl.createDiv({ cls: "ao-section-label ao-help-legend-label", text: "Block Reference (7 Building Blocks)" });
    const legend = this.contentEl.createDiv({ cls: "ao-help-legend" });
    for (const bt of BlueprintCore.BLOCK_TYPES) {
      const item = legend.createDiv({ cls: "ao-help-legend-item" });
      item.createSpan({ cls: "ao-help-legend-name", text: bt.icon + " " + bt.label });
      item.createSpan({ cls: "ao-help-legend-desc", text: bt.desc });
    }

    const foot = this.contentEl.createDiv({ cls: "ao-help-foot" });
    const tip = foot.createSpan({
      cls: "ao-help-tip",
      text: "Tip: Hover any button for Obsidian popup help. OS emoji picker shortcut: Ctrl+. (Linux/Win) or Cmd+Ctrl+Space (macOS).",
    });
    setObsTip(tip, "Also available via the smiley Icon Picker button next to the Icon field");
    const footActs = foot.createDiv({ cls: "ao-studio-head-actions" });
    const tryBtn = footActs.createEl("button", {
      type: "button",
      cls: "ao-btn",
      text: "Try Sample Blueprint (/new-cluster)",
    });
    tryBtn.addEventListener("click", () => {
      if (this.onTrySample) this.onTrySample();
      this.close();
    });
    const gotItBtn = footActs.createEl("button", {
      type: "button",
      cls: "ao-btn ao-btn-primary mod-cta",
      text: "Got it",
    });
    gotItBtn.addEventListener("click", () => this.close());
  }

  onClose() {
    if (this._searchFocusTimer) {
      try {
        const win = (this.contentEl && this.contentEl.ownerDocument && this.contentEl.ownerDocument.defaultView) || (typeof window !== "undefined" ? window : null);
        const cancel = win && typeof win.clearTimeout === "function" ? win.clearTimeout.bind(win) : clearTimeout;
        cancel(this._searchFocusTimer);
      } catch (_err) {}
      this._searchFocusTimer = null;
    }
    this.contentEl.empty();
  }
}

class TemplateBrowserModal extends Modal {
  constructor(app, plugin, onPick) {
    super(app);
    this.plugin = plugin;
    this.onPick = typeof onPick === "function" ? onPick : null;
    this.mode = "templates"; // "search" | "vault" | "templates"
    this.filterText = "";
    this.selectedFolder = "";
    this.selectedFile = null;
    this.previewText = "";
    this.expandedFolders = new Set();
  }

  onOpen() {
    this.modalEl.addClass("ao-tpl-modal-shell");
    this.contentEl.addClass("ao-tpl-modal");
    const all = this.app.vault.getMarkdownFiles();
    const firstTpl = all.find((f) => /(^|\/)_?templates?(\/|$)/i.test(f.path));
    if (firstTpl) {
      this.mode = "templates";
      this.selectedFile = firstTpl;
      this.expandedFolders.add(firstTpl.parent ? firstTpl.parent.path : "");
      this.loadPreview(firstTpl);
    } else if (all[0]) {
      this.mode = "search";
      this.selectedFile = all[0];
      this.loadPreview(all[0]);
    }
    this.render();
  }

  async loadPreview(file) {
    if (!file) {
      this.previewText = "";
      if (this.previewPreEl) this.previewPreEl.setText("Select a Markdown note to preview its structure.");
      return;
    }
    try {
      const text = await this.app.vault.read(file);
      this.previewText = text.slice(0, 6000);
    } catch (_err) {
      this.previewText = "(Could not read file preview.)";
    }
    if (this.previewPreEl) {
      this.previewPreEl.setText(this.previewText || "(Empty file)");
    }
    if (this.previewMetaEl) {
      this.previewMetaEl.setText(file.path + " · Read-only preview");
    }
    if (this.importBtnEl) {
      this.importBtnEl.disabled = false;
    }
  }

  getFilteredFiles() {
    const all = this.app.vault.getMarkdownFiles().slice();
    all.sort((a, b) => {
      const at = /(^|\/)_?templates?(\/|$)/i.test(a.path) ? 0 : 1;
      const bt = /(^|\/)_?templates?(\/|$)/i.test(b.path) ? 0 : 1;
      if (at !== bt) return at - bt;
      return (b.stat.mtime || 0) - (a.stat.mtime || 0);
    });

    if (this.mode === "templates") {
      const isTpl = (f) => /(^|\/)_?templates?(\/|$)/i.test(f.path);
      const isVocab = (f) => {
        const fm = this.app.metadataCache.getFileCache(f)?.frontmatter;
        const cc = fm && (fm.cssclasses || fm.cssclass);
        return cc && String(cc).toLowerCase().includes("vocab-page");
      };
      const tpls = all.filter((f) => isTpl(f) || isVocab(f));
      const recents = all.filter((f) => !isTpl(f) && !isVocab(f)).slice(0, 12);
      return tpls.concat(recents);
    }

    if (this.mode === "vault") {
      if (!this.selectedFolder || this.selectedFolder === "__ALL__") return all;
      if (this.selectedFolder === "__ROOT__") return all.filter((f) => !f.parent || !f.parent.path || f.parent.path === "/");
      return all.filter((f) => f.path === this.selectedFolder || f.path.startsWith(this.selectedFolder + "/"));
    }

    return all;
  }

  render() {
    const doc = this.contentEl.ownerDocument;
    const theme = getUiTheme(doc);
    this.contentEl.empty();

    // Unified Modal Header matching Zotero Desk 3-icon browser pattern
    const pipeUiTpl = require("./pipeline-guide-ui.js");
    const tplUhead = pipeUiTpl.renderUnifiedHeader(this.contentEl, this.app, {
      variant: "modal",
      inModal: true,
      extraClass: "ao-tpl-head",
      tone: "organon",
      stageId: "l5-ai",
      bentoSvg: renderOrganonLogoBentoSVG(theme),
      title: "Import Markdown Template (Read-Only)",
      subtitle: "Preview any note or template before converting it into an editable Visual Blueprint",
      rightClass: "ao-tpl-head-right",
    });
    const rightControls = tplUhead.rightEl;
    const modeBtns = rightControls.createDiv({ cls: "ao-tpl-mode-btns" });
    const modes = [
      { id: "search", icon: "search", fallback: "S", tip: "Search all Markdown notes & templates" },
      { id: "vault", icon: "folder-tree", fallback: "F", tip: "Browse Obsidian Vault folders (blue folder tree)" },
      { id: "templates", icon: "layout-template", fallback: "T", tip: "Curated Templates, Vocab pages & Recent notes" },
    ];
    for (const m of modes) {
      const mb = modeBtns.createEl("button", {
        type: "button",
        cls: "ao-icon-btn ao-tpl-mode-btn" + (this.mode === m.id ? " is-active" : ""),
      });
      applyLucide(mb, m.icon, m.fallback);
      setObsTip(mb, m.tip);
      mb.addEventListener("click", () => {
        if (this.mode === m.id) return;
        this.mode = m.id;
        this.render();
      });
    }
    if (pipeUiTpl && typeof pipeUiTpl.appendBetaBadge === "function") {
      pipeUiTpl.appendBetaBadge(rightControls, this.app, {
        sourcePluginId: "atelier-organon",
        sourcePluginName: "Import Markdown Template",
      });
    }
    mountModalBrandSeal(rightControls, theme, this.plugin, "Import Markdown Template");

    // Body layout
    const body = this.contentEl.createDiv({ cls: "ao-tpl-body" + (this.mode === "vault" ? " has-tree" : "") });

    if (this.mode === "vault") {
      const treePane = body.createDiv({ cls: "ao-tpl-tree" });
      this.renderFolderTree(treePane);
    }

    const listPane = body.createDiv({ cls: "ao-tpl-list-pane" });
    const search = listPane.createEl("input", {
      type: "text",
      cls: "ao-input ao-tpl-search",
      attr: { placeholder: "Filter by name, folder, or tag…" },
    });
    search.value = this.filterText;
    const listWrap = listPane.createDiv({ cls: "ao-tpl-list" });
    const drawList = () => {
      listWrap.empty();
      const q = this.filterText.trim().toLowerCase();
      const base = this.getFilteredFiles();
      const matches = q
        ? base.filter((f) => {
            const fm = this.app.metadataCache.getFileCache(f)?.frontmatter;
            const tagStr = fm && fm.tags ? (Array.isArray(fm.tags) ? fm.tags.join(" ") : String(fm.tags)) : "";
            return (f.path + " " + f.basename + " " + tagStr).toLowerCase().includes(q);
          })
        : base;
      if (!matches.length) {
        listWrap.createDiv({ cls: "ao-empty-hint", text: "No Markdown files match this filter." });
        return;
      }
      for (const f of matches.slice(0, 120)) {
        const isSel = this.selectedFile && this.selectedFile.path === f.path;
        const row = listWrap.createEl("button", {
          type: "button",
          cls: "ao-tpl-row" + (isSel ? " is-active" : ""),
        });
        const top = row.createDiv({ cls: "ao-tpl-row-top" });
        const fIco = top.createSpan({ cls: "ao-tpl-row-ico" });
        const isTpl = /(^|\/)_?templates?(\/|$)/i.test(f.path);
        applyLucide(fIco, isTpl ? "layout-template" : "file-text", "•");
        top.createSpan({ cls: "ao-tpl-row-name", text: f.basename });
        if (isTpl) top.createSpan({ cls: "ao-tier-pill is-vault", text: "Template" });
        row.createDiv({ cls: "ao-tpl-row-path", text: f.parent && f.parent.path !== "/" ? f.parent.path : "(vault root)" });
        setObsTip(row, f.path);
        row.addEventListener("click", () => {
          this.selectedFile = f;
          drawList();
          this.loadPreview(f);
        });
        row.addEventListener("dblclick", () => {
          this.selectedFile = f;
          this.confirmPick();
        });
      }
    };
    search.addEventListener("input", () => {
      this.filterText = search.value;
      drawList();
    });
    drawList();

    // Right preview pane
    const previewPane = body.createDiv({ cls: "ao-tpl-preview" });
    const pHead = previewPane.createDiv({ cls: "ao-tpl-preview-head" });
    this.previewMetaEl = pHead.createDiv({
      cls: "ao-tpl-preview-meta",
      text: this.selectedFile ? this.selectedFile.path + " · Read-only preview" : "No file selected",
    });
    this.importBtnEl = pHead.createEl("button", {
      type: "button",
      cls: "ao-btn ao-btn-primary ao-btn-sm",
      text: "Import as Blueprint",
    });
    this.importBtnEl.disabled = !this.selectedFile;
    setObsTip(this.importBtnEl, "Reads the selected note without modifying it and converts its sections into a Visual Blueprint");
    this.importBtnEl.addEventListener("click", () => this.confirmPick());

    this.previewPreEl = previewPane.createEl("pre", { cls: "ao-preview-code ao-tpl-preview-code" });
    this.previewPreEl.setText(this.previewText || "Select a Markdown note to preview its structure.");

    if (this.mode === "search") {
      const win = (this.contentEl && this.contentEl.ownerDocument && this.contentEl.ownerDocument.defaultView) || (typeof window !== "undefined" ? window : null);
      const cancel = win && typeof win.clearTimeout === "function" ? win.clearTimeout.bind(win) : clearTimeout;
      const sched = win && typeof win.setTimeout === "function" ? win.setTimeout.bind(win) : setTimeout;
      if (this._searchFocusTimer) {
        try { cancel(this._searchFocusTimer); } catch (_err) {}
      }
      this._searchFocusTimer = sched(() => {
        this._searchFocusTimer = null;
        try { search.focus(); } catch (_err) {}
      }, 10);
    }
  }

  renderFolderTree(container) {
    container.empty();
    const allFiles = this.app.vault.getMarkdownFiles();
    const counts = new Map();
    const folderObjs = [];
    for (const f of allFiles) {
      let cur = f.parent;
      while (cur && cur.path && cur.path !== "/") {
        counts.set(cur.path, (counts.get(cur.path) || 0) + 1);
        cur = cur.parent;
      }
    }
    const root = this.app.vault.getRoot();
    const walk = (folder, depth) => {
      if (!folder || !Array.isArray(folder.children)) return;
      const subs = folder.children.filter((c) => c instanceof TFolder);
      subs.sort((a, b) => {
        const at = /^_?templates?$/i.test(a.name) ? 0 : 1;
        const bt = /^_?templates?$/i.test(b.name) ? 0 : 1;
        if (at !== bt) return at - bt;
        return a.name.localeCompare(b.name);
      });
      for (const s of subs) {
        if (!counts.get(s.path)) continue;
        folderObjs.push({ folder: s, depth });
        if (this.expandedFolders.has(s.path)) walk(s, depth + 1);
      }
    };
    walk(root, 0);

    const allRow = container.createDiv({
      cls: "ao-tree-row" + (!this.selectedFolder || this.selectedFolder === "__ALL__" ? " is-active" : ""),
    });
    const allIco = allRow.createSpan({ cls: "ao-tree-ico is-blue" });
    applyLucide(allIco, "library", "");
    allRow.createSpan({ cls: "ao-tree-label", text: "All Notes" });
    allRow.createSpan({ cls: "ao-tree-count", text: String(allFiles.length) });
    allRow.addEventListener("click", () => {
      this.selectedFolder = "__ALL__";
      this.render();
    });

    for (const entry of folderObjs) {
      const f = entry.folder;
      const hasChildFolders = f.children.some((c) => c instanceof TFolder && counts.get(c.path));
      const isExp = this.expandedFolders.has(f.path);
      const row = container.createDiv({
        cls: "ao-tree-row" + (this.selectedFolder === f.path ? " is-active" : ""),
      });
      row.style.paddingLeft = (6 + entry.depth * 13) + "px";

      const twirl = row.createSpan({ cls: "ao-tree-twirl" });
      if (hasChildFolders) {
        twirl.setText(isExp ? "▾" : "▸");
        twirl.addEventListener("click", (e) => {
          e.stopPropagation();
          if (this.expandedFolders.has(f.path)) this.expandedFolders.delete(f.path);
          else this.expandedFolders.add(f.path);
          this.renderFolderTree(container);
        });
      }

      const ico = row.createSpan({ cls: "ao-tree-ico is-blue" });
      applyLucide(ico, isExp && hasChildFolders ? "folder-open" : "folder", "");
      row.createSpan({ cls: "ao-tree-label", text: f.name });
      row.createSpan({ cls: "ao-tree-count", text: String(counts.get(f.path) || 0) });
      setObsTip(row, f.path);
      row.addEventListener("click", () => {
        this.selectedFolder = f.path;
        if (hasChildFolders && !this.expandedFolders.has(f.path)) this.expandedFolders.add(f.path);
        this.render();
      });
    }
  }

  confirmPick() {
    if (!this.selectedFile) return;
    const picked = this.selectedFile;
    this.close();
    if (this.onPick) this.onPick(picked);
  }

  onClose() {
    if (this._searchFocusTimer) {
      try {
        const win = (this.contentEl && this.contentEl.ownerDocument && this.contentEl.ownerDocument.defaultView) || (typeof window !== "undefined" ? window : null);
        const cancel = win && typeof win.clearTimeout === "function" ? win.clearTimeout.bind(win) : clearTimeout;
        cancel(this._searchFocusTimer);
      } catch (_err) {}
      this._searchFocusTimer = null;
    }
    this.contentEl.empty();
  }
}

class BlueprintStudioModal extends Modal {
  constructor(app, plugin, opts) {
    super(app);
    this.plugin = plugin;
    const o = opts || {};
    this.onLoadInWorkbench = typeof o.onLoadInWorkbench === "function" ? o.onLoadInWorkbench : null;
    this.working = JSON.parse(JSON.stringify(plugin.getBlueprints()));
    this.selectedId = o.blueprintId || (this.working[0] && this.working[0].id) || "";
    this.searchQuery = "";
    this.previewMode = "markdown";
    this.sampleVars = {};
    this.dragBlockIdx = -1;
    this.dragNewBlockType = "";
    this.dirty = false;
    this._iconPopoverEl = null;
    this._iconDocCleanup = null;
    this._iconScope = null;
  }

  onOpen() {
    const doc = this.contentEl.ownerDocument;
    const theme = getUiTheme(doc);
    this.modalEl.addClass("ao-studio-modal-shell");
    this.contentEl.empty();
    this.contentEl.addClass("ao-studio-modal", "ao-modal");

    // Unified Modal Header
    const pipeUiBp = require("./pipeline-guide-ui.js");
    const bpUhead = pipeUiBp.renderUnifiedHeader(this.contentEl, this.app, {
      variant: "modal",
      inModal: true,
      extraClass: "ao-studio-header",
      tone: "organon",
      stageId: "l5-ai",
      bentoSvg: renderOrganonLogoBentoSVG(theme),
      title: "Visual Blueprint Studio",
      subtitle: "Schema " + BlueprintCore.BLUEPRINT_PACK_VERSION + " · Build, drag & drop blocks, guard ghost links",
      rightClass: "ao-studio-head-actions",
    });
    const headRight = bpUhead.rightEl;

    const exportBtn = headRight.createEl("button", { type: "button", cls: "ao-btn ao-btn-sm", text: "Export JSON" });
    setObsTip(exportBtn, "Copy all blueprints as an ao-blueprint-pack-v1 JSON pack");
    exportBtn.addEventListener("click", () => this.handleExport());

    const shareKitBtn = headRight.createEl("button", { type: "button", cls: "ao-btn ao-btn-sm", text: "🎁 + Share Kit" });
    if (typeof pipeUiBp.bindObsidianShareKitToggle === "function") {
      pipeUiBp.bindObsidianShareKitToggle(shareKitBtn, this.app, {
        labelIdle: "🎁 + Share Kit",
        labelLoaded: "✓ Share Kit",
        tipIdle: "Save Blueprint Pack (.json) to vault and stage into the Colleague Share Kit Cart",
        tipLoaded: "Blueprint Pack staged in Colleague Share Kit — click again to unload",
        fileName: "Atelier_Organon_Blueprints.json",
        buildAssets: async () => {
          if (this.plugin && typeof this.plugin.exportBlueprintPackToVault === "function") {
            const saved = await this.plugin.exportBlueprintPackToVault(this.working, {
              stageInShareKit: true,
              skipExternalStage: true,
              sourceEl: shareKitBtn,
            });
            return saved ? [saved] : [];
          }
          return [];
        },
        sourcePluginId: "atelier-organon",
        sourcePluginName: "Visual Blueprint Studio",
        stageId: "l5-ai",
      });
    } else {
      setObsTip(shareKitBtn, "Save Blueprint Pack (.json) to vault and stage into the Colleague Share Kit Cart");
      shareKitBtn.addEventListener("click", () => {
        if (this.plugin && typeof this.plugin.exportBlueprintPackToVault === "function") {
          void this.plugin.exportBlueprintPackToVault(this.working, { stageInShareKit: true, sourceEl: shareKitBtn });
        }
      });
    }

    const importBtn = headRight.createEl("button", { type: "button", cls: "ao-btn ao-btn-sm", text: "Import JSON" });
    setObsTip(importBtn, "Paste a JSON blueprint pack or Chat_Commands.json array to merge");
    importBtn.addEventListener("click", () => this.toggleImportDrawer());

    const saveBtn = headRight.createEl("button", { type: "button", cls: "ao-btn ao-btn-sm ao-btn-stage-outline", text: "Save Pack" });
    setObsTip(saveBtn, "Save all blueprints to Atelier Organon plugin settings");
    saveBtn.addEventListener("click", () => this.handleSave());

    if (typeof pipeUiBp.appendBetaBadge === "function") {
      pipeUiBp.appendBetaBadge(headRight, this.app, {
        sourcePluginId: "atelier-organon",
        sourcePluginName: "Visual Blueprint Studio",
      });
    }
    if (typeof pipeUiBp.appendSuiteDoctorButton === "function") {
      pipeUiBp.appendSuiteDoctorButton(headRight, this.app, {
        compact: true,
        sourcePluginId: "atelier-organon",
        sourcePluginName: "Visual Blueprint Studio",
      });
    }
    const guideBtn = headRight.createEl("button", { type: "button", cls: "aa-guide-icon-btn" });
    guideBtn.setAttribute("aria-label", "Open Visual Blueprint Studio Quick-Start Guide & interactive sample");
    pipeUiBp.mountGuideQuestionIcon(guideBtn, 14);
    setObsTip(guideBtn, "Open Visual Blueprint Studio Quick-Start Guide & interactive sample");
    guideBtn.addEventListener("click", () => {
      if (typeof pipeUiBp.openStudioGuideModal === "function") {
        pipeUiBp.openStudioGuideModal(this.app, "blueprint-studio", {
          actions: [
            {
              label: "🧪 Try Sample Blueprint",
              accent: true,
              closeOnClick: true,
              onClick: () => this.loadSampleBlueprint(),
            },
          ],
          sourceEl: guideBtn,
          targetDoc: guideBtn.ownerDocument,
        });
        return;
      }
      const helpModal = new BlueprintHelpModal(this.app, this.plugin, () => this.loadSampleBlueprint());
      if (typeof pipeUiBp.openModalInHostDoc === "function") {
        pipeUiBp.openModalInHostDoc(helpModal, guideBtn);
      } else {
        helpModal.open();
      }
    });
    mountModalBrandSeal(headRight, theme, this.plugin, "Visual Blueprint Studio");

    // Starter pack strip
    const packStrip = this.contentEl.createDiv({ cls: "ao-studio-pack-strip" });
    packStrip.createSpan({ cls: "ao-studio-pack-label", text: "Starter Packs:" });
    for (const pack of BlueprintCore.STARTER_PACKS) {
      const pBtn = packStrip.createEl("button", {
        type: "button",
        cls: "ao-chip-btn",
        text: pack.icon + " " + pack.name,
      });
      setObsTip(pBtn, pack.desc);
      pBtn.addEventListener("click", () => this.installStarterPack(pack.id));
    }

    const legacyBtn = packStrip.createEl("button", {
      type: "button",
      cls: "ao-chip-btn ao-chip-accent",
      text: "Import Chat_Commands.json",
    });
    setObsTip(legacyBtn, "Load existing _AI_Context/Chat_Commands.json entries (read-only)");
    legacyBtn.addEventListener("click", () => this.handleImportLegacy());

    const tplBtn = packStrip.createEl("button", {
      type: "button",
      cls: "ao-chip-btn ao-chip-accent",
      text: "Import Template (.md)",
    });
    setObsTip(tplBtn, "Browse & preview vault templates in 3 modes (strictly read-only)");
    tplBtn.addEventListener("click", () => this.handleImportMarkdownTemplate(tplBtn));

    // Optional JSON import drawer
    this.importDrawerEl = this.contentEl.createDiv({ cls: "ao-studio-import-drawer is-hidden" });
    this.importTextareaEl = this.importDrawerEl.createEl("textarea", {
      cls: "ao-textarea",
      attr: { placeholder: "Paste an ao-blueprint-pack-v1 JSON pack or legacy Chat_Commands.json array…", rows: "4" },
    });
    const impRow = this.importDrawerEl.createDiv({ cls: "ao-studio-import-row" });
    const applyImpBtn = impRow.createEl("button", { type: "button", cls: "ao-btn ao-btn-primary ao-btn-sm", text: "Merge Imported Blueprints" });
    applyImpBtn.addEventListener("click", () => this.applyJsonImport());
    const cancelImpBtn = impRow.createEl("button", { type: "button", cls: "ao-btn ao-btn-sm", text: "Cancel" });
    cancelImpBtn.addEventListener("click", () => this.importDrawerEl.addClass("is-hidden"));

    // Main 3-column workspace
    const body = this.contentEl.createDiv({ cls: "ao-studio-body" });
    this.railEl = body.createDiv({ cls: "ao-studio-rail" });
    this.editorEl = body.createDiv({ cls: "ao-studio-editor" });
    this.previewEl = body.createDiv({ cls: "ao-studio-preview" });

    this.renderAll();
  }

  loadSampleBlueprint() {
    let target = this.working.find((b) => b.cmd === "/new-cluster");
    if (!target) {
      const pack = BlueprintCore.getStarterPack("lexicon-studio");
      target = pack && pack.blueprints.find((b) => b.cmd === "/new-cluster");
      if (target) this.working.unshift(target);
    }
    if (target) {
      this.selectedId = target.id;
      this.sampleVars = Object.assign({}, this.sampleVars, {
        cluster_title: "Aporia & Inquiry",
        seed_terms: "aporia, heuristic, organon",
      });
      this.renderAll();
      new Notice("Loaded sample /new-cluster blueprint with live preview variables.");
    }
  }

  closeIconPopover() {
    if (this._iconScope) {
      try {
        this.app.keymap.popScope(this._iconScope);
      } catch (_err) {}
      this._iconScope = null;
    }
    if (this._iconPopoverEl) {
      this._iconPopoverEl.remove();
      this._iconPopoverEl = null;
    }
    if (this._iconDocCleanup) {
      this._iconDocCleanup();
      this._iconDocCleanup = null;
    }
  }

  openIconPicker(anchorBtn, bp, iconInput) {
    this.closeIconPopover();
    const doc = anchorBtn.ownerDocument;
    const pop = doc.body.createDiv({ cls: "ao-floating-popover ao-icon-picker-pop" });
    pop.createDiv({ cls: "ao-popover-head", text: "Choose Blueprint Icon" });
    for (const grp of CURATED_ICON_GROUPS) {
      pop.createDiv({ cls: "ao-popover-sub", text: grp.label });
      const grid = pop.createDiv({ cls: "ao-icon-grid" });
      for (const em of grp.icons) {
        const b = grid.createEl("button", { type: "button", cls: "ao-icon-pick-btn", text: em });
        setObsTip(b, "Use " + em);
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          bp.icon = em;
          iconInput.value = em;
          this.markDirty();
          this.renderRailList();
          this.closeIconPopover();
        });
      }
    }
    pop.createDiv({
      cls: "ao-popover-foot",
      text: "OS emoji picker: Ctrl+. (Linux/Win) or Cmd+Ctrl+Space (macOS)",
    });

    const rect = anchorBtn.getBoundingClientRect();
    const pw = 264;
    const ph = 415;
    const win = (doc && doc.defaultView) || (typeof window !== "undefined" ? window : null);
    const vw = (win && win.innerWidth) || 960;
    const vh = (win && win.innerHeight) || 720;
    const left = Math.max(8, Math.min(vw - pw - 8, rect.left - pw + rect.width));
    const top = Math.max(8, Math.min(vh - ph - 8, rect.bottom + 6));
    pop.style.left = left + "px";
    pop.style.top = top + "px";
    this._iconPopoverEl = pop;
    this._iconScope = new Scope();
    this._iconScope.register([], "Escape", () => {
      this.closeIconPopover();
      return false;
    });
    this.app.keymap.pushScope(this._iconScope);

    let disposed = false;
    const onDown = (e) => {
      if (!pop.contains(e.target) && e.target !== anchorBtn) this.closeIconPopover();
    };
    const onEscCapture = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();
        this.closeIconPopover();
      }
    };
    if (win && typeof win.addEventListener === "function") {
      win.addEventListener("keydown", onEscCapture, true);
    }
    const sched = win && typeof win.setTimeout === "function" ? win.setTimeout.bind(win) : setTimeout;
    const cancel = win && typeof win.clearTimeout === "function" ? win.clearTimeout.bind(win) : clearTimeout;
    const timer = sched(() => {
      if (disposed) return;
      doc.addEventListener("pointerdown", onDown, true);
      doc.addEventListener("mousedown", onDown, true);
    }, 0);
    this._iconDocCleanup = () => {
      disposed = true;
      try {
        if (win && typeof win.removeEventListener === "function") win.removeEventListener("keydown", onEscCapture, true);
      } catch (_err) {}
      try {
        cancel(timer);
      } catch (_err) {}
      doc.removeEventListener("pointerdown", onDown, true);
      doc.removeEventListener("mousedown", onDown, true);
    };
  }

  getSelected() {
    if (!this.working.length) return null;
    const found = this.working.find((b) => b.id === this.selectedId);
    if (found) return found;
    this.selectedId = this.working[0].id;
    return this.working[0];
  }

  markDirty() {
    this.dirty = true;
  }

  renderAll() {
    this.renderRail();
    this.renderEditor();
    this.renderPreview();
  }

  renderRail() {
    this.railEl.empty();
    const topBar = this.railEl.createDiv({ cls: "ao-studio-rail-top" });
    const search = topBar.createEl("input", {
      type: "text",
      cls: "ao-input ao-studio-search",
      value: this.searchQuery,
      attr: { placeholder: "Filter blueprints…" },
    });
    search.addEventListener("input", () => {
      this.searchQuery = search.value;
      this.renderRailList();
    });

    const addBtn = topBar.createEl("button", {
      type: "button",
      cls: "ao-btn ao-btn-stage-outline ao-btn-sm",
      text: "+ New",
    });
    setObsTip(addBtn, "Create a new blank Visual Blueprint");
    addBtn.addEventListener("click", () => {
      const bp = BlueprintCore.createEmptyBlueprint({
        cmd: "/custom-" + (this.working.length + 1),
        title: "Custom Blueprint " + (this.working.length + 1),
      });
      this.working.unshift(bp);
      this.selectedId = bp.id;
      this.markDirty();
      this.renderAll();
    });

    this.railListEl = this.railEl.createDiv({ cls: "ao-studio-rail-list" });
    this.renderRailList();
  }

  renderRailList() {
    this.railListEl.empty();
    const q = this.searchQuery.trim().toLowerCase();
    const items = this.working.filter((b) => {
      if (!q) return true;
      const hay = (b.cmd + " " + b.title + " " + b.desc + " " + (b.tags || []).join(" ")).toLowerCase();
      return hay.includes(q);
    });
    if (!items.length) {
      this.railListEl.createDiv({ cls: "ao-empty-hint", text: "No matching blueprints." });
      return;
    }
    for (const bp of items) {
      const row = this.railListEl.createDiv({
        cls: "ao-studio-rail-item" + (bp.id === this.selectedId ? " is-active" : ""),
      });
      const rTop = row.createDiv({ cls: "ao-studio-rail-row-top" });
      rTop.createSpan({ cls: "ao-cmd-icon", text: bp.icon || "🧩" });
      rTop.createEl("code", { cls: "ao-cmd-slug", text: bp.cmd || "/bp" });
      rTop.createSpan({ cls: "ao-tier-pill", text: bp.tier === "frontier" ? "Frontier" : bp.tier === "fast" ? "Fast" : "Active" });
      row.createDiv({ cls: "ao-studio-rail-title", text: bp.title || "Untitled" });
      row.addEventListener("click", () => {
        this.selectedId = bp.id;
        this.renderAll();
      });
    }
  }

  renderEditor() {
    this.editorEl.empty();
    const bp = this.getSelected();
    if (!bp) {
      this.editorEl.createDiv({ cls: "ao-empty-hint", text: "Select or create a blueprint to begin." });
      return;
    }

    const actBar = this.editorEl.createDiv({ cls: "ao-studio-editor-bar" });
    actBar.createSpan({ cls: "ao-section-label", text: "Blueprint Settings" });
    const btns = actBar.createDiv({ cls: "ao-studio-editor-btns" });
    const dupBtn = btns.createEl("button", { type: "button", cls: "ao-btn ao-btn-sm", text: "Duplicate" });
    setObsTip(dupBtn, "Clone this blueprint to customize a variant");
    dupBtn.addEventListener("click", () => {
      const copy = JSON.parse(JSON.stringify(bp));
      copy.id = "bp-" + Math.random().toString(36).slice(2, 9);
      copy.cmd = bp.cmd + "-copy";
      copy.title = bp.title + " (Copy)";
      this.working.unshift(copy);
      this.selectedId = copy.id;
      this.markDirty();
      this.renderAll();
    });
    const delBtn = btns.createEl("button", { type: "button", cls: "ao-btn ao-btn-sm ao-btn-danger", text: "Delete" });
    setObsTip(delBtn, "Remove this blueprint from your working pack");
    delBtn.addEventListener("click", () => {
      this.working = this.working.filter((x) => x.id !== bp.id);
      this.selectedId = (this.working[0] && this.working[0].id) || "";
      this.markDirty();
      this.renderAll();
    });

    // Metadata grid with Icon Picker button
    const grid = this.editorEl.createDiv({ cls: "ao-form-grid" });
    this.makeField(grid, "Slash command", "text", bp.cmd || "", (v) => {
      bp.cmd = v.startsWith("/") ? v : "/" + v;
      this.markDirty();
      this.renderRailList();
      this.renderPreview();
    });

    const iconField = grid.createDiv({ cls: "ao-field" });
    iconField.createDiv({ cls: "ao-field-label", text: "Icon" });
    const iconRow = iconField.createDiv({ cls: "ao-icon-input-row" });
    const iconInput = iconRow.createEl("input", {
      type: "text",
      cls: "ao-input ao-icon-text-input",
      value: bp.icon || "🧩",
    });
    iconInput.addEventListener("input", () => {
      bp.icon = iconInput.value;
      this.markDirty();
      this.renderRailList();
    });
    const iconPickBtn = iconRow.createEl("button", {
      type: "button",
      cls: "ao-icon-btn ao-icon-picker-trigger",
      text: "☺",
    });
    setObsTip(iconPickBtn, "Pick an icon (or use OS picker: Ctrl+. / Win+. / Cmd+Ctrl+Space)");
    iconPickBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.openIconPicker(iconPickBtn, bp, iconInput);
    });

    this.makeField(grid, "Title", "text", bp.title || "", (v) => {
      bp.title = v;
      this.markDirty();
      this.renderRailList();
      this.renderPreview();
    });
    this.makeField(grid, "Description", "text", bp.desc || "", (v) => {
      bp.desc = v;
      this.markDirty();
      this.renderPreview();
    });

    const selGrid = this.editorEl.createDiv({ cls: "ao-form-grid ao-form-grid-3" });
    this.makeSelectField(selGrid, "Dual-Tier", bp.tier || "active", [
      ["active", "Active"],
      ["fast", "Fast"],
      ["frontier", "Frontier"],
    ], (v) => {
      bp.tier = v;
      this.markDirty();
      this.renderRailList();
      this.renderPreview();
    });

    this.makeSelectField(selGrid, "Mode", bp.mode || "plan", [
      ["plan", "Plan (Read-Only)"],
      ["write", "Write (Diff Card)"],
    ], (v) => {
      bp.mode = v;
      this.markDirty();
      this.renderPreview();
    });

    const provOpts = [["", "Use Tier / Active"]].concat(
      OrganonCore.PROVIDER_LIST.map((p) => [p.id, p.shortLabel])
    );
    this.makeSelectField(selGrid, "Provider Override", bp.providerOverride || "", provOpts, (v) => {
      bp.providerOverride = v;
      this.markDirty();
      this.renderPreview();
    });

    const pathGrid = this.editorEl.createDiv({ cls: "ao-form-grid ao-form-grid-3" });
    this.makeField(pathGrid, "Model Override", "text", bp.modelOverride || "", (v) => {
      bp.modelOverride = v.trim();
      this.markDirty();
      this.renderPreview();
    }, "Optional model slug");
    this.makeField(pathGrid, "Target Folder", "text", bp.targetFolder || "", (v) => {
      bp.targetFolder = v.trim();
      this.markDirty();
      this.renderPreview();
    }, "e.g. Concepts");
    this.makeField(pathGrid, "Filename Template", "text", bp.targetFilenameTemplate || "", (v) => {
      bp.targetFilenameTemplate = v;
      this.markDirty();
      this.renderPreview();
    }, "{{topic}}.md");

    const guardOn = bp.zeroGhostLinks !== false;
    const pipeUiEd = require("./pipeline-guide-ui.js");
    const guardWrap = this.editorEl.createDiv({ cls: "ao-guard-rocker-wrap" });
    if (pipeUiEd && typeof pipeUiEd.createAvionicsRockerSwitch === "function") {
      pipeUiEd.createAvionicsRockerSwitch(guardWrap, {
        cls: "ao-guard-rocker",
        label: "Zero-Ghost-Link Guard (strip or flag unverified [[wikilinks]] before applying)",
        value: guardOn,
        onLabel: "ON",
        offLabel: "OFF",
        tip: guardOn
          ? "Zero-Ghost-Link Guard: ON (unverified [[wikilinks]] are stripped or flagged before writing) — click to disable"
          : "Zero-Ghost-Link Guard: OFF ([[wikilinks]] are allowed without vault existence check) — click to enable",
        onChange: (nextOn) => {
          bp.zeroGhostLinks = Boolean(nextOn);
          this.markDirty();
          this.renderPreview();
        },
      });
    } else {
      const guardBtn = guardWrap.createEl("button", {
        type: "button",
        cls: "ao-state-pill " + (guardOn ? "is-on" : "is-off"),
        text: (guardOn ? "● Zero-Ghost-Link Guard | ON" : "○ Zero-Ghost-Link Guard | OFF"),
        attr: { "aria-pressed": guardOn ? "true" : "false" },
      });
      guardBtn.addEventListener("click", () => {
        bp.zeroGhostLinks = !(bp.zeroGhostLinks !== false);
        this.markDirty();
        this.renderEditor();
        this.renderPreview();
      });
    }

    this.editorEl.createDiv({ cls: "ao-field-label", text: "Prompt Lead Instructions" });
    const leadTa = this.editorEl.createEl("textarea", {
      cls: "ao-textarea ao-lead-textarea",
      attr: { rows: "2", placeholder: "Describe what the model should produce using {{variables}}…" },
    });
    leadTa.value = bp.promptLead || "";
    leadTa.addEventListener("input", () => {
      bp.promptLead = leadTa.value;
      this.markDirty();
      this.renderPreview();
    });

    // Step 1: Click or Drag Block Type chips
    const addBlockBar = this.editorEl.createDiv({ cls: "ao-block-add-bar" });
    addBlockBar.createSpan({ cls: "ao-section-label", text: "1. Click or drag a block type into the stack below" });
    const chipWrap = addBlockBar.createDiv({ cls: "ao-block-add-chips" });
    for (const bt of BlueprintCore.BLOCK_TYPES) {
      const bBtn = chipWrap.createEl("button", {
        type: "button",
        cls: "ao-chip-btn ao-add-block-chip",
        text: "+ " + bt.icon + " " + bt.label,
      });
      bBtn.draggable = true;
      setObsTip(bBtn, bt.desc + " — click to append or drag into the stack below");
      bBtn.addEventListener("dragstart", (e) => {
        this.dragNewBlockType = bt.type;
        this.dragBlockIdx = -1;
        bBtn.addClass("is-dragging");
        if (e.dataTransfer) {
          e.dataTransfer.setData("text/x-ao-new-block", bt.type);
          e.dataTransfer.effectAllowed = "copy";
        }
      });
      bBtn.addEventListener("dragend", () => {
        this.dragNewBlockType = "";
        bBtn.removeClass("is-dragging");
      });
      bBtn.addEventListener("click", () => {
        if (!Array.isArray(bp.blocks)) bp.blocks = [];
        bp.blocks.push(BlueprintCore.createBlock(bt.type));
        this.markDirty();
        this.renderEditor();
        this.renderPreview();
      });
    }

    // Step 2: Active draggable block stack
    this.editorEl.createSpan({ cls: "ao-section-label ao-stack-label", text: "2. Active blocks (drag ⠿ handle or click ↑ ↓ to reorder)" });
    const stack = this.editorEl.createDiv({ cls: "ao-block-stack" });
    stack.addEventListener("dragover", (e) => {
      if (this.dragNewBlockType) {
        e.preventDefault();
        stack.addClass("is-stack-drop-target");
      }
    });
    stack.addEventListener("dragleave", (e) => {
      if (e.target === stack) stack.removeClass("is-stack-drop-target");
    });
    stack.addEventListener("drop", (e) => {
      if (this.dragNewBlockType && e.target === stack) {
        e.preventDefault();
        stack.removeClass("is-stack-drop-target");
        if (!Array.isArray(bp.blocks)) bp.blocks = [];
        bp.blocks.push(BlueprintCore.createBlock(this.dragNewBlockType));
        this.dragNewBlockType = "";
        this.markDirty();
        this.renderEditor();
        this.renderPreview();
      }
    });

    const blocks = Array.isArray(bp.blocks) ? bp.blocks : [];
    if (!blocks.length) {
      stack.createDiv({ cls: "ao-empty-hint ao-empty-dropzone", text: "Drop a block chip here or click any + Block button above." });
    }
    blocks.forEach((blk, idx) => {
      const blkEnabled = blk.enabled !== false;
      const card = stack.createDiv({
        cls: "ao-block-card " + (blkEnabled ? "is-enabled" : "is-disabled"),
      });
      card.draggable = true;
      card.addEventListener("dragstart", () => {
        this.dragBlockIdx = idx;
        this.dragNewBlockType = "";
        card.addClass("is-dragging");
      });
      card.addEventListener("dragend", () => {
        this.dragBlockIdx = -1;
        card.removeClass("is-dragging");
      });
      card.addEventListener("dragover", (e) => {
        e.preventDefault();
        card.addClass("is-drag-over");
      });
      card.addEventListener("dragleave", () => card.removeClass("is-drag-over"));
      card.addEventListener("drop", (e) => {
        e.preventDefault();
        e.stopPropagation();
        card.removeClass("is-drag-over");
        stack.removeClass("is-stack-drop-target");
        if (this.dragNewBlockType) {
          if (!Array.isArray(bp.blocks)) bp.blocks = [];
          bp.blocks.splice(idx, 0, BlueprintCore.createBlock(this.dragNewBlockType));
          this.dragNewBlockType = "";
          this.markDirty();
          this.renderEditor();
          this.renderPreview();
          return;
        }
        if (this.dragBlockIdx !== -1 && this.dragBlockIdx !== idx) {
          bp.blocks = BlueprintCore.reorderBlocks(bp.blocks, this.dragBlockIdx, idx);
          this.dragBlockIdx = -1;
          this.markDirty();
          this.renderEditor();
          this.renderPreview();
        }
      });

      const bHead = card.createDiv({ cls: "ao-block-card-head" });
      const bMeta = BlueprintCore.BLOCK_TYPES.find((t) => t.type === blk.type) || BlueprintCore.BLOCK_TYPES[6];
      const handle = bHead.createSpan({ cls: "ao-block-handle", text: "⠿" });
      setObsTip(handle, "Drag card to reorder inside Active Blocks");
      bHead.createSpan({ cls: "ao-block-type-badge", text: bMeta.icon + " " + bMeta.label });

      const titleIn = bHead.createEl("input", {
        type: "text",
        cls: "ao-input ao-block-title-input",
        value: blk.title || "",
        attr: { placeholder: "Section heading" },
      });
      titleIn.addEventListener("input", () => {
        blk.title = titleIn.value;
        this.markDirty();
        this.renderPreview();
      });

      const controls = bHead.createDiv({ cls: "ao-block-controls" });
      if (pipeUiEd && typeof pipeUiEd.createAvionicsRockerSwitch === "function") {
        pipeUiEd.createAvionicsRockerSwitch(controls, {
          cls: "ao-state-pill",
          compact: true,
          label: "Block",
          value: blkEnabled,
          onLabel: "ON",
          offLabel: "OFF",
          tip: blkEnabled
            ? bMeta.label + " block: ON (included in compiled prompt & Markdown) — click to exclude without deleting"
            : bMeta.label + " block: OFF (excluded from compiled prompt & Markdown) — click to include",
          onChange: (nextOn) => {
            blk.enabled = Boolean(nextOn);
            this.markDirty();
            this.renderEditor();
            this.renderPreview();
          },
        });
      } else {
        const toggleBtn = controls.createEl("button", {
          type: "button",
          cls: "ao-state-pill " + (blkEnabled ? "is-on" : "is-off"),
          text: blkEnabled ? "● ON" : "○ OFF",
        });
        toggleBtn.setAttribute("aria-pressed", blkEnabled ? "true" : "false");
        toggleBtn.addEventListener("click", () => {
          blk.enabled = !blkEnabled;
          this.markDirty();
          this.renderEditor();
          this.renderPreview();
        });
      }
      const upBtn = controls.createEl("button", { type: "button", cls: "ao-icon-btn", text: "↑" });
      setObsTip(upBtn, "Move block up");
      upBtn.disabled = idx === 0;
      upBtn.addEventListener("click", () => {
        bp.blocks = BlueprintCore.reorderBlocks(bp.blocks, idx, idx - 1);
        this.markDirty();
        this.renderEditor();
        this.renderPreview();
      });
      const downBtn = controls.createEl("button", { type: "button", cls: "ao-icon-btn", text: "↓" });
      setObsTip(downBtn, "Move block down");
      downBtn.disabled = idx === blocks.length - 1;
      downBtn.addEventListener("click", () => {
        bp.blocks = BlueprintCore.reorderBlocks(bp.blocks, idx, idx + 1);
        this.markDirty();
        this.renderEditor();
        this.renderPreview();
      });
      const rmBtn = controls.createEl("button", { type: "button", cls: "ao-icon-btn ao-btn-danger", text: "×" });
      setObsTip(rmBtn, "Remove block");
      rmBtn.addEventListener("click", () => {
        bp.blocks.splice(idx, 1);
        this.markDirty();
        this.renderEditor();
        this.renderPreview();
      });

      const bodyTa = card.createEl("textarea", {
        cls: "ao-textarea ao-block-textarea",
        attr: { rows: "4" },
      });
      bodyTa.value = blk.content || "";
      bodyTa.addEventListener("input", () => {
        blk.content = bodyTa.value;
        this.markDirty();
        this.renderPreview();
      });
    });

    const vars = BlueprintCore.extractVariablesFromBlueprint(bp);
    if (vars.length) {
      this.editorEl.createDiv({ cls: "ao-field-label", text: "Detected {{variables}} (live preview inputs)" });
      const varGrid = this.editorEl.createDiv({ cls: "ao-form-grid" });
      for (const vName of vars) {
        this.makeField(varGrid, "{{" + vName + "}}", "text", this.sampleVars[vName] || "", (val) => {
          this.sampleVars[vName] = val;
          this.renderPreview();
        }, "Sample value");
      }
    }
  }

  renderPreview() {
    this.previewEl.empty();
    const bp = this.getSelected();
    if (!bp) return;

    const pHead = this.previewEl.createDiv({ cls: "ao-preview-head" });
    const tabs = pHead.createDiv({ cls: "ao-seg" });
    const mdTab = tabs.createEl("button", {
      type: "button",
      cls: "ao-seg-btn" + (this.previewMode === "markdown" ? " is-active" : ""),
      text: "Markdown",
    });
    setObsTip(mdTab, "Preview rendered Markdown structure");
    const prTab = tabs.createEl("button", {
      type: "button",
      cls: "ao-seg-btn" + (this.previewMode === "prompt" ? " is-active" : ""),
      text: "Prompt",
    });
    setObsTip(prTab, "Preview compiled prompt sent to the model");
    mdTab.addEventListener("click", () => {
      this.previewMode = "markdown";
      this.renderPreview();
    });
    prTab.addEventListener("click", () => {
      this.previewMode = "prompt";
      this.renderPreview();
    });

    const loadBtn = pHead.createEl("button", {
      type: "button",
      cls: "ao-btn ao-btn-primary ao-btn-sm",
      text: "Load in Workbench →",
    });
    setObsTip(loadBtn, "Save pack and send this blueprint straight into the Atelier Organon prompt composer");
    loadBtn.addEventListener("click", async () => {
      await this.plugin.saveBlueprints(this.working);
      this.dirty = false;
      if (this.onLoadInWorkbench) this.onLoadInWorkbench(bp, this.sampleVars);
      this.close();
    });

    const content = this.previewMode === "markdown"
      ? BlueprintCore.renderBlueprintMarkdownPreview(bp, this.sampleVars)
      : BlueprintCore.compileBlueprintToPrompt(bp, this.sampleVars);

    const metaStrip = this.previewEl.createDiv({ cls: "ao-preview-meta" });
    const tok = OrganonCore.estimateTokens(content);
    metaStrip.createSpan({ cls: "ao-meta-pill", text: "~" + tok + " tokens" });
    if (bp.zeroGhostLinks) {
      const known = this.plugin.getVaultNoteIndex();
      const audit = BlueprintCore.auditGhostLinks(content, known);
      metaStrip.createSpan({
        cls: "ao-meta-pill " + (audit.ghostLinks.length ? "is-warn" : "is-ok"),
        text: audit.ghostLinks.length
          ? audit.ghostLinks.length + " ghost link(s)"
          : "Ghost-link guard OK",
      });
    }

    const pre = this.previewEl.createEl("pre", { cls: "ao-preview-code" });
    pre.setText(content || "(Empty blueprint preview)");
  }

  makeField(parent, label, type, value, onInput, placeholder) {
    const wrap = parent.createDiv({ cls: "ao-field" });
    wrap.createDiv({ cls: "ao-field-label", text: label });
    const inp = wrap.createEl("input", {
      type: type || "text",
      cls: "ao-input",
      value,
      attr: placeholder ? { placeholder } : undefined,
    });
    inp.addEventListener("input", () => onInput(inp.value));
    return inp;
  }

  makeSelectField(parent, label, value, options, onChange) {
    const wrap = parent.createDiv({ cls: "ao-field" });
    wrap.createDiv({ cls: "ao-field-label", text: label });
    const pipeUiSel = require("./pipeline-guide-ui.js");
    const avioOpts = (Array.isArray(options) ? options : []).map((pair) => ({
      value: String(pair[0] != null ? pair[0] : ""),
      label: String(pair[1] != null ? pair[1] : pair[0] || ""),
    }));
    return pipeUiSel.createAvionicsSelect(wrap, {
      app: this.app,
      cls: "ao-select",
      compact: true,
      heading: label,
      ariaLabel: label,
      value: String(value != null ? value : ""),
      options: avioOpts,
      onChange: (nextVal) => onChange(nextVal),
    });
  }

  installStarterPack(packId) {
    const pack = BlueprintCore.getStarterPack(packId);
    if (!pack) return;
    let added = 0;
    const existingSlugs = new Set(this.working.map((b) => String(b.cmd || "").toLowerCase()));
    for (const bp of pack.blueprints) {
      if (!existingSlugs.has(String(bp.cmd || "").toLowerCase())) {
        this.working.push(bp);
        existingSlugs.add(String(bp.cmd || "").toLowerCase());
        added++;
      }
    }
    this.markDirty();
    new Notice(
      added > 0
        ? "Installed " + added + " blueprint(s) from " + pack.name + "."
        : "All blueprints from " + pack.name + " are already present."
    );
    this.renderAll();
  }

  async handleImportMarkdownTemplate(sourceEl) {
    const pipeUi = require("./pipeline-guide-ui.js");
    const tplModal = new TemplateBrowserModal(this.app, this.plugin, async (file) => {
      if (!file) return;
      try {
        const md = await this.app.vault.read(file);
        const bp = buildBlueprintFromTemplateMarkdown(file.basename, md);
        this.working.unshift(bp);
        this.selectedId = bp.id;
        this.markDirty();
        new Notice('Imported template "' + file.basename + '" as a Visual Blueprint (source file untouched).');
        this.renderAll();
      } catch (_err) {
        new Notice("Could not read template file.");
      }
    });
    if (pipeUi && typeof pipeUi.openModalInHostDoc === "function") {
      pipeUi.openModalInHostDoc(tplModal, sourceEl || this.contentEl);
    } else {
      tplModal.open();
    }
  }

  async handleImportLegacy() {
    const cmds = await this.plugin.readLegacyVaultChatCommands();
    if (!cmds.length) {
      new Notice("No _AI_Context/Chat_Commands.json entries found in this vault.");
      return;
    }
    const imported = BlueprintCore.importLegacyChatCommands(cmds);
    const existingSlugs = new Set(this.working.map((b) => String(b.cmd || "").toLowerCase()));
    let added = 0;
    for (const bp of imported) {
      if (!existingSlugs.has(bp.cmd.toLowerCase())) {
        this.working.push(bp);
        existingSlugs.add(bp.cmd.toLowerCase());
        added++;
      }
    }
    this.markDirty();
    new Notice("Imported " + added + " new command(s) from _AI_Context/Chat_Commands.json.");
    this.renderAll();
  }

  toggleImportDrawer() {
    this.importDrawerEl.toggleClass("is-hidden", !this.importDrawerEl.hasClass("is-hidden"));
  }

  applyJsonImport() {
    const raw = this.importTextareaEl.value.trim();
    if (!raw) return;
    const res = BlueprintCore.importBlueprintPack(raw);
    if (!res.ok) {
      new Notice("Import failed: " + res.error);
      return;
    }
    for (const bp of res.blueprints) this.working.push(bp);
    this.importDrawerEl.addClass("is-hidden");
    this.importTextareaEl.value = "";
    this.markDirty();
    new Notice("Merged " + res.blueprints.length + " blueprint(s) from " + res.name + ".");
    this.renderAll();
  }

  async handleExport() {
    const pack = BlueprintCore.exportBlueprintPack(this.working, { name: "Atelier Organon Blueprints" });
    const json = JSON.stringify(pack, null, 2);
    const doc = this.contentEl && this.contentEl.ownerDocument;
    const ok = await copyTextInHostWindow(this.contentEl, json);
    if (ok) {
      showWindowAwareNotice(doc, "Copied " + this.working.length + " blueprint(s) JSON pack to clipboard.");
    } else {
      this.importDrawerEl.removeClass("is-hidden");
      this.importTextareaEl.value = json;
      showWindowAwareNotice(doc, "Blueprint JSON placed in the box above (clipboard unavailable).");
    }
  }

  async handleSave() {
    await this.plugin.saveBlueprints(this.working);
    this.dirty = false;
    new Notice("Saved " + this.working.length + " Atelier Organon blueprint(s).");
  }

  onClose() {
    this.closeIconPopover();
    this.contentEl.empty();
  }
}

module.exports = {
  BlueprintStudioModal,
  BlueprintHelpModal,
  TemplateBrowserModal,
};
