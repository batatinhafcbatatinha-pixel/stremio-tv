# Performance

## 2026-12-16: remote-control navigation

TV hardware is slow, so the work done on every arrow press matters most. Each
press runs `move()` in `src/nav/navigation.js`.

**Change:** `itemsOf(area)` ran `item.closest('[data-nav]')` for every item
in an area, to leave out items that belong to an area nested inside it. Rows
and grids never hold another area, so that walk up the tree was wasted on
every poster. It now runs only when the area contains another area. Also,
`areas()` and the autofocus check only need to know whether an area has *any*
focusable item, so they stop at the first one (`hasItems`) instead of
building the whole list for every area on the page. That happened on every
move between areas, for example between rows on the Home. The behaviour is
unchanged. `tests/navigation.spec.js` covers nested areas, disabled items and
autofocus, and passes on both the old and the new code.

| Metric (time per arrow press, headless Chrome, CPU slowed 4x) | Before | After |
|---|---|---|
| Home: down/up between 20 rows of 30 posters (moves between areas) | 2.1 ms | 1.1 ms |
| Home: right/left inside a row | 0.6 ms | 0.5 ms (noise) |
| Catalog grid of 600 posters: right/left | 5.7 ms | 5.2 ms |
| Catalog grid of 600 posters: down/up | 5.8 ms | 4.7 ms |
| `itemsOf` on the 600-poster grid (200 calls, mean) | 1.05 ms | 0.63 ms |
| Production `build/scripts/main.js` | 687,140 B | 687,327 B |

**Method:** `node scripts/bench-navigation.js [navDir] [cpuSlowdown=4]`
builds synthetic pages from the given `src/nav` copy: a sidebar plus 20 rows
of 30 posters, and a 600-poster wrapping grid. It loads them in headless
Chrome through the DevTools protocol, with `Emulation.setCPUThrottlingRate`
set to 4, and times `navigation.move()` plus a forced layout for each press.
The before and after runs were interleaved, 3 runs each. The table gives the
median of the 3 per-run medians, taken from the warm second pass of each run.
`performance.now()` is coarsened to 0.1 ms. No app, Stremio core or network
is involved. Tests: `pnpm test` (31 suites, 140 tests) passes. The production
build was verified with `webpack --mode production`.

**Not changed, and why:**
- Inside a large grid, most of the remaining cost (about 3.2 ms of the 5 ms
  at 4x) is `getBoundingClientRect` on every sibling, so that `pickNext` can
  score them. To cut it, the code would have to guess which candidates matter
  (for example, by DOM order) or cache rects. That could change which item
  gets focus, so it was left alone.
- On each focus change, `Grid` and `Row` re-render the list of posters they
  hold. `React.memo` on `Poster` keeps that cheap, and images are already
  limited to the rows near the focus. This was not measured here, because
  that needs the full app with the core.
- Bundle: the largest output, `scripts/572.chunk.js` (8.5 MB), is
  `@stremio/libass-wasm`'s `subtitles-octopus-assets`. `stremio-video`
  loads it on demand, only for ASS subtitles, so it costs package size but
  no startup time. The core-js polyfills in `main.js` and `worker.js` are
  needed on purpose for Chrome 47 and 68 TVs (see `babel.config.js`).
- Idle timers (device sync pull, Live TV clock, the scene's time of day) run
  every 30 s to 5 min, which costs nothing worth measuring. The animated
  scene is already still on TVs by default.
- Real TV timings could not be measured: no Tizen or webOS device was
  available. The 4x CPU slowdown is only a stand-in for one.
