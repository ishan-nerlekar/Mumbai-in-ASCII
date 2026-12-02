# MUMBAI.EXE — Living ASCII Seasons

A real-time ASCII rendering of Mumbai seen from above the bay: one full-screen
scene that drifts through four seasons. The city stays in place; spring/summer,
monsoon, autumn and winter dissolve into one another so slowly that you rarely
catch it changing.

What is in the frame: the Gateway of India on its quay (three-quarter view), the
Taj Mahal Palace and Rajabai Clock Tower across the bay, Marine Drive curving away
as a ribbon of lamps and traffic, a carpet of city blocks, boats at anchor, the
Bandra–Worli Sea Link on the horizon, and a skyline modelled on real towers (The
Imperial, Palais Royale, Lokhandwala Minerva, World One, Omkar 1973, Antilia,
Three Sixty West and others, heights to scale with each other).

Started from `MUMBAI_EXE_BUILD_PROMPT.md` and the reference images in this folder.
The brief describes a 2 × 2 grid; this version deliberately uses a single scene
instead, composed after an aerial night photograph of the bay.

## Experiment on this branch (`experiment/smooth-look`)

`main` is the product as it stands. This branch only changes how the cell grid is put
on screen, to try a softer, smoother look. The footer has a `[LOOK:…]` button:

| Look | What it is |
| --- | --- |
| `CRISP` | The product as on `main`: hard glyphs, 30 fps |
| `SOFT` | The same glyphs, with a blurred copy of the picture laid underneath, bloom on the highlights, each cell's colour eased from frame to frame, and the display's full frame rate |
| `DOTS` | `SOFT`, but every cell is drawn as round dots whose size follows the weight of the glyph it would have shown |

The scene, seasons and timing are untouched; everything is in `src/engine/renderer.ts`
plus the button in `src/App.tsx`.

## Run

Requires Node 20+ (tests need Node 22.6+) and a browser with WebGL2.

```bash
npm install
npm run dev       # http://localhost:5173
```

Other scripts:

```bash
npm run build     # type-check + production build into dist/
npm run preview   # serve the production build
npm test          # season-timing self-check
```

## Controls

| Control | What it does |
| --- | --- |
| Season names (header) | Dissolve forward to that season (about 3 s per season passed) |
| `[AUTO]` / `[MANUAL]` | Automatic cycle, or hold the season until you change it |
| `[PAUSE]` / `[RESUME]` | Freeze / continue the automatic cycle (weather, water and traffic keep moving) |
| `[<]` `[>]` | Previous / next season |
| `STEP` slider | Seconds per season, 4–40 (default 14). In the automatic cycle the dissolve takes 70% of each step |
| `[MOTION:FULL/LOW]` | Reduced motion: slow ambient motion, no lightning or fireworks. Starts on `LOW` if the OS asks for reduced motion |

## How it is put together

| File | Role |
| --- | --- |
| `src/scene/geometry.ts` | Shared geometry, rasterised once per grid size with seeded randomness: the road's centre line and the land / sea / road regions it defines, the city blocks, skyline, landmarks, boats, and the map of how the sea catches each lamp |
| `src/scene/seasons.ts` | The four seasonal parameter sets (sky, clouds, light, city palette, water, weather) |
| `src/scene/layers.ts` | Motion layers. Sky and sea are continuous shaded fields — drifting, boiling noise mapped onto a glyph ramp — with stars, sun/moon, lightning, birds, an airliner, twinkling windows, lamps, drawn vehicles on Marine Drive, boats riding the swell, ferries, wave spray, fireworks, petals/leaves and rain on top |
| `src/engine/rotation.ts` | Seasonal phase / timing controller (pure, elapsed-time driven) |
| `src/engine/renderer.ts` | WebGL2 character-grid renderer: the whole grid is drawn from a glyph atlas in one call; also the `requestAnimationFrame` loop and the season-to-season morph |
| `src/App.tsx`, `src/styles.css` | Terminal-style frame, season strip and controls |

The scene is simulated on the CPU into a grid of cells (glyph, ink colour,
background colour) and uploaded to the GPU each frame. During a change both seasons
are simulated and blended in place: colours crossfade everywhere at once while each
cell flips its glyph at its own random moment. Timing uses elapsed time, so a late
frame or a backgrounded tab resumes on the season the clock says it should be on.

The grid scales with the viewport and device pixel ratio (about 410 × 120 cells on a
1680 px wide window, each character roughly 4 px wide, so the picture reads before the glyphs do). Below roughly 980 × 520 the page scrolls.
