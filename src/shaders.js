import * as THREE from 'three';

const SHARED_GLSL = /* glsl */ `
  float easeOutCubic(float t) {
    float x = clamp(t, 0.0, 1.0);
    return 1.0 - pow(1.0 - x, 3.0);
  }

  float easeInOutCubic(float t) {
    float x = clamp(t, 0.0, 1.0);
    return x < 0.5 ? 4.0 * x * x * x : 1.0 - pow(-2.0 * x + 2.0, 3.0) / 2.0;
  }

  vec3 rotateZ(vec3 p, float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z);
  }

  vec3 rotateQuat(vec3 v, vec4 q) {
    return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
  }

  vec3 computeSway(vec3 localPos, vec3 worldPos, float time, float seed, float weight, float flowerPhase, float partType, float radialU, float petalIdx) {
    // Coherent botanical wind anchored at ground base (y = -3.25), increasing smoothly with height
    float h = clamp((worldPos.y + 3.25) / 6.2, 0.0, 1.0);
    float hCurve = pow(h, 1.35);
    float stemWaveX = sin(time * 1.1 - worldPos.y * 0.35) * 0.085 * hCurve + sin(time * 0.55) * 0.04 * h;
    float stemWaveZ = cos(time * 0.85 - worldPos.y * 0.28) * 0.048 * hCurve;

    // Ground & roots stay anchored
    if (partType < 0.5) {
      return vec3(0.0);
    }

    float dx = stemWaveX;
    float dy = 0.0;
    float dz = stemWaveZ;

    // Coherent leaf blade wave anchored at stem junction (radialU = 0)
    if (partType > 1.5 && partType < 2.5) {
      float leafTip = pow(clamp(radialU, 0.0, 1.0), 1.25);
      float lp = max(petalIdx, 0.0);
      dx += sin(time * 1.65 + lp - radialU * 2.0) * 0.072 * leafTip;
      dy += cos(time * 1.35 + lp - radialU * 1.6) * 0.042 * leafTip;
      dz += sin(time * 1.25 + lp * 1.3 - radialU * 1.8) * 0.045 * leafTip;
      return vec3(dx, dy, dz);
    }

    // Gentle downward droop & bob on wilted flower
    if (partType > 3.5 && partType < 4.5) {
      dy -= (0.018 + 0.016 * sin(time * 0.8 + radialU)) * radialU;
      dx += sin(time * 0.75 + radialU * 0.8) * 0.022 * radialU;
    }

    // Subtle per-petal / stamen breathing on top of coherent stem wind
    if (partType > 4.5 && partType < 5.5) {
      float breath = sin(time * 1.35 + flowerPhase + max(petalIdx, 0.0) * 0.65) * 0.018 * radialU;
      dx += localPos.x * breath * 0.14;
      dy += breath * 0.3;
      dz += sin(time * 1.15 + flowerPhase + seed * 0.03) * 0.012 * radialU;
    } else if (partType > 5.5) {
      float flex = pow(clamp(radialU, 0.0, 1.0), 1.4);
      dx += sin(time * 1.6 + flowerPhase + max(petalIdx, 0.0) * 0.45) * 0.028 * flex;
      dy += cos(time * 1.35 + flowerPhase) * 0.022 * flex;
    }

    return vec3(dx, dy, dz);
  }

  vec3 applyStemBend(vec3 pos, vec4 partMeta, vec3 off0, vec3 off1, vec3 off2) {
    float partType = partMeta.z;
    if (partType < 0.5 || partType > 1.5) return pos;

    float branchId = partMeta.w;
    if (branchId < -0.5 || branchId > 2.5) return pos;

    vec3 tipOffset = branchId < 0.5 ? off0 : (branchId < 1.5 ? off1 : off2);
    float mag = length(tipOffset);
    if (mag < 0.0001) return pos;

    float t = clamp(partMeta.y, 0.0, 1.0);
    float bend = pow(t, 1.55);
    float bow = sin(t * 3.14159265) * 0.08;
    vec3 curveDelta = tipOffset * bend + vec3(-tipOffset.y * bow * 0.4, 0.0, -mag * bow * 0.65);
    return pos + curveDelta;
  }

  void computePlantMorph(
    vec3 openPos,
    vec3 closedPos,
    vec4 partMeta,
    float growthOrder,
    float seed,
    float time,
    float rootProg,
    float stemProg,
    float leafProg,
    float budProg,
    float bloomProg,
    float flowerPhase,
    out vec3 outPos,
    out float outScale,
    out float outBudTint
  ) {
    float petalIdx = partMeta.x;
    float radialU = partMeta.y;
    float partType = partMeta.z;

    outPos = openPos;
    outScale = 1.0;
    outBudTint = 0.0;

    // 0: Roots
    if (partType < 0.5) {
      float vis = smoothstep(growthOrder - 0.14, growthOrder + 0.04, rootProg);
      float e = easeOutCubic(vis);
      outPos = mix(closedPos, openPos, e);
      outScale = vis;
      return;
    }

    // 1: Stems (continuous upward progression along curve without stretching pause)
    if (partType < 1.5) {
      float vis = smoothstep(growthOrder - 0.14, growthOrder + 0.02, stemProg);
      outPos = openPos;
      outScale = vis;
      return;
    }

    // 2: Leaves (scale & rotate outward from stem attachment point)
    if (partType < 2.5) {
      float vis = smoothstep(growthOrder - 0.15, growthOrder + 0.05, leafProg);
      float e = easeOutCubic(vis);
      vec3 rel = openPos - closedPos;
      rel = rotateZ(rel * e, (1.0 - e) * 0.42);
      outPos = closedPos + rel;
      outScale = vis;
      return;
    }

    // 3: Permanent green bud
    if (partType < 3.5) {
      float vis = smoothstep(growthOrder * 0.25, 0.88 + growthOrder * 0.12, budProg);
      float e = easeOutCubic(vis);
      outPos = mix(closedPos, openPos, e);
      outScale = smoothstep(0.0, 0.22, budProg) * (0.25 + 0.75 * e);
      return;
    }

    // 4: Wilted flower
    if (partType < 4.5) {
      float vis = smoothstep(0.12 + growthOrder * 0.25, 0.92 + growthOrder * 0.08, budProg);
      float e = easeOutCubic(vis);
      outPos = mix(closedPos, openPos, e);
      outScale = smoothstep(0.05, 0.35, budProg) * (0.3 + 0.7 * e);
      return;
    }

    // 5: Open lily petals
    if (partType < 5.5) {
      float budScale = smoothstep(0.0, 0.82, budProg);
      float stagger = max(petalIdx, 0.0) * 0.075;
      float pBloom = smoothstep(stagger, 0.56 + stagger * 0.78, bloomProg);
      float e = easeInOutCubic(pBloom);

      // Gentle outward arc as petal unfolds
      vec3 budPos = closedPos * easeOutCubic(budScale);
      vec3 arcDir = vec3(openPos.x, openPos.y, 0.15) + vec3(0.0001);
      vec3 arc = normalize(arcDir) * sin(e * 3.14159265) * 0.11 * radialU;
      outPos = mix(budPos, openPos, e) + arc;

      // Subtle living breath after opening
      float breathAmp = sin(time * 1.1 + flowerPhase + petalIdx * 0.7) * 0.022 * radialU * e;
      outPos += normalize(openPos + vec3(0.0001, 0.0001, 0.5)) * breathAmp;

      outScale = smoothstep(0.0, 0.22, budProg) * (0.35 + 0.65 * budScale);
      // Tint closed buds naturally from bud-green base to deep violet tip before unfolding
      outBudTint = 1.0 - smoothstep(0.05, 0.52, pBloom);
      return;
    }

    // 6: Stamens & pistil
    float budScale = smoothstep(0.05, 0.85, budProg);
    float sBloom = smoothstep(0.36, 1.0, bloomProg);
    float e = easeOutCubic(sBloom);
    outPos = mix(closedPos * budScale, openPos, e);
    outScale = smoothstep(0.15, 0.55, budProg) * (0.25 + 0.75 * e);
  }

  vec3 computeAssemblyDisassembly(
    vec3 pos,
    float seed,
    float uAssembly,
    float uDisassembly,
    out float outFade
  ) {
    outFade = 1.0;
    vec3 result = pos;

    // Assembly from scattered curved spiral paths
    if (uAssembly < 0.999) {
      float delay = fract(seed * 0.1731) * 0.42;
      float t = clamp((uAssembly - delay) / 0.58, 0.0, 1.0);
      float ease = 1.0 - pow(1.0 - t, 3.0);
      float spread = 1.0 - ease;

      vec3 scatter = vec3(
        sin(seed * 12.9898) * 3.8,
        cos(seed * 78.233) * 3.0 + 0.4,
        sin(seed * 37.719) * 2.6
      );
      float swirl = sin(t * 3.14159265) * 1.25;
      vec3 spiral = vec3(
        cos(seed * 6.283 + t * 5.0) * swirl,
        sin(t * 3.14159265) * 0.55,
        sin(seed * 6.283 + t * 5.0) * swirl
      );
      result = pos + scatter * spread + spiral * (1.0 - t * 0.65) * step(0.001, 1.0 - t);
      outFade *= smoothstep(0.0, 0.18, t);
    }

    // Disassembly into upward drifts & outward curved spiral paths
    if (uDisassembly > 0.001) {
      float delay = fract(seed * 0.2917) * 0.36;
      float d = clamp((uDisassembly - delay) / 0.64, 0.0, 1.0);
      float dEase = easeInOutCubic(d);

      float isUpward = step(0.55, fract(seed * 0.713));
      float angle = seed * 6.28318 + dEase * (3.2 + fract(seed * 0.37) * 2.5);
      float rad = dEase * (1.8 + fract(seed * 0.91) * 3.2);

      vec3 spiralMove = vec3(
        cos(angle) * rad,
        sin(angle) * rad * 0.55 + dEase * (0.8 + fract(seed * 0.53) * 1.6),
        sin(angle * 0.8 + seed) * rad * 0.7
      );
      vec3 upwardMove = vec3(
        sin(seed * 11.3 + dEase * 4.5) * (0.45 + dEase * 1.1),
        dEase * (2.8 + fract(seed * 0.43) * 2.6),
        cos(seed * 7.7 + dEase * 4.0) * (0.4 + dEase * 0.9)
      );

      result += mix(spiralMove, upwardMove, isUpward);
      outFade *= 1.0 - smoothstep(0.7, 1.0, d);
    }

    return result;
  }
`;

export function createSharedUniforms(overrides = {}) {
  return {
    uTime: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uViewScale: { value: window.innerHeight / 680 },
    uRootProgress: { value: 0 },
    uStemProgress: { value: 0 },
    uLeafProgress: { value: 0 },
    uBudProgress: { value: 0 },
    uBloom: { value: 1 },
    uFlowerPhase: { value: 0 },
    uAssembly: { value: 1 },
    uDisassembly: { value: 0 },
    uMouse: { value: new THREE.Vector3(0, 0, 0) },
    uMouseActive: { value: 0 },
    uHoverGlow: { value: 0 },
    uHoveredPetal: { value: -1 },
    uSelectedGlow: { value: 0 },
    uStamenQuat: { value: new THREE.Vector4(0, 0, 0, 1) },
    uCrossLineProgress: { value: 1 },
    uFlowerOffset0: { value: new THREE.Vector3() },
    uFlowerOffset1: { value: new THREE.Vector3() },
    uFlowerOffset2: { value: new THREE.Vector3() },
    ...overrides,
  };
}

export function createParticleMaterial(sharedUniforms, localOverrides = {}) {
  const uniforms = {
    ...sharedUniforms,
    uBloom: localOverrides.uBloom || { value: 1 },
    uFlowerPhase: localOverrides.uFlowerPhase || { value: 0 },
    uHoverGlow: localOverrides.uHoverGlow || { value: 0 },
    uHoveredPetal: localOverrides.uHoveredPetal || { value: -1 },
    uSelectedGlow: localOverrides.uSelectedGlow || { value: 0 },
    uStamenQuat: localOverrides.uStamenQuat || { value: new THREE.Vector4(0, 0, 0, 1) },
  };

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aClosedPos;
      attribute float aSize;
      attribute float aAlpha;
      attribute float aSeed;
      attribute float aWeight;
      attribute float aGrowthOrder;
      attribute vec4 aPartMeta;

      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uViewScale;
      uniform float uRootProgress;
      uniform float uStemProgress;
      uniform float uLeafProgress;
      uniform float uBudProgress;
      uniform float uBloom;
      uniform float uFlowerPhase;
      uniform float uAssembly;
      uniform float uDisassembly;
      uniform vec3 uMouse;
      uniform float uMouseActive;
      uniform float uHoverGlow;
      uniform float uHoveredPetal;
      uniform float uSelectedGlow;
      uniform vec4 uStamenQuat;
      uniform vec3 uFlowerOffset0;
      uniform vec3 uFlowerOffset1;
      uniform vec3 uFlowerOffset2;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vGlow;

      ${SHARED_GLSL}

      void main() {
        vec3 basePos;
        float morphScale;
        float budTint;

        computePlantMorph(
          position,
          aClosedPos,
          aPartMeta,
          aGrowthOrder,
          aSeed,
          uTime,
          uRootProgress,
          uStemProgress,
          uLeafProgress,
          uBudProgress,
          uBloom,
          uFlowerPhase,
          basePos,
          morphScale,
          budTint
        );

        // Apply dynamic stem bending if this vertex belongs to an interactive branch stem
        basePos = applyStemBend(basePos, aPartMeta, uFlowerOffset0, uFlowerOffset1, uFlowerOffset2);

        // Rotate stamens smoothly toward where the flower looks/moves (anchored at throat)
        if (aPartMeta.z > 5.5) {
          vec3 rotatedStamen = rotateQuat(basePos, uStamenQuat);
          float bendW = smoothstep(0.05, 0.78, aPartMeta.y);
          basePos = mix(basePos, rotatedStamen, bendW);
        }

        vec4 worldBase = modelMatrix * vec4(basePos, 1.0);
        vec3 sway = computeSway(
          basePos,
          worldBase.xyz,
          uTime,
          aSeed,
          aWeight,
          uFlowerPhase,
          aPartMeta.z,
          aPartMeta.y,
          aPartMeta.x
        );
        vec3 pos = basePos + sway;

        float transFade;
        pos = computeAssemblyDisassembly(pos, aSeed, uAssembly, uDisassembly, transFade);

        vec4 worldPos = modelMatrix * vec4(pos, 1.0);

        // Cursor repulsion + gentle concentric ripple + nearby particle shimmer
        float cursorHighlight = 0.0;
        if (uMouseActive > 0.01) {
          vec2 delta = worldPos.xy - uMouse.xy;
          float dist = length(delta);
          float radius = 0.82;
          if (dist < radius && dist > 0.0001) {
            float normD = 1.0 - dist / radius;
            float push = normD * normD * 0.042 * uMouseActive;
            float ripple = sin(dist * 15.0 - uTime * 6.0) * normD * 0.022 * uMouseActive;
            vec2 dir = normalize(delta);
            worldPos.xy += dir * (push + ripple);
            worldPos.z += (normD * 0.055 + abs(ripple) * 0.4) * uMouseActive;
            cursorHighlight = normD * normD * 0.24 * uMouseActive;
          }
        }

        // Subtle flower-center energy wave radiating outward to petal tips
        float waveBoost = 0.0;
        if (aPartMeta.z > 4.5 && uBloom > 0.35) {
          float cycle = fract(uTime * 0.22 + uFlowerPhase * 0.17);
          float waveFront = cycle * 1.45 - 0.15;
          float distWave = (aPartMeta.y - waveFront) / 0.13;
          waveBoost = exp(-distWave * distWave) * smoothstep(0.35, 0.9, uBloom) * (1.0 - uDisassembly);
        }

        // Petal hover highlight + flower hover / selection glow
        float petalMatch = 0.0;
        if (uHoveredPetal >= -0.2 && aPartMeta.x >= -0.2 && abs(aPartMeta.x - uHoveredPetal) < 0.3) {
          petalMatch = 1.0;
        }
        float hoverBoost = uHoverGlow * (0.14 + 0.18 * petalMatch) + uSelectedGlow * 0.16;

        // Color preservation: keep purple rich, tint closed buds gently, boost luminous highlights for UnrealBloomPass
        vec3 col = color;
        if (budTint > 0.01) {
          vec3 budBase = vec3(0.30, 0.42, 0.14);
          vec3 budTip = vec3(0.42, 0.16, 0.48);
          vec3 budCol = mix(budBase, budTip, smoothstep(0.22, 0.85, aPartMeta.y));
          col = mix(col, budCol, budTint * 0.82);
        }

        vec3 waveTint = mix(vec3(0.62, 0.32, 0.82), vec3(0.88, 0.76, 0.36), 1.0 - aPartMeta.y);
        col += waveTint * waveBoost * 0.55;
        col += vec3(0.55, 0.36, 0.72) * (hoverBoost + cursorHighlight);

        vColor = col;
        vGlow = waveBoost + hoverBoost + cursorHighlight;

        vec4 mvPosition = viewMatrix * worldPos;
        float distCam = max(-mvPosition.z, 1.0);

        float shimmer = 0.96 + 0.04 * sin(uTime * 1.6 + aSeed * 29.0);
        vAlpha = aAlpha * shimmer * morphScale * transFade;

        float sizeBoost = 1.0 + waveBoost * 0.2 + petalMatch * uHoverGlow * 0.14;
        gl_PointSize = clamp(aSize * sizeBoost * morphScale * uPixelRatio * uViewScale * (10.4 / distCam), 0.0, 10.0);
        if (vAlpha < 0.05) gl_PointSize = 0.0;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      varying float vGlow;

      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv);
        if (d > 0.5) discard;

        // Opaque core so front petals cleanly occlude back petals and streaks
        float alpha = smoothstep(0.5, 0.25, d) * vAlpha;
        if (alpha < 0.2) discard;

        // Soft inner core bloom highlight on waves & hover without washing out petal details
        float coreGlow = smoothstep(0.35, 0.0, d) * vGlow * 0.28;
        gl_FragColor = vec4(vColor + vColor * coreGlow, 1.0);
      }
    `,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    vertexColors: true,
    blending: THREE.NormalBlending,
  });
}

export function createFurMaterial(sharedUniforms, localOverrides = {}) {
  const uniforms = {
    ...sharedUniforms,
    uBloom: localOverrides.uBloom || { value: 1 },
    uFlowerPhase: localOverrides.uFlowerPhase || { value: 0 },
    uHoverGlow: localOverrides.uHoverGlow || { value: 0 },
    uHoveredPetal: localOverrides.uHoveredPetal || { value: -1 },
    uSelectedGlow: localOverrides.uSelectedGlow || { value: 0 },
    uStamenQuat: localOverrides.uStamenQuat || { value: new THREE.Vector4(0, 0, 0, 1) },
  };

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aClosedPos;
      attribute float aAlpha;
      attribute float aSeed;
      attribute float aGrowthOrder;
      attribute vec4 aPartMeta;

      uniform float uTime;
      uniform float uRootProgress;
      uniform float uStemProgress;
      uniform float uLeafProgress;
      uniform float uBudProgress;
      uniform float uBloom;
      uniform float uFlowerPhase;
      uniform float uAssembly;
      uniform float uDisassembly;
      uniform float uHoverGlow;
      uniform float uSelectedGlow;
      uniform vec3 uFlowerOffset0;
      uniform vec3 uFlowerOffset1;
      uniform vec3 uFlowerOffset2;

      varying vec3 vColor;
      varying float vAlpha;

      ${SHARED_GLSL}

      void main() {
        vec3 basePos;
        float morphScale;
        float budTint;

        computePlantMorph(
          position,
          aClosedPos,
          aPartMeta,
          aGrowthOrder,
          aSeed,
          uTime,
          uRootProgress,
          uStemProgress,
          uLeafProgress,
          uBudProgress,
          uBloom,
          uFlowerPhase,
          basePos,
          morphScale,
          budTint
        );

        vec4 worldBase = modelMatrix * vec4(basePos, 1.0);
        vec3 sway = computeSway(
          basePos,
          worldBase.xyz,
          uTime,
          aSeed,
          1.02,
          uFlowerPhase,
          aPartMeta.z,
          aPartMeta.y,
          aPartMeta.x
        );
        vec3 pos = basePos + sway;

        float transFade;
        pos = computeAssemblyDisassembly(pos, aSeed, uAssembly, uDisassembly, transFade);

        // Allow subtle bloom glow on fuzzy white edges when hovered/selected or during energy wave
        float waveBoost = 0.0;
        if (aPartMeta.z > 4.5 && uBloom > 0.35) {
          float cycle = fract(uTime * 0.22 + uFlowerPhase * 0.17);
          float waveFront = cycle * 1.45 - 0.15;
          float distWave = (aPartMeta.y - waveFront) / 0.14;
          waveBoost = exp(-distWave * distWave) * smoothstep(0.35, 0.9, uBloom);
        }

        vColor = color * (1.08 + waveBoost * 0.55 + (uHoverGlow + uSelectedGlow) * 0.32);
        vAlpha = aAlpha * smoothstep(0.15, 0.85, morphScale) * transFade;

        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        if (vAlpha < 0.01) discard;
        gl_FragColor = vec4(vColor, vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    vertexColors: true,
    blending: THREE.NormalBlending,
  });
}

export function createCrossLineMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: sharedUniforms,
    vertexShader: /* glsl */ `
      attribute float aAlpha;
      attribute float aSeed;

      uniform float uTime;
      uniform float uCrossLineProgress;
      uniform float uAssembly;
      uniform float uDisassembly;

      varying float vAlpha;

      void main() {
        float vis = uCrossLineProgress * smoothstep(0.35, 1.0, uAssembly) * (1.0 - smoothstep(0.0, 0.5, uDisassembly));
        vAlpha = aAlpha * vis;

        float h = clamp((position.y + 4.0) / 8.0, 0.0, 1.0);
        float swayAmp = pow(h, 1.35) * 0.025;
        vec3 pos = position + vec3(
          sin(uTime * 0.85 + position.y * 0.45 + aSeed * 0.3) * swayAmp,
          0.0,
          cos(uTime * 0.65 + position.x * 0.5 + aSeed * 0.2) * swayAmp * 0.5
        );
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;

      void main() {
        if (vAlpha < 0.005) discard;
        gl_FragColor = vec4(0.76, 0.76, 0.80, vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
  });
}

export function createPollenMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uViewScale: { value: window.innerHeight / 680 },
      uVisibility: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;

      uniform float uPixelRatio;
      uniform float uViewScale;
      uniform float uVisibility;

      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vColor = color;
        vAlpha = aAlpha * uVisibility;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float distCam = max(-mvPosition.z, 1.0);
        gl_PointSize = clamp(aSize * uPixelRatio * uViewScale * (10.4 / distCam), 0.0, 14.0);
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

        float glow = exp(-d * d * 14.0);
        float alpha = smoothstep(0.5, 0.08, d) * vAlpha;
        if (alpha < 0.01) discard;

        // HDR > 1.0 core so UnrealBloomPass makes golden pollen glow softly
        gl_FragColor = vec4(vColor * (1.25 + glow * 0.75), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
  });
}
