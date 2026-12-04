// Writes dist/preview/index.html with the real webview document builder (cspSource 'self')
// plus a nonce'd shim that stands in for the editor host. `--serve <port>` serves dist/.
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWebviewHtml, makeNonce } from '../src/host/html.ts';
const root = fileURLToPath(new URL('..', import.meta.url));
const dist = resolve(root, 'dist');
const previewDir = join(dist, 'preview');
const fullTab = process.argv.includes('--full');
const shim = `(() => {
  const init = { version: '1.5.0', credits: { used: 0, allowance: 1000, source: 'estimated' }, model: 'auto', muted: true, demo: true,
    setup: { status: 'needs-consent', paths: ['C:/Users/you/.kiro/hooks/kiro-boss.json', 'C:/Users/you/.kiro/kiro-boss/recorder.mjs'] },
    online: { status: 'off' }, windows: [], fullTab: ${fullTab} };
  window.acquireVsCodeApi = () => ({
    postMessage(message) {
      if (message && message.type === 'ready') setTimeout(() => window.postMessage({ type: 'init', state: init }, '*'), 0);
      if (message && message.type === 'setMuted') window.postMessage({ type: 'sound', muted: message.muted }, '*');
    },
    getState() { return undefined; },
    setState() {},
  });
})();
`;
const THEME = `:root { --vscode-font-family: system-ui, 'Segoe UI', sans-serif; --vscode-font-size: 13px; --vscode-foreground: #cccccc;
  --vscode-descriptionForeground: #9d9d9d; --vscode-editorWidget-background: #252526; --vscode-widget-border: #454545;
  --vscode-widget-shadow: rgba(0,0,0,.36); --vscode-icon-foreground: #c5c5c5; --vscode-toolbar-hoverBackground: rgba(90,93,94,.31);
  --vscode-focusBorder: #007fd4; --vscode-button-background: #0e639c; --vscode-button-foreground: #ffffff;
  --vscode-button-hoverBackground: #1177bb; --vscode-button-secondaryBackground: #3a3d41; --vscode-button-secondaryForeground: #ffffff;
  --vscode-button-secondaryHoverBackground: #45494e; --vscode-input-background: #3c3c3c; --vscode-input-foreground: #cccccc;
  --vscode-dropdown-background: #3c3c3c; --vscode-dropdown-foreground: #f0f0f0; --vscode-dropdown-border: #3c3c3c;
  --vscode-textCodeBlock-background: rgba(10,10,10,.4); --vscode-textLink-foreground: #3794ff; --vscode-progressBar-background: #0e70c0;
  --vscode-editor-font-family: Consolas, monospace; }`;
function writePreview() {
  if (!existsSync(join(dist, 'webview.js'))) throw new Error('Run the extension build first: dist/webview.js is missing.');
  mkdirSync(previewDir, { recursive: true });
  const nonce = makeNonce();
  let html = buildWebviewHtml({ cspSource: "'self'", nonce, scriptUri: '../webview.js', styleUri: '../webview.css', fullTab });
  html = html.replace('<script type="module"', `<script nonce="${nonce}" src="./preview-shim.js"></script>\n    <script type="module"`);
  // The editor injects its theme variables; outside it a dark fallback keeps the chrome readable.
  html = html.replace('</head>', `  <style>${THEME}</style>\n  </head>`);
  writeFileSync(join(previewDir, 'preview-shim.js'), shim);
  writeFileSync(join(previewDir, 'index.html'), html);
  return join(previewDir, 'index.html');
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
function serve(port) {
  createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    const file = normalize(join(dist, path));
    if (!file.startsWith(dist + sep) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    createReadStream(file).pipe(res);
  }).listen(port, '127.0.0.1', () => console.log(`preview: http://localhost:${port}/preview/index.html`));
}
const out = writePreview();
console.log(`wrote ${out}`);
const at = process.argv.indexOf('--serve');
if (at >= 0) serve(Number(process.argv[at + 1] ?? 5188));
