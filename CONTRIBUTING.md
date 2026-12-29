# Contributing to Atelier Organon for Obsidian

Thank you for contributing to **Atelier Organon for Obsidian** (Layer 5 · Multi-Model AI Workbench, Blueprint Studio & Suite Doctor of the **Aporia Atelier** Scholarly Research Suite).

## Reporting Bugs & Feature Suggestions

- **Recommended (1-Click Scrubbed Diagnostics):** Press **`F4`** (or click the emerald Stethoscope **Suite Doctor** / **`BETA`** header button) inside Obsidian or Zotero to run `$0.00` offline diagnostics, optionally attach `160+`/`110+`-selector privacy-blurred screenshots via **Capture Cart 2.0** (pasted/attached images display an explicit **`⚠️ Unredacted`** badge until scrubbed in 1 click via batch **`✨ Smart Black-out (N)`**), and click **`↗ Open Pre-Filled on GitHub`**. Suite Doctor automatically strips API keys, filesystem paths, emails, library IDs, and note prose.
- **Manual GitHub Issue:** Include your OS, Obsidian or Zotero version, plugin version, and minimal anonymized steps to reproduce (never paste API keys, real participant names, or private manuscript prose).

## Local Development & Verification

```bash
git clone https://github.com/Asstrole/obsidian-atelier-organon.git
cd obsidian-atelier-organon
npm run check
npm test
npm run pii
npm run build
```

## Architecture & Quality Guidelines

- Keep `src/core/organon-core.js`, `src/core/blueprint-core.js`, and `src/core/irb-shield-core.js` pure JavaScript and byte-identical (`cmp -s`) with `zotero-atelier-organon` and sibling repositories.
- Preserve `Diff-Before-Apply`, Protected Folder blocks, `Zero-Ghost-Link` verification, and `<!-- AO_USER_START -->...<!-- AO_USER_END -->` user-prose boundaries on all structured write actions.
- Keep `F4` Organon Suite Doctor actions strictly confined to `ALLOWED_DOCTOR_ACTIONS` and ensure Capture Cart 2.0 never leaks unredacted vault paths, API keys, or note prose.
- **Shared Module Byte-Parity (`cmp -s`):** Shared pure-JS cores and cross-app `pipeline-guide-*` modules across the 18-repository Aporia Atelier suite must remain byte-identical across every consuming repository and pass all unit tests + Zero-PII checks before opening a pull request.

## Pull Requests

1. Fork the repository and create a focused branch from `main`.
2. Add or update unit tests using synthetic, zero-PII fixtures for any behavioral change.
3. Verify all build, test, and privacy checks above pass with zero errors before submitting your pull request.
