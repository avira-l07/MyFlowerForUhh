export const ANIM_STATES = Object.freeze({
  DORMANT: 'DORMANT',
  ROOT_GROWTH: 'ROOT_GROWTH',
  STEM_GROWTH: 'STEM_GROWTH',
  LEAF_GROWTH: 'LEAF_GROWTH',
  BUD_FORMATION: 'BUD_FORMATION',
  BLOOMING: 'BLOOMING',
  FULL_BLOOM: 'FULL_BLOOM',
  PARTICLE_ASSEMBLY: 'PARTICLE_ASSEMBLY',
  PARTICLE_DISASSEMBLY: 'PARTICLE_DISASSEMBLY',
});

function easeInOutCubic(t) {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutCubic(t) {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Clean state controller driving procedural growth, blooming, assembly, and disassembly
 * without conflicting with cursor interaction or wind animation.
 */
export class AnimationController {
  constructor() {
    this.state = ANIM_STATES.DORMANT;
    this.stateTime = 0;
    this.growthElapsed = 0;

    // Normalized progress values consumed by shaders & groups
    this.rootProgress = 0;
    this.stemProgress = 0;
    this.leafProgress = 0;
    this.budProgress = 0;
    this.pollenVisibility = 0;
    this.crossLineProgress = 0;
    this.assemblyProgress = 1; // 1 = assembled, 0 = scattered
    this.disassemblyProgress = 0; // 0 = intact, 1 = disassembled

    // Per-flower bloom targets (0 = closed bud, 1 = fully open)
    this.flowerBloom = [0, 0, 0];
    this.flowerBloomTarget = [0, 0, 0];
    this.flowerBloomVel = [0, 0, 0];
    this.flowerAutoBloom = [true, true, true];

    // Continuous slow organic growth sequence (~9.6s total, zero pauses between stages)
    this.durations = {
      dormant: 0.05,
      rootEnd: 2.3,
      stemEnd: 4.8,
      leafEnd: 6.0,
      budEnd: 6.8,
      bloomEnd: 9.6,
      assembly: 3.0,
      disassembly: 3.2,
    };

    this.onStateChange = null;
  }

  setState(nextState) {
    if (this.state === nextState) return;
    this.state = nextState;
    this.stateTime = 0;
    if (typeof this.onStateChange === 'function') {
      this.onStateChange(nextState);
    }
  }

  startGrowthSequence() {
    this.growthElapsed = 0;
    this.rootProgress = 0;
    this.stemProgress = 0;
    this.leafProgress = 0;
    this.budProgress = 0;
    this.pollenVisibility = 0;
    this.crossLineProgress = 0;
    this.assemblyProgress = 1;
    this.disassemblyProgress = 0;
    for (let i = 0; i < 3; i++) {
      this.flowerBloom[i] = 0;
      this.flowerBloomTarget[i] = 0;
      this.flowerBloomVel[i] = 0;
      this.flowerAutoBloom[i] = true;
    }
    this.setState(ANIM_STATES.DORMANT);
  }

  triggerDisassembly() {
    if (this.state === ANIM_STATES.PARTICLE_DISASSEMBLY) return;
    this.disassemblyProgress = 0;
    this.setState(ANIM_STATES.PARTICLE_DISASSEMBLY);
  }

  triggerAssembly() {
    this.rootProgress = 1;
    this.stemProgress = 1;
    this.leafProgress = 1;
    this.budProgress = 1;
    this.crossLineProgress = 1;
    this.pollenVisibility = 1;
    for (let i = 0; i < 3; i++) {
      this.flowerBloomTarget[i] = 1;
    }
    this.disassemblyProgress = 0;
    this.assemblyProgress = 0;
    this.setState(ANIM_STATES.PARTICLE_ASSEMBLY);
  }

  toggleFlowerBloom(index) {
    if (index < 0 || index > 2) return;
    this.flowerAutoBloom[index] = false;
    this.flowerBloomTarget[index] = this.flowerBloomTarget[index] > 0.5 ? 0.0 : 1.0;
  }

  setFlowerBloom(index, open) {
    if (index < 0 || index > 2) return;
    this.flowerAutoBloom[index] = false;
    this.flowerBloomTarget[index] = open ? 1.0 : 0.0;
  }

  skipToFullBloom() {
    this.growthElapsed = this.durations.bloomEnd;
    this.rootProgress = 1;
    this.stemProgress = 1;
    this.leafProgress = 1;
    this.budProgress = 1;
    this.pollenVisibility = 1;
    this.crossLineProgress = 1;
    this.assemblyProgress = 1;
    this.disassemblyProgress = 0;
    for (let i = 0; i < 3; i++) {
      this.flowerBloom[i] = 1;
      this.flowerBloomTarget[i] = 1;
      this.flowerBloomVel[i] = 0;
    }
    this.setState(ANIM_STATES.FULL_BLOOM);
  }

  update(dt) {
    const safeDt = Math.min(dt, 0.05);
    this.stateTime += safeDt;

    if (
      this.state === ANIM_STATES.DORMANT ||
      this.state === ANIM_STATES.ROOT_GROWTH ||
      this.state === ANIM_STATES.STEM_GROWTH ||
      this.state === ANIM_STATES.LEAF_GROWTH ||
      this.state === ANIM_STATES.BUD_FORMATION ||
      this.state === ANIM_STATES.BLOOMING
    ) {
      this.growthElapsed += safeDt;
      const g = this.growthElapsed;
      const d = this.durations;

      if (g < d.dormant) {
        this.setState(ANIM_STATES.DORMANT);
      } else if (g < d.rootEnd) {
        this.setState(ANIM_STATES.ROOT_GROWTH);
      } else if (g < d.stemEnd) {
        this.setState(ANIM_STATES.STEM_GROWTH);
      } else if (g < d.leafEnd) {
        this.setState(ANIM_STATES.LEAF_GROWTH);
      } else if (g < d.budEnd) {
        this.setState(ANIM_STATES.BUD_FORMATION);
      } else if (g < d.bloomEnd) {
        this.setState(ANIM_STATES.BLOOMING);
      } else {
        this.setState(ANIM_STATES.FULL_BLOOM);
      }

      // Continuous overlapping curves (blended linear + soft ease so growth never stalls)
      const contEase = (t) => {
        const x = Math.max(0, Math.min(1, t));
        return x * 0.35 + easeInOutCubic(x) * 0.65;
      };

      this.rootProgress = contEase(g / 2.6);
      this.stemProgress = contEase((g - 0.7) / 4.2);
      this.leafProgress = contEase((g - 2.2) / 3.4);
      this.budProgress = contEase((g - 3.6) / 2.7);
      this.crossLineProgress = smoothstep(4.5, 8.8, g);
      this.pollenVisibility = smoothstep(5.6, 9.4, g);

      // Staggered continuous blooming starting right as buds swell
      const bloomStaggers = [0.0, 0.45, 0.85];
      for (let i = 0; i < 3; i++) {
        if (this.flowerAutoBloom[i]) {
          const start = 5.1 + bloomStaggers[i];
          const localT = (g - start) / (9.6 - start);
          this.flowerBloomTarget[i] = easeInOutCubic(localT);
        }
      }
    } else if (this.state === ANIM_STATES.PARTICLE_DISASSEMBLY) {
      this.disassemblyProgress = easeInOutCubic(this.stateTime / this.durations.disassembly);
      this.pollenVisibility = 1.0 - smoothstep(0.0, 0.55, this.disassemblyProgress);
    } else if (this.state === ANIM_STATES.PARTICLE_ASSEMBLY) {
      this.assemblyProgress = easeOutCubic(this.stateTime / this.durations.assembly);
      this.pollenVisibility = smoothstep(0.55, 1.0, this.assemblyProgress);
      if (this.stateTime >= this.durations.assembly) {
        this.assemblyProgress = 1.0;
        this.setState(ANIM_STATES.FULL_BLOOM);
      }
    } else if (this.state === ANIM_STATES.FULL_BLOOM) {
      this.rootProgress = 1;
      this.stemProgress = 1;
      this.leafProgress = 1;
      this.budProgress = 1;
      this.crossLineProgress = 1;
      this.pollenVisibility = 1;
      this.assemblyProgress = 1;
      this.disassemblyProgress = 0;
    }

    // Smoothly spring-damp flower bloom values (allows independent manual bloom/close anytime)
    const stiffness = 26.0;
    const damping = 8.5;
    for (let i = 0; i < 3; i++) {
      const target = this.flowerBloomTarget[i];
      const force = (target - this.flowerBloom[i]) * stiffness - this.flowerBloomVel[i] * damping;
      this.flowerBloomVel[i] += force * safeDt;
      this.flowerBloom[i] = Math.max(0, Math.min(1, this.flowerBloom[i] + this.flowerBloomVel[i] * safeDt));
    }
  }
}
