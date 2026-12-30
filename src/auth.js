'use strict';

const { LoginSession, EAuthTokenPlatformType } = require('steam-session');

async function loginWithQR(showQR) {
  const session = new LoginSession(EAuthTokenPlatformType.SteamClient);
  session.loginTimeout = 120_000;

  const finished = new Promise((resolve, reject) => {
    session.on('authenticated', () => resolve(session.refreshToken));
    session.on('timeout', () => reject(new Error('QR code expired.')));
    session.on('error', reject);
  });

  const { qrChallengeUrl } = await session.startWithQR();
  showQR(qrChallengeUrl);

  return finished;
}

function createAuth(store) {
  return {
    ...store,
    async loginWithQR(showQR) {
      const token = await loginWithQR(showQR);
      await store.saveToken(token);
      return token;
    },
  };
}

module.exports = { createAuth };
