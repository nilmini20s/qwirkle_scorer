/*
  build.js — Qwirkle Score Tracker build script

  Combines the separate source files (index.html, styles.css,
  game.js, ui.js) into a self-contained docs/index.html.

  Audio base64 data lives in sounds/*.b64.txt to keep ui.js small
  and readable. This script injects the data URIs at build time
  via placeholder markers (__SOUND_SUBMITTURNSOUND__, etc.).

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
const SOUNDS = path.join(SRC, 'sounds');

// Read source files
const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf-8');
const css = fs.readFileSync(path.join(SRC, 'styles.css'), 'utf-8');
const gameJs = fs.readFileSync(path.join(SRC, 'game.js'), 'utf-8');
let uiJs = fs.readFileSync(path.join(SRC, 'ui.js'), 'utf-8');

// Inject sound data URIs into ui.js placeholders
const soundFiles = {
  '__SOUND_SUBMITTURNSOUND__': 'submitTurnSound.b64.txt',
  '__SOUND_QWIRKLESOUND__': 'qwirkleSound.b64.txt',
  '__SOUND_VICTORYSOUND__': 'victorySound.b64.txt',
};

for (const [placeholder, filename] of Object.entries(soundFiles)) {
  const b64 = fs.readFileSync(path.join(SOUNDS, filename), 'utf-8').trim();
  uiJs = uiJs.replace(placeholder, `data:audio/mp3;base64,${b64}`);
}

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
