// input.js
// Owns raw input only: keyboard, touch/swipe on the stage, and the on-screen mobile
// control pads. It translates events into intent callbacks (steer / dash / start) and
// never touches game state or the DOM beyond binding listeners. main.js wires intents.

const STEER_KEYS_LEFT = new Set(['ArrowLeft', 'a', 'A']);
const STEER_KEYS_RIGHT = new Set(['ArrowRight', 'd', 'D']);
const JUMP_KEYS = new Set(['ArrowUp', 'w', 'W']);
const SHOOT_KEYS = new Set(['f', 'F', 'j', 'J']);
const START_KEYS = new Set(['Enter', 'r', 'R']);

export function createInput(handlers, options = {}) {
  const { onSteer, onDash, onJump, onShoot, onStart } = handlers;
  const stage = options.stage || document.body;
  const isPlaying = options.isPlaying || (() => true);

  function onKeyDown(event) {
    const key = event.key;
    // Shooting may auto-repeat (hold to fire); everything else fires once per press.
    if (SHOOT_KEYS.has(key)) {
      event.preventDefault();
      if (isPlaying()) onShoot();
      return;
    }
    if (event.repeat) return;
    if (STEER_KEYS_LEFT.has(key)) {
      event.preventDefault();
      onSteer(-1);
    } else if (STEER_KEYS_RIGHT.has(key)) {
      event.preventDefault();
      onSteer(1);
    } else if (JUMP_KEYS.has(key)) {
      event.preventDefault();
      if (isPlaying()) onJump();
      else onStart();
    } else if (key === ' ' || key === 'Spacebar') {
      event.preventDefault();
      if (isPlaying()) onDash();
      else onStart();
    } else if (START_KEYS.has(key)) {
      event.preventDefault();
      onStart();
    }
  }

  // ---- touch: horizontal swipe steers, tap dashes / starts -------------------
  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartT = 0;

  function onTouchStart(event) {
    const touch = event.changedTouches[0];
    if (!touch) return;
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
    touchStartT = performance.now();
  }

  function onTouchEnd(event) {
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartX;
    const dy = touch.clientY - touchStartY;
    const dt = performance.now() - touchStartT;
    if (Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(dy)) {
      onSteer(dx < 0 ? -1 : 1);
    } else if (dy < -36 && Math.abs(dy) > Math.abs(dx)) {
      if (isPlaying()) onJump();
      else onStart();
    } else if (dt < 500 && Math.abs(dx) < 24 && Math.abs(dy) < 24) {
      if (isPlaying()) onDash();
      else onStart();
    }
  }

  // ---- on-screen pads (mobile) ----------------------------------------------
  const padLeft = document.getElementById('pad-left');
  const padRight = document.getElementById('pad-right');
  const padDash = document.getElementById('pad-dash');
  const padJump = document.getElementById('pad-jump');
  const padFire = document.getElementById('pad-fire');

  function bindPad(el, fn, opts = {}) {
    if (!el) return;
    el.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      fn();
      if (opts.repeat) {
        const timer = window.setInterval(fn, 140);
        const stop = () => window.clearInterval(timer);
        el.addEventListener('pointerup', stop, { once: true });
        el.addEventListener('pointerleave', stop, { once: true });
        el.addEventListener('pointercancel', stop, { once: true });
      }
    });
  }

  bindPad(padLeft, () => onSteer(-1));
  bindPad(padRight, () => onSteer(1));
  bindPad(padJump, () => (isPlaying() ? onJump() : onStart()));
  bindPad(padDash, () => (isPlaying() ? onDash() : onStart()));
  bindPad(padFire, () => (isPlaying() ? onShoot() : onStart()), { repeat: true });

  window.addEventListener('keydown', onKeyDown, { passive: false });
  stage.addEventListener('touchstart', onTouchStart, { passive: true });
  stage.addEventListener('touchend', onTouchEnd, { passive: true });

  // Keep keyboard focus on the page so arrows/space work after a button click.
  function refocus() {
    if (document.activeElement && document.activeElement.blur) {
      try {
        document.activeElement.blur();
      } catch {}
    }
    window.focus();
  }

  return { refocus };
}
