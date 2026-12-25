# Rummikub Helper

Finds the move that gets the most tiles off your Rummikub rack, however much of the table it has to rearrange.

1. Go here: https://bracketdash.github.io/rummikub/
2. With **My rack** chosen, tap each tile you have. Tap one on your rack to take it off again.
3. Choose **The table** and tap in the sets that are out, one at a time and each in order. A tile that doesn't fit the set you're building starts the next one; **New set** starts one sooner. Tap a set to change it later.
4. Your best move appears as you go: new sets to put down, sets to add to, and any part of the table to rearrange, with your own tiles outlined. On a phone, tap **Done adding tiles** to put the tiles away and bring the move to the top; **My rack** or **The table** brings them back.
5. Tap **I played it** and your rack and the table are updated. Then add the other players' moves, or the tile you drew.

Leave **My first move** on until you've put down your first 30 points. Until then only your rack counts, as in the rules. **Undo** takes back any change, and the game is saved in your browser. The **example game** link deals a made-up one to try.

## What counts as best

If you can play every tile, that's the move. Otherwise it's the one that gets the most tiles down, not counting jokers: a joker stays on your rack unless it gets another tile down with it. Between moves that are as good, it picks one that leaves more of the table where it is.

Many groups only let you move a joker from the table if you put the tile it stands for in its place. The helper moves jokers as freely as other tiles, so check any move that takes one apart.

## How it works

The solver goes through the numbers from 1 to 13. After each number, all that matters for the rest is how long the unfinished runs of each color are, and how many jokers are gone. Two arrangements that agree on those are equally good from there on, so it keeps only the better one. That way it weighs up every arrangement of the whole table without listing them. It looks first for a move that leaves nothing on your rack, then one tile, then a few more, which cuts most of the work.

Then it tries the same move without half of the table, then without half of that, and so on down to single sets. Any set the move doesn't need stays as it is. Most tables take a few hundredths of a second, and one with nearly every tile out takes under half a second.

## Built with

[Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the help window and the light / dark / system switch. Its utils plugin saves the game with its undo history and moves around the tiles with the arrow keys. All of it loads from jsDelivr, so the folder is just the page, `app.js` (the page's code), `solver.js` (the rules and the solver) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/solver.test.js` checks what counts as a set, the first move, that 400 small games get the same answer as a plain search that tries everything, that no move loses or invents a tile, and that a nearly full table is solved quickly. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.
