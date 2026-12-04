import { build } from 'esbuild';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const dist = resolve(root, 'dist');
const recorder = resolve(root, '../../packages/hook-core/dist/recorder.mjs');
/** Bundles the extension host (CJS, vscode external) and the webview (browser ESM + CSS), then copies the recorder. */
export async function buildExtension() {
  if (!existsSync(recorder)) {
    throw new Error(`Recorder bundle missing: ${recorder}. Build @kiro-boss/hook-core first.`);
  }
  mkdirSync(dist, { recursive: true });
  await build({
    entryPoints: [resolve(root, 'src/host/extension.ts')],
    outfile: resolve(dist, 'extension.cjs'),
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    bundle: true,
    minify: false,
    external: ['vscode', 'bufferutil', 'utf-8-validate'],
    logLevel: 'warning',
  });
  await build({
    entryPoints: [resolve(root, 'src/webview/main.ts')],
    outfile: resolve(dist, 'webview.js'),
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    bundle: true,
    minify: true,
    logLevel: 'warning',
  });
  copyFileSync(recorder, resolve(dist, 'recorder.mjs'));
  for (const file of ['extension.cjs', 'webview.js', 'webview.css', 'recorder.mjs']) {
    if (!existsSync(resolve(dist, file))) throw new Error(`Build output missing: dist/${file}`);
  }
}
await buildExtension();
