"use strict";
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const OrganonCore = require("../src/core/organon-core.js");
const PipeCore = require("../src/core/pipeline-guide-core.js");

function withObsidianMock(runFn) {
  const origLoad = Module._load;
  class TFile {
    constructor(p) {
      this.path = p;
      this.name = p.split("/").pop();
      this.extension = this.name.includes(".") ? this.name.split(".").pop() : "";
    }
  }
  const stub = {
    Plugin: class { constructor(app, m) { this.app = app; this.manifest = m; } },
    ItemView: class { constructor(leaf) { this.leaf = leaf; } },
    Modal: class { constructor(app) { this.app = app; this.modalEl = { addClass() {} }; this.contentEl = { empty() {} }; } open() {} close() {} },
    Notice: class { constructor(msg) { this.msg = msg; } },
    PluginSettingTab: class {},
    Setting: class {},
    FuzzySuggestModal: class {},
    MarkdownRenderer: { render: async () => {} },
    Platform: { isMobileApp: false, isLinux: true },
    TFile,
    requestUrl: async () => ({ status: 200, text: "" }),
    setIcon() {},
    normalizePath: (p) => String(p || "").replace(/\\/g, "/").replace(/\/+/g, "/"),
  };
  Module._load = function (req, parent, isMain) {
    if (req === "obsidian") return stub;
    return origLoad.call(this, req, parent, isMain);
  };
  try {
    return runFn({ TFile });
  } finally {
    Module._load = origLoad;
  }
}

describe("Battery 03 Wave 1 Regressions — Atelier Organon & Capture Cart Sync", () => {
  it("B3-W1-PV-05: neutralizeMarkdownBreakouts blocks URI schemes, raw HTML tags, ATX headings, and backtick breakouts while preserving redaction tokens", () => {
    const draft = OrganonCore.buildRedactedGitHubIssueDraft({
      issueType: "bug",
      sourcePluginId: "atelier-organon",
      title: "## Fake Heading [click](javascript:alert(1)) <script>alert(1)</script>",
      summary: "Payload [x](data:text/html,boom) and [ext](https://evil.example/phish) <IMG src=x onerror=alert(1)> sk-ant-api03-SECRETTOKEN1234567890",
      steps: "",
      attachments: [
        {
          filename: "01_step`breakout`.png",
          sourcePluginName: "Organon <script>",
          activeTab: "Chat ## Inject",
          caption: "Clicked [trap](javascript:evil()) with `tick`",
          isImage: true,
          redacted: true,
        },
      ],
    });
    assert.equal(/\(\s*javascript\s*:/i.test(draft.body), false, "javascript: link neutralized");
    assert.equal(/\(\s*data\s*:/i.test(draft.body), false, "data: link neutralized");
    assert.equal(/\(\s*https\s*:/i.test(draft.body), false, "external markdown link neutralized");
    assert.equal(/<script/i.test(draft.body), false, "raw <script> neutralized");
    assert.equal(/<img/i.test(draft.body), false, "raw <img> neutralized");
    assert.ok(draft.body.includes("<REDACTED_API_KEY>"), "legitimate <REDACTED_API_KEY> token preserved");
    assert.equal(/step`breakout`/.test(draft.body), false, "filename backtick neutralized");
  });

  it("B3-W1-PV-12: suite-doctor 4-tab Studio Guide reflects Capture Cart v2 & 160+ selector Privacy Veil", () => {
    const guide = PipeCore.STUDIO_GUIDE_CATALOG["suite-doctor"];
    assert.ok(guide && Array.isArray(guide.tabs) && guide.tabs.length === 4);
    const serialized = JSON.stringify(guide);
    assert.match(serialized, /160\+/);
    assert.match(serialized, /SCOPE:/);
    assert.match(serialized, /Smart Black-out/);
    assert.match(serialized, /2-Col/);
    assert.match(serialized, /1:1/);
  });

  it("B3-W1-PV-13: stripDoctorActionBlocks strips unallowlisted organon-suite-action blocks while preserving plain JSON fences", () => {
    const md = [
      "Diagnostic summary:",
      "```organon-suite-action",
      '{"action":"delete-entire-vault","label":"Bad"}',
      "```",
      "Sample config:",
      "```json",
      '{"port": 23119}',
      "```",
    ].join("\n");
    const stripped = OrganonCore.stripDoctorActionBlocks(md);
    assert.equal(stripped.includes("organon-suite-action"), false, "unallowlisted suite-action fence stripped");
    assert.equal(stripped.includes("delete-entire-vault"), false);
    assert.ok(stripped.includes('{"port": 23119}'), "normal JSON block preserved");
  });

  it("Cross-Plugin Capture Cart Sync: direct array mutations update all sidebar and popout cart buttons reactively without pruning detached tabs", async () => {
    await withObsidianMock(async () => {
      delete require.cache[require.resolve("../src/ui/pipeline-guide-ui.js")];
      const pipeUi = require("../src/ui/pipeline-guide-ui.js");

      function makeDoc(winClosed = false) {
        const buttons = [];
        const doc = {
          body: { classList: { contains: () => false } },
          defaultView: { closed: winClosed, dispatchEvent() {} },
          querySelectorAll(sel) {
            return sel === "button.aa-capture-cart-btn" ? buttons.filter((b) => b.isConnected) : [];
          },
        };
        function makeHost(initiallyConnected) {
          return {
            ownerDocument: doc,
            createEl(tag, opts) {
              const clsSet = new Set(String((opts && opts.cls) || "").split(/\s+/).filter(Boolean));
              const attrs = {};
              const btn = {
                tagName: tag.toUpperCase(),
                ownerDocument: doc,
                isConnected: initiallyConnected,
                children: [],
                classList: {
                  add: (c) => clsSet.add(c),
                  remove: (c) => clsSet.delete(c),
                  contains: (c) => clsSet.has(c),
                },
                empty() { this.children = []; },
                setAttribute(k, v) { attrs[k] = String(v); },
                getAttribute(k) { return attrs[k] || ""; },
                addEventListener() {},
              };
              buttons.push(btn);
              return btn;
            },
          };
        }
        return { doc, makeHost };
      }

      const mainEnv = makeDoc(false);
      const popEnv = makeDoc(false);
      const app = {
        plugins: { plugins: {} },
        workspace: {
          iterateAllLeaves(cb) {
            cb({ containerEl: { ownerDocument: mainEnv.doc } });
            cb({ containerEl: { ownerDocument: popEnv.doc } });
          },
        },
      };

      // Simulate 4 views: Zotero Desk (connected), Citation Provenance (temporarily detached during split construction!), Research Radar (connected), Popout Command Center (connected)
      const btnDesk = pipeUi.appendCaptureCartButton(mainEnv.makeHost(true), app, { compact: true, sourcePluginId: "taxonomy-zotero-sync" });
      const btnCpa = pipeUi.appendCaptureCartButton(mainEnv.makeHost(false), app, { compact: true, sourcePluginId: "citation-provenance" });
      const btnRadar = pipeUi.appendCaptureCartButton(mainEnv.makeHost(true), app, { compact: true, sourcePluginId: "taxonomy-pdf-triage" });
      const btnPopout = pipeUi.appendCaptureCartButton(popEnv.makeHost(true), app, { compact: true, sourcePluginId: "taxonomy-constellation" });

      // Attach Citation Provenance after construction (just like Obsidian workspace leaf mount)
      btnCpa.isConnected = true;

      const store = pipeUi.getObsidianCaptureCartStore(app);
      // Mutate store.items DIRECTLY without calling notifyCaptureCartChanged!
      store.items.push({ id: "cap-1", filename: "01_snap.png", isImage: true });
      await Promise.resolve();

      for (const [lbl, b] of [["Desk", btnDesk], ["CPA", btnCpa], ["Radar", btnRadar], ["Popout", btnPopout]]) {
        assert.equal(b.classList.contains("has-items"), true, `${lbl} cart button must show has-items after push`);
        assert.match(b.getAttribute("aria-label"), /\(1\/12\)/, `${lbl} cart button aria-label must reflect 1/12`);
      }

      // Directly clear array length = 0 without manual notify
      store.items.length = 0;
      await Promise.resolve();

      for (const [lbl, b] of [["Desk", btnDesk], ["CPA", btnCpa], ["Radar", btnRadar], ["Popout", btnPopout]]) {
        assert.equal(b.classList.contains("has-items"), false, `${lbl} cart button must clear has-items when emptied`);
        assert.match(b.getAttribute("aria-label"), /\(0\/12\)/, `${lbl} cart button aria-label must reflect 0/12`);
      }
    });
  });

  it("B3-W1-AN-01: OrganonView.saveCurrentThread fail-closed scrubs IRB names on Share Kit staging even for loopback Ollama and aborts on corrupt pseudonyms.json", async () => {
    await withObsidianMock(async ({ TFile }) => {
      delete require.cache[require.resolve("../src/main.js")];
      const AtelierOrganonPlugin = require("../src/main.js");
      const { OrganonView } = AtelierOrganonPlugin._internal;

      const written = new Map();
      let stagedPaths = [];
      let irbRaw = JSON.stringify({
        enabled: true,
        entries: [{ real: "Jane Participant", pseudonym: "[P09]" }],
      });
      const irbFile = new TFile("_IRB_Key_Local_Only/pseudonyms.json");
      const app = {
        vault: {
          getAbstractFileByPath: (p) => (p === "_IRB_Key_Local_Only/pseudonyms.json" ? irbFile : null),
          read: async () => irbRaw,
          createFolder: async () => {},
          create: async (p, content) => { written.set(p, content); },
          modify: async (f, content) => { written.set(f.path, content); },
        },
      };
      const fakeView = {
        app,
        contentEl: {},
        plugin: {
          settings: { threadsFolder: "_Organon_Threads" },
          stagePathsInShareKit: (paths) => { stagedPaths = paths; },
        },
        threadId: "t-1",
        threadTitle: "Interview with Jane Participant",
        providerId: "ollama",
        model: "llama3",
        turnHistory: [
          {
            providerId: "ollama",
            model: "llama3",
            timestamp: "2026-12-25T12:00:00Z",
            prompt: "Summarize Jane Participant transcript",
            reply: "Jane Participant described studio authenticity.",
          },
        ],
      };

      const savedPath = await OrganonView.prototype.saveCurrentThread.call(fakeView, { stageInShareKit: true });
      assert.ok(savedPath, "should save scrubbed Share Kit thread");
      assert.equal(savedPath.toLowerCase().includes("jane"), false, "filename slug must not leak real participant name");
      const savedBody = written.get(savedPath);
      assert.equal(/Jane Participant/i.test(savedBody), false, "saved thread body must be IRB-scrubbed even on loopback ollama");
      assert.ok(savedBody.includes("[P09]"), "pseudonym token must appear in saved Share Kit thread");
      assert.deepEqual(stagedPaths, [savedPath]);

      // Corrupt pseudonyms.json -> fail-closed with 0 writes
      written.clear();
      stagedPaths = [];
      irbRaw = "{corrupt-json";
      const blocked = await OrganonView.prototype.saveCurrentThread.call(fakeView, { stageInShareKit: true });
      assert.equal(blocked, null, "must fail-closed when pseudonyms.json is malformed");
      assert.equal(written.size, 0, "must write 0 files on fail-closed IRB block");
      assert.equal(stagedPaths.length, 0);
    });
  });
});
