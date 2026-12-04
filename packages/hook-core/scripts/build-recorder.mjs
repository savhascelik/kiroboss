import { build } from 'esbuild';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));

/** Bundles the recorder entry into one self-contained ESM file for `~/.kiro/kiro-boss/recorder.mjs`. */
export async function buildRecorder(outfile = resolve(packageRoot, 'dist/recorder.mjs')) {
  await build({
    entryPoints: [resolve(packageRoot, 'src/recorder/main.ts')],
    outfile,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    bundle: true,
    minify: false,
    legalComments: 'none',
    logLevel: 'warning',
  });
  return outfile;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await buildRecorder();
}
