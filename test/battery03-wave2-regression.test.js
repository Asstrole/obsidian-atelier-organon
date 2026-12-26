"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const OrganonCore = require("../src/core/organon-core.js");

describe("Battery 03 Wave 2 — Organon Security, Path Breakout & Secret Scrubbing (FA-14, FA-15, FA-34)", () => {
  it("blocks path traversal, backslashes, drive letters, and control characters via isPathSafe", () => {
    assert.equal(OrganonCore.isPathSafe("../escape.md"), false);
    assert.equal(OrganonCore.isPathSafe("C:\\Windows\\evil.md"), false);
    assert.equal(OrganonCore.isPathSafe("notes/bad\x00.md"), false);
    assert.equal(OrganonCore.isPathSafe("notes/ok.md"), true);
  });

  it("scrubs API secrets across known prefixes in scrubDiagnosticText", () => {
    const fakeGoogle = "AIza" + "SyAbCdEfGhIjKlMnOpQrStUvWxYz1234567890";
    const fakeGhp = "ghp_" + "123456789012345678901234567890123456";
    const cleaned = OrganonCore.scrubDiagnosticText(`key=${fakeGoogle} and ${fakeGhp}`);
    const outText = typeof cleaned === "string" ? cleaned : cleaned.text;
    assert.equal(outText.includes("AIza" + "Sy"), false);
    assert.equal(outText.includes("ghp_" + "12345"), false);
  });

  it("handles CRLF line endings cleanly in computeLineDiff", () => {
    const diff = OrganonCore.computeLineDiff("a\r\nb\r\n", "a\r\nc\r\n");
    assert.ok(diff && Array.isArray(diff.lines));
    assert.ok(diff.lines.some((d) => d.type === "add"));
  });

  it("wires multi-window menu guard lifecycle in src/main.js", () => {
    const src = fs.readFileSync(path.join(__dirname, "../src/main.js"), "utf8");
    assert.match(src, /installSuiteMultiWindowMenuGuard/);
    assert.match(src, /teardownSuiteMultiWindowMenuGuard/);
  });
});
