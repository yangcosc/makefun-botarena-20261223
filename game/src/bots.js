// The bot interface and the built-in reference bots.
//
// A bot is a plain object: { id, name, blurb, bid(state) }.
// bid(state) returns one hidden integer bid, or null to pass. The state holds
// everything a bot may see: the order (size, ceiling, cost), ordersLeft
// (including this one), its own and the opponent's capacity and score, its
// seat and pass, the duel seed, and the history of this pass so far.
// Bots must be deterministic: same state, same bid. Zufall-fix derives its
// randomness from the seed and order index, never from Math.random.

import { seededRandom } from './duel-engine.js';

const clampBid = (bid, state) => {
  const { cost, ceiling } = state.order;
  if (state.order.size > state.capacityLeft || ceiling <= cost) return null;
  return Math.max(cost + 1, Math.min(ceiling, Math.round(bid)));
};

// Sprint: bids one point over cost to win volume, spends capacity fast.
export const sprintBot = {
  id: 'sprint', name: 'Sprint', version: 'v1',
  blurb: 'Bids cost + 1 on everything it can carry. Wins volume, thin profit, capacity gone early.',
  bid(state) { return clampBid(state.order.cost + 1, state); },
};

// Marge: bids for margin — halfway between cost and ceiling, skips thin orders.
export const margeBot = {
  id: 'marge', name: 'Marge', version: 'v1',
  blurb: 'Bids midway to the ceiling and passes when the margin over cost is under 4 points.',
  bid(state) {
    const { cost, ceiling } = state.order;
    if (ceiling - cost < 4) return null;
    return clampBid(cost + (ceiling - cost) * 0.55, state);
  },
};

// Taktik: adapts to remaining capacity and orders left. Rich capacity per
// remaining order -> bid low and take volume; scarce capacity -> hold out for
// margin per unit, and never waste the last units on a thin order early.
export function makeTaktik(version, tuning) {
  return {
    id: `taktik-${version}`, name: `Taktik ${version}`, version,
    blurb: tuning.blurb,
    bid(state) {
      const { size, cost, ceiling } = state.order;
      if (size > state.capacityLeft || ceiling <= cost) return null;
      const ordersAfter = state.ordersLeft - 1;
      const capacityPerOrder = state.capacityLeft / Math.max(1, state.ordersLeft);
      const marginPerUnit = (ceiling - cost) / size;
      // Endgame: capacity that cannot be spent later is worthless, bid to win.
      if (ordersAfter === 0 || state.capacityLeft >= ordersAfter * 5 + size) {
        return clampBid(cost + 1, state);
      }
      if (marginPerUnit < tuning.minMarginPerUnit && capacityPerOrder < tuning.scarceBelow) return null;
      const share = capacityPerOrder >= tuning.plentyAbove ? tuning.lowShare : tuning.highShare;
      return clampBid(cost + (ceiling - cost) * share, state);
    },
  };
}

export const taktikV1 = makeTaktik('v1', {
  blurb: 'Adapts to capacity vs orders left: low bids while capacity is plentiful, margin bids when scarce.',
  minMarginPerUnit: 1.2, scarceBelow: 1.6, plentyAbove: 2.4, lowShare: 0.25, highShare: 0.6,
});

// Taktik v2: the version-comparison subject — pickier about margin per unit,
// spends capacity later, undercuts harder in the endgame.
export const taktikV2 = makeTaktik('v2', {
  blurb: 'v2 tuning: demands more margin per unit while capacity is scarce, keeps capacity for rich late orders.',
  minMarginPerUnit: 1.5, scarceBelow: 2.0, plentyAbove: 2.8, lowShare: 0.15, highShare: 0.65,
});

// Zufall-fix: seeded pseudo-random bids, reproducible from the duel seed.
export const zufallBot = {
  id: 'zufall-fix', name: 'Zufall-fix', version: 'v1',
  blurb: 'Seeded pseudo-random: bids a random point between cost and ceiling, passes 1 time in 6.',
  bid(state) {
    const rand = seededRandom(state.seed * 7919 + state.pass * 104729 + state.order.index * 31 + state.seat);
    const r = rand();
    if (r < 1 / 6) return null;
    const { cost, ceiling } = state.order;
    return clampBid(cost + 1 + rand() * (ceiling - cost - 1), state);
  },
};

// Fels: never bids below a fixed profit per unit; the wall others break on.
export const felsBot = {
  id: 'fels', name: 'Fels', version: 'v1',
  blurb: 'Demands at least 2 points profit per capacity unit or passes. Slow, steady, hard to starve.',
  bid(state) {
    const { size, cost, ceiling } = state.order;
    const want = cost + size * 2;
    if (want > ceiling) return null;
    return clampBid(want, state);
  },
};

// Jäger: hunts the opponent — undercuts the opponent's recent winning bids.
export const jaegerBot = {
  id: 'jaeger', name: 'Jäger', version: 'v1',
  blurb: 'Tracks the opponent\u2019s winning bids in this pass and undercuts their average by a point.',
  bid(state) {
    const { cost, ceiling } = state.order;
    const oppWins = state.history.filter((e) => e.winner === 1 - state.seat);
    if (oppWins.length === 0) return clampBid(cost + (ceiling - cost) * 0.4, state);
    const avg = oppWins.reduce((s, e) => s + e.bids[1 - state.seat], 0) / oppWins.length;
    return clampBid(Math.min(avg - 1, cost + (ceiling - cost) * 0.7), state);
  },
};

export const BUILT_IN_BOTS = [sprintBot, margeBot, taktikV1, zufallBot, felsBot, jaegerBot];
export const VERSION_PAIR = [taktikV1, taktikV2];
export const botById = (id) => [...BUILT_IN_BOTS, taktikV2].find((b) => b.id === id) ?? BUILT_IN_BOTS[0];
