/* Rummikub Helper: the rules and the solver. Works as a plain <script> (window.RummikubSolver) and in Node.

   A tile is a number: color * 13 + (number - 1), so 0 to 12 are red 1 to 13, then
   blue, orange and black, and 52 is a joker. The game has two of each.
   A set is a list of tiles: a run (3 or more numbers in a row, all one color) or a
   group (3 or 4 of one number, each a different color). A joker stands in for any tile. */
(function (root) {
  "use strict";

  const COLORS = ["red", "blue", "orange", "black"];
  const TOP = 13;       // the highest number
  const JOKER = 52;
  const COPIES = 2;     // of every tile, jokers included
  const FIRST = 30;     // points the first move has to make

  const colorOf = (t) => Math.floor(t / TOP);
  const numberOf = (t) => (t % TOP) + 1;
  const tile = (color, number) => color * TOP + number - 1;
  const isTile = (t) => Number.isInteger(t) && t >= 0 && t <= JOKER;

  /** How many of each tile a list holds: an array of 53 counts. */
  function countsOf(tiles) {
    const counts = new Array(JOKER + 1).fill(0);
    for (const t of tiles) counts[t]++;
    return counts;
  }

  /**
   * Read some tiles as a set, or the start of one: { kind: "run" | "group", tiles, as, whole },
   * or null if they can't go together. `tiles` is in the order they're laid out, `as` is the
   * tile each one stands for (the same tile, except for jokers), and `whole` says there are enough.
   */
  function read(tiles) {
    const jokers = tiles.filter((t) => t === JOKER).length;
    const reals = tiles.filter((t) => t !== JOKER).sort((a, b) => a - b);
    const whole = tiles.length >= 3;
    if (!tiles.length) return null;
    if (new Set(reals).size !== reals.length) return null;

    // A group: one number, up to four colors. One tile and two jokers could be either kind, and
    // a run is worth more unless the tile is a 13.
    const either = reals.length === 1 && jokers > 0;
    if (tiles.length <= 4 && reals.every((t) => numberOf(t) === numberOf(reals[0])) && (!either || numberOf(reals[0]) === TOP)) {
      const number = reals.length ? numberOf(reals[0]) : TOP;
      const spare = [0, 1, 2, 3].filter((c) => !reals.some((t) => colorOf(t) === c));
      const as = [...reals, ...spare.slice(0, jokers).map((c) => tile(c, number))];
      return { kind: "group", tiles: [...reals, ...new Array(jokers).fill(JOKER)], as, whole };
    }

    // A run: one color, with jokers in the gaps, and any left over at the high end, then the low.
    if (!reals.length || tiles.length > TOP || reals.some((t) => colorOf(t) !== colorOf(reals[0]))) return null;
    const color = colorOf(reals[0]);
    let low = numberOf(reals[0]), high = numberOf(reals[reals.length - 1]);
    let spare = jokers - (high - low + 1 - reals.length);
    if (spare < 0) return null;
    while (spare && high < TOP) { high++; spare--; }
    low -= spare;
    const as = [];
    for (let n = low; n <= high; n++) as.push(tile(color, n));
    return { kind: "run", tiles: as.map((t) => (reals.includes(t) ? t : JOKER)), as, whole };
  }

  const isSet = (tiles) => { const r = read(tiles); return !!r && r.whole; };

  /** What a set is worth: a joker counts as the tile it stands for. */
  const pointsOf = (tiles) => read(tiles).as.reduce((s, t) => s + numberOf(t), 0);

  /* ---------- the search ----------
     It goes through the numbers from 1 to 13. After each one, all that matters for the
     rest is how long the open runs of each color are (1, 2, or 3 and up, which can stop
     at any time) and how many jokers are gone. Two ways of getting to the same place are
     as good as each other from there on, so only the better one is kept. That makes
     every arrangement of the whole table quick to weigh up. */

  // Every [runs 1 long, 2 long, 3 or more long] one color can have: four at most, as
  // there are two of each tile and two jokers.
  const OPEN = [], openIndex = new Map();
  for (let a = 0; a <= 4; a++) for (let b = 0; a + b <= 4; b++) for (let c = 0; a + b + c <= 4; c++) {
    openIndex.set(a * 25 + b * 5 + c, OPEN.length);
    OPEN.push([a, b, c]);
  }

  /** The open runs once `m` tiles of the next number join them (-1 if that can't be). Short runs must grow. */
  function grow(open, m, mayStart) {
    const [one, two, more] = OPEN[open];
    const rest = m - one - two;
    if (rest < 0) return -1;
    const longer = Math.min(more, rest), started = rest - longer;
    if (started && !mayStart) return -1;
    return openIndex.get(started * 25 + one * 5 + two + longer);
  }
  const GROW = [false, true].map((mayStart) => OPEN.map((_, o) => [0, 1, 2, 3, 4].map((m) => grow(o, m, mayStart))));

  // A place in the search, packed into one number: the open runs of the four colors (6 bits
  // each), jokers used, points so far (first move only), and tiles in groups of this number.
  const RUN = [1, 64, 4096, 262144];
  const J = 2 ** 24, P = 2 ** 26, S = 2 ** 31;

  /**
   * The best way to use every tile in `table` and as many as it can of `rack` (both counts,
   * from countsOf): { played, jokers, sets }, or null if there isn't one. Playing the whole
   * rack comes first, then the most tiles besides jokers (a joker is worth keeping unless it
   * gets another tile down), then the most points. With `first`, the sets have to be worth 30
   * points. Only ways that leave at most `leave` tiles, besides jokers, are looked at.
   */
  function arrange(table, rack, first, leave = Infinity) {
    const tableTotal = table.reduce((s, n) => s + n, 0);
    const jokers = table[JOKER] + rack[JOKER];
    const total = Array.from({ length: TOP + 3 }, (_, n) => [0, 1, 2, 3].map((c) => (n >= 1 && n <= TOP ? table[tile(c, n)] + rack[tile(c, n)] : 0)));
    let places = new Map([[0, { score: 0, from: null }]]);
    let passed = 0; // tiles of the numbers done with, so what isn't in a set is left over

    for (let n = 1; n <= TOP; n++) {
      const have = total[n];
      const must = [0, 1, 2, 3].map((c) => table[tile(c, n)]);
      const grown = GROW[n <= TOP - 2 ? 1 : 0];
      const next = new Map();
      const maxGroups = Math.floor((have[0] + have[1] + have[2] + have[3] + jokers) / 3);
      for (let groups = 0; groups <= maxGroups; groups++) {
        let now = places;
        for (let c = 0; c < 4; c++) {
          let later = 0; // the most the colors still to come can add to the groups
          for (let d = c + 1; d < 4; d++) later += Math.min(groups, have[d]);
          let met = passed;
          for (let d = 0; d <= c; d++) met += have[d];
          const after = new Map();
          for (const [key, place] of now) {
            const open = Math.floor(key / RUN[c]) % 64;
            const used = Math.floor(key / J) % 4;
            const short = groups * 3 - Math.floor(key / S) - later - (jokers - used);
            for (let inGroups = Math.max(0, short); inGroups <= Math.min(groups, have[c]); inGroups++) {
              for (let inRuns = Math.max(0, must[c] - inGroups); inRuns + inGroups <= have[c]; inRuns++) {
                for (let j = 0; j <= jokers - used; j++) {
                  const to = grown[open][inRuns + j];
                  if (to < 0 || met - Math.floor(place.score / 1000) - inRuns - inGroups > leave) continue;
                  // A short run with no tiles left to finish it is a dead end.
                  const [one, two] = OPEN[to], spare = jokers - used - j;
                  if (one + two > total[n + 1][c] + spare || one > total[n + 2][c] + spare) continue;
                  let k = key + (to - open) * RUN[c] + j * J + inGroups * S;
                  if (first) {
                    const points = Math.floor(key / P) % 32;
                    k += (Math.min(FIRST, points + n * (inRuns + inGroups + j)) - points) * P;
                  }
                  const score = place.score + (inRuns + inGroups) * (1000 + n);
                  const old = after.get(k);
                  if (!old || old.score < score) after.set(k, { score, from: place, inRuns, inGroups, j });
                }
              }
            }
          }
          now = after;
        }
        // The groups need 3 or 4 tiles each, and jokers can make up the number.
        for (const [key, place] of now) {
          const tiles = Math.floor(key / S);
          const used = Math.floor(key / J) % 4;
          for (let j = Math.max(0, groups * 3 - tiles); j <= jokers - used && tiles + j <= groups * 4; j++) {
            let k = (key % S) + j * J;
            if (first) {
              const points = Math.floor(key / P) % 32;
              k += (Math.min(FIRST, points + n * j) - points) * P;
            }
            const old = next.get(k);
            if (!old || old.score < place.score) next.set(k, { score: place.score, from: place, groups, j });
          }
        }
      }
      places = next;
      passed += have[0] + have[1] + have[2] + have[3];
      if (!places.size) return null;
    }

    let best = null, bestTiles = -1, bestUsed = 0, bestWins = false;
    for (const [key, place] of places) {
      const used = Math.floor(key / J) % 4;
      if (used < table[JOKER] || (first && Math.floor(key / P) % 32 < FIRST)) continue;
      if (RUN.some((r) => { const [one, two] = OPEN[Math.floor(key / r) % 64]; return one || two; })) continue;
      const tiles = Math.floor(place.score / 1000);
      const wins = tiles === passed && used === jokers;
      const order = wins - bestWins || tiles - bestTiles || bestUsed - used || (best && place.score - best.score);
      if (!best || order > 0) {
        best = place; bestTiles = tiles; bestUsed = used; bestWins = wins;
      }
    }
    if (!best) return null;
    return { played: bestTiles + bestUsed - tableTotal, jokers: bestUsed - table[JOKER], sets: layOut(best) };
  }

  /**
   * The same, but quicker: first look for a way that leaves nothing, then one tile, then a
   * few, since a search that may leave less has far fewer ways to go.
   */
  function best(table, rack, first) {
    const total = rack.reduce((s, n) => s + n, 0) - rack[JOKER];
    for (let leave = 0; ; leave = leave * 2 + 1) {
      const move = arrange(table, rack, first, leave);
      if (move && total - (move.played - move.jokers) <= leave) return move;
      if (leave >= total) return move;
    }
  }

  /** Follow the best way back to the start, and lay its sets out. */
  function layOut(place) {
    const steps = [];
    for (; place.from; place = place.from) steps.push(place);
    steps.reverse();
    const sets = [];
    const open = [[], [], [], []];
    for (let n = 1; n <= TOP; n++) {
      const colors = steps.slice((n - 1) * 5, (n - 1) * 5 + 4);
      const { groups, j } = steps[(n - 1) * 5 + 4];
      colors.forEach((step, c) => {
        const tiles = [...new Array(step.inRuns).fill(tile(c, n)), ...new Array(step.j).fill(JOKER)];
        // The short runs come first, as they have to grow; one that gets nothing is finished.
        const runs = open[c].sort((a, b) => a.length - b.length);
        open[c] = [];
        for (const t of tiles) {
          const run = runs.shift() || (sets.push([]), sets[sets.length - 1]);
          run.push(t);
          open[c].push(run);
        }
      });
      // Each tile goes to the smallest group, which keeps them all at 3 or 4.
      const made = Array.from({ length: groups }, () => []);
      const smallest = () => made.sort((a, b) => a.length - b.length);
      colors.forEach((step, c) => { smallest().slice(0, step.inGroups).forEach((g) => g.push(tile(c, n))); });
      for (let i = 0; i < j; i++) smallest()[0].push(JOKER);
      sets.push(...made);
    }
    return sets;
  }

  /* ---------- what to do ---------- */

  /**
   * The best move for a rack and the sets on the table:
   *   { played, left, tiles, points, sets, wins } where `tiles` are the ones to play and `sets`
   *   is the table afterward, each { tiles, as, mine, how }: `mine` marks the tiles from your
   *   rack, and `how` is "new" (all yours), "add" (yours go on a set that's there),
   *   "change" (made from tiles moved around) or "same";
   * or { error: "table" } if a set on the table isn't one.
   * With `first`, the table can't be used, and the sets have to be worth 30 points.
   * It moves no more of the table than it has to.
   */
  function solve(rack, table, { first = false } = {}) {
    if (!table.every(isSet)) return { error: "table" };
    const mine = countsOf(rack);
    const kept = [], loose = [];
    let move;
    if (first) {
      move = best(countsOf([]), mine, true);
      kept.push(...table);
    } else {
      move = best(countsOf(table.flat()), mine, false);
      const leave = rack.length - mine[JOKER] - (move.played - move.jokers);
      // Leave sets where they are if the move is as good without them: half the table at a
      // time, then half of that, down to single sets.
      (function settle(some, others) {
        if (!some.length) return;
        const without = arrange(countsOf([...loose, ...others].flat()), mine, false, leave);
        if (without && without.played === move.played && without.jokers === move.jokers) {
          move = without;
          kept.push(...some);
        } else if (some.length === 1) {
          loose.push(...some);
        } else {
          const half = some.length >> 1, right = some.slice(half);
          settle(some.slice(0, half), [...right, ...others]);
          settle(right, others);
        }
      })(table, []);
    }
    const sets = [...(move ? label(move.sets, loose, mine) : []), ...kept.map((tiles) => ({ ...plain(tiles), how: "same" }))];
    const tiles = sets.flatMap((s) => s.tiles.filter((_, i) => s.mine[i])).sort((a, b) => a - b);
    const left = countsOf(rack);
    for (const t of tiles) left[t]--;
    return {
      played: tiles.length,
      left: left.flatMap((n, t) => new Array(n).fill(t)),
      tiles,
      points: sets.filter((s) => s.how === "new").reduce((s, x) => s + pointsOf(x.tiles), 0),
      sets,
      wins: rack.length > 0 && tiles.length === rack.length,
    };
  }

  const plain = (tiles) => { const r = read(tiles); return { tiles: r.tiles, as: r.as, mine: r.tiles.map(() => false) }; };

  /** Say where each tile of the new sets comes from: the table's `loose` sets, or your rack. */
  function label(sets, loose, rackCounts) {
    const fromTable = countsOf(loose.flat());
    const fromRack = countsOf(sets.flat()).map((n, t) => n - fromTable[t]);
    const out = sets.map((tiles) => ({ ...plain(tiles), how: "" }));
    const holds = (big, small) => { const n = countsOf(big); return small.every((t) => n[t]-- > 0); };
    const take = (set, i, yours) => { set.mine[i] = yours; (yours ? fromRack : fromTable)[set.tiles[i]]--; set.done.add(i); };
    for (const set of out) set.done = new Set();

    // A set that's still whole inside a new one has only been added to.
    for (const old of [...loose].sort((a, b) => b.length - a.length)) {
      const home = out.find((set) => !set.done.size && holds(set.tiles, old));
      if (!home) continue;
      for (const t of old) take(home, home.tiles.findIndex((x, i) => x === t && !home.done.has(i)), false);
      home.how = "add";
    }
    // Then sets made of your tiles alone.
    for (const set of out) {
      if (set.how || !set.tiles.every((t) => fromRack[t] >= set.tiles.filter((x) => x === t).length)) continue;
      set.tiles.forEach((_, i) => take(set, i, true));
      set.how = "new";
    }
    for (const set of out) {
      set.tiles.forEach((t, i) => { if (!set.done.has(i)) take(set, i, set.how === "add" ? fromRack[t] > 0 : !(fromTable[t] > 0)); });
      const added = set.mine.filter(Boolean).length;
      const moved = set.how === "add" && !loose.some((old) => old.length + added === set.tiles.length && holds(set.tiles, old));
      if (!set.how || moved) set.how = "change";
      else if (set.how === "add" && !added) set.how = "same";
      delete set.done;
    }
    const order = ["new", "add", "change", "same"];
    const rank = (set) => order.indexOf(set.how) * 2 + (set.mine.some(Boolean) ? 0 : 1);
    return out.sort((a, b) => rank(a) - rank(b));
  }

  /** Read tiles written like "r1 b13 o7 k2 j" (k is black, j a joker). For the tests and thumbnails. */
  function parse(text) {
    return (text.match(/[rbok]\d+|j/g) || []).map((s) => (s === "j" ? JOKER : tile("rbok".indexOf(s[0]), +s.slice(1))));
  }

  /** A made-up game to try: { rack, table }, with a move that takes some rearranging. */
  function example(rng = Math.random) {
    const pick = (list) => list[Math.floor(rng() * list.length)];
    let deal;
    for (let tries = 0; tries < 300; tries++) {
      const box = countsOf([]).map(() => COPIES), table = [];
      while (table.length < 5) {
        const n = 1 + Math.floor(rng() * TOP), size = 3 + Math.floor(rng() * 2), color = Math.floor(rng() * 4);
        const set = rng() < 0.5
          ? Array.from({ length: size }, (_, i) => tile(color, Math.min(n, TOP + 1 - size) + i))
          : [0, 1, 2, 3].filter((c) => size === 4 || c !== color).map((c) => tile(c, n));
        if (set.every((t) => box[t])) { for (const t of set) box[t]--; table.push(set); }
      }
      const rack = [];
      while (rack.length < 8) {
        const t = pick(box.flatMap((n, i) => (i === JOKER ? [] : new Array(n).fill(i))));
        box[t]--;
        rack.push(t);
      }
      deal = { rack, table };
      const move = solve(rack, table);
      if (move.played >= 3 && !move.wins && move.sets.some((s) => s.how === "change")) break;
    }
    return deal;
  }

  const nameOf = (t) => (t === JOKER ? "joker" : `${COLORS[colorOf(t)]} ${numberOf(t)}`);

  const api = { COLORS, TOP, JOKER, COPIES, FIRST, colorOf, numberOf, tile, isTile, countsOf, read, isSet, pointsOf, arrange, best, solve, example, parse, nameOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RummikubSolver = api;
})(typeof window !== "undefined" ? window : this);
