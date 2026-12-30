'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter, once } = require('node:events');

const SteamUser = require('steam-user');

const { Controller } = require('../src/controller.js');
const { NotLoggedInError } = require('../src/badges.js');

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

const GAMES = [
  { appId: 440, name: 'Game', drops: 2, hours: 5 },
  { appId: 620, name: 'Other', drops: 1, hours: 4 },
];

function setup({ fetchGames = async () => structuredClone(GAMES) } = {}) {
  const client = fakeClient();
  let token = 'token';
  const controller = new Controller({
    auth: { loadToken: () => token, saveToken: () => {}, deleteToken: () => { token = null; } },
    createClient: () => client,
    fetchGames,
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

test('changes the check interval and reports the one in use', () => {
  const { controller } = setup();
  assert.strictEqual(controller.snapshot().checkMinutes, 10);
  assert.strictEqual(controller.setCheckMinutes(25), 25);
  assert.strictEqual(controller.setCheckMinutes(NaN), 25);
  assert.strictEqual(controller.setCheckMinutes(1), 5);
  assert.strictEqual(controller.snapshot().checkMinutes, 5);
});

test('refreshing while disconnected gives a readable error', async () => {
  const { controller, client } = setup();
  controller.resume();
  await until(controller, (s) => s.games);

  client.steamID = null;
  client.emit('disconnected');
  await controller.refresh();
  assert.strictEqual(controller.snapshot().error, 'Could not read the badge pages: not connected to Steam');
  assert.strictEqual(controller.snapshot().loading, false);
});

test('does not renew the web session after losing the connection', async () => {
  let fail = null;
  const { controller, client } = setup({
    fetchGames: () => new Promise((_, reject) => { fail = reject; }),
  });
  client.webLogOn = () => assert.fail('webLogOn needs a connection');
  controller.resume();
  await until(controller, () => fail);

  client.steamID = null;
  client.emit('disconnected');
  fail(new NotLoggedInError('expired cookies'));
  await until(controller, (s) => !s.loading);
  assert.match(controller.snapshot().error, /not connected to Steam/);
  assert.strictEqual(client.listenerCount('webSession'), 1);
});

test('a login that expires during a check does not bring the game list back', async (t) => {
  const pending = [];
  const { controller, client } = setup({
    fetchGames: () => new Promise((resolve) => { pending.push(resolve); }),
  });
  controller.resume();
  await until(controller, () => pending.length === 1);
  pending[0](structuredClone(GAMES));
  await until(controller, (s) => s.games && !s.loading);
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 60_000);

  controller.start();
  while (pending.length < 2) await new Promise(setImmediate);
  client.emit('error', Object.assign(new Error('Expired'), { eresult: SteamUser.EResult.Expired }));
  pending[1](structuredClone(GAMES));
  await new Promise(setImmediate);

  const { phase, games, error } = controller.snapshot();
  assert.strictEqual(phase, 'signedOut');
  assert.strictEqual(games, null);
  assert.match(error, /no longer valid/);
});

test('every log line has its own id, even past the line limit', (t) => {
  const { controller, client } = setup();
  t.mock.method(Date, 'now', () => 1);
  controller.resume();
  return until(controller, (s) => s.games).then(() => {
    for (let i = 0; i < 250; i++) client.emit('loggedOn');
    const { log } = controller.snapshot();
    assert.strictEqual(log.length, 200);
    assert.strictEqual(new Set(log.map(({ id }) => id)).size, 200);
  });
});
