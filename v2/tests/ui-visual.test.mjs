// Visual gate (UI): runs tests/ui-visual-check.mjs on phone 390, landscape 844 and desktop 1440 in the dark theme over
// every route and fails on any hard finding (page or main horizontal overflow, broken image, font error, raw value on
// screen, page error). Skipped when Playwright is not installed. Takes several minutes; UI_VISUAL=0 skips it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const hasPlaywright = (() => {
  const req = createRequire(import.meta.url);
  try { req.resolve('playwright'); return true; } catch { /* global */ }
  try { createRequire(join(execSync('npm root -g').toString().trim(), 'x.js')).resolve('playwright'); return true; } catch { return false; }
})();

test('visual check: no hard findings at 390, 844 landscape and 1440 (dark)', { skip: !hasPlaywright || process.env.UI_VISUAL === '0', timeout: 45 * 60 * 1000 }, () => {
  // Arrange
  const out = mkdtempSync(join(tmpdir(), 'mj2-visual-'));
  // Act
  const r = spawnSync(process.execPath, [join(here, 'ui-visual-check.mjs'), '--serve', join(here, '..'), '--vp', 'phone390,land844,desk1440', '--themes', 'dark', '--no-shots', '--out', out], { encoding: 'utf8', maxBuffer: 64 << 20 });
  let summary = ''; try { summary = readFileSync(join(out, 'summary.txt'), 'utf8'); } catch { /* crashed before writing */ }
  // Assert
  assert.equal(r.status, 0, `visual check failed (exit ${r.status}):\n${summary.split('\n').filter((l) => l.startsWith('HARD') || l.startsWith('checks')).join('\n') || r.stderr.slice(-2000)}`);
});
