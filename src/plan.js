'use strict';

// Steam lets one account report at most 32 games as running.
const MAX_CONCURRENT = 32;
const SOLO_CHECK_MS = 10 * 60_000;
const BULK_MAX_CHECK_MS = 30 * 60_000;

// Many accounts get no drops until a game has a few hours. Those can be built up
// for many games at once, but cards drop fastest with a single game running.
function plan(games, hoursRequired) {
  if (games.length === 0) return null;

  const byMostPlayed = [...games].sort((a, b) => b.hours - a.hours || a.appId - b.appId);

  if (byMostPlayed[0].hours >= hoursRequired) {
    return { mode: 'solo', games: [byMostPlayed[0]], ms: SOLO_CHECK_MS };
  }

  const batch = byMostPlayed.slice(0, MAX_CONCURRENT);
  const untilEligible = Math.ceil((hoursRequired - batch[0].hours) * 3_600_000);

  return {
    mode: 'bulk',
    games: batch,
    ms: Math.min(BULK_MAX_CHECK_MS, Math.max(60_000, untilEligible)),
  };
}

function planTogether(games, idledHours) {
  if (games.length < 2) return plan(games, 0);
  const byLeastRun = [...games].sort((a, b) => (
    idledHours(a) - idledHours(b) || b.hours - a.hours || a.appId - b.appId
  ));
  return { mode: 'together', games: byLeastRun.slice(0, MAX_CONCURRENT), ms: SOLO_CHECK_MS };
}

module.exports = { plan, planTogether, MAX_CONCURRENT };
