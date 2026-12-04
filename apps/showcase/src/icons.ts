/** Line icons drawn for this project (24px grid, 1.5px stroke, currentColor). */
const wrap = (body: string) =>
  `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  mark: wrap('<circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>'),
  seed: wrap('<path d="M12 20.5v-7"/><path d="M12 13.5c0-3.6 2.4-6 6-6 0 3.6-2.4 6-6 6Z"/><path d="M12 15.5c0-3-2-5-5-5 0 3 2 5 5 5Z"/><path d="M7 20.5h10"/>'),
  nova: wrap('<path d="M12 2.5v19M3.8 7.25l16.4 9.5M3.8 16.75l16.4-9.5"/><path d="M10 4.5l2 2 2-2M10 19.5l2-2 2 2"/>'),
  sound: wrap('<path d="M4.5 9.5h3l4-3.5v12l-4-3.5h-3Z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
  muted: wrap('<path d="M4.5 9.5h3l4-3.5v12l-4-3.5h-3Z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
  simulate: wrap('<path d="M4 7h10M4 12h16M4 17h7"/><circle cx="17" cy="7" r="2"/><circle cx="14" cy="17" r="2"/>'),
} as const;
