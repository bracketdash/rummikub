// Rummikub Helper checks. Run with: npm test, or node tests/solver.test.js
// The solver is checked against a plain search written here from scratch: list every
// set the tiles could make, then try every way to pick some that don't share a tile.
"use strict";
const { check, eq, section, done } = require("./check.js").suite();
const S = require("../solver.js");
const Random = require("playset/utils").random;

const T = S.parse;
const line = (tiles) => tiles.map((t) => (t === S.JOKER ? "j" : "rbok"[S.colorOf(t)] + S.numberOf(t))).join(" ");
const sorted = (tiles) => [...tiles].sort((a, b) => a - b).join();

/** Every set there is, as [the tiles it stands for], with no jokers yet. */
const SETS = [];
for (let c = 0; c < 4; c++) for (let from = 1; from <= 11; from++) for (let to = from + 2; to <= Math.min(13, from + 4); to++) {
  SETS.push(Array.from({ length: to - from + 1 }, (_, i) => S.tile(c, from + i))); // 6 and up are two shorter ones
}
for (let n = 1; n <= 13; n++) {
  const all = [0, 1, 2, 3].map((c) => S.tile(c, n));
  SETS.push(all, ...all.map((t) => all.filter((x) => x !== t)));
}

/** The best [tiles besides jokers, jokers] to play, the plain way: the whole rack if it can be, then the most tiles, then the fewest jokers. */
function brute(rack, table, first) {
  const need = S.countsOf(table), have = S.countsOf([...rack, ...table]);
  let best = [0, 0], top = 0;
  const wild = need[S.JOKER], all = rack.filter((t) => t !== S.JOKER).length, mine = rack.length - all;
  // Every way to lay each set with these tiles: real where there is one, or a joker.
  const ways = [];
  for (const set of SETS) {
    for (let m = 0; m < 1 << set.length; m++) {
      const tiles = set.map((t, i) => (m >> i & 1 ? S.JOKER : t)), n = S.countsOf(tiles);
      if (n.every((k, t) => k <= have[t])) ways.push({ tiles, points: set.reduce((s, t) => s + S.numberOf(t), 0) });
    }
  }
  (function pick(from, left, used, points) {
    if (left.every((n, t) => have[t] - n >= need[t]) && (!first || points >= 30)) {
      const jokers = have[S.JOKER] - left[S.JOKER] - wild, plain = used - table.length - jokers;
      const worth = plain === all && jokers === mine ? 1e6 : plain * 10 - jokers;
      if (worth > top) { top = worth; best = [plain, jokers]; }
    }
    for (let i = from; i < ways.length; i++) {
      const next = left.slice();
      if (ways[i].tiles.every((t) => next[t]-- > 0)) pick(i, next, used + ways[i].tiles.length, points + ways[i].points);
    }
  })(0, have, 0, 0);
  return best;
}

/** A move has to add up: real sets, no tile lost, and only your own tiles marked as yours. */
function sound(rack, table, move) {
  const after = move.sets.flatMap((s) => s.tiles);
  const mine = move.sets.flatMap((s) => s.tiles.filter((_, i) => s.mine[i]));
  return move.sets.every((s) => S.isSet(s.tiles)) &&
    sorted([...after, ...move.left]) === sorted([...rack, ...table.flat()]) &&
    sorted(mine) === sorted(move.tiles) && sorted([...move.tiles, ...move.left]) === sorted(rack) &&
    move.sets.every((s) => s.how !== "new" || s.mine.every(Boolean)) &&
    move.sets.every((s) => s.how !== "same" || !s.mine.some(Boolean));
}

section("sets", () => {
  for (const text of ["r3 r4 r5", "r5 b5 k5", "r5 b5 o5 k5", "r3 j r5", "j j r1", "r12 r13 j", "r1 r2 r3 r4 r5 r6 r7 r8 r9 r10 r11 r12 r13", "r5 j j"]) check(`${text} is a set`, S.isSet(T(text)));
  for (const text of ["r3 r4", "r3 r4 b5", "r12 r13 r1", "r5 r5 b5", "r3 r5 r6", "r5 b5 o5 k5 j", "j j", "r5 b6 j", "r3 j r6"]) check(`${text} isn't`, !S.isSet(T(text)));
  eq("a joker is worth the tile it stands for", ["r3 j r5", "r12 r13 j", "r5 b5 j", "r4 r5 j", "r5 j j", "k13 j j"].map((t) => S.pointsOf(T(t))), [12, 36, 15, 15, 18, 39]);
  eq("jokers are laid out where they go", line(S.read(T("r5 j r3")).tiles), "r3 j r5");
  check("the start of a set can be read too", S.read(T("r3 r4")).whole === false && S.read(T("r3 b4")) === null);
});

section("moves", () => {
  const move = (rack, table, options) => S.solve(T(rack), table.map(T), options);
  const how = (m) => m.sets.map((s) => `${s.how}: ${line(s.tiles)}`);
  eq("nothing to play", [move("r1 b5", ["k3 k4 k5"]).played, move("", []).played], [0, 0]);
  eq("a set from the rack", how(move("r1 r2 r3 k9", ["k3 k4 k5"])), ["new: r1 r2 r3", "same: k3 k4 k5"]);
  eq("a tile on the end of a run", how(move("k6 r1", ["k3 k4 k5", "r9 b9 o9"])), ["add: k3 k4 k5 k6", "same: r9 b9 o9"]);
  eq("taking the end of a run to make a group", how(move("r6 b6", ["k3 k4 k5 k6", "o1 o2 o3"])), ["change: r6 b6 k6", "change: k3 k4 k5", "same: o1 o2 o3"]);
  eq("splitting a long run", move("r5", ["r3 r4 r5 r6 r7"]).played, 1);
  const win = move("r1 r2 r3", []);
  check("the last tiles win", win.wins && win.left.length === 0);
  eq("a joker stays in the rack when it wouldn't get another tile down", line(move("r1 r2 r3 r4 k9 j", []).left), "k9 j");
  check("unless it's the last tile", move("r1 r2 r3 r4 j", []).wins);
  eq("two tiles and a joker go down together", move("r1 r2 j", []).played, 3);
  eq("a broken table is pointed out", move("r1", ["r1 r2"]).error, "table");
});

section("the first move", () => {
  const first = (rack, table = []) => S.solve(T(rack), table.map(T), { first: true });
  eq("under 30 points: nothing", first("r1 r2 r3 k9").played, 0);
  eq("30 points is enough", first("r10 b10 k10").played, 3);
  eq("two sets can add up to it", first("r4 r5 r6 b5 o5 k5").played, 6);
  eq("the table can't be used", first("r13", ["r10 r11 r12"]).played, 0);
  eq("a joker counts as what it stands for", first("r9 r10 j").points, 30);
});

section("the same answer as a plain search", () => {
  const rng = Random.seeded("rummikub");
  const bag = (top) => { // a small game, so that sets turn up
    const tiles = [S.JOKER, S.JOKER];
    for (let c = 0; c < 4; c++) for (let n = top - 4; n <= top; n++) tiles.push(S.tile(c, n), S.tile(c, n));
    return Random.shuffle(tiles, rng);
  };
  const wrong = [], broken = [];
  let some = 0, moved = 0;
  for (let game = 0; game < 400; game++) {
    const tiles = bag(5 + (game % 9)), table = [];
    // Put some sets on the table, then draw a rack.
    for (const set of Random.shuffle(SETS.slice(), rng)) {
      if (table.length >= game % 4) break;
      const from = tiles.slice(), took = [];
      if (set.every((t) => { const want = rng() < 0.1 && from.includes(S.JOKER) ? S.JOKER : t, i = from.indexOf(want); if (i < 0) return false; took.push(want); from.splice(i, 1); return true; })) {
        table.push(took); tiles.splice(0, tiles.length, ...from);
      }
    }
    const rack = tiles.slice(0, Random.int(3, 8, rng)), first = game % 5 === 0;
    const move = S.solve(rack, table, { first });
    const want = brute(rack, first ? [] : table.flat(), first);
    const jokers = move.tiles.filter((t) => t === S.JOKER).length, got = [move.played - jokers, jokers];
    if (String(got) !== String(want)) wrong.push([line(rack), table.map(line), first, got, want]);
    if (!sound(rack, table, move)) broken.push([line(rack), table.map(line)]);
    if (want[0]) some++;
    if (move.sets.some((s) => s.how === "change")) moved++;
  }
  eq("400 small games", wrong.slice(0, 3), []);
  eq("and every move adds up", broken.slice(0, 3), []);
  check("with plenty to play, and tables to rearrange", some > 100 && moved > 15, [some, moved]);
});

section("examples", () => {
  const rng = Random.seeded("examples");
  const deals = Array.from({ length: 10 }, () => S.example(rng));
  check("real sets, and no tile more than twice", deals.every((d) => d.table.every(S.isSet) && S.countsOf([...d.rack, ...d.table.flat()]).every((n) => n <= 2)));
  check("each has a move that rearranges the table", deals.every((d) => { const m = S.solve(d.rack, d.table); return m.played >= 3 && m.sets.some((s) => s.how === "change"); }));
});

section("big tables", () => {
  const rng = Random.seeded("late game");
  let slowest = 0, broken = 0;
  for (let game = 0; game < 12; game++) {
    // Nearly the whole box: every color's runs, in pieces, with a few tiles held back.
    const table = [], rack = [];
    for (let copy = 0; copy < 2; copy++) for (let c = 0; c < 4; c++) for (let n = 1; n <= 13;) {
      const size = Math.min(14 - n, Random.int(3, 5, rng));
      const set = Array.from({ length: size }, (_, i) => S.tile(c, n + i));
      if (size < 3 || rng() < 0.25) rack.push(...set); else table.push(set);
      n += size;
    }
    if (game % 2) rack.push(S.JOKER, S.JOKER);
    const start = process.hrtime.bigint();
    const move = S.solve(rack, table);
    slowest = Math.max(slowest, Number(process.hrtime.bigint() - start) / 1e6);
    if (!sound(rack, table, move)) broken++;
  }
  eq("every move adds up", broken, 0);
  check("each within two seconds", slowest < 2000, `${Math.round(slowest)} ms`);
  console.log(`  slowest: ${Math.round(slowest)} ms`);
});

done();
