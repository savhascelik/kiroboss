// Stages only the shipped files into dist/vsix-stage/ with a shipping manifest, then packs the stage with vsce.
// Runs no build itself: the root `pnpm package` script builds first.
import { createVSIX } from '@vscode/vsce';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ext = fileURLToPath(new URL('..', import.meta.url));
const repo = resolve(ext, '../..');
const stage = resolve(ext, 'dist/vsix-stage');
const workspaceManifest = JSON.parse(readFileSync(resolve(ext, 'package.json'), 'utf8'));

const NAME = 'kiro-boss';
const REPOSITORY = 'https://github.com/savhascelik/kiro-boss.git';
const TEXT_FILES = new Set(['.json', '.md', '.cjs', '.js', '.mjs', '.css', '.svg', '']);

/** [source, path inside the stage] */
const SHIPPED = [
  ...['extension.cjs', 'webview.js', 'webview.css', 'recorder.mjs'].map((f) => [resolve(ext, 'dist', f), `dist/${f}`]),
  ...readdirSync(resolve(ext, 'media')).map((f) => [resolve(ext, 'media', f), `media/${f}`]),
  [resolve(ext, 'README.md'), 'README.md'],
  [resolve(repo, 'LICENSE'), 'LICENSE'],
  [resolve(repo, 'THIRD_PARTY_NOTICES.md'), 'THIRD_PARTY_NOTICES.md'],
];

function shippingManifest(source) {
  return {
    name: NAME,
    displayName: source.displayName,
    description: source.description,
    version: source.version,
    publisher: 'savhascelik',
    license: 'MIT',
    engines: source.engines,
    main: source.main,
    activationEvents: source.activationEvents,
    contributes: source.contributes,
    categories: ['Other'],
    keywords: ['kiro', 'hooks', 'game', 'pumpkin', 'leaderboard', 'duel'],
    icon: 'media/icon.png',
    galleryBanner: { color: '#0e0b16', theme: 'dark' },
    repository: { type: 'git', url: REPOSITORY },
    homepage: 'https://boss.flownie.com',
    bugs: { url: 'https://github.com/savhascelik/kiro-boss/issues' },
  };
}

function listFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });
}

for (const [source] of SHIPPED) {
  if (!existsSync(source)) throw new Error(`Missing shipped file: ${source}. Run \`pnpm build\` (and \`pnpm icons\`) first.`);
}
rmSync(stage, { recursive: true, force: true });
for (const [source, target] of SHIPPED) {
  const path = resolve(stage, target);
  mkdirSync(dirname(path), { recursive: true });
  copyFileSync(source, path);
}
const manifest = shippingManifest(workspaceManifest);
writeFileSync(resolve(stage, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

for (const file of listFiles(stage)) {
  const rel = relative(stage, file).replaceAll('\\', '/');
  if (rel.split('/').includes('node_modules')) throw new Error(`Stage must not contain node_modules: ${rel}`);
  if (TEXT_FILES.has(extname(file)) && readFileSync(file, 'utf8').includes('workspace:')) {
    throw new Error(`Staged file contains a workspace: specifier: ${rel}`);
  }
}

const packagePath = resolve(repo, `${NAME}-${manifest.version}.vsix`);
await createVSIX({ cwd: stage, packagePath, dependencies: false });
console.log(`VSIX written: ${packagePath}`);
