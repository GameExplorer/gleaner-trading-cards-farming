'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { parseBadgePage, isLoggedInAs } = require('../src/badges.js');
const { plan, planTogether } = require('../src/plan.js');

// Trimmed-down imitation of the badge page markup, not a captured page.
const row = ({ appId, name, drops, playtime }) => `
  <div class="badge_row_inner">
    <div class="badge_title_row">
      <div class="badge_title_stats">
        <div class="badge_title_stats_content">
          <div class="badge_title_stats_drops"><span class="progress_info_bold">${drops}</span></div>
          <div class="badge_title_stats_playtime">${playtime}</div>
          <div class="card_drop_info_dialog" id="card_drop_info_gamebadge_${appId}_1_0"></div>
        </div>
      </div>
      <div class="badge_title">${name} &nbsp; <span class="badge_view_details">View details</span></div>
    </div>
  </div>`;

test('parses games with drops left and skips everything else', () => {
  const html = [
    row({ appId: 440, name: 'Game One', drops: '3 card drops remaining', playtime: '1,234.5 hrs on record' }),
    row({ appId: 620, name: 'Game Two', drops: '1 card drop remaining', playtime: '' }),
    row({ appId: 730, name: 'Finished', drops: 'No card drops remaining', playtime: '9 hrs on record' }),
    '<div class="badge_row_inner"><div class="badge_title">Community badge</div></div>',
    '<a class="pagelink" href="?p=2">2</a> <a class="pagelink" href="?p=3">3</a>',
  ].join('');

  assert.deepStrictEqual(parseBadgePage(html), {
    games: [
      { appId: 440, name: 'Game One', drops: 3, hours: 1234.5 },
      { appId: 620, name: 'Game Two', drops: 1, hours: 0 },
    ],
    pages: 3,
  });
});

test('detects whether the page belongs to the logged-in account', () => {
  assert.ok(isLoggedInAs('<script>g_steamID = "76561190000000000";</script>', '76561190000000000'));
  assert.ok(!isLoggedInAs('<script>g_steamID = false;</script>', '76561190000000000'));
});

const game = (appId, hours) => ({ appId, hours, drops: 1, name: `App ${appId}` });

test('farms an eligible game alone', () => {
  const step = plan([game(1, 0), game(2, 5)], 3);
  assert.strictEqual(step.mode, 'solo');
  assert.deepStrictEqual(step.games.map((g) => g.appId), [2]);
});

test('warms up at most 32 games when none is eligible', () => {
  const games = Array.from({ length: 40 }, (_, i) => game(i + 1, 0));
  games.push(game(100, 2.9));
  const step = plan(games, 3);
  assert.strictEqual(step.mode, 'bulk');
  assert.strictEqual(step.games.length, 32);
  assert.strictEqual(step.games[0].appId, 100);
  assert.ok(step.ms > 5 * 60_000 && step.ms < 7 * 60_000);
});

test('with 0 required hours every game is farmed alone', () => {
  assert.strictEqual(plan([game(1, 0)], 0).mode, 'solo');
  assert.strictEqual(plan([], 0), null);
});

test('running together is capped at 32 games and rotates', () => {
  const games = Array.from({ length: 40 }, (_, i) => game(i + 1, 0));
  const first = planTogether(games, () => 0).games.map((g) => g.appId);
  assert.strictEqual(first.length, 32);

  const second = planTogether(games, (g) => (first.includes(g.appId) ? 1 : 0)).games;
  const waiting = games.filter((g) => !first.includes(g.appId)).map((g) => g.appId);
  assert.deepStrictEqual(second.slice(0, 8).map((g) => g.appId), waiting);
});
