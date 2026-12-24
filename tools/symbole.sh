#!/usr/bin/env bash
# Rendert die PNG-Symbole aus docs/symbole/symbol.svg mit Microsoft Edge (Git Bash).
set -e
cd "$(dirname "$0")/.."; T="$(cygpath -m "$(mktemp -d)")"
E="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
node - "$T" <<'JS'
const fs = require('fs'), T = process.argv[2] + '/', svg = fs.readFileSync('docs/symbole/symbol.svg', 'utf8');
const seite = (n, s) => fs.writeFileSync(T + n, `<!doctype html><style>*{margin:0}html,body{background:transparent;overflow:hidden}svg{display:block;width:100vw;height:100vw}</style>${s}`);
seite('rund.html', svg);
seite('voll.html', svg.replace('rx="112" ', ''));
const innen = svg.replace(/^.*?<rect[^>]*\/>/s, '').replace('</svg>', '');
seite('maske.html', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#0a7146"/><g transform="translate(256 256) scale(.78) translate(-256 -260)">${innen}</g></svg>`);
JS
bild() { "$E" --headless=new --disable-gpu --hide-scrollbars --default-background-color=00000000 --user-data-dir="$T/edge" --window-size=$2,$2 --screenshot="$T/$3" "file:///$T/$1" >/dev/null 2>&1; cp "$T/$3" "docs/symbole/$3"; }
bild rund.html 512 symbol-512.png; bild rund.html 192 symbol-192.png; bild voll.html 180 symbol-180.png; bild maske.html 512 symbol-maskable-512.png
