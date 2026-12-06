import * as THREE from 'three';
import { PALETTE } from './palette.js';

/**
 * Generates short, delicate edge fur hairs (0.05 - 0.15 units) with normal blending
 * and full growth/bloom/disassembly attributes matching their parent particles.
 */
export function buildEdgeFurLines(edgeSamples, rng, densityScale = 1.0) {
  const positions = [];
  const closedPositions = [];
  const colors = [];
  const alphas = [];
  const seeds = [];
  const growthOrders = [];
  const partMeta = [];

  const tmpDir = new THREE.Vector3();
  const curlDir = new THREE.Vector3();

  for (let i = 0; i < edgeSamples.length; i++) {
    const sample = edgeSamples[i];
    const len = (0.05 + rng() * 0.1) * sample.lengthScale;

    tmpDir
      .copy(sample.normal)
      .add(
        new THREE.Vector3(
          (rng() - 0.5) * 1.1,
          (rng() - 0.5) * 1.1,
          (rng() - 0.5) * 0.6
        )
      )
      .normalize();

    curlDir
      .copy(tmpDir)
      .add(
        new THREE.Vector3(
          (rng() - 0.5) * 0.8,
          (rng() - 0.5) * 0.8,
          (rng() - 0.5) * 0.4
        )
      )
      .normalize();

    const p0 = sample.pos;
    const half = len * 0.55;
    const p1x = p0.x + tmpDir.x * half;
    const p1y = p0.y + tmpDir.y * half;
    const p1z = p0.z + tmpDir.z * half;

    const p2x = p1x + curlDir.x * half;
    const p2y = p1y + curlDir.y * half;
    const p2z = p1z + curlDir.z * half;

    positions.push(p0.x, p0.y, p0.z, p1x, p1y, p1z);
    positions.push(p1x, p1y, p1z, p2x, p2y, p2z);

    const cp = sample.closedPos || p0;
    const chalf = half * 0.35;
    const c1x = cp.x + tmpDir.x * chalf;
    const c1y = cp.y + tmpDir.y * chalf;
    const c1z = cp.z + tmpDir.z * chalf;
    const c2x = c1x + curlDir.x * chalf;
    const c2y = c1y + curlDir.y * chalf;
    const c2z = c1z + curlDir.z * chalf;

    closedPositions.push(cp.x, cp.y, cp.z, c1x, c1y, c1z);
    closedPositions.push(c1x, c1y, c1z, c2x, c2y, c2z);

    const c = PALETTE.furWhite;
    colors.push(
      c.r, c.g, c.b, c.r, c.g, c.b,
      c.r, c.g, c.b, c.r, c.g, c.b
    );

    const rootAlpha = (0.08 + rng() * 0.12) * Math.min(sample.density, 1.1) * densityScale;
    const midAlpha = rootAlpha * 0.45;
    alphas.push(rootAlpha, midAlpha, midAlpha, 0.0);
    seeds.push(sample.seed, sample.seed, sample.seed, sample.seed);

    const go = sample.growthOrder ?? 0.5;
    growthOrders.push(go, go, go, go);

    const pIdx = sample.petalIdx ?? -1;
    const rU = sample.radialU ?? 0.5;
    const pType = sample.partType ?? 5;
    const bId = sample.stemBranchId ?? -1;
    for (let k = 0; k < 4; k++) {
      partMeta.push(pIdx, rU, pType, bId);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aClosedPos', new THREE.Float32BufferAttribute(closedPositions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alphas, 1));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  geometry.setAttribute('aGrowthOrder', new THREE.Float32BufferAttribute(growthOrders, 1));
  geometry.setAttribute('aPartMeta', new THREE.Float32BufferAttribute(partMeta, 4));
  return geometry;
}

/**
 * Draws explicit horizontal gray streak bands at the three measured regions:
 * 1) left-center above the middle, 2) left-center below the middle, 3) lower-center.
 * Placed behind the petals (z < -0.15) so petals occlude them naturally.
 */
export function buildCrossConnectLines(rng, densityScale = 1.0) {
  const positions = [];
  const alphas = [];
  const seeds = [];

  const bands = [
    { xMin: -1.45, xMax: 0.45, yMin: 0.75, yMax: 2.35, count: 420 },  // left-center above middle
    { xMin: -1.65, xMax: 0.40, yMin: -0.75, yMax: 0.65, count: 520 }, // left-center below middle
    { xMin: -0.65, xMax: 0.95, yMin: -2.15, yMax: -0.85, count: 380 }, // lower-center
  ];

  for (const band of bands) {
    const n = Math.round(band.count * densityScale);
    for (let i = 0; i < n; i++) {
      const y = THREE.MathUtils.lerp(band.yMin, band.yMax, rng());
      const x0 = THREE.MathUtils.lerp(band.xMin, band.xMax - 0.35, rng());
      const len = 0.45 + rng() * (band.xMax - x0) * 0.85;
      const x1 = Math.min(band.xMax, x0 + len);
      const tilt = (rng() - 0.5) * 0.035;
      const z = -0.22 - rng() * 0.25;

      positions.push(x0, y, z, x1, y + tilt, z);
      const a = 0.035 + rng() * 0.055;
      alphas.push(a, a * 0.8);
      const s = rng() * 100;
      seeds.push(s, s);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alphas, 1));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  return geometry;
}

/**
 * Luminous 3D spiral particle streams orbiting gracefully around the bouquet
 * with travelling comet pulses in violet-magenta and warm gold.
 */
export function createSwirlRibbons(rng, densityScale = 1.0) {
  const ribbonSpecs = [
    { yMin: -2.4, yMax: 1.4, rMin: 2.35, rMax: 1.75, turns: 1.45, phase: 0.0, speed: 0.14, count: 520 },
    { yMin: -1.1, yMax: 2.6, rMin: 2.05, rMax: 1.55, turns: -1.25, phase: 2.2, speed: 0.11, count: 440 },
    { yMin: -2.8, yMax: -0.3, rMin: 2.75, rMax: 2.15, turns: 1.15, phase: 4.1, speed: 0.12, count: 380 },
  ];

  const positions = [];
  const colors = [];
  const tVals = [];
  const seeds = [];
  const sizes = [];
  const ribbonIds = [];

  const violet = new THREE.Color('#c85ce0');
  const lilac = new THREE.Color('#f0c4ff');
  const gold = new THREE.Color('#fae08c');

  ribbonSpecs.forEach((spec, rIdx) => {
    const n = Math.max(160, Math.round(spec.count * densityScale));
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const angle = spec.phase + t * Math.PI * 2 * spec.turns;
      const radius = THREE.MathUtils.lerp(spec.rMin, spec.rMax, t) + Math.sin(t * Math.PI * 3) * 0.16;
      const jitterR = (rng() - 0.5) * 0.14;
      const jitterY = (rng() - 0.5) * 0.12;

      const x = Math.cos(angle) * (radius + jitterR);
      const y = THREE.MathUtils.lerp(spec.yMin, spec.yMax, t) + jitterY;
      const z = Math.sin(angle) * (radius * 0.52 + jitterR) - 0.1;

      positions.push(x, y, z);
      tVals.push(t);
      seeds.push(rng() * 100);
      ribbonIds.push(rIdx);

      const isGold = rng() < 0.28;
      const c = isGold
        ? gold.clone()
        : violet.clone().lerp(lilac, rng() * 0.75);
      colors.push(c.r, c.g, c.b);

      const isSpark = rng() < 0.14;
      sizes.push(isSpark ? 2.2 + rng() * 1.5 : 0.9 + rng() * 1.1);
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('aT', new THREE.Float32BufferAttribute(tVals, 1));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  geometry.setAttribute('aRibbonId', new THREE.Float32BufferAttribute(ribbonIds, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uViewScale: { value: window.innerHeight / 680 },
      uVisibility: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aT;
      attribute float aSeed;
      attribute float aSize;
      attribute float aRibbonId;

      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uViewScale;
      uniform float uVisibility;

      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        float speed = aRibbonId < 0.5 ? 0.14 : (aRibbonId < 1.5 ? 0.11 : 0.125);
        float head = fract(uTime * speed + aRibbonId * 0.37);
        float dist = fract(head - aT);
        // Bright comet head with long tapering tail
        float tail = exp(-dist * 4.5) * smoothstep(0.0, 0.08, aT) * smoothstep(1.0, 0.88, aT);
        float baseMist = 0.12 * sin(aT * 3.14159265);
        float twinkle = 0.72 + 0.28 * sin(uTime * 3.4 + aSeed * 1.9);

        vec3 pos = position;
        pos.y += sin(uTime * 0.8 + aT * 6.283 + aRibbonId) * 0.045;

        vColor = color * (1.1 + tail * 1.25);
        vAlpha = (baseMist + tail * 0.92) * twinkle * uVisibility;

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        float distCam = max(-mvPosition.z, 1.0);
        gl_PointSize = clamp(aSize * (0.85 + tail * 0.85) * uPixelRatio * uViewScale * (10.4 / distCam), 0.0, 11.0);
        if (vAlpha < 0.02) gl_PointSize = 0.0;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv);
        if (d > 0.5) discard;
        float glow = exp(-d * d * 14.0);
        float alpha = smoothstep(0.5, 0.05, d) * vAlpha;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(vColor * (1.15 + glow * 0.65), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return { points, material };
}

/**
 * Glowing spiral & concentric ground ripple rings around the base from which the plant grows directly.
 */
export function createGroundRings(base, rng, densityScale = 1.0) {
  const rings = [
    { rx: 0.75, rz: 0.24, count: 120, ringIdx: 0 },
    { rx: 1.35, rz: 0.42, count: 170, ringIdx: 1 },
    { rx: 2.0, rz: 0.62, count: 220, ringIdx: 2 },
    { rx: 2.68, rz: 0.82, count: 240, ringIdx: 3 },
    { rx: 3.35, rz: 1.02, count: 220, ringIdx: 4 },
  ];

  const positions = [];
  const colors = [];
  const seeds = [];
  const sizes = [];
  const ringIds = [];
  const ringNorms = [];

  const violet = new THREE.Color('#b64de6');
  const pale = new THREE.Color('#f3cbff');
  const gold = new THREE.Color('#fae08c');

  // Concentric rings
  for (const ring of rings) {
    const n = Math.max(70, Math.round(ring.count * densityScale));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (rng() - 0.5) * 0.04;
      const radialJitter = (rng() - 0.5) * 0.06;
      const x = base.x + Math.cos(a) * (ring.rx + radialJitter);
      const z = base.z + Math.sin(a) * (ring.rz + radialJitter * 0.35);
      const y = base.y - 0.14 + (rng() - 0.5) * 0.025;

      positions.push(x, y, z);
      seeds.push(rng() * 100);
      ringIds.push(ring.ringIdx);
      ringNorms.push(ring.ringIdx / 4.0);

      const c =
        ring.ringIdx <= 1 && rng() < 0.4
          ? gold.clone()
          : violet.clone().lerp(pale, rng() * 0.68);
      colors.push(c.r, c.g, c.b);
      sizes.push(rng() < 0.18 ? 2.1 + rng() * 1.1 : 1.0 + rng() * 0.9);
    }
  }

  // Twin luminous spiral arms unwinding outward from the stem base
  const spiralCount = Math.max(180, Math.round(320 * densityScale));
  for (let arm = 0; arm < 2; arm++) {
    for (let i = 0; i < spiralCount; i++) {
      const t = i / spiralCount;
      const angle = arm * Math.PI + t * Math.PI * 4.5 + (rng() - 0.5) * 0.08;
      const rx = 0.12 + t * 3.1 + (rng() - 0.5) * 0.06;
      const rz = rx * 0.31;
      const x = base.x + Math.cos(angle) * rx;
      const z = base.z + Math.sin(angle) * rz;
      const y = base.y - 0.13 + (1 - t) * 0.04 + (rng() - 0.5) * 0.02;

      positions.push(x, y, z);
      seeds.push(rng() * 100);
      ringIds.push(t * 4.0);
      ringNorms.push(t);

      const c =
        t < 0.35 || rng() < 0.35
          ? gold.clone().lerp(pale, rng() * 0.4)
          : violet.clone().lerp(pale, rng() * 0.75);
      colors.push(c.r, c.g, c.b);
      sizes.push(rng() < 0.2 ? 2.2 + rng() * 1.2 : 1.05 + rng() * 0.9);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  geometry.setAttribute('aRingId', new THREE.Float32BufferAttribute(ringIds, 1));
  geometry.setAttribute('aRingNorm', new THREE.Float32BufferAttribute(ringNorms, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uViewScale: { value: window.innerHeight / 680 },
      uGrowth: { value: 0 },
      uVisibility: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      attribute float aSize;
      attribute float aRingId;
      attribute float aRingNorm;

      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uViewScale;
      uniform float uGrowth;
      uniform float uVisibility;

      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        float growVis = smoothstep(aRingNorm - 0.18, aRingNorm + 0.04, uGrowth);
        float pulse = 0.5 + 0.5 * sin(uTime * 1.6 - aRingId * 1.15);
        float shimmer = 0.65 + 0.35 * sin(uTime * 2.8 + aSeed * 1.3);
        float outerFade = 1.0 - aRingNorm * 0.48;

        vColor = color * (1.0 + pulse * 0.65);
        vAlpha = (0.28 + 0.5 * pulse) * shimmer * outerFade * growVis * uVisibility;

        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float distCam = max(-mvPosition.z, 1.0);
        gl_PointSize = clamp(aSize * growVis * uPixelRatio * uViewScale * (10.4 / distCam), 0.0, 9.5);
        if (vAlpha < 0.01) gl_PointSize = 0.0;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv);
        if (d > 0.5) discard;
        float alpha = smoothstep(0.5, 0.1, d) * vAlpha;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(vColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return { points, material };
}

/**
 * Tiny particle-composed purple petals drifting gently around the bouquet.
 */
export function createDriftingPetals(rng, densityScale = 1.0) {
  const petalCount = Math.max(6, Math.round(10 * densityScale));
  const ptsPerPetal = 42;
  const group = new THREE.Group();
  const petals = [];

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uViewScale: { value: window.innerHeight / 680 },
      uVisibility: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      uniform float uPixelRatio;
      uniform float uViewScale;
      uniform float uVisibility;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = color;
        vAlpha = 0.85 * uVisibility;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float distCam = max(-mvPosition.z, 1.0);
        gl_PointSize = clamp(aSize * uPixelRatio * uViewScale * (10.4 / distCam), 0.0, 7.5);
        if (vAlpha < 0.02) gl_PointSize = 0.0;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv);
        if (d > 0.5) discard;
        float alpha = smoothstep(0.5, 0.15, d) * vAlpha;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(vColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    blending: THREE.NormalBlending,
  });

  for (let p = 0; p < petalCount; p++) {
    const positions = [];
    const colors = [];
    const sizes = [];

    for (let i = 0; i < ptsPerPetal; i++) {
      const u = rng();
      const v = rng() * 2 - 1;
      const w = Math.sin(u * Math.PI) * 0.075;
      const x = v * w;
      const y = (u - 0.5) * 0.24;
      const z = -u * u * 0.05 + (1 - v * v) * 0.02;
      positions.push(x, y, z);

      const c = PALETTE.petalViolet.clone().lerp(PALETTE.petalHighlight, u * 0.7);
      if (Math.abs(v) > 0.75) c.lerp(PALETTE.petalRim, 0.55);
      colors.push(c.r, c.g, c.b);
      sizes.push(1.25 + rng() * 0.8);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geom.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));

    const pts = new THREE.Points(geom, material);
    const orbitRadius = 1.7 + rng() * 2.1;
    const baseAngle = rng() * Math.PI * 2;
    const yStart = -2.4 + rng() * 5.2;

    pts.position.set(
      Math.cos(baseAngle) * orbitRadius,
      yStart,
      Math.sin(baseAngle) * orbitRadius * 0.55 - 0.2
    );
    pts.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
    group.add(pts);

    petals.push({
      mesh: pts,
      orbitRadius,
      baseAngle,
      yBase: yStart,
      speed: 0.14 + rng() * 0.16,
      fallSpeed: 0.08 + rng() * 0.1,
      rotSpeed: new THREE.Vector3(
        (rng() - 0.5) * 0.8,
        (rng() - 0.5) * 0.9,
        (rng() - 0.5) * 0.7
      ),
    });
  }

  return {
    group,
    material,
    update(dt, elapsed, visibility) {
      material.uniforms.uVisibility.value = visibility;
      for (const p of petals) {
        const a = p.baseAngle + elapsed * p.speed;
        p.mesh.position.x = Math.cos(a) * p.orbitRadius;
        p.mesh.position.z = Math.sin(a) * p.orbitRadius * 0.55 - 0.2;
        p.mesh.position.y -= p.fallSpeed * dt;
        if (p.mesh.position.y < -3.3) p.mesh.position.y = 3.2;
        p.mesh.rotation.x += p.rotSpeed.x * dt;
        p.mesh.rotation.y += p.rotSpeed.y * dt;
        p.mesh.rotation.z += p.rotSpeed.z * dt;
      }
    },
  };
}

/**
 * Left-side enchanted galaxy swirl (upper-left) and rising golden-lavender stardust curve.
 */
export function createLeftEnchantedAura(rng, densityScale = 1.0) {
  const positions = [];
  const colors = [];
  const sizes = [];
  const seeds = [];
  const kinds = []; // 0 = galaxy arm, 1 = rising stardust stream
  const tVals = [];

  const violet = new THREE.Color('#b652d8');
  const lilac = new THREE.Color('#efd0ff');
  const gold = new THREE.Color('#fae294');
  const rose = new THREE.Color('#e084d4');

  // 1. Upper-left miniature spiral galaxy
  const galaxyCenter = new THREE.Vector3(-4.15, 2.75, -0.9);
  const galaxyCount = Math.max(180, Math.round(360 * densityScale));
  for (let i = 0; i < galaxyCount; i++) {
    const r = Math.pow(rng(), 1.35) * 1.15;
    const arm = i % 2;
    const angle = arm * Math.PI + r * 3.4 + (rng() - 0.5) * (0.55 + r * 0.45);
    const lx = Math.cos(angle) * r;
    const ly = Math.sin(angle) * r * 0.52;
    // Tilt galaxy slightly diagonally
    const tilt = -0.32;
    const rx = lx * Math.cos(tilt) - ly * Math.sin(tilt);
    const ry = lx * Math.sin(tilt) + ly * Math.cos(tilt);

    positions.push(
      galaxyCenter.x + rx,
      galaxyCenter.y + ry,
      galaxyCenter.z + (rng() - 0.5) * 0.22
    );

    const coreWeight = 1.0 - Math.min(1, r / 0.6);
    const c =
      coreWeight > 0.45 || rng() < 0.22
        ? gold.clone().lerp(lilac, rng() * 0.45)
        : violet.clone().lerp(rose, rng());
    colors.push(c.r, c.g, c.b);
    sizes.push(coreWeight > 0.5 ? 1.8 + rng() * 1.6 : 0.8 + rng() * 1.1);
    seeds.push(rng() * 100);
    kinds.push(0);
    tVals.push(r);
  }

  // 2. Sweeping S-curve stardust stream rising from bottom-left ferns up toward the galaxy
  const dustCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-5.15, -2.9, -0.35),
    new THREE.Vector3(-3.35, -1.65, -0.25),
    new THREE.Vector3(-2.65, -0.15, -0.2),
    new THREE.Vector3(-3.75, 1.35, -0.45),
    new THREE.Vector3(-4.2, 2.55, -0.8),
  ]);
  const streamCount = Math.max(220, Math.round(420 * densityScale));
  for (let i = 0; i < streamCount; i++) {
    const t = rng();
    const pt = dustCurve.getPoint(t);
    const spread = 0.14 + Math.sin(t * Math.PI) * 0.24;
    positions.push(
      pt.x + (rng() - 0.5) * spread * 1.6,
      pt.y + (rng() - 0.5) * spread,
      pt.z + (rng() - 0.5) * 0.25
    );

    const c =
      rng() < 0.55
        ? gold.clone().lerp(lilac, rng() * 0.4)
        : lilac.clone().lerp(violet, rng() * 0.65);
    colors.push(c.r, c.g, c.b);
    sizes.push(rng() < 0.18 ? 2.1 + rng() * 1.4 : 0.85 + rng() * 1.15);
    seeds.push(rng() * 100);
    kinds.push(1);
    tVals.push(t);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  geometry.setAttribute('aKind', new THREE.Float32BufferAttribute(kinds, 1));
  geometry.setAttribute('aT', new THREE.Float32BufferAttribute(tVals, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uViewScale: { value: window.innerHeight / 680 },
      uVisibility: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aSeed;
      attribute float aKind;
      attribute float aT;

      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uViewScale;
      uniform float uVisibility;

      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec3 pos = position;
        float twinkle = 0.55 + 0.45 * sin(uTime * 2.6 + aSeed * 1.7);

        if (aKind < 0.5) {
          // Gentle continuous swirl around upper-left galaxy center
          vec2 rel = pos.xy - vec2(-4.15, 2.75);
          float ang = uTime * 0.18 * (1.2 - min(aT, 1.0) * 0.55);
          float c = cos(ang);
          float s = sin(ang);
          pos.xy = vec2(-4.15, 2.75) + vec2(rel.x * c - rel.y * s, rel.x * s + rel.y * c);
        } else {
          // Rising stardust shimmer & gentle upward wave
          pos.x += sin(uTime * 1.15 + aSeed * 0.4 + aT * 4.5) * 0.07;
          pos.y += cos(uTime * 0.95 + aSeed * 0.3) * 0.055;
        }

        float pulse = aKind > 0.5 ? (0.45 + 0.65 * exp(-pow(fract(uTime * 0.24 - aT) * 3.2, 2.0))) : 0.9;
        vColor = color * (1.05 + pulse * 0.45);
        vAlpha = twinkle * pulse * uVisibility * 0.85;

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        float distCam = max(-mvPosition.z, 1.0);
        gl_PointSize = clamp(aSize * uPixelRatio * uViewScale * (10.4 / distCam), 0.0, 9.5);
        if (vAlpha < 0.02) gl_PointSize = 0.0;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv);
        if (d > 0.5) discard;
        float glow = exp(-d * d * 14.0);
        float alpha = smoothstep(0.5, 0.08, d) * vAlpha;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(vColor * (1.15 + glow * 0.6), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return { points, material };
}
