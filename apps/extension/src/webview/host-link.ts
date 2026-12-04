import { isHostMessage, isWebviewMessage, type HostMessage, type WebviewMessage } from '../shared/messages.js';
/** The webview end of the host channel. Both directions pass their type guard; anything else is dropped. */
interface VsCodeApi {
  postMessage(message: unknown): void;
}
declare function acquireVsCodeApi(): VsCodeApi;
const api: VsCodeApi = acquireVsCodeApi();
export function send(message: WebviewMessage): void {
  if (isWebviewMessage(message)) api.postMessage(message);
}
export function onHostMessage(handler: (message: HostMessage) => void): void {
  window.addEventListener('message', (e: MessageEvent<unknown>) => {
    if (isHostMessage(e.data)) handler(e.data);
  });
}
