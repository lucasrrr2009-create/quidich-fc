import * as THREE from 'three';
import {
  BroomCosmetics,
  BroomId,
  DEFAULT_COSMETICS,
  HARD_LIGHT_TRAILS,
  HOUSES,
  HouseId,
  RiderEntity,
  RUNE_STYLES,
  SkillMoveType,
  TAIL_STYLES,
} from './types';
import { getTeamConfig, TeamId } from './tournaments';

export interface TrailPalette {
  primary: THREE.Color;
  secondary: THREE.Color;
  vortex: THREE.Color;
  cssHex: string;
}

/**
 * Resolves vibrant, bloom-friendly Overwatch-style hard-light trail colors from
 * the player's equipped Hard-Light Trail cosmetic (with tail/rune/house fallbacks).
 */
export function resolveTrailPalette(
  houseId: TeamId,
  _broomId: BroomId = 'meteor260',
  cosmetics: BroomCosmetics = DEFAULT_COSMETICS
): TrailPalette {
  const house = getTeamConfig(houseId);
  const hlTrail = cosmetics.hardLightTrail ? HARD_LIGHT_TRAILS[cosmetics.hardLightTrail] : undefined;
  const tail = TAIL_STYLES[cosmetics.tail] || TAIL_STYLES.classic;
  const rune = RUNE_STYLES[cosmetics.rune] || RUNE_STYLES.none;

  const housePrimary = new THREE.Color(house.primaryColor);
  const houseSecondary = new THREE.Color(house.secondaryColor);
  // Terra's secondary is dark charcoal (0x2c303a); substitute warm amber-gold for glowing FX
  if (houseId === 'TERRA') {
    houseSecondary.setHex(0xffb732);
  }

  const primary = new THREE.Color();
  const secondary = new THREE.Color();

  if (hlTrail) {
    primary.setHex(hlTrail.primaryColor);
    secondary.setHex(hlTrail.secondaryColor);
  } else if (tail.id !== 'classic') {
    primary.setHex(tail.trailColor);
    secondary.setHex(rune.pattern !== 'none' ? rune.runeColor : tail.particleSecondary);
  } else {
    primary.copy(housePrimary);
    secondary.copy(rune.pattern !== 'none' ? new THREE.Color(rune.runeColor) : houseSecondary);
  }

  // Boost chroma into vivid jewel tones so trails read crisply against both bright morning grass and night sky
  const hsl = { h: 0, s: 0, l: 0 };
  primary.getHSL(hsl);
  primary.setHSL(hsl.h, Math.min(1, Math.max(0.84, hsl.s * 1.2)), Math.max(0.46, Math.min(0.60, hsl.l + 0.06)));

  secondary.getHSL(hsl);
  secondary.setHSL(hsl.h, Math.min(1, Math.max(0.84, hsl.s * 1.15)), Math.max(0.50, Math.min(0.66, hsl.l + 0.05)));

  const vortex = secondary.clone().lerp(new THREE.Color(0xffffff), 0.25);
  return {
    primary,
    secondary,
    vortex,
    cssHex: `#${primary.getHexString()}`,
  };
}

interface RibbonSample {
  pos: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  widthScale: number;
}

interface CrossRibbon {
  segments: number;
  samples: RibbonSample[];
  initialized: boolean;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  mesh: THREE.Mesh;
}

interface VortexRibbon {
  segments: number;
  samples: THREE.Vector3[];
  initialized: boolean;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  mesh: THREE.Mesh;
}

interface AfterimageSlot {
  group: THREE.Group;
  material: THREE.ShaderMaterial;
  active: boolean;
  age: number;
  maxLife: number;
  velocity: THREE.Vector3;
  baseScale: number;
}

interface SlipstreamRingSlot {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  active: boolean;
  age: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  driftVel: THREE.Vector3;
}

/**
 * High-speed flight & sharp-turn 3D VFX system:
 * 1. Crossed dual-plane glowing magical light trails (volumetric from all camera angles, bloom-reactive).
 * 2. Twin broom-tip / wingtip aerodynamic vortex slipstream ribbons during sharp banking & barrel rolls.
 * 3. Pooled translucent Fresnel-glowing rider+broom afterimage silhouettes on sharp corners, boosts & barrel rolls.
 * 4. Pooled expanding slipstream shock-rings along high-speed flight paths.
 */
export class FlightFXSystem {
  private scene: THREE.Scene;
  private riderRibbons = new Map<string, CrossRibbon>();
  private wingtipLeft: VortexRibbon;
  private wingtipRight: VortexRibbon;
  private afterimages: AfterimageSlot[] = [];
  private afterimageCursor = 0;
  private afterimageCooldown = 0;

  private rings: SlipstreamRingSlot[] = [];
  private ringCursor = 0;
  private ringCooldown = 0;

  // Pooled white/luminous spiral slipstream particles emitted during Aerial Skill Moves
  private readonly skillParticleCount = 128;
  private skillParticleGeo!: THREE.BufferGeometry;
  private skillParticleMesh!: THREE.Points;
  private skillPartPos!: Float32Array;
  private skillPartVel!: Float32Array;
  private skillPartAge!: Float32Array;
  private skillPartLife!: Float32Array;
  private skillPartCursor = 0;
  private skillPartEmitAcc = 0;

  private playerPalette: TrailPalette;
  private homePalette: TrailPalette;
  private awayPalette: TrailPalette;

  // Scratch math objects (zero per-frame heap allocations)
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly tmpWorldUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpTailPos = new THREE.Vector3();
  private readonly tmpTipL = new THREE.Vector3();
  private readonly tmpTipR = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tmpCamDir = new THREE.Vector3();
  private readonly tmpSegDir = new THREE.Vector3();
  private readonly tmpSide = new THREE.Vector3();
  private readonly tmpRingPos = new THREE.Vector3();
  private readonly tmpRingQuat = new THREE.Quaternion();
  private readonly tmpZAxis = new THREE.Vector3(0, 0, 1);

  constructor(
    scene: THREE.Scene,
    homeHouse: TeamId,
    awayHouse: TeamId,
    broomId: BroomId,
    cosmetics: BroomCosmetics
  ) {
    this.scene = scene;
    this.playerPalette = resolveTrailPalette(homeHouse, broomId, cosmetics);
    this.homePalette = resolveTrailPalette(homeHouse, broomId, cosmetics);
    this.awayPalette = resolveTrailPalette(awayHouse, 'meteor260', DEFAULT_COSMETICS);

    this.wingtipLeft = this.createVortexRibbon(26);
    this.wingtipRight = this.createVortexRibbon(26);
    this.scene.add(this.wingtipLeft.mesh);
    this.scene.add(this.wingtipRight.mesh);

    this.initAfterimagePool(12);
    this.initSlipstreamRingPool(10);
    this.initSkillParticlePool();
    this.applyPaletteUniforms();
  }

  public setTheme(
    homeHouse: TeamId,
    awayHouse: TeamId,
    broomId: BroomId,
    cosmetics: BroomCosmetics = DEFAULT_COSMETICS
  ): void {
    this.playerPalette = resolveTrailPalette(homeHouse, broomId, cosmetics);
    this.homePalette = resolveTrailPalette(homeHouse, broomId, cosmetics);
    this.awayPalette = resolveTrailPalette(awayHouse, 'meteor260', DEFAULT_COSMETICS);
    this.applyPaletteUniforms();

    for (const [id, ribbon] of this.riderRibbons.entries()) {
      const pal = id.startsWith('home_') ? this.homePalette : this.awayPalette;
      (ribbon.material.uniforms.uColorA.value as THREE.Color).copy(pal.primary);
      (ribbon.material.uniforms.uColorB.value as THREE.Color).copy(pal.secondary);
    }
  }

  public getPlayerCssHex(): string {
    return this.playerPalette.cssHex;
  }

  private applyPaletteUniforms(): void {
    (this.wingtipLeft.material.uniforms.uColor.value as THREE.Color).copy(this.playerPalette.vortex);
    (this.wingtipLeft.material.uniforms.uAccent.value as THREE.Color).copy(this.playerPalette.secondary);
    (this.wingtipRight.material.uniforms.uColor.value as THREE.Color).copy(this.playerPalette.vortex);
    (this.wingtipRight.material.uniforms.uAccent.value as THREE.Color).copy(this.playerPalette.secondary);

    for (const slot of this.afterimages) {
      (slot.material.uniforms.uColorA.value as THREE.Color).copy(this.playerPalette.primary);
      (slot.material.uniforms.uColorB.value as THREE.Color).copy(this.playerPalette.secondary);
    }
    for (const ring of this.rings) {
      (ring.material.uniforms.uColorA.value as THREE.Color).copy(this.playerPalette.primary);
      (ring.material.uniforms.uColorB.value as THREE.Color).copy(this.playerPalette.secondary);
    }
  }

  /**
   * Crossed dual-plane ribbon (horizontal + vertical planes along each sample's banked right/up basis)
   * so the magical light trail reads with rich volume from chase cam, broadcast cam, and top-down tactical cam.
   */
  private createCrossRibbon(segments: number, pal: TrailPalette): CrossRibbon {
    // 2 planes * (segments * 2 vertices) = segments * 4 vertices
    const vertsPerPlane = segments * 2;
    const totalVerts = vertsPerPlane * 2;
    const positions = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const indices: number[] = [];

    for (let plane = 0; plane < 2; plane++) {
      const baseV = plane * vertsPerPlane;
      for (let i = 0; i < segments; i++) {
        const u = i / (segments - 1); // 0 at broom tail -> 1 at trail tip
        const vi = baseV + i * 2;
        uvs[vi * 2 + 0] = u;
        uvs[vi * 2 + 1] = 0.0;
        uvs[(vi + 1) * 2 + 0] = u;
        uvs[(vi + 1) * 2 + 1] = 1.0;

        if (i < segments - 1) {
          const a = vi;
          const b = vi + 1;
          const c = vi + 2;
          const d = vi + 3;
          indices.push(a, b, c, b, d, c);
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(indices);

    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      uniforms: {
        uColorA: { value: pal.primary.clone() },
        uColorB: { value: pal.secondary.clone() },
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uIntensity: { value: 1.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform float uTime;
        uniform float uOpacity;
        uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          // Crisp geometric ribbon cross-section with bright rail borders & hot core
          float edgeDist = abs(vUv.y - 0.5) * 2.0;
          float crispBody = smoothstep(1.0, 0.58, edgeDist);
          float hotCore = smoothstep(0.32, 0.0, edgeDist);
          float railEdge = smoothstep(0.94, 0.80, edgeDist) * smoothstep(0.64, 0.78, edgeDist);

          float headFade = smoothstep(0.0, 0.04, vUv.x);
          float tailFade = pow(max(0.0, 1.0 - vUv.x), 1.25);

          // Energetic geometric chevron pulses rushing backward along the trail
          float chevron = fract(vUv.x * 14.0 - uTime * 7.2 + edgeDist * 0.45);
          float pulse = smoothstep(0.10, 0.22, chevron) * (1.0 - smoothstep(0.62, 0.78, chevron));

          vec3 baseCol = mix(uColorA, uColorB, clamp(vUv.x * 0.72 + edgeDist * 0.35, 0.0, 1.0));
          vec3 coreTint = mix(uColorB, vec3(1.0, 1.0, 1.0), 0.72);
          vec3 col = baseCol * (1.25 + 0.55 * uIntensity + 0.35 * pulse)
                   + uColorB * railEdge * 0.85
                   + coreTint * hotCore * (0.72 + 0.52 * uIntensity);

          float alpha = clamp((crispBody * (0.72 + 0.24 * pulse) + hotCore * 0.48) * headFade * tailFade * uOpacity, 0.0, 0.96);
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;

    const samples: RibbonSample[] = [];
    for (let i = 0; i < segments; i++) {
      samples.push({
        pos: new THREE.Vector3(),
        right: new THREE.Vector3(1, 0, 0),
        up: new THREE.Vector3(0, 1, 0),
        widthScale: 1,
      });
    }

    return {
      segments,
      samples,
      initialized: false,
      geometry,
      material,
      mesh,
    };
  }

  /**
   * Slim camera-billboarded aerodynamic wingtip vortex ribbon for crisp cornering slipstreams.
   */
  private createVortexRibbon(segments: number): VortexRibbon {
    const positions = new Float32Array(segments * 2 * 3);
    const uvs = new Float32Array(segments * 2 * 2);
    const indices: number[] = [];

    for (let i = 0; i < segments; i++) {
      const u = i / (segments - 1);
      uvs[i * 4 + 0] = u;
      uvs[i * 4 + 1] = 0;
      uvs[i * 4 + 2] = u;
      uvs[i * 4 + 3] = 1;
      if (i < segments - 1) {
        const a = i * 2;
        const b = i * 2 + 1;
        const c = (i + 1) * 2;
        const d = (i + 1) * 2 + 1;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(indices);

    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      uniforms: {
        uColor: { value: new THREE.Color(0xffd86b) },
        uAccent: { value: new THREE.Color(0xff334b) },
        uOpacity: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform vec3 uAccent;
        uniform float uOpacity;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float edge = 1.0 - abs(vUv.y - 0.5) * 2.0;
          float core = pow(max(0.0, edge), 1.9);
          float head = smoothstep(0.0, 0.08, vUv.x);
          float tail = pow(max(0.0, 1.0 - vUv.x), 1.5);
          float shimmer = 0.85 + 0.15 * sin(vUv.x * 30.0 - uTime * 34.0);
          vec3 col = mix(uColor, uAccent, vUv.x * 0.65) * 1.32 * shimmer;
          float a = clamp(core * head * tail * uOpacity, 0.0, 0.92);
          if (a < 0.004) discard;
          gl_FragColor = vec4(col, a);
        }
      `,
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;

    const samples: THREE.Vector3[] = [];
    for (let i = 0; i < segments; i++) samples.push(new THREE.Vector3());

    return {
      segments,
      samples,
      initialized: false,
      geometry,
      material,
      mesh,
    };
  }

  /**
   * Creates a pool of lightweight, low-poly stylized broom+rider silhouette meshes
   * rendered with a vibrant Fresnel energy rim shader for crisp speed afterimages.
   */
  private initAfterimagePool(count: number): void {
    // Shared lightweight geometries across the entire pool
    const shaftGeo = new THREE.CylinderGeometry(0.075, 0.095, 2.9, 8);
    shaftGeo.rotateX(Math.PI / 2);

    const tailGeo = new THREE.ConeGeometry(0.32, 1.25, 8);
    tailGeo.rotateX(-Math.PI / 2);

    const torsoGeo = new THREE.CapsuleGeometry(0.28, 0.68, 4, 8);
    const headGeo = new THREE.SphereGeometry(0.22, 8, 6);
    const capeGeo = new THREE.ConeGeometry(0.54, 1.75, 6, 1, true);
    capeGeo.rotateX(Math.PI / 2);

    for (let i = 0; i < count; i++) {
      const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        uniforms: {
          uColorA: { value: this.playerPalette.primary.clone() },
          uColorB: { value: this.playerPalette.secondary.clone() },
          uAlpha: { value: 0 },
          uProgress: { value: 0 },
        },
        vertexShader: `
          varying vec3 vNormalView;
          varying vec3 vViewDir;
          void main() {
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vNormalView = normalize(normalMatrix * normal);
            vViewDir = normalize(-mvPos.xyz);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          uniform float uAlpha;
          uniform float uProgress;
          varying vec3 vNormalView;
          varying vec3 vViewDir;
          void main() {
            float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
            float fresnel = pow(1.0 - ndotv, 1.65);
            float fill = 0.28 + fresnel * 0.92;
            vec3 col = mix(uColorA, uColorB, clamp(uProgress * 0.8 + fresnel * 0.35, 0.0, 1.0)) * (1.1 + fresnel * 0.5);
            float a = clamp(fill * uAlpha, 0.0, 0.72);
            if (a < 0.005) discard;
            gl_FragColor = vec4(col, a);
          }
        `,
      });

      const group = new THREE.Group();
      const shaft = new THREE.Mesh(shaftGeo, material);
      shaft.position.set(0, -0.34, -0.05);
      group.add(shaft);

      const tail = new THREE.Mesh(tailGeo, material);
      tail.position.set(0, -0.34, 1.62);
      group.add(tail);

      const torso = new THREE.Mesh(torsoGeo, material);
      torso.position.set(0, 0.36, 0.06);
      torso.rotation.x = -0.62;
      group.add(torso);

      const head = new THREE.Mesh(headGeo, material);
      head.position.set(0, 0.82, -0.26);
      group.add(head);

      const cape = new THREE.Mesh(capeGeo, material);
      cape.position.set(0, 0.48, 0.92);
      cape.scale.set(1.0, 0.32, 1.0);
      group.add(cape);

      group.visible = false;
      group.renderOrder = 2;
      this.scene.add(group);

      this.afterimages.push({
        group,
        material,
        active: false,
        age: 0,
        maxLife: 0.4,
        velocity: new THREE.Vector3(),
        baseScale: 1.0,
      });
    }
  }

  /**
   * Creates a pool of expanding glowing aerodynamic slipstream rings behind the broom.
   */
  private initSlipstreamRingPool(count: number): void {
    // Crisp 6-sided geometric hexagonal shockwave ring for hero-shooter esports flight feel
    const ringGeo = new THREE.TorusGeometry(1.0, 0.068, 6, 6);
    for (let i = 0; i < count; i++) {
      const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        uniforms: {
          uColorA: { value: this.playerPalette.primary.clone() },
          uColorB: { value: this.playerPalette.secondary.clone() },
          uAlpha: { value: 0 },
          uProgress: { value: 0 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColorA;
          uniform vec3 uColorB;
          uniform float uAlpha;
          uniform float uProgress;
          varying vec2 vUv;
          void main() {
            float seg = step(0.15, fract(vUv.x * 6.0));
            vec3 col = mix(vec3(1.0, 0.99, 0.94), mix(uColorB, uColorA, uProgress), 0.65) * (1.45 + 0.35 * seg);
            float a = clamp(uAlpha * (0.72 + 0.28 * seg), 0.0, 0.94);
            if (a < 0.005) discard;
            gl_FragColor = vec4(col, a);
          }
        `,
      });
      const mesh = new THREE.Mesh(ringGeo, material);
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.scene.add(mesh);

      this.rings.push({
        mesh,
        material,
        active: false,
        age: 0,
        maxLife: 0.42,
        startScale: 0.65,
        endScale: 2.6,
        driftVel: new THREE.Vector3(),
      });
    }
  }

  private initSkillParticlePool(): void {
    const count = this.skillParticleCount;
    this.skillPartPos = new Float32Array(count * 3);
    this.skillPartVel = new Float32Array(count * 3);
    this.skillPartAge = new Float32Array(count);
    this.skillPartLife = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      this.skillPartAge[i] = 99;
      this.skillPartLife[i] = 0.5;
      this.skillPartPos[i * 3 + 1] = -9999;
      // Luminous crisp white-to-ice-cyan spiral sparkle gradient
      const tint = i % 3 === 0 ? 0.85 : 1.0;
      colors[i * 3 + 0] = tint;
      colors[i * 3 + 1] = i % 3 === 0 ? 0.96 : 1.0;
      colors[i * 3 + 2] = 1.0;
    }

    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(230,248,255,0.85)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;

    this.skillParticleGeo = new THREE.BufferGeometry();
    this.skillParticleGeo.setAttribute('position', new THREE.BufferAttribute(this.skillPartPos, 3));
    this.skillParticleGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.42,
      map: tex,
      vertexColors: true,
      transparent: true,
      opacity: 0.84,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.skillParticleMesh = new THREE.Points(this.skillParticleGeo, mat);
    this.skillParticleMesh.frustumCulled = false;
    this.skillParticleMesh.renderOrder = 5;
    this.scene.add(this.skillParticleMesh);
  }

  private emitSkillParticle(
    origin: THREE.Vector3,
    vel: THREE.Vector3,
    maxLife = 0.55
  ): void {
    const idx = this.skillPartCursor;
    this.skillPartCursor = (this.skillPartCursor + 1) % this.skillParticleCount;
    this.skillPartPos[idx * 3 + 0] = origin.x;
    this.skillPartPos[idx * 3 + 1] = origin.y;
    this.skillPartPos[idx * 3 + 2] = origin.z;
    this.skillPartVel[idx * 3 + 0] = vel.x;
    this.skillPartVel[idx * 3 + 1] = vel.y;
    this.skillPartVel[idx * 3 + 2] = vel.z;
    this.skillPartAge[idx] = 0;
    this.skillPartLife[idx] = maxLife;
  }

  public syncRiders(riders: RiderEntity[]): void {
    const activeIds = new Set(riders.map((r) => r.id));
    for (const [id, ribbon] of this.riderRibbons.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(ribbon.mesh);
        ribbon.geometry.dispose();
        ribbon.material.dispose();
        this.riderRibbons.delete(id);
      }
    }
    for (const r of riders) {
      if (!this.riderRibbons.has(r.id)) {
        const pal = r.team === 'home' ? this.homePalette : this.awayPalette;
        // Higher resolution ribbon for home strikers/starhunters, lean for others
        const segs = r.team === 'home' ? 24 : 16;
        const ribbon = this.createCrossRibbon(segs, pal);
        this.scene.add(ribbon.mesh);
        this.riderRibbons.set(r.id, ribbon);
      }
    }
  }

  public clear(): void {
    for (const ribbon of this.riderRibbons.values()) {
      ribbon.initialized = false;
      ribbon.mesh.visible = false;
      ribbon.material.uniforms.uOpacity.value = 0;
    }
    this.wingtipLeft.initialized = false;
    this.wingtipLeft.mesh.visible = false;
    this.wingtipLeft.material.uniforms.uOpacity.value = 0;
    this.wingtipRight.initialized = false;
    this.wingtipRight.mesh.visible = false;
    this.wingtipRight.material.uniforms.uOpacity.value = 0;

    for (const slot of this.afterimages) {
      slot.active = false;
      slot.group.visible = false;
    }
    for (const ring of this.rings) {
      ring.active = false;
      ring.mesh.visible = false;
    }
    for (let i = 0; i < this.skillParticleCount; i++) {
      this.skillPartAge[i] = 99;
      this.skillPartPos[i * 3 + 1] = -9999;
    }
    if (this.skillParticleGeo) {
      (this.skillParticleGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
    this.afterimageCooldown = 0;
    this.ringCooldown = 0;
    this.skillPartEmitAcc = 0;
  }

  /**
   * Immediately spawns an energetic burst (afterimage + slipstream ring + spiral white particles) on skill move initiation.
   */
  public triggerSkillMoveBurst(rider: RiderEntity, move: Exclude<SkillMoveType, 'none'>): void {
    this.computeRiderBasis(rider);
    const isSpin = move === 'roulette' || move === 'rainbow_flick';
    this.spawnAfterimage(rider, move === 'sloth_grip' ? 0.5 : 0.44, isSpin ? 1.12 : 1.06);
    this.spawnSlipstreamRing(rider, 0.72, isSpin ? 3.5 : 3.1, 0.44);

    // Burst of luminous white spiral slipstream micro-particles around broom tail
    const burstOrigin = this.tmpTailPos
      .copy(rider.position)
      .addScaledVector(this.tmpFwd, -1.7)
      .addScaledVector(this.tmpUp, -0.25);
    const tmpP = new THREE.Vector3();
    const tmpV = new THREE.Vector3();
    const count = isSpin ? 24 : 18;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const rad = 0.55 + Math.random() * 0.55;
      tmpP
        .copy(burstOrigin)
        .addScaledVector(this.tmpRight, Math.cos(ang) * rad)
        .addScaledVector(this.tmpUp, Math.sin(ang) * rad);
      const radialSpeed = isSpin ? 7.5 : 4.8;
      tmpV
        .copy(this.tmpFwd)
        .multiplyScalar(-10 - Math.random() * 6)
        .addScaledVector(this.tmpRight, Math.cos(ang + 1.1) * radialSpeed)
        .addScaledVector(this.tmpUp, Math.sin(ang + 1.1) * radialSpeed);
      this.emitSkillParticle(tmpP, tmpV, 0.42 + Math.random() * 0.25);
    }
  }

  /** Emits luminous wind-trail particles around the lobby 3D showcase player during skill move previews */
  public emitLobbySkillBurst(center: THREE.Vector3, count = 20): void {
    const tmpP = new THREE.Vector3();
    const tmpV = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const rad = 0.9 + Math.random() * 0.9;
      tmpP.set(
        center.x + Math.cos(ang) * rad,
        center.y + (Math.random() - 0.5) * 1.4,
        center.z + Math.sin(ang) * rad
      );
      tmpV.set(
        Math.cos(ang + 1.2) * (4.5 + Math.random() * 3.5),
        (Math.random() - 0.4) * 3.2,
        Math.sin(ang + 1.2) * (4.5 + Math.random() * 3.5)
      );
      this.emitSkillParticle(tmpP, tmpV, 0.45 + Math.random() * 0.35);
    }
  }

  public triggerBarrelRollBurst(rider: RiderEntity): void {
    this.triggerSkillMoveBurst(rider, 'barrel_roll');
  }

  private computeRiderBasis(r: RiderEntity): void {
    this.tmpQuat.copy(r.mesh.quaternion);
    this.tmpFwd.set(0, 0, -1).applyQuaternion(this.tmpQuat).normalize();
    this.tmpRight.set(1, 0, 0).applyQuaternion(this.tmpQuat).normalize();
    this.tmpUp.set(0, 1, 0).applyQuaternion(this.tmpQuat).normalize();
  }

  private spawnAfterimage(r: RiderEntity, maxLife = 0.36, scale = 1.0): void {
    const slot = this.afterimages[this.afterimageCursor];
    this.afterimageCursor = (this.afterimageCursor + 1) % this.afterimages.length;

    slot.group.position.copy(r.position);
    slot.group.quaternion.copy(r.mesh.quaternion);
    slot.group.scale.setScalar(scale);
    slot.group.visible = true;

    slot.active = true;
    slot.age = 0;
    slot.maxLife = maxLife;
    slot.baseScale = scale;
    // Slight backward drift so the silhouette peels cleanly behind the speeding rider
    slot.velocity.copy(r.velocity).multiplyScalar(0.14);
    slot.material.uniforms.uAlpha.value = 0.56;
    slot.material.uniforms.uProgress.value = 0;
  }

  private spawnSlipstreamRing(r: RiderEntity, startScale = 0.65, endScale = 2.65, maxLife = 0.38): void {
    const ring = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;

    // Spawn cleanly behind the broom tail so it never obscures the center pitch sightline
    this.tmpRingPos.copy(r.position).addScaledVector(this.tmpFwd, -2.15).addScaledVector(this.tmpUp, -0.22);
    ring.mesh.position.copy(this.tmpRingPos);
    this.tmpRingQuat.setFromUnitVectors(this.tmpZAxis, this.tmpFwd);
    ring.mesh.quaternion.copy(this.tmpRingQuat);
    ring.mesh.scale.setScalar(startScale);
    ring.mesh.visible = true;

    ring.active = true;
    ring.age = 0;
    ring.maxLife = maxLife;
    ring.startScale = startScale;
    ring.endScale = endScale;
    ring.driftVel.copy(this.tmpFwd).multiplyScalar(-5.5);
    ring.material.uniforms.uAlpha.value = 0.72;
    ring.material.uniforms.uProgress.value = 0;
  }

  private updateCrossRibbon(
    ribbon: CrossRibbon,
    headPos: THREE.Vector3,
    right: THREE.Vector3,
    up: THREE.Vector3,
    halfWidth: number,
    opacity: number,
    intensity: number,
    elapsed: number,
    visible: boolean
  ): void {
    ribbon.mesh.visible = visible && opacity > 0.01;
    if (!visible) {
      ribbon.initialized = false;
      return;
    }

    const segs = ribbon.segments;
    if (!ribbon.initialized || ribbon.samples[0].pos.distanceToSquared(headPos) > 22 * 22) {
      for (let i = 0; i < segs; i++) {
        ribbon.samples[i].pos.copy(headPos);
        ribbon.samples[i].right.copy(right);
        ribbon.samples[i].up.copy(up);
        ribbon.samples[i].widthScale = halfWidth;
      }
      ribbon.initialized = true;
    } else {
      for (let i = segs - 1; i > 0; i--) {
        ribbon.samples[i].pos.copy(ribbon.samples[i - 1].pos);
        ribbon.samples[i].right.copy(ribbon.samples[i - 1].right);
        ribbon.samples[i].up.copy(ribbon.samples[i - 1].up);
        ribbon.samples[i].widthScale = ribbon.samples[i - 1].widthScale;
      }
      ribbon.samples[0].pos.copy(headPos);
      ribbon.samples[0].right.copy(right);
      ribbon.samples[0].up.copy(up);
      ribbon.samples[0].widthScale = halfWidth;
    }

    if (!ribbon.mesh.visible) return;

    const posAttr = ribbon.geometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const planeOffset = segs * 2 * 3;

    for (let i = 0; i < segs; i++) {
      const s = ribbon.samples[i];
      const t = i / (segs - 1);
      // Graceful aerodynamic taper: slightly expands right behind tail then tapers to a sharp tip
      const taper = (1 - t * 0.88) * s.widthScale;

      // Plane 0: along rider-local UP
      const idx0 = i * 6;
      arr[idx0 + 0] = s.pos.x + s.up.x * taper;
      arr[idx0 + 1] = s.pos.y + s.up.y * taper;
      arr[idx0 + 2] = s.pos.z + s.up.z * taper;
      arr[idx0 + 3] = s.pos.x - s.up.x * taper;
      arr[idx0 + 4] = s.pos.y - s.up.y * taper;
      arr[idx0 + 5] = s.pos.z - s.up.z * taper;

      // Plane 1: along rider-local RIGHT
      const idx1 = planeOffset + i * 6;
      arr[idx1 + 0] = s.pos.x + s.right.x * taper;
      arr[idx1 + 1] = s.pos.y + s.right.y * taper;
      arr[idx1 + 2] = s.pos.z + s.right.z * taper;
      arr[idx1 + 3] = s.pos.x - s.right.x * taper;
      arr[idx1 + 4] = s.pos.y - s.right.y * taper;
      arr[idx1 + 5] = s.pos.z - s.right.z * taper;
    }

    posAttr.needsUpdate = true;
    ribbon.material.uniforms.uTime.value = elapsed;
    ribbon.material.uniforms.uOpacity.value = opacity;
    ribbon.material.uniforms.uIntensity.value = intensity;
  }

  private updateVortexRibbon(
    ribbon: VortexRibbon,
    headPos: THREE.Vector3,
    cameraPos: THREE.Vector3,
    halfWidth: number,
    opacity: number,
    elapsed: number,
    visible: boolean
  ): void {
    ribbon.mesh.visible = visible && opacity > 0.01;
    if (!visible) {
      ribbon.initialized = false;
      return;
    }

    const segs = ribbon.segments;
    if (!ribbon.initialized || ribbon.samples[0].distanceToSquared(headPos) > 22 * 22) {
      for (let i = 0; i < segs; i++) ribbon.samples[i].copy(headPos);
      ribbon.initialized = true;
    } else {
      for (let i = segs - 1; i > 0; i--) ribbon.samples[i].copy(ribbon.samples[i - 1]);
      ribbon.samples[0].copy(headPos);
    }

    if (!ribbon.mesh.visible) return;

    const posAttr = ribbon.geometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;

    for (let i = 0; i < segs; i++) {
      const pt = ribbon.samples[i];
      const nextPt = i < segs - 1 ? ribbon.samples[i + 1] : ribbon.samples[i - 1];
      if (i < segs - 1) {
        this.tmpSegDir.subVectors(pt, nextPt);
      } else {
        this.tmpSegDir.subVectors(ribbon.samples[i - 1], pt);
      }
      if (this.tmpSegDir.lengthSq() < 1e-5) {
        this.tmpSegDir.copy(this.tmpFwd);
      } else {
        this.tmpSegDir.normalize();
      }

      this.tmpCamDir.subVectors(cameraPos, pt).normalize();
      this.tmpSide.crossVectors(this.tmpSegDir, this.tmpCamDir);
      if (this.tmpSide.lengthSq() < 1e-5) {
        this.tmpSide.copy(this.tmpWorldUp);
      } else {
        this.tmpSide.normalize();
      }

      const t = i / (segs - 1);
      const w = halfWidth * (1 - t * 0.9);
      const idx = i * 6;
      arr[idx + 0] = pt.x + this.tmpSide.x * w;
      arr[idx + 1] = pt.y + this.tmpSide.y * w;
      arr[idx + 2] = pt.z + this.tmpSide.z * w;
      arr[idx + 3] = pt.x - this.tmpSide.x * w;
      arr[idx + 4] = pt.y - this.tmpSide.y * w;
      arr[idx + 5] = pt.z - this.tmpSide.z * w;
    }

    posAttr.needsUpdate = true;
    ribbon.material.uniforms.uOpacity.value = opacity;
    ribbon.material.uniforms.uTime.value = elapsed;
  }

  public update(
    dt: number,
    elapsed: number,
    riders: RiderEntity[],
    activeRider: RiderEntity | null,
    cameraPos: THREE.Vector3,
    isActiveFlight: boolean
  ): void {
    this.syncRiders(riders);

    if (this.afterimageCooldown > 0) this.afterimageCooldown = Math.max(0, this.afterimageCooldown - dt);
    if (this.ringCooldown > 0) this.ringCooldown = Math.max(0, this.ringCooldown - dt);

    // 1. Update magical light ribbons for all visible riders
    for (const r of riders) {
      const ribbon = this.riderRibbons.get(r.id);
      if (!ribbon) continue;

      const isPlayer = activeRider !== null && r.id === activeRider.id;
      const showRibbon = isActiveFlight && r.mesh.visible;
      if (!showRibbon) {
        ribbon.mesh.visible = false;
        ribbon.initialized = false;
        continue;
      }

      this.computeRiderBasis(r);
      const speed = r.velocity.length();
      const isSkill = r.skillTimer > 0 && r.skillMove !== 'none';
      const isRolling = r.dodgeTimer > 0 || isSkill;
      const isDiving = this.tmpFwd.y < -0.22 && speed > 30;
      const speedNorm = THREE.MathUtils.clamp((speed - 14) / 36, 0, 1.35);

      // Tail emission anchor just behind the broom bristles
      this.tmpTailPos
        .copy(r.position)
        .addScaledVector(this.tmpFwd, -1.98)
        .addScaledVector(this.tmpUp, -0.32);

      // Helical swirl offset during skill moves for dramatic spiral airflow ribbon
      if (isRolling) {
        const dur = Math.max(0.01, r.skillDuration || 0.42);
        const rem = isSkill ? r.skillTimer : r.dodgeTimer;
        const dir = isSkill ? r.skillDir : r.dodgeDir;
        const isSpin = r.skillMove === 'roulette' || r.skillMove === 'rainbow_flick';
        const turns = isSpin ? 3 : 2;
        const rollPhase = (1 - rem / dur) * Math.PI * 2 * turns * dir;
        const swirlRad = isSpin ? 0.42 : 0.3;
        this.tmpTailPos
          .addScaledVector(this.tmpRight, Math.cos(rollPhase) * swirlRad)
          .addScaledVector(this.tmpUp, Math.sin(rollPhase) * swirlRad);
      }

      const paceNorm = THREE.MathUtils.clamp(((r.stats?.pace ?? 85) - 75) / 24, 0, 1);
      const paceTrailBoost = 1.0 + paceNorm * 0.42;

      let halfWidth = isPlayer
        ? (0.26 + speedNorm * 0.36 + (r.sprinting ? 0.16 : 0) + (isDiving ? 0.12 : 0) + (isRolling ? 0.26 : 0)) * paceTrailBoost
        : (0.2 + speedNorm * 0.18) * (0.95 + paceNorm * 0.22);

      let opacity = isPlayer
        ? THREE.MathUtils.clamp((speed - 11) / 22 + paceNorm * 0.12, 0, 0.96)
        : THREE.MathUtils.clamp((speed - 15) / 26, 0, 0.52);

      if (isRolling && isPlayer) opacity = Math.max(opacity, 0.98);
      if (r.sprinting && isPlayer) opacity = Math.min(1.0, opacity + 0.18);

      const intensity = isPlayer
        ? (0.65 + speedNorm * 0.75 + (r.sprinting ? 0.55 : 0) + (isDiving ? 0.38 : 0) + (isRolling ? 0.85 : 0)) * (0.95 + paceNorm * 0.32)
        : 0.45 + speedNorm * 0.35;

      if (!isPlayer) halfWidth = Math.min(halfWidth, 0.46);

      this.updateCrossRibbon(
        ribbon,
        this.tmpTailPos,
        this.tmpRight,
        this.tmpUp,
        halfWidth,
        opacity,
        intensity,
        elapsed,
        true
      );
    }

    // 2. Active player twin wingtip vortex ribbons + afterimages + slipstream rings + spiral white particles
    if (isActiveFlight && activeRider && activeRider.mesh.visible) {
      this.computeRiderBasis(activeRider);
      const speed = activeRider.velocity.length();
      const banking = Math.abs(activeRider.roll);
      const angVel = activeRider.angularSpeed ?? 0;
      const isSkill = activeRider.skillTimer > 0 && activeRider.skillMove !== 'none';
      const isRolling = activeRider.dodgeTimer > 0 || isSkill;
      const isDiving = this.tmpFwd.y < -0.24 && speed > 32;
      const sharpTurnFactor = THREE.MathUtils.clamp(
        Math.max((banking - 0.18) / 0.36, (angVel - 0.85) / 1.65),
        0,
        1
      );
      const highSpeedFactor = THREE.MathUtils.clamp((speed - 28) / 24, 0, 1);

      // During skill moves, tint twin vortex ribbons to crisp luminous white & spin them helically around the broom tail!
      if (isSkill) {
        (this.wingtipLeft.material.uniforms.uColor.value as THREE.Color).setHex(0xffffff);
        (this.wingtipLeft.material.uniforms.uAccent.value as THREE.Color).setHex(0xd6f4ff);
        (this.wingtipRight.material.uniforms.uColor.value as THREE.Color).setHex(0xffffff);
        (this.wingtipRight.material.uniforms.uAccent.value as THREE.Color).setHex(0xd6f4ff);

        const isSpin = activeRider.skillMove === 'roulette' || activeRider.skillMove === 'rainbow_flick';
        const spinRate = isSpin ? 28 : 20;
        const helixAng = elapsed * spinRate * activeRider.skillDir;
        const helixRad = isSpin ? 0.95 : 0.78;
        const cH = Math.cos(helixAng) * helixRad;
        const sH = Math.sin(helixAng) * helixRad;

        this.tmpTipL
          .copy(activeRider.position)
          .addScaledVector(this.tmpFwd, -1.35)
          .addScaledVector(this.tmpRight, cH)
          .addScaledVector(this.tmpUp, sH - 0.18);

        this.tmpTipR
          .copy(activeRider.position)
          .addScaledVector(this.tmpFwd, -1.35)
          .addScaledVector(this.tmpRight, -cH)
          .addScaledVector(this.tmpUp, -sH - 0.18);

        // Emit continuous spiral white micro-particles along both helix streams
        this.skillPartEmitAcc += dt * (isSpin ? 88 : 64);
        const tmpV = new THREE.Vector3();
        while (this.skillPartEmitAcc >= 1) {
          this.skillPartEmitAcc -= 1;
          const useL = (this.skillPartCursor & 1) === 0;
          const srcPos = useL ? this.tmpTipL : this.tmpTipR;
          tmpV
            .copy(this.tmpFwd)
            .multiplyScalar(-6 - Math.random() * 6)
            .addScaledVector(this.tmpRight, (Math.random() - 0.5) * 2.4)
            .addScaledVector(this.tmpUp, (Math.random() - 0.5) * 2.4);
          this.emitSkillParticle(srcPos, tmpV, 0.36 + Math.random() * 0.24);
        }
      } else {
        (this.wingtipLeft.material.uniforms.uColor.value as THREE.Color).copy(this.playerPalette.vortex);
        (this.wingtipLeft.material.uniforms.uAccent.value as THREE.Color).copy(this.playerPalette.secondary);
        (this.wingtipRight.material.uniforms.uColor.value as THREE.Color).copy(this.playerPalette.vortex);
        (this.wingtipRight.material.uniforms.uAccent.value as THREE.Color).copy(this.playerPalette.secondary);

        // Wingtip / stirrup-cape vortex anchors in rider-local space
        this.tmpTipL
          .copy(activeRider.position)
          .addScaledVector(this.tmpRight, -0.78)
          .addScaledVector(this.tmpFwd, -0.95)
          .addScaledVector(this.tmpUp, -0.14);

        this.tmpTipR
          .copy(activeRider.position)
          .addScaledVector(this.tmpRight, 0.78)
          .addScaledVector(this.tmpFwd, -0.95)
          .addScaledVector(this.tmpUp, -0.14);
      }

      const vortexStrength = Math.max(
        sharpTurnFactor * (0.45 + highSpeedFactor * 0.55),
        isRolling ? 1.0 : 0,
        activeRider.sprinting ? 0.48 + highSpeedFactor * 0.38 : 0,
        isDiving ? 0.65 : 0
      );
      const vortexOpacity = speed > 16 || isRolling ? THREE.MathUtils.clamp(vortexStrength * (isSkill ? 0.96 : 0.88), 0, 0.96) : 0;
      const vortexWidth = 0.08 + vortexStrength * 0.11 + (isSkill ? 0.1 : isRolling ? 0.06 : 0);

      this.updateVortexRibbon(this.wingtipLeft, this.tmpTipL, cameraPos, vortexWidth, vortexOpacity, elapsed, true);
      this.updateVortexRibbon(this.wingtipRight, this.tmpTipR, cameraPos, vortexWidth, vortexOpacity, elapsed, true);

      // Spawn translucent afterimage silhouettes during sharp turns, boosts, dives, or skill moves
      const shouldSpawnAfterimage =
        isRolling ||
        (sharpTurnFactor > 0.48 && speed > 22) ||
        (activeRider.sprinting && speed > 34) ||
        (isDiving && speed > 40);

      if (shouldSpawnAfterimage && this.afterimageCooldown <= 0) {
        this.afterimageCooldown = isRolling ? 0.065 : sharpTurnFactor > 0.65 ? 0.095 : 0.135;
        this.spawnAfterimage(
          activeRider,
          isRolling ? 0.42 : 0.34,
          isRolling ? 1.05 : 1.0
        );
      }

      // Spawn glowing aerodynamic slipstream rings on high-speed bursts, dives & skill moves
      const shouldSpawnRing =
        isRolling ||
        (activeRider.sprinting && speed > 37) ||
        (isDiving && speed > 42) ||
        (sharpTurnFactor > 0.78 && speed > 30);

      if (shouldSpawnRing && this.ringCooldown <= 0) {
        this.ringCooldown = isRolling ? 0.13 : activeRider.sprinting ? 0.26 : 0.32;
        this.spawnSlipstreamRing(
          activeRider,
          0.62,
          isRolling ? 2.95 : 2.45,
          isRolling ? 0.38 : 0.34
        );
      }
    } else {
      this.wingtipLeft.mesh.visible = false;
      this.wingtipLeft.initialized = false;
      this.wingtipRight.mesh.visible = false;
      this.wingtipRight.initialized = false;
    }

    // 3. Step pooled afterimages
    for (const slot of this.afterimages) {
      if (!slot.active) continue;
      slot.age += dt;
      const t = slot.age / slot.maxLife;
      if (t >= 1) {
        slot.active = false;
        slot.group.visible = false;
        continue;
      }
      slot.group.position.addScaledVector(slot.velocity, dt);
      // Slight aerodynamic stretch & subtle fade-out
      const easeOut = 1 - t * t;
      slot.group.scale.set(
        slot.baseScale * (1 - t * 0.12),
        slot.baseScale * (1 - t * 0.12),
        slot.baseScale * (1 + t * 0.32)
      );
      slot.material.uniforms.uProgress.value = t;
      slot.material.uniforms.uAlpha.value = easeOut * 0.52;
    }

    // 4. Step pooled slipstream rings
    for (const ring of this.rings) {
      if (!ring.active) continue;
      ring.age += dt;
      const t = ring.age / ring.maxLife;
      if (t >= 1) {
        ring.active = false;
        ring.mesh.visible = false;
        continue;
      }
      ring.mesh.position.addScaledVector(ring.driftVel, dt);
      const ease = 1 - Math.pow(1 - t, 2.2);
      const sc = THREE.MathUtils.lerp(ring.startScale, ring.endScale, ease);
      ring.mesh.scale.setScalar(sc);
      ring.material.uniforms.uProgress.value = t;
      ring.material.uniforms.uAlpha.value = (1 - t) * (1 - t) * 0.78;
    }

    // 5. Step pooled white spiral slipstream particles
    let anyPartAlive = false;
    for (let i = 0; i < this.skillParticleCount; i++) {
      if (this.skillPartAge[i] >= this.skillPartLife[i]) continue;
      this.skillPartAge[i] += dt;
      if (this.skillPartAge[i] >= this.skillPartLife[i]) {
        this.skillPartPos[i * 3 + 1] = -9999;
      } else {
        anyPartAlive = true;
        this.skillPartPos[i * 3 + 0] += this.skillPartVel[i * 3 + 0] * dt;
        this.skillPartPos[i * 3 + 1] += this.skillPartVel[i * 3 + 1] * dt;
        this.skillPartPos[i * 3 + 2] += this.skillPartVel[i * 3 + 2] * dt;
        this.skillPartVel[i * 3 + 0] *= Math.max(0, 1 - dt * 2.2);
        this.skillPartVel[i * 3 + 1] *= Math.max(0, 1 - dt * 2.2);
        this.skillPartVel[i * 3 + 2] *= Math.max(0, 1 - dt * 2.2);
      }
    }
    this.skillParticleMesh.visible = anyPartAlive;
    if (anyPartAlive) {
      (this.skillParticleGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }
}
