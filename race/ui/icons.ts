// Small line drawings shared by the race hub, telemetry and setup sheets.
const strokes = {
  volume: 'M3 9h4l6-5v16l-6-5H3z M16 8q4 4 0 8 M19 5q7 7 0 14',
  mute: 'M3 9h4l6-5v16l-6-5H3z M17 9l5 6m0-6-5 6',
  pad: 'M8 6h8q4 0 5 5l1 6q0 4-3 2l-4-4H9l-4 4q-3 2-3-2l1-6q1-5 5-5z M6 11h4m-2-2v4m7-1h.2M18 10h.2',
  settings:
    'M10 2h4l.7 2.5 2.1 1.2 2.5-.6 2 3.5-1.8 1.9v3l1.8 1.9-2 3.5-2.5-.6-2.1 1.2L14 22h-4l-.7-2.5-2.1-1.2-2.5.6-2-3.5 1.8-1.9v-3L2.7 8.6l2-3.5 2.5.6 2.1-1.2z M15.7 12a3.7 3.7 0 1 1-7.4 0 3.7 3.7 0 1 1 7.4 0',
  tune: 'M3 7h6m4 0h8M3 17h10m4 0h4M13 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0m4 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  down: 'M5 9l7 7 7-7',
  go: 'M4 5l7 7-7 7m9-14 7 7-7 7',
  close: 'M5 5l14 14M19 5 5 19',
  check: 'M3 12l6 6L21 5',
  external: 'M6 18 18 6H8m10 0v10',
  road: 'M8 3 3 21M16 3l5 18M12 4v2m0 4v3m0 4v4',
  lap: 'M4 8a9 9 0 1 1 0 8M4 3v5h5M12 7v5l3 2',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5',
  snow: 'M12 2v20M3.34 7l17.32 10m0-10L3.34 17M9 4l3 3 3-3M9 20l3-3 3 3M3 10l4-1 1-4m8 14 1-4 4-1M3 14l4 1 1 4m8-14 1 4 4 1',
  hill: 'M2 19 10 4l5 9 3-5 5 11zM7 10l3 2 3-2',
  flag: 'M3 22 7 3h15l-2.4 11h-15M6 8.5h15M12 3 9.6 14M17 3l-2.4 11',
  play: 'M7 4 20 12 7 20z',
  star: 'm12 2 3.1 6.3 7 .9-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-.9z',
};
export type Icon = keyof typeof strokes;
export function icon(name: Icon) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="1.9" fill="${name === 'play' ? 'currentColor' : 'none'}" stroke-linecap="round" stroke-linejoin="round"><path d="${strokes[name]}"/></svg>`;
}
export function mountIcons() {
  document.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => {
    el.innerHTML = icon(el.dataset.icon as Icon);
  });
}
