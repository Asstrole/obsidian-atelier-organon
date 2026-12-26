"use strict";
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const OrganonCore = require("../src/core/organon-core.js");

describe("Wave 2 Step 08 Regressions — Atelier Organon", () => {
  it("B2-W2-FA-15: scrubDiagnosticText scrubs secrets before truncation and neutralizes HTML comment breakout", () => {
    const longPrefix = "A".repeat(225);
    const input = `${longPrefix} sk-ant-api03-SECRETTOKEN1234567890 --> tail`;
    const draft = OrganonCore.buildRedactedGitHubIssueDraft({
      sourcePluginId: "atelier-organon",
      title: input,
      summary: input,
      steps: "1. Open Doctor",
      attachments: [{ filename: "diag --> secret.png", sourcePluginName: "Organon -->", activeTab: "Chat -->" }],
    });
    const combined = `${draft.title}\n${draft.body}`;
    assert.equal(combined.includes("sk-ant-api03-SECRET"), false, "secret token straddling slice boundary must be scrubbed before truncation");
    assert.equal(draft.body.includes("diag -->"), false, "HTML comment terminator in attachment metadata must be neutralized");
  });

  it("B2-W2-FA-80: smart Zotero 404 diagnosis does not shadow co-existing HTTP 500 bugErrCount > 0", () => {
    const diag = OrganonCore.runOfflineSuiteDoctor(
      {
        platform: "obsidian",
        liveSync: {
          zoteroLocalOnline: true,
          writeBridgeOnline: true,
          localPort: 23119,
          syncErrorCount: 3,
          syncUnmatchedCount: 2,
          syncBugErrorCount: 1,
          pendingCount: 3,
          topSyncError: "HTTP 404 Parent item not found",
        },
        plugins: [],
      },
      "Why is Zotero sync showing 404 and errors?"
    );
    const text = JSON.stringify(diag);
    assert.ok(/404|unmatched/i.test(text), "reports 404 unmatched items");
    assert.ok(/500|bug|server|error/i.test(text) && (diag.findings || []).length >= 2, "must ALSO surface co-existing bugErrCount > 0 finding");
  });
});
