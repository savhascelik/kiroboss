# Design: playable visual core

## Art approach

Stylized real-time 3D with Three.js (WebGL), everything procedural:

- Pumpkins are carved from a sphere in code (ribs, grooves, dimples, groove shading in vertex colors). Faces are curved planes masked by canvas-drawn textures and drawn additively, so they glow.
- The hero is a lathe-turned spirit with a pearl material (clearcoat, fresnel rim, rippling hem in the vertex shader) and an extruded crystal blade.
- Atmosphere comes from exponential fog matched to the sky horizon, a low warm sun, a cool fill light, drifting embers, bloom, a soft vignette and fine grain.
- Effects: CPU point particles (additive glow and normal-blended dirt), camera-facing trail ribbons, afterimages, shader-driven crescent swooshes and shock rings, lances and flashes.
- ASCII is not used: it would fight the calm, noble look.

All of it compiles to GLSL at runtime, which needs no `unsafe-eval` and no WASM.

## Layers

```text
protocol  ->  game-engine  ->  renderer  ->  showcase / extension webview
 events        World (pure)     reads World     DOM HUD + dock + input
```

- `GameEngine` queues events and player commands and applies them at the next 60 Hz tick.
- The world keeps an effect log (`fx` with sequence numbers). The renderer's `FxDirector` plays each record once; the engine never knows about pixels.
- `BossRenderer.render(world, dt)` syncs one view per hero and foe, plays new effects, moves the camera, recycles the field around the lead hero, and draws through the post chain (`?quality=low` skips post).

## Field

Cells of 2.7 units around the lead hero. A cell hash decides presence, size, tilt, burial depth and ripeness; value noise forms clusters and clearings. Instanced meshes draw bodies, stems, blob shadows and a few softly glowing sleeping faces. Pumpkins duck into the soil where an actor stands. Leaves and dry tufts use a finer grid.

## Game loop

Tool event -> foe grows (value fixed by the event) -> hero dashes and strikes (style by model) -> harvest -> Code orbs fly -> Code lands. Every 15th tool event or a failing test raises a boss. Stop -> slow motion to rest. Prompt -> resume.

## Economy

`stats.code` counts landed Code from real events only. Efficiency is `code / creditsUsed * 100`. Credit and model sources are fields on the event (`credits`, `model`), filled in phase 2 once their source is confirmed.
