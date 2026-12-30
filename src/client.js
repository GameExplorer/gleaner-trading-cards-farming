'use strict';

const SteamUser = require('steam-user');

const BAD_TOKEN = new Set([
  SteamUser.EResult.InvalidPassword,
  SteamUser.EResult.AccessDenied,
  SteamUser.EResult.Expired,
  SteamUser.EResult.Revoked,
]);

const createClient = () => new SteamUser({ autoRelogin: true, renewRefreshTokens: true });

module.exports = { createClient, BAD_TOKEN, RateLimitExceeded: SteamUser.EResult.RateLimitExceeded };
