// hud.js
// The only module that touches HUD DOM. It binds the live score/speed/orb/dash
// readouts, the controls hint, the start/game-over overlays, the restart button, the
// global leaderboard lists, the score-submit form and the reusable full-screen loader.
// It reads game state (never mutates it), reacts to lifecycle events, and exposes
// methods that main.js calls with leaderboard data. No network access lives here.

import { state, on } from './state.js';
import { DASH, SPEED } from './config.js';

const NAME_KEY = 'neon-overdrive-name';

function $(id) {
  return document.getElementById(id);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]),
  );
}

export function createHud(handlers = {}) {
  const onStart = handlers.onStart || (() => {});
  const onSubmitScore = handlers.onSubmitScore || (() => {});

  const el = {
    score: $('score-value'),
    best: $('best-value'),
    orbs: $('orb-value'),
    speed: $('speed-value'),
    dashFill: $('dash-fill'),
    dashLabel: $('dash-label'),
    startOverlay: $('start-overlay'),
    gameoverOverlay: $('gameover-overlay'),
    finalScore: $('final-score'),
    finalBest: $('final-best'),
    finalOrbs: $('final-orbs'),
    newBest: $('newbest-badge'),
    hint: $('controls-hint'),
    startBtn: $('start-btn'),
    restartBtn: $('restart-btn'),
    rankLine: $('rank-line'),
    globalStart: $('global-start'),
    globalEnd: $('global-end'),
    submitForm: $('submit-form'),
    nameInput: $('player-name'),
    submitBtn: $('submit-btn'),
    submitStatus: $('submit-status'),
    loader: $('app-loader'),
    loaderText: $('app-loader-text'),
  };

  const boards = { start: el.globalStart, end: el.globalEnd };
  let shownScore = 0;

  function setBest() {
    if (el.best) el.best.textContent = String(state.best).padStart(6, '0');
  }

  // ---- global leaderboard rendering -----------------------------------------

  function renderGlobal(which, rows, highlightRank) {
    const target = boards[which];
    if (!target) return;
    if (!rows || !rows.length) {
      target.innerHTML = '<li class="score-empty">No global runs yet — be the first.</li>';
      return;
    }
    target.innerHTML = rows
      .map((row, i) => {
        const rank = i + 1;
        const cls = rank === highlightRank ? ' class="is-you"' : '';
        const name = escapeHtml(String(row.name || 'ANON')).slice(0, 24);
        const score = String(Math.floor(row.score || 0)).padStart(6, '0');
        return `<li${cls}><span class="rank">${rank}</span><span class="nm">${name}</span><span class="sc">${score}</span></li>`;
      })
      .join('');
  }

  function setBoardMessage(which, message) {
    const target = boards[which];
    if (target) target.innerHTML = `<li class="score-empty">${escapeHtml(message)}</li>`;
  }

  function setGlobalStatus(which, code) {
    const messages = {
      loading: 'Loading the global board…',
      setup: 'Global board connects once the game is online.',
      timeout: 'Board timed out — reopen to retry.',
      error: 'Could not load the global board.',
      empty: 'No global runs yet — be the first.',
    };
    setBoardMessage(which, messages[code] || messages.error);
  }

  // Local high scores shown as an offline fallback when Supabase isn't configured.
  function renderLocalFallback(which) {
    const target = boards[which];
    if (!target) return;
    if (!state.highscores.length) {
      target.innerHTML = '<li class="score-empty">No runs yet on this device.</li>';
      return;
    }
    target.innerHTML = state.highscores
      .map((entry, i) => {
        const score = String(entry.score).padStart(6, '0');
        return `<li><span class="rank">${i + 1}</span><span class="nm">This device</span><span class="sc">${score}</span></li>`;
      })
      .join('');
  }

  // ---- submit form ----------------------------------------------------------

  function getName() {
    const raw = el.nameInput ? el.nameInput.value : '';
    const clean = String(raw).replace(/[^A-Za-z0-9 _-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
    const name = clean || 'ANON';
    try {
      window.localStorage.setItem(NAME_KEY, name);
    } catch {}
    return name;
  }

  function setSubmitStatus(kind, message) {
    if (!el.submitStatus) return;
    el.submitStatus.textContent = message || '';
    el.submitStatus.dataset.kind = kind || 'idle';
  }

  // Reset the submit row for a fresh game over.
  function prepareSubmit(score, configured) {
    if (!el.submitForm) return;
    const canSubmit = configured && score > 0;
    el.submitForm.hidden = !configured;
    if (el.submitBtn) {
      el.submitBtn.disabled = !canSubmit;
      el.submitBtn.textContent = 'Submit Score';
    }
    if (!configured) {
      setSubmitStatus('setup', 'Global board connects once the game is online.');
    } else if (score <= 0) {
      setSubmitStatus('idle', 'Score above zero needed to post.');
    } else {
      setSubmitStatus('idle', 'Add your tag and post to the global board.');
    }
  }

  function markSubmitted() {
    if (el.submitBtn) {
      el.submitBtn.disabled = true;
      el.submitBtn.textContent = 'Posted';
    }
  }

  // ---- reusable loader ------------------------------------------------------

  function showLoader(message) {
    if (!el.loader) return;
    if (el.loaderText) el.loaderText.textContent = message || 'Working…';
    el.loader.classList.add('is-visible');
    el.loader.setAttribute('aria-busy', 'true');
  }

  function hideLoader() {
    if (!el.loader) return;
    el.loader.classList.remove('is-visible');
    el.loader.setAttribute('aria-busy', 'false');
  }

  function showOverlay(node, show) {
    if (!node) return;
    node.classList.toggle('is-visible', show);
    node.setAttribute('aria-hidden', show ? 'false' : 'true');
  }

  // ---- per-frame HUD --------------------------------------------------------

  function tick() {
    const target = Math.floor(state.score);
    if (shownScore !== target) {
      shownScore += Math.max(1, Math.ceil((target - shownScore) * 0.25));
      if (shownScore > target) shownScore = target;
      if (el.score) el.score.textContent = String(shownScore).padStart(6, '0');
    }
    if (el.orbs) el.orbs.textContent = String(state.orbs);
    if (el.speed) {
      const pct = Math.round((state.speed / SPEED.max) * 100);
      el.speed.textContent = `${pct}%`;
    }
    if (el.dashFill && el.dashLabel) {
      if (state.dashActive > 0) {
        el.dashFill.style.width = '100%';
        el.dashFill.classList.add('is-active');
        el.dashLabel.textContent = 'DASHING';
      } else {
        const ready = state.dashCooldown <= 0;
        const ratio = ready ? 1 : 1 - state.dashCooldown / DASH.cooldown;
        el.dashFill.style.width = `${Math.round(ratio * 100)}%`;
        el.dashFill.classList.toggle('is-active', false);
        el.dashFill.classList.toggle('is-ready', ready);
        el.dashLabel.textContent = ready ? 'DASH READY' : 'CHARGING';
      }
    }
  }

  on((event) => {
    if (event === 'run:start') {
      shownScore = 0;
      if (el.score) el.score.textContent = '000000';
      hideLoader();
      showOverlay(el.startOverlay, false);
      showOverlay(el.gameoverOverlay, false);
      if (el.hint) el.hint.classList.add('is-dim');
    } else if (event === 'run:end') {
      if (el.finalScore) el.finalScore.textContent = String(Math.floor(state.score)).padStart(6, '0');
      if (el.finalOrbs) el.finalOrbs.textContent = String(state.orbs);
      setBest();
      if (el.finalBest) el.finalBest.textContent = String(state.best).padStart(6, '0');
      if (el.newBest) el.newBest.hidden = !state.isNewBest;
      if (el.rankLine) {
        el.rankLine.textContent = state.lastRank
          ? `#${state.lastRank} best on this device`
          : 'Keep pushing for a personal best.';
      }
      showOverlay(el.gameoverOverlay, true);
    }
  });

  if (el.startBtn) el.startBtn.addEventListener('click', onStart);
  if (el.restartBtn) el.restartBtn.addEventListener('click', onStart);
  if (el.submitForm) {
    el.submitForm.addEventListener('submit', (e) => {
      e.preventDefault();
      onSubmitScore();
    });
  }
  if (el.nameInput) {
    try {
      el.nameInput.value = window.localStorage.getItem(NAME_KEY) || '';
    } catch {}
  }

  setBest();
  showOverlay(el.startOverlay, true);
  showOverlay(el.gameoverOverlay, false);

  return {
    tick,
    renderGlobal,
    setGlobalStatus,
    renderLocalFallback,
    getName,
    prepareSubmit,
    setSubmitStatus,
    markSubmitted,
    showLoader,
    hideLoader,
  };
}
