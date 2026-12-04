/** Spirit colors. Pearl is always the local player; the others are chosen online. */
export const SPIRIT_COLORS = ['pearl', 'amber', 'emerald', 'sapphire', 'crimson', 'violet', 'teal', 'rose', 'gold'] as const;
export type SpiritColor = (typeof SPIRIT_COLORS)[number];

export const ONLINE_COLORS = ['amber', 'emerald', 'sapphire', 'crimson', 'violet', 'teal', 'rose', 'gold'] as const;
export type OnlineColor = (typeof ONLINE_COLORS)[number];

export interface SpiritLook {
  name: string;
  body: number;
  rim: number;
  blade: number;
  trail: number;
}

export const SPIRIT_PALETTE: Readonly<Record<SpiritColor, SpiritLook>> = {
  pearl: { name: 'Pearl', body: 0xfbfaff, rim: 0x9d80ff, blade: 0xbfeaff, trail: 0x9fd8ff },
  amber: { name: 'Amber', body: 0xffe9c7, rim: 0xffa53d, blade: 0xffd08a, trail: 0xffbb66 },
  emerald: { name: 'Emerald', body: 0xe3fff0, rim: 0x2fd68a, blade: 0x9ff2c8, trail: 0x6fe3a8 },
  sapphire: { name: 'Sapphire', body: 0xe6eeff, rim: 0x3d6dff, blade: 0x9db8ff, trail: 0x7598ff },
  crimson: { name: 'Crimson', body: 0xffe6e6, rim: 0xe0344a, blade: 0xff9aa6, trail: 0xff6f80 },
  violet: { name: 'Violet', body: 0xf1e8ff, rim: 0x9a5cff, blade: 0xcfb0ff, trail: 0xb68cff },
  teal: { name: 'Teal', body: 0xe2fbfb, rim: 0x1fb8c4, blade: 0x8fe8ee, trail: 0x5fd6de },
  rose: { name: 'Rose', body: 0xfff0f6, rim: 0xff6fae, blade: 0xffb6d5, trail: 0xff92c0 },
  gold: { name: 'Gold', body: 0xfff7d6, rim: 0xe8b923, blade: 0xffe27a, trail: 0xf5cf4f },
};

export function isOnlineColor(value: unknown): value is OnlineColor {
  return typeof value === 'string' && (ONLINE_COLORS as readonly string[]).includes(value);
}

/** FNV-1a 32-bit over UTF-16 code units, unsigned. */
export function sessionHash(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Stable color of a local session (window, CLI, Crew). Returns an OnlineColor, so never 'pearl'. */
export function spiritForSession(sessionId: string): OnlineColor {
  return ONLINE_COLORS[sessionHash(sessionId) % ONLINE_COLORS.length]!;
}

export const FOLDER_LABEL_MAX = 24;

/**
 * Basename of a folder path (splits on / and \, ignores trailing separators); null for empty or a
 * drive root ("C:"). Longer names are cut to FOLDER_LABEL_MAX - 1 chars + '…'. Local display only, never sent.
 */
export function folderLabel(path: string | null | undefined): string | null {
  if (!path) return null;
  const parts = path.split(/[\\/]+/).filter((part) => part.length > 0);
  const name = parts[parts.length - 1]?.trim();
  if (!name || /^[A-Za-z]:$/.test(name)) return null;
  return name.length > FOLDER_LABEL_MAX ? `${name.slice(0, FOLDER_LABEL_MAX - 1)}…` : name;
}

/** 0xffa53d -> '#ffa53d' */
export function cssHex(color: number): string {
  return `#${(color & 0xffffff).toString(16).padStart(6, '0')}`;
}
