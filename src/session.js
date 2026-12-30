'use strict';

const { EventEmitter } = require('node:events');

const { BAD_TOKEN, RateLimitExceeded } = require('./client.js');
const { NotLoggedInError } = require('./badges.js');

// Steam reports "playing elsewhere" shortly after login; wait this long for it.
const SETTLE_MS = 5_000;
const WEB_SESSION_TIMEOUT_MS = 60_000;

class Session extends EventEmitter {
  #auth;
  #fetchGames;
  #log;
  #loggedOn = false;
  #blocked = false;
  #readyAt = 0;
  #cookies = null;
  #retry = null;
  #closed = false;

  constructor({ auth, createClient, fetchGames, log }) {
    super();
    this.#auth = auth;
    this.#fetchGames = fetchGames;
    this.#log = log;
    this.client = createClient();

    const { client } = this;
    client.on('refreshToken', async (token) => {
      try {
        await auth.saveToken(token);
      } catch (err) {
        log(`Could not save the renewed login: ${err.message}`);
      }
    });
    client.on('webSession', (_, cookies) => { this.#cookies = cookies; });
    client.on('playingState', (blocked) => {
      this.#blocked = blocked;
      this.emit('status');
    });
    client.on('disconnected', () => {
      this.#loggedOn = false;
      this.emit('status');
    });
    client.on('loggedOn', () => {
      this.#loggedOn = true;
      this.#blocked = false;
      this.#readyAt = Date.now() + SETTLE_MS;
      this.#log('Logged in to Steam.');
      this.emit('status');
    });
    client.on('error', (err) => this.#onError(err));
  }

  get loggedOn() { return this.#loggedOn; }
  get blocked() { return this.#blocked; }
  get settleMs() { return Math.max(0, this.#readyAt - Date.now()); }

  isPlayable() {
    return this.#loggedOn && !this.#blocked && this.settleMs === 0;
  }

  async connect(refreshToken) {
    // No time limit here: the error handler retries a failed login.
    const firstSession = new Promise((resolve) => this.client.once('webSession', resolve));
    this.client.logOn({ refreshToken });
    await firstSession;
  }

  async getGames() {
    this.#requireConnection();
    if (!this.#cookies) await this.#nextWebSession();
    this.#requireConnection();
    const steamId = this.client.steamID.getSteamID64();

    try {
      return await this.#fetchGames(steamId, this.#cookies);
    } catch (err) {
      if (!(err instanceof NotLoggedInError)) throw err;
      // Web cookies expire after about a day.
      this.#requireConnection();
      const refreshed = this.#nextWebSession();
      this.client.webLogOn();
      await refreshed;
      return this.#fetchGames(steamId, this.#cookies);
    }
  }

  close() {
    this.#closed = true;
    this.#loggedOn = false;
    clearTimeout(this.#retry);
    if (this.client.steamID) this.client.gamesPlayed([]);
    this.client.logOff();
  }

  #requireConnection() {
    if (!this.#loggedOn) throw new Error('not connected to Steam');
  }

  #nextWebSession() {
    return new Promise((resolve, reject) => {
      const onSession = () => { clearTimeout(timer); resolve(); };
      const timer = setTimeout(() => {
        this.client.removeListener('webSession', onSession);
        reject(new Error('Timed out waiting for a Steam web session'));
      }, WEB_SESSION_TIMEOUT_MS);
      this.client.once('webSession', onSession);
    });
  }

  #onError(err) {
    this.#loggedOn = false;
    this.#cookies = null;
    if (this.#closed) return;

    if (BAD_TOKEN.has(err.eresult)) {
      this.#auth.deleteToken();
      this.emit('expired');
      return;
    }

    const minutes = err.eresult === RateLimitExceeded ? 30 : 2;
    this.#log(`Steam error: ${err.message}. Logging in again in ${minutes} minutes.`);
    clearTimeout(this.#retry);
    this.#retry = setTimeout(
      async () => {
        const refreshToken = await this.#auth.loadToken();
        if (!this.#closed) this.client.logOn({ refreshToken });
      },
      minutes * 60_000,
    );
    this.emit('status');
  }
}

module.exports = { Session };
