// Copies the web build (../v2) into ./game for packaging, leaving out tests, docs and the service worker cache list.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, '..', 'v2'); const dst = path.join(here, 'game');
const SKIP = new Set(['tests', 'docs', 'node_modules', 'package.json']);
fs.rmSync(dst, { recursive: true, force: true });
let n = 0;
(function copy(a, b) {
  fs.mkdirSync(b, { recursive: true });
  for (const f of fs.readdirSync(a)) {
    if (SKIP.has(f) && a === src) continue;
    if (f.startsWith('.')) continue;
    const pa = path.join(a, f), pb = path.join(b, f);
    if (fs.statSync(pa).isDirectory()) copy(pa, pb); else { fs.copyFileSync(pa, pb); n++; }
  }
})(src, dst);
console.log(`game/: ${n} dosya kopyalandı`);
