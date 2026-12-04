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
  model: wrap('<path d="M12 3l7 4.5v9L12 21l-7-4.5v-9Z"/><path d="M12 3v18M5 7.5l7 4.5 7-4.5"/>'),
  duel: wrap('<path d="M5 3.5l9.5 9.5M3.5 5 5 3.5M13 16l3-3M15 18l3-3"/><path d="M19 3.5 9.5 13M20.5 5 19 3.5M11 16l-3-3M9 18l-3-3"/><path d="M16.5 17.5l3 3M7.5 17.5l-3 3"/>'),
  online: wrap('<circle cx="8.5" cy="9" r="3"/><circle cx="16" cy="10" r="2.4"/><path d="M3.5 19c.6-3 2.6-4.6 5-4.6s4.4 1.6 5 4.6M14 15.2c.6-.3 1.3-.5 2-.5 2 0 3.6 1.4 4 4.3"/>'),
} as const;
