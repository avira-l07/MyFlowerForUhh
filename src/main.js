import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import {
  createRng,
  PointCollector,
  createLilyFlower,
  createBud,
  createWiltedLily,
  createGround,
  createStemsAndLeaves,
} from './geometry.js';
import {
  buildEdgeFurLines,
  buildCrossConnectLines,
  createSwirlRibbons,
  createGroundRings,
  createDriftingPetals,
} from './effects.js';
import {
  createSharedUniforms,
  createParticleMaterial,
  createFurMaterial,
  createCrossLineMaterial,
} from './shaders.js';
import { AnimationController, ANIM_STATES } from './controller.js';
import { PollenAndTrailSystem } from './pollen.js';

function getDensityScale() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('low') === '1') return 0.48;
  const cores = navigator.hardwareConcurrency || 8;
  const isMobile = /Mobi|Android/i.test(navigator.userAgent);
  if (isMobile || cores <= 4) return 0.62;
  return 1.0;
}

function initScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#000000');
  return scene;
}

function initRenderer() {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.NoToneMapping;
  document.body.appendChild(renderer.domElement);
  return renderer;
}

function getFrameOffsetX() {
  // Centered between the left enchanted botanical quote and the right filigree quote
  return 0.0;
}

function initCamera() {
  const camera = new THREE.PerspectiveCamera(
    44,
    window.innerWidth / window.innerHeight,
    0.1,
    100
  );
  camera.position.set(getFrameOffsetX(), 0.05, 10.4);
  return camera;
}

function initPostProcessing(renderer, scene, camera) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  composer.setSize(w, h);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // Tuned threshold so golden pollen, energy waves, white fur, and hover highlights bloom
  // softly without washing out the rich purple Stargazer petal details.
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.52, 0.84);
  composer.addPass(bloomPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  return { composer, bloomPass };
}

function createCursorLightHalo() {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uAlpha: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uViewScale: { value: window.innerHeight / 680 },
    },
    vertexShader: /* glsl */ `
      uniform float uPixelRatio;
      uniform float uViewScale;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float distCam = max(-mvPosition.z, 1.0);
        gl_PointSize = clamp(62.0 * uPixelRatio * uViewScale * (10.4 / distCam), 12.0, 96.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAlpha;
      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv);
        if (d > 0.5) discard;
        float falloff = smoothstep(0.5, 0.0, d);
        float glow = falloff * falloff * falloff * uAlpha;
        gl_FragColor = vec4(vec3(0.68, 0.38, 0.88) * 0.28, glow);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const point = new THREE.Points(geom, mat);
  point.frustumCulled = false;
  return { point, material: mat };
}

function buildBouquet(scene, densityScale) {
  const rng = createRng(4207);
  const sharedUniforms = createSharedUniforms();

  const anchors = {
    base: new THREE.Vector3(-0.04, -3.25, -0.25),
    topLeft: new THREE.Vector3(-1.05, 1.85, 0.15),
    rightFlower: new THREE.Vector3(1.02, 0.52, 0.22),
    bottomLeft: new THREE.Vector3(-0.92, -1.28, 0.25),
    bud: new THREE.Vector3(0.32, 2.55, -0.15),
    wilted: new THREE.Vector3(1.28, -1.18, 0.12),
  };

  const flowerSpecs = [
    {
      id: 'topLeft',
      index: 0,
      anchor: anchors.topLeft,
      phase: 0.4,
      euler: new THREE.Euler(0.3, -0.58, 0.32),
      scale: 0.98,
      pointsPerPetal: 12000,
      stamenSweep: new THREE.Vector2(-0.85, -0.25),
      petalOverrides: [
        { angle: 1.25, tilt: 0.36, length: 1.95 },
        { angle: 0.25, tilt: 0.44, length: 1.82 },
        { angle: -0.95, tilt: 0.4, length: 1.8 },
        { angle: -2.05, tilt: 0.38, length: 1.92 },
        { angle: -3.05, tilt: 0.45, length: 1.78 },
        { angle: 2.25, tilt: 0.42, length: 1.82 },
      ],
    },
    {
      id: 'rightFlower',
      index: 1,
      anchor: anchors.rightFlower,
      phase: 2.1,
      euler: new THREE.Euler(0.08, 0.78, -0.18),
      scale: 1.04,
      pointsPerPetal: 12500,
      stamenSweep: new THREE.Vector2(0.85, -0.15),
      petalOverrides: [
        { angle: 1.52, tilt: 0.34, length: 2.08 },
        { angle: 0.45, tilt: 0.44, length: 1.72 },
        { angle: -0.65, tilt: 0.46, length: 1.68 },
        { angle: -1.65, tilt: 0.35, length: 1.98 },
        { angle: -2.65, tilt: 0.42, length: 1.82 },
        { angle: 2.75, tilt: 0.4, length: 1.88 },
      ],
    },
    {
      id: 'bottomLeft',
      index: 2,
      anchor: anchors.bottomLeft,
      phase: 4.0,
      euler: new THREE.Euler(0.4, -0.44, 0.45),
      scale: 1.0,
      pointsPerPetal: 12000,
      stamenSweep: new THREE.Vector2(-0.75, -0.65),
      petalOverrides: [
        { angle: 1.38, tilt: 0.38, length: 1.85 },
        { angle: 0.15, tilt: 0.36, length: 1.98 },
        { angle: -1.05, tilt: 0.44, length: 1.88 },
        { angle: -2.15, tilt: 0.46, length: 1.78 },
        { angle: 2.85, tilt: 0.36, length: 1.96 },
        { angle: 2.15, tilt: 0.34, length: 2.02 },
      ],
    },
  ];

  // Build each of the 3 purple lilies in its own independent Group
  const flowerNodes = flowerSpecs.map((spec) => {
    const collector = new PointCollector(densityScale);
    const { hitSamples, forward, stamenDirLocal } = createLilyFlower(
      {
        position: new THREE.Vector3(0, 0, 0),
        euler: spec.euler,
        scale: spec.scale,
        pointsPerPetal: spec.pointsPerPetal,
        stamenSweep: spec.stamenSweep,
        petalOverrides: spec.petalOverrides,
      },
      collector,
      rng
    );

    const localUniforms = {
      uBloom: { value: 0 },
      uFlowerPhase: { value: spec.phase },
      uHoverGlow: { value: 0 },
      uHoveredPetal: { value: -1 },
      uSelectedGlow: { value: 0 },
      uStamenQuat: { value: new THREE.Vector4(0, 0, 0, 1) },
    };

    const particleMaterial = createParticleMaterial(sharedUniforms, localUniforms);
    const particleGeom = collector.toBufferGeometry();
    const particlePoints = new THREE.Points(particleGeom, particleMaterial);
    particlePoints.frustumCulled = false;

    const furMaterial = createFurMaterial(sharedUniforms, localUniforms);
    const furGeom = buildEdgeFurLines(collector.edgeSamples, rng, densityScale);
    const furLines = new THREE.LineSegments(furGeom, furMaterial);
    furLines.frustumCulled = false;

    const group = new THREE.Group();
    group.position.copy(spec.anchor);
    group.add(particlePoints);
    group.add(furLines);
    scene.add(group);

    return {
      id: spec.id,
      index: spec.index,
      anchor: spec.anchor.clone(),
      forward,
      stamenDirLocal,
      activeStamenWorldDir: stamenDirLocal.clone(),
      group,
      hitSamples,
      localUniforms,
      particleMaterial,
      furMaterial,
      springPos: spec.anchor.clone(),
      springVel: new THREE.Vector3(),
      targetPos: spec.anchor.clone(),
      currentLookQuat: new THREE.Quaternion(),
      currentStamenQuat: new THREE.Quaternion(),
      following: false,
      hoverTarget: 0,
      hoveredPetal: -1,
    };
  });

  // Build ground mound, stems, leaves, green bud, and wilted flower in shared plant group
  // (stems emerge directly from the glowing ground spirals without downward hanging roots)
  const plantCollector = new PointCollector(densityScale);

  createGround(anchors.base, plantCollector, rng);
  createStemsAndLeaves(anchors, plantCollector, rng);

  createBud(
    {
      position: anchors.bud,
      euler: new THREE.Euler(0.05, 0.1, -0.1),
      scale: 1.0,
    },
    plantCollector,
    rng
  );

  createWiltedLily(
    {
      position: anchors.wilted,
      euler: new THREE.Euler(0.12, -0.2, -0.08),
      scale: 0.96,
    },
    plantCollector,
    rng
  );

  const plantParticleMat = createParticleMaterial(sharedUniforms);
  const plantParticleGeom = plantCollector.toBufferGeometry();
  const plantPoints = new THREE.Points(plantParticleGeom, plantParticleMat);
  plantPoints.frustumCulled = false;
  scene.add(plantPoints);

  const plantFurMat = createFurMaterial(sharedUniforms);
  const plantFurGeom = buildEdgeFurLines(plantCollector.edgeSamples, rng, densityScale);
  const plantFurLines = new THREE.LineSegments(plantFurGeom, plantFurMat);
  plantFurLines.frustumCulled = false;
  scene.add(plantFurLines);

  const crossMaterial = createCrossLineMaterial(sharedUniforms);
  const crossGeom = buildCrossConnectLines(rng, densityScale);
  const crossLines = new THREE.LineSegments(crossGeom, crossMaterial);
  crossLines.frustumCulled = false;
  crossLines.visible = false;
  scene.add(crossLines);

  const pollenSystem = new PollenAndTrailSystem(flowerNodes, densityScale);
  scene.add(pollenSystem.points);

  const swirlRibbons = createSwirlRibbons(rng, densityScale);
  scene.add(swirlRibbons.points);

  const groundRings = createGroundRings(anchors.base, rng, densityScale);
  scene.add(groundRings.points);

  const driftingPetals = createDriftingPetals(rng, densityScale);
  scene.add(driftingPetals.group);

  const cursorHalo = createCursorLightHalo();
  scene.add(cursorHalo.point);

  return {
    sharedUniforms,
    flowerNodes,
    plantParticleMat,
    plantFurMat,
    crossMaterial,
    pollenSystem,
    swirlRibbons,
    groundRings,
    driftingPetals,
    cursorHalo,
  };
}

function raycastFlowerNodes(raycaster, flowerNodes, controller) {
  if (controller.budProgress < 0.25 || controller.disassemblyProgress > 0.35) {
    return null;
  }

  const worldPt = new THREE.Vector3();
  const ray = raycaster.ray;
  let bestMatch = null;
  let bestScore = Infinity;

  for (const flower of flowerNodes) {
    const centerDist = ray.distanceToPoint(flower.group.position);
    if (centerDist > 2.35) continue;

    // Check flower center first (easy target for pollen burst)
    if (centerDist < 0.34) {
      const camDist = ray.origin.distanceTo(flower.group.position);
      const score = centerDist * 10 + camDist * 0.05;
      if (score < bestScore) {
        bestScore = score;
        bestMatch = {
          flower,
          petalIdx: -1,
          isCenter: true,
          hitWorldPos: flower.group.position.clone(),
        };
      }
    }

    const bloomScale = 0.4 + 0.6 * controller.flowerBloom[flower.index];
    const threshold = 0.38;

    for (let i = 0; i < flower.hitSamples.length; i++) {
      const sample = flower.hitSamples[i];
      worldPt.copy(sample.localPos).multiplyScalar(bloomScale);
      worldPt.applyQuaternion(flower.group.quaternion).add(flower.group.position);

      const d = ray.distanceToPoint(worldPt);
      if (d < threshold) {
        const camDist = ray.origin.distanceTo(worldPt);
        const score = d * 10 + camDist * 0.05;
        if (score < bestScore) {
          bestScore = score;
          bestMatch = {
            flower,
            petalIdx: sample.petalIdx,
            isCenter: sample.radialU < 0.28 || sample.petalIdx < 0,
            hitWorldPos: worldPt.clone(),
          };
        }
      }
    }
  }

  return bestMatch;
}

function handleResize(camera, renderer, composer, bloomPass, bouquet) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  camera.aspect = w / h;
  camera.updateProjectionMatrix();

  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h);

  composer.setPixelRatio(dpr);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);

  bouquet.sharedUniforms.uPixelRatio.value = dpr;
  bouquet.sharedUniforms.uViewScale.value = h / 680;
  bouquet.pollenSystem.material.uniforms.uPixelRatio.value = dpr;
  bouquet.pollenSystem.material.uniforms.uViewScale.value = h / 680;
  bouquet.swirlRibbons.material.uniforms.uPixelRatio.value = dpr;
  bouquet.swirlRibbons.material.uniforms.uViewScale.value = h / 680;
  bouquet.groundRings.material.uniforms.uPixelRatio.value = dpr;
  bouquet.groundRings.material.uniforms.uViewScale.value = h / 680;
  bouquet.driftingPetals.material.uniforms.uPixelRatio.value = dpr;
  bouquet.driftingPetals.material.uniforms.uViewScale.value = h / 680;
  bouquet.cursorHalo.material.uniforms.uPixelRatio.value = dpr;
  bouquet.cursorHalo.material.uniforms.uViewScale.value = h / 680;
}

const LEFT_QUOTE_TEXT =
  'Sometimes the smallest step in the right direction ends up being the biggest step of your life.';

const HIDDEN_QUOTE_TEXT =
  "Never stop growing just because life gets difficult. Even the most beautiful flowers take time to bloom, and even the strongest roots grow through darkness. Be patient with yourself, believe in your journey, and never let temporary struggles make you question your worth. There will be days when you feel lost, moments when everything seems heavy, and times when you forget how special you are. But through every high and low, remember that you don't have to face everything alone. I'll always be by your side, not only in your happiest moments to celebrate your smile, but also at your lowest when you need someone to hold you together. I'll cheer for your success, support your dreams, listen to your silence, and remind you of your strength whenever you forget it. No matter how far life takes you or how difficult the journey becomes, I'll always be here, rooting for you. Keep blooming, keep smiling, and never forget that you are loved, valued, and never alone.";

const HIDDEN_ACCENTS = new Set([
  'growing',
  'bloom,',
  'strongest',
  'patient',
  'worth.',
  'special',
  'side,',
  'smile,',
  'together.',
  'dreams,',
  'strength',
  'rooting',
  'blooming,',
  'smiling,',
  'loved,',
  'valued,',
  'alone.',
]);

const QUOTE_TEXT =
  'I just wanted to take a moment to remind you how incredible you are and how grateful I am to have you in my life. No matter what you’re facing right now or how chaotic things get, never forget how strong, capable, and resilient you truly are. You bring so much warmth, laughter, and positivity into my world, and you deserve every ounce of happiness and success coming your way. Keep pushing forward, trust your journey, and know that I am always in your corner cheering you on—today and always';

const QUOTE_ACCENTS = new Set([
  'incredible',
  'grateful',
  'strong,',
  'capable,',
  'resilient',
  'warmth,',
  'laughter,',
  'positivity',
  'happiness',
  'success',
  'on—today',
  'always',
]);

function setupQuoteAnimation() {
  const leftTextEl = document.getElementById('left-quote-text');
  const butterfliesEl = document.getElementById('left-butterflies');
  const textEl = document.getElementById('quote-text');
  const sparklesEl = document.getElementById('quote-sparkles');
  const hiddenTextEl = document.getElementById('hidden-quote-text');
  const hiddenSparklesEl = document.getElementById('hidden-quote-sparkles');

  const renderLeftWords = () => {
    if (!leftTextEl) return;
    leftTextEl.innerHTML = '';
    const words = LEFT_QUOTE_TEXT.split(' ');
    words.forEach((word, idx) => {
      const span = document.createElement('span');
      span.className = 'quote-word';
      span.textContent = word;
      span.style.animationDelay = `${0.5 + idx * 0.085}s`;
      leftTextEl.appendChild(span);
      if (idx < words.length - 1) {
        leftTextEl.appendChild(document.createTextNode(' '));
      }
    });
  };

  const renderButterflies = () => {
    if (!butterfliesEl) return;
    butterfliesEl.innerHTML = '';
    const specs = [
      { top: '26%', left: '16%', size: 22, rot: -14, flap: 0.48, drift: 6.4, delay: 0.2 },
      { top: '16%', left: '56%', size: 16, rot: 12, flap: 0.42, drift: 7.2, delay: 1.1 },
      { top: '53%', left: '66%', size: 24, rot: -10, flap: 0.56, drift: 6.8, delay: 0.7 },
      { top: '60%', left: '22%', size: 17, rot: 16, flap: 0.46, drift: 7.6, delay: 1.5 },
      { top: '76%', left: '42%', size: 15, rot: -18, flap: 0.44, drift: 6.1, delay: 0.9 },
    ];
    specs.forEach((b, i) => {
      const wrap = document.createElement('div');
      wrap.className = 'butterfly-wrap';
      wrap.style.top = b.top;
      wrap.style.left = b.left;
      wrap.style.width = `${b.size}px`;
      wrap.style.height = `${b.size}px`;
      wrap.style.setProperty('--rot', `${b.rot}deg`);
      wrap.style.setProperty('--flap', `${b.flap}s`);
      wrap.style.setProperty('--driftDur', `${b.drift}s`);
      wrap.style.setProperty('--delay', `${b.delay}s`);
      wrap.style.setProperty('--appear', `${0.8 + i * 0.25}s`);

      const isGold = i % 2 === 1;
      const fillTop = isGold ? '#f7dc96' : '#f1d6ff';
      const fillBot = isGold ? '#c98842' : '#9c62d8';
      wrap.innerHTML = `
        <svg viewBox="0 0 40 40" width="100%" height="100%" fill="none">
          <g class="butterfly-wing-l">
            <path d="M20 20 C13 8, 2 10, 5 20 C7 25, 14 23, 20 20Z" fill="${fillTop}" fill-opacity="0.88"/>
            <path d="M20 21 C14 23, 8 28, 12 33 C16 34, 19 28, 20 21Z" fill="${fillBot}" fill-opacity="0.8"/>
          </g>
          <g class="butterfly-wing-r">
            <path d="M20 20 C27 8, 38 10, 35 20 C33 25, 26 23, 20 20Z" fill="${fillTop}" fill-opacity="0.88"/>
            <path d="M20 21 C26 23, 32 28, 28 33 C24 34, 21 28, 20 21Z" fill="${fillBot}" fill-opacity="0.8"/>
          </g>
          <line x1="20" y1="14" x2="20" y2="28" stroke="#fff6e0" stroke-width="1.3" stroke-linecap="round"/>
        </svg>`;
      butterfliesEl.appendChild(wrap);
    });
  };

  renderLeftWords();
  renderButterflies();

  if (!textEl || !sparklesEl) return renderLeftWords;

  const renderWords = (fast = false) => {
    textEl.innerHTML = '';
    const words = QUOTE_TEXT.split(' ');
    const baseDelay = fast ? 0.06 : 0.65;
    const step = fast ? 0.032 : 0.068;
    words.forEach((word, idx) => {
      const span = document.createElement('span');
      const clean = word.toLowerCase();
      span.className = QUOTE_ACCENTS.has(clean) ? 'quote-word accent' : 'quote-word';
      span.textContent = word;
      span.style.animationDelay = `${baseDelay + idx * step}s`;
      textEl.appendChild(span);
      if (idx < words.length - 1) {
        textEl.appendChild(document.createTextNode(' '));
      }
    });
  };

  const renderHiddenWords = () => {
    if (!hiddenTextEl) return;
    hiddenTextEl.innerHTML = '';
    const words = HIDDEN_QUOTE_TEXT.split(' ');
    words.forEach((word, idx) => {
      const span = document.createElement('span');
      const clean = word.toLowerCase();
      span.className = HIDDEN_ACCENTS.has(clean) ? 'quote-word accent' : 'quote-word';
      span.textContent = word;
      span.style.animationDelay = `${0.55 + idx * 0.042}s`;
      hiddenTextEl.appendChild(span);
      if (idx < words.length - 1) {
        hiddenTextEl.appendChild(document.createTextNode(' '));
      }
    });
  };

  const populateSparkles = (targetEl) => {
    if (!targetEl) return;
    targetEl.innerHTML = '';
    const starPositions = [
      { top: '2%', left: '4%', size: 11, dur: 3.2, delay: 0.2 },
      { top: '-2%', left: '48%', size: 9, dur: 3.8, delay: 1.1 },
      { top: '4%', right: '3%', size: 12, dur: 3.0, delay: 0.6 },
      { top: '34%', left: '-3%', size: 10, dur: 3.6, delay: 1.5 },
      { top: '46%', right: '-2%', size: 11, dur: 3.4, delay: 0.9 },
      { bottom: '18%', left: '2%', size: 9, dur: 4.1, delay: 1.8 },
      { bottom: '-2%', left: '36%', size: 11, dur: 3.3, delay: 0.4 },
      { bottom: '2%', right: '6%', size: 13, dur: 2.9, delay: 1.3 },
    ];
    starPositions.forEach((p, idx) => {
      const star = document.createElement('span');
      star.className = 'sparkle-star';
      star.textContent = idx % 2 === 0 ? '✦' : '✧';
      star.style.fontSize = `${p.size}px`;
      if (p.top !== undefined) star.style.top = p.top;
      if (p.bottom !== undefined) star.style.bottom = p.bottom;
      if (p.left !== undefined) star.style.left = p.left;
      if (p.right !== undefined) star.style.right = p.right;
      star.style.setProperty('--dur', `${p.dur}s`);
      star.style.setProperty('--delay', `${p.delay}s`);
      star.style.setProperty('--dx', `${((idx % 3) - 1) * 4}px`);
      star.style.setProperty('--dy', `${-4 - (idx % 3) * 3}px`);
      targetEl.appendChild(star);
    });

    const sprinkleColors = ['#fae39c', '#e2ace2', '#d86fdc', '#efe7f7'];
    for (let i = 0; i < 18; i++) {
      const dot = document.createElement('span');
      dot.className = 'sparkle-dot';
      const sz = 2 + (i % 3) * 1.3;
      const col = sprinkleColors[i % sprinkleColors.length];
      dot.style.width = `${sz}px`;
      dot.style.height = `${sz}px`;
      dot.style.background = col;
      dot.style.boxShadow = `0 0 ${sz * 3}px ${col}`;

      const edge = i % 4;
      const pct = ((i * 29) % 94) + 3;
      if (edge === 0) {
        dot.style.top = `${-4 + (i % 3) * 4}px`;
        dot.style.left = `${pct}%`;
      } else if (edge === 1) {
        dot.style.bottom = `${-4 + (i % 3) * 4}px`;
        dot.style.left = `${pct}%`;
      } else if (edge === 2) {
        dot.style.left = `${-4 + (i % 3) * 3}px`;
        dot.style.top = `${pct}%`;
      } else {
        dot.style.right = `${-4 + (i % 3) * 3}px`;
        dot.style.top = `${pct}%`;
      }

      dot.style.setProperty('--dur', `${3.2 + (i % 4) * 0.7}s`);
      dot.style.setProperty('--delay', `${(i * 0.31) % 3.0}s`);
      dot.style.setProperty('--dx', `${((i % 5) - 2) * 3}px`);
      targetEl.appendChild(dot);
    }
  };

  renderWords();
  populateSparkles(sparklesEl);
  populateSparkles(hiddenSparklesEl);

  return {
    replaySideQuotes: () => {
      renderLeftWords();
      renderWords();
    },
    replayRightQuote: () => {
      renderWords(true);
    },
    revealHiddenQuote: () => {
      renderHiddenWords();
    },
  };
}

function main() {
  const quoteControls = setupQuoteAnimation();
  const densityScale = getDensityScale();
  const scene = initScene();
  const renderer = initRenderer();
  const camera = initCamera();
  const { composer, bloomPass } = initPostProcessing(renderer, scene, camera);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.05;
  controls.minDistance = 5;
  controls.maxDistance = 20;
  controls.target.set(getFrameOffsetX(), 0.05, 0);
  controls.update();

  const bouquet = buildBouquet(scene, densityScale);
  const controller = new AnimationController();
  controller.startGrowthSequence();

  // Subtle UI buttons
  const replayBtn = document.getElementById('btn-replay');
  const scatterBtn = document.getElementById('btn-scatter');
  const scatterLabel = document.getElementById('btn-scatter-label');
  const hiddenPromptBtn = document.getElementById('btn-hidden-msg');
  const mobileStarBtn = document.getElementById('btn-mobile-star');
  const mobileStarLabel = document.getElementById('mobile-star-label');
  const quoteCornerEl = document.getElementById('quote-corner');

  if (mobileStarBtn) {
    const toggleMobileQuote = () => {
      const open = document.body.classList.toggle('mobile-quote-open');
      mobileStarBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (mobileStarLabel) {
        mobileStarLabel.textContent = open ? 'Close' : 'Click me';
      }
      if (open) {
        quoteControls.replayRightQuote();
      }
    };
    mobileStarBtn.addEventListener('click', toggleMobileQuote);
    if (quoteCornerEl) {
      quoteCornerEl.addEventListener('click', () => {
        if (window.innerWidth <= 960 && document.body.classList.contains('mobile-quote-open')) {
          toggleMobileQuote();
        }
      });
    }
  }

  const syncButtons = () => {
    const isDisassembled = controller.state === ANIM_STATES.PARTICLE_DISASSEMBLY;
    document.body.classList.toggle('is-disassembled', isDisassembled);
    if (isDisassembled) {
      document.body.classList.remove('mobile-quote-open');
      if (mobileStarBtn) mobileStarBtn.setAttribute('aria-expanded', 'false');
      if (mobileStarLabel) mobileStarLabel.textContent = 'Click me';
    } else {
      document.body.classList.remove('is-hidden-revealed');
    }
    if (!scatterLabel) return;
    scatterLabel.textContent = isDisassembled ? 'Assemble' : 'Disassemble';
  };
  controller.onStateChange = syncButtons;
  syncButtons();

  if (hiddenPromptBtn) {
    hiddenPromptBtn.addEventListener('click', () => {
      if (controller.state !== ANIM_STATES.PARTICLE_DISASSEMBLY) return;
      document.body.classList.add('is-hidden-revealed');
      quoteControls.revealHiddenQuote();
    });
  }

  if (replayBtn) {
    replayBtn.addEventListener('click', () => {
      bouquet.flowerNodes.forEach((f) => {
        f.following = false;
        f.targetPos.copy(f.anchor);
      });
      controls.enabled = true;
      controller.startGrowthSequence();
      quoteControls.replaySideQuotes();
    });
  }

  if (scatterBtn) {
    scatterBtn.addEventListener('click', () => {
      if (controller.state === ANIM_STATES.PARTICLE_DISASSEMBLY) {
        controller.triggerAssembly();
      } else {
        bouquet.flowerNodes.forEach((f) => {
          f.following = false;
          f.targetPos.copy(f.anchor);
        });
        controls.enabled = true;
        controller.triggerDisassembly();
      }
    });
  }

  // Expose non-intrusive debug/state handle
  window.__garden = { controller, bouquet };

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const hitPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.2);
  const hitPoint = new THREE.Vector3();
  const lastTrailPoint = new THREE.Vector3(999, 999, 0);
  let mouseTargetActive = 0;

  let activeDragFlower = null;
  let pointerDownPos = { x: 0, y: 0 };
  let pointerDownTime = 0;
  let lastTapTime = 0;
  let lastTapFlowerId = null;

  const updatePointerNdc = (clientX, clientY) => {
    pointer.x = (clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(clientY / window.innerHeight) * 2 + 1;
  };

  const clampTargetForFlower = (flower, worldTarget) => {
    const offset = worldTarget.clone().sub(flower.anchor);
    const maxRadius = 2.45;
    if (offset.length() > maxRadius) {
      offset.setLength(maxRadius);
    }
    return flower.anchor.clone().add(offset);
  };

  const releaseAllFlowers = () => {
    for (const f of bouquet.flowerNodes) {
      f.following = false;
      f.targetPos.copy(f.anchor);
    }
    activeDragFlower = null;
    controls.enabled = true;
  };

  const domEl = renderer.domElement;

  domEl.addEventListener('pointerdown', (e) => {
    updatePointerNdc(e.clientX, e.clientY);
    raycaster.setFromCamera(pointer, camera);

    if (raycaster.ray.intersectPlane(hitPlane, hitPoint)) {
      bouquet.sharedUniforms.uMouse.value.copy(hitPoint);
      mouseTargetActive = 1.0;
    }

    const match = raycastFlowerNodes(raycaster, bouquet.flowerNodes, controller);
    const now = performance.now();

    if (match) {
      const { flower, isCenter, hitWorldPos } = match;
      pointerDownPos = { x: e.clientX, y: e.clientY };
      pointerDownTime = now;

      // Double-click / double-tap triggers independent bloom or close
      if (lastTapFlowerId === flower.id && now - lastTapTime < 340) {
        releaseAllFlowers();
        controller.toggleFlowerBloom(flower.index);
        bouquet.pollenSystem.emitBurst(flower.group.position, 22);
        lastTapTime = 0;
        lastTapFlowerId = null;
        return;
      }

      lastTapTime = now;
      lastTapFlowerId = flower.id;

      // Release pollen when clicking flower (stronger burst from flower center)
      bouquet.pollenSystem.emitBurst(
        isCenter ? flower.group.position : hitWorldPos,
        isCenter ? 34 : 14
      );

      // Toggle click-to-follow if clicking the already-following flower
      if (flower.following) {
        flower.following = false;
        flower.targetPos.copy(flower.anchor);
        activeDragFlower = null;
        controls.enabled = true;
        return;
      }

      // Select this individual flower to follow cursor/touch
      releaseAllFlowers();
      flower.following = true;
      activeDragFlower = flower;
      controls.enabled = false;

      if (raycaster.ray.intersectPlane(hitPlane, hitPoint)) {
        flower.targetPos.copy(clampTargetForFlower(flower, hitPoint));
      }
    } else {
      // Empty space click releases all selected flowers
      releaseAllFlowers();
    }
  });

  window.addEventListener('pointermove', (e) => {
    updatePointerNdc(e.clientX, e.clientY);
    raycaster.setFromCamera(pointer, camera);

    if (raycaster.ray.intersectPlane(hitPlane, hitPoint)) {
      bouquet.sharedUniforms.uMouse.value.copy(hitPoint);
      mouseTargetActive = 1.0;

      // Pretty multi-toned cursor particle stream
      if (hitPoint.distanceTo(lastTrailPoint) > 0.04) {
        bouquet.pollenSystem.emitTrail(hitPoint, 4);
        lastTrailPoint.copy(hitPoint);
      }

      // Move following flower smoothly toward cursor within reasonable bounds
      for (const f of bouquet.flowerNodes) {
        if (f.following) {
          f.targetPos.copy(clampTargetForFlower(f, hitPoint));
        }
      }
    }

    // Hover detection for petal highlight & soft flower glow
    if (!activeDragFlower) {
      const hoverMatch = raycastFlowerNodes(raycaster, bouquet.flowerNodes, controller);
      for (const f of bouquet.flowerNodes) {
        if (hoverMatch && hoverMatch.flower === f) {
          f.hoverTarget = 1.0;
          f.hoveredPetal = hoverMatch.petalIdx;
        } else {
          f.hoverTarget = 0.0;
          f.hoveredPetal = -1;
        }
      }
      domEl.style.cursor = hoverMatch ? 'pointer' : 'default';
    }
  });

  window.addEventListener('pointerup', (e) => {
    if (!activeDragFlower) return;
    const dx = e.clientX - pointerDownPos.x;
    const dy = e.clientY - pointerDownPos.y;
    const distMoved = Math.hypot(dx, dy);
    const heldMs = performance.now() - pointerDownTime;

    // If user dragged or used touch, releasing stops following and returns smoothly.
    // If it was a quick desktop click (<10px, <240ms), keep following until next click.
    if (e.pointerType === 'touch' || distMoved > 12 || heldMs > 240) {
      activeDragFlower.following = false;
      activeDragFlower.targetPos.copy(activeDragFlower.anchor);
      controls.enabled = true;
    }
    activeDragFlower = null;
  });

  window.addEventListener('pointerleave', () => {
    mouseTargetActive = 0.0;
    for (const f of bouquet.flowerNodes) {
      f.hoverTarget = 0.0;
      f.hoveredPetal = -1;
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'r' || e.key === 'R') {
      releaseAllFlowers();
      controller.startGrowthSequence();
      quoteControls.replaySideQuotes();
    } else if (e.key === ' ' || e.key === 'd' || e.key === 'D') {
      e.preventDefault();
      if (controller.state === ANIM_STATES.PARTICLE_DISASSEMBLY) {
        controller.triggerAssembly();
      } else {
        releaseAllFlowers();
        controller.triggerDisassembly();
      }
    } else if (e.key === 'a' || e.key === 'A') {
      controller.triggerAssembly();
    } else if (e.key === 'b' || e.key === 'B') {
      const anyOpen = controller.flowerBloomTarget.some((v) => v > 0.5);
      for (let i = 0; i < 3; i++) {
        controller.setFlowerBloom(i, !anyOpen);
      }
    }
  });

  window.addEventListener('resize', () => {
    handleResize(camera, renderer, composer, bloomPass, bouquet);
  });

  const clock = new THREE.Clock();
  const offsetVecs = [
    bouquet.sharedUniforms.uFlowerOffset0.value,
    bouquet.sharedUniforms.uFlowerOffset1.value,
    bouquet.sharedUniforms.uFlowerOffset2.value,
  ];
  const identityQuat = new THREE.Quaternion();
  const cursorLookTarget = new THREE.Vector3();
  const desiredDir = new THREE.Vector3();
  const fullLookQuat = new THREE.Quaternion();
  const targetLookQuat = new THREE.Quaternion();
  const invFlowerQuat = new THREE.Quaternion();
  const desiredLocalDir = new THREE.Vector3();
  const stamenFullQuat = new THREE.Quaternion();
  const targetStamenQuat = new THREE.Quaternion();

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;

    controller.update(dt);

    const su = bouquet.sharedUniforms;
    su.uTime.value = elapsed;
    su.uRootProgress.value = controller.rootProgress;
    su.uStemProgress.value = controller.stemProgress;
    su.uLeafProgress.value = controller.leafProgress;
    su.uBudProgress.value = controller.budProgress;
    su.uCrossLineProgress.value = controller.crossLineProgress;
    su.uAssembly.value = controller.assemblyProgress;
    su.uDisassembly.value = controller.disassemblyProgress;
    su.uMouseActive.value = THREE.MathUtils.lerp(su.uMouseActive.value, mouseTargetActive, 0.1);

    // Cursor-following light halo
    bouquet.cursorHalo.point.position.lerp(su.uMouse.value, 0.25);
    bouquet.cursorHalo.point.position.z = 0.65;
    bouquet.cursorHalo.material.uniforms.uAlpha.value = su.uMouseActive.value * 0.65;

    cursorLookTarget.set(su.uMouse.value.x, su.uMouse.value.y, 2.5);

    // Independent spring physics, cursor-facing rotation & shader uniforms per flower
    const stiffness = 62.0;
    const damping = 11.5;

    for (let i = 0; i < bouquet.flowerNodes.length; i++) {
      const flower = bouquet.flowerNodes[i];
      const goal = flower.following ? flower.targetPos : flower.anchor;

      const forceX = (goal.x - flower.springPos.x) * stiffness - flower.springVel.x * damping;
      const forceY = (goal.y - flower.springPos.y) * stiffness - flower.springVel.y * damping;
      const forceZ = (goal.z - flower.springPos.z) * stiffness - flower.springVel.z * damping;

      flower.springVel.x += forceX * dt;
      flower.springVel.y += forceY * dt;
      flower.springVel.z += forceZ * dt;

      flower.springPos.x += flower.springVel.x * dt;
      flower.springPos.y += flower.springVel.y * dt;
      flower.springPos.z += flower.springVel.z * dt;

      flower.group.position.copy(flower.springPos);

      // Keep corresponding branch stem attached and bent
      offsetVecs[i].subVectors(flower.springPos, flower.anchor);

      // Turn flower face smoothly toward cursor while preserving original 3/4 bouquet composition
      if (su.uMouseActive.value > 0.01) {
        desiredDir.subVectors(cursorLookTarget, flower.springPos).normalize();
        fullLookQuat.setFromUnitVectors(flower.forward, desiredDir);
        const turnWeight = flower.following
          ? 0.42
          : flower.hoverTarget > 0.5
          ? 0.28
          : 0.18;
        targetLookQuat
          .copy(identityQuat)
          .slerp(fullLookQuat, turnWeight * su.uMouseActive.value);
      } else {
        targetLookQuat.copy(identityQuat);
      }
      flower.currentLookQuat.slerp(targetLookQuat, 1 - Math.exp(-7.5 * dt));
      flower.group.quaternion.copy(flower.currentLookQuat);

      // Steer stamens smoothly toward where the flower is facing/moving (never stuck fixed)
      if (su.uMouseActive.value > 0.01) {
        invFlowerQuat.copy(flower.currentLookQuat).invert();
        desiredLocalDir
          .subVectors(cursorLookTarget, flower.springPos)
          .normalize()
          .applyQuaternion(invFlowerQuat);
        stamenFullQuat.setFromUnitVectors(flower.stamenDirLocal, desiredLocalDir);
        const stamenSteer = flower.following ? 0.55 : 0.4;
        targetStamenQuat
          .copy(identityQuat)
          .slerp(stamenFullQuat, stamenSteer * su.uMouseActive.value);
      } else {
        targetStamenQuat.copy(identityQuat);
      }
      flower.currentStamenQuat.slerp(targetStamenQuat, 1 - Math.exp(-7.0 * dt));
      flower.localUniforms.uStamenQuat.value.set(
        flower.currentStamenQuat.x,
        flower.currentStamenQuat.y,
        flower.currentStamenQuat.z,
        flower.currentStamenQuat.w
      );
      flower.activeStamenWorldDir
        .copy(flower.stamenDirLocal)
        .applyQuaternion(flower.currentStamenQuat)
        .applyQuaternion(flower.currentLookQuat)
        .normalize();

      // Sync per-flower shader uniforms
      flower.localUniforms.uBloom.value = controller.flowerBloom[i];
      flower.localUniforms.uHoverGlow.value = THREE.MathUtils.lerp(
        flower.localUniforms.uHoverGlow.value,
        flower.hoverTarget,
        0.14
      );
      flower.localUniforms.uHoveredPetal.value = flower.hoveredPetal;
      flower.localUniforms.uSelectedGlow.value = THREE.MathUtils.lerp(
        flower.localUniforms.uSelectedGlow.value,
        flower.following ? 1.0 : 0.0,
        0.14
      );
    }

    bouquet.pollenSystem.update(
      dt,
      elapsed,
      controller.pollenVisibility,
      controller.flowerBloom,
      su.uMouse.value,
      su.uMouseActive.value
    );

    const auraVis =
      THREE.MathUtils.smoothstep(controller.budProgress, 0.15, 1.0) *
      controller.assemblyProgress *
      (1 - controller.disassemblyProgress);

    bouquet.swirlRibbons.material.uniforms.uTime.value = elapsed;
    bouquet.swirlRibbons.material.uniforms.uVisibility.value = auraVis;

    bouquet.groundRings.material.uniforms.uTime.value = elapsed;
    bouquet.groundRings.material.uniforms.uGrowth.value = controller.rootProgress;
    bouquet.groundRings.material.uniforms.uVisibility.value =
      controller.assemblyProgress * (1 - controller.disassemblyProgress);

    bouquet.driftingPetals.update(dt, elapsed, controller.pollenVisibility * auraVis);

    controls.update();
    composer.render();
  }

  animate();
}

main();
