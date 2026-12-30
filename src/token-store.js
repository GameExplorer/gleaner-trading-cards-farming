'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function configDir(name = 'gleaner') {
  const home = os.homedir();
  const base = {
    win32: process.env.APPDATA || path.join(home, 'AppData', 'Roaming'),
    darwin: path.join(home, 'Library', 'Application Support'),
  }[process.platform] ?? (process.env.XDG_CONFIG_HOME || path.join(home, '.config'));
  return path.join(base, name);
}

/** Earlier versions saved the token here, unencrypted. */
const OLD_FILES = [
  path.join(configDir('steam_farm'), 'token'),
  path.join(__dirname, '..', '.steam-token'),
];

const readFile = (file) => {
  try {
    return fs.readFileSync(file);
  } catch (err) {
    // ENOTDIR: the old location is inside the packaged app's archive.
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return null;
    throw err;
  }
};

function createStore({ file, encode = (token) => token, decode = String, legacy = [] }) {
  async function saveToken(token) {
    const data = await encode(token);
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, data, { mode: 0o600 });
  }

  async function loadToken() {
    const saved = readFile(file);
    if (saved) {
      try {
        return (await decode(saved)).trim() || null;
      } catch {
        // Encrypted with a keyring that is gone or locked: sign in again.
        return null;
      }
    }

    for (const old of legacy) {
      const token = readFile(old)?.toString().trim();
      if (!token) continue;
      await saveToken(token);
      // Keep the old copy unless the new one can be read back.
      if ((await decode(readFile(file))) === token) fs.rmSync(old);
      return token;
    }
    return null;
  }

  function deleteToken() {
    for (const each of [file, ...legacy]) {
      try {
        fs.rmSync(each, { force: true });
      } catch (err) {
        if (err.code !== 'ENOTDIR') throw err;
      }
    }
  }

  return { loadToken, saveToken, deleteToken };
}

function cliStore() {
  return createStore({ file: path.join(configDir(), 'token'), legacy: OLD_FILES });
}

async function appStore(safeStorage) {
  const legacy = [path.join(configDir(), 'token'), ...OLD_FILES];
  if (!(await safeStorage.isAsyncEncryptionAvailable())) {
    return createStore({ file: path.join(configDir(), 'token'), legacy: OLD_FILES });
  }
  return createStore({
    file: path.join(configDir(), 'token.enc'),
    encode: (token) => safeStorage.encryptStringAsync(token),
    decode: async (data) => (await safeStorage.decryptStringAsync(data)).result,
    legacy,
  });
}

module.exports = { createStore, cliStore, appStore, configDir };
