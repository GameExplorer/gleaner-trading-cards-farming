'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createStore } = require('../src/token-store.js');

const encode = (token) => Buffer.from(token).reverse();
const decode = (data) => Buffer.from(data).reverse().toString();

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'steam_farm-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'config', 'token.enc');
  const old = path.join(dir, '.steam-token');
  return { file, old, store: createStore({ file, encode, decode, legacy: [old] }) };
}

test('moves an old token into the store, encoded and private', async (t) => {
  const { file, old, store } = setup(t);
  fs.writeFileSync(old, 'secret\n');

  assert.strictEqual(await store.loadToken(), 'secret');
  assert.ok(!fs.existsSync(old));
  assert.strictEqual(fs.readFileSync(file, 'utf8'), 'terces');
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
  assert.strictEqual(await store.loadToken(), 'secret');
});

test('signing out leaves no token behind', async (t) => {
  const { file, old, store } = setup(t);
  await store.saveToken('secret');
  fs.writeFileSync(old, 'older');

  store.deleteToken();
  assert.ok(!fs.existsSync(file));
  assert.ok(!fs.existsSync(old));
  assert.strictEqual(await store.loadToken(), null);
});
