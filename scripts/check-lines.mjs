#!/usr/bin/env node
// Fails when a source file reaches 250 lines. With --hook it prints only on
// violations and always exits 0, so it is safe as a Kiro hook command.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const LIMIT = 250;
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCAN = ['packages', 'apps', 'scripts'];
const SKIP = new Set(['node_modules', 'dist', 'coverage', '.turbo']);
const EXT = /\.(ts|tsx|mts|mjs|js|css|html)$/;
const hookMode = process.argv.includes('--hook');

function walk(dir, out) {
  let entries = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    const info = statSync(path);
    if (info.isDirectory()) walk(path, out);
    else if (EXT.test(name)) out.push(path);
  }
  return out;
}

const offenders = [];
for (const top of SCAN) {
  for (const file of walk(join(ROOT, top), [])) {
    const lines = readFileSync(file, 'utf8').split('\n').length;
    if (lines >= LIMIT) offenders.push(`${relative(ROOT, file)}: ${lines} lines`);
  }
}

if (offenders.length > 0) {
  console.log(`Files at or over ${LIMIT} lines (split them):\n${offenders.join('\n')}`);
}
process.exit(hookMode || offenders.length === 0 ? 0 : 1);
