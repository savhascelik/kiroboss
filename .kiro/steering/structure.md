---
inclusion: always
---

# Repository structure

```text
packages/
  protocol/      stream event schema, guards, classifiers (no deps)
  game-engine/   deterministic simulation: heroes, foes, harvest, economy
  renderer/      Three.js scene: field, fog, camera, meshes, effects
  hook-core/     recorder + installer + stream tail (phase 2)
apps/
  showcase/      browser preview with a simulated Kiro stream
  extension/     Kiro IDE extension, webview host (phase 2)
  arena-server/  leaderboard + online field + duel relay (phase 2)
scripts/         repo tooling (line limit check)
.kiro/           steering, specs, hooks, agents, workflows (tracked)
```

- Tests sit next to the code as `*.test.ts`.
- Each package exposes one `src/index.ts`. Import other packages only through it.
- Files and folders use kebab-case. Types use PascalCase, functions camelCase.
