"use strict";

const { Notice, requestUrl } = require("obsidian");
const OrganonCore = require("../core/organon-core.js");
const { setObsTip } = require("./bento-svg.js");

/**
 * Opt-in Click-to-Pronounce audio reader for Atelier Organon.
 * - Uses Obsidian requestUrl (zero bare fetch calls)
 * - Uses ownerDocument across popout windows
 * - Avoids duplicating buttons when legacy .agy-pron-btn is already present
 */
class OrganonPronunciationEngine {
  constructor(plugin) {
    this.plugin = plugin;
    this.app = plugin.app;
    this._activeAudio = null;
    this._audioCache = new Map();
    this._attachedDocs = new WeakSet();
    this._cleanups = [];
    this._installed = false;
  }

  getCfg() {
    const s = this.plugin.settings || {};
    return {
      enabled: s.pronunciationEnabled !== false,
      globalAllNotes: Boolean(s.pronunciationAllNotes),
      cssClasses: String(s.pronunciationCssClasses || "vocab-page")
        .split(/[\n,;]+/)
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean),
      folders: String(s.pronunciationFolders || "")
        .split(/[\n,;]+/)
        .map((x) => x.trim().replace(/^\/+|\/+$/g, "").toLowerCase())
        .filter(Boolean),
      headingLevel: Math.max(1, Math.min(6, Number(s.pronunciationHeadingLevel) || 3)),
      pillSelector: String(s.pronunciationPillSelector || ".vc-pill").trim() || ".vc-pill",
    };
  }

  matchesNoteMeta(sourcePath, frontmatter) {
    const cfg = this.getCfg();
    if (!cfg.enabled) return false;
    if (cfg.globalAllNotes) return true;

    const pLow = String(sourcePath || "").replace(/\\/g, "/").toLowerCase();
    for (const f of cfg.folders) {
      if (f && (pLow === f || pLow.startsWith(f + "/"))) return true;
    }

    const fm = frontmatter && typeof frontmatter === "object" ? frontmatter : {};
    const rawClasses = fm.cssclasses || fm.cssclass || [];
    const list = Array.isArray(rawClasses)
      ? rawClasses
      : String(rawClasses || "").split(/[\s,;]+/);
    const fmSet = new Set(list.map((c) => String(c || "").trim().toLowerCase()).filter(Boolean));
    for (const cls of cfg.cssClasses) {
      if (fmSet.has(cls)) return true;
    }
    return false;
  }

  install() {
    if (this._installed) return;
    this._installed = true;

    // 1. Reading View post-processor
    this.plugin.registerMarkdownPostProcessor((el, ctx) => {
      const cfg = this.getCfg();
      if (!cfg.enabled) return;
      if (!this.matchesNoteMeta(ctx && ctx.sourcePath, ctx && ctx.frontmatter)) return;

      const headingTag = "h" + cfg.headingLevel;
      const headings = el.querySelectorAll(headingTag);
      for (const h of headings) {
        if (h.querySelector(".ao-pron-btn, .agy-pron-btn")) continue;
        let rawText = "";
        const skipTags = new Set(["CODE", "EM", "I"]);
        for (const node of h.childNodes || []) {
          if (node.nodeType === 3) {
            rawText += node.nodeValue || "";
          } else if (node.nodeType === 1) {
            const tag = String(node.nodeName || "").toUpperCase();
            if (skipTags.has(tag)) continue;
            if (node.classList && (node.classList.contains("ao-pron-btn") || node.classList.contains("agy-pron-btn"))) {
              continue;
            }
            rawText += node.textContent || "";
          }
        }
        const word = OrganonCore.extractHeadwordFromHeadingText(rawText || h.textContent || "");
        if (!word) continue;
        const doc = h.ownerDocument;
        const btn = doc.createElement("button");
        btn.type = "button";
        btn.className = "ao-pron-btn";
        btn.textContent = "🔊";
        btn.dataset.word = word;
        setObsTip(btn, 'Listen to "' + word + '"');
        h.appendChild(btn);
      }

      if (cfg.pillSelector) {
        try {
          const pills = el.querySelectorAll(cfg.pillSelector);
          for (const pill of pills) {
            const w = OrganonCore.cleanPronunciationText(pill.textContent || "");
            if (w && !pill.getAttribute("aria-label")) setObsTip(pill, 'Click to pronounce "' + w + '"');
          }
        } catch (_err) {
          // Ignore malformed user selector.
        }
      }
    });

    // 2. Live Preview CM6 extension
    try {
      const cmView = require("@codemirror/view");
      const cmState = require("@codemirror/state");
      if (cmView && cmState && cmView.ViewPlugin && cmView.Decoration && cmView.WidgetType && cmState.RangeSetBuilder) {
        const { ViewPlugin, Decoration, WidgetType } = cmView;
        const { RangeSetBuilder } = cmState;
        const engine = this;

        class OrganonPronWidget extends WidgetType {
          constructor(word) {
            super();
            this.word = word;
          }
          eq(other) {
            return other instanceof OrganonPronWidget && other.word === this.word;
          }
          toDOM(view) {
            const doc = view && view.dom ? view.dom.ownerDocument : document;
            const btn = doc.createElement("button");
            btn.type = "button";
            btn.className = "ao-pron-btn ao-pron-lp";
            btn.textContent = "🔊";
            btn.dataset.word = this.word;
            setObsTip(btn, 'Listen to "' + this.word + '"');
            btn.addEventListener("mousedown", (e) => {
              e.preventDefault();
              e.stopPropagation();
            });
            btn.addEventListener("click", (e) => {
              e.preventDefault();
              e.stopPropagation();
              engine.playWord(this.word, btn);
            });
            return btn;
          }
          ignoreEvent() {
            return true;
          }
        }

        const ext = ViewPlugin.fromClass(
          class {
            constructor(view) {
              this.decorations = this.build(view);
            }
            update(update) {
              if (update.docChanged || update.viewportChanged) {
                this.decorations = this.build(update.view);
              }
            }
            build(view) {
              const builder = new RangeSetBuilder();
              const cfg = engine.getCfg();
              if (!cfg.enabled) return builder.finish();

              let match = cfg.globalAllNotes;
              if (!match && view.dom && view.dom.closest) {
                match = cfg.cssClasses.some((c) => Boolean(view.dom.closest("." + c)));
              }
              if (!match) {
                const head = view.state.doc.sliceString(0, Math.min(450, view.state.doc.length));
                const headLow = head.toLowerCase();
                match = cfg.cssClasses.some((c) => headLow.includes(c));
              }
              if (!match) return builder.finish();

              for (const { from, to } of view.visibleRanges) {
                let pos = from;
                while (pos <= to) {
                  const line = view.state.doc.lineAt(pos);
                  const word = OrganonCore.extractHeadwordFromHeadingLine(line.text, cfg.headingLevel);
                  if (word) {
                    builder.add(
                      line.to,
                      line.to,
                      Decoration.widget({ widget: new OrganonPronWidget(word), side: 1 })
                    );
                  }
                  if (line.to >= to) break;
                  pos = line.to + 1;
                }
              }
              return builder.finish();
            }
          },
          { decorations: (v) => v.decorations }
        );

        this.plugin.registerEditorExtension(ext);
      }
    } catch (_err) {
      // CM6 Live Preview unavailable in non-editor or minimal hosts.
    }

    // 3. Delegated click handler across main + popout Obsidian windows
    this.attachDocumentListeners(typeof activeDocument !== "undefined" ? activeDocument : document);
    this.attachDocumentListeners(document);
    this.plugin.registerEvent(
      this.app.workspace.on("window-open", (_win, winObj) => {
        if (winObj && winObj.document) this.attachDocumentListeners(winObj.document);
      })
    );
    this.plugin.registerEvent(
      this.app.workspace.on("window-close", (_win, winObj) => {
        if (winObj && winObj.document && this._docCleanupMap && this._docCleanupMap.has(winObj.document)) {
          try { this._docCleanupMap.get(winObj.document)(); } catch (_err) {}
          this._docCleanupMap.delete(winObj.document);
          this._attachedDocs.delete(winObj.document);
        }
      })
    );
  }

  attachDocumentListeners(doc) {
    if (!doc || this._attachedDocs.has(doc)) return;
    this._attachedDocs.add(doc);
    if (!this._docCleanupMap) this._docCleanupMap = new Map();
    const handler = (evt) => {
      const cfg = this.getCfg();
      if (!cfg.enabled) return;
      const target = evt && evt.target;
      if (!target || typeof target.closest !== "function") return;
      const btn = target.closest(".ao-pron-btn");
      if (btn) {
        evt.preventDefault();
        evt.stopPropagation();
        const word = String(btn.dataset.word || "").trim();
        if (word) this.playWord(word, btn);
        return;
      }
      if (cfg.pillSelector) {
        try {
          const pill = target.closest(".vc-cloud " + cfg.pillSelector);
          if (pill) {
            evt.preventDefault();
            evt.stopPropagation();
            const word = OrganonCore.cleanPronunciationText(pill.textContent || "");
            if (word) this.playWord(word, pill);
          }
        } catch (_err) {
          // Ignore malformed selector.
        }
      }
    };
    doc.addEventListener("click", handler);
    const cleanup = () => {
      try {
        doc.removeEventListener("click", handler);
      } catch (_err) {}
    };
    this._docCleanupMap.set(doc, cleanup);
    this._cleanups.push(cleanup);
  }

  pronounceSelectionOrHeadword(editor) {
    const ed = editor || (this.app.workspace.activeEditor && this.app.workspace.activeEditor.editor);
    if (!ed) {
      new Notice("Place the cursor on a heading or select text to pronounce.");
      return "";
    }
    const sel = String((ed.getSelection && ed.getSelection()) || "").trim();
    let candidate = sel;
    if (!candidate && typeof ed.getCursor === "function" && typeof ed.getLine === "function") {
      const line = ed.getLine(ed.getCursor().line) || "";
      const headword = OrganonCore.extractHeadwordFromHeadingLine(line, this.getCfg().headingLevel);
      candidate = headword || line;
    }
    const cleaned = OrganonCore.cleanPronunciationText(candidate);
    if (!cleaned) {
      new Notice("No readable word found at cursor.");
      return "";
    }
    this.playWord(cleaned);
    return cleaned;
  }

  async playWord(rawWord, triggerEl) {
    const clean = OrganonCore.cleanPronunciationText(rawWord);
    if (!clean) return;
    const key = clean.toLowerCase();

    if (this._activeAudio) {
      try {
        this._activeAudio.pause();
        this._activeAudio.currentTime = 0;
      } catch (_err) {}
      this._activeAudio = null;
    }

    const markBusy = (on) => {
      if (triggerEl && triggerEl.classList) triggerEl.classList.toggle("is-speaking", on);
    };
    markBusy(true);

    const playBlobUrl = (blobUrl) =>
      new Promise((resolve, reject) => {
        const win = (triggerEl && triggerEl.ownerDocument && triggerEl.ownerDocument.defaultView) || window;
        const AudioCtor = win.Audio || Audio;
        const audio = new AudioCtor(blobUrl);
        this._activeAudio = audio;
        audio.onended = () => {
          if (this._activeAudio === audio) this._activeAudio = null;
          markBusy(false);
          resolve(true);
        };
        audio.onerror = (e) => {
          if (this._activeAudio === audio) this._activeAudio = null;
          markBusy(false);
          reject(e);
        };
        audio.play().catch((e) => {
          markBusy(false);
          reject(e);
        });
      });

    try {
      if (this._audioCache.has(key)) {
        await playBlobUrl(this._audioCache.get(key));
        return;
      }

      const fetchMp3Blob = async (url) => {
        const res = await requestUrl({
          url,
          method: "GET",
          headers: { "User-Agent": "Mozilla/5.0" },
          throw: false,
        });
        if (res.status === 200 && res.arrayBuffer && res.arrayBuffer.byteLength > 400) {
          return URL.createObjectURL(new Blob([res.arrayBuffer], { type: "audio/mpeg" }));
        }
        return null;
      };

      let blobUrl = null;
      if (OrganonCore.isSingleDictionaryWord(key)) {
        // Tier 1 & 2: Studio US dictionary MP3
        for (const u of [
          "https://ssl.gstatic.com/dictionary/static/sounds/20200429/" + encodeURIComponent(key) + "--_us_1.mp3",
          "https://ssl.gstatic.com/dictionary/static/sounds/oxford/" + encodeURIComponent(key) + "--_us_1.mp3",
        ]) {
          try {
            blobUrl = await fetchMp3Blob(u);
            if (blobUrl) break;
          } catch (_err) {}
        }
        // Tier 3: Free Dictionary API
        if (!blobUrl) {
          try {
            const jres = await requestUrl({
              url: "https://api.dictionaryapi.dev/api/v2/entries/en/" + encodeURIComponent(key),
              method: "GET",
              throw: false,
            });
            if (jres.status === 200 && Array.isArray(jres.json)) {
              let audioUrl = "";
              for (const entry of jres.json) {
                for (const ph of entry.phonetics || []) {
                  if (ph.audio && /us\.mp3/i.test(ph.audio)) {
                    audioUrl = ph.audio;
                    break;
                  }
                  if (ph.audio && !audioUrl) audioUrl = ph.audio;
                }
                if (audioUrl && /us\.mp3/i.test(audioUrl)) break;
              }
              if (audioUrl) blobUrl = await fetchMp3Blob(audioUrl);
            }
          } catch (_err) {}
        }
      }

      // Tier 4: Neural TTS MP3 fallback for rare words / short phrases
      if (!blobUrl && clean.length <= 180) {
        try {
          blobUrl = await fetchMp3Blob(
            "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=en&q=" + encodeURIComponent(clean)
          );
        } catch (_err) {}
      }

      if (blobUrl) {
        // Bounded LRU cap (64 MP3 blobs) to prevent unbounded ObjectURL leaks over long sessions
        if (this._audioCache.size >= 64) {
          const oldestKey = this._audioCache.keys().next().value;
          if (oldestKey !== undefined) {
            const oldUrl = this._audioCache.get(oldestKey);
            this._audioCache.delete(oldestKey);
            try { URL.revokeObjectURL(oldUrl); } catch (_err) {}
          }
        }
        this._audioCache.set(key, blobUrl);
        await playBlobUrl(blobUrl);
        return;
      }

      // Tier 5: Offline Web Speech fallback
      const win = typeof window !== "undefined" ? window : null;
      if (win && win.speechSynthesis && typeof win.SpeechSynthesisUtterance === "function") {
        win.speechSynthesis.cancel();
        const utt = new win.SpeechSynthesisUtterance(clean);
        utt.lang = "en-US";
        utt.onend = () => markBusy(false);
        utt.onerror = () => markBusy(false);
        win.speechSynthesis.speak(utt);
        return;
      }

      markBusy(false);
      new Notice('Audio unavailable for "' + clean + '".');
    } catch (_err) {
      markBusy(false);
      new Notice('Could not play pronunciation for "' + clean + '".');
    }
  }

  destroy() {
    if (this._activeAudio) {
      try {
        this._activeAudio.pause();
      } catch (_err) {}
      this._activeAudio = null;
    }
    try {
      if (typeof window !== "undefined" && window.speechSynthesis && typeof window.speechSynthesis.cancel === "function") {
        window.speechSynthesis.cancel();
      }
    } catch (_err) {}
    if (this._docCleanupMap) {
      for (const [d, fn] of Array.from(this._docCleanupMap.entries())) {
        try {
          if (d && d.defaultView && d.defaultView.speechSynthesis) d.defaultView.speechSynthesis.cancel();
        } catch (_err) {}
        try { fn(); } catch (_err) {}
      }
      this._docCleanupMap.clear();
    }
    if (this._attachedDocs && typeof this._attachedDocs.clear === "function") {
      this._attachedDocs.clear();
    }
    for (const url of this._audioCache.values()) {
      try {
        URL.revokeObjectURL(url);
      } catch (_err) {}
    }
    this._audioCache.clear();
    for (const fn of this._cleanups) {
      try { fn(); } catch (_err) {}
    }
    this._cleanups = [];
    this._installed = false;
  }
}

module.exports = { OrganonPronunciationEngine };
