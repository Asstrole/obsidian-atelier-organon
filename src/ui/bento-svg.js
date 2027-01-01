"use strict";

function getUiTheme(doc) {
  const d = doc || (typeof activeDocument !== "undefined" ? activeDocument : typeof document !== "undefined" ? document : null);
  return d && d.body && d.body.classList && d.body.classList.contains("theme-light") ? "light" : "dark";
}

function mountSvg(host, svgMarkup) {
  if (!host || !svgMarkup || typeof DOMParser !== "function") return;
  try {
    const doc = host.ownerDocument || (typeof activeDocument !== "undefined" ? activeDocument : document);
    const parsed = new DOMParser().parseFromString(svgMarkup, "image/svg+xml");
    const svgRoot = parsed && parsed.documentElement;
    if (svgRoot && svgRoot.nodeName && svgRoot.nodeName.toLowerCase() === "svg") {
      if (typeof svgRoot.removeAttribute === "function") svgRoot.removeAttribute("aria-label");
      const docUrlBase = String((doc && doc.URL) || "").split("#")[0];
      const baseUriBase = String((doc && doc.baseURI) || "").split("#")[0];
      if (
        docUrlBase &&
        baseUriBase &&
        docUrlBase !== baseUriBase &&
        doc &&
        typeof doc.createElementNS === "function" &&
        typeof XMLSerializer === "function" &&
        String(svgMarkup).indexOf("url(#") !== -1
      ) {
        const ns = "http://www.w3.org/2000/svg";
        const wrap = doc.createElementNS(ns, "svg");
        for (const a of ["viewBox", "width", "height", "role", "aria-label", "aria-hidden", "class"]) {
          if (svgRoot.hasAttribute(a)) wrap.setAttribute(a, svgRoot.getAttribute(a));
        }
        const vbRaw = String(svgRoot.getAttribute("viewBox") || "").trim();
        const vb = vbRaw ? vbRaw.split(/[\s,]+/) : ["0", "0", svgRoot.getAttribute("width") || "76", svgRoot.getAttribute("height") || "46"];
        const img = doc.createElementNS(ns, "image");
        img.setAttribute("x", vb[0] || "0");
        img.setAttribute("y", vb[1] || "0");
        img.setAttribute("width", vb[2] || "100%");
        img.setAttribute("height", vb[3] || "100%");
        img.setAttribute("href", "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svgRoot)));
        wrap.appendChild(img);
        host.appendChild(wrap);
        return;
      }
      host.appendChild(doc.importNode(svgRoot, true));
    }
  } catch (_err) {
    // Graceful fallback in constrained environments without DOMParser SVG support.
  }
}

let _svgUid = 0;

/**
 * 76x46 Electric Indigo / Cyan-Violet Bento SVG logo for Atelier Organon.
 * Harmonizes with the Blue-Violet Aporia Atelier emblem without colliding
 * with any sibling plugin accent hue.
 */
function renderOrganonLogoBentoSVG(theme) {
  const isLight = theme === "light";
  const bg = isLight ? "#f8fafc" : "#0b101b";
  const cell = isLight ? "#ffffff" : "#111827";
  const stroke = isLight ? "#cbd5e1" : "#24324a";
  const muted = isLight ? "#64748b" : "#94a3b8";
  const indigo = isLight ? "#4f46e5" : "#6366f1";
  const cyan = isLight ? "#0284c7" : "#38bdf8";
  const violet = isLight ? "#7c3aed" : "#a78bfa";
  const ok = isLight ? "#059669" : "#34d399";
  const uid = ++_svgUid;
  const gradId = "ao-logo-hub-" + (isLight ? "l" : "d") + "-" + uid;

  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 76 46" width="76" height="46" role="img" aria-label="Atelier Organon logo">',
    '<defs><linearGradient id="' + gradId + '" x1="0" y1="0" x2="1" y2="1">',
    '<stop offset="0" stop-color="#4f46e5"/><stop offset="0.55" stop-color="#6366f1"/><stop offset="1" stop-color="#0ea5e9"/>',
    "</linearGradient></defs>",
    '<rect x="0.5" y="0.5" width="75" height="45" rx="10" fill="' + bg + '" stroke="' + stroke + '" stroke-width="1"/>',
    '<rect x="5" y="5" width="28" height="36" rx="7" fill="url(#' + gradId + ')"/>',
    // Crisp compass / organon dial glyph inside hub tile
    '<circle cx="19" cy="23" r="8.2" fill="none" stroke="#ffffff" stroke-opacity="0.92" stroke-width="1.9"/>',
    '<circle cx="19" cy="23" r="2.7" fill="#ffffff"/>',
    '<line x1="19" y1="11.8" x2="19" y2="15" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>',
    '<line x1="19" y1="31" x2="19" y2="34.2" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>',
    '<line x1="7.8" y1="23" x2="11" y2="23" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>',
    '<line x1="27" y1="23" x2="30.2" y2="23" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>',
    // Conduits
    '<path d="M33 15.5 C36.5 15.5 36.5 11.5 40 11.5 M33 23 L40 23 M33 30.5 C36.5 30.5 36.5 34.5 40 34.5" fill="none" stroke="' + cyan + '" stroke-width="1.25" stroke-linecap="round" opacity="0.88"/>',
    '<circle cx="36.2" cy="23" r="1.4" fill="' + violet + '"/>',
    // 3 stacked Bento cards
    '<rect x="40" y="5" width="31" height="10.5" rx="3.5" fill="' + cell + '" stroke="' + indigo + '" stroke-opacity="0.6"/>',
    '<rect x="43.5" y="9" width="16.5" height="2.6" rx="1.3" fill="' + muted + '" opacity="0.78"/>',
    '<circle cx="65.8" cy="10.25" r="2.2" fill="' + cyan + '"/>',
    '<rect x="40" y="17.75" width="31" height="10.5" rx="3.5" fill="' + cell + '" stroke="' + cyan + '" stroke-opacity="0.58"/>',
    '<rect x="43.5" y="21.75" width="13.5" height="2.6" rx="1.3" fill="' + cyan + '" opacity="0.85"/>',
    '<circle cx="65.8" cy="23" r="2.2" fill="' + violet + '"/>',
    '<rect x="40" y="30.5" width="31" height="10.5" rx="3.5" fill="' + cell + '" stroke="' + violet + '" stroke-opacity="0.58"/>',
    '<rect x="43.5" y="34.5" width="18" height="2.6" rx="1.3" fill="' + violet + '" opacity="0.8"/>',
    '<circle cx="65.8" cy="35.75" r="2.2" fill="' + ok + '"/>',
    "</svg>",
  ].join("");
}

function renderOrganonBannerSVG(kind, theme) {
  const isLight = theme === "light";
  const bg = isLight ? "#f8fafc" : "#0b101b";
  const card = isLight ? "#ffffff" : "#111827";
  const stroke = isLight ? "#cbd5e1" : "#24324a";
  const muted = isLight ? "#64748b" : "#94a3b8";
  const indigo = isLight ? "#4f46e5" : "#6366f1";
  const cyan = isLight ? "#0284c7" : "#38bdf8";
  const violet = isLight ? "#7c3aed" : "#a78bfa";
  const ok = "#34d399";
  const uid = ++_svgUid;
  const gId = "ao-bn-" + String(kind || "studio") + "-" + (isLight ? "l" : "d") + "-" + uid;

  const defs =
    '<defs><linearGradient id="' + gId + '" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#4f46e5"/><stop offset="1" stop-color="#0ea5e9"/>' +
    "</linearGradient></defs>";
  const frame = '<rect x="0.5" y="0.5" width="143" height="55" rx="9" fill="' + bg + '" stroke="' + stroke + '"/>';

  if (kind === "studio") {
    return [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 56" width="144" height="56" role="img" aria-label="Blueprint Studio banner">',
      defs, frame,
      '<rect x="9" y="9" width="38" height="38" rx="6" fill="' + card + '" stroke="' + indigo + '" stroke-opacity="0.6"/>',
      '<rect x="14" y="15" width="28" height="5" rx="2" fill="' + indigo + '" fill-opacity="0.28"/>',
      '<rect x="14" y="24" width="22" height="4" rx="2" fill="' + cyan + '" fill-opacity="0.45"/>',
      '<rect x="14" y="32" width="26" height="4" rx="2" fill="' + violet + '" fill-opacity="0.45"/>',
      '<path d="M47 28 H59" stroke="url(#' + gId + ')" stroke-width="1.8" stroke-linecap="round"/>',
      '<circle cx="53" cy="28" r="2.6" fill="' + cyan + '"/>',
      '<rect x="59" y="9" width="76" height="10" rx="3.5" fill="' + card + '" stroke="' + cyan + '" stroke-opacity="0.58"/>',
      '<rect x="65" y="12.7" width="44" height="2.6" rx="1.3" fill="' + muted + '" opacity="0.78"/>',
      '<circle cx="126" cy="14" r="2.4" fill="' + ok + '"/>',
      '<rect x="59" y="23" width="76" height="10" rx="3.5" fill="' + card + '" stroke="' + violet + '" stroke-opacity="0.58"/>',
      '<rect x="65" y="26.7" width="38" height="2.6" rx="1.3" fill="' + violet + '" opacity="0.78"/>',
      '<circle cx="126" cy="28" r="2.4" fill="' + cyan + '"/>',
      '<rect x="59" y="37" width="76" height="10" rx="3.5" fill="' + card + '" stroke="' + ok + '" stroke-opacity="0.58"/>',
      '<rect x="65" y="40.7" width="50" height="2.6" rx="1.3" fill="' + ok + '" opacity="0.72"/>',
      '<circle cx="126" cy="42" r="2.4" fill="' + indigo + '"/>',
      "</svg>",
    ].join("");
  }

  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 56" width="144" height="56" role="img" aria-label="Atelier Organon workbench banner">',
    defs, frame,
    '<rect x="10" y="9" width="34" height="38" rx="8" fill="url(#' + gId + ')"/>',
    '<circle cx="27" cy="28" r="9" fill="none" stroke="#ffffff" stroke-width="2"/>',
    '<circle cx="27" cy="28" r="2.8" fill="#ffffff"/>',
    '<path d="M46 18 C54 18 54 14 63 14 M46 28 L63 28 M46 38 C54 38 54 42 63 42" fill="none" stroke="' + cyan + '" stroke-width="1.4" stroke-linecap="round"/>',
    '<rect x="64" y="8.5" width="70" height="11" rx="4" fill="' + card + '" stroke="' + indigo + '" stroke-opacity="0.58"/>',
    '<rect x="70" y="12.7" width="42" height="2.6" rx="1.3" fill="' + muted + '" opacity="0.75"/>',
    '<circle cx="125" cy="14" r="2.4" fill="' + cyan + '"/>',
    '<rect x="64" y="22.5" width="70" height="11" rx="4" fill="' + card + '" stroke="' + cyan + '" stroke-opacity="0.58"/>',
    '<rect x="70" y="26.7" width="36" height="2.6" rx="1.3" fill="' + cyan + '" opacity="0.82"/>',
    '<circle cx="125" cy="28" r="2.4" fill="' + violet + '"/>',
    '<rect x="64" y="36.5" width="70" height="11" rx="4" fill="' + card + '" stroke="' + ok + '" stroke-opacity="0.58"/>',
    '<rect x="70" y="40.7" width="48" height="2.6" rx="1.3" fill="' + ok + '" opacity="0.76"/>',
    '<circle cx="125" cy="42" r="2.4" fill="' + ok + '"/>',
    "</svg>",
  ].join("");
}

/**
 * Canonical Blue-Violet Aporia Atelier suite emblem (zero <defs> IDs, collision-free).
 */
function renderAporiaAtelierEmblemSVG(theme, size) {
  const isLight = theme === "light";
  const sz = Number(size) || 16;
  const ring = isLight ? "#4F46E5" : "#6366F1";
  const spark = isLight ? "#7C3AED" : "#A78BFA";
  const apex = isLight ? "#6D28D9" : "#8B5CF6";
  const bar = isLight ? "#5B21B6" : "#7C3AED";
  const nodeStroke = isLight ? "#DDD6FE" : "#C4B5FD";
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="' + sz + '" height="' + sz + '" role="img" aria-label="Aporia Atelier">',
    '<path d="M 19.8 4.2 A 11.4 11.4 0 1 0 23.8 8.2" fill="none" stroke="' + ring + '" stroke-width="1.75" stroke-linecap="round"/>',
    '<circle cx="22.3" cy="5.7" r="1.5" fill="' + spark + '"/>',
    '<path d="M 8.6 20.4 L 14 7.0 L 19.4 20.4" fill="none" stroke="' + apex + '" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round"/>',
    '<line x1="10.6" y1="15.8" x2="17.4" y2="15.8" stroke="' + bar + '" stroke-width="1.45" stroke-linecap="round"/>',
    '<circle cx="14" cy="15.8" r="1.75" fill="' + bar + '" stroke="' + nodeStroke + '" stroke-width="0.9"/>',
    "</svg>",
  ].join("");
}

function setObsTip(el, text, pos) {
  if (!el) return;
  const msg = String(text || "").trim();
  if (!msg) return;
  if (typeof el.removeAttribute === "function") el.removeAttribute("title");
  el.setAttribute("aria-label", msg);
  el.setAttribute("data-tooltip-position", pos || "top");
  if (!el.hasAttribute || !el.hasAttribute("data-tooltip-delay")) {
    el.setAttribute("data-tooltip-delay", "250");
  }
}

function renderBlueprintIconSVG(theme, size) {
  const isLight = theme === "light";
  const sz = Number(size) || 14;
  const frame = isLight ? "#6d28d9" : "#c084fc";
  const blue = isLight ? "#0284c7" : "#38bdf8";
  const grid = isLight ? "#38bdf8" : "#0ea5e9";
  const accent = isLight ? "#7c3aed" : "#d8b4fe";
  const bg = isLight ? "rgba(109, 40, 217, 0.08)" : "rgba(56, 189, 248, 0.14)";
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" width="' + sz + '" height="' + sz + '" role="img" aria-label="Blueprint">',
    '<rect x="2" y="2.5" width="16" height="15" rx="2.5" fill="' + bg + '" stroke="' + frame + '" stroke-width="1.5"/>',
    '<line x1="2.8" y1="7.5" x2="17.2" y2="7.5" stroke="' + grid + '" stroke-width="0.95" opacity="0.88"/>',
    '<line x1="7.5" y1="7.5" x2="7.5" y2="17" stroke="' + grid + '" stroke-width="0.95" opacity="0.88"/>',
    '<rect x="9.6" y="9.8" width="5.4" height="2.2" rx="0.8" fill="' + blue + '"/>',
    '<rect x="9.6" y="13.4" width="3.8" height="1.8" rx="0.7" fill="' + accent + '"/>',
    '<circle cx="4.9" cy="11.0" r="1.2" fill="' + blue + '"/>',
    '<circle cx="4.9" cy="14.5" r="1.05" fill="' + accent + '"/>',
    "</svg>",
  ].join("");
}

function renderStudioWorkflowDiagramSVG(step, theme) {
  const isLight = theme === "light";
  const bg = isLight ? "#f8fafc" : "#0b101b";
  const card = isLight ? "#ffffff" : "#111827";
  const stroke = isLight ? "#cbd5e1" : "#24324a";
  const indigo = isLight ? "#4f46e5" : "#6366f1";
  const cyan = isLight ? "#0284c7" : "#38bdf8";
  const violet = isLight ? "#7c3aed" : "#a78bfa";
  const ok = isLight ? "#059669" : "#34d399";
  const muted = isLight ? "#64748b" : "#94a3b8";
  const frame = '<rect x="0.5" y="0.5" width="179" height="67" rx="8" fill="' + bg + '" stroke="' + stroke + '"/>';

  if (step === 1) {
    return [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 68" width="180" height="68" role="img" aria-label="Step 1 Choose or import blueprint">',
      frame,
      '<rect x="12" y="12" width="44" height="44" rx="6" fill="' + card + '" stroke="' + indigo + '"/>',
      '<rect x="18" y="20" width="32" height="5" rx="2" fill="' + indigo + '" fill-opacity="0.55"/>',
      '<rect x="18" y="30" width="26" height="5" rx="2" fill="' + cyan + '" fill-opacity="0.45"/>',
      '<rect x="18" y="40" width="29" height="5" rx="2" fill="' + violet + '" fill-opacity="0.45"/>',
      '<path d="M62 34 H80 M75 29 L81 34 L75 39" fill="none" stroke="' + cyan + '" stroke-width="1.8" stroke-linecap="round"/>',
      '<rect x="88" y="14" width="80" height="17" rx="5" fill="' + card + '" stroke="' + cyan + '"/>',
      '<circle cx="99" cy="22.5" r="3.2" fill="' + cyan + '"/>',
      '<rect x="108" y="20" width="48" height="4.5" rx="2" fill="' + muted + '" opacity="0.7"/>',
      '<rect x="88" y="37" width="80" height="17" rx="5" fill="' + card + '" stroke="' + ok + '"/>',
      '<circle cx="99" cy="45.5" r="3.2" fill="' + ok + '"/>',
      '<rect x="108" y="43" width="42" height="4.5" rx="2" fill="' + muted + '" opacity="0.65"/>',
      "</svg>",
    ].join("");
  }
  if (step === 2) {
    return [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 68" width="180" height="68" role="img" aria-label="Step 2 Add and reorder blocks">',
      frame,
      '<rect x="12" y="10" width="60" height="16" rx="8" fill="' + card + '" stroke="' + cyan + '"/>',
      '<text x="42" y="21" text-anchor="middle" font-size="8.5" font-weight="700" fill="' + cyan + '">+ Block Chip</text>',
      '<path d="M42 26 C42 40 60 40 76 40" fill="none" stroke="' + cyan + '" stroke-width="1.5" stroke-dasharray="3 2"/>',
      '<rect x="82" y="11" width="86" height="14" rx="4" fill="' + card + '" stroke="' + indigo + '"/>',
      '<text x="90" y="21" font-size="9" fill="' + muted + '">⠿ 1. Header</text>',
      '<rect x="82" y="28" width="86" height="14" rx="4" fill="' + card + '" stroke="' + cyan + '"/>',
      '<text x="90" y="38" font-size="9" fill="' + cyan + '">⠿ 2. Drop Here</text>',
      '<rect x="82" y="45" width="86" height="14" rx="4" fill="' + card + '" stroke="' + violet + '"/>',
      '<text x="90" y="55" font-size="9" fill="' + muted + '">⠿ 3. Notes</text>',
      "</svg>",
    ].join("");
  }
  if (step === 3) {
    return [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 68" width="180" height="68" role="img" aria-label="Step 3 Variables and live preview">',
      frame,
      '<rect x="12" y="14" width="68" height="16" rx="4" fill="' + card + '" stroke="' + indigo + '"/>',
      '<text x="46" y="25" text-anchor="middle" font-size="8.5" fill="' + indigo + '">{{topic}}</text>',
      '<rect x="12" y="36" width="68" height="16" rx="4" fill="' + card + '" stroke="' + violet + '"/>',
      '<text x="46" y="47" text-anchor="middle" font-size="8.5" fill="' + violet + '">{{terms}}</text>',
      '<path d="M84 34 H98 M93 29 L99 34 L93 39" fill="none" stroke="' + ok + '" stroke-width="1.8" stroke-linecap="round"/>',
      '<rect x="104" y="12" width="64" height="44" rx="5" fill="' + card + '" stroke="' + ok + '"/>',
      '<rect x="112" y="20" width="44" height="4" rx="2" fill="' + ok + '"/>',
      '<rect x="112" y="29" width="48" height="3.5" rx="1.5" fill="' + muted + '" opacity="0.7"/>',
      '<rect x="112" y="37" width="38" height="3.5" rx="1.5" fill="' + muted + '" opacity="0.6"/>',
      '<rect x="112" y="45" width="42" height="4" rx="2" fill="' + cyan + '" opacity="0.7"/>',
      "</svg>",
    ].join("");
  }
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 68" width="180" height="68" role="img" aria-label="Step 4 Load in Workbench and diff guard">',
    frame,
    '<rect x="12" y="18" width="66" height="32" rx="6" fill="' + indigo + '" fill-opacity="0.2" stroke="' + indigo + '"/>',
    '<text x="45" y="37" text-anchor="middle" font-size="8.5" font-weight="700" fill="' + indigo + '">Workbench</text>',
    '<path d="M82 34 H98 M93 29 L99 34 L93 39" fill="none" stroke="' + cyan + '" stroke-width="1.8" stroke-linecap="round"/>',
    '<rect x="104" y="12" width="64" height="44" rx="6" fill="' + card + '" stroke="' + ok + '"/>',
    '<rect x="111" y="20" width="50" height="7" rx="2" fill="' + ok + '" fill-opacity="0.24"/>',
    '<text x="115" y="26" font-size="7" fill="' + ok + '">+ Verified</text>',
    '<rect x="111" y="31" width="50" height="7" rx="2" fill="#f59e0b" fill-opacity="0.22"/>',
    '<text x="115" y="37" font-size="7" fill="#f59e0b">! Ghost Guard</text>',
    '<rect x="120" y="43" width="32" height="8" rx="3" fill="' + indigo + '"/>',
    '<text x="136" y="49.5" text-anchor="middle" font-size="6.5" font-weight="700" fill="#ffffff">Apply</text>',
    "</svg>",
  ].join("");
}

/**
 * 64x38 Emerald-Teal / Indigo Bento SVG logo for Organon Suite Doctor (F4).
 * Features a crisp vector Stethoscope inside the emerald diagnostic hub paired
 * with live telemetry and privacy-shield Bento tiles.
 */
function renderSuiteDoctorBentoSVG(theme) {
  const isLight = theme === "light";
  const bg = isLight ? "#f8fafc" : "#0b111c";
  const cell = isLight ? "#ffffff" : "#111a2b";
  const stroke = isLight ? "#cbd5e1" : "#1e3a4c";
  const emerald = isLight ? "#059669" : "#10b981";
  const teal = isLight ? "#0d9488" : "#2dd4bf";
  const violet = isLight ? "#6d28d9" : "#a78bfa";
  const muted = isLight ? "#64748b" : "#94a3b8";
  const uid = ++_svgUid;
  const gradId = "ao-doc-hub-" + (isLight ? "l" : "d") + "-" + uid;

  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 38" width="64" height="38" role="img" aria-label="Organon Suite Doctor logo">',
    '<defs><linearGradient id="' + gradId + '" x1="0" y1="0" x2="1" y2="1">',
    '<stop offset="0" stop-color="#059669"/><stop offset="0.58" stop-color="#0d9488"/><stop offset="1" stop-color="#4f46e5"/>',
    "</linearGradient></defs>",
    '<rect x="0.5" y="0.5" width="63" height="37" rx="8.5" fill="' + bg + '" stroke="' + stroke + '" stroke-width="1"/>',
    '<rect x="4" y="4" width="24" height="30" rx="6" fill="url(#' + gradId + ')"/>',
    // Crisp detailed Stethoscope emblem inside left diagnostic hub
    '<circle cx="9.6" cy="11.2" r="1.2" fill="#ffffff"/>',
    '<circle cx="16.4" cy="11.2" r="1.2" fill="#ffffff"/>',
    '<path d="M9.8 11.6 V16.0 A3.2 3.2 0 0 0 16.2 16.0 V11.6" fill="none" stroke="#ffffff" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>',
    '<path d="M13.0 19.2 V22.4 A4.2 4.2 0 0 0 21.4 22.4 V19.7" fill="none" stroke="#ffffff" stroke-opacity="0.96" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>',
    '<circle cx="21.4" cy="17.0" r="2.8" fill="#ffffff" fill-opacity="0.18" stroke="#ffffff" stroke-width="1.55"/>',
    '<circle cx="21.4" cy="17.0" r="1.05" fill="#a7f3d0"/>',
    // Glowing conduits
    '<path d="M28 13.5 C31 13.5 31 11 34 11 M28 24.5 C31 24.5 31 27 34 27" fill="none" stroke="' + teal + '" stroke-width="1.2" stroke-linecap="round" opacity="0.9"/>',
    '<circle cx="31" cy="19" r="1.25" fill="' + emerald + '"/>',
    // Top telemetry tile
    '<rect x="34" y="4.5" width="26" height="13" rx="3.5" fill="' + cell + '" stroke="' + emerald + '" stroke-opacity="0.62"/>',
    '<rect x="37.5" y="9.2" width="13.5" height="2.6" rx="1.3" fill="' + emerald + '" opacity="0.85"/>',
    '<circle cx="55.5" cy="10.5" r="2.1" fill="' + teal + '"/>',
    // Bottom privacy-scrubbed report tile
    '<rect x="34" y="20.5" width="26" height="13" rx="3.5" fill="' + cell + '" stroke="' + violet + '" stroke-opacity="0.58"/>',
    '<rect x="37.5" y="25.2" width="12" height="2.6" rx="1.3" fill="' + muted + '" opacity="0.78"/>',
    '<circle cx="55.5" cy="26.5" r="2.1" fill="' + violet + '"/>',
    "</svg>",
  ].join("");
}

/**
 * 180x68 4-step workflow Bento diagrams for the Organon Suite Doctor Help Dialog.
 */
function renderSuiteDoctorWorkflowDiagramSVG(step, theme) {
  const isLight = theme === "light";
  const bg = isLight ? "#f8fafc" : "#0b111c";
  const card = isLight ? "#ffffff" : "#111a2b";
  const stroke = isLight ? "#cbd5e1" : "#22334a";
  const emerald = isLight ? "#059669" : "#34d399";
  const teal = isLight ? "#0284c7" : "#38bdf8";
  const violet = isLight ? "#6d28d9" : "#a78bfa";
  const amber = isLight ? "#b45309" : "#fbbf24";
  const muted = isLight ? "#64748b" : "#94a3b8";
  const frame = '<rect x="0.5" y="0.5" width="179" height="67" rx="8" fill="' + bg + '" stroke="' + stroke + '"/>';

  if (step === 1) {
    return [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 68" width="180" height="68" role="img" aria-label="Step 1 Press F4 for offline or AI diagnostics">',
      frame,
      '<rect x="10" y="16" width="38" height="36" rx="7" fill="' + emerald + '" fill-opacity="0.18" stroke="' + emerald + '"/>',
      '<text x="29" y="38" text-anchor="middle" font-size="13" font-weight="800" fill="' + emerald + '">F4</text>',
      '<path d="M52 34 H68 M63 29 L69 34 L63 39" fill="none" stroke="' + teal + '" stroke-width="1.7" stroke-linecap="round"/>',
      '<rect x="74" y="10" width="96" height="21" rx="5" fill="' + card + '" stroke="' + emerald + '"/>',
      '<circle cx="83" cy="20.5" r="2.8" fill="' + emerald + '"/>',
      '<text x="90" y="23.2" font-size="7.3" font-weight="700" fill="' + emerald + '">$0.00 Offline Check</text>',
      '<rect x="74" y="37" width="96" height="21" rx="5" fill="' + card + '" stroke="' + violet + '"/>',
      '<circle cx="83" cy="47.5" r="2.8" fill="' + violet + '"/>',
      '<text x="90" y="50.2" font-size="7.3" font-weight="600" fill="' + muted + '">Optional AI Escalate</text>',
      "</svg>",
    ].join("");
  }
  if (step === 2) {
    return [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 68" width="180" height="68" role="img" aria-label="Step 2 Privacy Blur Veil and DSLR Snap Cart">',
      frame,
      '<rect x="10" y="12" width="66" height="44" rx="6" fill="' + card + '" stroke="' + teal + '"/>',
      '<rect x="16" y="19" width="36" height="5" rx="2.5" fill="' + muted + '" opacity="0.28"/>',
      '<rect x="16" y="28" width="50" height="5" rx="2.5" fill="' + muted + '" opacity="0.22"/>',
      '<rect x="16" y="37" width="42" height="5" rx="2.5" fill="' + muted + '" opacity="0.22"/>',
      '<rect x="44" y="45" width="26" height="8" rx="4" fill="' + emerald + '" fill-opacity="0.22" stroke="' + emerald + '"/>',
      '<text x="57" y="51" text-anchor="middle" font-size="6.2" font-weight="700" fill="' + emerald + '">VEIL</text>',
      '<path d="M80 34 H96 M91 29 L97 34 L91 39" fill="none" stroke="' + emerald + '" stroke-width="1.7" stroke-linecap="round"/>',
      '<rect x="102" y="12" width="68" height="20" rx="5" fill="' + card + '" stroke="' + emerald + '"/>',
      '<text x="110" y="25" font-size="8" font-weight="700" fill="' + emerald + '">#1 01_step.png</text>',
      '<rect x="102" y="36" width="68" height="20" rx="5" fill="' + card + '" stroke="' + teal + '"/>',
      '<text x="110" y="49" font-size="8" font-weight="600" fill="' + teal + '">#2 02_step.png</text>',
      "</svg>",
    ].join("");
  }
  if (step === 3) {
    return [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 68" width="180" height="68" role="img" aria-label="Step 3 Interactive Blackout Redaction Brush">',
      frame,
      '<rect x="14" y="10" width="96" height="48" rx="6" fill="' + card + '" stroke="' + emerald + '"/>',
      '<rect x="22" y="17" width="52" height="6" rx="2" fill="' + muted + '" opacity="0.45"/>',
      '<rect x="22" y="27" width="76" height="11" rx="2.5" fill="#090b10" stroke="' + emerald + '" stroke-width="1.2"/>',
      '<text x="60" y="35" text-anchor="middle" font-size="7" font-weight="700" fill="' + emerald + '">REDACTED</text>',
      '<rect x="22" y="43" width="44" height="5" rx="2" fill="' + muted + '" opacity="0.4"/>',
      '<rect x="118" y="14" width="52" height="16" rx="5" fill="' + card + '" stroke="' + amber + '"/>',
      '<text x="144" y="25" text-anchor="middle" font-size="7.5" font-weight="700" fill="' + amber + '">Drag Bars</text>',
      '<rect x="118" y="36" width="52" height="16" rx="5" fill="' + card + '" stroke="' + emerald + '"/>',
      '<text x="144" y="47" text-anchor="middle" font-size="7.5" font-weight="700" fill="' + emerald + '">100% Local</text>',
      "</svg>",
    ].join("");
  }
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 68" width="180" height="68" role="img" aria-label="Step 4 Zero-Login 3-Mode GitHub Reporter">',
    frame,
    '<rect x="10" y="11" width="58" height="13" rx="6.5" fill="' + emerald + '" fill-opacity="0.2" stroke="' + emerald + '"/>',
    '<text x="39" y="20" text-anchor="middle" font-size="7.2" font-weight="700" fill="' + emerald + '">Bug Report</text>',
    '<rect x="10" y="28" width="58" height="13" rx="6.5" fill="' + violet + '" fill-opacity="0.18" stroke="' + violet + '"/>',
    '<text x="39" y="37" text-anchor="middle" font-size="7.2" font-weight="700" fill="' + violet + '">Feature Req</text>',
    '<rect x="10" y="45" width="58" height="13" rx="6.5" fill="' + teal + '" fill-opacity="0.18" stroke="' + teal + '"/>',
    '<text x="39" y="54" text-anchor="middle" font-size="7.2" font-weight="700" fill="' + teal + '">Suggestion</text>',
    '<path d="M72 34 H88 M83 29 L89 34 L83 39" fill="none" stroke="' + violet + '" stroke-width="1.7" stroke-linecap="round"/>',
    '<rect x="94" y="12" width="76" height="44" rx="6" fill="' + card + '" stroke="' + violet + '"/>',
    '<text x="132" y="26" text-anchor="middle" font-size="8" font-weight="700" fill="' + violet + '">18-Repo Route</text>',
    '<text x="132" y="38" text-anchor="middle" font-size="7" fill="' + emerald + '">Scrubbed ✓</text>',
    '<rect x="108" y="43" width="48" height="9" rx="4" fill="' + emerald + '"/>',
    '<text x="132" y="49.5" text-anchor="middle" font-size="6.5" font-weight="700" fill="#ffffff">GitHub ↗</text>',
    "</svg>",
  ].join("");
}

module.exports = {
  getUiTheme,
  mountSvg,
  setObsTip,
  renderOrganonLogoBentoSVG,
  renderOrganonBannerSVG,
  renderSuiteDoctorBentoSVG,
  renderSuiteDoctorWorkflowDiagramSVG,
  renderBlueprintIconSVG,
  renderStudioWorkflowDiagramSVG,
  renderAporiaAtelierEmblemSVG,
};
