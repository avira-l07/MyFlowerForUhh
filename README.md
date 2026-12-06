# 🌸 Interactive Particle Flower Garden

An immersive, interactive botanical experience created with **Three.js, WebGL, and GLSL shaders**.

Watch beautiful purple Stargazer lilies grow from their roots, bloom through thousands of particles, sway naturally, and respond to your cursor. Explore a living digital garden featuring glowing pollen, floating particles, interactive flowers, and cinematic particle transformations—preserving the original purple Stargazer lily palette, fuzzy white edge fur, green bud, and wilted flower.

### ✨ Features
- 🌱 Procedural root, ground mound, stem, and leaf growth
- 🌸 Animated purple Stargazer lilies with petal-by-petal blooming
- ✨ GPU-powered particle effects, glowing outlines, and `UnrealBloomPass` post-processing
- 🖱️ Interactive cursor-following and cursor-facing flowers with natural stem bending
- 🌿 Coherent organic wind, leaf waves, and subtle petal breathing
- 💫 GPU particle assembly and disassembly along curved/spiral trajectories
- 🌟 Floating golden pollen, click bursts, swirling spiral particle ribbons, ground ripple rings, drifting petals, and cursor trails
- 💜 Cinematic dark aesthetic with purple and golden lighting and an animated filigree quote display

### 🛠️ Tech Stack
- Three.js (`0.170.0`)
- WebGL
- GLSL Shaders
- JavaScript (ES Modules)
- HTML5 & CSS3

---

## 🚀 Run Locally

No build step is required (uses ES modules + Three.js CDN import map). Serve `d:\edit flower\flower` over HTTP:

```bash
python -m http.server 5173 --bind 127.0.0.1 --directory "d:\edit flower\flower"
```

Then open `http://127.0.0.1:5173` in your browser (append `?low=1` for reduced particle density on weaker GPUs).

---

## 🏗️ Architecture & Implemented Techniques

- **State Controller (`src/controller.js`)**: `AnimationController` managing `DORMANT`, `ROOT_GROWTH`, `STEM_GROWTH`, `LEAF_GROWTH`, `BUD_FORMATION`, `BLOOMING`, `FULL_BLOOM`, `PARTICLE_ASSEMBLY`, and `PARTICLE_DISASSEMBLY` with continuous overlapping easing curves.
- **Root-to-Flower Procedural Geometry (`src/geometry.js`, `src/palette.js`)**:
  - Branching `CatmullRomCurve3` roots (`createRoots`) and mossy particle ground mound (`createGround`).
  - Cylindrical normal/binormal stems with tapered receptacles (`createStemsAndLeaves`) and independent pointed leaves.
  - Three open purple Stargazer lilies (`createLilyFlower`), upper green bud (`createBud`), and cream-yellow wilted lily (`createWiltedLily`), each storing closed-bud coordinates (`aClosedPos`), growth order (`aGrowthOrder`), and part metadata (`aPartMeta`).
- **Independent Flower Interaction (`src/main.js`)**:
  - `Raycaster` hit-testing on individual `THREE.Group` flower nodes with spring physics (`springPos` / `springVel`), smooth cursor-facing rotation (`currentLookQuat`), synchronized stamen steering (`uStamenQuat`), and real-time GPU stem bending (`applyStemBend`).
  - Responsive framing (`getFrameOffsetX`) and desktop/mobile pointer & touch support.
- **Custom GLSL Shaders & Aura Effects (`src/shaders.js`, `src/effects.js`, `src/pollen.js`)**:
  - Coherent height-scaled wind sway (`computeSway`), petal unfolding, energy waves radiating from flower centers to petal tips, cursor repulsion/ripples, and GPU curved/spiral assembly & disassembly.
  - White fuzzy edge fur (`buildEdgeFurLines`), swirling 3D spiral particle ribbons (`createSwirlRibbons`), glowing concentric ground ripple rings (`createGroundRings`), and drifting particle petals (`createDriftingPetals`).
  - `PollenAndTrailSystem` for ambient golden-orange pollen, click/center-click bursts, random twinkling background motes, and multi-toned cursor trails.
  - `EffectComposer` + `RenderPass` + `UnrealBloomPass` + `OutputPass` tuned to glow highlights without washing out purple petal details.

---

## 🎮 Controls

- **Move cursor**: Flowers and stamens subtly turn toward your cursor, leaving shimmering particle trails and a soft cursor light halo.
- **Click / Drag a flower**: Select and smoothly move it with mouse or touch (its stem bends naturally while staying attached); release drag/touch, click again, or click empty space to return smoothly.
- **Double-click / Double-tap a flower**: Toggle blooming/closing independently.
- **Click flower center**: Release a golden-orange pollen burst.
- **`R` or Replay Growth**: Replay the full root-to-flower growth sequence and quote animation.
- **`Space` / `D` / `A` or Disassemble**: Trigger GPU particle disassembly and curved reassembly.
- **`B`**: Toggle bloom/close across all three purple lilies.

---

**A little digital garden where flowers come to life through code.**
