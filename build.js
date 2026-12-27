/*
  build.js — Qwirkle Score Tracker build script

  Combines the separate source files (index.html, styles.css,
  game.js, ui.js) into a self-contained docs/index.html.
  Audio is embedded in ui.js as base64, so no external files
  are needed for browser or GitHub Pages hosting.

  The output goes to docs/ (not dist/) so GitHub Pages can serve
  it directly — just set Pages source to "main" branch, "/docs" folder.

  Usage:   node build.js
  Output:  docs/index.html

  No dependencies required — uses only Node.js built-ins.
*/

const fs = require('fs');
const path = require('path');

const SRC = __dirname;
const DIST = path.join(SRC, 'docs');

// Read source files
const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf-8');
const css = fs.readFileSync(path.join(SRC, 'styles.css'), 'utf-8');
const gameJs = fs.readFileSync(path.join(SRC, 'game.js'), 'utf-8');
const uiJs = fs.readFileSync(path.join(SRC, 'ui.js'), 'utf-8');
// Inline CSS: replace <link rel="stylesheet" href="styles.css">
let output = html.replace(
  /<link\s+rel="stylesheet"\s+href="styles\.css"\s*\/?>/,
  `<style>\n${css}\n</style>`
);

// Inline JS: replace both <script src="..."> tags with inline blocks
output = output.replace(
  /<!-- Scripts:.*?-->\s*<script src="game\.js"><\/script>\s*<script src="ui\.js"><\/script>/s,
  `<script>\n// ===== game.js =====\n${gameJs}\n\n// ===== ui.js =====\n${uiJs}\n</script>`
);

// Ensure dist/ exists
if (!fs.existsSync(DIST)) {
  fs.mkdirSync(DIST);
}

// Write the combined file
const outPath = path.join(DIST, 'index.html');
fs.writeFileSync(outPath, output, 'utf-8');

const sizeKB = (Buffer.byteLength(output, 'utf-8') / 1024).toFixed(1);
console.log(`Built docs/index.html (${sizeKB} KB)`);
