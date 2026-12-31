"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");

const REPO_ROOT = path.resolve(__dirname, "..");

function createFakeEl(tag, opts, ownerDoc) {
  const doc = ownerDoc || null;
  const classes = new Set(String((opts && opts.cls) || "").split(/\s+/).filter(Boolean));
  const attrs = Object.assign({}, (opts && opts.attr) || {});
  const listeners = new Map();
  const children = [];
  const el = {
    tagName: String(tag || "div").toUpperCase(),
    ownerDocument: doc,
    parentNode: null,
    children,
    childNodes: children,
    style: {},
    dataset: {},
    value: (opts && opts.value !== undefined) ? String(opts.value) : "",
    textContent: (opts && opts.text !== undefined) ? String(opts.text) : "",
    disabled: false,
    isConnected: true,
    classList: {
      add: (...cs) => cs.forEach((c) => String(c).split(/\s+/).filter(Boolean).forEach((x) => classes.add(x))),
      remove: (...cs) => cs.forEach((c) => classes.delete(c)),
      contains: (c) => classes.has(c),
      toggle: (c, f) => {
        const next = f === undefined ? !classes.has(c) : Boolean(f);
        if (next) classes.add(c);
        else classes.delete(c);
        return next;
      },
    },
    addClass: (...cs) => { el.classList.add(...cs); return el; },
    removeClass: (...cs) => { el.classList.remove(...cs); return el; },
    hasClass: (c) => classes.has(c),
    toggleClass: (c, f) => { el.classList.toggle(c, f); return el; },
    setText: (t) => { el.textContent = String(t == null ? "" : t); return el; },
    setAttribute: (k, v) => {
      attrs[k] = String(v);
      if (k.startsWith("data-")) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        el.dataset[camel] = String(v);
      }
    },
    removeAttribute: (k) => { delete attrs[k]; },
    getAttribute: (k) => (k in attrs ? attrs[k] : null),
    appendChild: (child) => {
      if (child) {
        child.parentNode = el;
        children.push(child);
      }
      return child;
    },
    removeChild: (child) => {
      const idx = children.indexOf(child);
      if (idx !== -1) children.splice(idx, 1);
      if (child) child.parentNode = null;
      return child;
    },
    remove: () => {
      if (el.parentNode && typeof el.parentNode.removeChild === "function") {
        el.parentNode.removeChild(el);
      }
    },
    empty: () => {
      children.length = 0;
      el.textContent = "";
    },
    createDiv: (o) => el.appendChild(createFakeEl("div", o, doc || (tag === "document" ? el : null))),
    createSpan: (o) => el.appendChild(createFakeEl("span", o, doc || (tag === "document" ? el : null))),
    createEl: (t, o) => el.appendChild(createFakeEl(t, o, doc || (tag === "document" ? el : null))),
    createElement: (t) => createFakeEl(t, {}, doc || (tag === "document" ? el : null)),
    createTextNode: (txt) => ({ nodeType: 3, textContent: String(txt == null ? "" : txt) }),
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    removeEventListener: (ev, fn) => {
      const list = listeners.get(ev);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    },
    dispatch: (ev, payload) => {
      const list = (listeners.get(ev) || []).slice();
      for (const fn of list) fn(payload || {});
    },
    querySelector: (sel) => el.querySelectorAll(sel)[0] || null,
    querySelectorAll: (sel) => {
      const out = [];
      const attrM = sel.match(/^\.([a-z0-9_-]+)\[data-setting-id="([^"]+)"\]$/i);
      const clsM = sel.match(/^\.([a-z0-9_-]+)$/i);
      const walk = (node) => {
        for (const ch of node.children || []) {
          if (attrM) {
            if (ch.hasClass(attrM[1]) && ch.dataset && ch.dataset.settingId === attrM[2]) out.push(ch);
          } else if (clsM) {
            if (ch.hasClass(clsM[1])) out.push(ch);
          }
          walk(ch);
        }
      };
      walk(el);
      return out;
    },
    focus: () => {},
    click: () => el.dispatch("click", { preventDefault() {}, stopPropagation() {} }),
  };
  return el;
}

function loadWithObsidianStub(loaderFn, overrides) {
  const ov = overrides || {};
  const notices = [];
  const origLoad = Module._load;
  const cachedMain = require.resolve("../src/main.js");
  const cachedDoc = require.resolve("../src/ui/suite-doctor-modal.js");
  const cachedPipe = require.resolve("../src/ui/pipeline-guide-ui.js");
  const cachedBp = require.resolve("../src/ui/blueprint-studio-modal.js");
  delete require.cache[cachedMain];
  delete require.cache[cachedDoc];
  delete require.cache[cachedPipe];
  delete require.cache[cachedBp];

  class StubTFile {
    constructor(p) { this.path = p; this.basename = path.basename(p, ".md"); }
  }
  class StubSetting {
    constructor(containerEl) {
      this.settingEl = containerEl.createDiv({ cls: "setting-item" });
      this.infoEl = this.settingEl.createDiv({ cls: "setting-item-info" });
      this.nameEl = this.infoEl.createDiv({ cls: "setting-item-name" });
      this.descEl = this.infoEl.createDiv({ cls: "setting-item-description" });
      this.controlEl = this.settingEl.createDiv({ cls: "setting-item-control" });
    }
    setName(n) { this.nameEl.setText(n); return this; }
    setDesc(d) { this.descEl.setText(d); return this; }
    setHeading() { this.settingEl.addClass("setting-item-heading"); return this; }
    addToggle(cb) { cb({ setValue() { return this; }, onChange() { return this; } }); return this; }
    addDropdown(cb) { cb({ addOptions() { return this; }, setValue() { return this; }, onChange() { return this; } }); return this; }
    addText(cb) { cb({ inputEl: {}, setValue() { return this; }, setPlaceholder() { return this; }, onChange() { return this; } }); return this; }
    addTextArea(cb) { cb({ setValue() { return this; }, onChange() { return this; } }); return this; }
    addButton(cb) { cb({ setButtonText() { return this; }, onClick() { return this; } }); return this; }
  }

  Module._load = function (request, parent, isMain) {
    if (request === "obsidian") {
      return {
        Plugin: class {
          constructor(app, manifest) {
            this.app = app;
            this.manifest = manifest || { id: "atelier-organon", version: "1.0.0" };
            this._commands = [];
            this._domEvents = [];
          }
          registerView() {}
          addRibbonIcon() {}
          addCommand(cmd) { this._commands.push(cmd); }
          addSettingTab(tab) { this._settingTab = tab; }
          registerDomEvent(target, ev, fn, opts) { this._domEvents.push({ target, ev, fn, opts }); }
          registerEvent() {}
          registerMarkdownPostProcessor() {}
          registerEditorExtension() {}
          async loadData() { return {}; }
          async saveData() {}
        },
        ItemView: class {
          constructor(leaf) { this.leaf = leaf; this.app = leaf && leaf.app; }
        },
        Notice: class { constructor(msg) { this.message = msg; notices.push(String(msg)); } },
        Modal: class {
          constructor(app) {
            this.app = app;
            this.containerEl = createFakeEl("div", { cls: "modal-container" });
            this.modalEl = this.containerEl.createDiv({ cls: "modal" });
            this.contentEl = this.modalEl.createDiv({ cls: "modal-content" });
          }
          open() { if (typeof this.onOpen === "function") this.onOpen(); }
          close() { if (typeof this.onClose === "function") this.onClose(); }
        },
        PluginSettingTab: class {
          constructor(app, plugin) {
            this.app = app;
            this.plugin = plugin;
            this.containerEl = createFakeEl("div");
          }
        },
        Setting: StubSetting,
        FuzzySuggestModal: class { constructor(app) { this.app = app; } setPlaceholder() {} },
        MarkdownRenderer: { render() {} },
        Platform: Object.assign({ isDesktopApp: true, isMobileApp: false, isLinux: true }, ov.Platform || {}),
        TFile: StubTFile,
        TFolder: class {},
        Scope: class { register() {} },
        requestUrl: ov.requestUrl || (async () => ({ status: 200, json: { choices: [{ message: { content: "ok" } }] }, text: "" })),
        setIcon() {},
        normalizePath: (p) => String(p || "").replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/+|\/+$/g, ""),
      };
    }
    return origLoad.apply(this, [request, parent, isMain]);
  };

  try {
    return loaderFn({ StubTFile, notices });
  } finally {
    Module._load = origLoad;
  }
}

test("W2-FA-02: IRB Pseudonym Shield scrubs cloud HTTP, ALL cli-*, turnHistory & 2-phase, and fails closed on corrupt JSON", async () => {
  await loadWithObsidianStub(async ({ StubTFile }) => {
    const httpRequests = [];
    const cliPrompts = [];
    const AtelierOrganonPlugin = require("../src/main.js");
    const { OrganonView } = AtelierOrganonPlugin._internal;

    let irbJson = JSON.stringify({
      schema: "aporia-irb-shield-v1",
      enabled: true,
      entries: [
        { real: "Maria Gonzalez", pseudonym: "[P01]", category: "person" },
        { real: "St. Jude Gallery", pseudonym: "[Site-A]", category: "site" },
      ],
    });
    const irbFile = new StubTFile("_IRB_Key_Local_Only/pseudonyms.json");
    const mockApp = {
      vault: {
        getAbstractFileByPath: (p) => (p === "_IRB_Key_Local_Only/pseudonyms.json" ? irbFile : null),
        read: async (f) => (f === irbFile ? irbJson : ""),
      },
      workspace: { getActiveFile: () => null },
    };
    const mockPlugin = {
      settings: {
        defaultProvider: "gemini",
        defaultModel: "gemini-3.5-flash-lite",
        defaultTier: "active",
        temperature: 0.3,
        maxTokens: 512,
        protectedFolders: "_Archive",
      },
      getApiKeyForProvider: () => "AIza" + "DummyTestKey12345678901234567890",
      getBaseUrlForProvider: () => "",
    };

    const view = new OrganonView({ app: mockApp }, mockPlugin);
    view.app = mockApp;

    // 1. Local ollama & lmstudio are NOT scrubbed
    assert.equal((await view.scrubForIrbIfExternal("Interview with Maria Gonzalez", "ollama")).text, "Interview with Maria Gonzalez");
    assert.equal((await view.scrubForIrbIfExternal("Interview with Maria Gonzalez", "lmstudio")).text, "Interview with Maria Gonzalez");

    // 2. Cloud HTTP AND ALL cli-* runners ARE scrubbed (even without Qualitative Studio loaded!)
    for (const extPid of ["gemini", "anthropic", "openai", "openrouter", "custom", "cli-agy", "cli-claude", "cli-gemini", "cli-codex", "cli-custom"]) {
      const res = await view.scrubForIrbIfExternal("Maria Gonzalez visited St. Jude Gallery.", extPid);
      assert.equal(res.text, "[P01] visited [Site-A].", `Expected IRB scrub for ${extPid}`);
      assert.equal(res.replacements, 2);
    }

    // 3. Multi-turn history (even if Turn 1 ran on local ollama) is scrubbed in buildApiMessages before external egress
    view.turnHistory = [
      { providerId: "ollama", model: "llama3", prompt: "Maria Gonzalez quote", reply: "Analysis of Maria Gonzalez at St. Jude Gallery" },
    ];
    const msgs = await view.buildApiMessages("Follow-up on Maria Gonzalez", "anthropic");
    assert.equal(msgs.length, 3);
    for (const m of msgs) {
      assert.equal(m.content.includes("Maria Gonzalez"), false);
      assert.equal(m.content.includes("St. Jude Gallery"), false);
      assert.ok(m.content.includes("[P01]"));
    }

    // 4. executeSingleModelTurn scrubs CLI fullPrompt before spawning CLI
    view.runCliRequest = async (_target, fullPrompt) => {
      cliPrompts.push(fullPrompt);
      return { ok: true, text: "CLI reply" };
    };
    await view.executeSingleModelTurn(
      { providerId: "cli-claude", model: "claude-sonnet-5-5" },
      { systemPrompt: "System Maria Gonzalez", userPrompt: "User St. Jude Gallery", fullPrompt: "Full Maria Gonzalez at St. Jude Gallery" },
      { setText() {} }
    );
    assert.equal(cliPrompts.length, 1);
    assert.equal(cliPrompts[0], "Full [P01] at [Site-A]");

    // 5. Fail-closed on corrupt _IRB_Key_Local_Only/pseudonyms.json
    irbJson = "{ BROKEN_JSON !!!";
    await assert.rejects(
      () => view.scrubForIrbIfExternal("Maria Gonzalez", "gemini"),
      /fail-closed/i
    );
    await assert.rejects(
      () => view.scrubForIrbIfExternal("Maria Gonzalez", "cli-gemini"),
      /fail-closed/i
    );
    // Local ollama still works even when IRB file is corrupt
    assert.equal((await view.scrubForIrbIfExternal("Maria Gonzalez", "ollama")).text, "Maria Gonzalez");
    assert.equal(httpRequests.length, 0);
  });
});

test("W2-FA-12: executeWriteAction enforces isPathSafe/isPathProtected & AO_USER_START..END bounds on insert-cursor", async () => {
  await loadWithObsidianStub(async ({ notices }) => {
    const AtelierOrganonPlugin = require("../src/main.js");
    const { isCursorRangeProtected } = AtelierOrganonPlugin._internal;

    const noteWithUserBlock = [
      "# Notes",
      "Intro line.",
      "<!-- AO_USER_START -->",
      "My private reflections here.",
      "<!-- AO_USER_END -->",
      "Trailing paragraph.",
    ].join("\n");

    const startIdx = noteWithUserBlock.indexOf("My private");
    const endIdx = noteWithUserBlock.indexOf("Trailing");
    assert.equal(isCursorRangeProtected(noteWithUserBlock, 0, 0, "X"), false, "Before block allowed");
    assert.equal(isCursorRangeProtected(noteWithUserBlock, startIdx + 3, startIdx + 3, "X"), true, "Caret inside block blocked");
    assert.equal(isCursorRangeProtected(noteWithUserBlock, 2, startIdx + 5, "X"), true, "Selection overlapping block blocked");
    assert.equal(isCursorRangeProtected(noteWithUserBlock, endIdx + 2, endIdx + 2, "X"), false, "After block allowed");

    const inserted = [];
    let activeFilePath = "_Archive/Protected.md";
    let cursorPos = { line: 0, ch: 0 };
    const mockApp = {
      vault: { getAbstractFileByPath: () => null },
      workspace: {
        getActiveFile: () => ({ path: activeFilePath }),
        activeEditor: {
          file: { get path() { return activeFilePath; } },
          editor: {
            getValue: () => noteWithUserBlock,
            getCursor: () => cursorPos,
            replaceSelection: (txt) => inserted.push(txt),
          },
        },
      },
    };
    const plugin = new AtelierOrganonPlugin(mockApp, { id: "atelier-organon", version: "1.0.0" });
    plugin.settings = { protectedFolders: "_Archive" };

    // 1. Blocked in protected folder
    await plugin.executeWriteAction({ action: "insert-cursor", content: "injected" });
    assert.equal(inserted.length, 0);

    // 2. Blocked in _IRB_Key_Local_Only
    activeFilePath = "_IRB_Key_Local_Only/pseudonyms.json";
    await plugin.executeWriteAction({ action: "insert-cursor", content: "injected" });
    assert.equal(inserted.length, 0);

    // 3. Blocked inside AO_USER_START..END on normal note
    activeFilePath = "Research/Draft.md";
    cursorPos = { line: 3, ch: 4 };
    await plugin.executeWriteAction({ action: "insert-cursor", content: "injected" });
    assert.equal(inserted.length, 0);
    assert.ok(notices.some((n) => /AO_USER_START/i.test(n)));

    // 4. Allowed outside AO_USER_START..END on safe note
    cursorPos = { line: 5, ch: 0 };
    await plugin.executeWriteAction({ action: "insert-cursor", content: "Safe addition." });
    assert.deepEqual(inserted, ["Safe addition."]);
  });
});

test("W2-FA-14, W2-FA-25, W2-FA-64: cli-custom env allowlist, Flatpak --env-fd=3 secret passing & child_process try/catch", async () => {
  await loadWithObsidianStub(async () => {
    const AtelierOrganonPlugin = require("../src/main.js");
    const { OrganonView, buildDesktopCliEnv } = AtelierOrganonPlugin._internal;

    // 1. cli-custom strips host secrets from process.env
    const prevAws = process.env.AWS_SECRET_ACCESS_KEY;
    const prevGh = process.env.GITHUB_TOKEN;
    const prevLc = process.env.LC_ALL;
    process.env.AWS_SECRET_ACCESS_KEY = "super-secret-aws";
    process.env.GITHUB_TOKEN = "ghp_" + "supersecret123456789012345678";
    process.env.LC_ALL = "C.UTF-8";
    try {
      const envCustom = buildDesktopCliEnv(require, { envPatch: { CUSTOM_FLAG: "1" } }, "cli-custom");
      assert.equal(envCustom.AWS_SECRET_ACCESS_KEY, undefined);
      assert.equal(envCustom.GITHUB_TOKEN, undefined);
      assert.equal(envCustom.LC_ALL, "C.UTF-8");
      assert.equal(envCustom.CUSTOM_FLAG, "1");
      assert.ok(envCustom.PATH);
    } finally {
      if (prevAws === undefined) delete process.env.AWS_SECRET_ACCESS_KEY; else process.env.AWS_SECRET_ACCESS_KEY = prevAws;
      if (prevGh === undefined) delete process.env.GITHUB_TOKEN; else process.env.GITHUB_TOKEN = prevGh;
      if (prevLc === undefined) delete process.env.LC_ALL; else process.env.LC_ALL = prevLc;
    }

    // 2. Flatpak --env-fd=3 passes GEMINI_API_KEY via 0600 temp file fd (zero secret in argv) and cleans up
    const capturedSpawn = [];
    let fdContentDuringSpawn = "";
    let dirModeDuringSpawn = 0;
    const mockApp = { vault: { adapter: { basePath: os.tmpdir() } } };
    const mockPlugin = {
      settings: { useFlatpakHost: true, cliGeminiBinary: "gemini" },
      getApiKeyForProvider: () => "AIza" + "SecretFlatpakKey9876543210987654321",
    };
    const view = new OrganonView({ app: mockApp }, mockPlugin);
    view.app = mockApp;

    const origGlobalReq = globalThis.require;
    globalThis.require = (mod) => {
      if (mod === "child_process") {
        return {
          spawn: (bin, args, opts) => {
            capturedSpawn.push({ bin, args, opts });
            const fd = opts.stdio && opts.stdio[3];
            if (typeof fd === "number") {
              const buf = Buffer.alloc(512);
              const n = fs.readSync(fd, buf, 0, buf.length, 0);
              fdContentDuringSpawn = buf.slice(0, n).toString("utf8");
              // Verify temp dir is 0700 by inspecting /proc/self/fd if on Linux
              try {
                const link = fs.readlinkSync(`/proc/self/fd/${fd}`);
                dirModeDuringSpawn = fs.statSync(path.dirname(link)).mode & 0o777;
              } catch (_) {}
            }
            const handlers = {};
            const proc = {
              stdout: { on: (e, fn) => { handlers["out_" + e] = fn; } },
              stderr: { on: (e, fn) => { handlers["err_" + e] = fn; } },
              on: (e, fn) => { handlers[e] = fn; },
            };
            setImmediate(() => {
              if (handlers.out_data) handlers.out_data(Buffer.from("Gemini reply"));
              if (handlers.close) handlers.close(0);
            });
            return proc;
          },
        };
      }
      return require(mod);
    };

    try {
      const res = await view.runCliRequest(
        { providerId: "cli-gemini", model: "gemini-2.5-pro" },
        "Hello prompt",
        { setText() {} }
      );
      assert.equal(res.ok, true);
      assert.equal(capturedSpawn.length, 1);
      assert.equal(capturedSpawn[0].bin, "flatpak-spawn");
      assert.ok(capturedSpawn[0].args.includes("--env-fd=3"));
      assert.equal(capturedSpawn[0].args.some((a) => a.includes("SecretFlatpakKey")), false);
      assert.equal(capturedSpawn[0].opts.env.GEMINI_API_KEY, undefined);
      assert.equal(fdContentDuringSpawn, "GEMINI_API_KEY=" + "AIza" + "SecretFlatpakKey9876543210987654321\0");
      if (dirModeDuringSpawn) assert.equal(dirModeDuringSpawn, 0o700);

      // 3. W2-FA-25: child_process require failure caught inside try/catch cleanly
      globalThis.require = (mod) => {
        if (mod === "child_process") throw new Error("Simulated restricted child_process");
        return require(mod);
      };
      const failRes = await view.runCliRequest(
        { providerId: "cli-gemini", model: "gemini-2.5-pro" },
        "Hello",
        { setText() {} }
      );
      assert.equal(failRes.ok, false);
      assert.match(failRes.error, /Simulated restricted child_process/);
    } finally {
      globalThis.require = origGlobalReq;
    }
  });
});

test("W2-DR-01, 05, 08, 10, 14, 16 & W2-FA-62: Suite Doctor Chronicle, IRB draft scrub, Cart allowlist/IRB block, Research Radar scoping, Fleet action & 0700/0600 export", async () => {
  await loadWithObsidianStub(async ({ notices }) => {
    const docMod = require("../src/ui/suite-doctor-modal.js");
    const { OrganonSuiteDoctorModal, collectLiveSuiteSnapshot, exportCartToTempFolderAndReveal, openExternalUrlSafe } = docMod;

    // Set up Study Chronicle runtime + IRB store
    globalThis.window = {
      require,
      __aporiaStudyChronicleRuntime: {
        getTrafficLights: () => ({
          studyName: "Maria Gonzalez Study",
          orangeCount: 2,
          greenCount: 4,
          stages: [
            { code: "L0", light: "green" },
            { code: "L2", light: "orange" },
            { code: "L3.5", light: "orange" },
          ],
        }),
      },
      __researcherSuiteRegistry: {
        scrubIrbText: (txt) => ({
          text: String(txt).replace(/Maria Gonzalez/g, "[P01]"),
          replacements: (String(txt).match(/Maria Gonzalez/g) || []).length,
        }),
      },
    };

    try {
      // 1. W2-DR-05 & W2-DR-14: Chronicle traffic lights + Research Radar / Sentinel / Evidence Loom activeTab scoping
      const mkApp = (vt, extraView) => ({
        plugins: { manifests: {}, plugins: {} },
        commands: { commands: { "vault-fleet-sync:open-fleet-matrix": true }, executeCommandById: (id) => { executedCmds.push(id); } },
        workspace: {
          getLeavesOfType: () => [],
          getMostRecentLeaf: () => ({ view: Object.assign({ getViewType: () => vt }, extraView || {}) }),
        },
      });
      const executedCmds = [];

      const radarSnap = collectLiveSuiteSnapshot(mkApp("taxonomy-research-radar"), { _suiteErrorRing: [{ pluginId: "x", message: "Error for Maria Gonzalez" }] }, {});
      assert.equal(radarSnap.snapshot.sourcePluginName, "Research Radar");
      assert.equal(radarSnap.snapshot.activeTab, "Research Radar");
      assert.ok(radarSnap.snapshot.studyChronicle);
      assert.equal(radarSnap.snapshot.studyChronicle.orangeCount, 2);
      assert.deepEqual(radarSnap.snapshot.studyChronicle.staleLevels, ["L2", "L3.5"]);
      assert.equal(radarSnap.snapshot.studyChronicle.studyName, "[P01] Study");
      assert.equal(radarSnap.snapshot.recentErrors[0].message.includes("Maria Gonzalez"), false);

      const sentSnap = collectLiveSuiteSnapshot(mkApp("taxonomy-zotero-sync-sentinel"), {}, {});
      assert.equal(sentSnap.snapshot.sourcePluginName, "Library Sentinel");
      assert.equal(sentSnap.snapshot.activeTab, "Sentinel");

      const loomSnap = collectLiveSuiteSnapshot(mkApp("evidence-loom-workspace", { plugin: { settings: { activeTab: "compiler" } } }), {}, {});
      assert.equal(loomSnap.snapshot.activeTab, "compiler");

      // 2. W2-DR-10: addFilesToCart rejects .exe and IRB key filenames; sets isImage=false on .svg
      const plugin = { _doctorCaptureCart: [], _suiteErrorRing: [], getOwnSecret: () => "" };
      const modal = new OrganonSuiteDoctorModal(mkApp("atelier-organon-view"), plugin, {});
      modal.render = () => {};
      await modal.addFilesToCart([
        { name: "06_installer.exe", size: 100, type: "application/x-msdownload", arrayBuffer: async () => new Uint8Array([1]).buffer },
        { name: "pseudonyms.json", size: 50, type: "application/json", arrayBuffer: async () => new Uint8Array([2]).buffer },
        { name: "_IRB_Key_Local_Only_backup.txt", size: 50, type: "text/plain", arrayBuffer: async () => new Uint8Array([3]).buffer },
        { name: "diagram.svg", size: 80, type: "image/svg+xml", arrayBuffer: async () => Buffer.from("<svg></svg>").buffer },
      ]);
      assert.equal(plugin._doctorCaptureCart.length, 1);
      assert.equal(plugin._doctorCaptureCart[0].filename, "01_diagram.svg");
      assert.equal(plugin._doctorCaptureCart[0].isImage, false);
      assert.ok(notices.some((n) => /IRB-sensitive/i.test(n)));
      assert.ok(notices.some((n) => /unsupported file type/i.test(n)));

      // 3. W2-DR-01 & W2-DR-10: Draft scrubs IRB & omits Ctrl+V comment when clipboardImageReady is false or file is .svg
      modal.issueTitle = "Issue with Maria Gonzalez";
      modal.issueSummary = "Saw Maria Gonzalez in panel";
      const svgDraft = modal.buildCurrentIssueDraft({ clipboardImageReady: false });
      assert.equal(svgDraft.title.includes("Maria Gonzalez"), false);
      assert.equal(svgDraft.body.includes("Maria Gonzalez"), false);
      assert.equal(svgDraft.body.includes("Press Ctrl+V here"), false);
      assert.match(svgDraft.body, /Drag & drop your saved file/);

      // Single raster image: clipboardImageReady false vs true
      plugin._doctorCaptureCart = [{
        id: "cap-1",
        filename: "01_snap.png",
        isImage: true,
        redacted: true,
        origDataUrl: "data:image/png;base64,iVBORw0KGgo=",
        redactedDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      }];
      const noClipDraft = modal.buildCurrentIssueDraft({ clipboardImageReady: false });
      assert.equal(noClipDraft.body.includes("Press Ctrl+V here"), false);
      const withClipDraft = modal.buildCurrentIssueDraft({ clipboardImageReady: true });
      assert.ok(withClipDraft.body.includes("Press Ctrl+V here"));

      // 4. W2-DR-16: open-fleet-matrix dispatches vault-fleet-sync:open-fleet-matrix
      await modal.executeDoctorAction({ action: "open-fleet-matrix", pluginId: "vault-fleet-sync" });
      assert.deepEqual(executedCmds, ["vault-fleet-sync:open-fleet-matrix"]);

      // 5. W2-FA-62: exportCartToTempFolderAndReveal uses 0o700 dir + 0o600 files (and honors { reveal: false })
      const exp = exportCartToTempFolderAndReveal([
        { filename: "01_test.png", isImage: true, redactedDataUrl: "data:image/png;base64,iVBORw0KGgo=" },
      ], { reveal: false });
      assert.ok(exp && exp.outDir);
      assert.equal(exp.count, 1);
      assert.equal(fs.statSync(exp.outDir).mode & 0o777, 0o700);
      assert.equal(fs.statSync(path.join(exp.outDir, "01_test.png")).mode & 0o777, 0o600);
      fs.rmSync(exp.outDir, { recursive: true, force: true });

      // 6. openExternalUrlSafe uses Electron shell.openExternal first and rejects non-HTTP(S) schemes
      const openedUrls = [];
      const origWinReq = globalThis.window.require;
      globalThis.window.require = (modName) => {
        if (modName === "electron") {
          return { shell: { openExternal: async (u) => { openedUrls.push(u); } } };
        }
        return origWinReq ? origWinReq(modName) : require(modName);
      };
      try {
        assert.equal(await openExternalUrlSafe("https://github.com/Asstrole/obsidian-atelier-organon/issues/new", null, null), true);
        assert.deepEqual(openedUrls, ["https://github.com/Asstrole/obsidian-atelier-organon/issues/new"]);
        assert.equal(await openExternalUrlSafe("file:///etc/passwd", null, null), false);
        assert.equal(await openExternalUrlSafe("javascript:alert(1)", null, null), false);
      } finally {
        globalThis.window.require = origWinReq;
      }
    } finally {
      delete globalThis.window;
    }
  });
});

test("W2-FA-22, W2-FA-24, W2-FA-36: Commands have zero default hotkeys / redundant plugin name, and 100% Settings Search definitions resolve", async () => {
  await loadWithObsidianStub(async () => {
    const AtelierOrganonPlugin = require("../src/main.js");
    const { OrganonSettingTab } = AtelierOrganonPlugin._internal;

    globalThis.document = createFakeEl("document");
    try {
      const mockApp = {
        vault: { getAbstractFileByPath: () => null },
        workspace: { iterateAllLeaves() {}, on() {} },
        plugins: { plugins: {} },
      };
      const plugin = new AtelierOrganonPlugin(mockApp, { id: "atelier-organon", version: "1.0.0" });
      plugin.loadSettings = async () => { plugin.settings = { defaultProvider: "gemini", defaultTier: "active", protectedFolders: "_Archive", threadsFolder: "_Organon_Threads", pronunciationEnabled: true }; };
      plugin.refreshLegacyVaultCommands = async () => [];
      await plugin.onload();

      // W2-FA-22: Zero default hotkeys on open-suite-doctor, while capture-phase F4 listener IS registered
      const docCmd = plugin._commands.find((c) => c.id === "open-suite-doctor");
      assert.ok(docCmd);
      assert.equal(docCmd.hotkeys, undefined);
      assert.ok(plugin._domEvents.some((e) => e.ev === "keydown" && e.opts && e.opts.capture === true));

      // W2-FA-24: No redundant "Atelier Organon" in command names
      for (const cmd of plugin._commands) {
        assert.equal(cmd.name.includes("Atelier Organon"), false, `Command ${cmd.id} still includes plugin name: ${cmd.name}`);
      }

      // W2-FA-36: Every getSettingDefinitions() entry resolves cleanly via getElementForDefinition
      const tab = new OrganonSettingTab(mockApp, plugin);
      tab.display();
      const defs = tab.getSettingDefinitions();
      assert.ok(defs.length >= 8);
      assert.ok(defs.some((d) => d.id === "defaultTier" && d.name === "Default routing tier"));
      for (const def of defs) {
        const el = tab.getElementForDefinition(def);
        assert.ok(el, `Settings search definition "${def.id}" (${def.name}) failed to resolve`);
        assert.equal(el.dataset.settingId, def.id);
      }
    } finally {
      delete globalThis.document;
    }
  });
});

test("W2-DR-04, 08, 09, 13 & W2-FA-23 + Hard Mobile/Store Invariants across owned files", () => {
  const css = fs.readFileSync(path.join(REPO_ROOT, "styles.css"), "utf8");
  const mainJs = fs.readFileSync(path.join(REPO_ROOT, "src/main.js"), "utf8");
  const docJs = fs.readFileSync(path.join(REPO_ROOT, "src/ui/suite-doctor-modal.js"), "utf8");
  const bpJs = fs.readFileSync(path.join(REPO_ROOT, "src/ui/blueprint-studio-modal.js"), "utf8");

  // Zero !important in styles.css
  assert.equal(/!important/i.test(css), false, "styles.css must have zero !important");

  // W2-FA-23: Zero unscoped .is-hidden selector
  assert.equal(/^\.is-hidden\s*\{/m.test(css), false, "Unscoped .is-hidden must be removed");
  assert.ok(css.includes(".ao-view-root .is-hidden"));

  // W2-DR-04: All 29 required Privacy Blur Veil selectors present
  const requiredVeilSelectors = [
    ".notice-container",
    ".view-header-breadcrumb",
    ".metadata-property-value",
    ".qs-code-chip",
    ".qs-seg-meta",
    ".qs-seg-card .qs-panel-title",
    ".qs-seg-card .qs-muted",
    ".qs-chip-row .qs-btn",
    ".qs-memo-title",
    ".tpt-cc-title-meta .tpt-cc-badge",
    ".tpt-cc-chron-svg-box",
    ".tpt-cc-chron-study-row",
    ".tpt-cc-chron-level-headline",
    ".tpt-cc-chron-level-meta",
    ".tpt-cc-chron-level-card .tpt-cc-badge-warn",
    ".tpt-cc-chron-delta-table",
    ".tpt-cc-chron-rail .tpt-cc-muted",
    ".tpt-cc-item-desc",
    ".tpt-cc-item-meta-line",
    ".tpt-radar-chron-title",
    ".tpt-radar-obj-name",
    ".tct-slot-chips .tct-chip",
    ".el-section-heading",
    ".el-card-cite",
    ".el-row-cite",
    ".el-row-snippet",
    ".el-assigned-row",
    ".el-rebuttal-card",
    ".vfs-source-chip",
  ];
  for (const sel of requiredVeilSelectors) {
    assert.ok(css.includes(`body.ao-privacy-veil-active ${sel}`), `Missing blur veil selector: ${sel}`);
  }

  // W2-DR-09 + 2026-12-24 True 2-Axis Aspect-Ratio + Zoom/Smart-Blackout/Resize Shared Canvas:
  const pipeUiJs = fs.readFileSync(path.join(__dirname, "../src/ui/pipeline-guide-ui.js"), "utf8");
  assert.match(css, /\.ao-doc-canvas-wrap\s*\{[^}]*display:\s*block;[^}]*max-height:\s*410px;/s);
  assert.match(css, /\.ao-doc-canvas\s*\{[^}]*display:\s*inline-block;[^}]*max-width:\s*none;/s);
  assert.ok(docJs.includes("renderTrueRatioBlackoutCanvas("), "suite-doctor-modal delegates blackout editor to shared renderTrueRatioBlackoutCanvas");
  assert.match(pipeUiJs, /fitScale\s*=\s*Math\.min\(1,\s*stageW\s*\/\s*Math\.max\(1,\s*natW\),\s*stageH\s*\/\s*Math\.max\(1,\s*natH\)\)/);
  assert.ok(pipeUiJs.includes("canvas.style.width = `${dispW}px`") && pipeUiJs.includes("canvas.style.height = `${dispH}px`"));
  assert.ok(pipeUiJs.includes("detectSmartBlackoutRegions") && pipeUiJs.includes("aa-cart-stage-resizer") && pipeUiJs.includes("aa-cart-paste-zone"));
  assert.ok(css.includes(".aa-capture-cart-btn") && css.includes(".aa-comp-picker-modal") && css.includes(".aa-underline-tabs.is-right"));

  // W2-DR-13: High-specificity primary CTA rule & Guide header no-wrap
  assert.ok(css.includes("button.ao-btn-primary:not(.clickable-icon)"));
  assert.match(css, /\.ao-doc-guide-modal\s+\.ao-studio-head-actions\s*\{[^}]*flex-wrap:\s*nowrap;/s);

  // W2-DR-08: Zero visible Asstrole/ in suite-doctor-modal.js (repoFull only inside API URL)
  const repoFullRefs = docJs.match(/repoFull/g) || [];
  assert.equal(repoFullRefs.length, 1, "draft.repoFull must only appear in the GitHub API URL");
  assert.ok(docJs.includes("https://api.github.com/repos/${draft.repoFull}/issues"));

  // Hard Mobile & Store invariants across owned JS files
  for (const [name, src] of [["src/main.js", mainJs], ["src/ui/suite-doctor-modal.js", docJs], ["src/ui/blueprint-studio-modal.js", bpJs]]) {
    assert.equal(/\brequire\(\s*["'](?:fs|path|os|child_process|electron|@electron\/remote|crypto|http|https|net|tls)["']\s*\)/.test(src), false, `${name} must have zero static Node/Electron require`);
    assert.equal(/\(\?<[=!]/.test(src), false, `${name} must have zero regex lookbehinds`);
    assert.equal(/\.(?:innerHTML|outerHTML)\s*=|insertAdjacentHTML\s*\(/.test(src), false, `${name} must have zero innerHTML/outerHTML/insertAdjacentHTML`);
    assert.equal(/\bactiveLeaf\b/.test(src), false, `${name} must have zero activeLeaf`);
    assert.equal(/(?:^|[^\w.])fetch\s*\(/.test(src), false, `${name} must have zero bare fetch(`);
    assert.equal(src.includes("\u{1F338}"), false, `${name} must have zero flower glyph`);
    assert.equal(new RegExp("Taxonomy " + "PDF Triage", "i").test(src), false, `${name} must never use retired display name`);
  }
});

test("W2-DR-07, W2-DR-17, W2-FA-35, W2-FA-66: [BETA] preserves draft, 1:1 Lightbox Escape isolation, same-tick popover race & splitter teardown", async () => {
  await loadWithObsidianStub(async () => {
    const docMod = require("../src/ui/suite-doctor-modal.js");
    const bpMod = require("../src/ui/blueprint-studio-modal.js");
    const AtelierOrganonPlugin = require("../src/main.js");
    const { OrganonView } = AtelierOrganonPlugin._internal;

    const fakeDoc = createFakeEl("document");
    fakeDoc.body = fakeDoc.createDiv({ cls: "theme-dark" });
    const winListeners = new Map();
    const fakeWin = {
      innerWidth: 1280,
      innerHeight: 800,
      setTimeout,
      clearTimeout,
      addEventListener: (ev, fn) => {
        if (!winListeners.has(ev)) winListeners.set(ev, []);
        winListeners.get(ev).push(fn);
      },
      removeEventListener: (ev, fn) => {
        const list = winListeners.get(ev);
        if (!list) return;
        const i = list.indexOf(fn);
        if (i !== -1) list.splice(i, 1);
      },
      dispatch: (ev, payload) => {
        for (const fn of (winListeners.get(ev) || []).slice()) fn(payload);
      },
    };
    fakeDoc.defaultView = fakeWin;
    fakeDoc.body.ownerDocument = fakeDoc;

    // 1. W2-DR-17: 1:1 Lightbox mounts on ownerDocument.body and Escape closes ONLY lightbox with stopImmediatePropagation
    const mockApp = {
      plugins: { manifests: {}, plugins: {} },
      commands: { commands: {} },
      workspace: { getLeavesOfType: () => [], getMostRecentLeaf: () => null },
      keymap: { pushScope() {}, popScope() {} },
    };
    const plugin = { _doctorCaptureCart: [], _suiteErrorRing: [], getOwnSecret: () => "", getBlueprints: () => [] };
    const doctorModal = new docMod.OrganonSuiteDoctorModal(mockApp, plugin, { targetDoc: fakeDoc });
    doctorModal.contentEl.ownerDocument = fakeDoc;
    doctorModal.openFullResLightbox(fakeDoc.body, {
      id: "c1",
      filename: "01_snap.png",
      isImage: true,
      redacted: true,
      redactedDataUrl: "data:image/png;base64,iVBORw0KGgo=",
    });
    assert.equal(fakeDoc.body.querySelectorAll(".ao-doc-lightbox-backdrop").length, 1);
    let stoppedImm = false;
    fakeWin.dispatch("keydown", {
      key: "Escape",
      preventDefault() {},
      stopPropagation() {},
      stopImmediatePropagation() { stoppedImm = true; },
    });
    assert.equal(stoppedImm, true);
    assert.equal(fakeDoc.body.querySelectorAll(".ao-doc-lightbox-backdrop").length, 0);

    // 2. W2-DR-07: [BETA] inside Doctor preserves unsaved issueTitle and switches to "issue" tab; Guide [BETA] switches activeDoctorModal
    doctorModal.activeTab = "doctor";
    doctorModal.issueTitle = "UNSAVED_DRAFT_TITLE";
    doctorModal.render();
    const betaInDoctor = doctorModal.contentEl.querySelector(".aa-beta-badge");
    assert.ok(betaInDoctor);
    betaInDoctor.click();
    assert.equal(doctorModal.activeTab, "issue");
    assert.equal(doctorModal.issueTitle, "UNSAVED_DRAFT_TITLE");

    plugin._activeDoctorModal = doctorModal;
    doctorModal.activeTab = "doctor";
    const guideModal = new docMod.OrganonSuiteDoctorGuideModal(mockApp, plugin, { targetDoc: fakeDoc });
    guideModal.contentEl.ownerDocument = fakeDoc;
    guideModal.onOpen();
    assert.equal(guideModal.contentEl.querySelectorAll(".ao-aporia-pill").length, 0, "W2-DR-13: redundant pill removed");
    const betaInGuide = guideModal.contentEl.querySelector(".aa-beta-badge");
    assert.ok(betaInGuide);
    let guideClosed = false;
    guideModal.close = () => { guideClosed = true; };
    betaInGuide.click();
    assert.equal(guideClosed, true);
    assert.equal(doctorModal.activeTab, "issue");
    assert.equal(doctorModal.issueTitle, "UNSAVED_DRAFT_TITLE");
    doctorModal.onClose();

    // 3. W2-FA-35: Same-tick close prevents capture-phase listener leak in OrganonView & BlueprintStudioModal
    let docDownCount = 0;
    const origAdd = fakeDoc.addEventListener;
    fakeDoc.addEventListener = (ev, fn, cap) => {
      if (ev === "mousedown") docDownCount++;
      origAdd(ev, fn, cap);
    };
    const anchor = createFakeEl("button", {}, fakeDoc);
    anchor.getBoundingClientRect = () => ({ left: 10, top: 10, bottom: 30, width: 40, height: 20 });
    const view = new OrganonView({ app: mockApp }, { settings: { defaultProvider: "gemini", defaultTier: "active" } });
    view.openAnchoredPopover(anchor, () => {});
    view.closeActivePopover(); // same tick!

    const bpModal = new bpMod.BlueprintStudioModal(mockApp, plugin, {});
    bpModal.openIconPicker(anchor, { icon: "📖" }, { value: "" });
    bpModal.closeIconPopover(); // same tick!

    await new Promise((r) => setTimeout(r, 25));
    assert.equal(docDownCount, 0, "Same-tick close must prevent delayed mousedown listener attachment");

    // 4. W2-FA-66: Splitter tears down cleanly on pointercancel & blur
    view.splitterEl = createFakeEl("div", {}, fakeDoc);
    view.messagesWrapEl = createFakeEl("div", {}, fakeDoc);
    view.messagesWrapEl.getBoundingClientRect = () => ({ height: 240 });
    view.plugin = { settings: {}, saveSettings() {} };
    view.bindPaneSplitter();
    view.splitterEl.dispatch("pointerdown", { button: 0, pointerType: "mouse", clientY: 100, preventDefault() {} });
    assert.equal(view.splitterEl.hasClass("is-dragging"), true);
    fakeWin.dispatch("blur", {});
    assert.equal(view.splitterEl.hasClass("is-dragging"), false);
    view._splitterCleanup();
  });
});
