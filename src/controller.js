'use strict';

const { EventEmitter } = require('node:events');

const { farm } = require('./farmer.js');
const { Session } = require('./session.js');
const { Settings } = require('./settings.js');
const { Tally } = require('./tally.js');

const LOG_LINES = 200;

class Controller extends EventEmitter {
  #options;
  #settings;
  #session = null;
  #run = null;
  #tally = null;
  #endedAt = null;
  #startedAt = null;
  #lastLogId = 0;

  #state = {
    phase: 'signedOut',
    qr: null,
    games: null,
    loading: false,
    running: [],
    target: null,
    error: null,
    log: [],
  };

  constructor(options) {
    super();
    this.#options = options;
    this.#settings = options.settings ?? new Settings();
  }

  snapshot() {
    const session = this.#session;
    return {
      ...this.#state,
      connected: session?.loggedOn ?? false,
      blocked: session?.blocked ?? false,
      checkMinutes: this.#settings.checkMinutes,
      cards: this.#tally?.cards ?? null,
      elapsedMs: this.#startedAt ? (this.#endedAt ?? Date.now()) - this.#startedAt : null,
    };
  }

  async resume() {
    this.#set({ phase: 'connecting' });
    try {
      const token = await this.#options.auth.loadToken();
      if (token) await this.#connect(token);
      else this.#set({ phase: 'signedOut' });
    } catch (err) {
      this.#reset(`Could not read the saved login: ${err.message}`);
    }
  }

  signIn() {
    if (this.#state.phase !== 'signedOut') return;
    this.#set({ phase: 'scanning', error: null, qr: null });

    this.#options.auth
      .loginWithQR(async (url) => this.#set({ qr: await this.#options.qrImage(url) }))
      .then((token) => this.#connect(token))
      .catch((err) => this.#set({ phase: 'signedOut', qr: null, error: err.message }));
  }

  async signOut() {
    if (this.#state.phase === 'scanning') return;
    await this.stop();
    this.#options.auth.deleteToken();
    this.#reset(null);
    this.#log('Signed out and deleted the saved login.');
  }

  async refresh() {
    const session = this.#session;
    if (this.#state.phase !== 'ready' || this.#state.loading) return;

    this.#set({ loading: true, error: null });
    try {
      const games = await session.getGames();
      if (session === this.#session) this.#set({ games, loading: false });
    } catch (err) {
      if (session === this.#session) {
        this.#set({ loading: false, error: `Could not read the badge pages: ${err.message}` });
      }
    }
  }

  async start(appId = null) {
    if (this.#state.phase === 'farming') {
      // The new run reads the badge pages anyway, so do not read them twice.
      this.#run.replaced = true;
      await this.stop();
    }
    if (this.#state.phase !== 'ready') return;

    const run = { abort: new AbortController(), replaced: false };
    this.#run = run;
    this.#set({ phase: 'farming', target: appId, error: null });
    run.done = this.#farm(this.#session, run);
  }

  async stop() {
    const run = this.#run;
    if (!run) return;
    this.#set({ phase: 'stopping' });
    run.abort.abort();
    await run.done;
  }

  /** Returns the interval now in use, which is kept within the allowed range. */
  setCheckMinutes(minutes) {
    try {
      this.#settings.setCheckMinutes(minutes);
    } catch (err) {
      this.#log(`Could not save the settings: ${err.message}`);
    }
    this.#changed();
    return this.#settings.checkMinutes;
  }

  close() {
    this.#run?.abort.abort();
    this.#session?.close();
  }

  async #connect(token) {
    const { auth, createClient, fetchGames } = this.#options;
    this.#set({ phase: 'connecting', qr: null, error: null });

    const session = new Session({ auth, createClient, fetchGames, log: (line) => this.#log(line) });
    this.#session = session;
    session.on('status', () => this.#changed());
    session.on('expired', () => this.#reset('The saved login is no longer valid. Sign in again.'));

    try {
      await session.connect(token);
    } catch (err) {
      this.#reset(`Could not connect to Steam: ${err.message}`);
      return;
    }
    if (session !== this.#session) return;

    this.#set({ phase: 'ready' });
    await this.refresh();
  }

  async #farm(session, run) {
    const { signal } = run.abort;
    const { target } = this.#state;
    const tally = new Tally();
    // The login can end while a badge page is still loading.
    const update = (changes) => { if (session === this.#session) this.#set(changes); };
    this.#tally = tally;
    this.#startedAt = Date.now();
    this.#endedAt = null;

    try {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, session.settleMs);
        signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
      });

      await farm({
        client: session.client,
        getGames: () => session.getGames(),
        isPlayable: () => session.isPlayable(),
        hoursRequired: 0,
        together: target === null,
        only: target,
        tally,
        settings: this.#settings,
        signal,
        log: (line) => this.#log(line),
        onGames: (games) => update({ games }),
        onRunning: (running) => update({ running }),
      });

      // Count anything that dropped between the last check and the stop.
      if (signal.aborted && !run.replaced && session === this.#session && session.loggedOn) {
        const games = await session.getGames();
        tally.update(games);
        update({ games });
      }
    } catch (err) {
      update({ error: err.message });
    }

    if (session !== this.#session) return;
    this.#run = null;

    this.#endedAt = Date.now();
    this.#log(`${signal.aborted ? 'Stopped' : 'Done'}. ${tally.summary()}`);
    this.#set({ phase: 'ready', running: [], target: null });
  }

  #reset(error) {
    this.#run?.abort.abort();
    this.#run = null;
    this.#session?.close();
    this.#session = null;
    this.#tally = null;
    this.#startedAt = null;
    this.#endedAt = null;
    this.#set({ phase: 'signedOut', qr: null, games: null, loading: false, running: [], target: null, error });
  }

  #log(line) {
    const entry = { id: ++this.#lastLogId, time: Date.now(), line };
    this.#set({ log: [...this.#state.log, entry].slice(-LOG_LINES) });
  }

  #set(changes) {
    Object.assign(this.#state, changes);
    this.#changed();
  }

  #changed() {
    this.emit('change');
  }
}

module.exports = { Controller };
