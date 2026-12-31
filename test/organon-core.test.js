"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../src/core/organon-core.js");

test("provider presets expose HTTP and CLI providers with shared global export", () => {
  assert.equal(globalThis.OrganonCore, core);
  assert.ok(core.PROVIDER_LIST.length >= 14);
  for (const id of ["gemini", "anthropic", "openai", "openrouter", "groq", "deepseek", "ollama", "lmstudio", "custom", "cli-agy", "cli-claude", "cli-gemini", "cli-codex", "cli-custom"]) {
    const p = core.getProviderPreset(id);
    assert.equal(p.id, id);
  }
  assert.equal(core.isCliProvider("cli-agy"), true);
  assert.equal(core.isCliProvider("gemini"), false);
});

test("buildProviderHttpRequest and parseProviderHttpResponse work for Gemini, Anthropic, and OpenAI-compatible", () => {
  const gReq = core.buildProviderHttpRequest({
    providerId: "gemini",
    model: "gemini-3.5-flash-lite",
    apiKey: "test-key",
    systemPrompt: "Be concise.",
    messages: [{ role: "user", content: "Hello" }],
    temperature: 0.2,
    maxTokens: 512,
  });
  assert.equal(gReq.headers["x-goog-api-key"], "test-key");
  assert.match(gReq.url, /gemini-3\.5-flash-lite:generateContent$/);
  const gParsed = core.parseProviderHttpResponse("gemini", 200, {
    candidates: [{ content: { parts: [{ text: "Hi there" }] }, finishReason: "STOP" }],
    usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 2, totalTokenCount: 7 },
  });
  assert.equal(gParsed.ok, true);
  assert.equal(gParsed.text, "Hi there");
  assert.equal(gParsed.usage.totalTokens, 7);

  const aReq = core.buildProviderHttpRequest({
    providerId: "anthropic",
    model: "claude-sonnet-4-20250514",
    apiKey: "test-key",
    systemPrompt: "System",
    messages: [{ role: "user", content: "Hi" }],
  });
  assert.equal(aReq.headers["anthropic-version"], "2023-06-01");
  const aParsed = core.parseProviderHttpResponse("anthropic", 200, {
    content: [{ type: "text", text: "Claude reply" }],
    usage: { input_tokens: 10, output_tokens: 4 },
    stop_reason: "end_turn",
  });
  assert.equal(aParsed.ok, true);
  assert.equal(aParsed.text, "Claude reply");
  assert.equal(aParsed.usage.totalTokens, 14);

  const oReq = core.buildProviderHttpRequest({
    providerId: "ollama",
    model: "qwen2.5:7b",
    messages: [{ role: "user", content: "Ping" }],
  });
  assert.equal(oReq.url, "http://localhost:11434/v1/chat/completions");
  assert.equal(oReq.headers.Authorization, undefined);
  const oParsed = core.parseProviderHttpResponse("ollama", 200, {
    choices: [{ message: { content: "Pong" }, finish_reason: "stop" }],
    usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 },
  });
  assert.equal(oParsed.ok, true);
  assert.equal(oParsed.text, "Pong");

  const errParsed = core.parseProviderHttpResponse("openai", 401, { error: { message: "Invalid key" } });
  assert.equal(errParsed.ok, false);
  assert.equal(errParsed.error, "Invalid key");
});

test("Ollama tag discovery parser deduplicates models", () => {
  assert.equal(core.buildOllamaTagsUrl("http://localhost:11434/v1"), "http://localhost:11434/api/tags");
  const models = core.parseOllamaTagsResponse({
    models: [{ name: "qwen2.5:7b" }, { name: "qwen2.5:7b" }, { model: "llama3.1:8b" }],
  });
  assert.deepEqual(models, ["qwen2.5:7b", "llama3.1:8b"]);
});

test("CLI spawn spec builder handles plan/write, resume, and Flatpak wrapping", () => {
  const agy = core.buildCliSpawnSpec({
    providerId: "cli-agy",
    model: "gemini-4-hydrogen-low",
    mode: "plan",
    prompt: "Summarize",
    resumeSession: true,
  });
  assert.equal(agy.bin, "agy");
  assert.ok(agy.args.includes("plan"));
  assert.ok(agy.args.includes("-c"));

  const gem = core.buildCliSpawnSpec({
    providerId: "cli-gemini",
    model: "gemini-3.5-flash-lite",
    mode: "write",
    prompt: "Edit",
    useFlatpakHost: true,
    apiKey: "dummy-key",
  });
  assert.equal(gem.bin, "flatpak-spawn");
  assert.equal(gem.isFlatpakWrapped, true);
  assert.ok(gem.args.includes("--host"));
  assert.equal(gem.args.some((a) => a.includes("dummy-key")), false, "Secret API keys must never be passed in flatpak-spawn argv");
  assert.equal(gem.flatpakEnvPatch.GEMINI_API_KEY, "dummy-key");
  assert.equal(gem.requiresEnvFd, true);
  assert.equal(gem.args[gem.args.indexOf("gemini") - 1], "--", "flatpak-spawn env must place -- before bin");

  const custom = core.buildCliSpawnSpec({
    providerId: "cli-custom",
    binaryPath: "my-llm",
    customArgsTemplate: "--mode {{mode}} -q {{prompt}}",
    mode: "plan",
    prompt: "Hello world",
  });
  assert.deepEqual(custom.args, ["--mode", "plan", "-q", "Hello world"]);
});

test("AGY usage output parser and ANSI stripper", () => {
  const sample = "\u001b[32mGemini Models  Five Hour Limit Remaining  84%  in 2h 15m\nGemini Models  Weekly Limit Remaining  92%  in 5d\u001b[0m";
  const parsed = core.parseAgyUsageOutput(sample);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.fiveHourPct, "84%");
  assert.equal(parsed.weeklyPct, "92%");
  assert.equal(parsed.summary, "AGY 84% 5h · 92% wk");
});

test("Dual-tier routing and blueprint overrides resolve correctly", () => {
  const settings = {
    defaultProvider: "gemini",
    defaultModel: "gemini-3.5-flash-lite",
    fastProvider: "groq",
    fastModel: "llama-3.1-8b-instant",
    frontierProvider: "anthropic",
    frontierModel: "claude-sonnet-5-5",
  };
  assert.equal(core.resolveExecutionTarget({ tier: "fast", settings }).providerId, "groq");
  assert.equal(core.resolveExecutionTarget({ tier: "frontier", settings }).model, "claude-sonnet-5-5");
  const bpOverride = core.resolveExecutionTarget({
    tier: "fast",
    settings,
    blueprint: { providerOverride: "ollama", modelOverride: "qwen2.5:14b" },
  });
  assert.equal(bpOverride.providerId, "ollama");
  assert.equal(bpOverride.model, "qwen2.5:14b");
});

test("Protected folders, path traversal, diff engine, and AO_USER_START guard", () => {
  assert.equal(core.isPathProtected("_Archive/old.md", "_Archive, Private"), true);
  assert.equal(core.isPathProtected("../secret.md", ""), true);
  assert.equal(core.isPathProtected("Notes/new.md", "_Archive"), false);

  const blocked = core.applyWriteActionToText("hi", { action: "append-section", path: "_Archive/x.md", content: "new" }, { protectedFolders: "_Archive" });
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /Protected Folders/);

  const guardedBefore = "# Doc\n<!-- AO_USER_START -->\nMy note\n<!-- AO_USER_END -->\nOld body";
  const stripAttempt = core.applyWriteActionToText(
    guardedBefore,
    { action: "replace-block", path: "Doc.md", oldText: "<!-- AO_USER_START -->\nMy note\n<!-- AO_USER_END -->\nOld body", content: "New body" },
    {}
  );
  assert.equal(stripAttempt.ok, false);
  assert.match(stripAttempt.error, /AO_USER_START/);

  const goodReplace = core.applyWriteActionToText(
    guardedBefore,
    { action: "replace-block", path: "Doc.md", oldText: "Old body", content: "Updated body" },
    {}
  );
  assert.equal(goodReplace.ok, true);
  assert.equal(goodReplace.diff.added, 1);
  assert.equal(goodReplace.diff.removed, 1);
});

test("extractOrganonActions parses fenced JSON and flags malformed blocks", () => {
  const md = [
    "Here is a proposal:",
    "```organon-action",
    '{"action":"create-note","path":"Concepts/Aporia.md","content":"# Aporia","summary":"Create note"}',
    "```",
    "```organon-action",
    "{bad json",
    "```",
  ].join("\n");
  const acts = core.extractOrganonActions(md);
  assert.equal(acts.length, 2);
  assert.equal(acts[0].action, "create-note");
  assert.equal(acts[1].action, "invalid");
});

test("thread Markdown serialization round-trips cleanly", () => {
  const md = core.serializeThreadToMarkdown({
    id: "t-1",
    title: "Test Thread",
    providerId: "anthropic",
    model: "claude-sonnet-4-20250514",
    updatedAt: "2026-12-21T12:00:00.000Z",
    messages: [
      { role: "user", providerId: "anthropic", model: "claude-sonnet-4-20250514", timestamp: "t0", content: "Hello" },
      { role: "assistant", providerId: "anthropic", model: "claude-sonnet-4-20250514", timestamp: "t1", content: "World" },
    ],
  });
  const parsed = core.parseThreadFromMarkdown(md);
  assert.equal(parsed.id, "t-1");
  assert.equal(parsed.title, "Test Thread");
  assert.equal(parsed.messages.length, 2);
  assert.equal(parsed.messages[1].content, "World");
});

test("cross-engine handoff and pronunciation text helpers", () => {
  const handoff = core.buildEngineHandoffBlock(
    [{ providerId: "gemini", prompt: "What is aporia?", reply: "Productive puzzlement." }],
    "anthropic"
  );
  assert.match(handoff, /Cross-Engine Context Handoff/);
  assert.equal(
    core.buildEngineHandoffBlock([{ providerId: "gemini", prompt: "a", reply: "b" }], "gemini"),
    ""
  );
  assert.equal(core.extractHeadwordFromHeadingLine("### [[Verisimilitude|verisimilitude]] (noun)", 3), "verisimilitude");
  assert.equal(core.extractHeadwordFromHeadingLine("### Aporia `uh-POR-ee-uh` · *noun*", 3), "Aporia");
  assert.equal(core.extractHeadwordFromHeadingText("Verisimilitude — Appearance of Truth"), "Verisimilitude");
  assert.equal(core.extractHeadwordFromHeadingText("Milieu /miːˈljɜː/ · *n.*"), "Milieu");
  assert.equal(core.isSingleDictionaryWord("aporia"), true);
  assert.equal(core.isSingleDictionaryWord("two words"), false);
});

test("AGY includes Helium and Neon models and migrates deprecated Gemini 2.x slugs", () => {
  const agyModels = core.getDefaultModelsForProvider("cli-agy");
  assert.ok(agyModels.includes("gemini-helium-high"));
  assert.ok(agyModels.includes("gemini-helium-low"));
  assert.ok(agyModels.includes("gemini-4-neon-high"));
  assert.ok(agyModels.includes("gemini-4-neon-low"));
  assert.ok(agyModels.includes("gemini-4-carbon-high"));
  assert.ok(agyModels.includes("gemini-4-hydrogen-low"));
  assert.equal(core.migrateDeprecatedModelSlug("gemini-2.5-flash"), "gemini-3.5-flash-lite");
  assert.equal(core.migrateDeprecatedModelSlug("gemini-2.0-flash"), "gemini-3.5-flash-lite");
  assert.equal(core.migrateDeprecatedModelSlug("gemini-2.5-pro"), "gemini-3.8-flash");
  assert.equal(core.migrateDeprecatedModelSlug("gemini-3.8-flash"), "gemini-3.8-flash");
  const gemModels = core.getDefaultModelsForProvider("gemini");
  const cliGemModels = core.getDefaultModelsForProvider("cli-gemini");
  for (const m of ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-4-hydrogen", "gemini-helium", "gemini-4-neon", "gemini-4-carbon"]) {
    assert.ok(gemModels.includes(m), "gemini missing " + m);
    assert.ok(cliGemModels.includes(m), "cli-gemini missing " + m);
  }
  assert.ok(!gemModels.some((m) => /^gemini-2\./.test(m)));
  assert.ok(!cliGemModels.some((m) => /^gemini-2\./.test(m)));
});

test("Auto heuristic routing, 2-Phase Orchestrate prompts, and live suite command IDs", () => {
  const fastCls = core.classifyPromptForAutoTier({ prompt: "Define aporia" });
  assert.equal(fastCls.tier, "fast");
  const fastWithCtx = core.classifyPromptForAutoTier({ prompt: "Define aporia", hasZoteroContext: true, objectiveCount: 12 });
  assert.equal(fastWithCtx.tier, "fast");
  const deepWithCtx = core.classifyPromptForAutoTier({ prompt: "Relate this paper to my objectives", hasZoteroContext: true, objectiveCount: 4 });
  assert.equal(deepWithCtx.tier, "frontier");
  const deepCls = core.classifyPromptForAutoTier({ prompt: "Compare and critique these two theoretical frameworks" });
  assert.equal(deepCls.tier, "frontier");
  const heavyCls = core.classifyPromptForAutoTier({ prompt: "Summarize", mentionCount: 2 });
  assert.equal(heavyCls.tier, "frontier");
  const bpCls = core.classifyPromptForAutoTier({ prompt: "Define aporia", blueprintTier: "frontier" });
  assert.equal(bpCls.tier, "frontier");

  const settings = {
    defaultProvider: "gemini",
    defaultModel: "gemini-3.5-flash-lite",
    fastProvider: "gemini",
    fastModel: "gemini-3.5-flash-lite",
    frontierProvider: "anthropic",
    frontierModel: "claude-sonnet-5-5",
  };
  const autoFast = core.resolveExecutionTarget({ tier: "auto", prompt: "Define milieu", settings });
  assert.equal(autoFast.resolvedTier, "fast");
  assert.equal(autoFast.providerId, "gemini");
  const autoDeep = core.resolveExecutionTarget({ tier: "auto", prompt: "Synthesize and critique draft", settings });
  assert.equal(autoDeep.resolvedTier, "frontier");
  assert.equal(autoDeep.providerId, "anthropic");

  const p1 = core.buildOrchestratorPlanPrompt({ prompt: "Draft a cluster", mode: "write" });
  assert.match(p1, /Phase 1: Frontier Architect Plan/);
  assert.match(p1, /organon-action/);
  const p2 = core.buildOrchestratorExecutePrompt({ prompt: "Draft a cluster", planText: "1. Intro" });
  assert.match(p2, /Frontier Architect Plan/);
  assert.match(p2, /1\. Intro/);

  const defs = new Map(core.SUITE_COMPANION_DEFS.map((d) => [d.target, d.commandId]));
  assert.equal(defs.get("zotero-desk"), "taxonomy-zotero-sync:open-command-center");
  assert.equal(defs.get("command-center"), "taxonomy-pdf-triage:open-command-center");
  assert.equal(defs.get("research-radar"), "taxonomy-pdf-triage:open-research-radar");
  assert.equal(defs.get("qualitative-studio"), "qualitative-studio:open-qualitative-studio");
  assert.equal(defs.get("provenance"), "citation-provenance:audit-active-draft");
  assert.equal(defs.get("fleet-sync"), "vault-fleet-sync:open-fleet-matrix");
});

test("Offline Demo Thread: buildDemoWorkbenchThread includes Fast vs. Frontier synthesis, provenance anchors & Diff-Before-Apply card", () => {
  const demo = core.buildDemoWorkbenchThread();
  assert.equal(demo.isDemo, true);
  assert.ok(Array.isArray(demo.contextChips) && demo.contextChips.length >= 3);
  assert.equal(demo.messages.length, 3);
  assert.equal(demo.messages[0].role, "user");
  assert.equal(demo.messages[1].tier, "fast");
  assert.equal(demo.messages[2].tier, "frontier");
  assert.ok(demo.messages[2].planText && demo.messages[2].planText.includes("@caelli2003"));
  assert.match(demo.messages[1].content, /\[p\.\s*4\s*\|\s*@caelli2003\]/);
  const actions = core.extractOrganonActions(demo.messages[2].content);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].action, "create-note");
  assert.equal(actions[0].path, "_Organon_Demo/Methodological_Rigor_Memo.md");
  assert.ok(Array.isArray(demo.suggestedPrompts) && demo.suggestedPrompts.length === 3);

  const draftRep = core.buildDemoInteractiveReply(demo.suggestedPrompts[0].prompt);
  assert.equal(draftRep.tier, "frontier");
  assert.equal(core.extractOrganonActions(draftRep.content).length, 1);
  assert.match(draftRep.content, /\[p\.\s*4\s*\|\s*@caelli2003\]/);

  const cmpRep = core.buildDemoInteractiveReply(demo.suggestedPrompts[1].prompt);
  assert.match(cmpRep.content, /Negative-Case Analysis/);

  const auditRep = core.buildDemoInteractiveReply(demo.suggestedPrompts[2].prompt);
  assert.match(auditRep.content, /Methodological Congruence/);

  const customRep = core.buildDemoInteractiveReply("What makes an audit trail credible?");
  assert.match(customRep.content, /What makes an audit trail credible/);
});

test("Suite Doctor resolves all 16 repos, scrubs secrets/paths/IDs, runs $0.00 offline triage, and builds safe GitHub Issue drafts", () => {
  assert.equal(core.SUITE_REPO_CATALOG.length, 18);
  assert.equal(core.resolveSuiteRepoForPlugin("qualitative-studio-workspace").repo, "obsidian-qualitative-studio");
  assert.equal(core.resolveSuiteRepoForPlugin("qualitative-studio-view").repo, "obsidian-qualitative-studio");
  assert.equal(core.resolveSuiteRepoForPlugin("evidence-loom-workspace").repo, "obsidian-evidence-loom");
  assert.equal(core.resolveSuiteRepoForPlugin("evidence-loom").repo, "obsidian-evidence-loom");
  assert.equal(core.resolveSuiteRepoForPlugin("taxonomy-zotero-sync-cc").repo, "obsidian-taxonomy-zotero-sync");
  assert.equal(core.resolveSuiteRepoForPlugin("taxonomy-zotero-sync-collections").repo, "obsidian-taxonomy-zotero-sync");
  assert.equal(core.resolveSuiteRepoForPlugin("taxonomy-zotero-sync-pdf-annotations").repo, "obsidian-taxonomy-zotero-sync");
  assert.equal(core.resolveSuiteRepoForPlugin("zotero-taxonomy-triage@asstrole", "zotero").repo, "zotero-taxonomy-triage");

  // Strict privacy/secret scrubbing (including Groq, JWT, /var/home, Windows drive/UNC, Zotero URIs)
  const fakeNix = ["", "home", "researcher", "SampleVault", "note.md"].join("/");
  const fakeAtomic = ["", "var", "home", "researcher", "SampleVault", "note.md"].join("/");
  const fakeWin = ["C:", "Users", "researcher", "Documents", "SampleVault"].join("\\");
  const fakeDrive = ["N:", "SampleVault", "PrivateFolder", "draft.md"].join("\\");
  const fakeUnc = "\\\\nas-box\\SharedVault\\PrivateFolder\\draft.md";
  const fakeJwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJyZXNlYXJjaGVyX3NlY3JldCJ9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";
  const dirty = [
    "Key sk-ant-api03-secretvalue1234567890, gsk_fakeGroqSecretKey0123456789abcd and AIzaSyDummyFakeKeyValue1234567890",
    `Path ${fakeNix} and ${fakeAtomic} and ${fakeWin} and ${fakeDrive} and ${fakeUnc}`,
    `JWT ${fakeJwt}`,
    "Email scholar@example.org, zotero://select/groups/7654321/items/WXYZ9999 and http://zotero.org/users/1234567/items/AAAA1111?libraryID=1234567",
  ].join("\n");
  const scrubbed = core.scrubDiagnosticText(dirty);
  assert.ok(scrubbed.scrubbedCount >= 12);
  assert.equal(scrubbed.text.includes("sk-ant-"), false);
  assert.equal(scrubbed.text.includes("gsk_"), false);
  assert.equal(scrubbed.text.includes("AIzaSy"), false);
  assert.equal(scrubbed.text.includes("eyJhbG"), false);
  assert.equal(scrubbed.text.includes("researcher"), false);
  assert.equal(scrubbed.text.includes("PrivateFolder"), false);
  assert.equal(scrubbed.text.includes("scholar@example.org"), false);
  assert.equal(scrubbed.text.includes("1234567"), false);
  assert.equal(scrubbed.text.includes("7654321"), false);
  assert.equal(core.scrubDiagnosticText("Grounded in [p. 4 | @caelli2003]").text.includes("@caelli2003"), true);

  // Offline Suite Doctor detects live sync + Handyman + error faults with 0 API calls
  const offline = core.runOfflineSuiteDoctor(
    {
      platform: "obsidian",
      hostVersion: "1.8.0",
      osFamily: "Linux",
      sourcePluginId: "taxonomy-zotero-sync",
      sourcePluginName: "Zotero Desk",
      activeIssue: "Zotero Desk sync stalled",
      installedPlugins: [
        { id: "taxonomy-zotero-sync", name: "Zotero Desk", version: "1.18.0", enabled: true },
        { id: "atelier-organon", name: "Atelier Organon", version: "1.0.0", enabled: true },
      ],
      liveSync: { localPort: 23119, zoteroLocalOnline: false, writeBridgeOnline: false, pendingCount: 3 },
      handymanTotal: 2,
      handymanCategories: [{ id: "live_sync_health", title: "Live 2-Way Sync", count: 2 }],
      recentErrors: [{ pluginId: "taxonomy-zotero-sync", message: "ECONNREFUSED " + fakeNix }],
    },
    "Why is my Zotero sync not flushing?"
  );
  assert.ok(offline.findings.some((f) => f.includes("localhost:23119")));
  assert.ok(offline.findings.some((f) => f.includes("3 pending")));
  assert.ok(offline.findings.some((f) => f.includes("<LOCAL_PATH>")));
  assert.ok(offline.suggestedActions.some((a) => a.action === "open-sync-settings"));
  assert.ok(offline.suggestedActions.some((a) => a.action === "flush-zotero-queue"));
  assert.ok(offline.suggestedActions.some((a) => a.action === "prepare-github-issue"));

  // Safe allowlisted organon-suite-action parser rejects unknown/unsafe actions
  const doctorReply = [
    "Try opening Sync Settings:",
    "```organon-suite-action",
    JSON.stringify([
      { action: "open-sync-settings", label: "Open Sync Settings", pluginId: "taxonomy-zotero-sync" },
      { action: "exec-shell-evil", label: "Nope" },
    ]),
    "```",
  ].join("\n");
  const parsedActs = core.extractDoctorActions(doctorReply);
  assert.equal(parsedActs.length, 1);
  assert.equal(parsedActs[0].action, "open-sync-settings");

  // Privacy-scrubbed GitHub Issue draft & URL length guard
  const draft = core.buildRedactedGitHubIssueDraft({
    sourcePluginId: "qualitative-studio",
    title: "Crash on " + fakeNix,
    summary: "Failed with token ghp_1234567890abcdefghijklmnop",
    steps: "1. Open Tab 3\n2. Load transcript",
    doctorNotes: "Checked codebook state.",
    snapshot: {
      platform: "obsidian",
      hostVersion: "1.8.0",
      osFamily: "Linux",
      sourcePluginId: "qualitative-studio",
      installedPlugins: [{ id: "qualitative-studio", version: "1.3.0", enabled: true }],
      handymanTotal: 0,
    },
  });
  assert.equal(draft.repoFull, "Asstrole/obsidian-qualitative-studio");
  assert.equal(draft.urlTruncated, false);
  assert.match(draft.url, /^https:\/\/github\.com\/Asstrole\/obsidian-qualitative-studio\/issues\/new\?/);
  assert.equal(draft.body.includes("ghp_"), false);
  assert.equal(draft.title.includes("researcher"), false);
  assert.ok(draft.scrubbedCount >= 2);

  // Oversized body triggers graceful URL truncation flag for clipboard fallback
  const hugeUrl = core.buildGitHubNewIssueUrl("obsidian-evidence-loom", "Big report", "x".repeat(7500), ["bug"]);
  assert.equal(hugeUrl.truncated, true);
  assert.ok(hugeUrl.url.length < 500);

  // Doctor prompt injection activates ONLY when doctorSnapshot is provided
  const normalPrompt = core.buildComposedPrompt({ prompt: "Analyze this argument." });
  assert.equal(normalPrompt.systemPrompt.includes("Suite Doctor Mode"), false);
  const doctorPrompt = core.buildComposedPrompt({
    prompt: "Why is Write Bridge offline?",
    suiteContext: { doctorSnapshot: { platform: "obsidian", sourcePluginId: "taxonomy-zotero-sync" } },
  });
  assert.equal(doctorPrompt.systemPrompt.includes("Suite Doctor Mode"), true);

  // 3-Mode Feedback (Feature Request & Suggestion) + Workflow Capture Cart attachments
  assert.equal(core.buildCaptureFilename(1, "taxonomy-zotero-sync", "Migration Tab", "png"), "01_taxonomy-zotero-sync_migration-tab.png");
  assert.equal(core.normalizeIssueType("enhancement"), "feature");
  assert.equal(core.normalizeIssueType("idea"), "suggestion");

  const featDraft = core.buildRedactedGitHubIssueDraft({
    issueType: "feature",
    sourcePluginId: "evidence-loom",
    title: "Add Chicago 18th notes-bibliography preset",
    summary: "Would streamline humanities dissertation chapters.",
    steps: "Add a selector option under Citation Style.",
    attachments: [
      { filename: "01_evidence-loom_export.png", sourcePluginName: "Evidence Loom", activeTab: "Export", caption: "Mockup placement", isImage: true, redacted: true },
      { filename: "02_mockup.svg", sourcePluginName: "Evidence Loom", caption: "Wireframe", isImage: true, redacted: false },
    ],
    snapshot: {
      platform: "obsidian",
      hostVersion: "1.8.0",
      osFamily: "Linux",
      sourcePluginId: "evidence-loom",
      installedPlugins: [{ id: "evidence-loom", version: "1.4.0", enabled: true }],
      recentErrors: [{ pluginId: "evidence-loom", message: "Should be omitted on feature requests" }],
    },
  });
  assert.deepEqual(featDraft.labels, ["enhancement", "organon-doctor"]);
  assert.ok(featDraft.body.includes("### Problem / Research Workflow Need"));
  assert.ok(featDraft.body.includes("### Visual Workflow & Attachments"));
  assert.ok(featDraft.body.includes("01_evidence-loom_export.png"));
  assert.ok(featDraft.body.includes("privacy-redacted screenshot"));
  assert.equal(featDraft.body.includes("Should be omitted on feature requests"), false);

  const sugDraft = core.buildRedactedGitHubIssueDraft({
    issueType: "suggestion",
    sourcePluginId: "qualitative-studio",
    title: "Compact codebook toolbar",
    summary: "Reduce vertical padding on narrow screens.",
    attachments: [{ filename: "01_qualitative-studio.png", sourcePluginName: "Qualitative Studio", isImage: true, redacted: true }],
    snapshot: { platform: "obsidian", sourcePluginId: "qualitative-studio", installedPlugins: [] },
  });
  assert.deepEqual(sugDraft.labels, ["suggestion", "organon-doctor"]);
  assert.ok(sugDraft.body.includes("### Idea / UI or UX Refinement"));
  assert.ok(sugDraft.body.includes("Drag & drop your saved redacted screenshot (01_qualitative-studio.png) here"));
  assert.equal(sugDraft.body.includes("Press Ctrl+V here"), false);

  const sugDraftClip = core.buildRedactedGitHubIssueDraft({
    issueType: "suggestion",
    sourcePluginId: "qualitative-studio",
    title: "Compact codebook toolbar",
    summary: "Reduce vertical padding on narrow screens.",
    clipboardImageReady: true,
    attachments: [{ filename: "01_qualitative-studio.png", sourcePluginName: "Qualitative Studio", isImage: true, redacted: true }],
    snapshot: { platform: "obsidian", sourcePluginId: "qualitative-studio", installedPlugins: [] },
  });
  assert.ok(sugDraftClip.body.includes("Press Ctrl+V here to attach your redacted screenshot (01_qualitative-studio.png)"));

  // Code-fence breakout inside recentErrors is neutralized
  const fenceDraft = core.buildRedactedGitHubIssueDraft({
    issueType: "bug",
    sourcePluginId: "atelier-organon",
    snapshot: {
      platform: "obsidian",
      sourcePluginId: "atelier-organon",
      recentErrors: [{ pluginId: "atelier-organon", message: "err ```\ninjected\n``` tail" }],
    },
  });
  const errSec = fenceDraft.body.split("### Recent Scrubbed Errors")[1] || "";
  assert.equal((errSec.match(/```/g) || []).length, 2);
});

test("positional classifyPromptForAutoTier, AO_USER block preservation on overwrite, Blueprint string-title/aliases, and Pipeline Cohesion Ribbon SVG", () => {
  const bpCore = require("../src/core/blueprint-core.js");
  const pgCore = require("../src/core/pipeline-guide-core.js");

  const fast = core.classifyPromptForAutoTier("Define indexical provenance", { attachmentCount: 0 });
  assert.equal(fast.tier, "fast", "Short quick-lookup define query stays on Fast tier");
  const frontier = core.classifyPromptForAutoTier("Synthesize dialectical contradictions across all 6 research objectives", { attachmentCount: 3 });
  assert.equal(frontier.tier, "frontier");

  const existing = [
    "# Synthesis",
    "Old body",
    core.USER_BLOCK_START,
    "Protected researcher reflection",
    core.USER_BLOCK_END,
  ].join("\n");
  const overwritten = core.applyWriteActionToText(
    existing,
    { action: "create-note", path: "Notes/Synthesis.md", content: "# Synthesis\n\nUpdated body." },
    { allowOverwrite: true }
  );
  assert.equal(overwritten.ok, true);
  assert.ok(overwritten.nextText.includes("Protected researcher reflection"));

  const bp = bpCore.createEmptyBlueprint("Defense Brief");
  assert.equal(bp.title, "Defense Brief");
  assert.equal(Object.prototype.hasOwnProperty.call(bp, "0"), false);
  const tbl = bpCore.createBlock("table", { headers: ["ColA", "ColB"], rows: [["{{v1}}", "{{v2}}"]] });
  assert.ok(tbl.content.includes("| ColA | ColB |"));

  const summary = pgCore.computePipelineCohesionSummary(
    pgCore.PIPELINE_STAGES.map((s) => s.id),
    {
      objectiveCount: 6,
      zoteroOnline: true,
      originStageId: "l2",
    }
  );
  assert.equal(summary.cohesionPct, 100);
  assert.equal(pgCore.getRecommendedNextStage("l2").id, "l3");
  const ribbonDark = pgCore.renderPipelineTelemetryRibbonSVG(summary, "dark");
  const ribbonLight = pgCore.renderPipelineTelemetryRibbonSVG(summary, "light");
  assert.ok(ribbonDark.startsWith("<svg") && ribbonDark.includes("</svg>"));
  assert.ok(ribbonLight.startsWith("<svg") && ribbonLight.includes("</svg>"));
});

test("Wave 2 (W2-DR-01, 02, 03, 05, 10, 16): Suite Doctor scrubber vectors, breakout neutralization, Chronicle awareness & action deduplication", () => {
  // W2-DR-02: obsidian:// URIs, quoted & unquoted spaced POSIX/macOS/Windows/UNC paths, ~/ paths, prose preservation, @citekey preservation
  const p15 = ["", "home", "alice_test", "workspace", "study", "01_Sample Folder", "Sample Transcript.md"].join("/");
  const v15q = core.scrubDiagnosticText(`ENOENT: open '${p15}'`);
  assert.equal(v15q.text, "ENOENT: open '<LOCAL_PATH>'");
  const v15u = core.scrubDiagnosticText(`ENOENT: open ${p15}`);
  assert.equal(v15u.text, "ENOENT: open <LOCAL_PATH>");
  const v17 = core.scrubDiagnosticText("Error at C:\\Users\\Jane Doe\\OneDrive - University\\Sample_Participant_Transcript.docx during export");
  assert.equal(v17.text, "Error at <LOCAL_PATH> during export");
  const v20 = core.scrubDiagnosticText("Link obsidian://open?vault=Study_Confidential&file=Interviews%2FSample_01.md failed");
  assert.equal(v20.text, "Link <REDACTED_OBSIDIAN_URI> failed");
  const v21 = core.scrubDiagnosticText("obsidian://adv-uri?vault=SecretCohort&filepath=Participants/Sample_02.md");
  assert.equal(v21.text, "<REDACTED_OBSIDIAN_URI>");
  const v25 = core.scrubDiagnosticText("Config error in ~/workspace/Private_Study/notes.md while loading");
  assert.equal(v25.text, "Config error in <LOCAL_PATH> while loading");
  const pProse = ["", "home", "alice", "workspace", "note.md"].join("/");
  const prose = core.scrubDiagnosticText(`Failed opening ${pProse} on line 12 in main.js citing @caelli2003`);
  assert.equal(prose.text, "Failed opening <LOCAL_PATH> on line 12 in main.js citing @caelli2003");

  // W2-DR-03: neutralizeMarkdownBreakouts prevents fence/comment/phishing breakout in recentErrors, doctorNotes & captions
  const hostileErr = "Crash ```\n# INJECTED FAKE HEADING\n[Click Phishing Link](https://evil.example)\n``` and ~~~\nfence2\n~~~ -->";
  const hostileSnap = {
    platform: "obsidian",
    sourcePluginId: "atelier-organon",
    recentErrors: [{ pluginId: "atelier-organon", message: hostileErr }],
  };
  const { snapshot: cleanSnap } = core.scrubSuiteSnapshot(hostileSnap);
  assert.equal(cleanSnap.recentErrors[0].message.includes("\n"), false);
  assert.equal(cleanSnap.recentErrors[0].message.includes("```"), false);
  assert.equal(cleanSnap.recentErrors[0].message.includes("~~~"), false);
  assert.equal(cleanSnap.recentErrors[0].message.includes("-->"), false);
  assert.equal(cleanSnap.recentErrors[0].message.includes("](https://"), false);

  const offlineDoc = core.runOfflineSuiteDoctor(hostileSnap);
  const draft = core.buildRedactedGitHubIssueDraft({
    issueType: "bug",
    sourcePluginId: "atelier-organon",
    doctorNotes: offlineDoc.findings.join("\n") + "\n```\n[Evil](https://evil.example)\n``` ~~~ -->",
    attachments: [{ filename: "01_diagram.svg", isImage: false, caption: "Break --> [Bad](http://evil.example) ```" }],
    snapshot: hostileSnap,
  });
  assert.equal((draft.body.match(/```/g) || []).length, 2, "Only the single opening & closing fence of Recent Scrubbed Errors may exist");
  assert.equal(draft.body.includes("~~~"), false);
  assert.equal(draft.body.includes("](https://evil.example"), false);
  assert.equal(draft.body.includes("](http://evil.example"), false);
  assert.ok(draft.body.includes("<!-- Drag & drop your saved file (01_diagram.svg) here -->"), "W2-DR-01/10 non-image attachment comment");

  // W2-DR-05 & W2-DR-16: studyChronicle preserved & scrubbed, activeTab included in ctxTopic, Handyman deduped, open-fleet-matrix routed
  assert.ok(core.ALLOWED_DOCTOR_ACTIONS.includes("open-fleet-matrix"));
  const diag = core.runOfflineSuiteDoctor({
    platform: "obsidian",
    sourcePluginId: "taxonomy-pdf-triage",
    activeTab: "chronicle",
    handymanTotal: 3,
    fleetDriftCount: 2,
    studyChronicle: {
      studyName: "Study at " + ["", "home", "alice", "SecretWorkspace", "StudyA"].join("/"),
      orangeCount: 2,
      greenCount: 5,
      staleLevels: ["L3", "L4"],
    },
  });
  assert.ok(diag.findings.some((f) => f.includes("Study Chronicle") && f.includes("2 stale stage(s)") && f.includes("<LOCAL_PATH>")));
  assert.equal(diag.findings.some((f) => f.includes("SecretWorkspace")), false, "studyName path must be scrubbed");
  assert.ok(diag.recommendations.some((r) => r.includes("Study Chronicle & Status Lights")), "activeTab 'chronicle' triggers ctxTopic");
  assert.ok(diag.suggestedActions.some((a) => a.action === "open-handyman"));
  assert.equal(diag.suggestedActions.some((a) => a.action === "run-handyman-sweep"), false, "W2-DR-16: skip duplicate run-handyman-sweep when open-handyman present");
  assert.ok(diag.suggestedActions.some((a) => a.action === "open-fleet-matrix"), "W2-DR-16: fleetDriftCount > 0 routes to open-fleet-matrix");
});

test("Wave 2 (W2-FA-12, W2-FA-14): AO_USER protection, LaTeX $$ preservation, hard path blocks & hardened CLI spawn spec", () => {
  // W2-FA-12: hard-blocked paths rejected unconditionally by both isPathSafe and isPathProtected
  for (const bad of [
    "null\u0000.md",
    "../escape.md",
    ".obsidian/plugins/x/main.js",
    ".git/config",
    "sub/.hidden/note.md",
    "_IRB_Key_Local_Only/pseudonyms.json",
    "qual/pseudonyms.json",
    "qual/pseudonyms.json.bak",
  ]) {
    assert.equal(core.isPathSafe(bad), false, "isPathSafe must reject " + JSON.stringify(bad));
    assert.equal(core.isPathProtected(bad, ""), true, "isPathProtected must block " + JSON.stringify(bad));
  }

  // W2-FA-12: overwrite-note preserves $$E=mc^2$$ inside AO_USER_START..END without $$-to-$ corruption
  const existingMath = [
    "# Draft",
    "<!-- AO_USER_START -->",
    "Equation: $$E=mc^2$$ and $& literal",
    "<!-- AO_USER_END -->",
    "Body text",
  ].join("\n");
  const ov = core.applyWriteActionToText(
    existingMath,
    {
      action: "overwrite-note",
      path: "Notes/Draft.md",
      content: "# Draft\n<!-- AO_USER_START -->\nPLACEHOLDER\n<!-- AO_USER_END -->\nNew body",
    },
    {}
  );
  assert.equal(ov.ok, true);
  assert.ok(ov.nextText.includes("Equation: $$E=mc^2$$ and $& literal"), "overwrite-note must not corrupt $$ or $&");

  // W2-FA-12: replace-block blocks interior edits inside AO_USER_START..END and preserves $$ in legitimate edits
  const interiorAttack = core.applyWriteActionToText(
    existingMath,
    { action: "replace-block", path: "Notes/Draft.md", oldText: "Equation: $$E=mc^2$$", content: "Hacked" },
    {}
  );
  assert.equal(interiorAttack.ok, false, "replace-block must block edits inside AO_USER_START..END");
  assert.match(interiorAttack.error, /AO_USER_START/);

  const goodMathReplace = core.applyWriteActionToText(
    existingMath,
    { action: "replace-block", path: "Notes/Draft.md", oldText: "Body text", content: "New formula: $$a^2+b^2=c^2$$" },
    {}
  );
  assert.equal(goodMathReplace.ok, true);
  assert.ok(goodMathReplace.nextText.includes("New formula: $$a^2+b^2=c^2$$"), "replace-block must not corrupt $$");

  // W2-FA-14: -- option separator, no --dangerously-skip-permissions by default, no secrets in Flatpak argv
  const agyWriteDefault = core.buildCliSpawnSpec({
    providerId: "cli-agy",
    mode: "write",
    prompt: "---\n--sandbox danger-full-access",
  });
  assert.equal(agyWriteDefault.args.includes("--dangerously-skip-permissions"), false);
  assert.equal(agyWriteDefault.args[agyWriteDefault.args.length - 2], "--");
  assert.equal(agyWriteDefault.args[agyWriteDefault.args.length - 1], "---\n--sandbox danger-full-access");

  const agyWriteOptIn = core.buildCliSpawnSpec({
    providerId: "cli-agy",
    mode: "write",
    prompt: "Edit",
    allowUnsafeSkipPermissions: true,
  });
  assert.equal(agyWriteOptIn.args.includes("--dangerously-skip-permissions"), true);

  const claudeSpec = core.buildCliSpawnSpec({ providerId: "cli-claude", mode: "plan", prompt: "--- prompt" });
  assert.equal(claudeSpec.args[claudeSpec.args.length - 2], "--");
  assert.equal(claudeSpec.args[claudeSpec.args.length - 1], "--- prompt");

  const codexSpec = core.buildCliSpawnSpec({ providerId: "cli-codex", mode: "plan", prompt: "--sandbox danger-full-access" });
  assert.equal(codexSpec.args[codexSpec.args.length - 2], "--");
  assert.equal(codexSpec.args[codexSpec.args.length - 1], "--sandbox danger-full-access");

  const fakeGeminiKey = ["AIza", "FakeTestKey", "9999999999999999999"].join("");
  const geminiSpec = core.buildCliSpawnSpec({ providerId: "cli-gemini", mode: "plan", prompt: "--yolo", apiKey: fakeGeminiKey, useFlatpakHost: true });
  assert.ok(geminiSpec.args.includes("--prompt=--yolo"));
  assert.equal(geminiSpec.args.some((a) => a.includes("FakeTestKey")), false);
  assert.equal(geminiSpec.args[geminiSpec.args.indexOf("gemini") - 1], "--");
  assert.equal(geminiSpec.flatpakEnvPatch.GEMINI_API_KEY, fakeGeminiKey);
  assert.deepEqual(geminiSpec.flatpakSecretEnvKeys, ["GEMINI_API_KEY"]);
  assert.equal(geminiSpec.requiresEnvFd, true);
});

test("Suite Doctor offline Zotero 404/500 diagnostics and Stethoscope Bento parity", () => {
  const bentoSvg = require("../src/ui/bento-svg.js");
  assert.ok(core.ALLOWED_DOCTOR_ACTIONS.includes("clear-zotero-unmatched"), "clear-zotero-unmatched must be allowlisted");

  // 1. Healthy Zotero API + 7 unmatched HTTP 404 items
  const diag404 = core.runOfflineSuiteDoctor(
    {
      platform: "obsidian",
      sourcePluginId: "taxonomy-zotero-sync",
      sourcePluginName: "Zotero Desk",
      activeTab: "Sync Settings",
      activeIssue: "Zotero Desk sync error (PARENT_NOT_FOUND HTTP 404): Parent item not found",
      liveSync: {
        localPort: 23119,
        zoteroLocalOnline: true,
        writeBridgeOnline: true,
        writeBridgeVersion: "1.32.0",
        pendingCount: 7,
        syncQueuedCount: 0,
        syncErrorCount: 7,
        syncBugErrorCount: 0,
        syncUnmatchedCount: 7,
        topSyncError: "Parent item not found — item key not found in Zotero.",
      },
      installedPlugins: [{ id: "taxonomy-zotero-sync", name: "Zotero Desk", version: "1.33.0", enabled: true }],
    },
    "Can you fix zotero api?"
  );

  assert.match(diag404.replyMarkdown, /\*\*Direct Answer:\*\*/);
  assert.match(diag404.replyMarkdown, /online and healthy/i);
  assert.match(diag404.replyMarkdown, /Clear Unmatched 404/);
  assert.ok(diag404.replyMarkdown.includes("\n\n**Focused Issue:** "), "Focused Issue must be its own paragraph for callout styling");
  assert.equal(diag404.replyMarkdown.includes("🩺"), false, "Offline Doctor heading must not emit raw stethoscope emoji");
  assert.equal(diag404.replyMarkdown.includes("Provider & API Keys"), false, "Zotero 404 must not trigger unrelated LLM API key boilerplate");
  assert.equal(diag404.replyMarkdown.includes("Citation Provenance"), false, "Zotero 404 must not trigger unrelated Citation Provenance boilerplate");
  assert.ok(
    diag404.suggestedActions.some((a) => a.action === "clear-zotero-unmatched"),
    "Must offer 1-click clear-zotero-unmatched action"
  );
  assert.equal(
    diag404.suggestedActions.some((a) => a.action === "flush-zotero-queue"),
    false,
    "Must not suggest misleading Flush & Sync Now when queuedOnly is 0 and all items are 404s"
  );

  // 2. Genuine Zotero Write Bridge HTTP 500 bug
  const diag500 = core.runOfflineSuiteDoctor(
    {
      platform: "obsidian",
      sourcePluginId: "taxonomy-zotero-sync",
      sourcePluginName: "Zotero Desk",
      activeIssue: "Zotero Write Bridge HTTP 500: Invalid annotation color",
      liveSync: {
        localPort: 23119,
        zoteroLocalOnline: true,
        writeBridgeOnline: true,
        writeBridgeVersion: "1.32.0",
        pendingCount: 2,
        syncQueuedCount: 0,
        syncErrorCount: 2,
        syncBugErrorCount: 2,
        syncUnmatchedCount: 0,
        topSyncError: "Invalid annotation color",
      },
    },
    "Why is Zotero sync red?"
  );
  assert.match(diag500.replyMarkdown, /\*\*Direct Answer:\*\*/);
  assert.match(diag500.replyMarkdown, /genuine plugin\/bridge error|Prepare GitHub Issue/i);
  assert.ok(diag500.suggestedActions.some((a) => a.action === "prepare-github-issue"));

  // 3. Stethoscope Bento SVG replaces legacy heart-pulse path across dark & light themes
  for (const theme of ["dark", "light"]) {
    const svg = bentoSvg.renderSuiteDoctorBentoSVG(theme);
    assert.ok(svg.includes('M9.8 11.6 V16.0'), `Suite Doctor Bento SVG (${theme}) must render stethoscope binaural arc`);
    assert.ok(svg.includes('cx="21.4" cy="17.0"'), `Suite Doctor Bento SVG (${theme}) must render stethoscope chestpiece`);
    assert.equal(svg.includes("M16 25.4"), false, `Suite Doctor Bento SVG (${theme}) must not retain legacy heart-pulse path`);
  }

  // 4. B2-W3-RG-02: extractDoctorActions parses organon-suite-action, json, and bare fences, deduplicates, and stripDoctorActionBlocks preserves normal code examples
  const liveReply = [
    "Zotero Local API is currently disabled on port 23119. Click a button below to repair it:",
    "",
    "```json",
    '{"action":"enable-zotero-local-api","label":"Enable Zotero Local API","pluginId":"taxonomy-zotero-sync","reason":"Turn on port 23119"}',
    "```",
    "",
    "```",
    '[{"action":"open-sync-settings","label":"Open Sync Settings","pluginId":"taxonomy-zotero-sync","tab":"cockpit"},{"action":"open-sync-settings","label":"Duplicate","pluginId":"taxonomy-zotero-sync"},{"action":"rm-rf-everything","label":"Disallowed"}]',
    "```",
    "",
    "For manual inspection, your Zotero port config looks like:",
    "```json",
    '{"localPort": 23119, "writeBridge": true}',
    "```",
  ].join("\n");
  const acts = core.extractDoctorActions(liveReply);
  assert.equal(acts.length, 2);
  assert.equal(acts[0].action, "enable-zotero-local-api");
  assert.equal(acts[1].action, "open-sync-settings");
  const stripped = core.stripDoctorActionBlocks(liveReply);
  assert.equal(stripped.includes("enable-zotero-local-api"), false, "Action JSON fence must be stripped from visible chat markdown");
  assert.equal(stripped.includes("open-sync-settings"), false, "Bare action JSON fence must be stripped from visible chat markdown");
  assert.ok(stripped.includes('{"localPort": 23119, "writeBridge": true}'), "Normal non-action JSON code examples must remain intact");
  assert.equal((stripped.match(/```/g) || []).length, 2, "Only the single normal code example fence pair remains");
});

test("41-entry Suite Component & Mode Catalog routes Synthesis Matrix, symmetric L0 Living Frontier, and all sub-modes cleanly without breaking 18-repo primary lookup", () => {
  const pipeCore = require("../src/core/pipeline-guide-core.js");
  assert.equal(pipeCore.SUITE_COMPONENT_VISUAL_CATALOG.length, 41);
  assert.equal(pipeCore.SUITE_COMPONENT_STAGE_SECTIONS.length, 8);

  const l0Cards = pipeCore.SUITE_COMPONENT_VISUAL_CATALOG.filter((c) => c.layer === "L0");
  assert.equal(l0Cards.length, 6, "L0 stage must render a symmetric 6-card (3x2) grid");

  const ids = new Set(pipeCore.SUITE_COMPONENT_VISUAL_CATALOG.map((c) => c.id));
  assert.equal(ids.size, 41);
  assert.equal(ids.has("context-cockpit"), false, "Out-of-suite standalone Antigravity tools must not appear in Organon");
  for (const mustHave of [
    "obsidian-synthesis-matrix",
    "zotero-synthesis-matrix",
    "obsidian-command-center",
    "zotero-command-center",
    "obsidian-research-radar",
    "zotero-research-radar",
    "obsidian-study-chronicle",
    "zotero-study-chronicle",
    "obsidian-package-builder",
    "zotero-package-builder",
    "obsidian-taxonomy-digest",
    "zotero-taxonomy-digest",
    "obsidian-nested-tag-tree",
    "zotero-nested-tag-tree",
    "obsidian-library-sentinel",
    "obsidian-living-frontier",
    "zotero-living-frontier",
    "obsidian-zotero-pdf-reader",
    "obsidian-blueprint-studio",
    "zotero-blueprint-studio",
    "obsidian-suite-doctor",
    "zotero-suite-doctor",
    "obsidian-yaml-schema",
  ]) {
    assert.ok(ids.has(mustHave), `Missing expected catalog mode: ${mustHave}`);
  }

  // Primary plugin repo lookup must NOT be shadowed by sub-modes sharing the same repo
  assert.equal(pipeCore.resolveComponentVisualSpec("obsidian-taxonomy-constellation", "dark").id, "taxonomy-constellation");
  assert.equal(pipeCore.resolveComponentVisualSpec("zotero-taxonomy-constellation", "dark").id, "zotero-taxonomy-constellation@asstrole");
  assert.equal(pipeCore.resolveComponentVisualSpec("obsidian-synthesis-matrix", "dark").id, "obsidian-synthesis-matrix");
  assert.equal(pipeCore.resolveComponentVisualSpec("zotero-synthesis-matrix", "light").id, "zotero-synthesis-matrix");

  // All 41 entries must render valid pure-vector SVG icons in Dark and Light modes
  for (const entry of pipeCore.SUITE_COMPONENT_VISUAL_CATALOG) {
    const svgDark = pipeCore.renderComponentLevelIconSVG(entry.id, { theme: "dark", size: 28 });
    const svgLight = pipeCore.renderComponentLevelIconSVG(entry.id, { theme: "light", size: 28 });
    assert.match(svgDark, /^<svg\b[\s\S]*<\/svg>$/);
    assert.match(svgLight, /^<svg\b[\s\S]*<\/svg>$/);
  }

  // Issue drafts for sub-modes route to parent GitHub repo, resolve parent installed version, and prefix sub-mode label
  const obsMatrixDraft = core.buildRedactedGitHubIssueDraft({
    issueType: "bug",
    sourcePluginId: "obsidian-synthesis-matrix",
    summary: "Column sort reset after tag write",
    snapshot: {
      platform: "obsidian",
      hostVersion: "1.8.9",
      osFamily: "Linux",
      installedPlugins: [{ id: "taxonomy-constellation", name: "Taxonomy Constellation", version: "1.12.10", enabled: true }],
    },
  });
  assert.equal(obsMatrixDraft.repo, "obsidian-taxonomy-constellation");
  assert.equal(obsMatrixDraft.pluginId, "taxonomy-constellation");
  assert.match(obsMatrixDraft.title, /\[Synthesis Matrix \(Obsidian \.base\)\]/);
  assert.match(obsMatrixDraft.body, /Synthesis Matrix \(Obsidian \.base\) · Taxonomy Constellation \(`taxonomy-constellation`\) `v1\.12\.10`/);
  assert.match(obsMatrixDraft.url, /^https:\/\/github\.com\/Asstrole\/obsidian-taxonomy-constellation\/issues\/new\?/);

  const zotMatrixDraft = core.buildRedactedGitHubIssueDraft({
    issueType: "feature",
    sourcePluginId: "zotero-synthesis-matrix",
    summary: "Export 5-lens table to CSV",
    snapshot: {
      platform: "zotero",
      hostVersion: "11.0",
      osFamily: "Linux",
      installedPlugins: [{ id: "zotero-taxonomy-constellation@asstrole", name: "Taxonomy Constellation", version: "1.6.10", enabled: true }],
    },
  });
  assert.equal(zotMatrixDraft.repo, "zotero-taxonomy-constellation");
  assert.equal(zotMatrixDraft.pluginId, "zotero-taxonomy-constellation@asstrole");
  assert.match(zotMatrixDraft.title, /\[Synthesis Matrix \(Zotero\)\]/);
  assert.match(zotMatrixDraft.body, /Synthesis Matrix \(Zotero\) · Taxonomy Constellation \(Zotero\) \(`zotero-taxonomy-constellation@asstrole`\) `v1\.6\.10`/);

  const obsFrontierDraft = core.buildRedactedGitHubIssueDraft({
    issueType: "feature",
    sourcePluginId: "obsidian-living-frontier",
    summary: "Batch bibliography chaser import",
    snapshot: {
      platform: "obsidian",
      hostVersion: "1.8.9",
      osFamily: "Linux",
      installedPlugins: [{ id: "taxonomy-zotero-sync", name: "Zotero Desk", version: "1.18.12", enabled: true }],
    },
  });
  assert.equal(obsFrontierDraft.repo, "obsidian-taxonomy-zotero-sync");
  assert.equal(obsFrontierDraft.pluginId, "taxonomy-zotero-sync");
  assert.match(obsFrontierDraft.title, /\[Living Frontier & Citation Chaser \(Obsidian\)\]/);
});
