import * as THREE from 'three';
import { createPollenMaterial } from './shaders.js';
import { PALETTE } from './palette.js';

/**
 * Manages:
 * 1) Ambient golden-orange pollen around the 3 flower centers
 * 2) Random floating background & flower-aura particles
 * 3) Click-triggered pollen bursts
 * 4) Pretty multi-toned particles emitted from mouse movement
 */
export class PollenAndTrailSystem {
  constructor(flowerNodes, densityScale = 1.0) {
    this.flowerNodes = flowerNodes;
    this.ambientCount = Math.max(70, Math.round(135 * densityScale));
    this.bgCount = Math.max(110, Math.round(210 * densityScale));
    this.burstCapacity = Math.max(120, Math.round(240 * densityScale));
    this.trailCapacity = Math.max(110, Math.round(210 * densityScale));
    this.totalCount =
      this.ambientCount + this.bgCount + this.burstCapacity + this.trailCapacity;

    this.positions = new Float32Array(this.totalCount * 3);
    this.colors = new Float32Array(this.totalCount * 3);
    this.sizes = new Float32Array(this.totalCount);
    this.alphas = new Float32Array(this.totalCount);

    // Per-particle simulation state
    this.velX = new Float32Array(this.totalCount);
    this.velY = new Float32Array(this.totalCount);
    this.velZ = new Float32Array(this.totalCount);
    this.age = new Float32Array(this.totalCount);
    this.maxAge = new Float32Array(this.totalCount);
    this.phase = new Float32Array(this.totalCount);
    this.baseSize = new Float32Array(this.totalCount);
    this.flowerIdx = new Int8Array(this.totalCount);

    this.bgStart = this.ambientCount;
    this.burstStart = this.ambientCount + this.bgCount;
    this.trailStart = this.burstStart + this.burstCapacity;

    this.burstCursor = this.burstStart;
    this.trailCursor = this.trailStart;

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.colAttr = new THREE.BufferAttribute(this.colors, 3);
    this.sizeAttr = new THREE.BufferAttribute(this.sizes, 1);
    this.alphaAttr = new THREE.BufferAttribute(this.alphas, 1);

    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('color', this.colAttr);
    this.geometry.setAttribute('aSize', this.sizeAttr);
    this.geometry.setAttribute('aAlpha', this.alphaAttr);

    this.material = createPollenMaterial();
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;

    this._initAmbient();
    this._initBackground();
    this._initPools();
  }

  _setColor(idx, mode) {
    const t = Math.random();
    let c;
    if (mode === 'trail') {
      if (t < 0.42) {
        c = PALETTE.petalRim.clone().lerp(PALETTE.petalHighlight, Math.random());
      } else if (t < 0.78) {
        c = PALETTE.petalBright.clone().lerp(PALETTE.furWhite, Math.random() * 0.5);
      } else {
        c = PALETTE.stamenYellow.clone().lerp(PALETTE.antherOrange, Math.random() * 0.55);
      }
    } else if (mode === 'bg') {
      if (t < 0.48) {
        c = PALETTE.petalHighlight.clone().lerp(PALETTE.petalRim, Math.random());
      } else if (t < 0.78) {
        c = PALETTE.petalViolet.clone().lerp(PALETTE.furWhite, Math.random() * 0.35);
      } else {
        c = PALETTE.stamenYellow.clone().lerp(PALETTE.throatYellow, Math.random());
      }
    } else {
      c = PALETTE.stamenYellow.clone().lerp(PALETTE.antherOrange, t * 0.78);
      if (t > 0.8) c.lerp(PALETTE.throatYellow, 0.45);
    }
    this.colors[idx * 3] = c.r;
    this.colors[idx * 3 + 1] = c.g;
    this.colors[idx * 3 + 2] = c.b;
  }

  _respawnAmbient(i, randomAge = false) {
    const fIdx = i % this.flowerNodes.length;
    const flower = this.flowerNodes[fIdx];
    const center = flower.group.position;

    // Spawn near the turned stamen/anther tip so floating pollen follows the flower's face
    const dir = (flower.activeStamenWorldDir || flower.forward);
    const tipOffsetX = dir.x * 0.85;
    const tipOffsetY = dir.y * 0.85;
    const tipOffsetZ = dir.z * 0.75;

    const angle = Math.random() * Math.PI * 2;
    const rad = 0.06 + Math.random() * 0.36;

    this.positions[i * 3] = center.x + tipOffsetX + Math.cos(angle) * rad;
    this.positions[i * 3 + 1] = center.y + tipOffsetY + Math.sin(angle) * rad * 0.75;
    this.positions[i * 3 + 2] = center.z + tipOffsetZ + (Math.random() - 0.5) * 0.25;

    this.velX[i] = dir.x * 0.08 + (Math.random() - 0.5) * 0.14;
    this.velY[i] = 0.18 + Math.random() * 0.26;
    this.velZ[i] = dir.z * 0.06 + (Math.random() - 0.5) * 0.1;

    this.maxAge[i] = 2.4 + Math.random() * 2.8;
    this.age[i] = randomAge ? Math.random() * this.maxAge[i] : 0;
    this.phase[i] = Math.random() * Math.PI * 2;
    this.baseSize[i] = 1.6 + Math.random() * 2.2;
    this.flowerIdx[i] = fIdx;
    this._setColor(i, 'pollen');
  }

  _respawnBackground(i, randomAge = false) {
    const nearFlower = Math.random() < 0.35;
    if (nearFlower && this.flowerNodes.length > 0) {
      const f = this.flowerNodes[Math.floor(Math.random() * this.flowerNodes.length)];
      const a = Math.random() * Math.PI * 2;
      const r = 0.65 + Math.random() * 1.45;
      this.positions[i * 3] = f.group.position.x + Math.cos(a) * r;
      this.positions[i * 3 + 1] = f.group.position.y + Math.sin(a) * r;
      this.positions[i * 3 + 2] = f.group.position.z + (Math.random() - 0.5) * 1.4;
    } else {
      this.positions[i * 3] = (Math.random() - 0.5) * 9.2;
      this.positions[i * 3 + 1] = -3.3 + Math.random() * 7.1;
      this.positions[i * 3 + 2] = -2.2 + Math.random() * 3.2;
    }

    this.velX[i] = (Math.random() - 0.5) * 0.08;
    this.velY[i] = 0.03 + Math.random() * 0.09;
    this.velZ[i] = (Math.random() - 0.5) * 0.06;

    this.maxAge[i] = 4.5 + Math.random() * 5.5;
    this.age[i] = randomAge ? Math.random() * this.maxAge[i] : 0;
    this.phase[i] = Math.random() * Math.PI * 2;
    this.baseSize[i] = 1.2 + Math.random() * 2.1;
    this._setColor(i, 'bg');
  }

  _initAmbient() {
    for (let i = 0; i < this.ambientCount; i++) {
      this._respawnAmbient(i, true);
    }
  }

  _initBackground() {
    for (let i = this.bgStart; i < this.burstStart; i++) {
      this._respawnBackground(i, true);
    }
  }

  _initPools() {
    for (let i = this.burstStart; i < this.totalCount; i++) {
      this.age[i] = 999;
      this.maxAge[i] = 1;
      this.alphas[i] = 0;
      this.sizes[i] = 0;
    }
  }

  emitBurst(worldPos, count = 28) {
    const start = this.burstStart;
    const end = this.trailStart;
    for (let k = 0; k < count; k++) {
      const idx = this.burstCursor;
      this.burstCursor++;
      if (this.burstCursor >= end) this.burstCursor = start;

      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.25) * Math.PI * 0.65;
      const speed = 0.45 + Math.random() * 0.95;

      this.positions[idx * 3] = worldPos.x + (Math.random() - 0.5) * 0.12;
      this.positions[idx * 3 + 1] = worldPos.y + (Math.random() - 0.5) * 0.12;
      this.positions[idx * 3 + 2] = worldPos.z + 0.35 + Math.random() * 0.2;

      this.velX[idx] = Math.cos(theta) * Math.cos(phi) * speed;
      this.velY[idx] = Math.abs(Math.sin(phi)) * speed * 0.8 + 0.35;
      this.velZ[idx] = Math.sin(theta) * Math.cos(phi) * speed * 0.65;

      this.age[idx] = 0;
      this.maxAge[idx] = 1.3 + Math.random() * 1.4;
      this.phase[idx] = Math.random() * Math.PI * 2;
      this.baseSize[idx] = 2.0 + Math.random() * 2.5;
      this._setColor(idx, 'pollen');
    }
  }

  emitTrail(worldPos, count = 4) {
    const start = this.trailStart;
    const end = this.totalCount;
    for (let k = 0; k < count; k++) {
      const idx = this.trailCursor;
      this.trailCursor++;
      if (this.trailCursor >= end) this.trailCursor = start;

      const spread = 0.14;
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.08 + Math.random() * 0.28;

      this.positions[idx * 3] = worldPos.x + (Math.random() - 0.5) * spread;
      this.positions[idx * 3 + 1] = worldPos.y + (Math.random() - 0.5) * spread;
      this.positions[idx * 3 + 2] = worldPos.z + 0.28 + (Math.random() - 0.5) * 0.22;

      this.velX[idx] = Math.cos(angle) * speed;
      this.velY[idx] = Math.sin(angle) * speed * 0.6 + 0.16 + Math.random() * 0.18;
      this.velZ[idx] = (Math.random() - 0.5) * 0.18;

      this.age[idx] = 0;
      this.maxAge[idx] = 0.85 + Math.random() * 0.85;
      this.phase[idx] = Math.random() * Math.PI * 2;
      this.baseSize[idx] = 1.45 + Math.random() * 2.1;
      this._setColor(idx, 'trail');
    }
  }

  update(dt, elapsed, pollenVisibility, flowerBlooms, mousePos = null, mouseActive = 0) {
    const safeDt = Math.min(dt, 0.05);
    this.material.uniforms.uVisibility.value = 1.0;

    // 1. Ambient flower-center pollen
    for (let i = 0; i < this.ambientCount; i++) {
      this.age[i] += safeDt;
      if (this.age[i] >= this.maxAge[i]) {
        this._respawnAmbient(i, false);
      }

      const life = this.age[i] / this.maxAge[i];
      const fIdx = this.flowerIdx[i];
      const bloomFactor = flowerBlooms ? flowerBlooms[fIdx] : 1.0;

      const curveX = Math.sin(elapsed * 1.4 + this.phase[i] + life * 4.5) * 0.18;
      const curveZ = Math.cos(elapsed * 1.1 + this.phase[i] * 1.3) * 0.12;

      this.positions[i * 3] += (this.velX[i] + curveX) * safeDt;
      this.positions[i * 3 + 1] += this.velY[i] * safeDt;
      this.positions[i * 3 + 2] += (this.velZ[i] + curveZ) * safeDt;

      const fadeIn = Math.min(1, life / 0.18);
      const fadeOut = 1 - Math.max(0, (life - 0.55) / 0.45);
      const flicker = 0.72 + 0.28 * Math.sin(elapsed * 3.8 + this.phase[i] * 5.0);

      this.alphas[i] = fadeIn * fadeOut * flicker * pollenVisibility * bloomFactor * 0.85;
      this.sizes[i] = this.baseSize[i] * (0.85 + 0.3 * Math.sin(life * Math.PI));
    }

    // 2. Random floating background & flower-aura particles
    for (let i = this.bgStart; i < this.burstStart; i++) {
      this.age[i] += safeDt;
      if (this.age[i] >= this.maxAge[i]) {
        this._respawnBackground(i, false);
      }

      const life = this.age[i] / this.maxAge[i];
      const driftX = Math.sin(elapsed * 0.55 + this.phase[i] + life * 3.0) * 0.12;
      const driftZ = Math.cos(elapsed * 0.45 + this.phase[i] * 1.4) * 0.08;

      let px = this.positions[i * 3] + (this.velX[i] + driftX) * safeDt;
      let py = this.positions[i * 3 + 1] + this.velY[i] * safeDt;
      const pz = this.positions[i * 3 + 2] + (this.velZ[i] + driftZ) * safeDt;

      // Gentle cursor swirl on nearby background motes
      if (mousePos && mouseActive > 0.05) {
        const dx = px - mousePos.x;
        const dy = py - mousePos.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < 1.6 && distSq > 0.0004) {
          const dist = Math.sqrt(distSq);
          const push = (1 - dist / 1.26) * 0.65 * mouseActive * safeDt;
          px += (dx / dist) * push;
          py += (dy / dist) * push;
        }
      }

      this.positions[i * 3] = px;
      this.positions[i * 3 + 1] = py;
      this.positions[i * 3 + 2] = pz;

      const fadeIn = Math.min(1, life / 0.22);
      const fadeOut = 1 - Math.max(0, (life - 0.68) / 0.32);
      const twinkle = 0.45 + 0.55 * Math.sin(elapsed * 2.2 + this.phase[i] * 4.0);

      this.alphas[i] = fadeIn * fadeOut * twinkle * 0.58;
      this.sizes[i] = this.baseSize[i] * (0.85 + 0.25 * twinkle);
    }

    // 3. Burst pollen
    for (let i = this.burstStart; i < this.trailStart; i++) {
      if (this.age[i] >= this.maxAge[i]) {
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        continue;
      }
      this.age[i] += safeDt;
      const life = this.age[i] / this.maxAge[i];
      this.velX[i] *= 1 - safeDt * 1.35;
      this.velY[i] = this.velY[i] * (1 - safeDt * 0.9) + 0.12 * safeDt;
      this.velZ[i] *= 1 - safeDt * 1.35;

      const swirl = Math.sin(life * 8.0 + this.phase[i]) * 0.18;
      this.positions[i * 3] += (this.velX[i] + swirl) * safeDt;
      this.positions[i * 3 + 1] += this.velY[i] * safeDt;
      this.positions[i * 3 + 2] += this.velZ[i] * safeDt;

      this.alphas[i] = (1 - life * life) * 0.95;
      this.sizes[i] = this.baseSize[i] * (1 - life * 0.45);
    }

    // 4. Cursor-emitted particles with gentle float & swirl
    for (let i = this.trailStart; i < this.totalCount; i++) {
      if (this.age[i] >= this.maxAge[i]) {
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        continue;
      }
      this.age[i] += safeDt;
      const life = this.age[i] / this.maxAge[i];
      const swirlX = Math.sin(life * 6.5 + this.phase[i]) * 0.14;
      this.velX[i] *= 1 - safeDt * 0.9;
      this.velY[i] *= 1 - safeDt * 0.6;
      this.positions[i * 3] += (this.velX[i] + swirlX) * safeDt;
      this.positions[i * 3 + 1] += this.velY[i] * safeDt;
      this.positions[i * 3 + 2] += this.velZ[i] * safeDt;

      this.alphas[i] = (1 - life) * (1 - life) * 0.78;
      this.sizes[i] = this.baseSize[i] * (1 - life * 0.45);
    }

    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
  }
}
