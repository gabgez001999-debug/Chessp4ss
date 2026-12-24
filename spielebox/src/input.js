// Fernbedienung / Tastatur / Touch -> einheitliche Tasten:
// '0'..'9', 'up','down','left','right','ok','back'
const NAMES = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Up: 'up', Down: 'down', Left: 'left', Right: 'right',
  Enter: 'ok', Select: 'ok', Accept: 'ok', ' ': 'ok', Spacebar: 'ok',
  Escape: 'back', GoBack: 'back', BrowserBack: 'back', Backspace: 'back',
};
// Manche TV-Browser liefern kein e.key, nur Codes.
const CODES = { 38: 'up', 40: 'down', 37: 'left', 39: 'right', 13: 'ok', 23: 'ok', 66: 'ok', 27: 'back', 8: 'back', 4: 'back', 461: 'back', 10009: 'back' };

const RELEASE_MS = 130; // Fernbedienungen senden beim Halten oft schnelle Auf/Ab-Paare
const down = {}, upAt = {}, pressedAt = {};
const listeners = [];

export function mapKey(e) {
  const k = e.key;
  if (k && k.length === 1 && k >= '0' && k <= '9') return k;
  if (k && NAMES[k]) return NAMES[k];
  if (k && k !== 'Unidentified') return null;
  const c = e.keyCode;
  if (c >= 48 && c <= 57) return String(c - 48);
  if (c >= 96 && c <= 105) return String(c - 96);
  return CODES[c] || null;
}

function press(k, repeat) {
  const now = performance.now();
  const bounce = upAt[k] && now - upAt[k] < 45;
  if (!down[k]) pressedAt[k] = now;
  const fresh = !down[k] && !bounce;
  down[k] = true; upAt[k] = 0;
  for (const f of listeners) f(k, { fresh: fresh && !repeat, repeat: !!repeat });
}
function release(k) { if (down[k]) { down[k] = false; upAt[k] = performance.now(); } }

addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = mapKey(e);
  if (!k) return;
  e.preventDefault();
  press(k, e.repeat);
});
addEventListener('keyup', e => { const k = mapKey(e); if (k) { e.preventDefault(); release(k); } });
addEventListener('blur', () => releaseAll());

export function releaseAll() { for (const k in down) { down[k] = false; upAt[k] = 0; } }
export const onKey = f => listeners.push(f);
export const held = k => !!down[k] || (!!upAt[k] && performance.now() - upAt[k] < RELEASE_MS);
export const heldFor = k => held(k) ? (performance.now() - (pressedAt[k] || 0)) / 1000 : 0;
export const axis = (neg, pos) => (held(pos) ? 1 : 0) - (held(neg) ? 1 : 0);

// Infrarot-Fernbedienungen können nur EINE Taste gleichzeitig senden. Wer beim Gasgeben
// lenkt, lässt technisch das Gas los. Darum bleibt das Gas beim Lenken stehen.
const latch = { v: 0, t: -1e9 };
export function driveAxis() {
  const now = performance.now();
  const g = held('2') ? 1 : held('8') ? -1 : 0;
  if (held('5') || held('3')) { latch.v = 0; return g > 0 && held('3') ? 1 : 0; }
  if (g) { latch.v = g; latch.t = now; return g; }
  if (latch.v && (held('4') || held('6')) && now - latch.t < 450) { latch.t = now; return latch.v; }
  if (latch.v && now - latch.t < 350) return latch.v;
  latch.v = 0;
  return 0;
}

export const isTouch = matchMedia('(pointer: coarse)').matches && 'ontouchstart' in window;
export function bindPad(el) {
  const on = e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    e.preventDefault(); b.classList.add('an'); press(b.dataset.k, false);
    const off = () => { b.classList.remove('an'); release(b.dataset.k); removeEventListener('pointerup', chk); removeEventListener('pointercancel', chk); };
    const chk = ev => { if (ev.pointerId === e.pointerId) off(); };
    addEventListener('pointerup', chk); addEventListener('pointercancel', chk);
  };
  el.addEventListener('pointerdown', on);
  el.addEventListener('contextmenu', e => e.preventDefault());
}
