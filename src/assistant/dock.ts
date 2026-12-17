/*
  The leaf (Arifa's dock): it sits fixed in the bottom-right corner (main.css / assistant.css:
  `.assist-dock`, right and bottom). Tap it to open the chat.

  · Tap (or Enter / Space, it is a button): `onTap` (assistant.ts: the chat opens; its mic starts the
    voice orb).
  · It can no longer be dragged (17 Dec): a place saved by the old drag (localStorage
    `arifa-dock-pos`) is cleared, so every visitor sees it in the corner.
*/
const KEY = 'arifa-dock-pos'; // (the old drag's saved place: cleared below)

export type DockControl = {
  /** the leaf's box on screen now */
  rect(): DOMRect;
  /** always false: the leaf stays in its corner */
  moved(): boolean;
  /** (kept for callers: the leaf is always in its corner) */
  reset(): void;
};

export function initDock(dock: HTMLElement, { onTap, onMove }: { onTap: () => void; onMove?: () => void }): DockControl {
  try { localStorage.removeItem(KEY); } catch { /* private mode */ }
  dock.classList.remove('is-moved', 'is-left', 'is-high', 'is-dragging');
  Object.assign(dock.style, { left: '', top: '', right: '', bottom: '' });

  // (the browser's own drag of the leaf picture: not wanted either)
  dock.addEventListener('dragstart', (e) => e.preventDefault());
  dock.addEventListener('click', () => onTap());

  return {
    rect: () => dock.getBoundingClientRect(),
    moved: () => false,
    reset() { onMove?.(); },
  };
}
