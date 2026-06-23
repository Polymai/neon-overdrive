// leaderboard.js
// Global leaderboard service. Owns all network access for high scores:
//   - fetchTop(): public read of the top runs via the Supabase REST endpoint, allowed
//     by the public-read RLS policy on the `scores` table. Uses plain fetch, so the
//     browser carries no extra library and the game still boots if the board is down.
//   - submitScore(): POST to the app699-neon-overdrive-api Edge Function, which writes the
//     row with the service-role key. The browser never holds a write credential.
// Every call has a timeout/abort and returns a plain { ok, code, ... } result so the UI
// can render loading / success / setup-required / retryable-error states. This file
// owns no DOM and no game state.

import { HIGHSCORE_LIMIT } from './config.js';

const READ_TIMEOUT = 8000;
const WRITE_TIMEOUT = 9000;

function config() {
  // Polymai's canonical config object is just { url, anonKey } (no isConfigured flag),
  // and may be exposed under either global, so derive readiness from the values present.
  const raw = window.__SUPABASE_CONFIG__ || window.__POLYMAI_SUPABASE_CONFIG__ || {};
  const url = String(raw.url || raw.SUPABASE_URL || '').replace(/\/+$/, '');
  const anonKey = String(raw.anonKey || raw.anon_key || raw.publishableKey || raw.SUPABASE_ANON_KEY || '');
  return { url, anonKey, isConfigured: !!(url && anonKey) };
}

export function isConfigured() {
  return config().isConfigured;
}

function authHeaders(cfg) {
  return { apikey: cfg.anonKey, Authorization: 'Bearer ' + cfg.anonKey };
}

function withTimeout(ms) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, done: () => clearTimeout(id) };
}

function failCode(err) {
  return err && err.name === 'AbortError' ? 'timeout' : 'error';
}

// Read the top runs through the Edge Function (service-role read of the public table).
// Direct REST is avoided because the browser's publishable key scopes REST to a
// per-app schema, not the public schema where the table lives.
// Returns { ok, rows } or { ok:false, code:'setup'|'timeout'|'error' }.
export async function fetchTop(limit = HIGHSCORE_LIMIT) {
  const cfg = config();
  if (!cfg.isConfigured) return { ok: false, code: 'setup' };
  const t = withTimeout(READ_TIMEOUT);
  try {
    const res = await fetch(cfg.url + '/functions/v1/app699-neon-overdrive-api', {
      method: 'POST',
      headers: { ...authHeaders(cfg), 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'list_scores', limit }),
      signal: t.signal,
    });
    t.done();
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.error) {
      const code = body.error === 'setup_required' ? 'setup' : 'error';
      return { ok: false, code, message: body.message || ('HTTP ' + res.status) };
    }
    return { ok: true, rows: Array.isArray(body.rows) ? body.rows : [] };
  } catch (err) {
    t.done();
    return { ok: false, code: failCode(err), message: String(err && err.message || err) };
  }
}

// Submit a finished run through the Edge Function.
// Returns { ok, row, rank } or { ok:false, code:'setup'|'timeout'|'error'|'bad_request', message }.
export async function submitScore({ name, score, orbs }) {
  const cfg = config();
  if (!cfg.isConfigured) return { ok: false, code: 'setup' };
  const t = withTimeout(WRITE_TIMEOUT);
  try {
    const res = await fetch(cfg.url + '/functions/v1/app699-neon-overdrive-api', {
      method: 'POST',
      headers: { ...authHeaders(cfg), 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'submit_score', name, score, orbs }),
      signal: t.signal,
    });
    t.done();
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.error) {
      const code = body.error === 'setup_required' ? 'setup' : body.error || 'error';
      return { ok: false, code, message: body.message || ('HTTP ' + res.status) };
    }
    return { ok: true, row: body.row, rank: body.rank };
  } catch (err) {
    t.done();
    return { ok: false, code: failCode(err), message: String(err && err.message || err) };
  }
}
