# MUMBAI.EXE — Living ASCII Seasons

You are a senior creative developer, generative-art engineer, and frontend motion designer. Build a polished, working, real-time ASCII art experience of Mumbai's waterfront.

**Read the entire brief before coding. Inspect the existing repository first. Then implement the experience in the repository. Do not stop at a plan, mockup, or static illustration.**

## 1. The essential composition

The composition is a fixed **2 × 2 grid of four equal panels**, closely following `reference-01-four-panel-layout.png`.

Keep all four panels visible at all times. Do not turn this into one full-width panorama, a slideshow, or four separate pages.

Initial arrangement, matching the first reference:

| Position | Initial seasonal phase | Visual character |
|---|---|---|
| Top-left | **SPRING / SUMMER** | Bright warm daylight, pale sky, golden sun, light haze |
| Top-right | **MONSOON** | Deep blue-grey sky, dense clouds, diagonal rain, occasional lightning |
| Bottom-left | **AUTUMN / POST-MONSOON** | Copper-orange sunset, long warm reflections, calmer sky |
| Bottom-right | **WINTER** | Clear dark night, moon and sparse stars, cool blue water, warm city lights |

Each panel shows the **same underlying Mumbai waterfront and skyline geometry**, rendered under a different seasonal environment. The skyline and the Bandra–Worli Sea Link should be recognizable in every panel. Keep panel dimensions, borders, camera framing, and overall layout stable while the environmental appearance changes.

Use the first reference for composition and panel arrangement. Use `reference-02-ascii-atmosphere.png` only for ASCII character treatment, colour restraint, texture, and general atmosphere. If the references appear to conflict, the four-panel layout in reference 01 takes priority.

## 2. The defining animation: seasons rotate between panels

The four seasonal identities should **circulate clockwise through the four fixed panels**. Do not merely animate weather independently in place, and do not fade the entire screen to black between scenes.

Clockwise mapping:

- Top-left → Top-right
- Top-right → Bottom-right
- Bottom-right → Bottom-left
- Bottom-left → Top-left

The first arrangement is:

- Top-left: Spring / Summer
- Top-right: Monsoon
- Bottom-right: Winter
- Bottom-left: Autumn / Post-Monsoon

Every **4 seconds**, advance all four seasonal identities one position clockwise. The seasonal identity moves; the panel frame and its position do not.

| Elapsed time | Top-left | Top-right | Bottom-right | Bottom-left |
|---|---|---|---|---|
| 0–4 s | Spring / Summer | Monsoon | Winter | Autumn / Post-Monsoon |
| 4–8 s | Autumn / Post-Monsoon | Spring / Summer | Monsoon | Winter |
| 8–12 s | Winter | Autumn / Post-Monsoon | Spring / Summer | Monsoon |
| 12–16 s | Monsoon | Winter | Autumn / Post-Monsoon | Spring / Summer |
| 16 s onward | Repeat seamlessly | | | |

**Timing requirements:**

- Default step duration: exactly 4 seconds.
- Full loop: 16 seconds.
- Transition smoothly at each 4-second boundary. Use a brief crossfade / character morph of roughly 0.7–1.0 seconds around the boundary; avoid hard cuts or flashes.
- The movement should read as a clockwise exchange of seasonal identities across the grid. Use the same timing in every panel so the rotation is coherent.
- Start automatically on page load and loop forever.
- Provide a speed control, but set the initial/default value to 4 seconds per step.
- Provide pause / resume and a manual season-phase control or step control. Returning to automatic mode must resume the 4-second clockwise cycle.
- Use elapsed animation time rather than chained timeouts, so the sequence remains stable if a frame is delayed or the tab is backgrounded.

## 3. Mumbai scene and landmarks

Build a custom, procedural ASCII scene. Do not rely on a photograph with an ASCII filter as the primary artwork.

Include:

- The **Bandra–Worli Sea Link**, with its distinctive cable-stayed towers and sweeping cables. It should be one of the most recognizable features in every panel.
- A dense but varied Mumbai high-rise skyline.
- A recognizable Gateway of India silhouette in the waterfront composition, without letting it overpower the Sea Link.
- Arabian Sea in the foreground, with enough room for waves and reflections.
- A few palm trees, waterfront lights, and smaller coastal details.

Keep the geometry coherent between panels: same horizon, building positions, bridge silhouette, and waterline. Seasonal rendering should change the lighting, weather, atmosphere, and water treatment—not randomly rearrange the city.

## 4. ASCII art direction

The artwork itself must be drawn from text characters, preferably using a Canvas-based character grid. It should feel like a carefully composed terminal artwork, not a low-resolution photograph filter.

Use a deliberate character palette, for example:

- Fine atmosphere: `. , : ;`
- Clouds / sky texture: `- _ ~`
- Water: `~ = - .`
- Buildings: `| / \\ # % +`
- Windows / lights: `o * + .`
- Bridge cables: `/ \\ |`
- Dense shadows: `# % @`
- Rain: `| / ' .`
- Leaves / blossoms: small clusters of `* + .`

Vary character density and brightness to create depth. Use sparse, lower-contrast characters in the distant sky; stronger architectural outlines in the skyline; crisp high-contrast characters for the Sea Link; and horizontally layered characters for sea and reflections.

Use colour selectively. Suggested near-black background: `#05070A`.

- Spring / Summer: muted gold, warm cream, pale cyan, soft green.
- Monsoon: deep navy, slate blue, electric-cyan highlights, occasional white lightning.
- Autumn / Post-Monsoon: copper, amber, muted orange, dusty pink.
- Winter: midnight blue, silver, icy cyan, warm window lights.

Keep the colours restrained and legible. Avoid rainbow gradients, excessive neon, and the generic green Matrix look.

## 5. Independent motion inside each panel

The seasonal circulation is the main animation, but each panel should also feel alive. Motion continues while seasonal identities rotate.

**Sky and atmosphere**
- Clouds drift at different speeds and depths.
- Small groups of birds cross the skyline occasionally.
- The sun or moon is appropriate to the panel's time-of-day treatment.
- Stars twinkle subtly in the winter scene.
- Atmospheric haze responds to the current seasonal phase.

**Weather**
- Monsoon rain falls diagonally at varied speeds and densities.
- Clouds gather and disperse gradually.
- Rare, brief lightning illuminates the monsoon panel; do not use frequent strobing.
- Rain fades naturally when the monsoon identity leaves a panel.

**Sea**
- ASCII waves move continuously and independently of the season cycle.
- Building and bridge reflections shimmer and respond to the lighting.
- A small ferry or boat crosses the water occasionally.
- Water becomes more turbulent in monsoon and calmer in winter.

**City**
- A small number of windows flicker gently and independently.
- Traffic lights move across the Sea Link at a believable, subtle speed.
- A Mumbai local train may occasionally pass through an appropriate foreground / elevated-track layer if it can be placed without distorting the waterfront composition. Do not force it into the scene if the geography looks implausible.
- Waterfront lights gradually become more prominent in darker conditions.

Use varied speeds and restrained motion. Avoid every character moving at once or all layers scrolling in synchrony.

## 6. Terminal-style interface

Keep the interface minimal and subordinate to the artwork. Use thin borders and small monospace labels, inspired by reference 01.

Possible labels:

- Top-left: `MUMBAI.EXE [RUNNING]`
- Top-right: `SAME CITY. DIFFERENT SEASONS.`
- Each panel: its current seasonal phase and a small time-of-day label.
- Footer: `MUMBAI, INDIA | ARABIAN SEA | SEASONAL CYCLE: 4.0s`
- A subtle blinking terminal cursor.

Controls should be compact and unobtrusive:

- Automatic / manual mode
- Pause / resume
- Previous / next seasonal arrangement
- Step duration / animation speed
- Optional reduced-motion setting

No large cards, oversized buttons, dashboard layout, or unnecessary interface chrome. The artwork should occupy most of the viewport.

## 7. Technical implementation

First inspect the current repository, framework, dependencies, and conventions. Preserve the existing stack when sensible. Do not overwrite existing work blindly.

If the repository is empty or there is no suitable frontend, use:

- React + TypeScript + Vite
- HTML Canvas for the ASCII renderer
- CSS for layout, typography, borders, and controls

Build the scene procedurally and separate the implementation into sensible modules:

- Shared Mumbai scene geometry
- Seasonal visual parameters
- Seasonal rotation / timing controller
- ASCII character-grid renderer
- Independent motion layers
- UI controls and responsive layout

Implementation requirements:

- Use `requestAnimationFrame` for rendering.
- Do not trigger React state updates for every animation frame; keep the render loop in Canvas / refs.
- Use delta time or elapsed time for frame-rate-independent animation.
- Use deterministic seeded randomness for stable building details and repeatable window placement.
- Avoid unnecessary allocations inside the animation loop.
- Scale the character grid to the viewport and device pixel ratio.
- Keep the four panels aligned and equal-sized; maintain a sensible minimum character size.
- On narrow screens, preserve all four panels in a readable 2 × 2 layout where possible; if necessary, allow scrolling rather than silently changing to a single panorama.
- Respect reduced-motion preferences.
- No paid APIs or external services.

## 8. Development and quality loop

Work in this order:

1. Inspect the repository and identify the right integration point.
2. Build the stable four-panel layout and shared Mumbai skyline geometry.
3. Make the Sea Link recognizable in all four panels.
4. Render the four distinct seasonal phases in ASCII.
5. Implement the clockwise 4-second seasonal rotation and 16-second loop.
6. Add the smooth transition at each boundary.
7. Add independent motion for clouds, rain, birds, water, reflections, boats, and city lights.
8. Add the small terminal interface and controls.
9. Run the application and inspect the actual rendered result.
10. Fix visual issues, especially illegible ASCII, weak bridge geometry, uneven panel layout, abrupt transitions, or excessive motion.

Do not claim completion without running the application and checking the result. If browser tooling or screenshot tooling is available, use it to inspect the actual page. Otherwise, run the app and verify the build and runtime output.

## 9. Definition of done

The result is complete only when:

- A stable 2 × 2 grid is visible, matching the first reference.
- The four initial panels show Spring / Summer, Monsoon, Autumn / Post-Monsoon, and Winter.
- All panels depict the same recognizable Mumbai skyline and Bandra–Worli Sea Link.
- Seasonal identities rotate **clockwise by one panel every 4 seconds**.
- The complete rotation takes 16 seconds and repeats seamlessly.
- Transitions are smooth, not hard cuts.
- Clouds, weather, water, reflections, and selected city details move independently.
- The user can pause, resume, and adjust the step duration.
- The page works locally, is responsive, and has clear run instructions.

**Creative north star: the city stays in place; the seasons travel through it.** Keep the four-panel composition from reference 01 as the defining visual. Do not reinterpret the brief as a single panoramic scene.
