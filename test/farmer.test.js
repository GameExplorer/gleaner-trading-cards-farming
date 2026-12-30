'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');

const { farm } = require('../src/farmer.js');
const { Tally, formatDuration } = require('../src/tally.js');

test('farms until no drops are left, then returns', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const output = t.mock.method(console, 'log', () => {});
  const tally = new Tally();

  let drops = 2;
  const started = [];
  const client = new EventEmitter();
  client.steamID = {};
  client.gamesPlayed = (appIds) => {
    if (appIds.length === 0) return;
    started.push(appIds);
    setImmediate(() => {
      drops -= 1;
      client.emit('newItems', 1);
    });
  };

  let finished = false;
  const run = farm({
    client,
    getGames: async () => (drops ? [{ appId: 440, name: 'Game', drops, hours: 5 }] : []),
    isPlayable: () => true,
    hoursRequired: 3,
    tally,
  }).then(() => { finished = true; });

  for (let i = 0; i < 100 && !finished; i++) {
    await new Promise((resolve) => setImmediate(resolve));
    t.mock.timers.tick(5_000);
  }
  assert.ok(finished);
  await run;

  assert.deepStrictEqual(started, [[440], [440]]);
  assert.strictEqual(client.listenerCount('newItems'), 0);

  const lines = output.mock.calls.map((call) => call.arguments[0]);
  assert.ok(lines.some((line) => line.endsWith('Card dropped in Game (1 left).')));
  assert.ok(lines.some((line) => line.endsWith('Card dropped in Game (0 left).')));
  assert.strictEqual(tally.cards, 2);
});

test('counts several drops across games', () => {
  const tally = new Tally();
  const one = { appId: 1, name: 'One', drops: 3 };
  const two = { appId: 2, name: 'Two', drops: 2 };

  assert.deepStrictEqual(tally.update([one, two]), []);
  assert.strictEqual(tally.update([{ ...one, drops: 1 }]).length, 2);
  assert.strictEqual(tally.cards, 4);
  assert.match(tally.summary(), /^4 cards dropped in less than a minute\.$/);
});

test('formats run time', () => {
  assert.strictEqual(formatDuration(59_000), 'less than a minute');
  assert.strictEqual(formatDuration(12 * 60_000), '12 min');
  assert.strictEqual(formatDuration(135 * 60_000), '2 h 15 min');
});
