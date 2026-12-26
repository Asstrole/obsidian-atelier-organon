"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const core = require("../src/core/pipeline-guide-core.js");

describe("Study Chronicle Core Engine (L0 -> L5)", () => {
  it("builds clean Overall and Single-Level filenames (Study L0.md .. L5.md)", () => {
    const names = core.buildChronicleFilenames("Digital Art Provenance", "_Study_Chronicles");
    assert.equal(names.overallFilename, "Digital Art Provenance - Study Chronicle.md");
    assert.equal(names.overallPath, "_Study_Chronicles/Digital Art Provenance - Study Chronicle.md");
    assert.equal(names.getLevelFilename("L0"), "Digital Art Provenance L0.md");
    assert.equal(names.getLevelFilename("l15"), "Digital Art Provenance L1.5.md");
    assert.equal(names.getLevelFilename("evidence-loom"), "Digital Art Provenance L3.5.md");
  });

  it("surgically updates level sync-zones while preserving 100% of manual researcher prose", () => {
    let chron = core.createEmptyStudyChronicle("Constructivist Milieu Study", {
      nowIso: "2026-12-23T10:00:00.000Z",
    });
    chron = core.applyLevelReportToChronicle(chron, {
      levelCode: "L0",
      runAt: "2026-12-23T10:05:00.000Z",
      headline: "14 Zotero sources synced · 14 PDFs verified",
      metrics: { sources: 14, pdfs: 14 },
      rehydration: { citekeys: ["chen2020", "goodman1976"] },
    });

    let md = core.formatOverallStudyChronicleMD(chron, {
      researcherNotes: "CUSTOM ADVISOR NOTE: Keep constructivist lexicon intact across all field memos.",
    });
    assert.ok(md.includes("CUSTOM ADVISOR NOTE: Keep constructivist lexicon intact across all field memos."));

    // Inject extra freeform reflection between zones
    md = md.replace(
      "## Stage-by-Stage Chronicle (`L0 → L5`)",
      "My handwritten reflection paragraph that must never be erased.\n\n## Stage-by-Stage Chronicle (`L0 → L5`)"
    );

    const updatedMd = core.upsertChronicleLevelInMarkdown(md, {
      levelCode: "L2",
      runAt: "2026-12-23T11:00:00.000Z",
      headline: "14 papers triaged across 9 semantic color slots",
      metrics: { triagedPapers: 14, verifiedPassages: 96 },
      rehydration: { citekeys: ["chen2020", "goodman1976", "danto1964"], objectiveIds: ["obj_1"] },
    });

    assert.ok(updatedMd.includes("CUSTOM ADVISOR NOTE: Keep constructivist lexicon intact across all field memos."));
    assert.ok(updatedMd.includes("My handwritten reflection paragraph that must never be erased."));
    assert.ok(updatedMd.includes("14 papers triaged across 9 semantic color slots"));

    const parsed = core.parseStudyChronicleMD(updatedMd);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.kind, "full");
    assert.equal(parsed.chronicle.levels.L0.hasRun, true);
    assert.equal(parsed.chronicle.levels.L2.metrics.verifiedPassages, 96);
    assert.deepEqual(parsed.chronicle.cohort.citekeys, ["chen2020", "goodman1976", "danto1964"]);
  });

  it("exports and parses standalone Single-Level slices (Study L2.md)", () => {
    const chron = core.createEmptyStudyChronicle("Doctoral Pilot");
    const sliceMd = core.formatSingleLevelChronicleMD(chron, {
      levelCode: "L2",
      runAt: "2026-12-23T12:00:00.000Z",
      headline: "6 pilot papers coded",
      metrics: { papers: 6, quotes: 48 },
      rehydration: { citekeys: ["alpha2024", "beta2025"], objectiveNames: ["Indexical Provenance"] },
    });
    const parsed = core.parseStudyChronicleMD(sliceMd);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.kind, "single-level");
    assert.equal(parsed.levelCode, "L2");
    assert.equal(parsed.levelReport.metrics.quotes, 48);
    assert.deepEqual(parsed.chronicle.cohort.citekeys, ["alpha2024", "beta2025"]);
  });

  it("enforces strict Inspect-Only default vs. explicit Make-Active with 1-click Rollback Undo", () => {
    let store = core.createEmptyChronicleStore();
    const activeBefore = store.activeStudyId;

    const colleagueChron = core.applyLevelReportToChronicle(
      core.createEmptyStudyChronicle("Colleague Advisee Study"),
      {
        levelCode: "L1.5",
        runAt: "2026-12-23T12:30:00.000Z",
        headline: "24 qualitative codes refactored",
        metrics: { codes: 24 },
        rehydration: { citekeys: ["colleague2025"] },
      }
    );
    const colleagueMd = core.formatOverallStudyChronicleMD(colleagueChron);

    // Default import MUST be read-only inspect-only!
    const imp = core.importChronicleToStore(store, colleagueMd);
    assert.equal(imp.ok, true);
    assert.equal(imp.mode, "inspect-only");
    assert.equal(imp.store.activeStudyId, activeBefore);
    assert.equal(imp.store.inspectingMode, true);
    assert.equal(imp.store.inspectingStudyId, colleagueChron.studyId);

    // Explicit Make Active pushes rollback snapshot and activates
    const act = core.planChronicleActivation(imp.store, colleagueChron.studyId, {
      levelCodes: ["L1.5"],
      currentWorkspaceSnapshot: { marker: "prior-palette-v1" },
    });
    assert.equal(act.ok, true);
    assert.equal(act.store.activeStudyId, colleagueChron.studyId);
    assert.equal(act.store.inspectingMode, false);
    assert.deepEqual(act.activationPayload.activatedLevels, ["L1.5"]);

    // 1-Click Undo restores prior study and workspace snapshot
    const undone = core.undoLastChronicleActivation(act.store);
    assert.equal(undone.ok, true);
    assert.equal(undone.restoredStudyId, activeBefore);
    assert.deepEqual(undone.restoredWorkspaceSnapshot, { marker: "prior-palette-v1" });
  });

  it("computes 🟢/🟠/⚫ traffic lights and flags downstream stages 🟠 Orange on upstream ripple", () => {
    let chron = core.createEmptyStudyChronicle("Ripple Study");
    chron = core.applyLevelReportToChronicle(chron, {
      levelCode: "L2",
      runAt: "2026-12-23T09:00:00.000Z",
      headline: "Pass 1: 5 papers",
      metrics: { papers: 5 },
    });
    chron = core.applyLevelReportToChronicle(chron, {
      levelCode: "L3",
      runAt: "2026-12-23T09:15:00.000Z",
      headline: "Constellation synthesized from 5 papers",
      metrics: { nodes: 5 },
    });

    let lights = core.computeChronicleTrafficLights(chron);
    assert.equal(lights.byLevel.L2.light, "green");
    assert.equal(lights.byLevel.L3.light, "green");
    assert.equal(lights.byLevel.L4.light, "off");

    // Re-running upstream L2 with new output turns L3 Orange!
    chron = core.applyLevelReportToChronicle(chron, {
      levelCode: "L2",
      runAt: "2026-12-23T10:30:00.000Z",
      headline: "Pass 2: 9 papers expanded",
      metrics: { papers: 9 },
    });
    lights = core.computeChronicleTrafficLights(chron);
    assert.equal(lights.byLevel.L2.light, "green");
    assert.equal(lights.byLevel.L3.light, "orange");
    assert.ok(lights.byLevel.L3.reasons.some((r) => r.includes("Upstream L2")));
  });

  it("prunes rolling Run History while never evicting pinned milestone runs", () => {
    let store = core.createEmptyChronicleStore({ chronicleMaxRunsPerLevel: 5 });
    let pinnedRunId = "";
    for (let i = 1; i <= 9; i++) {
      const rec = core.recordChronicleRunToStore(store, {
        levelCode: "L2",
        runId: `run_l2_${i}`,
        runAt: `2026-12-23T10:0${i}:00.000Z`,
        headline: `Iteration ${i}`,
        pinned: i === 1,
      });
      store = rec.store;
      if (i === 1) pinnedRunId = rec.runEntry.runId;
    }
    // 5 unpinned + 1 pinned oldest milestone = 6 kept, and run_l2_1 survived!
    assert.equal(store.runHistory.length, 6);
    assert.ok(store.runHistory.some((r) => r.runId === pinnedRunId && r.pinned));
  });

  it("respects Cross-App Sync isolation toggle and renders WCAG Dark/Light SVGs cleanly", () => {
    const loc = core.applyLevelReportToChronicle(core.createEmptyStudyChronicle("My Study"), {
      levelCode: "L0",
      runAt: "2026-12-23T08:00:00.000Z",
      headline: "Local L0",
    });
    const rem = core.applyLevelReportToChronicle(core.createEmptyStudyChronicle("My Study"), {
      levelCode: "L4",
      runAt: "2026-12-23T09:00:00.000Z",
      headline: "Zotero L4 Audit",
    });

    const isolated = core.mergeCrossAppChronicles(loc, rem, { localSyncEnabled: false, remoteSyncEnabled: true });
    assert.equal(isolated.merged, false);
    assert.equal(isolated.chronicle.levels.L4.hasRun, false);

    const synced = core.mergeCrossAppChronicles(loc, rem, { localSyncEnabled: true, remoteSyncEnabled: true });
    assert.equal(synced.merged, true);
    assert.equal(synced.chronicle.levels.L4.hasRun, true);

    const traffic = core.computeChronicleTrafficLights(synced.chronicle);
    for (const theme of ["dark", "light"]) {
      const s1 = core.renderChronicleTrafficLightsSVG(traffic, theme);
      const s2 = core.renderChronicleExecutiveFunnelSVG(synced.chronicle, traffic, theme);
      assert.ok(s1.startsWith("<svg ") && s1.endsWith("</svg>") && !s1.includes("NaN") && !s1.includes("\u{1F338}"));
      assert.ok(s2.startsWith("<svg ") && s2.endsWith("</svg>") && !s2.includes("NaN") && !s2.includes("\u{1F338}"));
    }
  });

  it("propagates transitive DAG staleness (L2 -> L3.5 -> L4 -> L5), preserves custom YAML, sanitizes object metrics, and avoids rapid runId collisions", () => {
    let chron = core.createEmptyStudyChronicle("Transitive Hardening Study");
    const seq = ["L0", "L1", "L1.5", "L2", "L3", "L3.5", "L4", "L5"];
    seq.forEach((code, idx) => {
      chron = core.applyLevelReportToChronicle(chron, {
        levelCode: code,
        runAt: `2026-12-23T10:0${idx}:00.000Z`,
        headline: `${code} initial`,
        metrics: code === "L1" ? { slotDistribution: { S1: 2, S2: 3 } } : { count: idx + 1 },
      });
    });

    // Verify object metric sanitized cleanly (no [object Object])
    const md1 = core.formatOverallStudyChronicleMD(chron);
    assert.ok(!md1.includes("[object Object]"));
    assert.ok(md1.includes("S1:2 · S2:3"));

    // Inject custom YAML frontmatter and verify surgical upsert preserves it
    const withCustomYaml = md1.replace(/\n---\n/, '\nadvisor: "Chair"\nirb_protocol: "IRB-2026-01"\n---\n');
    const updatedMd = core.upsertChronicleLevelInMarkdown(withCustomYaml, {
      levelCode: "L2",
      runAt: "2026-12-23T11:00:00.000Z",
      headline: "L2 expanded cohort",
      metrics: { triagedPapers: 5 },
    });
    assert.ok(updatedMd.includes('irb_protocol: "IRB-2026-01"'));
    assert.ok(updatedMd.includes('advisor: "Chair"'));

    // Re-run L2 -> verify L3, L3.5, L4 (transitive via L3.5), and L5 ALL flip orange
    const rippled = core.applyLevelReportToChronicle(chron, {
      levelCode: "L2",
      runAt: "2026-12-23T11:30:00.000Z",
      headline: "L2 updated",
      metrics: { count: 99 },
    });
    const tl = core.computeChronicleTrafficLights(rippled);
    assert.equal(tl.byLevel.L2.light, "green");
    assert.equal(tl.byLevel.L3.light, "orange");
    assert.equal(tl.byLevel["L3.5"].light, "orange");
    assert.equal(tl.byLevel.L4.light, "orange");
    assert.equal(tl.byLevel.L5.light, "orange");

    // Verify two rapid runs with identical timestamp + headline but different metrics get distinct runIds
    const rA = core.normalizeChronicleLevelReport({ levelCode: "L4", runAt: "2026-12-23T12:00:00.000Z", headline: "Audit", metrics: { integrityScore: 80 } });
    const rB = core.normalizeChronicleLevelReport({ levelCode: "L4", runAt: "2026-12-23T12:00:00.000Z", headline: "Audit", metrics: { integrityScore: 100 } });
    assert.notEqual(rA.runId, rB.runId);
  });
});
