/**
 * Heartbound Realms: Echoes - local play stats and funnel events.
 *
 * Same storage shape as the games site (sites/games/src/stats.js and funnel.js)
 * so the shared feedback hub, the flagship shelf and the free aggregate Worker
 * all read the same numbers. Everything is local first, per browser, with no
 * identifiers. The configured endpoint is the free Cloudflare Worker from
 * shared/sites.json; if it is down or absent, the game still works offline.
 *
 *   cybeia-games:stats (legacy unni-games:* read as fallback)          { games: { echoes: { plays, seconds, ... } } }
 *   cybeia-games:funnel         { events: [ { t, s, g, n, d, m } ] }
 *   cybeia-games:stats (legacy unni-games:* read as fallback)-optout   '1' turns all of this off
 */
(() => {
  "use strict";
  const GAME = "echoes";
  const STATS_KEY = "cybeia-games:stats";
const LEGACY_STATS_KEY = "unni-games:stats";
  const FUNNEL_KEY = "cybeia-games:funnel";
const LEGACY_FUNNEL_KEY = "unni-games:funnel";
  const RECENT_KEY = "cybeia-games:recent";
const LEGACY_RECENT_KEY = "unni-games:recent";
  const OPT_KEY = "cybeia-games:stats-optout";
const LEGACY_OPT_KEY = "unni-games:stats-optout";
  const SESSION_KEY = "cybeia-games:funnel-session";
const LEGACY_SESSION_KEY = "unni-games:funnel-session";
  const endpoint = String(window.ECHOES_ENDPOINT || "").replace(/\/+$/, "");

  function read(key) {
    try { const raw = (localStorage.getItem(key) || localStorage.getItem((({[STATS_KEY]:LEGACY_STATS_KEY,[FUNNEL_KEY]:LEGACY_FUNNEL_KEY,[RECENT_KEY]:LEGACY_RECENT_KEY})[key]||''))); return raw ? JSON.parse(raw) : null; }
    catch (e) { return null; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  }
  function optedOut() {
    try { return (localStorage.getItem(OPT_KEY) === "1" || localStorage.getItem(LEGACY_OPT_KEY) === "1"); } catch (e) { return true; }
  }
  if (optedOut()) return;

  let sid = null;
  try {
    sid = (sessionStorage.getItem(SESSION_KEY) || sessionStorage.getItem(LEGACY_SESSION_KEY));
    if (!sid) {
      sid = "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      sessionStorage.setItem(SESSION_KEY, sid);
    }
  } catch (e) {
    sid = "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  const stats = read(STATS_KEY);
  const data = stats && typeof stats === "object" && stats.games && typeof stats.games === "object"
    ? stats : { v: 1, games: {} };
  const rec = data.games[GAME] && typeof data.games[GAME] === "object"
    ? data.games[GAME] : { plays: 0, seconds: 0, firstPlayedAt: 0, lastPlayedAt: 0, events: {} };
  data.games[GAME] = rec;
  if (!rec.events || typeof rec.events !== "object") rec.events = {};

  const funnel = read(FUNNEL_KEY);
  const events = funnel && typeof funnel === "object" && Array.isArray(funnel.events)
    ? funnel : { v: 1, events: [] };
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  events.events = events.events.filter((e) => e && e.t >= cutoff).slice(-4000);

  const now = Date.now();
  rec.plays = (Number(rec.plays) || 0) + 1;
  if (!rec.firstPlayedAt) rec.firstPlayedAt = now;
  rec.lastPlayedAt = now;
  write(STATS_KEY, data);
  try {
    const recent = read(RECENT_KEY);
    const list = Array.isArray(recent) ? recent : [];
    write(RECENT_KEY, [GAME].concat(list.filter((x) => x !== GAME)).slice(0, 12));
  } catch (e) { /* best effort */ }

  function push(name, duration, meta) {
    events.events.push({ t: Date.now(), s: sid, g: GAME, n: name, d: Math.max(0, Math.round(duration || 0)), m: meta || null });
    if (events.events.length > 4000) events.events = events.events.slice(-4000);
    write(FUNNEL_KEY, events);
  }
  push("play_start", 0, null);

  function flush() {
    if (!endpoint || !navigator.sendBeacon) return;
    const sent = Number(events.sent) || 0;
    const batch = events.events.slice(sent);
    if (!batch.length) return;
    try {
      if (navigator.sendBeacon(endpoint + "/collect", new Blob([JSON.stringify({ events: batch })], { type: "application/json" }))) {
        events.sent = events.events.length;
        write(FUNNEL_KEY, events);
      }
    } catch (e) { /* offline is fine */ }
  }

  let seconds = 0;
  let last = Date.now();
  const timer = setInterval(() => {
    const at = Date.now();
    const elapsed = Math.max(0, Math.min(60, Math.round((at - last) / 1000)));
    last = at;
    if (document.visibilityState !== "visible" || elapsed <= 0) return;
    seconds += elapsed;
    rec.seconds = (Number(rec.seconds) || 0) + elapsed;
    rec.lastPlayedAt = at;
    write(STATS_KEY, data);
  }, 5000);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
    else last = Date.now();
  });
  window.addEventListener("pagehide", () => {
    clearInterval(timer);
    push("play_end", seconds, null);
    flush();
  });
  window.ECHOES_STATS = {
    summary: () => JSON.parse(JSON.stringify(rec)),
    flush: flush
  };
})();
