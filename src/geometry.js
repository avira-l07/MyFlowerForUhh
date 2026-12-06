import * as THREE from 'three';
import { PALETTE } from './palette.js';

const KEY_LIGHT = new THREE.Vector3(-0.32, 0.68, 0.88).normalize();

export function createRng(seed = 1337) {
  let s = seed >>> 0;
  return function rng() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class PointCollector {
  constructor(densityScale = 1.0) {
    this.densityScale = densityScale;
    this.positions = [];
    this.closedPositions = [];
    this.colors = [];
    this.sizes = [];
    this.alphas = [];
    this.seeds = [];
    this.weights = [];
    this.growthOrders = [];
    this.partMeta = []; // vec4(petalIdx, radialU, partType, stemBranchId)
    this.edgeSamples = [];
  }

  addPoint(
    x,
    y,
    z,
    color,
    size,
    alpha,
    seed,
    weight = 1.0,
    closedPos = null,
    growthOrder = 0.5,
    petalIdx = -1,
    radialU = 0.5,
    partType = 5,
    stemBranchId = -1
  ) {
    this.positions.push(x, y, z);
    if (closedPos) {
      this.closedPositions.push(closedPos.x, closedPos.y, closedPos.z);
    } else {
      this.closedPositions.push(x, y, z);
    }
    this.colors.push(color.r, color.g, color.b);
    this.sizes.push(size);
    this.alphas.push(alpha);
    this.seeds.push(seed);
    this.weights.push(weight);
    this.growthOrders.push(growthOrder);
    this.partMeta.push(petalIdx, radialU, partType, stemBranchId);
  }

  addEdgeSample(
    pos,
    normal,
    seed,
    density = 1.0,
    lengthScale = 1.0,
    closedPos = null,
    growthOrder = 0.5,
    petalIdx = -1,
    radialU = 0.5,
    partType = 5,
    stemBranchId = -1
  ) {
    this.edgeSamples.push({
      pos: pos.clone(),
      closedPos: closedPos ? closedPos.clone() : pos.clone(),
      normal: normal.clone().normalize(),
      seed,
      density,
      lengthScale,
      growthOrder,
      petalIdx,
      radialU,
      partType,
      stemBranchId,
    });
  }

  toBufferGeometry() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('aClosedPos', new THREE.Float32BufferAttribute(this.closedPositions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(this.sizes, 1));
    geometry.setAttribute('aAlpha', new THREE.Float32BufferAttribute(this.alphas, 1));
    geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(this.seeds, 1));
    geometry.setAttribute('aWeight', new THREE.Float32BufferAttribute(this.weights, 1));
    geometry.setAttribute('aGrowthOrder', new THREE.Float32BufferAttribute(this.growthOrders, 1));
    geometry.setAttribute('aPartMeta', new THREE.Float32BufferAttribute(this.partMeta, 4));
    return geometry;
  }
}

function jitterAndShade(base, shade, amount, rng) {
  const c = base.clone();
  const delta = (rng() - 0.5) * amount;
  c.r = THREE.MathUtils.clamp(c.r * shade + delta, 0, 1);
  c.g = THREE.MathUtils.clamp(c.g * shade + delta * 0.9, 0, 1);
  c.b = THREE.MathUtils.clamp(c.b * shade + delta, 0, 1);
  return c;
}

/**
 * Samples a broad, blunted Stargazer lily petal with smooth S-curve twist,
 * Lambert shading from the true surface normal, yellow-green throat stripes, sparse spots,
 * and a matching closed-bud position for GPU unfolding.
 */
export function samplePetalSurface(config, collector, rng, hitSamples = null) {
  const {
    origin,
    quaternion,
    closedQuaternion,
    petalIndex = 0,
    length = 1.88,
    width = 0.96,
    arch = 0.92,
    cup = 0.22,
    ruffleAmp = 0.055,
    ruffleFreq = 13.0,
    twist = 0.18,
    phase = 0.0,
    pointCount = 12000,
    isInner = false,
  } = config;

  const totalPoints = Math.max(3500, Math.round(pointCount * collector.densityScale));
  const tmpPos = new THREE.Vector3();
  const tmpClosed = new THREE.Vector3();
  const tmpDu = new THREE.Vector3();
  const tmpDv = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();
  const edgeNorm = new THREE.Vector3();
  const c = new THREE.Color();

  const evalLocal = (u, v, out) => {
    const wProfile = Math.pow(Math.sin(Math.pow(u, 0.58) * Math.PI), 0.78);
    const halfW = width * 0.5 * wProfile * (isInner ? 0.94 : 1.0);
    const x = v * halfW;

    const midrib = Math.exp(-Math.abs(v) * 6.5) * 0.07 * (1 - u * 0.35);
    const cupZ = -cup * (v * v) * Math.sin(u * Math.PI);
    const ruffle =
      Math.sin(u * ruffleFreq + phase + v * 2.1) *
      ruffleAmp *
      Math.pow(Math.abs(v), 1.35) *
      Math.sin(u * Math.PI);

    // Smooth S-curve along length + backward recurve
    const sCurve = 0.34 * Math.sin(u * Math.PI * 0.95);
    const recurve = -arch * Math.pow(u, 2.35);
    const y = u * length * (1 - 0.14 * Math.pow(u, 2.35));
    const z = sCurve + recurve + cupZ + midrib + ruffle;

    const sTwist = twist * Math.sin(u * Math.PI * 0.85);
    const cosT = Math.cos(sTwist);
    const sinT = Math.sin(sTwist);
    out.set(x * cosT - z * sinT, y, x * sinT + z * cosT);
  };

  const evalClosedLocal = (u, v, out) => {
    const wProfile = Math.pow(Math.sin(Math.pow(u, 0.65) * Math.PI), 0.85);
    const halfW = width * 0.2 * wProfile * (isInner ? 0.88 : 1.0);
    const x = v * halfW;
    const budLen = length * 0.56;
    const y = u * budLen;
    // Slight inward taper at tip to form a tight lily bud
    const z = Math.sin(u * Math.PI) * 0.14 - Math.pow(u, 2.0) * 0.11 - (v * v) * 0.04;
    out.set(x, y, z);
  };

  const p0 = new THREE.Vector3();
  const pc = new THREE.Vector3();
  const pu = new THREE.Vector3();
  const pv = new THREE.Vector3();
  const eps = 0.01;
  const hitStride = Math.max(1, Math.floor(totalPoints / 32));

  for (let i = 0; i < totalPoints; i++) {
    let u = rng();
    let v;

    const mode = rng();
    if (mode < 0.12) {
      const side = rng() < 0.5 ? -1 : 1;
      v = side * (0.88 + rng() * 0.12);
    } else if (mode < 0.25) {
      const veinIdx = Math.floor(rng() * 5) - 2;
      v = THREE.MathUtils.clamp(veinIdx * 0.25 + (rng() - 0.5) * 0.06, -1, 1);
    } else {
      v = rng() * 2 - 1;
    }

    u = THREE.MathUtils.clamp(u, 0.02, 0.995);
    evalLocal(u, v, p0);
    evalLocal(Math.min(1.0, u + eps), v, pu);
    evalLocal(u, Math.min(1.0, v + eps), pv);

    tmpDu.subVectors(pu, p0);
    tmpDv.subVectors(pv, p0);
    tmpNorm.crossVectors(tmpDv, tmpDu).normalize();
    if (tmpNorm.z < 0) tmpNorm.negate();
    tmpNorm.applyQuaternion(quaternion);

    // Lambert shading with dark valleys and bright ridges
    const lambert = Math.max(tmpNorm.dot(KEY_LIGHT), 0.0);
    const valley = Math.cos(v * Math.PI * 4.5) * 0.12;
    const shade = THREE.MathUtils.clamp(0.45 + 0.65 * lambert + valley, 0.28, 1.15);

    // Yellow-green throat stripes extending up midrib & side veins (~0.58 of petal)
    const veinMask =
      Math.exp(-Math.abs(v) * 4.5) + 0.45 * Math.exp(-Math.abs(Math.abs(v) - 0.35) * 8.0);
    const throatReach = 0.58 * THREE.MathUtils.clamp(veinMask, 0.25, 1.0);
    if (u < throatReach) {
      const t = THREE.MathUtils.clamp(u / throatReach, 0, 1);
      c.copy(PALETTE.throatYellow).lerp(PALETTE.throatWarm, t * 0.35);
      if (t > 0.52) {
        c.lerp(PALETTE.petalBright, (t - 0.52) / 0.48);
      }
    } else {
      const bodyT = THREE.MathUtils.clamp((u - 0.25) / 0.75, 0, 1);
      const radial = Math.abs(v);
      c.copy(PALETTE.petalBright).lerp(PALETTE.petalViolet, bodyT * 0.55);
      c.lerp(PALETTE.petalDeep, (1 - radial) * 0.25);
      if (lambert > 0.72) {
        c.lerp(PALETTE.petalHighlight, (lambert - 0.72) * 1.1);
      }
      const rimMask =
        THREE.MathUtils.smoothstep(radial, 0.82, 1.0) * 0.55 +
        THREE.MathUtils.smoothstep(u, 0.9, 1.0) * 0.35;
      c.lerp(PALETTE.petalRim, THREE.MathUtils.clamp(rimMask * 0.65, 0, 0.7));
    }

    // Sparse dark spots (probability ~0.10 in mid-petal)
    let isSpot = false;
    if (u > 0.16 && u < 0.72 && Math.abs(v) < 0.62) {
      const spotGate = 0.1 * (1 - Math.abs(v) / 0.68);
      if (rng() < spotGate * 0.55) {
        c.lerp(PALETTE.darkSpot, 0.82);
        isSpot = true;
      }
    }

    const finalColor = jitterAndShade(c, isSpot ? 0.92 : shade, 0.045, rng);
    tmpPos.copy(p0).applyQuaternion(quaternion).add(origin);

    evalClosedLocal(u, v, pc);
    tmpClosed.copy(pc).applyQuaternion(closedQuaternion || quaternion).add(origin);

    const size = 1.65 + rng() * 1.15;
    const seed = rng() * 100.0;

    collector.addPoint(
      tmpPos.x,
      tmpPos.y,
      tmpPos.z,
      finalColor,
      size,
      1.0,
      seed,
      0.5 + u * 0.6,
      tmpClosed,
      u,
      petalIndex,
      u,
      5,
      -1
    );

    if (hitSamples && i % hitStride === 0) {
      hitSamples.push({
        localPos: tmpPos.clone(),
        petalIdx: petalIndex,
        radialU: u,
      });
    }

    if ((Math.abs(v) > 0.94 || u > 0.95) && u > 0.14 && rng() < 0.16) {
      const side = v >= 0 ? 1 : -1;
      edgeNorm.set(side * 0.75, u > 0.85 ? 0.6 : 0.2, (rng() - 0.5) * 0.35);
      edgeNorm.applyQuaternion(quaternion).normalize();
      collector.addEdgeSample(
        tmpPos,
        edgeNorm,
        seed,
        1.0,
        0.9,
        tmpClosed,
        u,
        petalIndex,
        u,
        5,
        -1
      );
    }
  }
}

/**
 * Thick, long yellow stamens sweeping toward a specified side per flower,
 * sitting cleanly above the petals with bold orange anthers.
 */
export function createStamens(center, quaternion, scale, sweepDir, collector, rng, hitSamples = null) {
  const stamenScale = scale * 0.7;
  const stamenCount = 6;
  const ptsPerFilament = Math.max(180, Math.round(360 * collector.densityScale));
  const antherPts = Math.max(110, Math.round(240 * collector.densityScale));
  const closedPt = new THREE.Vector3();

  for (let i = 0; i < stamenCount; i++) {
    const spreadAngle = (i / (stamenCount - 1) - 0.5) * 1.15;
    const reach = (1.18 + rng() * 0.22) * stamenScale;
    const sx = sweepDir.x * reach + Math.cos(spreadAngle) * 0.22 * stamenScale;
    const sy = sweepDir.y * reach + Math.sin(spreadAngle) * 0.28 * stamenScale;

    const p0 = new THREE.Vector3(0, 0, 0.15 * stamenScale);
    const p1 = new THREE.Vector3(sx * 0.45, sy * 0.45, 0.68 * stamenScale);
    const p2 = new THREE.Vector3(sx, sy, 0.95 * stamenScale);

    const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
    for (let j = 0; j < ptsPerFilament; j++) {
      const t = j / ptsPerFilament;
      const localPt = curve.getPoint(t);
      const pt = localPt.clone().applyQuaternion(quaternion).add(center);
      const rad = 0.02 * (1 - t * 0.25) * stamenScale;
      const th = rng() * Math.PI * 2;
      const col = jitterAndShade(
        PALETTE.stamenYellow.clone().lerp(PALETTE.throatWarm, t * 0.25),
        1.02,
        0.05,
        rng
      );

      const px = pt.x + Math.cos(th) * rad;
      const py = pt.y + Math.sin(th) * rad;
      const pz = pt.z;

      closedPt
        .set(localPt.x * 0.18, localPt.y * 0.18, localPt.z * 0.28)
        .applyQuaternion(quaternion)
        .add(center);

      collector.addPoint(
        px,
        py,
        pz,
        col,
        1.45 + rng() * 0.6,
        1.0,
        rng() * 100,
        1.1,
        closedPt,
        t,
        i,
        t,
        6,
        -1
      );
    }

    const tipCenter = p2.clone().applyQuaternion(quaternion).add(center);
    const antherDir = new THREE.Vector3(-sy, sx, 0.25).normalize().applyQuaternion(quaternion);
    const closedAntherCenter = new THREE.Vector3(p2.x * 0.18, p2.y * 0.18, p2.z * 0.32)
      .applyQuaternion(quaternion)
      .add(center);

    for (let a = 0; a < antherPts; a++) {
      const along = (rng() - 0.5) * 0.13 * stamenScale;
      const rad = rng() * 0.025 * stamenScale;
      const theta = rng() * Math.PI * 2;
      const px = tipCenter.x + antherDir.x * along + Math.cos(theta) * rad;
      const py = tipCenter.y + antherDir.y * along + Math.sin(theta) * rad;
      const pz = tipCenter.z + antherDir.z * along + (rng() - 0.5) * 0.02 * stamenScale;

      const col = jitterAndShade(
        rng() < 0.7 ? PALETTE.antherOrange : PALETTE.antherDeep,
        1.02,
        0.05,
        rng
      );

      closedPt.set(
        closedAntherCenter.x + antherDir.x * along * 0.35,
        closedAntherCenter.y + antherDir.y * along * 0.35,
        closedAntherCenter.z + antherDir.z * along * 0.35
      );

      collector.addPoint(
        px,
        py,
        pz,
        col,
        0.95 + rng() * 0.45,
        1.0,
        rng() * 100,
        1.2,
        closedPt,
        1.0,
        i,
        1.0,
        6,
        -1
      );

      if (hitSamples && a % 40 === 0) {
        hitSamples.push({
          localPos: new THREE.Vector3(px, py, pz),
          petalIdx: -1,
          radialU: 0.12,
        });
      }
    }
  }

  // Longer pistil (scaled 30% smaller with stamens)
  const pistilCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, 0, 0.15 * stamenScale),
    new THREE.Vector3(sweepDir.x * 0.65 * stamenScale, sweepDir.y * 0.65 * stamenScale, 0.85 * stamenScale),
    new THREE.Vector3(sweepDir.x * 1.28 * stamenScale, sweepDir.y * 1.28 * stamenScale, 1.15 * stamenScale)
  );
  const pistilPts = Math.max(180, Math.round(320 * collector.densityScale));
  for (let j = 0; j < pistilPts; j++) {
    const t = j / pistilPts;
    const localPt = pistilCurve.getPoint(t);
    const pt = localPt.clone().applyQuaternion(quaternion).add(center);
    const col = jitterAndShade(
      PALETTE.budGreen.clone().lerp(PALETTE.stamenYellow, t * 0.65),
      1.0,
      0.05,
      rng
    );
    closedPt
      .set(localPt.x * 0.15, localPt.y * 0.15, localPt.z * 0.3)
      .applyQuaternion(quaternion)
      .add(center);

    collector.addPoint(
      pt.x,
      pt.y,
      pt.z,
      col,
      1.45 + rng() * 0.55,
      1.0,
      rng() * 100,
      1.1,
      closedPt,
      t,
      -1,
      t,
      6,
      -1
    );
  }
}

/**
 * Generates an open purple Stargazer lily in flower-local space (origin = 0,0,0),
 * returning hitSamples and stamen tips for pollen emission.
 */
export function createLilyFlower(config, collector, rng) {
  const {
    position = new THREE.Vector3(0, 0, 0),
    euler,
    scale = 1.0,
    petalCount = 6,
    pointsPerPetal = 12000,
    stamenSweep = new THREE.Vector2(-0.8, -0.3),
    petalOverrides = [],
  } = config;

  const flowerQuat = new THREE.Quaternion().setFromEuler(euler);
  const hitSamples = [];

  for (let i = 0; i < petalCount; i++) {
    const ov = petalOverrides[i] || {};
    const isInner = i % 2 === 1;
    const baseAngle =
      (ov.angle !== undefined ? ov.angle : (i / petalCount) * Math.PI * 2) +
      (rng() - 0.5) * 0.08;
    // Lower petal tilt (0.34 - 0.46) for fuller overlapping lily cup
    const tiltOut =
      (ov.tilt !== undefined ? ov.tilt : isInner ? 0.44 : 0.36) + (rng() - 0.5) * 0.04;

    const petalLocalQuat = new THREE.Quaternion()
      .setFromAxisAngle(new THREE.Vector3(0, 0, 1), baseAngle)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tiltOut));

    const closedTilt = isInner ? 1.44 : 1.38;
    const closedLocalQuat = new THREE.Quaternion()
      .setFromAxisAngle(new THREE.Vector3(0, 0, 1), baseAngle)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), closedTilt));

    const worldQuat = flowerQuat.clone().multiply(petalLocalQuat);
    const closedWorldQuat = flowerQuat.clone().multiply(closedLocalQuat);

    samplePetalSurface(
      {
        origin: position,
        quaternion: worldQuat,
        closedQuaternion: closedWorldQuat,
        petalIndex: i,
        length: (ov.length || 1.88 + (rng() - 0.5) * 0.14) * scale,
        width: (ov.width || 0.96 + (rng() - 0.5) * 0.08) * scale,
        arch: (ov.arch || 0.92 + (rng() - 0.5) * 0.12) * scale,
        cup: (0.22 + rng() * 0.05) * scale,
        ruffleAmp: (0.055 + rng() * 0.02) * scale,
        ruffleFreq: 13.0 + rng() * 3.0,
        twist: ov.twist !== undefined ? ov.twist : (rng() - 0.5) * 0.22,
        phase: rng() * Math.PI * 2,
        pointCount: pointsPerPetal,
        isInner,
      },
      collector,
      rng,
      hitSamples
    );
  }

  createStamens(position, flowerQuat, scale, stamenSweep, collector, rng, hitSamples);

  const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(flowerQuat).normalize();
  const stamenDirLocal = new THREE.Vector3(stamenSweep.x, stamenSweep.y, 0.95)
    .applyQuaternion(flowerQuat)
    .normalize();
  return { hitSamples, flowerQuat, forward, stamenDirLocal };
}

/**
 * Slender upright green bud (radius 0.17, length 1.0) in local space.
 */
export function createBud(config, collector, rng) {
  const { position = new THREE.Vector3(0, 0, 0), euler, scale = 1.0 } = config;
  const quat = new THREE.Quaternion().setFromEuler(euler);
  const count = Math.max(2500, Math.round(7500 * collector.densityScale));

  const tmpPos = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const u = Math.pow(rng(), 0.88);
    const theta = rng() * Math.PI * 2;
    const rib = 1.0 + 0.08 * Math.cos(theta * 6.0);
    const radius = Math.sin(Math.pow(u, 0.72) * Math.PI) * 0.17 * rib * scale;

    const local = new THREE.Vector3(
      Math.cos(theta) * radius,
      u * 1.0 * scale,
      Math.sin(theta) * radius
    );

    tmpPos.copy(local).applyQuaternion(quat).add(position);
    tmpNorm.set(Math.cos(theta), 0.25, Math.sin(theta)).applyQuaternion(quat).normalize();
    const shade = 0.5 + 0.6 * Math.max(tmpNorm.dot(KEY_LIGHT), 0);

    const col = PALETTE.budDark.clone().lerp(PALETTE.budGreen, u * 0.75);
    if (u > 0.45) col.lerp(PALETTE.budHighlight, (u - 0.45) / 0.55);

    const seed = rng() * 100;
    collector.addPoint(
      tmpPos.x,
      tmpPos.y,
      tmpPos.z,
      jitterAndShade(col, shade, 0.05, rng),
      1.6 + rng() * 0.9,
      1.0,
      seed,
      1.0,
      position,
      u,
      -1,
      u,
      3,
      -1
    );

    if ((Math.abs(Math.cos(theta)) > 0.88 || u > 0.86) && rng() < 0.04) {
      collector.addEdgeSample(tmpPos, tmpNorm, seed, 0.75, 0.6, position, u, -1, u, 3, -1);
    }
  }
}

/**
 * Cream-yellow wilted flower with lilac rim and prominent purple veins.
 */
export function createWiltedLily(config, collector, rng) {
  const { position = new THREE.Vector3(0, 0, 0), euler, scale = 1.0 } = config;
  const quat = new THREE.Quaternion().setFromEuler(euler);
  const petalCount = 6;
  const ptsPerPetal = Math.max(1000, Math.round(3200 * collector.densityScale));

  const tmpPos = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();

  for (let p = 0; p < petalCount; p++) {
    const angle = (p / petalCount) * Math.PI * 2 + (rng() - 0.5) * 0.2;
    const flare = 0.28 + rng() * 0.22;
    const pLen = (1.12 + (rng() - 0.5) * 0.16) * scale;

    for (let i = 0; i < ptsPerPetal; i++) {
      const u = rng();
      const v = rng() < 0.22 ? (rng() < 0.5 ? -1 : 1) * (0.86 + rng() * 0.14) : rng() * 2 - 1;
      const wProfile = Math.sin(Math.pow(u, 0.7) * Math.PI) * 0.32 * scale * (1 - u * 0.25);

      const wrinkle = Math.sin(u * 20.0 + p * 2.1 + v * 3.0) * 0.04 * scale;
      const rad = (0.12 + flare * Math.pow(u, 1.35)) * scale + wrinkle;
      const yDrop = -u * pLen;
      const curlOut = Math.pow(u, 2.2) * 0.3 * scale;

      const local = new THREE.Vector3(
        Math.cos(angle) * (rad + curlOut) - Math.sin(angle) * v * wProfile,
        yDrop,
        Math.sin(angle) * (rad + curlOut) + Math.cos(angle) * v * wProfile
      );

      tmpPos.copy(local).applyQuaternion(quat).add(position);
      tmpNorm.set(Math.cos(angle), -0.35, Math.sin(angle)).applyQuaternion(quat).normalize();
      const shade = 0.5 + 0.58 * Math.abs(tmpNorm.dot(KEY_LIGHT));

      const col = PALETTE.wiltedCream.clone().lerp(PALETTE.wiltedYellow, Math.abs(v) * 0.5);
      // Prominent purple veins
      const vein =
        Math.exp(-Math.abs(v) * 7.0) + 0.6 * Math.exp(-Math.abs(Math.abs(v) - 0.45) * 9.0);
      col.lerp(PALETTE.wiltedVein, THREE.MathUtils.clamp(vein * 0.72, 0, 0.78));
      if (Math.abs(v) > 0.78 || u > 0.85) {
        col.lerp(PALETTE.wiltedLilac, 0.62);
      }

      const seed = rng() * 100;
      collector.addPoint(
        tmpPos.x,
        tmpPos.y,
        tmpPos.z,
        jitterAndShade(col, shade, 0.05, rng),
        1.6 + rng() * 0.9,
        1.0,
        seed,
        0.95,
        position,
        u,
        p,
        u,
        4,
        -1
      );

      if ((u > 0.9 || Math.abs(v) > 0.92) && rng() < 0.06) {
        collector.addEdgeSample(tmpPos, tmpNorm, seed, 0.85, 0.75, position, u, p, u, 4, -1);
      }
    }
  }
}

/**
 * Generates organic branching roots downward and sideways from anchors.base.
 */
export function createRoots(base, collector, rng) {
  const rootPaths = [
    [
      base.clone(),
      base.clone().add(new THREE.Vector3(-0.08, -0.35, 0.04)),
      base.clone().add(new THREE.Vector3(-0.32, -0.78, 0.1)),
      base.clone().add(new THREE.Vector3(-0.68, -1.12, 0.05)),
    ],
    [
      base.clone(),
      base.clone().add(new THREE.Vector3(0.06, -0.38, -0.02)),
      base.clone().add(new THREE.Vector3(0.28, -0.82, 0.08)),
      base.clone().add(new THREE.Vector3(0.65, -1.18, 0.14)),
    ],
    [
      base.clone(),
      base.clone().add(new THREE.Vector3(-0.02, -0.45, 0.02)),
      base.clone().add(new THREE.Vector3(-0.14, -0.95, -0.05)),
      base.clone().add(new THREE.Vector3(-0.22, -1.35, 0.05)),
    ],
    [
      base.clone().add(new THREE.Vector3(-0.04, -0.22, 0.02)),
      base.clone().add(new THREE.Vector3(-0.42, -0.42, 0.08)),
      base.clone().add(new THREE.Vector3(-0.88, -0.68, 0.04)),
      base.clone().add(new THREE.Vector3(-1.22, -0.92, -0.06)),
    ],
    [
      base.clone().add(new THREE.Vector3(0.03, -0.24, 0.01)),
      base.clone().add(new THREE.Vector3(0.38, -0.44, -0.04)),
      base.clone().add(new THREE.Vector3(0.84, -0.66, 0.06)),
      base.clone().add(new THREE.Vector3(1.16, -0.88, 0.1)),
    ],
    [
      base.clone().add(new THREE.Vector3(0.0, -0.32, -0.02)),
      base.clone().add(new THREE.Vector3(0.12, -0.72, -0.14)),
      base.clone().add(new THREE.Vector3(0.26, -1.18, -0.18)),
    ],
    [
      base.clone().add(new THREE.Vector3(-0.18, -0.55, 0.06)),
      base.clone().add(new THREE.Vector3(-0.48, -0.88, 0.15)),
      base.clone().add(new THREE.Vector3(-0.72, -1.24, 0.18)),
    ],
    [
      base.clone().add(new THREE.Vector3(0.16, -0.58, 0.04)),
      base.clone().add(new THREE.Vector3(0.45, -0.94, -0.08)),
      base.clone().add(new THREE.Vector3(0.75, -1.28, -0.12)),
    ],
  ];

  rootPaths.forEach((pts, idx) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const count = Math.max(240, Math.round((idx < 3 ? 650 : 420) * collector.densityScale));
    const rStart = idx < 3 ? 0.062 : 0.038;
    const rEnd = 0.009;
    const rootOrigin = pts[0];

    for (let i = 0; i < count; i++) {
      const t = rng();
      const pt = curve.getPoint(t);
      const r = THREE.MathUtils.lerp(rStart, rEnd, t) * Math.sqrt(rng());
      const theta = rng() * Math.PI * 2;
      const x = pt.x + Math.cos(theta) * r;
      const y = pt.y + (rng() - 0.5) * r * 0.5;
      const z = pt.z + Math.sin(theta) * r;

      const col = PALETTE.stemDark.clone().lerp(PALETTE.stemMid, t * 0.52);
      if (t > 0.65) col.lerp(PALETTE.stemLight, (t - 0.65) * 0.55);

      const growthOrder = THREE.MathUtils.clamp((idx >= 3 ? 0.18 : 0.0) + t * 0.82, 0, 1);
      collector.addPoint(
        x,
        y,
        z,
        jitterAndShade(col, 0.72 + 0.25 * (1 - t * 0.4), 0.04, rng),
        1.65 + (1 - t * 0.4) * 0.85,
        0.92,
        rng() * 100,
        0.08,
        rootOrigin,
        growthOrder,
        -1,
        t,
        0,
        -1
      );
    }
  });
}

/**
 * Generates a small organic particle ground / soil-and-moss mound beneath the roots.
 */
export function createGround(base, collector, rng) {
  const groundCount = Math.max(1400, Math.round(3200 * collector.densityScale));
  const soilDark = new THREE.Color('#1c2614');
  const soilMid = new THREE.Color('#2c441c');
  const mossLight = new THREE.Color('#4a7630');
  const dewViolet = new THREE.Color('#5a2a6e');

  for (let i = 0; i < groundCount; i++) {
    const angle = rng() * Math.PI * 2;
    // Concentrate particles near the stem base and feather softly outward
    const rNorm = Math.pow(rng(), 0.72);
    const rx = 2.05 * rNorm;
    const rz = 0.82 * rNorm;

    const x = base.x + Math.cos(angle) * rx;
    const z = base.z + Math.sin(angle) * rz;

    // Gentle curved mound tapering down at the edges
    const mound = (1 - rNorm * rNorm) * 0.22;
    const undulation = Math.sin(x * 3.1 + z * 2.4) * 0.035;
    const thickness = (rng() - 0.5) * 0.14 * (1 - rNorm * 0.55);
    const y = base.y - 0.12 + mound + undulation + thickness - rNorm * 0.18;

    const col = soilDark.clone().lerp(soilMid, (1 - rNorm) * 0.7 + rng() * 0.25);
    if (y > base.y - 0.06 && rng() < 0.45) {
      col.lerp(mossLight, 0.35 + rng() * 0.35);
    } else if (rng() < 0.06) {
      // Tiny fallen violet-petal dust specks on the ground
      col.lerp(dewViolet, 0.55);
    }

    const alpha = THREE.MathUtils.clamp((1 - Math.pow(rNorm, 1.8)) * (0.55 + rng() * 0.45), 0.12, 0.95);
    const size = (1.35 + rng() * 1.1) * (1 - rNorm * 0.35);
    const growthOrder = THREE.MathUtils.clamp(rNorm * 0.55, 0, 0.65);

    collector.addPoint(
      x,
      y,
      z,
      jitterAndShade(col, 0.85, 0.04, rng),
      size,
      alpha,
      rng() * 100,
      0.04,
      base,
      growthOrder,
      -1,
      rNorm,
      0,
      -1
    );
  }
}

/**
 * Shorter green stems tucked cleanly behind the flowers + narrower leaves.
 * Branch stems carry stemBranchId (0=topLeft, 1=rightFlower, 2=bottomLeft, 3=wilted)
 * and curve parameter t for real-time GPU bending when a flower follows the cursor.
 */
export function createStemsAndLeaves(anchors, collector, rng) {
  const { base, topLeft, rightFlower, bottomLeft, bud, wilted } = anchors;

  const sampleStem = (
    points,
    radiusStart,
    radiusEnd,
    count,
    branchId,
    growthStart,
    growthEnd,
    hasReceptacle = true
  ) => {
    const curve = new THREE.CatmullRomCurve3(points);
    const total = Math.max(900, Math.round(count * collector.densityScale));
    const stemOrigin = points[0];
    const refUp = new THREE.Vector3(0, 0, 1);
    const n1 = new THREE.Vector3();
    const n2 = new THREE.Vector3();
    const surfNorm = new THREE.Vector3();

    for (let i = 0; i < total; i++) {
      // Bias slightly toward surface shell so stems look crisp and lush without dark gaps
      const t = rng();
      const pt = curve.getPoint(t);
      const tangent = curve.getTangent(t);

      n1.crossVectors(tangent, refUp);
      if (n1.lengthSq() < 0.001) n1.set(1, 0, 0);
      n1.normalize();
      n2.crossVectors(tangent, n1).normalize();

      const flare = hasReceptacle && t > 0.9 ? THREE.MathUtils.smoothstep(t, 0.9, 1.0) * 0.022 : 0;
      const radialShell = 0.28 + 0.72 * Math.sqrt(rng());
      const r = (THREE.MathUtils.lerp(radiusStart, radiusEnd, t) + flare) * radialShell;
      const theta = rng() * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const x = pt.x + (n1.x * cosT + n2.x * sinT) * r;
      const y = pt.y + (n1.y * cosT + n2.y * sinT) * r;
      const z = pt.z + (n1.z * cosT + n2.z * sinT) * r;

      surfNorm.set(
        n1.x * cosT + n2.x * sinT,
        n1.y * cosT + n2.y * sinT,
        n1.z * cosT + n2.z * sinT
      ).normalize();

      const lambert = Math.max(surfNorm.dot(KEY_LIGHT), 0);
      const shade = 0.56 + 0.56 * lambert;
      const col = PALETTE.stemDark.clone().lerp(PALETTE.stemMid, 0.25 + t * 0.65);
      if (lambert > 0.32) col.lerp(PALETTE.stemLight, (lambert - 0.32) * 0.72);

      const growthOrder = THREE.MathUtils.lerp(growthStart, growthEnd, t);

      collector.addPoint(
        x,
        y,
        z,
        jitterAndShade(col, shade, 0.04, rng),
        1.75 + rng() * 0.85,
        1.0,
        rng() * 100,
        0.4 + t * 0.45,
        stemOrigin,
        growthOrder,
        -1,
        t,
        1,
        branchId
      );
    }
  };

  // Central stem with gentle organic S-curve connecting seamlessly into the upper bud
  sampleStem(
    [
      base,
      new THREE.Vector3(-0.07, -2.0, -0.34),
      new THREE.Vector3(0.06, -0.45, -0.42),
      new THREE.Vector3(0.18, 1.15, -0.34),
      new THREE.Vector3(0.28, 2.05, -0.22),
      bud.clone().add(new THREE.Vector3(0.0, 0.03, -0.02)),
    ],
    0.092,
    0.046,
    6200,
    -1,
    0.0,
    0.92,
    true
  );

  // Branch 0: topLeft (emerges tangentially from main stem into flower base)
  sampleStem(
    [
      new THREE.Vector3(0.05, -0.52, -0.42),
      new THREE.Vector3(-0.18, 0.28, -0.38),
      new THREE.Vector3(-0.56, 1.18, -0.18),
      topLeft.clone().add(new THREE.Vector3(0.04, -0.04, -0.05)),
    ],
    0.066,
    0.042,
    2600,
    0,
    0.42,
    0.95,
    true
  );

  // Branch 1: rightFlower (emerges smoothly and curves gently upward into flower base)
  sampleStem(
    [
      new THREE.Vector3(0.04, -0.82, -0.41),
      new THREE.Vector3(0.32, -0.36, -0.32),
      new THREE.Vector3(0.72, 0.14, -0.08),
      rightFlower.clone().add(new THREE.Vector3(-0.04, -0.04, -0.05)),
    ],
    0.068,
    0.044,
    2600,
    1,
    0.34,
    0.9,
    true
  );

  // Branch 2: bottomLeft
  sampleStem(
    [
      base.clone().add(new THREE.Vector3(-0.04, 0.25, -0.1)),
      new THREE.Vector3(-0.24, -2.42, -0.24),
      new THREE.Vector3(-0.58, -1.78, -0.06),
      bottomLeft.clone().add(new THREE.Vector3(0.03, -0.04, -0.05)),
    ],
    0.068,
    0.042,
    2500,
    2,
    0.1,
    0.78,
    true
  );

  // Branch 3: wilted (graceful drooping arch directly into wilted flower base)
  sampleStem(
    [
      new THREE.Vector3(0.0, -2.02, -0.34),
      new THREE.Vector3(0.42, -1.35, -0.24),
      new THREE.Vector3(0.95, -0.96, -0.06),
      wilted.clone().add(new THREE.Vector3(-0.02, 0.04, -0.02)),
    ],
    0.062,
    0.036,
    2700,
    3,
    0.22,
    0.85,
    true
  );

  // Narrower pointed leaves growing from their stem attachment point (aClosedPos = start)
  const sampleLeaf = (start, mid, tip, maxW, count, leafDelay, leafPhase = 0) => {
    const curve = new THREE.QuadraticBezierCurve3(start, mid, tip);
    const total = Math.max(850, Math.round(count * collector.densityScale));
    const tmp = new THREE.Vector3();
    const sideDir = new THREE.Vector3();

    for (let i = 0; i < total; i++) {
      const u = rng();
      const v = rng() * 2 - 1;
      const spine = curve.getPoint(u);
      const tangent = curve.getTangent(u);
      sideDir.crossVectors(tangent, new THREE.Vector3(0, 0, 1)).normalize();

      const width = maxW * Math.sin(Math.pow(u, 0.65) * Math.PI);
      tmp.copy(spine).addScaledVector(sideDir, v * width);
      tmp.z += Math.sin(u * Math.PI) * 0.06 - Math.abs(v) * 0.03;

      const col = PALETTE.stemDark.clone().lerp(PALETTE.stemMid, 0.45 + u * 0.45);
      if (Math.abs(v) < 0.22) col.lerp(PALETTE.stemLight, 0.58);

      const seed = rng() * 100;
      const growthOrder = THREE.MathUtils.clamp(leafDelay + u * 0.72, 0, 1);

      collector.addPoint(
        tmp.x,
        tmp.y,
        tmp.z,
        jitterAndShade(col, 0.96, 0.04, rng),
        1.75 + rng() * 0.8,
        1.0,
        seed,
        0.5 + u * 0.4,
        start,
        growthOrder,
        leafPhase,
        u,
        2,
        -1
      );

      if (Math.abs(v) > 0.9 && rng() < 0.05) {
        const n = sideDir.clone().multiplyScalar(v >= 0 ? 1 : -1);
        collector.addEdgeSample(tmp, n, seed, 0.6, 0.65, start, growthOrder, leafPhase, u, 2, -1);
      }
    }
  };

  sampleLeaf(
    new THREE.Vector3(-0.05, -1.95, -0.32),
    new THREE.Vector3(-0.58, -0.58, -0.1),
    new THREE.Vector3(-1.08, 0.35, 0.05),
    0.16,
    2200,
    0.05,
    1.2
  );
  sampleLeaf(
    new THREE.Vector3(0.01, -2.22, -0.32),
    new THREE.Vector3(0.52, -1.52, -0.08),
    new THREE.Vector3(1.05, -0.95, 0.05),
    0.15,
    2000,
    0.12,
    2.7
  );
  sampleLeaf(
    new THREE.Vector3(0.06, -0.56, -0.4),
    new THREE.Vector3(-0.36, 0.35, -0.12),
    new THREE.Vector3(-0.78, 0.95, 0.0),
    0.14,
    1800,
    0.22,
    4.3
  );
}
