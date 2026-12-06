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
 * Glowing concentric ground ripple rings around the roots.
 */
export function createGroundRings(base, rng, densityScale = 1.0) {
  const rings = [
    { rx: 1.45, rz: 0.44, count: 160, ringIdx: 0 },
    { rx: 2.05, rz: 0.62, count: 210, ringIdx: 1 },
    { rx: 2.7, rz: 0.82, count: 240, ringIdx: 2 },
    { rx: 3.35, rz: 1.02, count: 220, ringIdx: 3 },
  ];

  const positions = [];
  const colors = [];
  const seeds = [];
  const sizes = [];
  const ringIds = [];

  const violet = new THREE.Color('#a83fd6');
  const pale = new THREE.Color('#f1c8ff');
  const gold = new THREE.Color('#f7d87c');

  for (const ring of rings) {
    const n = Math.max(80, Math.round(ring.count * densityScale));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (rng() - 0.5) * 0.04;
      const radialJitter = (rng() - 0.5) * 0.07;
      const x = base.x + Math.cos(a) * (ring.rx + radialJitter);
      const z = base.z + Math.sin(a) * (ring.rz + radialJitter * 0.35);
      const y = base.y - 0.24 + (rng() - 0.5) * 0.03;

      positions.push(x, y, z);
      seeds.push(rng() * 100);
      ringIds.push(ring.ringIdx);

      const c =
        ring.ringIdx === 0 && rng() < 0.35
          ? gold.clone()
          : violet.clone().lerp(pale, rng() * 0.65);
      colors.push(c.r, c.g, c.b);
      sizes.push(rng() < 0.16 ? 2.1 + rng() * 1.1 : 1.0 + rng() * 0.9);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  geometry.setAttribute('aRingId', new THREE.Float32BufferAttribute(ringIds, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uViewScale: { value: window.innerHeight / 680 },
      uVisibility: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      attribute float aSize;
      attribute float aRingId;

      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uViewScale;
      uniform float uVisibility;

      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        float pulse = 0.5 + 0.5 * sin(uTime * 1.4 - aRingId * 1.15);
        float shimmer = 0.65 + 0.35 * sin(uTime * 2.5 + aSeed * 1.3);
        float outerFade = 1.0 - aRingId * 0.18;

        vColor = color * (0.95 + pulse * 0.55);
        vAlpha = (0.22 + 0.45 * pulse) * shimmer * outerFade * uVisibility;

        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float distCam = max(-mvPosition.z, 1.0);
        gl_PointSize = clamp(aSize * uPixelRatio * uViewScale * (10.4 / distCam), 0.0, 9.0);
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
