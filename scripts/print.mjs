#!/usr/bin/env node
// Renders Tomte letters from letters/*.md as A6 cards (4 per A4 sheet).
// Always writes an HTML file to print/ and – if Chrome/Chromium/Edge/Brave is
// found – a PDF as well. No npm dependencies.
//
// Usage:
//   node scripts/print.mjs letters/2026-11-29_move-in.md [more.md ...]
//   node scripts/print.mjs --date 2026-12-01     # all letters with this date
//   node scripts/print.mjs --all                 # all letters
//   Options: --no-pdf   --name <filename>   --copies <n>
//
// Custom browser path: CHROME_PATH=/path/to/browser node scripts/print.mjs ...

import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LETTERS_DIR = path.join(ROOT, "letters");
const OUTPUT_DIR = path.join(ROOT, "print");
const CARD_BREAK = /<!--\s*new-card\s*-->/i;
const PLACEHOLDER = /\[\[([^\]]+)\]\]/g;
const MAX_FONT_PT = 15;
const MIN_FONT_PT = 8;
const SMALL_FONT_WARNING_PT = 10;

// ---------- Arguments ----------
function parseArgs(argv) {
  const opts = { files: [], date: null, all: false, pdf: true, name: null, copies: 1, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--date") opts.date = argv[++i];
    else if (a === "--all") opts.all = true;
    else if (a === "--no-pdf") opts.pdf = false;
    else if (a === "--name") opts.name = argv[++i];
    else if (a === "--copies") opts.copies = Math.max(1, parseInt(argv[++i], 10) || 1);
    else if (a === "-h" || a === "--help") opts.help = true;
    else if (a.startsWith("--")) throw new Error(`Unknown option: ${a}`);
    else opts.files.push(a);
  }
  return opts;
}

const HELP = `Tomte print – render letters as A6 cards (4 per A4 sheet)

  node scripts/print.mjs <letter.md> [more.md ...]
  node scripts/print.mjs --date 2026-12-01
  node scripts/print.mjs --all

Options:
  --no-pdf        only write HTML (open in a browser and print)
  --name <name>   output file name (without extension)
  --copies <n>    print every card n times
`;

// ---------- Front matter + Markdown ----------
function parseFrontMatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([\w-]+)\s*:\s*(.*?)\s*(#.*)?$/);
    if (kv) meta[kv[1]] = kv[2].replace(/^["']|["']$/g, "").trim();
  }
  return { meta, body: text.slice(m[0].length) };
}

function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function inline(s) {
  let out = escapeHtml(s);
  out = out.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1<em>$2</em>");
  out = out.replace(/(^|\W)_(?!\s)(.+?)_(?=\W|$)/g, "$1<em>$2</em>");
  out = out.replace(PLACEHOLDER, '<mark class="placeholder">[[$1]]</mark>');
  return out;
}

// Splits paragraphs further where text lines and list lines alternate,
// so "Your mission:\n- a\n- b" works without a blank line.
function splitBlocks(md) {
  const result = [];
  const kind = (l) => (/^\s*[-*]\s+/.test(l) ? "ul" : /^\s*\d+[.)]\s+/.test(l) ? "ol" : "text");
  for (const raw of md.split(/\r?\n\s*\r?\n/)) {
    let current = [];
    let currentKind = null;
    for (const line of raw.trim().split(/\r?\n/)) {
      const k = kind(line);
      if (current.length && k !== currentKind) {
        result.push(current.join("\n"));
        current = [];
      }
      current.push(line);
      currentKind = k;
    }
    if (current.length) result.push(current.join("\n"));
  }
  return result;
}

// Supported: # headings, paragraphs (a single line break stays a line break),
// lists (- / * / 1.), **bold**, *italic*, --- (rule), > quote,
// lines starting with "~" are right-aligned (e.g. signature).
function markdownToHtml(md) {
  const blocks = splitBlocks(md.replace(/<!--[\s\S]*?-->/g, "").trim());
  const html = [];
  for (const raw of blocks) {
    const block = raw.trim();
    if (!block) continue;
    const lines = block.split(/\r?\n/);
    const h = block.match(/^(#{1,3})\s+(.*)$/);
    if (h && lines.length === 1) {
      html.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
    } else if (/^(-{3,}|\*{3,})$/.test(block)) {
      html.push("<hr>");
    } else if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
      html.push("<ul>" + lines.map((l) => `<li>${inline(l.replace(/^\s*[-*]\s+/, ""))}</li>`).join("") + "</ul>");
    } else if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) {
      html.push("<ol>" + lines.map((l) => `<li>${inline(l.replace(/^\s*\d+[.)]\s+/, ""))}</li>`).join("") + "</ol>");
    } else if (lines.every((l) => /^>\s?/.test(l))) {
      html.push("<blockquote>" + lines.map((l) => inline(l.replace(/^>\s?/, ""))).join("<br>") + "</blockquote>");
    } else if (lines.every((l) => /^~\s?/.test(l))) {
      html.push('<p class="right">' + lines.map((l) => inline(l.replace(/^~\s?/, ""))).join("<br>") + "</p>");
    } else {
      html.push("<p>" + lines.map((l) => inline(l)).join("<br>") + "</p>");
    }
  }
  return html.join("\n");
}

// ---------- Collect letters ----------
function allLetters() {
  if (!fs.existsSync(LETTERS_DIR)) return [];
  return fs
    .readdirSync(LETTERS_DIR)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((f) => path.join(LETTERS_DIR, f));
}

function loadLetter(file) {
  const text = fs.readFileSync(file, "utf8");
  const { meta, body } = parseFrontMatter(text);
  const parts = body.split(CARD_BREAK).map((t) => t.trim()).filter(Boolean);
  const placeholders = [...body.matchAll(PLACEHOLDER)].map((m) => m[1]);
  return { file, meta, cards: parts.map(markdownToHtml), placeholders };
}

// ---------- HTML page ----------
// Card themes by front matter `type`:
//   letter, task → red/white candy-cane frame
//   note         → green/white candy-cane frame
//   sign         → yellow/black construction-tape frame
//   secret       → navy/gold frame with a "GEHEIM" stamp
const THEMES = { letter: "letter", task: "letter", note: "note", sign: "sign", secret: "secret" };

// Inline SVG decorations (generic gnome, holly, footprints, stars).
const SVG_GNOME = `<svg class="gnome" viewBox="0 0 44 44" aria-hidden="true">
  <circle cx="22" cy="22" r="21" fill="#fffaf0"/>
  <path d="M10 29 Q22 50 34 29 Q28 34 22 33 Q16 34 10 29Z" fill="#fff" stroke="#c8c8c8" stroke-width="0.8"/>
  <path d="M9 28 C13 17 17 7 28 4 C26 11 31 19 35 28Z" fill="var(--accent)"/>
  <circle cx="28.5" cy="4.5" r="3.2" fill="#fff" stroke="#ddd" stroke-width="0.6"/>
  <rect x="7.5" y="26" width="29" height="5.2" rx="2.6" fill="#fff" stroke="#ddd" stroke-width="0.6"/>
  <circle cx="22" cy="33.5" r="3.4" fill="#f0a98f"/>
</svg>`;

const HOLLY_LEAF = "M0 0 Q3 -5 6 -4 Q8 -8 12 -6 Q15 -9 18 -6 Q21 -7 25 0 Q21 7 18 6 Q15 9 12 6 Q8 8 6 4 Q3 5 0 0Z";
const SVG_HOLLY = `<svg class="holly" viewBox="0 0 44 44" aria-hidden="true">
  <g transform="translate(22 22)">
    <path d="${HOLLY_LEAF}" transform="rotate(-150)" fill="#2e7d32"/>
    <path d="M0 0 L24 0" transform="rotate(-150)" stroke="#1b5e20" stroke-width="0.8"/>
    <path d="${HOLLY_LEAF}" transform="rotate(-20)" fill="#388e3c"/>
    <path d="M0 0 L24 0" transform="rotate(-20)" stroke="#1b5e20" stroke-width="0.8"/>
    <circle cx="-2" cy="2" r="3.6" fill="#c62828"/><circle cx="3.5" cy="1" r="3.6" fill="#d32f2f"/><circle cx="0.8" cy="-3.5" r="3.6" fill="#b71c1c"/>
    <circle cx="-3" cy="1" r="1" fill="#fff" opacity=".7"/><circle cx="2.5" cy="0" r="1" fill="#fff" opacity=".7"/><circle cx="0" cy="-4.5" r="1" fill="#fff" opacity=".7"/>
  </g>
</svg>`;

const SVG_FOOTPRINTS = `<svg class="footprints" viewBox="0 0 60 16" aria-hidden="true">
  <g fill="#b08968" opacity=".55">
    <ellipse cx="5" cy="11" rx="2.2" ry="3.2" transform="rotate(70 5 11)"/>
    <ellipse cx="16" cy="6" rx="2.2" ry="3.2" transform="rotate(70 16 6)"/>
    <ellipse cx="27" cy="11" rx="2.2" ry="3.2" transform="rotate(70 27 11)"/>
    <ellipse cx="38" cy="6" rx="2.2" ry="3.2" transform="rotate(70 38 6)"/>
    <ellipse cx="49" cy="11" rx="2.2" ry="3.2" transform="rotate(70 49 11)"/>
  </g>
</svg>`;

const SVG_STAMP = `<div class="stamp" aria-hidden="true">GEHEIM</div>`;

// Light snowflake pattern for the paper background.
const SNOW_TILE = `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="90" viewBox="0 0 90 90">
  <g stroke="#9cc3e4" stroke-width="1.2" stroke-linecap="round" fill="none" opacity=".45">
    <g transform="translate(20 22)"><path d="M0-7V7M-6-3.5L6 3.5M-6 3.5L6-3.5"/></g>
    <g transform="translate(66 60) scale(.7)"><path d="M0-7V7M-6-3.5L6 3.5M-6 3.5L6-3.5"/></g>
    <g transform="translate(70 14) scale(.45)"><path d="M0-7V7M-6-3.5L6 3.5M-6 3.5L6-3.5"/></g>
  </g>
  <g fill="#e9c46a" opacity=".5"><circle cx="40" cy="74" r="1.3"/><circle cx="52" cy="34" r="1"/><circle cx="12" cy="56" r="1"/></g>
</svg>`;
const SNOW_URL = `url("data:image/svg+xml,${encodeURIComponent(SNOW_TILE)}")`;

const CSS = `
@page { size: A4 portrait; margin: 0; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { margin: 0; padding: 0; }
body { background: #2f4f3a; font-family: "Chalkboard SE", "Comic Sans MS", "Comic Neue", "Segoe Print", sans-serif; color: #2b2b2b; }
.sheet { width: 210mm; height: 297mm; margin: 8mm auto; background: #fff; display: grid;
  grid-template-columns: 105mm 105mm; grid-template-rows: 148.5mm 148.5mm; position: relative; page-break-after: always; break-after: page; overflow: hidden; }
.sheet:last-child { page-break-after: auto; break-after: auto; }
.sheet::before, .sheet::after { content: ""; position: absolute; border: 0 dashed #c4c4c4; }
.sheet::before { left: 105mm; top: 0; bottom: 0; border-left-width: 0.3mm; }
.sheet::after { top: 148.5mm; left: 0; right: 0; border-top-width: 0.3mm; }
.scissors { position: absolute; top: 146.3mm; left: 2mm; font-size: 9pt; color: #aaa; line-height: 1; font-family: sans-serif; }

/* Card + themes */
.card { padding: 7mm 6mm 6mm; position: relative; --accent: #c62828; --stripe-a: #c62828; --stripe-b: #fff; --ink: #b71c1c; }
.card.theme-note { --accent: #c62828; --stripe-a: #2e7d32; --stripe-b: #fff; --ink: #1b5e20; }
.card.theme-sign { --accent: #c62828; --stripe-a: #f4c430; --stripe-b: #2b2b2b; --ink: #2b2b2b; }
.card.theme-secret { --accent: #1d3557; --stripe-a: #1d3557; --stripe-b: #e9c46a; --ink: #1d3557; }
.frame { height: 100%; border-radius: 5mm; padding: 2.2mm; position: relative;
  background: repeating-linear-gradient(45deg, var(--stripe-a) 0 2.6mm, var(--stripe-b) 2.6mm 5.2mm);
  box-shadow: 0 0 0 0.3mm rgba(0,0,0,.08); }
.paper { height: 100%; border-radius: 3.2mm; background-color: #fffaf0; background-image: ${SNOW_URL}; background-size: 24mm 24mm;
  padding: 10.5mm 6mm 6.5mm; display: flex; flex-direction: column; position: relative; }
.theme-secret .paper { background-color: #fdf6e3; }

/* Decorations */
.gnome { position: absolute; width: 17mm; height: 17mm; top: -8.5mm; left: 50%; transform: translateX(-50%); }
.holly { position: absolute; width: 13mm; height: 13mm; }
.holly.left { top: -5.5mm; left: -5.5mm; }
.holly.right { top: -5.5mm; right: -5.5mm; transform: scaleX(-1); }
.footprints { position: absolute; width: 17mm; height: 4.5mm; bottom: 1.6mm; left: 4mm; }
.stamp { position: absolute; bottom: 4mm; left: 3.5mm; transform: rotate(-14deg); border: 0.6mm solid #c62828; color: #c62828;
  font: 700 8pt/1 "Courier New", monospace; letter-spacing: 0.8mm; padding: 1mm 1.6mm; border-radius: 1mm; opacity: .8; }

/* Text */
.content { flex: 1; overflow: hidden; font-size: ${MAX_FONT_PT}pt; line-height: 1.35; }
.content h1, .content h2, .content h3 { font-family: "Marker Felt", "Chalkboard SE", "Comic Sans MS", sans-serif; margin: 0 0 0.45em; color: var(--ink); line-height: 1.15; }
.content h1 { font-size: 1.4em; } .content h2 { font-size: 1.2em; } .content h3 { font-size: 1.05em; }
.content p, .content ul, .content ol, .content blockquote { margin: 0 0 0.6em; }
.content strong { color: var(--ink); }
.content ul { padding-left: 1.2em; list-style: none; }
.content ul li { position: relative; }
.content ul li::before { content: "★"; position: absolute; left: -1.15em; color: #e0a800; font-size: 0.85em; top: 0.1em; }
.content ol { padding-left: 1.4em; }
.content ol li::marker { color: var(--ink); font-weight: bold; }
.content blockquote { border-left: 1mm solid #e9c46a; padding-left: 2.5mm; }
.content .right { text-align: right; font-family: "Marker Felt", "Chalkboard SE", "Comic Sans MS", sans-serif; color: var(--ink); font-size: 1.15em; }
.content.center { text-align: center; }
.content hr { border: 0; height: 1.2em; margin: 0.3em 0; background: none; text-align: center; }
.content hr::after { content: "❄ ✦ ❄"; color: #9cc3e4; font-size: 0.9em; letter-spacing: 0.5em; }
.footer { font-size: 7pt; color: #b99; text-align: right; margin-top: 1mm; font-family: sans-serif; }
mark.placeholder { background: #ffe066; }
.overflow .paper { outline: 1.5mm solid #e00; }
@media print {
  body { background: #fff; }
  .sheet { margin: 0; }
  .overflow .paper { outline: none; }
  mark.placeholder { background: none; }
}
`;

// Shrinks each card's font until the text fits (down to MIN_FONT_PT).
const FIT_JS = `
(function () {
  function fits(el) { return el.scrollHeight <= el.clientHeight + 1; }
  document.querySelectorAll('.card .content').forEach(function (el) {
    var size = ${MAX_FONT_PT};
    el.style.fontSize = size + 'pt';
    while (!fits(el) && size > ${MIN_FONT_PT}) { size -= 0.25; el.style.fontSize = size + 'pt'; }
    el.dataset.fontSize = String(size);
    if (!fits(el)) el.closest('.card').classList.add('overflow');
  });
  document.body.dataset.done = '1';
})();
`;

function renderCard(c) {
  if (!c) return `<div class="card empty"></div>`;
  const theme = THEMES[c.type] || "letter";
  const decorations =
    SVG_GNOME +
    (theme === "letter" || theme === "note" ? `<span class="holly-wrap">${SVG_HOLLY.replace('class="holly"', 'class="holly left"')}${SVG_HOLLY.replace('class="holly"', 'class="holly right"')}</span>` : "") +
    (theme === "secret" ? SVG_STAMP : SVG_FOOTPRINTS);
  return (
    `<div class="card theme-${theme}" data-source="${escapeHtml(c.source)}"><div class="frame"><div class="paper">` +
    decorations +
    `<div class="content${c.center ? " center" : ""}">${c.html}</div>` +
    (c.footer ? `<div class="footer">${escapeHtml(c.footer)}</div>` : "") +
    `</div></div></div>`
  );
}

function buildHtml(cards, title) {
  const sheets = [];
  for (let i = 0; i < cards.length; i += 4) {
    const group = cards.slice(i, i + 4);
    while (group.length < 4) group.push(null);
    sheets.push(`<section class="sheet"><span class="scissors">✂</span>${group.map(renderCard).join("")}</section>`);
  }
  return `<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>${CSS}</style></head>
<body>
${sheets.join("\n")}
<script>${FIT_JS}</script>
</body></html>`;
}

// ---------- Browser for PDF ----------
function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  for (const cmd of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge"]) {
    const r = spawnSync("which", [cmd], { encoding: "utf8" });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  }
  return null;
}

const BROWSER_ARGS = ["--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars", "--virtual-time-budget=3000"];

function renderPdf(browser, htmlPath, pdfPath) {
  execFileSync(browser, [...BROWSER_ARGS, "--no-pdf-header-footer", `--print-to-pdf=${pdfPath}`, pathToFileURL(htmlPath).href], {
    stdio: "ignore",
    timeout: 60000,
  });
}

function checkFit(browser, htmlPath) {
  const dom = execFileSync(browser, [...BROWSER_ARGS, "--dump-dom", pathToFileURL(htmlPath).href], {
    encoding: "utf8",
    timeout: 60000,
    stdio: ["ignore", "pipe", "ignore"],
  });
  const overflowing = [...dom.matchAll(/<div class="card [^"]*\boverflow\b[^"]*" data-source="([^"]+)"/g)].map((m) => m[1]);
  const small = [...dom.matchAll(/data-source="([^"]+)"[\s\S]*?data-font-size="([\d.]+)"/g)]
    .filter((m) => parseFloat(m[2]) < SMALL_FONT_WARNING_PT)
    .map((m) => `${m[1]} (${m[2]}pt)`);
  return { overflowing, small };
}

// ---------- Main ----------
function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) return console.log(HELP);

  let files = opts.files.map((f) => path.resolve(f));
  if (opts.all) files = allLetters();
  if (opts.date) {
    files = files.concat(allLetters().filter((f) => loadLetter(f).meta.date === opts.date));
  }
  files = [...new Set(files)];
  if (!files.length) {
    console.error(opts.date ? `No letters found with date: ${opts.date}` : HELP);
    process.exit(1);
  }

  const cards = [];
  for (const file of files) {
    if (!fs.existsSync(file)) {
      console.error(`File not found: ${file}`);
      process.exit(1);
    }
    const letter = loadLetter(file);
    if (letter.placeholders.length) {
      console.warn(`⚠  ${path.basename(file)}: fill in → ${letter.placeholders.map((p) => `[[${p}]]`).join(", ")}`);
    }
    const center = /^center$/i.test(letter.meta.align || "");
    letter.cards.forEach((html, i) => {
      const footer = letter.cards.length > 1 ? `${i + 1}/${letter.cards.length}` : "";
      const type = (letter.meta.type || "letter").toLowerCase();
      for (let k = 0; k < opts.copies; k++) cards.push({ html, footer, center, type, source: path.basename(file) });
    });
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const name =
    opts.name ||
    (opts.all ? "all-letters" : opts.date ? `letters_${opts.date}` : files.length === 1 ? path.basename(files[0], ".md") : `letters_${files.length}`);
  const htmlPath = path.join(OUTPUT_DIR, `${name}.html`);
  fs.writeFileSync(htmlPath, buildHtml(cards, `Tomte – ${name}`));
  console.log(`✓ HTML: ${path.relative(process.cwd(), htmlPath)}  (${cards.length} card(s), ${Math.ceil(cards.length / 4)} A4 sheet(s))`);

  if (!opts.pdf) return;
  const browser = findBrowser();
  if (!browser) {
    console.log("ℹ  No Chrome/Chromium/Edge/Brave found – open the HTML in a browser and print it (A4, margins: none, scale 100%).");
    return;
  }
  const pdfPath = path.join(OUTPUT_DIR, `${name}.pdf`);
  try {
    renderPdf(browser, htmlPath, pdfPath);
    console.log(`✓ PDF:  ${path.relative(process.cwd(), pdfPath)}`);
    const { overflowing, small } = checkFit(browser, htmlPath);
    if (overflowing.length) console.warn(`✗ Text does not fit on the card (shorten it or add <!-- new-card -->): ${overflowing.join(", ")}`);
    if (small.length) console.warn(`⚠  Font was shrunk a lot: ${small.join(", ")}`);
  } catch (e) {
    console.warn(`⚠  Could not create PDF (${e.message.split("\n")[0]}). The HTML file can be printed from a browser.`);
  }
}

main();
