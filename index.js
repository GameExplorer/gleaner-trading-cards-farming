'use strict';

const { parseArgs } = require('node:util');
const qrcode = require('qrcode-terminal');

const { createAuth } = require('./src/auth.js');
const { fetchGamesWithDrops } = require('./src/badges.js');
const { createClient } = require('./src/client.js');
const { farm, log } = require('./src/farmer.js');
const { Session } = require('./src/session.js');
const { cliStore } = require('./src/token-store.js');
const { Tally } = require('./src/tally.js');

const auth = createAuth(cliStore());

const HELP = `Usage: npm run cli -- [options]

  --list       show games with card drops left, then exit
  --hours <n>  hours a game needs before it drops cards (default 3, use 0 if
               your account gets drops immediately)
  --logout     delete the saved login and exit
  --help       show this help`;

function showQR(url) {
  console.log('Scan this with the Steam mobile app (Steam Guard tab, then "Scan a QR code"):\n');
  qrcode.generate(url, { small: true });
}

async function main() {
  const { values } = parseArgs({
    options: {
      list: { type: 'boolean' },
      hours: { type: 'string', default: '3' },
      logout: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });

  if (values.help) return console.log(HELP);
  if (values.logout) {
    auth.deleteToken();
    return console.log('Saved login deleted.');
  }

  const hoursRequired = Number(values.hours);
  if (!(hoursRequired >= 0)) throw new Error('--hours must be a number, 0 or higher');

  const refreshToken = (await auth.loadToken()) ?? (await auth.loginWithQR(showQR));

  const session = new Session({ auth, createClient, fetchGames: fetchGamesWithDrops, log });
  session.on('expired', () => {
    console.error('The saved login is no longer valid. Run the program again to scan a new QR code.');
    process.exit(1);
  });

  let tally = null;
  const quit = (code) => {
    session.close();
    setTimeout(() => process.exit(code), 1000);
  };
  const stop = () => {
    if (tally) log(`Stopped. ${tally.summary()}`);
    quit(0);
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);

  await session.connect(refreshToken);

  if (values.list) {
    const games = await session.getGames();
    for (const game of games) {
      console.log(`${String(game.drops).padStart(2)} drops  ${game.hours.toFixed(1).padStart(7)} h  ${game.name}`);
    }
    console.log(`\n${games.reduce((sum, game) => sum + game.drops, 0)} drops left across ${games.length} games.`);
  } else {
    await new Promise((resolve) => setTimeout(resolve, session.settleMs));
    tally = new Tally();
    await farm({
      client: session.client,
      getGames: () => session.getGames(),
      isPlayable: () => session.isPlayable(),
      hoursRequired,
      tally,
    });
    log(`Done. ${tally.summary()}`);
  }

  quit(0);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
