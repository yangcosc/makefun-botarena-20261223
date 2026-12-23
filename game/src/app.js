// BotArena UI: arena (live duel), replay, leaderboard, version comparison,
// developer page. Every screen is driven by the real duel engine — the same
// runDuel / runLeague / compareVersions a developer imports from src/.

import { runDuel, runLeague, compareVersions, ORDERS_PER_DUEL, START_CAPACITY } from './duel-engine.js';
import { BUILT_IN_BOTS, VERSION_PAIR, botById } from './bots.js';
import { exportDuelLog, importDuelLog, downloadDuelLog } from './duel-log.js';

const $ = (sel, root = document) => root.querySelector(sel);
const params = new URLSearchParams(location.search);
const state = {
  botA: params.get('a') || 'taktik-v1',
  botB: params.get('b') || 'marge',
  seed: Number(params.get('seed') || 42),
  step: 0, // orders revealed in the arena, 0..60 (two passes of 30)
  playing: false,
  replayStep: Number(params.get('step') || 17),
  leagueSeed: 7,
};
let duel = runDuel(botById(state.botA), botById(state.botB), state.seed);
let timer = null;

// Flat timeline across both passes; pass 2 seats are [B, A], shown as [A, B].
function timeline(d) {
  const rows = [];
  for (const e of d.pass1.log) rows.push({ ...e, seatOfA: 0 });
  for (const e of d.pass2.log) rows.push({ ...e, seatOfA: 1 });
  return rows;
}
const rows = () => timeline(duel);
// Running totals for [A, B] after k revealed orders.
function totalsAt(k) {
  const r = rows();
  let a = 0, b = 0, capA = START_CAPACITY, capB = START_CAPACITY;
  for (let i = 0; i < k; i++) {
    const e = r[i];
    if (e.winner !== null) {
      if (e.winner === e.seatOfA) a += e.profit; else b += e.profit;
    }
    capA = e.capacityAfter[e.seatOfA];
    capB = e.capacityAfter[1 - e.seatOfA];
    if (i === ORDERS_PER_DUEL - 1 && k > ORDERS_PER_DUEL) { capA = START_CAPACITY; capB = START_CAPACITY; }
  }
  return { a, b, capA, capB };
}
const bidText = (bid) => (bid === null ? 'PASS' : String(bid));

function botOptions(selected) {
  return [...BUILT_IN_BOTS, VERSION_PAIR[1]]
    .map((b) => `<option value="${b.id}"${b.id === selected ? ' selected' : ''}>${b.name}</option>`).join('');
}

function seedHashBar(note) {
  return `<div class="seedhash">
    <div><div class="k">Seed</div><div class="v">${duel.seed}</div></div>
    <div><div class="k">Duel log hash</div><div class="v hash">#${duel.hash}</div></div>
    <div class="note">${note}</div>
  </div>`;
}

function botCard(bot, seatLabel, score, capacity, winning) {
  return `<div class="botcard${winning ? ' winning' : ''}">
    <div class="seat">${seatLabel}</div>
    <div class="name">${bot.name}</div>
    <div class="blurb">${bot.blurb}</div>
    <div class="stats">
      <div><div class="n">${score}</div><div class="l">points</div></div>
      <div><div class="n">${capacity}</div><div class="l">capacity left</div></div>
    </div>
    <div class="capbar"><i style="width:${(capacity / START_CAPACITY) * 100}%"></i></div>
  </div>`;
}

function orderPanel(e, heading) {
  if (!e) return `<div class="orderpanel"><h3>${heading}</h3>
    <div class="whyline">Press play or step to reveal the first sealed bids.</div></div>`;
  const aSeat = e.seatOfA, bSeat = 1 - aSeat;
  const bidBox = (bot, seat) => `<div class="bid${e.winner === seat ? ' won' : ''}">
      <div class="who">${bot.name} — sealed bid</div>
      <div class="amount">${bidText(e.bids[seat])}</div>
      <div class="why">${e.valid[seat] ? `valid · profit if it wins: ${e.bids[seat] - e.cost}` : e.verdicts[seat]}</div>
    </div>`;
  let why;
  if (e.winner === null) why = `<b>Nobody takes it.</b> No valid bid above cost ${e.cost} within the ceiling ${e.ceiling}.`;
  else {
    const winnerBot = e.winner === aSeat ? botById(duel.botA) : botById(duel.botB);
    why = `<b>${winnerBot.name} wins</b> at ${e.bids[e.winner]}, profit ${e.profit} pts, spends ${e.size} capacity.` +
      (e.tie ? ' Equal bids — seat priority (seat A this pass) decides.' : '');
  }
  return `<div class="orderpanel">
    <h3>${heading} — pass ${e.pass} of 2${e.pass === 2 ? ' (seats swapped)' : ''}, order ${e.index + 1} of ${ORDERS_PER_DUEL}</h3>
    <div class="orderfacts">
      <span>Size <b>${e.size}</b> units</span>
      <span>Ceiling <b>${e.ceiling}</b> pts</span>
      <span>Cost <b>${e.cost}</b> pts</span>
      <span>Margin on table <b>${e.ceiling - e.cost}</b> pts</span>
    </div>
    <div class="bidrow">${bidBox(botById(duel.botA), aSeat)}${bidBox(botById(duel.botB), bSeat)}</div>
    <div class="whyline">${why}</div>
  </div>`;
}

function strip(k) {
  return `<div class="strip">${rows().map((e, i) => {
    const cls = i >= k ? '' : e.winner === null ? 'none' : e.winner === e.seatOfA ? 'a' : 'b';
    return `<i class="${cls}${i === k - 1 ? ' cur' : ''}" title="pass ${e.pass} order ${e.index + 1}"></i>`;
  }).join('')}</div>`;
}

function logTable(k, clickable) {
  const body = rows().slice(0, k).map((e, i) => {
    const aSeat = e.seatOfA;
    const winner = e.winner === null ? '<span class="pass">nobody</span>'
      : e.winner === aSeat ? `<span class="win">${duel.botAName}</span>` : `<span class="win">${duel.botBName}</span>`;
    return `<tr class="${i === k - 1 ? 'cur' : ''}${clickable ? ' clickable' : ''}" data-step="${i + 1}">
      <td>${e.pass}.${e.index + 1}</td><td>${e.size}</td><td>${e.ceiling}</td><td>${e.cost}</td>
      <td>${bidText(e.bids[aSeat])}</td><td>${bidText(e.bids[1 - aSeat])}</td>
      <td>${winner}</td><td>${e.winner === null ? '—' : '+' + e.profit}</td>
      <td>${e.capacityAfter[aSeat]} / ${e.capacityAfter[1 - aSeat]}</td></tr>`;
  }).join('');
  return `<table><thead><tr><th>Order</th><th>Size</th><th>Ceiling</th><th>Cost</th>
    <th>${duel.botAName} bid</th><th>${duel.botBName} bid</th><th>Winner</th><th>Profit</th>
    <th>Capacity A / B</th></tr></thead><tbody>${body}</tbody></table>`;
}

// ---------- Arena ----------
function renderArena() {
  const k = state.step;
  const t = totalsAt(k);
  const done = k >= ORDERS_PER_DUEL * 2;
  const verdict = done
    ? (duel.winner === 'draw' ? `Draw ${duel.total[0]}–${duel.total[1]}`
      : `${duel.winner === 'A' ? duel.botAName : duel.botBName} wins the duel ${duel.total[0]}–${duel.total[1]}`)
    : `${k} of ${ORDERS_PER_DUEL * 2} orders revealed`;
  $('#screen-arena').innerHTML = `
    <div class="controls">
      <div><label>Bot A</label><select id="selA">${botOptions(state.botA)}</select></div>
      <div><label>Bot B</label><select id="selB">${botOptions(state.botB)}</select></div>
      <div><label>Seed</label><input id="seedIn" type="number" value="${state.seed}"></div>
      <button class="act" id="newDuel">New duel</button>
      <button class="ghost" id="randomSeed">Random seed</button>
    </div>
    ${seedHashBar(`Same seed + same bots always replay<br>to this exact log hash.`)}
    <div class="versus">
      ${botCard(botById(duel.botA), 'Bot A · tie priority in pass 1', t.a, t.capA, t.a > t.b)}
      <div class="vs">VS</div>
      ${botCard(botById(duel.botB), 'Bot B · tie priority in pass 2', t.b, t.capB, t.b > t.a)}
    </div>
    ${orderPanel(k > 0 ? rows()[k - 1] : null, 'Live duel')}
    <div class="transport">
      <button class="ghost" id="toStart">⏮</button>
      <button class="ghost" id="stepBack">◀ Step</button>
      <button class="act" id="playPause">${state.playing ? '⏸ Pause' : '▶ Play'}</button>
      <button class="ghost" id="stepFwd">Step ▶</button>
      <button class="ghost" id="toEnd">⏭ Finish</button>
      <span class="pos">${verdict}</span>
    </div>
    ${strip(k)}
    ${k > 0 ? logTable(k, false) : ''}`;
  const restart = () => {
    state.botA = $('#selA').value; state.botB = $('#selB').value;
    state.seed = Number($('#seedIn').value) || 0;
    duel = runDuel(botById(state.botA), botById(state.botB), state.seed);
    state.step = 0; stopPlay(); renderArena(); renderReplay();
  };
  $('#newDuel').onclick = restart;
  $('#randomSeed').onclick = () => { $('#seedIn').value = Math.floor(Math.random() * 100000); restart(); };
  $('#toStart').onclick = () => { state.step = 0; stopPlay(); renderArena(); };
  $('#stepBack').onclick = () => { state.step = Math.max(0, state.step - 1); stopPlay(); renderArena(); };
  $('#stepFwd').onclick = () => { state.step = Math.min(60, state.step + 1); stopPlay(); renderArena(); };
  $('#toEnd').onclick = () => { state.step = 60; stopPlay(); renderArena(); };
  $('#playPause').onclick = () => (state.playing ? (stopPlay(), renderArena()) : startPlay());
}
function startPlay() {
  if (state.step >= 60) state.step = 0;
  state.playing = true;
  timer = setInterval(() => {
    state.step++;
    if (state.step >= 60) stopPlay();
    renderArena();
  }, 650);
  renderArena();
}
function stopPlay() { state.playing = false; if (timer) clearInterval(timer); timer = null; }

// ---------- Replay ----------
function renderReplay() {
  const k = Math.max(1, Math.min(60, state.replayStep));
  state.replayStep = k;
  const e = rows()[k - 1];
  $('#screen-replay').innerHTML = `
    <h2>Replay — ${duel.botAName} vs ${duel.botBName}</h2>
    <p class="sub">Rebuilt from the seed alone. Step through every order and see why it was won or lost.
    Final: ${duel.botAName} ${duel.total[0]} — ${duel.total[1]} ${duel.botBName}.</p>
    ${seedHashBar(`Re-running seed ${duel.seed} reproduces<br>log hash #${duel.hash} exactly.`)}
    ${orderPanel(e, 'Replay')}
    <div class="transport">
      <button class="ghost" id="rBack">◀ Prev order</button>
      <button class="ghost" id="rFwd">Next order ▶</button>
      <span class="pos">order ${k} of 60 · click any log row to jump</span>
    </div>
    ${strip(k)}
    ${logTable(60, true)}`;
  $('#rBack').onclick = () => { state.replayStep = k - 1; renderReplay(); };
  $('#rFwd').onclick = () => { state.replayStep = k + 1; renderReplay(); };
  document.querySelectorAll('#screen-replay tr.clickable').forEach((tr) => {
    tr.onclick = () => { state.replayStep = Number(tr.dataset.step); renderReplay(); };
  });
}

// ---------- Leaderboard ----------
function renderLeague() {
  const { rows: table } = runLeague(BUILT_IN_BOTS, state.leagueSeed);
  const medals = ['🥇', '🥈', '🥉'];
  $('#screen-league').innerHTML = `
    <h2>Leaderboard — round-robin league</h2>
    <p class="sub">Every built-in bot duels every other (each duel covers both seat orders).
    3 points per win, 1 per draw. League seed ${state.leagueSeed}.</p>
    <div class="controls">
      <div><label>League seed</label><input id="leagueSeed" type="number" value="${state.leagueSeed}"></div>
      <button class="act" id="runLeague">Run league</button>
    </div>
    <table><thead><tr><th>#</th><th>Bot</th><th>Played</th><th>Wins</th><th>Draws</th>
      <th>Losses</th><th>League points</th><th>Avg score / duel</th></tr></thead>
    <tbody>${table.map((r, i) => `<tr>
      <td class="medal">${medals[i] || i + 1}</td><td><b>${r.bot.name}</b></td>
      <td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td>
      <td><b>${r.points}</b></td><td>${r.average.toFixed(1)}</td></tr>`).join('')}
    </tbody></table>
    <div class="rules">${BUILT_IN_BOTS.map((b) => `<b>${b.name}:</b> ${b.blurb}`).join('<br>')}</div>`;
  $('#runLeague').onclick = () => { state.leagueSeed = Number($('#leagueSeed').value) || 0; renderLeague(); };
}

// ---------- Version comparison ----------
function renderCompare() {
  const [x, y] = VERSION_PAIR;
  const opponents = [botById('sprint'), botById('marge'), botById('fels')];
  const seeds = [11, 12, 13];
  const cmp = compareVersions(x, y, opponents, seeds);
  const delta = (d) => `<span class="${d > 0 ? 'delta-pos' : d < 0 ? 'delta-neg' : ''}">${d > 0 ? '+' : ''}${d}</span>`;
  $('#screen-compare').innerHTML = `
    <h2>Version comparison — ${x.name} → ${y.name}</h2>
    <p class="sub">Both versions face the same three opponents on the same seeds (${seeds.join(', ')}),
    so every difference is the tuning change, not luck. ${y.blurb}</p>
    <table><thead><tr><th>Opponent</th><th>${x.name} total</th><th>${y.name} total</th>
      <th>Difference</th><th>Opponent vs ${x.name}</th><th>Opponent vs ${y.name}</th></tr></thead>
    <tbody>${cmp.perOpponent.map((r) => `<tr><td><b>${r.opponent.name}</b></td>
      <td>${r.xTotal}</td><td>${r.yTotal}</td><td>${delta(r.delta)}</td>
      <td>${r.oppVsX}</td><td>${r.oppVsY}</td></tr>`).join('')}
      <tr><td><b>All opponents</b></td><td><b>${cmp.xSum}</b></td><td><b>${cmp.ySum}</b></td>
      <td>${delta(cmp.delta)}</td><td></td><td></td></tr></tbody></table>
    <h2 style="margin-top:22px">Orders where the result changed (${cmp.changedOrders.length})</h2>
    <p class="sub">Biggest swings first. Profit is what the compared bot earned on that order.</p>
    <table><thead><tr><th>Opponent</th><th>Seed</th><th>Order</th><th>Size</th><th>Ceiling</th>
      <th>${x.name} bid → profit</th><th>${y.name} bid → profit</th><th>Swing</th></tr></thead>
    <tbody>${cmp.changedOrders.slice(0, 14).map((c) => `<tr>
      <td>${c.opponent}</td><td>${c.seed}</td><td>${c.pass}.${c.index + 1}</td>
      <td>${c.size}</td><td>${c.ceiling}</td>
      <td>${bidText(c.xBid)} → ${c.xProfit}</td><td>${bidText(c.yBid)} → ${c.yProfit}</td>
      <td>${delta(c.delta)}</td></tr>`).join('')}</tbody></table>`;
}

// ---------- Developer ----------
function renderDev() {
  $('#screen-dev').innerHTML = `
    <h2>Developer — write your own bot</h2>
    <p class="sub">A bot is a JavaScript function that receives the visible state and returns a bid or pass.
    Add it to <code>game/src/bots.js</code> and it appears in every picker and the league.</p>
    <div class="grid2">
      <pre>// game/src/bots.js — the bot interface
export const myBot = {
  id: 'my-bot', name: 'MyBot', version: 'v1',
  blurb: 'What it does, in one line.',
  bid(state) {
    // state.order: { index, size, ceiling, cost }
    // state.ordersLeft (incl. this one)
    // state.capacityLeft / opponentCapacityLeft
    // state.score / opponentScore
    // state.seat, state.pass, state.seed
    // state.history: this pass so far
    const { cost, ceiling } = state.order;
    if (ceiling - cost &lt; 3) return null; // pass
    return cost + 2; // hidden integer bid
  },
};
// Rules the engine enforces: bid must be an
// integer above cost, at or below the ceiling,
// and the order must fit your capacity left.
// Deterministic bots only: derive any randomness
// from state.seed (see Zufall-fix), never
// Math.random, or replays will not reproduce.</pre>
      <div>
        <h3 style="margin-top:0">Duel log export / import</h3>
        <p class="sub">Export the current duel (${duel.botAName} vs ${duel.botBName}, seed ${duel.seed},
        hash #${duel.hash}) as JSON, or paste a log to import it — import re-runs the seed
        and verifies the hash before replaying.</p>
        <div class="controls">
          <button class="act" id="exportBtn">Export duel log JSON</button>
          <button class="ghost" id="fillBtn">Show in box</button>
        </div>
        <textarea id="logBox" placeholder="Paste a botarena-duel-log/v1 JSON here"></textarea>
        <div class="controls" style="margin-top:10px">
          <button class="act" id="importBtn">Import &amp; verify</button>
          <span id="importMsg" class="sub" style="margin:0"></span>
        </div>
      </div>
    </div>`;
  $('#exportBtn').onclick = () => downloadDuelLog(duel);
  $('#fillBtn').onclick = () => { $('#logBox').value = exportDuelLog(duel); };
  $('#importBtn').onclick = () => {
    try {
      const { duel: imported, verified, claimedHash } = importDuelLog($('#logBox').value);
      duel = imported;
      state.botA = duel.botA; state.botB = duel.botB; state.seed = duel.seed; state.step = 60;
      $('#importMsg').textContent = verified
        ? `Verified: re-running seed ${duel.seed} reproduces hash #${duel.hash}. Loaded into Arena + Replay.`
        : `Hash mismatch (log claims #${claimedHash}, seed re-runs to #${duel.hash}) — loaded the re-run, not the claim.`;
      renderArena(); renderReplay();
    } catch (err) {
      $('#importMsg').textContent = `Import failed: ${err.message}`;
    }
  };
}

// ---------- Tabs + screenshot states ----------
function show(name) {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.screen === name));
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${name}`));
}
document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => show(b.dataset.screen); });

renderArena(); renderReplay(); renderLeague(); renderCompare(); renderDev();
const shot = params.get('shot');
if (shot === 'arena') { state.step = Number(params.get('step') || 23); renderArena(); show('arena'); }
else if (shot === 'replay') show('replay');
else if (shot === 'league') show('league');
else if (shot === 'compare') show('compare');
else if (shot === 'dev') show('dev');
