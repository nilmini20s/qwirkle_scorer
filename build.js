/*
  build.js — Qwirkle Score Tracker build script

  Combines the separate source files (index.html, styles.css,
  game.js, ui.js) into a single self-contained dist/index.html
  that can be opened directly in any browser or hosted anywhere.

  Usage:   node build.js
  Output:  dist/index.html

  No dependencies required — uses only Node.js built-ins.
*/

const fs = require('fs');
const path = require('path');

const SRC = __dirname;
const DIST = path.join(SRC, 'dist');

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
console.log(`Built dist/index.html (${sizeKB} KB)`);
