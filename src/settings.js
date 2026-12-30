'use strict';

const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');

const MIN_CHECK_MINUTES = 5;
const MAX_CHECK_MINUTES = 60;
const DEFAULT_CHECK_MINUTES = 10;

const clampMinutes = (minutes) => (
  Math.min(MAX_CHECK_MINUTES, Math.max(MIN_CHECK_MINUTES, Math.round(minutes)))
);

/** Emits "change" when a setting changes. Without a file, nothing is saved. */
class Settings extends EventEmitter {
  #file;
  #checkMinutes = DEFAULT_CHECK_MINUTES;

  constructor(file = null) {
    super();
    this.#file = file;
    if (!file) return;
    try {
      const { checkMinutes } = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Number.isFinite(checkMinutes)) this.#checkMinutes = clampMinutes(checkMinutes);
    } catch {
      // Missing or damaged: keep the defaults.
    }
  }

  get checkMinutes() {
    return this.#checkMinutes;
  }

  /** Applies even if saving fails, in which case it throws. */
  setCheckMinutes(minutes) {
    if (!Number.isFinite(minutes)) return;
    const checkMinutes = clampMinutes(minutes);
    if (checkMinutes === this.#checkMinutes) return;
    this.#checkMinutes = checkMinutes;
    this.emit('change');

    if (!this.#file) return;
    fs.mkdirSync(path.dirname(this.#file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(this.#file, `${JSON.stringify({ checkMinutes }, null, 2)}\n`);
  }
}

module.exports = { Settings };
