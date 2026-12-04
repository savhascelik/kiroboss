import { describe, expect, it } from 'vitest';
import { buildWebviewHtml, makeNonce, webviewCsp } from './html.js';

const source = 'https://file+.vscode-resource.vscode-cdn.net';
const options = { cspSource: source, nonce: 'abc123+/=', scriptUri: `${source}/dist/webview.js`, styleUri: `${source}/dist/webview.css`, fullTab: false };

describe('webview html', () => {
  it('uses exactly the strict policy', () => {
    expect(webviewCsp(source, 'N')).toBe(
      `default-src 'none'; img-src ${source} data: blob:; media-src ${source} data: blob:; font-src ${source}; ` +
        `style-src ${source} 'unsafe-inline'; script-src 'nonce-N' ${source}; connect-src ${source}`,
    );
  });
  it('puts the nonce on the single module script and allows nothing remote', () => {
    const html = buildWebviewHtml(options);
    const scripts = html.match(/<script\b[^>]*>/g) ?? [];
    expect(scripts).toHaveLength(1);
    expect(scripts[0]).toContain('type="module"');
    expect(scripts[0]).toContain('nonce="abc123+/="');
    expect(html).toContain("script-src 'nonce-abc123+/=");
    expect(html).not.toMatch(/unsafe-eval|wasm-unsafe-eval/);
    const csp = /content="([^"]+)"/.exec(html)?.[1] ?? '';
    expect(csp).toContain("default-src 'none'");
    expect(csp.replaceAll(source, '')).not.toMatch(/https?:|wss?:|\*/);
    expect(html).toContain('class="side-panel"');
    expect(buildWebviewHtml({ ...options, fullTab: true })).toContain('class="full-tab"');
  });
  it('escapes attribute values', () => {
    const html = buildWebviewHtml({ ...options, scriptUri: 'x"><script>alert(1)</script>' });
    expect(html.match(/<script\b/g)).toHaveLength(1);
  });
  it('makes a fresh nonce every time', () => {
    const a = makeNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/=]{24}$/);
    expect(makeNonce()).not.toBe(a);
  });
});
