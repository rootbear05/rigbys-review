// Controller support (Xbox / PlayStation / Switch Pro via the browser Gamepad API).
//   D-pad or left stick  move focus to the nearest control in that direction
//   A (bottom)           press the focused control
//   B (right)            back: close a dialog or the open app
//   LB / RB              previous / next tab inside an app, or previous / next board section
//   Right stick          scroll
//   Start                settings · Select/View  back to the board
import { toast } from '@/components/ui';
import { useSettings } from '@/stores/settingsStore';
import { useShell, openApp } from '@/stores/shellStore';

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, SELECT: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
type Dir = 'up' | 'down' | 'left' | 'right';

/** The part of the screen the controller should move in: a dialog, the open app, or the board. */
function scope(): HTMLElement {
  const modals = document.querySelectorAll<HTMLElement>('.modal-backdrop');
  if (modals.length) return modals[modals.length - 1];
  return document.querySelector<HTMLElement>('.focus-panel') ?? document.body;
}

function visible(el: HTMLElement) {
  if (el.closest('[aria-hidden="true"], .pet-layer, [inert]')) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const st = getComputedStyle(el);
  return st.visibility !== 'hidden' && st.display !== 'none';
}

function candidates(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible);
}

function focusEl(el: HTMLElement) {
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}

export function moveFocus(dir: Dir) {
  const root = scope();
  const all = candidates(root);
  if (!all.length) return;
  const cur = document.activeElement as HTMLElement | null;
  if (!cur || cur === document.body || !root.contains(cur) || !all.includes(cur)) {
    // start from the top-left control that is on screen
    const onScreen = all.filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
    const first = (onScreen.length ? onScreen : all).sort((a, b) => { const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return ra.top - rb.top || ra.left - rb.left; })[0];
    focusEl(first);
    return;
  }
  const c = cur.getBoundingClientRect();
  const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
  let best: HTMLElement | null = null, bestScore = Infinity;
  for (const el of all) {
    if (el === cur) continue;
    const r = el.getBoundingClientRect();
    const ex = r.left + r.width / 2, ey = r.top + r.height / 2;
    const horizontal = dir === 'left' || dir === 'right';
    const sign = dir === 'right' || dir === 'down' ? 1 : -1;
    const primary = (horizontal ? ex - cx : ey - cy) * sign;
    if (primary <= 4) continue;
    // controls that overlap on the other axis are "in line" and win over diagonal ones
    const overlap = horizontal ? Math.min(c.bottom, r.bottom) - Math.max(c.top, r.top) : Math.min(c.right, r.right) - Math.max(c.left, r.left);
    const secondary = overlap > 0 ? 0 : Math.abs(horizontal ? ey - cy : ex - cx);
    const score = primary + secondary * 2.5;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) focusEl(best);
}

function key(el: Element, k: string) {
  el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
}

function nudgeRange(el: HTMLInputElement, dir: 1 | -1) {
  const step = Number(el.step) || 1;
  const v = Math.min(Number(el.max || 100), Math.max(Number(el.min || 0), Number(el.value) + dir * step));
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, String(v));
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

/** D-pad on controls that use arrow keys themselves (sliders, the math editor, room items). */
function direct(dir: Dir): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  if (el instanceof HTMLInputElement && el.type === 'range' && (dir === 'left' || dir === 'right')) { nudgeRange(el, dir === 'right' ? 1 : -1); return true; }
  if (el.matches('.math-input') && (dir === 'left' || dir === 'right')) { key(el, dir === 'left' ? 'ArrowLeft' : 'ArrowRight'); return true; }
  if (el.matches('.room-item.sel')) { key(el, { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[dir]); return true; }
  return false;
}

function press() {
  const el = document.activeElement as HTMLElement | null;
  if (!el || el === document.body) { moveFocus('down'); return; }
  if (el.matches('input[type=checkbox], input[type=radio], button, a, summary, [role=button], [role=tab], [role=menuitem]')) el.click();
  else if (el.matches('select')) (el as HTMLSelectElement).showPicker?.();
  else key(el, 'Enter');
}

function back() {
  const el = (document.activeElement as HTMLElement | null) ?? document.body;
  if (document.querySelector('.modal-backdrop') || useShell.getState().focus) { key(el, 'Escape'); return; }
  el.blur();
}

function bumper(dir: 1 | -1) {
  const root = scope();
  const tabs = root === document.body ? [] : [...root.querySelectorAll<HTMLElement>('[role=tab]')].filter(visible);
  if (tabs.length > 1) {
    const i = Math.max(0, tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true'));
    const next = tabs[(i + dir + tabs.length) % tabs.length];
    next.click(); next.focus();
    return;
  }
  window.dispatchEvent(new CustomEvent('studyverse:section', { detail: { dir } }));
}

function scrollBy(dy: number) {
  let el = document.activeElement as HTMLElement | null;
  while (el && el !== document.body) {
    const st = getComputedStyle(el);
    if (/(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight) break;
    el = el.parentElement;
  }
  const target = el && el !== document.body ? el : document.querySelector<HTMLElement>('.focus-body') ?? document.getElementById('board');
  target?.scrollBy({ top: dy });
}

export function initGamepad() {
  if (typeof navigator === 'undefined' || !('getGamepads' in navigator)) return () => {};
  let raf = 0;
  const held: Record<string, number> = {};
  const REPEAT_DELAY = 360, REPEAT_RATE = 120;

  /** fire on press, then auto-repeat while held (for movement) */
  const edge = (id: string, down: boolean, now: number, repeat: boolean) => {
    if (!down) { delete held[id]; return false; }
    if (held[id] === undefined) { held[id] = now + REPEAT_DELAY; return true; }
    if (repeat && now >= held[id]) { held[id] = now + REPEAT_RATE; return true; }
    return false;
  };

  const anyPad = () => [...navigator.getGamepads()].some((g) => g?.connected);
  const start = () => { if (!raf) raf = requestAnimationFrame(loop); };
  const loop = (now: number) => {
    raf = anyPad() ? requestAnimationFrame(loop) : 0;
    if (!useSettings.getState().settings.controller.enabled || document.hidden) return;
    for (const gp of navigator.getGamepads()) {
      if (!gp || !gp.connected) continue;
      const b = (i: number) => !!gp.buttons[i]?.pressed;
      const ax = gp.axes[0] ?? 0, ay = gp.axes[1] ?? 0, ry = gp.axes[3] ?? 0;
      const dirs: [Dir, boolean][] = [
        ['up', b(BTN.UP) || ay < -0.55], ['down', b(BTN.DOWN) || ay > 0.55],
        ['left', b(BTN.LEFT) || ax < -0.55], ['right', b(BTN.RIGHT) || ax > 0.55],
      ];
      let used = false;
      for (const [d, down] of dirs) if (edge(`${gp.index}:${d}`, down, now, true)) { used = true; if (!direct(d)) moveFocus(d); }
      if (edge(`${gp.index}:A`, b(BTN.A), now, false)) { used = true; press(); }
      if (edge(`${gp.index}:B`, b(BTN.B), now, false)) { used = true; back(); }
      if (edge(`${gp.index}:LB`, b(BTN.LB), now, false)) { used = true; bumper(-1); }
      if (edge(`${gp.index}:RB`, b(BTN.RB), now, false)) { used = true; bumper(1); }
      if (edge(`${gp.index}:START`, b(BTN.START), now, false)) { used = true; openApp('settings'); }
      if (edge(`${gp.index}:SELECT`, b(BTN.SELECT), now, false)) { used = true; useShell.getState().closeApp(); }
      if (Math.abs(ry) > 0.25) { used = true; scrollBy(ry * 16); }
      if (used) document.documentElement.dataset.input = 'gamepad';
    }
  };

  const connected = (e: GamepadEvent) => {
    start();
    if (!useSettings.getState().settings.controller.enabled) return;
    toast('Controller connected', 'Move with the D-pad or stick · A select · B back · LB/RB switch · Start settings', 'info');
    document.documentElement.dataset.input = 'gamepad';
    if (useSettings.getState().settings.controller.vibration) {
      void (e.gamepad as Gamepad & { vibrationActuator?: { playEffect: (t: string, p: object) => Promise<unknown> } }).vibrationActuator
        ?.playEffect('dual-rumble', { duration: 140, strongMagnitude: 0.3, weakMagnitude: 0.6 }).catch(() => {});
    }
  };
  const disconnected = () => toast('Controller disconnected', undefined, 'info');
  const pointer = () => { if (document.documentElement.dataset.input === 'gamepad') document.documentElement.dataset.input = 'pointer'; };

  window.addEventListener('gamepadconnected', connected);
  window.addEventListener('gamepaddisconnected', disconnected);
  window.addEventListener('pointerdown', pointer);
  window.addEventListener('mousemove', pointer);
  if (anyPad()) start();
  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('gamepadconnected', connected);
    window.removeEventListener('gamepaddisconnected', disconnected);
    window.removeEventListener('pointerdown', pointer);
    window.removeEventListener('mousemove', pointer);
  };
}
