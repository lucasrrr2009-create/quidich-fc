import * as THREE from 'three';
import { RiderEntity, TAIL_STYLES, TailStyleId } from './types';

interface ParticlePool {
  max: number;
  cursor: number;
  positions: Float32Array;
  velocities: Float32Array;
  ages: Float32Array;
  maxLives: Float32Array;
  sizes: Float32Array;
  alphas: Float32Array;
  seeds: Float32Array;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  points: THREE.Points;
}

/**
 * Pooled GPU particle system for broom weather trails & custom broom tail FX:
 * - Glistening water-droplet splashes when flying/banking/sprinting/barrel-rolling in rain or over wet pitch
 * - Swirling frost / snow-dust wake particles during snow
 * - Custom elemental broom tail particles (emerald gale, ember sparks, frost crystals, starlight dust, wind motes)
 */
export class BroomWeatherFX {
  private waterPool: ParticlePool;
  private frostPool: ParticlePool;
  private tailPool: ParticlePool;
  private waterEmitAcc = 0;
  private frostEmitAcc = 0;
  private tailEmitAcc = 0;
  private activeTailStyle: TailStyleId = 'classic';

  // Scratch vectors to avoid per-frame allocations
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpOrigin = new THREE.Vector3();
  private readonly tmpVel = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const waterTex = this.createDropletTexture();
    const frostTex = this.createFrostTexture();

    this.waterPool = this.createPool(
      280,
      waterTex,
      new THREE.Color(0xc8eeff),
      THREE.NormalBlending
    );
    this.frostPool = this.createPool(
      200,
      frostTex,
      new THREE.Color(0xeaf6ff),
      THREE.AdditiveBlending
    );
    this.tailPool = this.createPool(
      180,
      frostTex,
      new THREE.Color(TAIL_STYLES.classic.particleColor),
      THREE.AdditiveBlending
    );

    scene.add(this.waterPool.points);
    scene.add(this.frostPool.points);
    scene.add(this.tailPool.points);
  }

  public setTailStyle(tailId: TailStyleId): void {
    this.activeTailStyle = tailId;
    const cfg = TAIL_STYLES[tailId] || TAIL_STYLES.classic;
    (this.tailPool.material.uniforms.uColor.value as THREE.Color).setHex(cfg.particleColor);
  }

  private createDropletTexture(): THREE.CanvasTexture {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size * 0.5;
    const cy = size * 0.5;

    // Translucent cyan-white glistening water droplet with bright specular core
    const grad = ctx.createRadialGradient(cx - 5, cy - 6, 2, cx, cy, size * 0.46);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.98)');
    grad.addColorStop(0.32, 'rgba(215, 244, 255, 0.85)');
    grad.addColorStop(0.68, 'rgba(130, 205, 245, 0.42)');
    grad.addColorStop(1.0, 'rgba(110, 190, 240, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.46, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createFrostTexture(): THREE.CanvasTexture {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size * 0.5;
    const cy = size * 0.5;

    // Soft powdery snow-dust & crystalline frost glow
    const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, size * 0.48);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.92)');
    grad.addColorStop(0.4, 'rgba(220, 242, 255, 0.55)');
    grad.addColorStop(0.75, 'rgba(185, 225, 255, 0.16)');
    grad.addColorStop(1.0, 'rgba(185, 225, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createPool(
    max: number,
    map: THREE.CanvasTexture,
    color: THREE.Color,
    blending: THREE.Blending
  ): ParticlePool {
    const positions = new Float32Array(max * 3);
    const velocities = new Float32Array(max * 3);
    const ages = new Float32Array(max);
    const maxLives = new Float32Array(max);
    const sizes = new Float32Array(max);
    const alphas = new Float32Array(max);
    const seeds = new Float32Array(max);

    for (let i = 0; i < max; i++) {
      ages[i] = 99;
      maxLives[i] = 1;
      alphas[i] = 0;
      sizes[i] = 1;
      seeds[i] = Math.random() * 100;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending,
      uniforms: {
        uMap: { value: map },
        uColor: { value: color },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPos;
          float dist = max(1.5, -mvPos.z);
          gl_PointSize = clamp((aSize * 210.0 * uPixelRatio) / dist, 1.5, 42.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float alpha = tex.a * vAlpha;
          if (alpha <= 0.005) discard;
          gl_FragColor = vec4(uColor * tex.rgb, alpha);
        }
      `,
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;

    return {
      max,
      cursor: 0,
      positions,
      velocities,
      ages,
      maxLives,
      sizes,
      alphas,
      seeds,
      geometry,
      material,
      points,
    };
  }

  private spawn(
    pool: ParticlePool,
    origin: THREE.Vector3,
    vel: THREE.Vector3,
    life: number,
    size: number
  ): void {
    const idx = pool.cursor;
    pool.cursor = (pool.cursor + 1) % pool.max;

    pool.positions[idx * 3] = origin.x;
    pool.positions[idx * 3 + 1] = origin.y;
    pool.positions[idx * 3 + 2] = origin.z;

    pool.velocities[idx * 3] = vel.x;
    pool.velocities[idx * 3 + 1] = vel.y;
    pool.velocities[idx * 3 + 2] = vel.z;

    pool.ages[idx] = 0;
    pool.maxLives[idx] = life;
    pool.sizes[idx] = size;
    pool.alphas[idx] = 0.9;
  }

  public clear(): void {
    for (const pool of [this.waterPool, this.frostPool, this.tailPool]) {
      for (let i = 0; i < pool.max; i++) {
        pool.ages[i] = 99;
        pool.alphas[i] = 0;
      }
      (pool.geometry.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    }
    this.waterEmitAcc = 0;
    this.frostEmitAcc = 0;
    this.tailEmitAcc = 0;
  }

  public update(
    dt: number,
    elapsed: number,
    riders: RiderEntity[],
    activeRider: RiderEntity | null,
    wetness: number,
    snowWeight: number,
    isActiveFlight: boolean
  ): void {
    // 1. Emit new particles from riders when in active flight
    if (isActiveFlight && activeRider) {
      if (wetness > 0.12) {
        this.emitWaterSplashes(dt, riders, activeRider, wetness);
      }
      if (snowWeight > 0.12) {
        this.emitFrostWake(dt, riders, activeRider, snowWeight);
      }
      this.emitCustomTailFX(dt, activeRider);
    }

    // 2. Step water droplet physics (gravity + mild air drag + pitch bounce)
    this.stepPool(this.waterPool, dt, elapsed, 25.0, 1.35, 0.0, true);

    // 3. Step frost/snow-dust physics (gentle gravity + swirling vortex drift)
    this.stepPool(this.frostPool, dt, elapsed, 3.2, 1.85, 3.4, false);

    // 4. Step custom broom tail elemental particles
    const tailGravity = this.activeTailStyle === 'ember' ? -3.6 : this.activeTailStyle === 'frost' ? 2.4 : 0.4;
    const tailSwirl = this.activeTailStyle === 'emerald' ? 5.2 : this.activeTailStyle === 'starlight' ? 4.4 : 2.6;
    this.stepPool(this.tailPool, dt, elapsed, tailGravity, 1.5, tailSwirl, false);
  }

  private emitCustomTailFX(dt: number, activeRider: RiderEntity): void {
    if (!activeRider.mesh.visible) return;
    const speed = activeRider.velocity.length();
    const isFancy = this.activeTailStyle !== 'classic';
    if (speed < (isFancy ? 4 : 16)) return;

    const cp = Math.cos(activeRider.pitch);
    this.tmpFwd.set(-Math.sin(activeRider.yaw) * cp, Math.sin(activeRider.pitch), -Math.cos(activeRider.yaw) * cp).normalize();
    this.tmpRight.crossVectors(this.tmpFwd, this.tmpUp).normalize();

    const banking = Math.abs(activeRider.roll);
    const isRolling = activeRider.dodgeTimer > 0;
    const baseRate = isFancy ? 28 + speed * 1.35 : speed * 0.55;
    const sprintBoost = activeRider.sprinting ? (isFancy ? 36 : 18) : 0;
    const turnBoost = banking > 0.22 ? banking * (isFancy ? 42 : 24) : 0;
    const rollBoost = isRolling ? (isFancy ? 56 : 36) : 0;
    this.tailEmitAcc += (baseRate + sprintBoost + turnBoost + rollBoost) * dt;
    const count = Math.min(14, Math.floor(this.tailEmitAcc));
    if (count <= 0) return;
    this.tailEmitAcc -= count;

    for (let i = 0; i < count; i++) {
      this.tmpOrigin
        .copy(activeRider.position)
        .addScaledVector(this.tmpFwd, -1.9 + (Math.random() - 0.5) * 0.5)
        .addScaledVector(this.tmpRight, (Math.random() - 0.5) * 0.65);
      this.tmpOrigin.y += -0.32 + (Math.random() - 0.5) * 0.45;

      this.tmpVel
        .copy(this.tmpFwd)
        .multiplyScalar(-speed * 0.16 - 2.0)
        .addScaledVector(this.tmpRight, (Math.random() - 0.5) * 4.2)
        .addScaledVector(this.tmpUp, (Math.random() - 0.5) * 3.4);

      this.spawn(
        this.tailPool,
        this.tmpOrigin,
        this.tmpVel,
        isFancy ? 0.52 + Math.random() * 0.42 : 0.35 + Math.random() * 0.25,
        isFancy ? 0.72 + Math.random() * 0.68 : 0.48 + Math.random() * 0.35
      );
    }
  }

  private emitWaterSplashes(
    dt: number,
    riders: RiderEntity[],
    activeRider: RiderEntity,
    wetness: number
  ): void {
    for (const r of riders) {
      if (!r.mesh.visible) continue;
      const isPlayer = r.id === activeRider.id;
      if (!isPlayer && r.position.distanceToSquared(activeRider.position) > 50 * 50) continue;

      const speed = r.velocity.length();
      const banking = Math.abs(r.roll);
      const isBarrelRolling = r.dodgeTimer > 0;
      const lowAltBoost = r.position.y < 15 ? THREE.MathUtils.clamp((15 - r.position.y) / 11, 0, 1) : 0;

      if (speed < 6 && !isBarrelRolling && lowAltBoost < 0.2) continue;

      // Compute rider forward and right vectors
      const cp = Math.cos(r.pitch);
      this.tmpFwd.set(-Math.sin(r.yaw) * cp, Math.sin(r.pitch), -Math.cos(r.yaw) * cp).normalize();
      this.tmpRight.crossVectors(this.tmpFwd, this.tmpUp).normalize();

      // Calculate emission rate based on speed, banking, sprint, barrel roll, and wet-pitch proximity
      let rate = (Math.max(0, speed - 5) * 1.9 + banking * 55 + (r.sprinting ? 36 : 0)) * wetness;
      if (isBarrelRolling) rate += 115 * wetness;
      if (lowAltBoost > 0) rate += lowAltBoost * 125 * wetness;
      if (!isPlayer) rate *= 0.28; // keep mobile/tablet performance silky smooth

      this.waterEmitAcc += rate * dt;
      const count = Math.min(isPlayer ? 16 : 4, Math.floor(this.waterEmitAcc));
      if (count <= 0) continue;
      this.waterEmitAcc -= count;

      for (let i = 0; i < count; i++) {
        // Spawn either from broom tail bristles or around rider/wet pitch spray
        const fromGroundSpray = lowAltBoost > 0.25 && Math.random() < lowAltBoost * 0.55;
        if (fromGroundSpray) {
          this.tmpOrigin
            .copy(r.position)
            .addScaledVector(this.tmpFwd, -1.2 + (Math.random() - 0.5) * 2.2)
            .addScaledVector(this.tmpRight, (Math.random() - 0.5) * 2.6);
          this.tmpOrigin.y = Math.max(0.45, Math.min(r.position.y - 0.4, 2.2 + Math.random() * 1.5));

          const sideSpread = (Math.random() - 0.5) * 12;
          this.tmpVel
            .copy(this.tmpFwd)
            .multiplyScalar(-speed * 0.22 - 3)
            .addScaledVector(this.tmpRight, sideSpread)
            .addScaledVector(this.tmpUp, 6.5 + Math.random() * 9.5);
          this.spawn(
            this.waterPool,
            this.tmpOrigin,
            this.tmpVel,
            0.46 + Math.random() * 0.36,
            0.78 + Math.random() * 0.62
          );
        } else if (isBarrelRolling) {
          // Spiral radial splash flung off the spinning broom & rider!
          const ang = Math.random() * Math.PI * 2;
          this.tmpOrigin
            .copy(r.position)
            .addScaledVector(this.tmpFwd, -0.8 + (Math.random() - 0.5) * 2.4)
            .addScaledVector(this.tmpRight, Math.cos(ang) * 0.9);
          this.tmpOrigin.y += Math.sin(ang) * 0.9;

          this.tmpVel
            .copy(this.tmpFwd)
            .multiplyScalar(-speed * 0.18)
            .addScaledVector(this.tmpRight, Math.cos(ang) * (9 + Math.random() * 6))
            .addScaledVector(this.tmpUp, Math.sin(ang) * (7 + Math.random() * 5) + 3.0);
          this.spawn(
            this.waterPool,
            this.tmpOrigin,
            this.tmpVel,
            0.42 + Math.random() * 0.3,
            0.72 + Math.random() * 0.54
          );
        } else {
          // Broom tail water-droplet spray + banking fling
          this.tmpOrigin
            .copy(r.position)
            .addScaledVector(this.tmpFwd, -1.85 + (Math.random() - 0.5) * 0.7)
            .addScaledVector(this.tmpRight, (Math.random() - 0.5) * 0.95);
          this.tmpOrigin.y += -0.25 + (Math.random() - 0.5) * 0.65;

          const bankFling = -Math.sign(r.roll) * banking * 9.5;
          this.tmpVel
            .copy(this.tmpFwd)
            .multiplyScalar(-speed * 0.28 - 2.5 - Math.random() * 4.0)
            .addScaledVector(this.tmpRight, bankFling + (Math.random() - 0.5) * 7.2)
            .addScaledVector(this.tmpUp, 2.2 + Math.random() * 5.2);
          this.spawn(
            this.waterPool,
            this.tmpOrigin,
            this.tmpVel,
            0.38 + Math.random() * 0.32,
            0.62 + Math.random() * 0.48
          );
        }
      }
    }
  }

  private emitFrostWake(
    dt: number,
    riders: RiderEntity[],
    activeRider: RiderEntity,
    snowWeight: number
  ): void {
    for (const r of riders) {
      if (!r.mesh.visible) continue;
      const isPlayer = r.id === activeRider.id;
      if (!isPlayer && r.position.distanceToSquared(activeRider.position) > 45 * 45) continue;

      const speed = r.velocity.length();
      const banking = Math.abs(r.roll);
      const isBarrelRolling = r.dodgeTimer > 0;
      const lowAltBoost = r.position.y < 14 ? THREE.MathUtils.clamp((14 - r.position.y) / 10, 0, 1) : 0;

      if (speed < 6 && !isBarrelRolling) continue;

      const cp = Math.cos(r.pitch);
      this.tmpFwd.set(-Math.sin(r.yaw) * cp, Math.sin(r.pitch), -Math.cos(r.yaw) * cp).normalize();
      this.tmpRight.crossVectors(this.tmpFwd, this.tmpUp).normalize();

      let rate = (Math.max(0, speed - 5) * 1.45 + banking * 36 + (r.sprinting ? 24 : 0)) * snowWeight;
      if (isBarrelRolling) rate += 65 * snowWeight;
      if (lowAltBoost > 0) rate += lowAltBoost * 55 * snowWeight;
      if (!isPlayer) rate *= 0.24;

      this.frostEmitAcc += rate * dt;
      const count = Math.min(isPlayer ? 10 : 3, Math.floor(this.frostEmitAcc));
      if (count <= 0) continue;
      this.frostEmitAcc -= count;

      for (let i = 0; i < count; i++) {
        this.tmpOrigin
          .copy(r.position)
          .addScaledVector(this.tmpFwd, -1.75 + (Math.random() - 0.5) * 1.1)
          .addScaledVector(this.tmpRight, (Math.random() - 0.5) * 1.4);
        this.tmpOrigin.y += -0.2 + (Math.random() - 0.5) * 0.9;

        this.tmpVel
          .copy(this.tmpFwd)
          .multiplyScalar(-speed * 0.14 - 1.5)
          .addScaledVector(this.tmpRight, (Math.random() - 0.5) * 5.6)
          .addScaledVector(this.tmpUp, (Math.random() - 0.3) * 4.0 + lowAltBoost * 2.5);

        this.spawn(
          this.frostPool,
          this.tmpOrigin,
          this.tmpVel,
          0.7 + Math.random() * 0.55,
          0.85 + Math.random() * 0.72
        );
      }
    }
  }

  private stepPool(
    pool: ParticlePool,
    dt: number,
    elapsed: number,
    gravity: number,
    drag: number,
    swirlAmp: number,
    bounceFloor: boolean
  ): void {
    let anyActive = false;
    const dragFactor = Math.max(0.25, 1 - drag * dt);

    for (let i = 0; i < pool.max; i++) {
      if (pool.ages[i] >= pool.maxLives[i]) {
        if (pool.alphas[i] !== 0) pool.alphas[i] = 0;
        continue;
      }

      anyActive = true;
      pool.ages[i] += dt;
      const t = pool.ages[i] / pool.maxLives[i];
      if (t >= 1) {
        pool.alphas[i] = 0;
        continue;
      }

      const i3 = i * 3;
      pool.velocities[i3] *= dragFactor;
      pool.velocities[i3 + 1] = pool.velocities[i3 + 1] * dragFactor - gravity * dt;
      pool.velocities[i3 + 2] *= dragFactor;

      if (swirlAmp > 0) {
        const s = pool.seeds[i];
        pool.velocities[i3] += Math.sin(elapsed * 5.2 + s) * swirlAmp * dt;
        pool.velocities[i3 + 2] += Math.cos(elapsed * 4.7 + s) * swirlAmp * dt;
      }

      pool.positions[i3] += pool.velocities[i3] * dt;
      pool.positions[i3 + 1] += pool.velocities[i3 + 1] * dt;
      pool.positions[i3 + 2] += pool.velocities[i3 + 2] * dt;

      if (bounceFloor && pool.positions[i3 + 1] < 0.25) {
        pool.positions[i3 + 1] = 0.25;
        pool.velocities[i3 + 1] = Math.abs(pool.velocities[i3 + 1]) * 0.28;
        pool.velocities[i3] *= 0.6;
        pool.velocities[i3 + 2] *= 0.6;
      }

      // Smooth fade-in then fade-out
      const fadeIn = Math.min(1, t * 7.0);
      const fadeOut = 1 - t * t;
      pool.alphas[i] = fadeIn * fadeOut * (bounceFloor ? 0.85 : 0.62);
    }

    pool.points.visible = anyActive;
    if (anyActive) {
      (pool.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (pool.geometry.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
      (pool.geometry.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    }
  }
}
