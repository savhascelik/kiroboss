import { randomBytes } from 'node:crypto';
/** Pure webview document builder. No `vscode` import, so tests and the preview script can use it. */
export interface WebviewHtmlOptions {
  cspSource: string;
  nonce: string;
  scriptUri: string;
  styleUri: string;
  fullTab: boolean;
}
/** A fresh nonce for every document. */
export function makeNonce(): string {
  return randomBytes(18).toString('base64');
}
/** The strict zero-remote policy: one nonce'd module script, no eval, no WASM, no remote origins. */
export function webviewCsp(cspSource: string, nonce: string): string {
  return [
    "default-src 'none'",
    `img-src ${cspSource} data: blob:`,
    `media-src ${cspSource} data: blob:`,
    `font-src ${cspSource}`,
    `style-src ${cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}' ${cspSource}`,
    `connect-src ${cspSource}`,
  ].join('; ');
}
const escapeAttr = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function buildWebviewHtml(options: WebviewHtmlOptions): string {
  const csp = escapeAttr(webviewCsp(options.cspSource, options.nonce));
  const view = options.fullTab ? 'full-tab' : 'side-panel';
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${csp}" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="stylesheet" href="${escapeAttr(options.styleUri)}" />
    <title>Kiro Boss</title>
  </head>
  <body class="${view}">
    <main id="stage">
      <canvas id="scene" aria-label="Kiro Boss field"></canvas>
      <div id="hud"></div>
      <div id="duel"></div>
      <div id="overlay"></div>
      <div id="dock"></div>
    </main>
    <script type="module" nonce="${escapeAttr(options.nonce)}" src="${escapeAttr(options.scriptUri)}"></script>
  </body>
</html>
`;
}
