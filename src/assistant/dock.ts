/*
  The leaf (Arifa's dock): drag it anywhere on the page, tap it to talk, double-tap it to type.

  · Drag: press and move more than a few pixels. It stays inside the window (below the header) and
    keeps its place from page to page and visit to visit (localStorage, as a share of the window, so a
    resize or a phone turned sideways keeps it on screen).
  · Tap: `onTap` (assistant.ts: the voice orb, listening in the corner).
  · Double-tap: `onDoubleTap` (assistant.ts: the text box).
  · Keyboard: Enter / Space is the text box (a screen-reader user gets the typed chat, not a sudden
    microphone); the arrow keys move the leaf.
  A drag is never a tap: letting go after a drag does nothing else.
*/
const KEY = 'arifa-dock-pos';
const MOVE = 6; // px before a press becomes a drag
const DOUBLE = 280; // ms between two taps for a double-tap
const TOP = 84; // keep clear of the header

type Pos = { x: number; y: number }; // (the leaf's top-left, as a share of the free room)

export type DockControl = {
  /** the leaf's box on screen now */
  rect(): DOMRect;
  /** true when the visitor has moved the leaf from its corner */
  moved(): boolean;
  /** put the leaf back in its corner */
  reset(): void;
};

export function initDock(dock: HTMLElement, { onTap, onDoubleTap, onMove }: { onTap: () => void; onDoubleTap: () => void; onMove?: () => void }): DockControl {
  let pos: Pos | null = null;
  try { pos = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* private mode */ }

  const room = () => ({ w: Math.max(0, innerWidth - dock.offsetWidth - 16), h: Math.max(0, innerHeight - dock.offsetHeight - 16 - TOP) });
  const place = () => {
    if (!pos) { dock.classList.remove('is-moved'); Object.assign(dock.style, { left: '', top: '', right: '', bottom: '' }); return; }
    const r = room();
    const x = 8 + Math.min(1, Math.max(0, pos.x)) * r.w;
    const y = TOP + 8 + Math.min(1, Math.max(0, pos.y)) * r.h;
    dock.classList.add('is-moved');
    dock.classList.toggle('is-left', x + dock.offsetWidth / 2 < innerWidth / 2);
    dock.classList.toggle('is-high', y + dock.offsetHeight / 2 < innerHeight / 2);
    Object.assign(dock.style, { left: `${x}px`, top: `${y}px`, right: 'auto', bottom: 'auto' });
  };
  const keep = () => { try { pos ? localStorage.setItem(KEY, JSON.stringify(pos)) : localStorage.removeItem(KEY); } catch { /* private mode */ } };
  const setFromPx = (x: number, y: number) => {
    const r = room();
    pos = { x: r.w ? (x - 8) / r.w : 1, y: r.h ? (y - TOP - 8) / r.h : 1 };
    place();
    onMove?.();
  };

  // ── drag ── (the browser's own drag of the leaf picture would cancel ours)
  dock.addEventListener('dragstart', (e) => e.preventDefault());
  let start: { px: number; py: number; x: number; y: number; id: number } | null = null;
  let dragging = false;
  let justDragged = false;
  dock.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); // (else the browser starts its own drag and cancels this one)
    const r = dock.getBoundingClientRect();
    start = { px: e.clientX, py: e.clientY, x: r.left, y: r.top, id: e.pointerId };
    dragging = false;
    // (follow the pointer even when a quick flick leaves the leaf behind; a tap still clicks)
    try { dock.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
  });
  dock.addEventListener('pointermove', (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.px;
    const dy = e.clientY - start.py;
    if (!dragging) {
      if (Math.hypot(dx, dy) < MOVE) return;
      dragging = true;
      dock.classList.add('is-dragging');
    }
    e.preventDefault();
    setFromPx(start.x + dx, start.y + dy);
  });
  const end = (e: PointerEvent) => {
    if (!start || e.pointerId !== start.id) return;
    if (dragging) {
      justDragged = true; // (the click that follows a drag is not a tap)
      setTimeout(() => { justDragged = false; }, 0);
      dock.classList.remove('is-dragging');
      keep();
    }
    start = null;
    dragging = false;
  };
  dock.addEventListener('pointerup', end);
  dock.addEventListener('pointercancel', end);

  // ── tap / double-tap ──
  let pending: ReturnType<typeof setTimeout> | null = null;
  dock.addEventListener('click', (e) => {
    if (justDragged) { e.preventDefault(); return; }
    // keyboard, or a script (the contact page's "Talk to Arifa"): the text box
    if (e.detail === 0) { onDoubleTap(); return; }
    if (pending) { clearTimeout(pending); pending = null; onDoubleTap(); return; }
    pending = setTimeout(() => { pending = null; onTap(); }, DOUBLE);
  });

  // ── keyboard: the arrows move it ──
  dock.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 64 : 24;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    const r = dock.getBoundingClientRect();
    const r2 = room();
    setFromPx(Math.min(8 + r2.w, Math.max(8, r.left + d[0])), Math.min(TOP + 8 + r2.h, Math.max(TOP + 8, r.top + d[1])));
    keep();
  });

  window.addEventListener('resize', place);
  // (its size is only known once it is shown)
  new MutationObserver(() => { if (!dock.hidden) place(); }).observe(dock, { attributes: true, attributeFilter: ['hidden'] });
  place();

  return {
    rect: () => dock.getBoundingClientRect(),
    moved: () => !!pos,
    reset() { pos = null; keep(); place(); onMove?.(); },
  };
}
