/* Rummikub Helper: the page. The rules and the solver live in solver.js. */
(() => {
  "use strict";
  const S = window.RummikubSolver;
  const STORAGE_KEY = "rummikub";
  const HISTORY_LIMIT = 200;

  const $ = (id) => document.getElementById(id);
  const modesEl = $("modes"), keysEl = $("keys"), rackEl = $("rack"), tableEl = $("table"), statusEl = $("status"), movesEl = $("moves");

  // A mark for each color, and a star for the jokers.
  const MARKS = [
    '<circle cx="5" cy="5" r="4" />',
    '<rect x="1.4" y="1.4" width="7.2" height="7.2" />',
    '<path d="M5 .8 9.6 9H.4z" />',
    '<path d="M5 .2 9.8 5 5 9.8.2 5z" />',
    '<path d="M5 .3 6.4 3.5l3.5.3-2.7 2.3.9 3.4L5 7.7 1.9 9.5l.9-3.4L.1 3.8l3.5-.3z" />',
  ];
  const faceOf = (t) => (t === S.JOKER ? "" : S.numberOf(t)) + `<svg viewBox="0 0 10 10" aria-hidden="true">${MARKS[S.colorOf(t)]}</svg>`;
  const classOf = (t) => `t ${t === S.JOKER ? "joker" : S.COLORS[S.colorOf(t)]}`;
  const plural = (n, one) => `${n} ${n === 1 ? one : one + "s"}`;

  /* ---------- the game: { rack, table, first }, saved with an undo history ---------- */

  /** A saved game, or a fresh one: whatever comes in, a good state comes out. */
  function normalize(s) {
    const fresh = { rack: [], table: [], first: true };
    if (!s || typeof s !== "object" || !Array.isArray(s.rack) || !Array.isArray(s.table)) return fresh;
    if (!s.table.every((set) => Array.isArray(set) && set.length && set.every(S.isTile) && S.read(set))) return fresh;
    if (!s.rack.every(S.isTile) || S.countsOf([...s.rack, ...s.table.flat()]).some((n) => n > S.COPIES)) return fresh;
    return { rack: [...s.rack].sort((a, b) => a - b), table: s.table.map((set) => S.read(set).tiles), first: s.first !== false };
  }

  const saved = Playset.store.read(STORAGE_KEY) || {};
  let state = normalize(saved.state);
  let history = Playset.store.history(HISTORY_LIMIT, saved.history, normalize);
  let mode = saved.mode === "table" ? "table" : "rack";
  let current = -1;  // the set on the table that tiles go to, or -1 for a new one
  let move = null;   // the best move for the state showing
  let folded = !!saved.folded; // on a phone: the tiles to add are put away, and the move is at the top
  let pending = 0;   // so a move for a state since changed is never shown

  const save = () => Playset.store.write(STORAGE_KEY, { state, mode, folded, history: history.list }, { shrink: () => history.halve() });

  function change(next) {
    history.push(state);
    state = normalize(next);
    update();
  }

  /** Add a tile to the rack, or to the set being built: a new one starts when it doesn't fit. */
  function add(t) {
    if (S.countsOf([...state.rack, ...state.table.flat()])[t] >= S.COPIES) return;
    if (mode === "rack") return change({ ...state, rack: [...state.rack, t] });
    const table = state.table.slice();
    const joined = current >= 0 && S.read([...table[current], t]);
    if (joined) table[current] = joined.tiles;
    else { table.push([t]); current = table.length - 1; }
    change({ ...state, table });
  }

  /* ---------- drawing ---------- */

  function draw() {
    const used = S.countsOf([...state.rack, ...state.table.flat()]);
    modesEl.querySelectorAll("[data-mode]").forEach((b) => {
      b.setAttribute("aria-checked", String(b.dataset.mode === mode));
      b.tabIndex = b.dataset.mode === mode ? 0 : -1;
    });
    keysEl.querySelectorAll(".t").forEach((b) => { b.disabled = used[b.dataset.tile] >= S.COPIES; });
    keepKeyReachable();
    $("joker").disabled = used[S.JOKER] >= S.COPIES;
    $("new-set").disabled = mode !== "table" || current < 0;
    $("undo").disabled = !history.canUndo();
    $("first").checked = state.first;

    $("rack-count").textContent = state.rack.length ? `(${state.rack.length})` : "";
    rackEl.innerHTML = state.rack.map((t, i) => `<button type="button" class="${classOf(t)}" data-i="${i}" aria-label="Take ${S.nameOf(t)} off your rack">${faceOf(t)}</button>`).join("")
      || '<p class="empty">No tiles yet.</p>';

    $("table-count").textContent = state.table.length ? `(${plural(state.table.length, "set")})` : "";
    tableEl.innerHTML = state.table.map((set, k) => {
      const on = mode === "table" && k === current;
      return `<div class="tray${on ? " is-current" : ""}${S.isSet(set) ? "" : " is-short"}" role="group" aria-label="Set ${k + 1}${S.isSet(set) ? "" : ", not finished"}" data-set="${k}">` +
        set.map((t, i) => `<button type="button" class="${classOf(t)}" data-i="${i}" aria-label="${on ? `Take ${S.nameOf(t)} out of this set` : `Change this set: ${S.nameOf(t)}`}">${faceOf(t)}</button>`).join("") + "</div>";
    }).join("");
    $("hint").textContent = mode === "rack" ? "Tap a tile on your rack to take it off."
      : !state.table.length ? "Tap in the sets one at a time, each in order. A tile that doesn't fit starts the next set."
      : current < 0 ? "The next tile starts a new set. Tap a set to change it."
      : "Tiles go to the outlined set. Tap one in it to take it out, or tap another set to change that.";
  }

  function drawMove() {
    const say = (text, how = "is-quiet") => { statusEl.className = `ps-status ${how}`; statusEl.textContent = text; };
    $("move").hidden = !move || !move.played;
    if (!move) return say(state.rack.length ? "Working it out…" : "Add the tiles on your rack to see your best move.");
    if (move.error) return say("One of the sets on the table isn't finished: it needs 3 tiles or more.", "is-error");
    if (!move.played) return say(state.first ? "You can't make 30 points yet. Take a tile." : "Nothing goes down this time. Take a tile.");
    say(move.wins ? "You can play every tile and win!" : `Play ${move.played} of your ${plural(state.rack.length, "tile")}` + (state.first ? `, worth ${move.points} points.` : "."), "is-done");

    const TITLES = { new: ["Put down a new set", "Put down new sets"], add: ["Add to a set", "Add to sets"], change: ["Rearrange the table into this", "Rearrange the table into these"] };
    movesEl.innerHTML = Object.keys(TITLES).map((how) => {
      const sets = move.sets.filter((s) => s.how === how);
      if (!sets.length) return "";
      return `<h3>${TITLES[how][sets.length > 1 ? 1 : 0]}</h3><div class="sets">` + sets.map((set) =>
        '<div class="tray" role="group" aria-label="Set">' + set.tiles.map((t, i) => {
          const name = t === S.JOKER ? `joker, as ${S.nameOf(set.as[i])}` : S.nameOf(t);
          return `<span class="${classOf(t)}${set.mine[i] ? " is-mine" : ""}" role="img" aria-label="${name}${set.mine[i] ? ", from your rack" : ""}">${faceOf(t)}</span>`;
        }).join("") + "</div>").join("") + "</div>";
    }).join("");
    const same = move.sets.filter((s) => s.how === "same").length;
    $("move-hint").textContent = "Your tiles are outlined." + (same ? ` ${same === 1 ? "One set on the table stays" : `The other ${same} sets on the table stay`} as ${same === 1 ? "it is" : "they are"}.` : "");
  }

  /* On a phone the tiles to add take up most of the screen, so once they're in they fold away,
     and the move comes up over the rack. A wide screen has room for it all. */
  const wide = window.matchMedia("(min-width: 960px)");
  const home = $("best").parentNode;
  function fold(on) {
    folded = on;
    place();
    save();
  }
  function place() {
    const up = folded && !wide.matches;
    document.body.classList.toggle("is-folded", up);
    $("done").hidden = !state.rack.length;
    if (up) $("rack-title").before($("best"));
    else if ($("best").parentNode !== home) home.append($("best"));
  }
  wide.addEventListener("change", place);
  $("done").addEventListener("click", () => {
    fold(true);
    modesEl.querySelector('[aria-checked="true"]').focus({ preventScroll: true });
    $("best").scrollIntoView({ block: "nearest" });
  });

  /** Redraw, save, and find the move for what's there now. */
  function update() {
    if (current >= state.table.length) current = -1;
    if (!state.rack.length) folded = false;
    draw();
    place();
    save();
    const mine = ++pending;
    move = null;
    drawMove();
    if (!state.rack.length) return;
    setTimeout(() => {
      if (mine !== pending) return;
      move = S.solve(state.rack, state.table, { first: state.first });
      drawMove();
    }, 120); // tapping in several tiles quickly only solves once
  }

  /* ---------- the tiles to add ---------- */

  let key = 0; // the one Tab goes to; the arrow keys go to the others
  for (let t = 0; t < S.JOKER; t++) {
    keysEl.insertAdjacentHTML("beforeend", `<button type="button" class="${classOf(t)}" data-tile="${t}" aria-label="${S.nameOf(t)}">${faceOf(t)}</button>`);
  }
  const keys = [...keysEl.children];

  function keepKeyReachable() {
    if (keys[key].disabled) {
      const had = keys[key] === document.activeElement;
      const next = keys.findIndex((b, i) => i > key && !b.disabled);
      key = next >= 0 ? next : Math.max(0, keys.findIndex((b) => !b.disabled));
      if (had) keys[key].focus();
    }
    keys.forEach((b, i) => { b.tabIndex = i === key ? 0 : -1; });
  }

  keysEl.addEventListener("click", (e) => {
    const b = e.target.closest(".t");
    if (!b) return;
    key = +b.dataset.tile;
    add(key);
  });
  keysEl.addEventListener("keydown", (e) => {
    const from = keys.indexOf(e.target);
    if (from < 0 || !e.key.startsWith("Arrow")) return;
    e.preventDefault();
    const next = Playset.grid.arrow(from, e.key, S.TOP, S.COLORS.length, { skip: (i) => keys[i].disabled });
    if (next < 0 || next === from) return;
    key = next;
    keepKeyReachable();
    keys[key].focus();
  });
  $("joker").addEventListener("click", () => add(S.JOKER));

  /* ---------- everything else ---------- */

  function setMode(next) {
    mode = next;
    current = -1;
    draw();
    fold(false);
  }
  modesEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mode]");
    if (b) setMode(b.dataset.mode);
  });
  modesEl.addEventListener("keydown", (e) => {
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    setMode(mode === "rack" ? "table" : "rack");
    modesEl.querySelector(`[data-mode="${mode}"]`).focus();
  });

  /** Tiles are drawn afresh after each change, so put the focus back near where it was. */
  function focusTile(box, i) {
    const tiles = box ? box.querySelectorAll("button.t") : [];
    (tiles[Math.min(i, tiles.length - 1)] || modesEl.querySelector('[aria-checked="true"]')).focus();
  }

  rackEl.addEventListener("click", (e) => {
    const b = e.target.closest("button.t");
    if (!b) return;
    const i = +b.dataset.i;
    change({ ...state, rack: state.rack.filter((_, k) => k !== i) });
    focusTile(rackEl, i);
  });

  tableEl.addEventListener("click", (e) => {
    const tray = e.target.closest("[data-set]");
    if (!tray) return;
    const k = +tray.dataset.set, b = e.target.closest("button.t"), i = b ? +b.dataset.i : 0;
    if (mode !== "table" || k !== current) {
      mode = "table";
      current = k;
      draw();
      fold(false);
    } else if (b) {
      const table = state.table.slice();
      const left = table[k].filter((_, x) => x !== i);
      // Taking one from the middle can leave two pieces that don't go together: they become two sets.
      const parts = !left.length ? [] : S.read(left) ? [left] : [table[k].slice(0, i), table[k].slice(i + 1)];
      table.splice(k, 1, ...parts);
      if (!parts.length) current = -1;
      change({ ...state, table });
    } else return;
    focusTile(tableEl.querySelector(`[data-set="${k}"]`), i);
  });

  $("new-set").addEventListener("click", () => { current = -1; draw(); keys[key].focus(); });
  $("first").addEventListener("change", (e) => change({ ...state, first: e.target.checked }));

  $("undo").addEventListener("click", () => {
    if (!history.canUndo()) return;
    state = normalize(history.undo());
    current = -1;
    update();
    if ($("undo").disabled) keys[key].focus();
  });

  $("play").addEventListener("click", () => {
    if (!move || !move.played) return;
    current = -1;
    folded = false;
    mode = "table"; // next come the other players' moves
    change({ rack: move.left, table: move.sets.map((s) => s.tiles), first: false });
    modesEl.querySelector('[aria-checked="true"]').focus();
  });

  $("example").addEventListener("click", () => {
    current = -1;
    folded = true;
    change({ ...S.example(), first: false });
  });
  $("clear").addEventListener("click", () => {
    current = -1;
    mode = "rack";
    change({ rack: [], table: [], first: true });
  });

  update();
  window.RummikubApp = { get state() { return state; }, get move() { return move; }, set: change };
})();
