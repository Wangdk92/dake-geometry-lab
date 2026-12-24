# Dake Geometry Lab · 大可图形空间系统

**An interactive geometry laboratory for elementary mathematics and mathematical olympiad preparation.**

Geometry is easier to understand when children can rotate, unfold, assemble, move, measure and experiment rather than only memorize rules. Dake Geometry Lab gives learners, families, and educators a hands-on way to explore spatial reasoning and geometry problems on a computer or tablet.

面向小学数学、奥数与空间思维训练，把抽象的二维图示变成可亲手操作的几何实验。儿童可以先观察、尝试和验证，再理解结论，而不是只记答案。

## What you can explore / 功能

| Workbench | Hands-on learning |
|---|---|
| Unit cubes / 单位方块 | Build structures, inspect layers, count cubes and explore different viewpoints. |
| 3D solids / 立体图形 | Construct and rotate solids, examine faces, edges and dimensions, and join compatible parts. |
| 2D nets & folding / 展开图 | Fold and unfold cubes, prisms, pyramids, cylinders, cones and other supported solids; compare corresponding points, edges and faces. |
| Soma cube / 立体七巧板 | Manipulate three-dimensional puzzle pieces and investigate spatial combinations. |
| Tessellations / 密铺 | Move and arrange polygons to explore how shapes fill a plane. |
| Matchsticks / 火柴棍 | Assemble and remove sticks, build square/triangular patterns and explore counting and transformation puzzles. |

Includes a structured JSON geometry import and locally processed reference-photo tools. The lab does not automatically solve every geometry problem, and the imported model must be checked against the original geometry. The interface is currently primarily in Chinese.

## Quick start

Requirements: Node.js 22.13+ (Node 24 LTS recommended), npm, and a WebGL 2 capable browser for interactive 3D.

```bash
npm ci
npm run dev
```

Open the local URL shown by Vite. No account, API key, or cloud backend is required. The public edition includes original sample models; the private hosted question library is not included.

```bash
npm test
npm run typecheck
npm run build
npm run start
```

The production build is in `dist/` and can be served by a static web server. See [geometry JSON import](docs/QUESTION_IMPORT.md) and [matchsticks](docs/MATCHSTICKS.md).

## Design and contribution

The React + TypeScript application uses Three.js / React Three Fiber for 3D interaction, SVG for planar geometry and Zustand for workspace state. It emphasizes independent exploration through direct manipulation, model validation, reversible actions and visual feedback. Contributions to geometry correctness, accessible interaction, tests, localization and original educational examples are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

This is the initial independently maintained public edition. The maintainer is developing further AI literacy courses for children worldwide; those future materials are not represented as published here. The current project is free for learners.

## Privacy

The public edition stores the geometry workspace in your browser and uses local files for import/export. Reference photos are processed locally; there is no private hosted question storage or telemetry code in this public version. Never upload or commit children's personal information or copyrighted textbook pages.

## License

- Original software source: [GNU GPL v3.0 only](LICENSE) (SPDX: GPL-3.0-only). Commercial use of the software is permitted under GPL; distributed modified versions must comply with its source and licensing obligations.
- Independently authored educational materials explicitly marked in [learning-materials/](learning-materials/README.md): [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Noncommercial sharing and adaptation with attribution are permitted; commercial use requires separate permission. GPL rights in the software are unaffected.
- Dake Geometry Lab name and branding are not licensed for endorsement or impersonation. Third-party packages and fonts retain their own licenses (see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).

Maintained by **Dake Wang**.
