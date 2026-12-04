---
inclusion: always
---

# Repository structure

```text
packages/
  protocol/      stream event schema, guards, classifiers (no deps)
  game-engine/   deterministic simulation: heroes, foes, harvest, economy
  renderer/      Three.js scene: field, fog, camera, meshes, effects
  hook-core/     recorder, git worker, installer, stream tail, window registry
apps/
  showcase/      browser preview with a simulated Kiro stream
  extension/     Kiro IDE extension: host, webview, VSIX staging
  arena-server/  online field, duels, leaderboard, static showcase
scripts/         repo tooling (line limit check, procedural store icon)
.kiro/           steering, specs, hooks, agents, workflows (tracked)
```

- Tests sit next to the code as `*.test.ts`.
- Each package exposes one `src/index.ts`. Import other packages only through it.
- Files and folders use kebab-case. Types use PascalCase, functions camelCase.
