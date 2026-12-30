'use strict';

const $ = (id) => document.getElementById(id);

let state = null;
let receivedAt = 0;
let renderedGames = '';
let renderedLog = 0;

function statusText({ phase, connected, blocked, running, games }) {
  if (phase === 'signedOut') return 'Signed out';
  if (phase === 'scanning') return 'Waiting for scan';
  if (phase === 'connecting') return 'Connecting…';
  if (phase === 'stopping') return 'Stopping…';
  if (!connected) return 'Reconnecting…';
  if (blocked) return 'Paused: you are playing elsewhere';
  if (phase === 'ready') return 'Ready';
  if (running.length === 0) return 'Checking…';
  if (running.length === 1) {
    return `Running ${games.find((game) => game.appId === running[0])?.name ?? 'one game'}`;
  }
  return running.length < games.length
    ? `Running ${running.length} of ${games.length} games`
    : `Running all ${running.length} games`;
}

function formatDuration(ms) {
  const minutes = Math.floor(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

function renderSummary() {
  if (!state) return;
  const { games, cards, phase, elapsedMs } = state;
  const parts = [];
  if (games) {
    const drops = games.reduce((sum, game) => sum + game.drops, 0);
    parts.push(`${drops} drops left in ${games.length} games`);
  }
  if (elapsedMs !== null) {
    const since = phase === 'farming' ? Date.now() - receivedAt : 0;
    parts.push(`${cards} dropped in ${formatDuration(elapsedMs + since)}`);
  }
  $('summary').textContent = parts.join(', ');
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function playButton(game, { phase, loading, target, running }) {
  const isCurrent = target === game.appId
    || (target === null && running.length === 1 && running[0] === game.appId);
  const isPlaying = !isCurrent && running.includes(game.appId);
  const label = isCurrent ? 'Stop' : isPlaying ? 'Playing' : 'Play';
  const button = element('button', label, isCurrent ? '' : 'play');
  button.dataset.appId = game.appId;
  button.disabled = isPlaying || loading || (phase !== 'ready' && phase !== 'farming');
  button.setAttribute('aria-label', `${button.textContent} ${game.name}`);
  button.title = isCurrent ? 'Stop farming' : isPlaying ? 'Already running' : 'Run only this game';
  button.addEventListener('click', () => {
    if (isCurrent) farmer.stop();
    else farmer.start(game.appId);
  });
  return button;
}

function gameRow(game) {
  const isRunning = state.running.includes(game.appId);
  const row = document.createElement('tr');
  const cell = document.createElement('td');
  const content = element('div', '', 'game');
  const frame = element('span', '', 'art');

  const art = document.createElement('img');
  art.src = `https://cdn.cloudflare.steamstatic.com/steam/apps/${game.appId}/capsule_184x69.jpg`;
  art.alt = '';
  art.loading = 'lazy';
  art.addEventListener('error', () => { art.style.visibility = 'hidden'; });

  frame.append(art);
  content.append(frame, element('span', game.name));
  cell.append(content);

  const action = element('td', '', 'action');
  action.append(playButton(game, state));
  row.append(
    cell,
    element('td', game.hours.toFixed(1), 'num'),
    element('td', game.drops, 'num'),
    element('td', isRunning ? 'Running' : '', 'state'),
    action,
  );
  return row;
}

function renderGames({ games, running, loading, phase, target }) {
  const key = JSON.stringify([games, running, loading, phase, target]);
  if (key === renderedGames) return;
  renderedGames = key;

  const list = games ?? [];
  const focused = document.activeElement?.dataset.appId;
  const sorted = [...list].sort((a, b) => b.hours - a.hours || a.appId - b.appId);
  $('games').replaceChildren(...sorted.map(gameRow));
  if (focused) document.querySelector(`button[data-app-id="${focused}"]`)?.focus();

  $('empty').hidden = list.length > 0;
  $('empty').textContent = loading ? 'Reading your badge pages…'
    : games ? 'No card drops left.' : 'Game list not loaded yet.';
}

function renderLog(log) {
  const newest = log.at(-1)?.id ?? 0;
  if (newest === renderedLog) return;
  renderedLog = newest;

  $('log').replaceChildren(...log.map(({ time, line }) => {
    const item = document.createElement('li');
    item.append(element('time', new Date(time).toLocaleTimeString()), element('span', line));
    return item;
  }));
  $('log').scrollTop = $('log').scrollHeight;
}

function render() {
  const { phase, qr, error, loading, connected, checkMinutes } = state;
  const signedOut = phase === 'signedOut' || phase === 'scanning';
  const busy = phase === 'farming' || phase === 'stopping';

  $('status').textContent = statusText(state);
  $('error').hidden = !error;
  $('error').textContent = error ?? '';

  $('signin').hidden = !signedOut;
  for (const id of ['toolbar', 'list', 'log']) $(id).hidden = signedOut;

  $('signin-button').hidden = phase !== 'signedOut';
  $('qr-area').hidden = !qr;
  if (qr) $('qr').src = qr;

  $('start').hidden = busy;
  $('start').disabled = phase !== 'ready' || loading;
  $('stop').hidden = !busy;
  $('stop').disabled = phase === 'stopping';
  $('refresh').disabled = phase !== 'ready' || loading || !connected;

  // Leave the field alone while it is being edited.
  if (document.activeElement !== $('check-minutes')) $('check-minutes').value = checkMinutes;

  renderSummary();
  renderGames(state);
  renderLog(state.log);
}

function update(snapshot) {
  state = snapshot;
  receivedAt = Date.now();
  render();
}

$('signin-button').addEventListener('click', () => farmer.signIn());
$('start').addEventListener('click', () => farmer.start());
$('stop').addEventListener('click', () => farmer.stop());
$('refresh').addEventListener('click', () => farmer.refresh());
$('check-minutes').addEventListener('change', async ({ target }) => {
  target.value = await farmer.setCheckMinutes(target.valueAsNumber);
});
$('signout').addEventListener('click', () => {
  if (confirm('Sign out and delete the saved login?')) farmer.signOut();
});

farmer.onState(update);
farmer.getState().then(update);

setInterval(renderSummary, 10_000);
