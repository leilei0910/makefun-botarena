// BotArena screens: live arena, replay with seed+hash, leaderboard, version compare, developer page.
import { runSealedBidDuel, DUEL_RULES } from './engine-sealed-bid-duel.js';
import { BUILT_IN_BOTS, botById } from './bots-built-in-strategies.js';
import { runRoundRobinLeague } from './leaderboard-round-robin.js';
import { compareBotVersions } from './version-comparison.js';
import { EXAMPLE_CUSTOM_BOT_SOURCE } from './bot-interface-developer-api.js';
import { exportDuelLogToJson, importDuelLogFromJson, verifyDuelLogByReplaying, downloadDuelLogJson } from './duel-log-export-import.js';
import { MUSE_PRIME_BOT, benchmarkMusePrime, explainMusePrimeDecision } from './champion-muse-prime.js';

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const botOptions = (selected) => BUILT_IN_BOTS.map((b) =>
  `<option value="${b.id}"${b.id === selected ? ' selected' : ''}>${esc(b.name)}</option>`).join('');

const state = {
  screen: 'arena',
  arena: { a: 'muse-prime', b: 'marge', seed: 'arena-2026', step: 48, playing: false, timer: null },
  replay: { a: 'muse-prime', b: 'taktik-v2', seed: 'replay-42', step: 48 },
  league: null, compare: null, imported: null, benchmark: null,
};

function flatEntries(log) {
  return log.playings.flatMap((p) => p.entries.map((e) => ({ ...e, seatBotIds: p.seatBotIds })));
}
function totalsAt(log, step) {
  const entries = flatEntries(log).slice(0, step);
  const totals = { [log.bots.x]: 0, [log.bots.y]: 0 };
  const caps = { [log.bots.x]: DUEL_RULES.startCapacity, [log.bots.y]: DUEL_RULES.startCapacity };
  for (const e of entries) {
    if (e.winnerId) { totals[e.winnerId] += e.profit; caps[e.winnerId] = e.capacitiesAfter[e.winnerSeat]; }
  }
  // capacity display: last entry of current playing per bot
  const last = entries[entries.length - 1];
  if (last) last.seatBotIds.forEach((id, seat) => { caps[id] = last.capacitiesAfter[seat]; });
  return { totals, caps, last };
}

function botCard(bot, score, capacity, bid, isWinner, seatLabel) {
  const pct = Math.round((capacity / DUEL_RULES.startCapacity) * 100);
  return `<section class="bot-card${isWinner ? ' winner' : ''}">
    <div class="bot-name" style="color:${bot.color}">${esc(bot.name)}</div>
    <div class="bot-tag">${esc(bot.tagline)} · ${seatLabel}</div>
    <div class="big-score">${score}</div>
    <div class="bid">Sealed bid: <strong>${bid === null || bid === undefined ? 'PASS' : bid}</strong>${isWinner ? ' 🏆 wins order' : ''}</div>
    <div class="bar"><div style="width:${pct}%;background:${bot.color}"></div></div>
    <div class="cap-label">Capacity left: ${capacity} / ${DUEL_RULES.startCapacity}</div>
  </section>`;
}

function duelView(log, step) {
  const entries = flatEntries(log);
  const { totals, caps, last } = totalsAt(log, step);
  const botX = botById(log.bots.x); const botY = botById(log.bots.y);
  const seatBots = last ? last.seatBotIds.map(botById) : [botX, botY];
  const bidFor = (bot) => {
    if (!last) return null;
    const seat = last.seatBotIds.indexOf(bot.id);
    return seat === -1 ? null : last.bids[seat];
  };
  const order = last || { index: 0, capacity: '–', ceiling: '–', cost: '–', reason: 'Press step to reveal the first sealed bids.' };
  return `
  <div class="versus">
    ${botCard(botX, totals[botX.id], caps[botX.id], bidFor(botX), last && last.winnerId === botX.id, 'Bot X')}
    <section class="order-card">
      <div class="num">Order ${order.index} / 30 · ${esc(last ? last.playing : 'ready')}</div>
      <div class="cap">${order.capacity} units</div>
      <div class="meta">Price ceiling <strong>${order.ceiling}</strong> · cost <strong>${order.cost}</strong> (3/unit)<br>
      Valid bid: integer, &gt; cost, ≤ ceiling, capacity enough.<br>Lowest valid bid wins · seat A wins ties.</div>
      <div class="reason">${esc(order.reason)}${last && last.profit ? `<br>Profit +${last.profit}` : ''}</div>
    </section>
    ${botCard(botY, totals[botY.id], caps[botY.id], bidFor(botY), last && last.winnerId === botY.id, 'Bot Y')}
  </div>
  <div class="progress"><div style="width:${(step / entries.length) * 100}%"></div></div>
  <p class="sub">Step ${step} / ${entries.length} (30 orders × both seat orders) · Seed <strong>${esc(log.seed)}</strong> · Log hash <strong>${log.hash}</strong>
  ${step >= entries.length ? ` · Final: ${botX.name} ${log.totals.x} — ${log.totals.y} ${botY.name} (${log.result === 'draw' ? 'draw' : botById(log.result === 'x' ? log.bots.x : log.bots.y).name + ' wins'})` : ''}</p>
  <table><tr><th>#</th><th>Playing</th><th>Units</th><th>Ceiling</th><th>${esc(seatBots[0].name)} bid</th><th>${esc(seatBots[1].name)} bid</th><th>Winner</th><th>Profit</th></tr>
  ${entries.slice(Math.max(0, step - 8), step).map((e) => `<tr class="${e.winnerId ? 'win' : ''}"><td>${e.index}</td><td>${esc(e.playing)}</td><td>${e.capacity}</td><td>${e.ceiling}</td><td>${e.bids[0] ?? 'PASS'}</td><td>${e.bids[1] ?? 'PASS'}</td><td>${e.winnerId ? esc(botById(e.winnerId).name) : '—'}</td><td>${e.profit}</td></tr>`).join('')}
  </table>`;
}

export function renderArenaScreen(root) {
  const s = state.arena;
  const log = runSealedBidDuel(botById(s.a), botById(s.b), s.seed);
  root.innerHTML = `<h1>Arena — live sealed-bid duel</h1>
  <p class="sub">Two bots bid blind on 30 delivery orders, then the same sequence again with seats swapped. Higher total profit wins.</p>
  <div class="controls">
    <label>Bot X<select id="a">${botOptions(s.a)}</select></label>
    <label>Bot Y<select id="b">${botOptions(s.b)}</select></label>
    <label>Seed<input id="seed" value="${esc(s.seed)}"></label>
    <button class="action" id="new">New duel</button>
    <button class="ghost" id="back">◀ Back</button>
    <button class="ghost" id="step">Step ▶</button>
    <button class="ghost" id="play">${s.playing ? 'Pause' : 'Play'}</button>
    <button class="ghost" id="finish">Finish ⏭</button>
  </div>${duelView(log, s.step)}`;
  const reset = () => { s.a = $('#a').value; s.b = $('#b').value; s.seed = $('#seed').value || 'arena-2026'; s.step = 0; stopPlay(); render(root); };
  $('#new').onclick = reset; $('#a').onchange = reset; $('#b').onchange = reset;
  $('#step').onclick = () => { s.step = Math.min(60, s.step + 1); render(root); };
  $('#back').onclick = () => { s.step = Math.max(0, s.step - 1); render(root); };
  $('#finish').onclick = () => { s.step = 60; stopPlay(); render(root); };
  $('#play').onclick = () => {
    if (s.playing) { stopPlay(); render(root); return; }
    s.playing = true;
    s.timer = setInterval(() => { s.step++; if (s.step >= 60) stopPlay(); render(root); }, 650);
    render(root);
  };
  function stopPlay() { s.playing = false; if (s.timer) clearInterval(s.timer); }
}

export function renderReplayScreen(root) {
  const s = state.replay;
  const log = state.imported || runSealedBidDuel(botById(s.a), botById(s.b), s.seed);
  root.innerHTML = `<h1>Replay — prove it from the seed</h1>
  <p class="sub">Anyone with the seed and the two bots replays the identical log. Step through and read why each order was won or lost.</p>
  <div class="seed-hash"><small>Seed</small>${esc(log.seed)}<small>Log hash</small>${log.hash}</div>
  <div class="controls">
    <label>Bot X<select id="a">${botOptions(s.a)}</select></label>
    <label>Bot Y<select id="b">${botOptions(s.b)}</select></label>
    <label>Seed<input id="seed" value="${esc(s.seed)}"></label>
    <button class="action" id="load">Load replay</button>
    <button class="ghost" id="back">◀ Back</button>
    <button class="ghost" id="step">Step ▶</button>
    <button class="ghost" id="verify">Verify by replaying</button>
    <span id="verdict"></span>
  </div>${duelView(log, s.step)}`;
  $('#load').onclick = () => { state.imported = null; s.a = $('#a').value; s.b = $('#b').value; s.seed = $('#seed').value; s.step = 0; render(root); };
  $('#step').onclick = () => { s.step = Math.min(60, s.step + 1); render(root); };
  $('#back').onclick = () => { s.step = Math.max(0, s.step - 1); render(root); };
  $('#verify').onclick = () => {
    const v = verifyDuelLogByReplaying(log);
    $('#verdict').textContent = v.matches ? `✓ Replay hash matches ${v.replayedHash}` : `✗ Mismatch ${v.replayedHash}`;
  };
}

export function renderLeaderboardScreen(root) {
  if (!state.league) state.league = runRoundRobinLeague(BUILT_IN_BOTS, 'league-2026', 3);
  const { rows, matches } = state.league;
  root.innerHTML = `<h1>Leaderboard — round-robin league</h1>
  <p class="sub">Every bot meets every other bot; each duel plays both seat orders. Win 3 points, draw 1. ${matches.length} duels, seeds league-2026-1…3.</p>
  <div class="controls"><label>League seed<input id="seed" value="league-2026"></label>
  <button class="action" id="run">Run league</button></div>
  <table><tr><th># Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th><th>Points</th><th>Avg score</th><th>Diff</th></tr>
  ${rows.map((r, i) => `<tr class="${i === 0 ? 'win' : ''}"><td>${i + 1}. <strong style="color:${r.bot.color}">${esc(r.bot.name)}</strong> <span class="pill" style="background:${r.bot.color};color:#111">${esc(r.bot.tagline)}</span></td>
    <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td><strong>${r.points}</strong></td><td>${r.avgScore.toFixed(1)}</td><td>${r.diff > 0 ? '+' : ''}${r.diff}</td></tr>`).join('')}
  </table>
  <h2>Recent matches</h2>
  <table><tr><th>Match</th><th>Seed</th><th>Score</th><th>Result</th><th>Hash</th></tr>
  ${matches.slice(-8).map((m) => `<tr><td>${esc(botById(m.x).name)} vs ${esc(botById(m.y).name)}</td><td>${esc(m.seed)}</td><td>${m.totals.x} — ${m.totals.y}</td><td>${m.result === 'draw' ? 'Draw' : esc(botById(m.result === 'x' ? m.x : m.y).name)}</td><td>${m.hash.slice(0, 12)}…</td></tr>`).join('')}
  </table>`;
  $('#run').onclick = () => { state.league = runRoundRobinLeague(BUILT_IN_BOTS, $('#seed').value || 'league-2026', 3); render(root); };
}

function primeBenchmark() {
  if (!state.benchmark) state.benchmark = benchmarkMusePrime(BUILT_IN_BOTS, 200);
  return state.benchmark;
}

function primeDecisionExplainerHtml() {
  // Rebuild the exact visible state Muse Prime faced at one real order, then explain it.
  const log = runSealedBidDuel(MUSE_PRIME_BOT, botById('taktik-v2'), 'cmp-1');
  const playing = log.playings[0];
  const at = 10;
  const entry = playing.entries[at];
  const before = playing.entries.slice(0, at);
  const caps = before.length ? before[before.length - 1].capacitiesAfter : [24, 24];
  const scores = before.length ? before[before.length - 1].scoresAfter : [0, 0];
  const decision = explainMusePrimeDecision({
    seat: 0, order: { index: entry.index, capacity: entry.capacity, ceiling: entry.ceiling },
    cost: entry.cost, ordersLeft: 30 - at, myCapacity: caps[0], opponentCapacity: caps[1],
    myScore: scores[0], opponentScore: scores[1], history: before, rules: { ...DUEL_RULES },
  });
  return `<section class="champion-panel"><h2>🧠 Live decision explainer — order ${entry.index}, Muse Prime vs Taktik v2 (seed cmp-1)</h2>
  <div class="idea-grid">
    <div class="idea"><strong>Order</strong><span>${entry.capacity} units · ceiling ${entry.ceiling} · cost ${entry.cost} · ${30 - at} orders left · capacity ${caps[0]} vs ${caps[1]}</span></div>
    <div class="idea"><strong>Opponent model</strong><span>Predicted rival bid <b>${decision.predictedRivalBid}</b> from ${decision.rivalSamples} revealed bids · rival pass rate ${decision.rivalPassRate}%</span></div>
    <div class="idea"><strong>Capacity shadow price</strong><span>λ = <b>${decision.lambda.toFixed(2)} pts/unit</b> — spending ${entry.capacity} units costs ${(decision.lambda * entry.capacity).toFixed(1)} pts of future orders</span></div>
    <div class="idea"><strong>EV bid shading</strong><span>Best bid EV <b>${decision.evBestBid}</b> vs pass <b>0</b>${decision.winChance !== null ? ` · win chance ${decision.winChance}%` : ''}</span></div>
  </div>
  <p class="reason">👑 ${esc(decision.reason)} Actual rival bid was ${entry.bids[1] ?? 'PASS'} — ${esc(entry.reason)}</p></section>`;
}

export function renderChampionScreen(root) {
  const rows = primeBenchmark();
  root.innerHTML = `<h1>👑 Champion — why Muse Prime wins</h1>
  <p class="sub">Other bots bid a fixed margin. Muse Prime models the rival, prices its own capacity, and shades every bid by expected value. Benchmark below is computed live in your browser: 200 seeds per opponent, both seat orders.</p>
  <table><tr><th>Opponent</th><th>Muse Prime win rate</th><th>Avg score diff</th><th>Avg score</th><th>Draws</th></tr>
  ${rows.map((r) => `<tr class="win"><td><strong style="color:${r.opponent.color}">${esc(r.opponent.name)}</strong></td>
    <td><strong style="color:var(--good)">${(r.winRate * 100).toFixed(1)}%</strong> (${r.wins}/${r.seeds})</td>
    <td><strong>+${r.avgDiff.toFixed(1)}</strong></td><td>${r.avgMine.toFixed(1)} — ${r.avgTheirs.toFixed(1)}</td><td>${r.draws}</td></tr>`).join('')}
  </table>
  <div class="idea-grid">
    <div class="idea"><strong>1 · Opponent model</strong><span>Learns each rival's margin-per-capacity and pass rate from revealed bids, then predicts the next sealed bid.</span></div>
    <div class="idea"><strong>2 · Capacity shadow price</strong><span>Capacity is priced in points (λ per unit). Thin orders are refused while capacity is scarce; the endgame dumps it.</span></div>
    <div class="idea"><strong>3 · EV bid shading</strong><span>Every legal bid is scored P(win) × (profit + denied rival profit − λ·capacity). Best EV wins; passing is EV 0.</span></div>
  </div>
  ${primeDecisionExplainerHtml()}`;
}

export function renderCompareScreen(root) {
  if (!state.compare) {
    state.compare = compareBotVersions(botById('taktik-v2'), botById('muse-prime'),
      [botById('sprint'), botById('marge'), botById('zufall-fix')], ['cmp-1', 'cmp-2', 'cmp-3', 'cmp-4']);
  }
  const c = state.compare;
  const bench = primeBenchmark();
  root.innerHTML = `<h1>👑 Muse Prime vs Taktik v2 — dominance, measured</h1>
  <p class="sub">Live benchmark, 200 seeds each: ${bench.map((r) => `${esc(r.opponent.name)} <strong style="color:var(--good)">${(r.winRate * 100).toFixed(0)}% wins, +${r.avgDiff.toFixed(0)}</strong>`).join(' · ')}</p>
  <p class="sub">${esc(c.botX.name)} vs ${esc(c.botY.name)} against the same 3 opponents on the same seeds (${c.seeds.join(', ')}). Changed orders = orders whose winner flipped between versions.</p>
  <div class="controls">
    <label>Version X<select id="x">${botOptions(c.botX.id)}</select></label>
    <label>Version Y<select id="y">${botOptions(c.botY.id)}</select></label>
    <button class="action" id="run">Compare</button></div>
  <table><tr><th>Opponent</th><th>${esc(c.botX.name)} score</th><th>${esc(c.botY.name)} score</th><th>Diff (Y−X)</th><th>X wins</th><th>Y wins</th><th>Changed orders</th></tr>
  ${c.rows.map((r) => `<tr><td><strong style="color:${r.opponent.color}">${esc(r.opponent.name)}</strong></td><td>${r.xScore}</td><td>${r.yScore}</td>
    <td><strong style="color:${r.diff >= 0 ? 'var(--good)' : 'var(--bad)'}">${r.diff > 0 ? '+' : ''}${r.diff}</strong></td><td>${r.xWins}</td><td>${r.yWins}</td><td>${r.changedOrders} / ${r.totalOrders}</td></tr>`).join('')}
  <tr><td><strong>Total</strong></td><td><strong>${c.totals.xScore}</strong></td><td><strong>${c.totals.yScore}</strong></td>
    <td><strong>${c.totals.diff > 0 ? '+' : ''}${c.totals.diff}</strong></td><td></td><td></td><td><strong>${c.totals.changedOrders}</strong></td></tr></table>
  <p class="sub">${c.totals.diff >= 0 ? `${esc(c.botY.name)} outscores ${esc(c.botX.name)} on identical seeds — the change is real, not seed luck.` : `${esc(c.botY.name)} does not beat ${esc(c.botX.name)} yet on these seeds.`}</p>
  ${primeDecisionExplainerHtml()}`;
  $('#run').onclick = () => {
    state.compare = compareBotVersions(botById($('#x').value), botById($('#y').value),
      [botById('sprint'), botById('marge'), botById('zufall-fix')], ['cmp-1', 'cmp-2', 'cmp-3', 'cmp-4']);
    render(root);
  };
}

export function renderDeveloperScreen(root) {
  const log = runSealedBidDuel(botById('taktik-v2'), botById('sprint'), 'arena-2026');
  root.innerHTML = `<h1>Developer — write a bot, share a replay</h1>
  <p class="sub">A bot is one JS function: it receives the visible state and returns an integer bid, or null to pass.</p>
  <div class="grid2">
    <section><h2>Bot interface</h2><pre>${esc(EXAMPLE_CUSTOM_BOT_SOURCE)}</pre>
    <pre>visibleState = {
  seat, order: { index, capacity, ceiling },
  cost,            // 3 × capacity
  ordersLeft, myCapacity, opponentCapacity,
  myScore, opponentScore, history, rules
}
// Valid: cost &lt; bid ≤ ceiling,
// order.capacity ≤ myCapacity. Else pass (null).</pre></section>
    <section><h2>Duel log export / import (JSON)</h2>
    <p class="sub">Seed <strong>${esc(log.seed)}</strong> · hash <strong>${log.hash}</strong></p>
    <textarea id="logjson">${esc(exportDuelLogToJson(log))}</textarea>
    <p><button class="action" id="download">Download duel log JSON</button>
    <button class="ghost" id="import">Import &amp; verify</button> <span id="msg"></span></p>
    <p class="sub">Import checks the format and recomputes the hash; a tampered log is rejected. Verified logs open in Replay.</p>
    </section>
  </div>`;
  $('#download').onclick = () => downloadDuelLogJson(log);
  $('#import').onclick = () => {
    try {
      const imported = importDuelLogFromJson($('#logjson').value);
      state.imported = imported; state.screen = 'replay'; state.replay.step = 60;
      document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.screen === 'replay'));
      render(root);
    } catch (err) { $('#msg').textContent = `✗ ${err.message}`; }
  };
}

const SCREENS = { arena: renderArenaScreen, champion: renderChampionScreen, replay: renderReplayScreen, leaderboard: renderLeaderboardScreen, compare: renderCompareScreen, developer: renderDeveloperScreen };
export function render(root) { SCREENS[state.screen](root); }
export function mountBotArenaApp(root, tabs) {
  tabs.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-screen]');
    if (!btn) return;
    state.screen = btn.dataset.screen;
    tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
    render(root);
  });
  render(root);
}
