'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { Settings } = require('../src/settings.js');

function tempFile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gleaner-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'config', 'settings.json');
}

test('remembers the check interval', (t) => {
  const file = tempFile(t);
  const settings = new Settings(file);
  assert.strictEqual(settings.checkMinutes, 10);
  settings.setCheckMinutes(45);
  assert.strictEqual(new Settings(file).checkMinutes, 45);
});

test('keeps the check interval between 5 and 60 whole minutes', () => {
  const settings = new Settings();
  for (const [given, used] of [[1, 5], [5, 5], [12.4, 12], [60, 60], [500, 60], [NaN, 60], ['7', 60]]) {
    settings.setCheckMinutes(given);
    assert.strictEqual(settings.checkMinutes, used);
  }
});

test('survives a damaged or hand-edited file', (t) => {
  const file = tempFile(t);
  fs.mkdirSync(path.dirname(file));
  for (const [content, used] of [['{', 10], ['null', 10], ['{"checkMinutes":"x"}', 10], ['{"checkMinutes":0}', 5]]) {
    fs.writeFileSync(file, content);
    assert.strictEqual(new Settings(file).checkMinutes, used);
  }
});
