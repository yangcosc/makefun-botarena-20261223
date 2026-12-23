// BotArena duel engine: sealed-bid delivery orders, exactly as the brief lays out.
// A duel is 30 orders played twice with seats swapped; each bot starts each
// playing with 24 capacity units. Lowest valid bid wins; equal bids go to the
// seat with priority (seat A in playing 1, seat B in playing 2 — fixed, shown
// in the UI). A bid is valid only above cost (3/unit), at or below the ceiling,
// and within remaining capacity. Winner earns bid minus cost.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

// Deterministic PRNG (mulberry32) so a seed always yields the same orders.
export function seededRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 orders of a duel: size 1..5 units, ceiling 8..28 points. Ceilings are
// drawn so some large orders sit below cost (no valid bid exists) and some are
// rich; that spread is what separates margin bots from volume bots.
export function ordersForSeed(seed) {
  const rand = seededRandom(seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rand() * 5);
    const ceiling = 8 + Math.floor(rand() * 21);
    orders.push({ index: i, size, ceiling, cost: size * COST_PER_UNIT });
  }
  return orders;
}

function validBid(bid, order, capacityLeft) {
  return Number.isInteger(bid) && bid > order.cost && bid <= order.ceiling
    && order.size <= capacityLeft;
}

// Why a bid did not count, for the replay's "why won/lost" line.
export function bidVerdict(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return 'passed';
  if (!Number.isInteger(bid)) return 'not an integer bid';
  if (order.size > capacityLeft) return `needs ${order.size} capacity, only ${capacityLeft} left`;
  if (bid <= order.cost) return `bid ${bid} not above cost ${order.cost}`;
  if (bid > order.ceiling) return `bid ${bid} above ceiling ${order.ceiling}`;
  return 'valid';
}

// Play one pass over the order sequence. seatBots = [botInSeatA, botInSeatB];
// prioritySeat wins ties. Returns the full order-by-order log.
export function playPass(orders, seatBots, prioritySeat, seed, passNumber) {
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const wins = [0, 0];
  const log = [];
  for (const order of orders) {
    const bids = seatBots.map((bot, seat) => {
      const state = {
        order: { index: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost },
        ordersLeft: ORDERS_PER_DUEL - order.index,
        capacityLeft: capacity[seat],
        opponentCapacityLeft: capacity[1 - seat],
        score: score[seat],
        opponentScore: score[1 - seat],
        seat, pass: passNumber, seed,
        history: log.map((e) => ({ ...e })),
      };
      const bid = bot.bid(state);
      return bid === undefined ? null : bid;
    });
    const ok = bids.map((bid, seat) => validBid(bid, order, capacity[seat]));
    let winner = null;
    if (ok[0] && ok[1]) winner = bids[0] === bids[1] ? prioritySeat : (bids[0] < bids[1] ? 0 : 1);
    else if (ok[0]) winner = 0;
    else if (ok[1]) winner = 1;
    let profit = 0;
    if (winner !== null) {
      profit = bids[winner] - order.cost;
      capacity[winner] -= order.size;
      score[winner] += profit;
      wins[winner] += 1;
    }
    log.push({
      pass: passNumber, index: order.index, size: order.size, ceiling: order.ceiling,
      cost: order.cost, bids, valid: ok,
      verdicts: bids.map((bid, seat) => bidVerdict(bid, order, capacity[seat] + (winner === seat ? order.size : 0))),
      winner, profit,
      capacityAfter: [...capacity], scoreAfter: [...score],
      tie: ok[0] && ok[1] && bids[0] === bids[1],
    });
  }
  return { log, score, capacity, wins };
}

// A full duel: same orders twice, seats swapped, priority follows seat A of
// each pass (so each bot holds tie priority in exactly one pass).
export function runDuel(botA, botB, seed) {
  const orders = ordersForSeed(seed);
  const pass1 = playPass(orders, [botA, botB], 0, seed, 1);
  const pass2 = playPass(orders, [botB, botA], 0, seed, 2);
  // pass2 seats are [B, A]; fold back to [A, B] totals.
  const total = [pass1.score[0] + pass2.score[1], pass1.score[1] + pass2.score[0]];
  const duel = {
    seed, botA: botA.id, botB: botB.id,
    botAName: botA.name, botBName: botB.name,
    orders, pass1, pass2, total,
    winner: total[0] === total[1] ? 'draw' : (total[0] > total[1] ? 'A' : 'B'),
  };
  duel.hash = logHash(duel);
  return duel;
}

// Short stable hash of the duel log (FNV-1a over the canonical log text).
export function logHash(duel) {
  const canonical = JSON.stringify({
    seed: duel.seed, a: duel.botA, b: duel.botB,
    p1: duel.pass1.log.map((e) => [e.bids, e.winner, e.scoreAfter]),
    p2: duel.pass2.log.map((e) => [e.bids, e.winner, e.scoreAfter]),
    total: duel.total,
  });
  let h = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    h ^= canonical.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// Round-robin league: every pair duels once (a duel already covers both seat
// orders). 3 points per win, 1 per draw; average score per duel.
export function runLeague(bots, seed) {
  const table = new Map(bots.map((b) => [b.id, {
    bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scored: 0,
  }]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      const duel = runDuel(bots[i], bots[j], seed + i * 100 + j);
      duels.push(duel);
      const ra = table.get(bots[i].id), rb = table.get(bots[j].id);
      ra.played++; rb.played++;
      ra.scored += duel.total[0]; rb.scored += duel.total[1];
      if (duel.winner === 'draw') { ra.draws++; rb.draws++; ra.points++; rb.points++; }
      else if (duel.winner === 'A') { ra.wins++; rb.losses++; ra.points += 3; }
      else { rb.wins++; ra.losses++; rb.points += 3; }
    }
  }
  const rows = [...table.values()].map((r) => ({ ...r, average: r.scored / r.played }));
  rows.sort((x, y) => y.points - x.points || y.average - x.average || x.bot.name.localeCompare(y.bot.name));
  return { rows, duels };
}

// Version comparison: X and Y each face the same opponents on the same seeds.
// Returns per-opponent totals plus every order whose winner or profit changed.
export function compareVersions(botX, botY, opponents, seeds) {
  const perOpponent = [];
  const changedOrders = [];
  for (const opp of opponents) {
    let xTotal = 0, yTotal = 0, oppVsX = 0, oppVsY = 0;
    for (const seed of seeds) {
      const dx = runDuel(botX, opp, seed);
      const dy = runDuel(botY, opp, seed);
      xTotal += dx.total[0]; yTotal += dy.total[0];
      oppVsX += dx.total[1]; oppVsY += dy.total[1];
      for (const passNo of [1, 2]) {
        const lx = dx[`pass${passNo}`].log, ly = dy[`pass${passNo}`].log;
        for (let i = 0; i < ORDERS_PER_DUEL; i++) {
          const ex = lx[i], ey = ly[i];
          // Seat of the compared bot: pass1 seat A, pass2 seat B.
          const seat = passNo === 1 ? 0 : 1;
          const xWon = ex.winner === seat, yWon = ey.winner === seat;
          const xProfit = xWon ? ex.profit : 0, yProfit = yWon ? ey.profit : 0;
          if (xWon !== yWon || xProfit !== yProfit) {
            changedOrders.push({
              opponent: opp.name, seed, pass: passNo, index: i,
              size: ex.size, ceiling: ex.ceiling, cost: ex.cost,
              xBid: ex.bids[seat], yBid: ey.bids[seat],
              xProfit, yProfit, delta: yProfit - xProfit,
            });
          }
        }
      }
    }
    perOpponent.push({ opponent: opp, xTotal, yTotal, oppVsX, oppVsY, delta: yTotal - xTotal });
  }
  const xSum = perOpponent.reduce((s, r) => s + r.xTotal, 0);
  const ySum = perOpponent.reduce((s, r) => s + r.yTotal, 0);
  changedOrders.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return { perOpponent, changedOrders, xSum, ySum, delta: ySum - xSum };
}
