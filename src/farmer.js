'use strict';

const { plan, planTogether } = require('./plan.js');
const { Settings } = require('./settings.js');

// Give up on a game that has run alone this long without dropping anything.
const STUCK_AFTER_MS = 10 * 3_600_000;
const RESTART_PAUSE_MS = 5_000;
const RETRY_MS = 5 * 60_000;

const log = (message) => console.log(`[${new Date().toLocaleTimeString()}] ${message}`);

function sleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    }
    signal?.addEventListener('abort', done);
  });
}

async function waitForNews(client, getMs, settings, signal) {
  const startedAt = Date.now();
  const news = new AbortController();
  const wake = () => news.abort();
  const listeners = {
    newItems: (count) => count > 0 && wake(),
    playingState: (blocked) => blocked && wake(),
    disconnected: wake,
    error: wake,
  };

  for (const [event, listener] of Object.entries(listeners)) client.on(event, listener);
  const stop = signal ? AbortSignal.any([signal, news.signal]) : news.signal;
  let changed;
  do {
    // A new interval counts from when this wait began.
    changed = new AbortController();
    const restart = () => changed.abort();
    settings.on('change', restart);
    await sleep(Math.max(0, startedAt + getMs() - Date.now()), AbortSignal.any([stop, changed.signal]));
    settings.removeListener('change', restart);
  } while (changed.signal.aborted && !stop.aborted);
  for (const [event, listener] of Object.entries(listeners)) client.removeListener(event, listener);
}

async function farm({
  client, getGames, isPlayable, hoursRequired, tally, settings = new Settings(),
  together = false, only = null, signal, log: report = log, onGames = () => {}, onRunning = () => {},
}) {
  // Hours idled by this run, in case the badge page is slow to update.
  const playtime = new Map();
  // Time each game has run alone since its last drop.
  const solo = new Map();
  const skipped = new Set();
  let waiting = false;

  while (!signal?.aborted) {
    if (!isPlayable()) {
      if (!waiting) report('Paused: not connected, or you are playing on this account elsewhere.');
      waiting = true;
      await sleep(15_000, signal);
      continue;
    }
    waiting = false;

    let games;
    try {
      games = await getGames();
    } catch (err) {
      if (signal?.aborted) break;
      report(`Could not read the badge pages: ${err.message}. Retrying in 5 minutes.`);
      await sleep(RETRY_MS, signal);
      continue;
    }

    for (const { appId, name, count, left } of tally.update(games)) {
      report(`${count === 1 ? 'Card' : `${count} cards`} dropped in ${name} (${left} left).`);
      solo.delete(appId);
    }

    for (const game of games) {
      if (!playtime.has(game.appId)) playtime.set(game.appId, { start: game.hours, idled: 0 });
      const known = playtime.get(game.appId);
      game.hours = Math.max(game.hours, known.start + known.idled);
    }

    onGames(games);
    if (signal?.aborted) break;

    const remaining = games.filter((game) => (
      !skipped.has(game.appId) && (only === null || game.appId === only)
    ));
    const step = together
      ? planTogether(remaining, (game) => playtime.get(game.appId).idled)
      : plan(remaining, hoursRequired);
    if (!step) break;
    if (!isPlayable()) continue;

    const totalDrops = remaining.reduce((sum, game) => sum + game.drops, 0);
    if (only === null) report(`${totalDrops} drops left across ${remaining.length} games.`);
    if (step.mode === 'solo') {
      const [game] = step.games;
      report(`Farming ${game.name}: ${game.drops} drops left, ${game.hours.toFixed(1)} h played.`);
    } else if (step.mode === 'together') {
      report(`Running ${step.games.length} games at once.`);
    } else {
      const what = step.games.length === 1 ? step.games[0].name : `${step.games.length} games`;
      report(`Warming up ${what} to ${hoursRequired} h before cards can drop.`);
    }

    client.gamesPlayed(step.games.map((game) => game.appId));
    const startedAt = Date.now();
    onRunning(step.games.map((game) => game.appId));
    await waitForNews(client, () => step.ms ?? settings.checkMinutes * 60_000, settings, signal);
    const elapsed = Date.now() - startedAt;

    // Stopping between checks also prompts Steam to record playtime and drops.
    if (client.steamID) client.gamesPlayed([]);
    onRunning([]);

    for (const game of step.games) playtime.get(game.appId).idled += elapsed / 3_600_000;

    if (step.mode === 'solo') {
      const [game] = step.games;
      const alone = (solo.get(game.appId) ?? 0) + elapsed;
      solo.set(game.appId, alone);

      if (alone >= STUCK_AFTER_MS) {
        report(`No drop from ${game.name} in ${STUCK_AFTER_MS / 3_600_000} hours, skipping it.`);
        skipped.add(game.appId);
      }
    }

    await sleep(RESTART_PAUSE_MS, signal);
  }

  if (signal?.aborted) return;
  if (skipped.size) report(`Skipped ${skipped.size} game(s) that stopped dropping cards.`);
  report(only === null ? 'No card drops left to farm.' : 'Nothing left to farm in this game.');
}

module.exports = { farm, log };
