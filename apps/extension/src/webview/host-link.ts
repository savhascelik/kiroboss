import { DEFAULT_DUEL_WEAPON, isRecord, isWeaponFamily, type WeaponFamily } from '@kiro-boss/protocol';
import { isHostMessage, isWebviewMessage, type HostMessage, type WebviewMessage } from '../shared/messages.js';
/** The webview end of the host channel. Both directions pass their type guard; anything else is dropped. */
interface VsCodeApi {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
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
/** The duel weapon picked last in this view (webview state survives a reload of the view). */
export function lastWeapon(): WeaponFamily {
  const state = api.getState();
  return isRecord(state) && isWeaponFamily(state.weapon) ? state.weapon : DEFAULT_DUEL_WEAPON;
}
export function rememberWeapon(weapon: WeaponFamily): void {
  api.setState({ weapon });
}
