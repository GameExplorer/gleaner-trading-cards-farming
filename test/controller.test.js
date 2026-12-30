'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter, once } = require('node:events');

const { Controller } = require('../src/controller.js');

function fakeClient() {
  const client = new EventEmitter();
  client.played = [];
  client.logOn = () => setImmediate(() => {
    client.steamID = { getSteamID64: () => '1' };
    client.emit('loggedOn');
    client.emit('webSession', 'id', ['a=b']);
  });
  client.gamesPlayed = (appIds) => client.played.push(appIds);
  client.logOff = () => { client.loggedOff = true; };
  return client;
}

function setup() {
  const client = fakeClient();
  let token = 'token';
  const controller = new Controller({
    auth: { loadToken: () => token, saveToken: () => {}, deleteToken: () => { token = null; } },
    createClient: () => client,
    fetchGames: async () => [
      { appId: 440, name: 'Game', drops: 2, hours: 5 },
      { appId: 620, name: 'Other', drops: 1, hours: 4 },
    ],
  });
  return { controller, client, token: () => token };
}

async function until(controller, condition) {
  while (!condition(controller.snapshot())) await once(controller, 'change');
}

test('connects with a saved login, starts, stops and signs out', async () => {
  const { controller, client, token } = setup();

  controller.resume();
  await until(controller, (s) => s.games);
  assert.strictEqual(controller.snapshot().phase, 'ready');

  controller.start();
  assert.strictEqual(controller.snapshot().phase, 'farming');
  // Stopping during the pause after login must not wait it out or start a game.
  await controller.stop();
  assert.strictEqual(controller.snapshot().phase, 'ready');
  assert.strictEqual(controller.snapshot().cards, 0);
  assert.ok(client.played.every((appIds) => appIds.length === 0));

  await controller.signOut();
  assert.strictEqual(controller.snapshot().phase, 'signedOut');
  assert.strictEqual(controller.snapshot().games, null);
  assert.strictEqual(token(), null);
  assert.ok(client.loggedOff);
});

test('runs only the picked game, and switches to another one', async (t) => {
  const { controller, client } = setup();
  const started = () => client.played.filter((appIds) => appIds.length);

  controller.resume();
  await until(controller, (s) => s.games);
  // Skip the pause after login.
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 60_000);

  // 620 has fewer hours, so farming everything would have begun with 440.
  controller.start(620);
  await until(controller, (s) => s.running.length);
  assert.strictEqual(controller.snapshot().target, 620);
  assert.deepStrictEqual(started(), [[620]]);

  controller.start(440);
  await until(controller, (s) => s.running[0] === 440);
  assert.strictEqual(controller.snapshot().target, 440);
  assert.deepStrictEqual(started(), [[620], [440]]);

  await controller.stop();
  assert.strictEqual(controller.snapshot().phase, 'ready');
  assert.strictEqual(controller.snapshot().target, null);
  assert.deepStrictEqual(client.played.at(-1), []);
});

test('play all runs every game at once', async (t) => {
  const { controller, client } = setup();
  controller.resume();
  await until(controller, (s) => s.games);
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 60_000);

  controller.start();
  await until(controller, (s) => s.running.length);
  assert.deepStrictEqual(client.played.find((appIds) => appIds.length), [440, 620]);
  await controller.stop();
});
