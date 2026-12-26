"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const bpCore = require("../src/core/blueprint-core.js");

test("starter packs provide 3 packs and 10 generic blueprints", () => {
  assert.equal(globalThis.OrganonBlueprintCore, bpCore);
  assert.equal(bpCore.STARTER_PACKS.length, 3);
  const all = bpCore.getAllStarterBlueprints();
  assert.equal(all.length, 10);
  const slugs = new Set(all.map((b) => b.cmd));
  assert.equal(slugs.size, 10);
  assert.ok(slugs.has("/add-term"));
  assert.ok(slugs.has("/new-cluster"));
  assert.ok(slugs.has("/synthesize-note"));
});

test("block reorder and variable substitution work deterministically", () => {
  const b1 = bpCore.createBlock("frontmatter", { id: "a" });
  const b2 = bpCore.createBlock("table", { id: "b" });
  const b3 = bpCore.createBlock("freeform", { id: "c" });
  const moved = bpCore.reorderBlocks([b1, b2, b3], 2, 0);
  assert.deepEqual(moved.map((b) => b.id), ["c", "a", "b"]);

  const bp = bpCore.createEmptyBlueprint({
    promptLead: "Build {{cluster_title}} on {{date}}",
    blocks: [
      bpCore.createBlock("pill-cloud", { title: "Terms", content: "{{seed_terms}}" }),
      bpCore.createBlock("protected-notes", { title: "Notes", content: "User notes" }),
    ],
  });
  const vars = bpCore.extractVariablesFromBlueprint(bp);
  assert.ok(vars.includes("cluster_title"));
  assert.ok(vars.includes("seed_terms"));
  assert.ok(!vars.includes("date"));

  const md = bpCore.renderBlueprintMarkdownPreview(bp, { seed_terms: "aporia, milieu" });
  assert.match(md, /vc-cloud/);
  assert.match(md, /AO_USER_START/);
  assert.match(md, /aporia/);

  const compiled = bpCore.compileBlueprintToPrompt(bp, { cluster_title: "Aesthetics", seed_terms: "aporia" });
  assert.match(compiled, /Build Aesthetics/);
  assert.match(compiled, /Zero-Ghost-Link Guard/);
});

test("auditGhostLinks detects hallucinated wikilinks and preserves valid notes & template vars", () => {
  const known = ["Concepts/Aporia.md", "Notes/Milieu.md"];
  const md = "See [[Aporia]], [[Notes/Milieu|milieu link]], [[Concepts/Milieu]], [[Fake Ghost|ghost alias]], and [[{{related_note}}]].";
  const audit = bpCore.auditGhostLinks(md, known);
  assert.equal(audit.totalLinks, 5);
  assert.deepEqual(audit.ghostLinks, ["Concepts/Milieu", "Fake Ghost"]);
  assert.match(audit.cleanedMarkdown, /\[\[Aporia\]\]/);
  assert.match(audit.cleanedMarkdown, /\[\[Notes\/Milieu\|milieu link\]\]/);
  assert.match(audit.cleanedMarkdown, /ghost alias/);
  assert.doesNotMatch(audit.cleanedMarkdown, /\[\[Fake Ghost/);
  assert.doesNotMatch(audit.cleanedMarkdown, /\[\[Concepts\/Milieu\]\]/);
  assert.match(audit.cleanedMarkdown, /\[\[\{\{related_note\}\}\]\]/);
});

test("pack export/import and legacy Chat_Commands.json compatibility", () => {
  const starters = bpCore.getAllStarterBlueprints().slice(0, 2);
  const exported = bpCore.exportBlueprintPack(starters, { name: "QA Pack" });
  assert.equal(exported.schema, "ao-blueprint-pack-v1");
  const imported = bpCore.importBlueprintPack(JSON.stringify(exported));
  assert.equal(imported.ok, true);
  assert.equal(imported.blueprints.length, 2);

  const legacy = [
    { cmd: "/log-note", icon: "📜", title: "Log", desc: "Append log", engine: "gemini", mode: "write", tags: ["log"], prompt: "Log {{summary}}" },
    { cmd: "audit", icon: "🧪", title: "Audit", desc: "Review", engine: "agy", mode: "plan", prompt: "Audit draft" },
  ];
  const legRes = bpCore.importBlueprintPack(legacy);
  assert.equal(legRes.ok, true);
  assert.equal(legRes.schema, "legacy-chat-commands");
  assert.equal(legRes.blueprints[0].tier, "fast");
  assert.equal(legRes.blueprints[1].cmd, "/audit");
  assert.equal(legRes.blueprints[1].tier, "frontier");
});

test("importBlueprintPack rejects wrong file types and empty arrays with destination routing hints (W1-SK-14)", () => {
  const emptyStr = bpCore.importBlueprintPack("   ");
  assert.equal(emptyStr.ok, false);
  assert.match(emptyStr.error, /Empty file or text/i);

  const zipBinary = bpCore.importBlueprintPack("PK\u0003\u0004binarypayload");
  assert.equal(zipBinary.ok, false);
  assert.match(zipBinary.error, /binary ZIP archive/i);
  assert.match(zipBinary.error, /Share & Diff/i);

  const pdfBinary = bpCore.importBlueprintPack("%PDF-1.7\n1 0 obj");
  assert.equal(pdfBinary.ok, false);
  assert.match(pdfBinary.error, /PDF document/i);

  const chronicleMd = bpCore.importBlueprintPack("---\naa_chronicle_schema: aa-study-chronicle-v1\n---\n<!-- AA_CHRONICLE_OVERALL -->");
  assert.equal(chronicleMd.ok, false);
  assert.match(chronicleMd.error, /Study Chronicle/i);

  const methodologyMd = bpCore.importBlueprintPack("---\nschema: tpt-methodology-pack-v1\n---\n# Study Pack");
  assert.equal(methodologyMd.ok, false);
  assert.match(methodologyMd.error, /Methodology \/ Study Pack/i);

  const refiXml = bpCore.importBlueprintPack('<?xml version="1.0" encoding="utf-8"?><CodeBook xmlns="urn:QDA-XML:codebook:1.0"/>');
  assert.equal(refiXml.ok, false);
  assert.match(refiXml.error, /REFI-QDA XML/i);

  const markdownNote = bpCore.importBlueprintPack("# Literature Synthesis\n\nSome prose.");
  assert.equal(markdownNote.ok, false);
  assert.match(markdownNote.error, /Markdown \(\.md\) note/i);

  const malformedJson = bpCore.importBlueprintPack("{ broken json: ");
  assert.equal(malformedJson.ok, false);
  assert.match(malformedJson.error, /Malformed JSON payload/i);
  assert.doesNotMatch(malformedJson.error, /Unexpected token/i);

  const emptyArr = bpCore.importBlueprintPack("[]");
  assert.equal(emptyArr.ok, false);
  assert.match(emptyArr.error, /0 blueprints found/i);

  const emptyPackObj = bpCore.importBlueprintPack(JSON.stringify({ schema: "ao-blueprint-pack-v1", blueprints: [] }));
  assert.equal(emptyPackObj.ok, false);
  assert.match(emptyPackObj.error, /contains 0 blueprints/i);

  const paletteJson = bpCore.importBlueprintPack(JSON.stringify({ schema: "tpt-palette-v1", slots: [] }));
  assert.equal(paletteJson.ok, false);
  assert.match(paletteJson.error, /9-Slot Taxonomy Palette/i);

  const objectivesJson = bpCore.importBlueprintPack(JSON.stringify({ researchProfiles: [{ id: "rq1" }] }));
  assert.equal(objectivesJson.ok, false);
  assert.match(objectivesJson.error, /Research Objectives/i);

  const chronicleJson = bpCore.importBlueprintPack(JSON.stringify({ schema: "aa-study-chronicle-v1", studies: {} }));
  assert.equal(chronicleJson.ok, false);
  assert.match(chronicleJson.error, /Study Chronicle store/i);
});

test("AtelierOrganonPlugin exposes getChronicleLevelReport (W1-U-01) and Share Kit staging (W1-SK-11)", async () => {
  const Module = require("node:module");
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === "obsidian") {
      return {
        Plugin: class { constructor(app, manifest) { this.app = app; this.manifest = manifest || { id: "atelier-organon", version: "1.0.0" }; } },
        ItemView: class {},
        Notice: class { constructor(msg) { this.message = msg; } },
        Modal: class { constructor(app) { this.app = app; } open() {} close() {} },
        PluginSettingTab: class { constructor(app, plugin) { this.app = app; this.plugin = plugin; } },
        Setting: class {},
        FuzzySuggestModal: class { constructor(app) { this.app = app; } setPlaceholder() {} },
        MarkdownRenderer: { render() {} },
        Platform: { isDesktopApp: true },
        TFile: class {},
        requestUrl: async () => ({ status: 200, json: {} }),
        setIcon() {},
        normalizePath: (p) => String(p || "").replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/+|\/+$/g, ""),
      };
    }
    return origLoad.apply(this, [request, parent, isMain]);
  };
  try {
    const AtelierOrganonPlugin = require("../src/main.js");
    const files = new Map([["_Organon_Threads/Synthesis-1.md", "# Thread 1"]]);
    const mockApp = {
      plugins: { plugins: { "vault-fleet-sync": {} } },
      vault: {
        getMarkdownFiles: () => Array.from(files.keys()).filter((p) => p.endsWith(".md")).map((path) => ({ path })),
        getAbstractFileByPath: (p) => (files.has(p) || p === "_Organon_Threads" ? { path: p } : null),
        createFolder: async () => {},
        create: async (p, txt) => { files.set(p, txt); },
        modify: async (f, txt) => { files.set(f.path, txt); },
      },
    };
    const plugin = new AtelierOrganonPlugin(mockApp, { id: "atelier-organon", version: "1.0.0" });
    plugin.settings = {
      threadsFolder: "_Organon_Threads",
      blueprints: bpCore.getAllStarterBlueprints().slice(0, 3),
    };
    const rep = plugin.getChronicleLevelReport();
    assert.equal(rep.levelCode, "L5");
    assert.equal(rep.hasRun, true);
    assert.equal(rep.metrics.activeBlueprints, 3);
    assert.equal(rep.metrics.savedThreads, 1);
    assert.equal(rep.metrics.fleetSyncActive, true);
    assert.deepEqual(rep.artifacts, ["_Organon_Threads/Synthesis-1.md"]);

    const staged = [];
    globalThis.window = {
      __researcherSuiteRegistry: {
        stageAssetsInShareKit: (paths, opts) => staged.push({ paths, opts }),
      },
    };
    const exportedPath = await plugin.exportBlueprintPackToVault(plugin.settings.blueprints, { stageInShareKit: true });
    assert.equal(exportedPath, "_Organon_Threads/Atelier_Organon_Blueprints.json");
    assert.equal(staged.length, 1);
    assert.deepEqual(staged[0].paths, ["_Organon_Threads/Atelier_Organon_Blueprints.json"]);
  } finally {
    Module._load = origLoad;
    delete globalThis.window;
  }
});
