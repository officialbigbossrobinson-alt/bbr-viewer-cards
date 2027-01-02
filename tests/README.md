# Tests

Start a test copy (never the real app): `bash tests/run.sh fresh`, then `node tests/v49-api.js` and (after another fresh start) `node tests/v50-api.js`, `node tests/v51-api.js`. Browser crawl: `bash tests/run.sh fresh`, then `node tests/v49-ui.js` (needs playwright).
Run both before every release. `tests/lib.js` has the helpers.
`node tests/v52-pages.js`: opens every OBS page at once (more than the 6 connections a browser allows) and checks they all load and react.
`node tests/v53-look.js`: the Birthday theme on every screen, one alert in every theme, and nothing cut off or overlapping on the penalty screen.
`node tests/v54-theme.js`: the Ashen King theme, the theme button and dock list, and the Starting Soon background choices.
`node tests/v56-tickets.js`: giving and taking giveaway tickets by hand, with 1,900 viewers.

`node tests/v57-update.js`: the update window while live (asks once, then installs).

`node tests/v58-level.js`: giveaways by card level without tickets, every draw against every card.

`node tests/v59-timed.js`: timed power-ups and the gaming monitor (a pretend one: the real script in tools/monitor.ps1 only runs on Windows).

`node tests/v60-helper.js`: the gaming PC's monitor helper, the real program with a pretend monitor (needs mono and a display, e.g. Xvfb). `tests/v60-windows.js` runs only on Windows: the helper-test workflow does both there whenever the helper changes. After changing tools/helper/Helper.cs, run tools/helper/build.sh and commit the exe.
`node tests/v60-cupcam.js`: cup ties put the game and camera in the corner box and back again, with a pretend OBS (no playwright needed).
`node tests/v60-monthly.js`: the monthly draw, from the first ticket to the winner. `SHOTS=/tmp/x/` saves pictures.
`node tests/v60-cost.js`: the giveaway meter's percentage bar.
`node tests/v60-eaclubs.js`: real Pro Clubs stats, with a pretend EA: linking, cards, the on-screen panel, the ticker, !clubstats, auto results, reds, pens, points and the pages.
`node tests/v62-fantasy.js`: the chat fantasy league and the back page, with a pretend EA and a pretend Discord: picks, scoring, weeks, headlines, the picture, switches and both pages. `SHOTS=/tmp/x/` saves pictures.
`node tests/v63-freekick.js`: the free kick shootout: what chat types, the odds, whole games in both pick modes, settings and buttons (no playwright needed).
`tests/v63-flights.js`: paste into the console of a test overlay once a 3D game has been on screen. Thousands of random kicks: every result from the server must have a flight that ends that way.
