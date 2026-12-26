import * as THREE from 'three';

interface TrailSample {
  pos: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
}

/**
 * High-visibility 3D Curved Ribbon Trail & Spiral Sparkle Particle System
 * for the upgraded 3D Multi-Directional Finesse Shot.
 *
 * Uses a crossed dual-plane volumetric ribbon so the glowing cyan-gold curve
 * reads crisply from CAM 1 (chase), CAM 2 (lateral broadcast), CAM 3 (high tactical),
 * and CAM 4 (cinematic orbit).
 */
export class CurveShotFX {
  private readonly segments = 46;
  private samples: TrailSample[] = [];
  private sampleCount = 0;
  private emitAcc = 0;

  private ribbonGeo: THREE.BufferGeometry;
  private ribbonMat: THREE.ShaderMaterial;
  private ribbonMesh: THREE.Mesh;

  private active = false;
  private fadeAlpha = 0;
  private visualMode: 'finesse' | 'power' | 'pass_curve' = 'finesse';

  // Pooled spiral sparkle / ember particles
  private readonly particleCount = 160;
  private partPos: Float32Array;
  private partVel: Float32Array;
  private partAge: Float32Array;
  private partLife: Float32Array;
  private partColors: Float32Array;
  private partCursor = 0;
  private partEmitAcc = 0;
  private spiralAngle = 0;
  private particleGeo: THREE.BufferGeometry;
  private particleMesh: THREE.Points;

  // Scratch vectors (zero per-frame heap allocations)
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly tmpWorldUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpAltUp = new THREE.Vector3(1, 0, 0);
  private readonly tmpEmitPos = new THREE.Vector3();
  private readonly tmpEmitVel = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < this.segments; i++) {
      this.samples.push({
        pos: new THREE.Vector3(),
        right: new THREE.Vector3(1, 0, 0),
        up: new THREE.Vector3(0, 1, 0),
      });
    }

    // Crossed dual-plane ribbon: 2 orthogonal planes * (segments * 2 vertices)
    const vertsPerPlane = this.segments * 2;
    const totalVerts = vertsPerPlane * 2;
    const positions = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const indices: number[] = [];

    for (let plane = 0; plane < 2; plane++) {
      const baseV = plane * vertsPerPlane;
      for (let i = 0; i < this.segments; i++) {
        const u = i / (this.segments - 1); // 0 at ball -> 1 at tail
        const vi = baseV + i * 2;
        uvs[vi * 2 + 0] = u;
        uvs[vi * 2 + 1] = 0.0;
        uvs[(vi + 1) * 2 + 0] = u;
        uvs[(vi + 1) * 2 + 1] = 1.0;

        if (i < this.segments - 1) {
          const a = vi;
          const b = vi + 1;
          const c = vi + 2;
          const d = vi + 3;
          indices.push(a, b, c, b, d, c);
        }
      }
    }

    this.ribbonGeo = new THREE.BufferGeometry();
    this.ribbonGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.ribbonGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.ribbonGeo.setIndex(indices);

    this.ribbonMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      uniforms: {
        uColorCyan: { value: new THREE.Color(0x00d9ff) },
        uColorGold: { value: new THREE.Color(0xffb824) },
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColorCyan;
        uniform vec3 uColorGold;
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float edgeDist = abs(vUv.y - 0.5) * 2.0;
          // Crisp geometric ribbon profile with sharp outer edge and hot white-gold center rail
          float crispBody = smoothstep(1.0, 0.62, edgeDist);
          float hotCore = smoothstep(0.36, 0.0, edgeDist);
          float railEdge = smoothstep(0.92, 0.78, edgeDist) * smoothstep(0.62, 0.76, edgeDist);

          float headFade = smoothstep(0.0, 0.025, vUv.x);
          float tailFade = pow(max(0.0, 1.0 - vUv.x), 1.15);

          // Sharp energetic geometric chevron pulses racing along the trajectory
          float chevron = fract(vUv.x * 16.0 - uTime * 7.5 + edgeDist * 0.55);
          float pulseBand = smoothstep(0.12, 0.24, chevron) * (1.0 - smoothstep(0.60, 0.76, chevron));

          vec3 gradCol = mix(uColorCyan, uColorGold, clamp(vUv.x * 0.78 + pulseBand * 0.35, 0.0, 1.0));
          vec3 coreCol = vec3(1.0, 0.99, 0.92);
          vec3 col = gradCol * (1.35 + 0.52 * pulseBand) + uColorCyan * railEdge * 0.75 + coreCol * hotCore * 1.15;

          float alpha = clamp((crispBody * (0.68 + 0.28 * pulseBand) + hotCore * 0.45) * headFade * tailFade * uOpacity, 0.0, 0.96);
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.ribbonMesh = new THREE.Mesh(this.ribbonGeo, this.ribbonMat);
    this.ribbonMesh.frustumCulled = false;
    this.ribbonMesh.renderOrder = 6;
    this.ribbonMesh.visible = false;
    scene.add(this.ribbonMesh);

    // Initialize spiral sparkle particle pool
    this.partPos = new Float32Array(this.particleCount * 3);
    this.partVel = new Float32Array(this.particleCount * 3);
    this.partAge = new Float32Array(this.particleCount);
    this.partLife = new Float32Array(this.particleCount);
    this.partColors = new Float32Array(this.particleCount * 3);

    for (let i = 0; i < this.particleCount; i++) {
      this.partAge[i] = 99;
      this.partLife[i] = 0.65;
      this.partPos[i * 3 + 1] = -9999;
    }
    this.applyModePalette('finesse');

    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.32, 'rgba(255,245,220,0.88)');
    grad.addColorStop(0.68, 'rgba(255,200,110,0.35)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;

    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute('position', new THREE.BufferAttribute(this.partPos, 3));
    this.particleGeo.setAttribute('color', new THREE.BufferAttribute(this.partColors, 3));

    const pMat = new THREE.PointsMaterial({
      size: 0.68,
      map: tex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.particleMesh = new THREE.Points(this.particleGeo, pMat);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.renderOrder = 7;
    scene.add(this.particleMesh);
  }

  private applyModePalette(mode: 'finesse' | 'power' | 'pass_curve'): void {
    this.visualMode = mode;
    if (mode === 'power') {
      (this.ribbonMat.uniforms.uColorCyan.value as THREE.Color).setHex(0xffd026);
      (this.ribbonMat.uniforms.uColorGold.value as THREE.Color).setHex(0xff2414);
    } else if (mode === 'pass_curve') {
      (this.ribbonMat.uniforms.uColorCyan.value as THREE.Color).setHex(0x36f5ff);
      (this.ribbonMat.uniforms.uColorGold.value as THREE.Color).setHex(0xffdc64);
    } else {
      (this.ribbonMat.uniforms.uColorCyan.value as THREE.Color).setHex(0x00d9ff);
      (this.ribbonMat.uniforms.uColorGold.value as THREE.Color).setHex(0xffb824);
    }
    const c1 = new THREE.Color(mode === 'power' ? 0xffe04a : mode === 'pass_curve' ? 0x48fbff : 0x2ef6ff);
    const c2 = new THREE.Color(mode === 'power' ? 0xff3b18 : mode === 'pass_curve' ? 0xffe885 : 0xffe066);
    const tmpC = new THREE.Color();
    for (let i = 0; i < this.particleCount; i++) {
      tmpC.copy(i % 2 === 0 ? c1 : c2).lerp(new THREE.Color(0xffffff), 0.22);
      this.partColors[i * 3 + 0] = tmpC.r;
      this.partColors[i * 3 + 1] = tmpC.g;
      this.partColors[i * 3 + 2] = tmpC.b;
    }
    if (this.particleGeo && this.particleGeo.attributes.color) {
      (this.particleGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  public startTrail(
    startPos: THREE.Vector3,
    initialVel: THREE.Vector3,
    mode: 'finesse' | 'power' | 'pass_curve' = 'finesse'
  ): void {
    if (this.visualMode !== mode) {
      this.applyModePalette(mode);
    }
    this.active = true;
    this.fadeAlpha = 1.0;
    this.sampleCount = 1;
    this.emitAcc = 0;
    this.partEmitAcc = 0;
    this.computeFrame(initialVel);
    for (let i = 0; i < this.segments; i++) {
      this.samples[i].pos.copy(startPos);
      this.samples[i].right.copy(this.tmpRight);
      this.samples[i].up.copy(this.tmpUp);
    }
    this.ribbonMesh.visible = true;
    this.rebuildRibbonGeometry();
  }

  public stopTrail(): void {
    this.active = false;
  }

  public clear(): void {
    this.active = false;
    this.fadeAlpha = 0;
    this.sampleCount = 0;
    this.ribbonMesh.visible = false;
    this.ribbonMat.uniforms.uOpacity.value = 0;
    for (let i = 0; i < this.particleCount; i++) {
      this.partAge[i] = 99;
      this.partPos[i * 3 + 1] = -9999;
    }
    (this.particleGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  private computeFrame(vel: THREE.Vector3): void {
    if (vel.lengthSq() > 0.01) {
      this.tmpFwd.copy(vel).normalize();
    } else {
      this.tmpFwd.set(0, 0, -1);
    }
    const refUp = Math.abs(this.tmpFwd.y) > 0.92 ? this.tmpAltUp : this.tmpWorldUp;
    this.tmpRight.crossVectors(this.tmpFwd, refUp).normalize();
    this.tmpUp.crossVectors(this.tmpRight, this.tmpFwd).normalize();
  }

  private emitSparkle(origin: THREE.Vector3, vel: THREE.Vector3, maxLife: number): void {
    const idx = this.partCursor;
    this.partCursor = (this.partCursor + 1) % this.particleCount;
    this.partPos[idx * 3 + 0] = origin.x;
    this.partPos[idx * 3 + 1] = origin.y;
    this.partPos[idx * 3 + 2] = origin.z;
    this.partVel[idx * 3 + 0] = vel.x;
    this.partVel[idx * 3 + 1] = vel.y;
    this.partVel[idx * 3 + 2] = vel.z;
    this.partAge[idx] = 0;
    this.partLife[idx] = maxLife;
  }

  public update(
    dt: number,
    elapsed: number,
    ballPos: THREE.Vector3,
    ballVel: THREE.Vector3,
    isTrailInFlight: boolean,
    mode: 'finesse' | 'power' | 'pass_curve' = 'finesse'
  ): void {
    this.ribbonMat.uniforms.uTime.value = elapsed;
    const peakOpacity = this.visualMode === 'pass_curve' ? 0.72 : 0.94;

    if (isTrailInFlight) {
      if (!this.active || this.visualMode !== mode) {
        this.startTrail(ballPos, ballVel, mode);
      }
      this.fadeAlpha = 1.0;
      this.computeFrame(ballVel);

      // Push a new ribbon sample roughly every 14ms so the arc stays smooth and long
      this.emitAcc += dt;
      if (this.emitAcc >= 0.014 || this.samples[0].pos.distanceToSquared(ballPos) > 1.2) {
        this.emitAcc = 0;
        for (let i = this.segments - 1; i > 0; i--) {
          this.samples[i].pos.copy(this.samples[i - 1].pos);
          this.samples[i].right.copy(this.samples[i - 1].right);
          this.samples[i].up.copy(this.samples[i - 1].up);
        }
        this.samples[0].pos.copy(ballPos);
        this.samples[0].right.copy(this.tmpRight);
        this.samples[0].up.copy(this.tmpUp);
        if (this.sampleCount < this.segments) this.sampleCount++;
      } else {
        // Always keep head locked tightly to the live ball position
        this.samples[0].pos.copy(ballPos);
        this.samples[0].right.copy(this.tmpRight);
        this.samples[0].up.copy(this.tmpUp);
      }

      this.ribbonMesh.visible = true;
      this.ribbonMat.uniforms.uOpacity.value = peakOpacity;
      this.rebuildRibbonGeometry();

      // Emit twin helical spiral sparkle particles around the spinning ball
      this.spiralAngle += dt * 26.0;
      this.partEmitAcc += dt;
      while (this.partEmitAcc >= 0.012) {
        this.partEmitAcc -= 0.012;
        for (let arm = 0; arm < 2; arm++) {
          const ang = this.spiralAngle + arm * Math.PI;
          const rad = (this.visualMode === 'pass_curve' ? 0.68 : 0.95) + Math.random() * 0.32;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          this.tmpEmitPos
            .copy(ballPos)
            .addScaledVector(this.tmpRight, ca * rad)
            .addScaledVector(this.tmpUp, sa * rad);
          // Tangential swirl + slight backward drift
          this.tmpEmitVel
            .copy(this.tmpFwd)
            .multiplyScalar(-4.5)
            .addScaledVector(this.tmpRight, (ca * 1.8 - sa * 3.8))
            .addScaledVector(this.tmpUp, (sa * 1.8 + ca * 3.8));
          this.emitSparkle(this.tmpEmitPos, this.tmpEmitVel, 0.48 + Math.random() * 0.25);
        }
      }
    } else if (this.fadeAlpha > 0.005) {
      this.active = false;
      this.fadeAlpha = Math.max(0, this.fadeAlpha - dt * 1.05);
      this.ribbonMat.uniforms.uOpacity.value = this.fadeAlpha * peakOpacity;
      if (this.fadeAlpha <= 0.005) {
        this.ribbonMesh.visible = false;
      }
    }

    // Step spiral sparkle particles
    let anyParticleAlive = false;
    for (let i = 0; i < this.particleCount; i++) {
      if (this.partAge[i] < this.partLife[i]) {
        this.partAge[i] += dt;
        if (this.partAge[i] >= this.partLife[i]) {
          this.partPos[i * 3 + 1] = -9999;
        } else {
          anyParticleAlive = true;
          const drag = Math.max(0, 1 - dt * 2.2);
          this.partVel[i * 3 + 0] *= drag;
          this.partVel[i * 3 + 1] *= drag;
          this.partVel[i * 3 + 2] *= drag;
          this.partPos[i * 3 + 0] += this.partVel[i * 3 + 0] * dt;
          this.partPos[i * 3 + 1] += this.partVel[i * 3 + 1] * dt;
          this.partPos[i * 3 + 2] += this.partVel[i * 3 + 2] * dt;
        }
      }
    }
    if (anyParticleAlive || isTrailInFlight) {
      (this.particleGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  private rebuildRibbonGeometry(): void {
    const posAttr = this.ribbonGeo.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const vertsPerPlane = this.segments * 2;
    const baseHalfWidth = this.visualMode === 'pass_curve' ? 0.76 : 1.12;

    for (let i = 0; i < this.segments; i++) {
      const s = this.samples[i];
      const t = i / (this.segments - 1);
      // Slight swell right behind the ball, then smooth taper to tail tip
      const widthProfile = Math.sin(Math.min(1, t * 4.5) * Math.PI * 0.5) * Math.pow(1 - t, 0.72);
      const hw = Math.max(0.06, baseHalfWidth * widthProfile);

      // Plane 0: expanded along sample.right
      const vi0 = i * 2;
      arr[vi0 * 3 + 0] = s.pos.x - s.right.x * hw;
      arr[vi0 * 3 + 1] = s.pos.y - s.right.y * hw;
      arr[vi0 * 3 + 2] = s.pos.z - s.right.z * hw;
      arr[(vi0 + 1) * 3 + 0] = s.pos.x + s.right.x * hw;
      arr[(vi0 + 1) * 3 + 1] = s.pos.y + s.right.y * hw;
      arr[(vi0 + 1) * 3 + 2] = s.pos.z + s.right.z * hw;

      // Plane 1: expanded along sample.up (orthogonal for full 3D volume)
      const vi1 = vertsPerPlane + i * 2;
      arr[vi1 * 3 + 0] = s.pos.x - s.up.x * hw;
      arr[vi1 * 3 + 1] = s.pos.y - s.up.y * hw;
      arr[vi1 * 3 + 2] = s.pos.z - s.up.z * hw;
      arr[(vi1 + 1) * 3 + 0] = s.pos.x + s.up.x * hw;
      arr[(vi1 + 1) * 3 + 1] = s.pos.y + s.up.y * hw;
      arr[(vi1 + 1) * 3 + 2] = s.pos.z + s.up.z * hw;
    }
    posAttr.needsUpdate = true;
  }
}
