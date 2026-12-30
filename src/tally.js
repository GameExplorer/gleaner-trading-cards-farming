'use strict';

function formatDuration(ms) {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'less than a minute';
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

class Tally {
  cards = 0;
  #startedAt = Date.now();
  #seen = new Map();

  update(games) {
    const current = new Map(games.map((game) => [game.appId, game]));
    const dropped = [];

    for (const [appId, before] of this.#seen) {
      const left = current.get(appId)?.drops ?? 0;
      if (left >= before.drops) continue;
      dropped.push({ appId, name: before.name, count: before.drops - left, left });
      this.cards += before.drops - left;
    }

    this.#seen = new Map(games.map(({ appId, name, drops }) => [appId, { name, drops }]));
    return dropped;
  }

  summary() {
    const cards = this.cards === 1 ? '1 card' : `${this.cards} cards`;
    return `${cards} dropped in ${formatDuration(Date.now() - this.#startedAt)}.`;
  }
}

module.exports = { Tally, formatDuration };
