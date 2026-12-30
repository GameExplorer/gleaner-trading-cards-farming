'use strict';

const cheerio = require('cheerio');

const PAGE_DELAY_MS = 1500;

function parseBadgePage(html) {
  const $ = cheerio.load(html);
  const games = [];

  $('div.badge_row_inner').each((_, row) => {
    const stats = $(row).find('div.badge_title_stats_content');
    // Only game badges have this dialog; event and community badges do not.
    // Its id looks like card_drop_info_gamebadge_<appid>_<...>
    const dialogId = stats.find('div.card_drop_info_dialog').attr('id') || '';
    const appId = Number(dialogId.split('_')[4]);
    if (!appId) return;

    const drops = Number(stats.find('span.progress_info_bold').text().match(/\d+/)?.[0] ?? 0);
    if (drops === 0) return;

    // "1,234.5 hrs on record", or empty for a game never played
    const playtime = stats.find('div.badge_title_stats_playtime').text().replaceAll(',', '');
    const hours = Number(playtime.match(/\d+(\.\d+)?/)?.[0] ?? 0);

    const title = $(row).find('div.badge_title').clone();
    title.find('.badge_view_details').remove();
    const name = title.text().replace(/\s+/g, ' ').trim() || `App ${appId}`;

    games.push({ appId, name, drops, hours });
  });

  const pageNumbers = $('a.pagelink').map((_, a) => Number($(a).text())).get().filter(Boolean);

  return { games, pages: Math.max(1, ...pageNumbers) };
}

function isLoggedInAs(html, steamId) {
  return html.includes(`g_steamID = "${steamId}"`);
}

class NotLoggedInError extends Error {}

async function fetchGamesWithDrops(steamId, cookies) {
  const cookie = [...cookies, 'Steam_Language=english'].join('; ');

  async function fetchPage(page) {
    const url = `https://steamcommunity.com/profiles/${steamId}/badges/?l=english&p=${page}`;
    const response = await fetch(url, { headers: { cookie }, signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`Badge page ${page} returned HTTP ${response.status}`);

    const html = await response.text();
    if (!isLoggedInAs(html, steamId)) throw new NotLoggedInError('Web session is not logged in');
    return parseBadgePage(html);
  }

  const first = await fetchPage(1);
  const games = new Map(first.games.map((game) => [game.appId, game]));

  for (let page = 2; page <= first.pages; page++) {
    await new Promise((resolve) => setTimeout(resolve, PAGE_DELAY_MS));
    for (const game of (await fetchPage(page)).games) games.set(game.appId, game);
  }

  return [...games.values()];
}

module.exports = { parseBadgePage, isLoggedInAs, fetchGamesWithDrops, NotLoggedInError };
