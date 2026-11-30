const KEYS = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
  Enter: 'select',
  ' ': 'select',
  Escape: 'back',
  Backspace: 'back',
  q: 'prev',
  e: 'next',
  '[': 'prev',
  ']': 'next',
  PageUp: 'pageUp',
  PageDown: 'pageDown',
  m: 'mute',
  f: 'fullscreen',
};

const PAD = { 12: 'up', 13: 'down', 14: 'left', 15: 'right', 0: 'select', 9: 'select', 1: 'back', 4: 'prev', 5: 'next' };
const REPEATABLE = new Set(['up', 'down', 'left', 'right']);

export function initInput(dispatch, { onAnyKey } = {}) {
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const action = KEYS[key];
    if (!action) {
      if (key !== 'Tab' && key !== 'Shift') onAnyKey?.();
      return;
    }
    e.preventDefault();
    dispatch(action, { repeat: e.repeat, source: 'keyboard' });
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === ' ' || e.key === 'Enter') e.preventDefault();
  });

  const held = {};
  let polling = false;

  const poll = (now) => {
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    if (!pads.length) {
      polling = false;
      return;
    }
    const state = {};
    for (const p of pads) {
      for (const [i, a] of Object.entries(PAD)) if (p.buttons[i]?.pressed) state[a] = true;
      const [x = 0, y = 0] = p.axes;
      if (y < -0.55) state.up = true;
      if (y > 0.55) state.down = true;
      if (x < -0.55) state.left = true;
      if (x > 0.55) state.right = true;
    }
    for (const a of new Set(Object.values(PAD))) {
      if (!state[a]) {
        delete held[a];
        continue;
      }
      if (held[a] === undefined) {
        held[a] = now + 380;
        dispatch(a, { source: 'gamepad' });
      } else if (REPEATABLE.has(a) && now >= held[a]) {
        held[a] = now + 110;
        dispatch(a, { repeat: true, source: 'gamepad' });
      }
    }
    requestAnimationFrame(poll);
  };

  window.addEventListener('gamepadconnected', () => {
    if (polling) return;
    polling = true;
    requestAnimationFrame(poll);
  });
}
