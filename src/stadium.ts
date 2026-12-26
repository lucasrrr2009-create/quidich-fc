import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  createArenaFacadeTexture,
  createCitadelStoneTexture,
  createCloudPuffTexture,
  createHouseBannerTexture,
  createStoneBumpTexture,
  createStoneTowerTexture,
  createStylizedPitchTextures,
  createTentRoofTexture,
} from './textures';
import { HOUSES, HoopGoal, HouseId, TimeOfDay, WeatherType } from './types';
import { getTeamConfig, TeamId } from './tournaments';

export const ARENA_RX = 166;
export const ARENA_RZ = 262;
export const DOME_RX = 196;
export const DOME_RZ = 296;
export const DOME_HEIGHT = 185; // Grand aerial canopy enclosing the expanded stadium
export const GOAL_Z = 198;
export const HOOP_SPACING_X = 26;

/** Deterministic 2D value-gradient fBm noise for smooth organic mountain terrain */
function hash2D(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2D(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2D(x * freq, z * freq);
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

function ridgedFbm2D(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.52;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise2D(x * freq, z * freq) * 2 - 1);
    sum += amp * n * n;
    freq *= 2.05;
    amp *= 0.48;
  }
  return sum;
}

export class StadiumBuilder {
  public group = new THREE.Group();
  public hoops: HoopGoal[] = [];
  public flags: THREE.Mesh[] = [];
  public barrierMat!: THREE.ShaderMaterial;

  // Lighting & Sky
  private hemiLight!: THREE.HemisphereLight;
  private dirLight!: THREE.DirectionalLight;
  private baseDirIntensity = 2.8;
  private baseHemiIntensity = 1.65;
  private floodLights: THREE.PointLight[] = [];
  private floodCones: THREE.Mesh[] = [];
  private skyMat!: THREE.ShaderMaterial;
  private godRaysGroup = new THREE.Group();
  private godRayMats: THREE.MeshBasicMaterial[] = [];
  private cloudSprites: Array<{
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    baseAngle: number;
    distX: number;
    distZ: number;
    alt: number;
    driftSpeed: number;
    baseOpacity: number;
  }> = [];

  // Pitch & Snow/Wetness reactive materials
  private pitchMat!: THREE.MeshStandardMaterial;
  private snowCapMats: THREE.MeshStandardMaterial[] = [];

  // Braziers & Embers
  private brazierFlames: THREE.Mesh[] = [];
  private brazierLights: THREE.PointLight[] = [];
  private emberPoints!: THREE.Points;
  private emberOrigins: Float32Array = new Float32Array(0);
  private emberPhases: Float32Array = new Float32Array(0);

  // Crowd & Cheering Flecks
  private crowdSparkles!: THREE.Points;

  // Waterfalls
  private waterfallMats: THREE.ShaderMaterial[] = [];

  // External GLB override containers
  private standsGroup = new THREE.Group();
  private castleGroup = new THREE.Group();
  private towerGroup = new THREE.Group();

  // Weather particle systems & Dynamic 3D Lightning Strikes
  private rainPoints!: THREE.Points;
  private snowPoints!: THREE.Points;
  public weatherParticlesEnabled = true;
  private lightningTimer = 2.6;
  private lightningWarningFired = false;
  private lightningFlash = 0;
  private lightningFlashHold = 0;
  public lightningStrikeCount = 0;
  private scorchTex!: THREE.CanvasTexture;
  private smokeTex!: THREE.CanvasTexture;
  private activeLightningBolts: Array<{
    group: THREE.Group;
    coreMat: THREE.MeshBasicMaterial;
    glowMat: THREE.MeshBasicMaterial;
    life: number;
    maxLife: number;
  }> = [];
  private lightningScorchMarks: Array<{
    mesh: THREE.Mesh;
    glowMesh: THREE.Mesh;
    life: number;
    maxLife: number;
  }> = [];
  private lightningSmokePuffs: Array<{
    mesh: THREE.Mesh;
    vel: THREE.Vector3;
    life: number;
    maxLife: number;
    startScale: number;
    endScale: number;
  }> = [];

  public setWeatherParticlesEnabled(enabled: boolean): void {
    this.weatherParticlesEnabled = enabled;
    if (!enabled) {
      if (this.rainPoints) this.rainPoints.visible = false;
      if (this.snowPoints) this.snowPoints.visible = false;
    }
  }

  // Multi-layered Magical Goal Fireworks pools
  private fireworkStarTex!: THREE.CanvasTexture;
  private fireworkBursts: Array<{
    points: THREE.Points;
    vels: Float32Array;
    drag: number;
    gravity: number;
    twinkle: boolean;
    baseSize: number;
    life: number;
    maxLife: number;
  }> = [];
  private fireworkRockets: Array<{
    head: THREE.Mesh;
    trailPoints: THREE.Points;
    trailHistory: THREE.Vector3[];
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    delay: number;
    life: number;
    flightTime: number;
    primaryHex: number;
    secondaryHex: number;
    burstScale: number;
  }> = [];
  private shockwaveRings: Array<{
    mesh: THREE.Mesh;
    delay: number;
    life: number;
    maxLife: number;
    startScale: number;
    endScale: number;
    baseOpacity: number;
  }> = [];
  private fireworkLights: Array<{
    light: THREE.PointLight;
    life: number;
    maxLife: number;
    peakIntensity: number;
  }> = [];

  private standBannerMatsHome: THREE.MeshStandardMaterial[] = [];
  private standBannerMatsAway: THREE.MeshStandardMaterial[] = [];
  private flagMeshesHome: THREE.Mesh[] = [];
  private flagMeshesAway: THREE.Mesh[] = [];

  private scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    scene.add(this.group);
    this.group.add(this.standsGroup);
    this.group.add(this.towerGroup);
    this.group.add(this.castleGroup);

    this.setupLighting();
    this.setupSkyDome();
    this.setupVolumetricClouds();
    this.setupGodRays();
    this.setupPitch();
    this.setupStandsAndBraziers();
    this.setupCheckeredTowers();
    this.setupDistantScenery();
    this.setupProceduralCastle();
    this.setupBarrierDome();
    this.setupWeatherParticles();
    this.fireworkStarTex = this.createFireworkStarTexture();
    this.scorchTex = this.createScorchTexture();
    this.smokeTex = this.createSmokeTexture();
  }

  private createScorchTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size * 0.5;
    const cy = size * 0.5;

    // Charred scorch core fading softly into grass
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.48);
    grad.addColorStop(0.0, 'rgba(10, 12, 18, 0.92)');
    grad.addColorStop(0.35, 'rgba(18, 22, 30, 0.72)');
    grad.addColorStop(0.68, 'rgba(26, 36, 46, 0.30)');
    grad.addColorStop(1.0, 'rgba(18, 24, 32, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle radial scorch streaks
    ctx.strokeStyle = 'rgba(12, 16, 24, 0.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + (i % 3) * 0.14;
      const len = size * (0.28 + (i % 4) * 0.045);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 6, cy + Math.sin(a) * 6);
      ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createSmokeTexture(): THREE.CanvasTexture {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size * 0.5;
    const cy = size * 0.5;
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 0.48);
    grad.addColorStop(0.0, 'rgba(195, 225, 255, 0.72)');
    grad.addColorStop(0.45, 'rgba(120, 150, 185, 0.36)');
    grad.addColorStop(1.0, 'rgba(70, 90, 120, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createFireworkStarTexture(): THREE.CanvasTexture {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size / 2;
    const cy = size / 2;

    // Soft radial magical bloom halo
    const radGrad = ctx.createRadialGradient(cx, cy, 1, cx, cy, size * 0.48);
    radGrad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    radGrad.addColorStop(0.24, 'rgba(255, 255, 255, 0.88)');
    radGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.25)');
    radGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = radGrad;
    ctx.fillRect(0, 0, size, size);

    // Crisp 4-point magical star flare
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.beginPath();
    const spikes = 4;
    const outerR = size * 0.46;
    const innerR = size * 0.1;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const ang = (i * Math.PI) / spikes;
      const x = cx + Math.cos(ang) * r;
      const y = cy + Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private setupLighting(): void {
    this.hemiLight = new THREE.HemisphereLight(0xdcf4ff, 0x3f8f54, 1.85);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfffaf0, 3.35);
    this.dirLight.position.set(-150, 225, -110);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(2048, 2048);
    this.dirLight.shadow.radius = 1.65; // Crisp, clean stylized hero-shooter shadows
    this.dirLight.shadow.camera.near = 10;
    this.dirLight.shadow.camera.far = 720;
    const d = 280;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.00035;
    this.scene.add(this.dirLight);

    // 4 Stadium corner magical floodlights (bright at night)
    const corners = [
      [-ARENA_RX * 0.88, 76, -ARENA_RZ * 0.62],
      [ARENA_RX * 0.88, 76, -ARENA_RZ * 0.62],
      [-ARENA_RX * 0.88, 76, ARENA_RZ * 0.62],
      [ARENA_RX * 0.88, 76, ARENA_RZ * 0.62],
    ];
    const coneGeo = new THREE.ConeGeometry(38, 92, 16, 1, true);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0x80f4ff,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    for (const [x, y, z] of corners) {
      const pl = new THREE.PointLight(0xa8f2ff, 0, 440, 1.3);
      pl.position.set(x, y, z);
      this.scene.add(pl);
      this.floodLights.push(pl);

      const cone = new THREE.Mesh(coneGeo, coneMat.clone());
      cone.position.set(x * 0.72, y - 30, z * 0.72);
      cone.lookAt(0, 0, 0);
      cone.rotateX(-Math.PI / 2);
      this.group.add(cone);
      this.floodCones.push(cone);
    }
  }

  private setupSkyDome(): void {
    const geo = new THREE.SphereGeometry(1150, 40, 24);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uTopColor: { value: new THREE.Color(0x1678f2) },
        uHorizonColor: { value: new THREE.Color(0xaeeaff) },
        uBottomColor: { value: new THREE.Color(0x2fa856) },
        uSunDir: { value: new THREE.Vector3(-0.48, 0.56, -0.68).normalize() },
        uSunColor: { value: new THREE.Color(0xfff6d4) },
        uCloudColor: { value: new THREE.Color(0xffffff) },
        uCloudOpacity: { value: 0.62 },
        uFlash: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uBottomColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uCloudColor;
        uniform float uCloudOpacity;
        uniform float uFlash;
        varying vec3 vWorldDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p *= 2.04;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = dir.y;
          vec3 col = mix(uHorizonColor, uTopColor, pow(max(h, 0.0), 0.58));
          col = mix(col, uBottomColor, smoothstep(0.0, -0.22, h));

          // Crisp bright hero-shooter sun glow
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunDot, 10.0) * 0.44;
          col += uSunColor * pow(sunDot, 160.0) * 1.15;

          // Clean stylized clouds above horizon
          if (h > 0.03) {
            vec2 uv = dir.xz / (h + 0.24) * 1.35 + vec2(uTime * 0.008, uTime * 0.004);
            float n = fbm(uv);
            float cloud = smoothstep(0.48, 0.74, n) * smoothstep(0.03, 0.20, h) * smoothstep(0.95, 0.35, h);
            vec3 cLit = mix(uCloudColor * 0.92, uCloudColor + uSunColor * 0.22, pow(sunDot, 2.0));
            col = mix(col, cLit, cloud * uCloudOpacity);
          }

          // Storm lightning sky flash
          col += vec3(0.75, 0.92, 1.0) * uFlash * 0.55;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(geo, this.skyMat);
    this.scene.add(sky);
  }

  private setupVolumetricClouds(): void {
    // Multi-layered soft puffy billboard clouds drifting gently across the sky dome (zero boxes)
    const cloudTex = createCloudPuffTexture();
    const layers = [
      { count: 14, distMin: 460, distMax: 620, altMin: 155, altMax: 215, scaleMin: 145, scaleMax: 225, op: 0.72, spd: 0.0045 },
      { count: 16, distMin: 640, distMax: 860, altMin: 200, altMax: 295, scaleMin: 210, scaleMax: 320, op: 0.56, spd: 0.0028 },
    ];
    let idx = 0;
    for (const layer of layers) {
      for (let i = 0; i < layer.count; i++) {
        const baseAngle = (i / layer.count) * Math.PI * 2 + (idx % 3) * 0.17;
        const t = ((idx * 37) % 100) / 100;
        const distX = layer.distMin + t * (layer.distMax - layer.distMin);
        const distZ = distX * 1.18;
        const alt = layer.altMin + (((idx * 53) % 100) / 100) * (layer.altMax - layer.altMin);
        const w = layer.scaleMin + (((idx * 29) % 100) / 100) * (layer.scaleMax - layer.scaleMin);
        const h = w * 0.48;

        const mat = new THREE.SpriteMaterial({
          map: cloudTex,
          color: 0xffffff,
          transparent: true,
          opacity: layer.op,
          depthWrite: false,
          fog: true,
        });
        const sprite = new THREE.Sprite(mat);
        sprite.scale.set(w, h, 1);
        sprite.position.set(Math.cos(baseAngle) * distX, alt, Math.sin(baseAngle) * distZ);
        this.scene.add(sprite);

        this.cloudSprites.push({
          sprite,
          mat,
          baseAngle,
          distX,
          distZ,
          alt,
          driftSpeed: layer.spd * (0.85 + t * 0.3),
          baseOpacity: layer.op,
        });
        idx++;
      }
    }
  }

  private setupGodRays(): void {
    // Diagonal volumetric sunlit shafts descending from upper-left sky over the castle & stadium
    const rayCanvas = document.createElement('canvas');
    rayCanvas.width = 128;
    rayCanvas.height = 256;
    const rCtx = rayCanvas.getContext('2d')!;
    const grad = rCtx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, 'rgba(255, 248, 215, 0.0)');
    grad.addColorStop(0.18, 'rgba(255, 246, 210, 0.38)');
    grad.addColorStop(0.65, 'rgba(215, 245, 255, 0.14)');
    grad.addColorStop(1.0, 'rgba(215, 245, 255, 0.0)');
    rCtx.fillStyle = grad;
    rCtx.fillRect(0, 0, 128, 256);

    // Soft horizontal falloff
    rCtx.globalCompositeOperation = 'destination-in';
    const hGrad = rCtx.createLinearGradient(0, 0, 128, 0);
    hGrad.addColorStop(0.0, 'rgba(0,0,0,0)');
    hGrad.addColorStop(0.5, 'rgba(0,0,0,1)');
    hGrad.addColorStop(1.0, 'rgba(0,0,0,0)');
    rCtx.fillStyle = hGrad;
    rCtx.fillRect(0, 0, 128, 256);

    const rayTex = new THREE.CanvasTexture(rayCanvas);
    rayTex.colorSpace = THREE.SRGBColorSpace;

    const rayConfigs = [
      { x: -ARENA_RX * 1.25, y: 140, z: -(ARENA_RZ + 52), w: 112, h: 315, rz: -0.42, ry: 0.28 },
      { x: -ARENA_RX * 0.68, y: 155, z: -(ARENA_RZ + 30), w: 132, h: 340, rz: -0.40, ry: 0.16 },
      { x: -ARENA_RX * 0.14, y: 150, z: -(ARENA_RZ + 24), w: 102, h: 310, rz: -0.38, ry: 0.05 },
      { x: -ARENA_RX * 1.0, y: 132, z: -(ARENA_RZ * 0.55), w: 94, h: 280, rz: -0.44, ry: 0.35 },
      { x: ARENA_RX * 0.3, y: 145, z: -(ARENA_RZ + 42), w: 90, h: 295, rz: -0.36, ry: -0.1 },
    ];

    for (const rc of rayConfigs) {
      const mat = new THREE.MeshBasicMaterial({
        map: rayTex,
        color: 0xfff4d4,
        transparent: true,
        opacity: 0.30,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.godRayMats.push(mat);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(rc.w, rc.h), mat);
      plane.position.set(rc.x, rc.y, rc.z);
      plane.rotation.set(0.08, rc.ry, rc.rz);
      this.godRaysGroup.add(plane);
    }
    this.group.add(this.godRaysGroup);
  }

  private setupPitch(): void {
    const { map, bumpMap, roughnessMap } = createStylizedPitchTextures();

    // Elliptical pitch plane mapped 1:1 so mowed stripes, lines, and goal zones align perfectly
    const pitchGeo = new THREE.CircleGeometry(1, 96);
    pitchGeo.rotateX(-Math.PI / 2);
    pitchGeo.scale(ARENA_RX + 8, 1, ARENA_RZ + 8);

    this.pitchMat = new THREE.MeshStandardMaterial({
      map,
      bumpMap,
      bumpScale: 0.10,
      roughnessMap,
      roughness: 0.78,
      metalness: 0.04,
    });
    const pitch = new THREE.Mesh(pitchGeo, this.pitchMat);
    pitch.position.y = 0.0;
    pitch.receiveShadow = true;
    this.group.add(pitch);

    // Outer vibrant meadow surrounding the stadium so no void is visible below stands
    const outerGroundGeo = new THREE.RingGeometry(ARENA_RX + 2, 1100, 72);
    outerGroundGeo.rotateX(-Math.PI / 2);
    const outerGroundMat = new THREE.MeshStandardMaterial({
      color: 0x35964c,
      roughness: 0.88,
      metalness: 0.0,
    });
    const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
    outerGround.position.y = -0.35;
    outerGround.receiveShadow = true;
    this.snowCapMats.push(outerGroundMat);
    this.group.add(outerGround);
  }

  /**
   * Builds a smooth continuous curved elliptical stadium tier (inner wall, top deck, outer wall)
   * with clean cylindrical UV mapping — completely eliminating blocky box segments.
   */
  private createCurvedEllipticalTierGeometry(
    rxIn: number,
    rzIn: number,
    rxOut: number,
    rzOut: number,
    height: number,
    segs = 128
  ): THREE.BufferGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    // 4-point cross-section profile around each elliptical slice:
    // 0: inner bottom, 1: inner top, 2: outer top, 3: outer bottom
    const ringVerts = 4;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const a = u * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const ix = ca * rxIn;
      const iz = sa * rzIn;
      const ox = ca * rxOut;
      const oz = sa * rzOut;

      positions.push(
        ix, 0, iz,
        ix, height, iz,
        ox, height, oz,
        ox, 0, oz
      );
      uvs.push(
        u, 0.0,
        u, 1.0,
        u, 0.5,
        u, 0.0
      );
    }

    for (let i = 0; i < segs; i++) {
      const base = i * ringVerts;
      const next = (i + 1) * ringVerts;
      // Inner facing wall (facing arena center)
      indices.push(base + 0, base + 1, next + 1, base + 0, next + 1, next + 0);
      // Top spectator deck
      indices.push(base + 1, base + 2, next + 2, base + 1, next + 2, next + 1);
      // Outer facing wall
      indices.push(base + 2, base + 3, next + 3, base + 2, next + 3, next + 2);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  /** Builds a smooth closed elliptical tube (for sleek handrails & neon LED ribbons). */
  private createEllipticalTubeGeometry(
    rx: number,
    rz: number,
    y: number,
    tubeRadius: number,
    tubularSegs = 128,
    radialSegs = 8
  ): THREE.BufferGeometry {
    const pts: THREE.Vector3[] = [];
    const sampleCount = 64;
    for (let i = 0; i < sampleCount; i++) {
      const a = (i / sampleCount) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * rx, y, Math.sin(a) * rz));
    }
    const curve = new THREE.CatmullRomCurve3(pts, true);
    return new THREE.TubeGeometry(curve, tubularSegs, tubeRadius, radialSegs, true);
  }

  /** Builds a smooth curved elliptical fascia band ribbon spanning [startAngle, endAngle]. */
  private createCurvedFasciaArcGeometry(
    rx: number,
    rz: number,
    yBottom: number,
    yTop: number,
    startAngle: number,
    endAngle: number,
    segs = 8
  ): THREE.BufferGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const a = startAngle + (endAngle - startAngle) * t;
      const x = Math.cos(a) * rx;
      const z = Math.sin(a) * rz;
      positions.push(x, yBottom, z, x, yTop, z);
      uvs.push(t, 0, t, 1);
    }
    for (let i = 0; i < segs; i++) {
      const b = i * 2;
      const n = (i + 1) * 2;
      indices.push(b, b + 1, n + 1, b, n + 1, n);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private setupStandsAndBraziers(): void {
    // Smooth curved stadium architecture with procedural composite/stone panel textures (zero BoxGeometry)
    const arenaWhiteMat = new THREE.MeshStandardMaterial({
      map: createArenaFacadeTexture('white'),
      roughness: 0.44,
      metalness: 0.14,
      flatShading: false,
    });
    const arenaSlateMat = new THREE.MeshStandardMaterial({
      map: createArenaFacadeTexture('slate'),
      roughness: 0.46,
      metalness: 0.30,
      flatShading: false,
    });
    const darkRailMat = new THREE.MeshStandardMaterial({
      color: 0x162236,
      roughness: 0.32,
      metalness: 0.62,
      flatShading: false,
    });
    const neonCyanLedMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.05, 1.35, 1.65), // Blooms crisply in UnrealBloomPass
    });
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0xd8a842,
      roughness: 0.25,
      metalness: 0.88,
      flatShading: false,
    });

    const fasciaSections = 24;
    const homeBannerMat = new THREE.MeshStandardMaterial({
      color: 0xe6293d,
      emissive: 0x6e0d18,
      emissiveIntensity: 0.34,
      roughness: 0.42,
      metalness: 0.14,
      side: THREE.DoubleSide,
    });
    const awayBannerMat = new THREE.MeshStandardMaterial({
      color: 0x16b874,
      emissive: 0x084a2d,
      emissiveIntensity: 0.34,
      roughness: 0.42,
      metalness: 0.14,
      side: THREE.DoubleSide,
    });
    this.standBannerMatsHome.push(homeBannerMat);
    this.standBannerMatsAway.push(awayBannerMat);

    // 3 continuous smooth curved elliptical spectator tiers
    for (let tier = 0; tier < 3; tier++) {
      const rxIn = ARENA_RX + 4.3 + tier * 6.8;
      const rzIn = ARENA_RZ + 4.3 + tier * 6.8;
      const rxOut = rxIn + 6.8;
      const rzOut = rzIn + 6.8;
      const h = 8.5 + tier * 6.8;
      const mat = tier % 2 === 0 ? arenaWhiteMat : arenaSlateMat;

      const tierMesh = new THREE.Mesh(
        this.createCurvedEllipticalTierGeometry(rxIn, rzIn, rxOut, rzOut, h, 128),
        mat
      );
      tierMesh.receiveShadow = true;
      tierMesh.castShadow = tier === 2;
      this.standsGroup.add(tierMesh);

      // Smooth continuous elliptical metallic safety rail
      const rail = new THREE.Mesh(
        this.createEllipticalTubeGeometry(rxIn + 0.35, rzIn + 0.35, h + 0.55, 0.30, 128, 8),
        darkRailMat
      );
      this.standsGroup.add(rail);

      // Crisp glowing neon-cyan LED trim tube on tier 0 & tier 2
      if (tier !== 1) {
        const led = new THREE.Mesh(
          this.createEllipticalTubeGeometry(rxIn - 0.18, rzIn - 0.18, h + 0.14, 0.16, 128, 6),
          neonCyanLedMat
        );
        this.standsGroup.add(led);
      }

      // Smooth curved alternating team-colored fascia panels hugging the inner stadium curve
      for (let s = 0; s < fasciaSections; s++) {
        const a0 = (s / fasciaSections) * Math.PI * 2 + 0.012;
        const a1 = ((s + 1) / fasciaSections) * Math.PI * 2 - 0.012;
        const fMat = s % 2 === 0 ? homeBannerMat : awayBannerMat;
        const arc = new THREE.Mesh(
          this.createCurvedFasciaArcGeometry(rxIn - 0.25, rzIn - 0.25, h - 2.85, h - 0.55, a0, a1, 6),
          fMat
        );
        this.standsGroup.add(arc);
      }
    }

    // Instanced Crowd Silhouettes packed inside the stands
    const crowdCount = 1400;
    const personGeo = new THREE.CapsuleGeometry(0.45, 0.9, 4, 6);
    const personMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05 });
    const crowdInst = new THREE.InstancedMesh(personGeo, personMat, crowdCount);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const palette = [0xc91f2f, 0x127a4d, 0x1b4fa8, 0xd99b16, 0x3b3530, 0x6b5643, 0xe8d5b7];

    for (let i = 0; i < crowdCount; i++) {
      const tier = i % 3;
      const angle = (i / crowdCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.05;
      const rx = ARENA_RX + 7.8 + tier * 6.8 + (Math.random() - 0.5) * 3.2;
      const rz = ARENA_RZ + 7.8 + tier * 6.8 + (Math.random() - 0.5) * 3.2;
      const y = 9.4 + tier * 6.8 + Math.random() * 0.5;
      dummy.position.set(Math.cos(angle) * rx, y, Math.sin(angle) * rz);
      dummy.scale.set(0.85 + Math.random() * 0.35, 0.85 + Math.random() * 0.4, 0.85 + Math.random() * 0.35);
      dummy.rotation.y = -angle;
      dummy.updateMatrix();
      crowdInst.setMatrixAt(i, dummy.matrix);
      color.setHex(palette[i % palette.length]);
      crowdInst.setColorAt(i, color);
    }
    crowdInst.instanceMatrix.needsUpdate = true;
    if (crowdInst.instanceColor) crowdInst.instanceColor.needsUpdate = true;
    this.group.add(crowdInst);

    // Cheering light flecks sparkling across the stands
    const sparkleCount = 180;
    const spPos = new Float32Array(sparkleCount * 3);
    for (let i = 0; i < sparkleCount; i++) {
      const tier = i % 3;
      const ang = Math.random() * Math.PI * 2;
      const rx = ARENA_RX + 7.2 + tier * 6.8;
      const rz = ARENA_RZ + 7.2 + tier * 6.8;
      spPos[i * 3] = Math.cos(ang) * rx;
      spPos[i * 3 + 1] = 10.2 + tier * 6.8 + Math.random() * 1.4;
      spPos[i * 3 + 2] = Math.sin(ang) * rz;
    }
    const spGeo = new THREE.BufferGeometry();
    spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
    const spMat = new THREE.PointsMaterial({
      color: 0xffeaa0,
      size: 1.25,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.crowdSparkles = new THREE.Points(spGeo, spMat);
    this.group.add(this.crowdSparkles);

    // 28 Burning Braziers along the inner stadium rim (with dynamic orange fire + smoke/ember particles)
    const brazierCount = 28;
    const bowlGeo = new THREE.CylinderGeometry(1.75, 0.92, 1.4, 10);
    const pedestalGeo = new THREE.CylinderGeometry(0.68, 1.05, 4.4, 8);
    const flameGeo = new THREE.ConeGeometry(1.2, 3.4, 8);
    const innerFlameGeo = new THREE.ConeGeometry(0.65, 2.3, 7);

    const embersPerBrazier = 10;
    const totalEmbers = brazierCount * embersPerBrazier;
    const emberPos = new Float32Array(totalEmbers * 3);
    const emberCols = new Float32Array(totalEmbers * 3);
    this.emberOrigins = new Float32Array(totalEmbers * 3);
    this.emberPhases = new Float32Array(totalEmbers);

    for (let i = 0; i < brazierCount; i++) {
      const ang = ((i + 0.5) / brazierCount) * Math.PI * 2;
      const rx = ARENA_RX + 6.2;
      const rz = ARENA_RZ + 6.2;
      const bx = Math.cos(ang) * rx;
      const bz = Math.sin(ang) * rz;
      const by = 10.8;

      const pedestal = new THREE.Mesh(pedestalGeo, arenaWhiteMat);
      pedestal.position.set(bx, by - 2.2, bz);
      this.group.add(pedestal);

      const bowl = new THREE.Mesh(bowlGeo, bronzeMat);
      bowl.position.set(bx, by + 0.4, bz);
      this.group.add(bowl);

      // Glowing fire cone (emissive > 1.0 so UnrealBloomPass blooms it naturally!)
      const flameMat = new THREE.MeshBasicMaterial({
        color: 0xff7b1c,
        transparent: true,
        opacity: 0.92,
      });
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(bx, by + 2.2, bz);
      flame.userData = { phase: i * 1.13 };
      this.group.add(flame);
      this.brazierFlames.push(flame);

      const coreMat = new THREE.MeshBasicMaterial({ color: 0xfff0a8 });
      const core = new THREE.Mesh(innerFlameGeo, coreMat);
      core.position.set(0, -0.35, 0);
      flame.add(core);

      // Place warm point lights on every 3rd brazier (10 total) for rich lighting at 60fps
      if (i % 3 === 0) {
        const pl = new THREE.PointLight(0xff8429, 34, 42, 1.55);
        pl.position.set(bx, by + 3.4, bz);
        this.scene.add(pl);
        this.brazierLights.push(pl);
      }

      // Seed ember/smoke particles rising from this brazier
      for (let e = 0; e < embersPerBrazier; e++) {
        const idx = i * embersPerBrazier + e;
        this.emberOrigins[idx * 3] = bx;
        this.emberOrigins[idx * 3 + 1] = by + 2.5;
        this.emberOrigins[idx * 3 + 2] = bz;
        this.emberPhases[idx] = Math.random();
        emberPos[idx * 3] = bx;
        emberPos[idx * 3 + 1] = by + 2.5 + Math.random() * 14;
        emberPos[idx * 3 + 2] = bz;

        // Mix of bright orange embers & warm translucent smoke
        const isEmber = e % 3 !== 0;
        emberCols[idx * 3] = isEmber ? 1.0 : 0.72;
        emberCols[idx * 3 + 1] = isEmber ? 0.56 : 0.68;
        emberCols[idx * 3 + 2] = isEmber ? 0.14 : 0.65;
      }
    }

    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
    emberGeo.setAttribute('color', new THREE.BufferAttribute(emberCols, 3));
    const emberMat = new THREE.PointsMaterial({
      size: 1.55,
      vertexColors: true,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.emberPoints = new THREE.Points(emberGeo, emberMat);
    this.group.add(this.emberPoints);
  }

  private setupCheckeredTowers(): void {
    const houseOrder: HouseId[] = ['IGNIS', 'AQUAR', 'AURA', 'TERRA'];
    const numTowers = 20;
    const stoneBump = createStoneBumpTexture();
    const stoneTrimMat = new THREE.MeshStandardMaterial({
      color: 0xd4cdc0,
      bumpMap: stoneBump,
      bumpScale: 0.14,
      roughness: 0.72,
      metalness: 0.06,
      flatShading: false,
    });
    const timberMat = new THREE.MeshStandardMaterial({ color: 0x4b2e1b, roughness: 0.72, flatShading: false });
    const trimGold = new THREE.MeshStandardMaterial({ color: 0xe6b84c, roughness: 0.22, metalness: 0.88, flatShading: false });

    // Pre-generate carved stone + woven house banner textures for all 4 houses
    const towerMats: Record<HouseId, THREE.MeshStandardMaterial> = {} as Record<HouseId, THREE.MeshStandardMaterial>;
    const roofMats: Record<HouseId, THREE.MeshStandardMaterial> = {} as Record<HouseId, THREE.MeshStandardMaterial>;
    for (const hid of houseOrder) {
      const hc = HOUSES[hid];
      towerMats[hid] = new THREE.MeshStandardMaterial({
        map: createStoneTowerTexture(hc),
        bumpMap: stoneBump,
        bumpScale: 0.18,
        roughness: 0.74,
        metalness: 0.05,
        flatShading: false,
      });
      const rm = new THREE.MeshStandardMaterial({
        map: createTentRoofTexture(hc.primaryHex, hc.secondaryHex),
        roughness: 0.58,
        metalness: 0.08,
        flatShading: false,
      });
      roofMats[hid] = rm;
      this.snowCapMats.push(rm);
    }

    // Shared curved stone corbel balcony profile (LatheGeometry — zero BoxGeometry)
    const corbelGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(4.75, 0.0),
        new THREE.Vector2(5.15, 0.75),
        new THREE.Vector2(6.35, 1.55),
        new THREE.Vector2(6.55, 2.25),
        new THREE.Vector2(6.25, 2.35),
        new THREE.Vector2(5.85, 2.35),
        new THREE.Vector2(5.85, 3.65),
        new THREE.Vector2(6.42, 3.65),
        new THREE.Vector2(6.42, 2.25),
      ],
      16
    );

    // Shared graceful concave sloped spire roof (LatheGeometry, 8-sided octagonal spire)
    const spireRoofGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(7.6, 0.0),
        new THREE.Vector2(6.1, 2.4),
        new THREE.Vector2(4.3, 5.4),
        new THREE.Vector2(2.6, 8.8),
        new THREE.Vector2(1.1, 12.2),
        new THREE.Vector2(0.05, 14.8),
      ],
      8
    );

    const colGeo = new THREE.CylinderGeometry(0.32, 0.38, 6.2, 10);
    const basePlinthGeo = new THREE.CylinderGeometry(5.6, 6.6, 4.2, 12);

    for (let i = 0; i < numTowers; i++) {
      const hid = houseOrder[i % houseOrder.length];
      const angle = (i / numTowers) * Math.PI * 2 + 0.12;
      const rx = ARENA_RX + 19.5;
      const rz = ARENA_RZ + 19.5;
      const x = Math.cos(angle) * rx;
      const z = Math.sin(angle) * rz;
      const towerH = 48 + (i % 3) * 7;

      const tGroup = new THREE.Group();
      tGroup.position.set(x, 0, z);
      tGroup.rotation.y = -angle + Math.PI * 0.5;

      // Tapered stone base plinth
      const plinth = new THREE.Mesh(basePlinthGeo, stoneTrimMat);
      plinth.position.y = 2.1;
      tGroup.add(plinth);

      // Smooth cylindrical/dodecagonal carved stone tower body with draped house banners
      const body = new THREE.Mesh(new THREE.CylinderGeometry(4.75, 5.55, towerH, 12), towerMats[hid]);
      body.position.y = towerH * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      tGroup.add(body);

      // Sculpted circular stone corbel balcony & parapet
      const corbel = new THREE.Mesh(corbelGeo, stoneTrimMat);
      corbel.position.y = towerH - 5.2;
      tGroup.add(corbel);

      // 8 cylindrical support columns around the circular viewing gallery
      for (let c = 0; c < 8; c++) {
        const ca = (c / 8) * Math.PI * 2;
        const post = new THREE.Mesh(colGeo, timberMat);
        post.position.set(Math.cos(ca) * 5.8, towerH + 0.8, Math.sin(ca) * 5.8);
        tGroup.add(post);
      }

      // Curved octagonal sloped spire roof
      const roof = new THREE.Mesh(spireRoofGeo, roofMats[hid]);
      roof.position.y = towerH + 3.4;
      roof.castShadow = true;
      tGroup.add(roof);

      // Golden finial & tall flagpole
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.85, 14, 10), trimGold);
      finial.position.y = towerH + 18.4;
      tGroup.add(finial);

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, 14, 10), trimGold);
      pole.position.y = towerH + 25.2;
      tGroup.add(pole);

      // Long flowing swallowtail house banner
      const flagGeo = new THREE.PlaneGeometry(15.5, 4.8, 12, 2);
      flagGeo.translate(7.75, 0, 0);
      const flagMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        roughness: 0.58,
      });
      const flag = new THREE.Mesh(flagGeo, flagMat);
      flag.position.set(0, towerH + 29.6, 0);
      flag.userData = { basePhase: i * 0.85 };
      tGroup.add(flag);

      this.flags.push(flag);
      if (i % 2 === 0) this.flagMeshesHome.push(flag);
      else this.flagMeshesAway.push(flag);

      this.towerGroup.add(tGroup);
    }
  }

  /** Evaluates the smooth fBm mountain terrain height at world (x, z) outside the stadium. */
  private sampleMountainHeight(x: number, z: number): number {
    const nx = x / (ARENA_RX + 38);
    const nz = z / (ARENA_RZ + 38);
    const ellipDist = Math.hypot(nx, nz);
    if (ellipDist <= 1.0) return -0.4;

    const ringT = THREE.MathUtils.clamp((ellipDist - 1.0) / 1.95, 0, 1);
    // Smooth S-curve rise from stadium foothills to alpine ridge peaks
    const riseMask = Math.pow(Math.sin(ringT * Math.PI * 0.88), 1.35);

    const ridge = ridgedFbm2D(x * 0.0036 + 4.1, z * 0.0036 - 2.7, 4);
    const rolling = fbm2D(x * 0.0068 - 1.3, z * 0.0068 + 5.2, 3);
    let h = (ridge * 165 + rolling * 48 - 14) * riseMask;

    // Carve a scenic glacial valley pass behind the north goal for the valley lake & cliffside citadel
    const dxLake = (x - 10) / 185;
    const dzLake = (z + ARENA_RZ + 135) / 135;
    const lakeDist = Math.hypot(dxLake, dzLake);
    if (lakeDist < 1.35) {
      const carve = THREE.MathUtils.smoothstep(lakeDist, 0.42, 1.35);
      h *= carve;
    }

    return Math.max(-0.4, h);
  }

  private setupDistantScenery(): void {
    // 1. Continuous, undulating fBm / Simplex-noise displaced alpine mountain range (zero cone mountains!)
    const angSegs = 180;
    const radSegs = 32;
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    const cMeadow = new THREE.Color(0x47ab58);
    const cForest = new THREE.Color(0x378048);
    const cGranite = new THREE.Color(0x8899ad);
    const cSnow = new THREE.Color(0xf2f8ff);
    const tmp = new THREE.Color();

    for (let r = 0; r <= radSegs; r++) {
      const rt = r / radSegs;
      // Nonlinear radial spacing: denser near stadium foothills, sweeping far to horizon
      const radOffset = Math.pow(rt, 1.25) * 620;
      const rx = ARENA_RX + 38 + radOffset;
      const rz = ARENA_RZ + 38 + radOffset;

      for (let a = 0; a <= angSegs; a++) {
        const ang = (a / angSegs) * Math.PI * 2;
        const x = Math.cos(ang) * rx;
        const z = Math.sin(ang) * rz;
        const y = r === 0 ? -0.5 : this.sampleMountainHeight(x, z);
        positions.push(x, y, z);

        // Smooth elevation-based vertex color blending (sunlit meadow -> alpine forest -> bright granite -> snow ridge)
        const noiseTint = (fbm2D(x * 0.015, z * 0.015, 2) - 0.5) * 16;
        const hCol = y + noiseTint;
        if (hCol < 24) {
          tmp.copy(cMeadow).lerp(cForest, THREE.MathUtils.clamp(hCol / 24, 0, 1));
        } else if (hCol < 72) {
          tmp.copy(cForest).lerp(cGranite, THREE.MathUtils.clamp((hCol - 24) / 48, 0, 1));
        } else {
          tmp.copy(cGranite).lerp(cSnow, THREE.MathUtils.clamp((hCol - 72) / 56, 0, 1));
        }
        colors.push(tmp.r, tmp.g, tmp.b);
      }
    }

    const stride = angSegs + 1;
    for (let r = 0; r < radSegs; r++) {
      for (let a = 0; a < angSegs; a++) {
        const i0 = r * stride + a;
        const i1 = i0 + 1;
        const i2 = i0 + stride;
        const i3 = i2 + 1;
        indices.push(i0, i2, i1, i1, i2, i3);
      }
    }

    const terrainGeo = new THREE.BufferGeometry();
    terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    terrainGeo.setIndex(indices);
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.02,
      flatShading: false,
    });
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    this.snowCapMats.push(terrainMat);
    this.group.add(terrainMesh);

    // 2. Distant shimmering valley lake behind north goal (between stadium & citadel cliffs)
    const lakeGeo = new THREE.CircleGeometry(118, 48);
    lakeGeo.rotateX(-Math.PI / 2);
    lakeGeo.scale(1.45, 1, 0.78);
    const lakeMat = new THREE.MeshStandardMaterial({
      color: 0x3596c4,
      roughness: 0.12,
      metalness: 0.54,
      flatShading: false,
    });
    const lake = new THREE.Mesh(lakeGeo, lakeMat);
    lake.position.set(10, 0.35, -(ARENA_RZ + 135));
    this.group.add(lake);

    // 3. Cascading mountain waterfalls with animated foaming shader
    const makeWaterfall = (x: number, y: number, z: number, w: number, h: number, rotY: number) => {
      const wfMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { uTime: { value: 0 } },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            float flow = fract(vUv.y * 5.0 + uTime * 1.4);
            float streak = sin(vUv.x * 28.0 + uTime * 2.0) * 0.15 + 0.85;
            float edge = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
            float mist = smoothstep(0.0, 0.25, vUv.y);
            vec3 col = mix(vec3(0.68, 0.88, 0.98), vec3(0.98, 1.0, 1.0), smoothstep(0.35, 0.85, flow));
            float alpha = edge * (0.45 + 0.4 * streak) * (0.65 + 0.35 * (1.0 - mist));
            gl_FragColor = vec4(col, alpha);
          }
        `,
      });
      this.waterfallMats.push(wfMat);
      const wf = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wfMat);
      wf.position.set(x, y, z);
      wf.rotation.y = rotY;
      this.group.add(wf);
    };
    makeWaterfall(-220, 38, -(ARENA_RZ + 160), 20, 80, 0.42);
    makeWaterfall(-32, 32, -(ARENA_RZ + 185), 16, 62, 0.12);

    // 4. Sculpted multi-tiered evergreen pine forests (LatheGeometry seated smoothly on hillside slopes)
    const treeCount = 720;
    const pineProfile = [
      new THREE.Vector2(0.55, 0.0),
      new THREE.Vector2(0.45, 2.2),
      new THREE.Vector2(3.8, 2.6),
      new THREE.Vector2(1.9, 6.2),
      new THREE.Vector2(3.1, 6.6),
      new THREE.Vector2(1.35, 10.6),
      new THREE.Vector2(2.2, 11.0),
      new THREE.Vector2(0.05, 15.8),
    ];
    const pineGeo = new THREE.LatheGeometry(pineProfile, 12);
    const pineMat = new THREE.MeshStandardMaterial({
      color: 0x3b8a47,
      roughness: 0.82,
      metalness: 0.02,
      flatShading: false,
    });
    const pineInst = new THREE.InstancedMesh(pineGeo, pineMat, treeCount);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    for (let i = 0; i < treeCount; i++) {
      const ang = (i / treeCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
      const offset = 44 + Math.random() * 195;
      const rx = ARENA_RX + offset;
      const rz = ARENA_RZ + offset;
      const tx = Math.cos(ang) * rx;
      const tz = Math.sin(ang) * rz;
      const ty = this.sampleMountainHeight(tx, tz);

      // Avoid placing trees inside the valley lake or on high snow peaks
      const inLake = tz < -(ARENA_RZ + 42) && tz > -(ARENA_RZ + 220) && Math.abs(tx - 10) < 160;
      if (inLake || ty > 68) {
        dummy.scale.set(0, 0, 0);
      } else {
        const s = 0.8 + Math.random() * 1.35;
        dummy.position.set(tx, ty - 0.6, tz);
        dummy.scale.set(s, s * (0.9 + Math.random() * 0.45), s);
        dummy.rotation.y = Math.random() * Math.PI * 2;
      }
      dummy.updateMatrix();
      pineInst.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.35 + (Math.random() - 0.5) * 0.05, 0.48, 0.30 + Math.random() * 0.13);
      pineInst.setColorAt(i, col);
    }
    pineInst.instanceMatrix.needsUpdate = true;
    if (pineInst.instanceColor) pineInst.instanceColor.needsUpdate = true;
    this.group.add(pineInst);
  }

  private setupProceduralCastle(): void {
    // Original Grand Cliffside Citadel perched on a sculpted rock promontory behind north goal (zero BoxGeometry)
    const stoneBump = createStoneBumpTexture();
    const cliffMat = new THREE.MeshStandardMaterial({
      color: 0x6c747a,
      bumpMap: stoneBump,
      bumpScale: 0.25,
      roughness: 0.9,
      flatShading: false,
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      map: createCitadelStoneTexture(),
      bumpMap: stoneBump,
      bumpScale: 0.18,
      roughness: 0.78,
      metalness: 0.06,
      flatShading: false,
    });
    const slateMat = new THREE.MeshStandardMaterial({
      color: 0x3b5978,
      roughness: 0.48,
      metalness: 0.24,
      flatShading: false,
    });
    const goldAccentMat = new THREE.MeshStandardMaterial({
      color: 0xf2c952,
      roughness: 0.25,
      metalness: 0.85,
      flatShading: false,
    });
    const windowMat = new THREE.MeshBasicMaterial({ color: 0xffd57a });

    const root = new THREE.Group();
    root.position.set(-98, 0, -(ARENA_RZ + 195));
    root.scale.setScalar(1.42);
    root.rotation.y = 0.24;

    // Noise-displaced organic rocky cliff promontory
    const cliffGeo = new THREE.CylinderGeometry(42, 72, 46, 24, 6);
    const cPos = cliffGeo.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < cPos.count; v++) {
      const vx = cPos.getX(v);
      const vy = cPos.getY(v);
      const vz = cPos.getZ(v);
      const n = (fbm2D(vx * 0.06 + 2, vz * 0.06 - 1, 3) - 0.5) * 14;
      cPos.setX(v, vx + n);
      cPos.setZ(v, vz + n * 0.85);
      cPos.setY(v, vy + Math.sin(vx * 0.08) * 1.6);
    }
    cliffGeo.computeVertexNormals();
    const cliff = new THREE.Mesh(cliffGeo, cliffMat);
    cliff.position.y = 19;
    root.add(cliff);

    // Smooth octagonal Great Citadel Keep & rounded Rotunda Hall
    const mainKeep = new THREE.Mesh(new THREE.CylinderGeometry(20, 22, 32, 8), stoneMat);
    mainKeep.position.set(0, 52, 0);
    root.add(mainKeep);

    const keepDome = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(21.5, 0),
          new THREE.Vector2(17.5, 6),
          new THREE.Vector2(11.0, 14),
          new THREE.Vector2(4.2, 22),
          new THREE.Vector2(0.1, 28),
        ],
        8
      ),
      slateMat
    );
    keepDome.position.set(0, 67, 0);
    root.add(keepDome);

    // East cylindrical observatory pavilion + curved arched viaduct connecting wings
    const eastWing = new THREE.Mesh(new THREE.CylinderGeometry(14, 15.5, 24, 12), stoneMat);
    eastWing.position.set(30, 46, 6);
    root.add(eastWing);

    const eastRoof = new THREE.Mesh(new THREE.ConeGeometry(15.2, 18, 12), slateMat);
    eastRoof.position.set(30, 67, 6);
    root.add(eastRoof);

    // Curved arched viaduct bridge linking main keep and east wing
    const bridgeArch = new THREE.Mesh(
      new THREE.TorusGeometry(9.5, 2.4, 10, 20, Math.PI),
      stoneMat
    );
    bridgeArch.position.set(16, 40, 3);
    bridgeArch.rotation.y = -0.2;
    root.add(bridgeArch);

    // Curved concave spire geometry for citadel turrets
    const turretSpireProfile = [
      new THREE.Vector2(1.18, 0.0),
      new THREE.Vector2(0.86, 0.22),
      new THREE.Vector2(0.54, 0.52),
      new THREE.Vector2(0.24, 0.80),
      new THREE.Vector2(0.01, 1.0),
    ];
    const unitSpireGeo = new THREE.LatheGeometry(turretSpireProfile, 12);

    const turretSpecs = [
      { x: 0, y: 62, z: -2, r: 9.2, h: 44, sh: 38 },    // Grand central spire
      { x: -20, y: 50, z: 8, r: 5.8, h: 32, sh: 26 },   // West tower
      { x: 20, y: 50, z: -5, r: 6.4, h: 36, sh: 28 },   // East tall tower
      { x: 40, y: 44, z: 8, r: 5.0, h: 28, sh: 22 },    // Far east turret
      { x: -30, y: 42, z: -6, r: 4.8, h: 26, sh: 20 },  // Far west turret
      { x: 11, y: 52, z: 14, r: 4.2, h: 24, sh: 19 },   // Front gate turret
    ];
    for (const t of turretSpecs) {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(t.r * 0.9, t.r, t.h, 12), stoneMat);
      cyl.position.set(t.x, t.y + t.h * 0.3, t.z);
      root.add(cyl);

      const collar = new THREE.Mesh(new THREE.TorusGeometry(t.r * 0.98, 0.55, 8, 16), goldAccentMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(t.x, t.y + t.h * 0.79, t.z);
      root.add(collar);

      const spire = new THREE.Mesh(unitSpireGeo, slateMat);
      spire.scale.set(t.r, t.sh, t.r);
      spire.position.set(t.x, t.y + t.h * 0.79, t.z);
      root.add(spire);
    }

    // Warm glowing arched citadel windows around the keep
    for (let i = -3; i <= 3; i++) {
      const ang = i * 0.32;
      const win = new THREE.Mesh(new THREE.CapsuleGeometry(1.15, 2.4, 6, 10), windowMat);
      win.position.set(Math.sin(ang) * 20.6, 54, Math.cos(ang) * 20.6);
      root.add(win);
    }

    this.castleGroup.add(root);
  }

  /**
   * Optional external GLB override loader for public/models/stadium.glb, castle.glb & tower.glb
   */
  public async loadOptionalExternalModels(loader: GLTFLoader, availableFiles: Set<string>): Promise<void> {
    if (availableFiles.has('stadium.glb')) {
      try {
        const gltf = await loader.loadAsync('public/models/stadium.glb');
        this.standsGroup.clear();
        this.towerGroup.clear();
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const scale = (ARENA_RZ * 2.15) / Math.max(size.x, size.z, 1);
        model.scale.setScalar(scale);
        model.position.set(0, 0, 0);
        model.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        this.standsGroup.add(model);
      } catch {
        // Keep upgraded procedural curved stadium
      }
    }

    if (availableFiles.has('castle.glb')) {
      try {
        const gltf = await loader.loadAsync('public/models/castle.glb');
        this.castleGroup.clear();
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const scale = 175 / Math.max(size.x, size.y, size.z, 1);
        model.scale.setScalar(scale);
        model.position.set(-98, 16, -(ARENA_RZ + 195));
        model.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        this.castleGroup.add(model);
      } catch {
        // Keep high-craft procedural cliffside citadel
      }
    }

    if (availableFiles.has('tower.glb')) {
      try {
        const gltf = await loader.loadAsync('public/models/tower.glb');
        const template = gltf.scene;
        const box = new THREE.Box3().setFromObject(template);
        const size = box.getSize(new THREE.Vector3());
        const scale = 58 / Math.max(size.y, 1);
        this.towerGroup.clear();
        const numTowers = 20;
        for (let i = 0; i < numTowers; i++) {
          const angle = (i / numTowers) * Math.PI * 2 + 0.12;
          const x = Math.cos(angle) * (ARENA_RX + 19.5);
          const z = Math.sin(angle) * (ARENA_RZ + 19.5);
          const clone = template.clone(true);
          clone.scale.setScalar(scale);
          clone.position.set(x, 0, z);
          clone.rotation.y = -angle + Math.PI * 0.5;
          clone.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) {
              o.castShadow = true;
              o.receiveShadow = true;
            }
          });
          this.towerGroup.add(clone);
        }
      } catch {
        // Keep cylindrical procedural stone towers
      }
    }
  }

  private makeFlagTexture(enName: string, primaryHex: string, secondaryHex: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = primaryHex;
    ctx.fillRect(0, 0, 256, 96);
    ctx.fillStyle = secondaryHex;
    ctx.fillRect(0, 0, 256, 12);
    ctx.fillRect(0, 84, 256, 12);
    ctx.fillRect(10, 12, 12, 72);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px ChakraPetch, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(enName, 140, 48);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public applyHouses(homeId: TeamId, awayId: TeamId): void {
    const home = getTeamConfig(homeId);
    const away = getTeamConfig(awayId);
    for (const m of this.standBannerMatsHome) {
      m.color.setHex(home.primaryColor);
      m.emissive.setHex(home.primaryColor);
      m.emissiveIntensity = 0.28;
    }
    for (const m of this.standBannerMatsAway) {
      m.color.setHex(away.primaryColor);
      m.emissive.setHex(away.primaryColor);
      m.emissiveIntensity = 0.28;
    }

    const homeFlagTex = createHouseBannerTexture(homeId);
    const awayFlagTex = createHouseBannerTexture(awayId);
    for (const f of this.flagMeshesHome) {
      const mat = f.material as THREE.MeshStandardMaterial;
      mat.map = homeFlagTex;
      mat.needsUpdate = true;
    }
    for (const f of this.flagMeshesAway) {
      const mat = f.material as THREE.MeshStandardMaterial;
      mat.map = awayFlagTex;
      mat.needsUpdate = true;
    }
  }

  public async loadHoops(_loader: GLTFLoader): Promise<void> {
    // Crisp high-saturation hero-shooter esports goal hoops: championship gold + titanium-white + neon-cyan/orange energy accents
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd147,
      metalness: 0.88,
      roughness: 0.16,
      emissive: 0x6b4300,
      emissiveIntensity: 0.42,
    });
    const baseTitaniumMat = new THREE.MeshStandardMaterial({
      color: 0xedf4fc,
      roughness: 0.34,
      metalness: 0.26,
    });
    const homeHaloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.10, 1.35, 1.75), // Electric neon-cyan holo ring
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const awayHaloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.75, 0.88, 0.12), // Blazing esports orange-gold holo ring
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const xs = [-HOOP_SPACING_X, 0, HOOP_SPACING_X];
    const scalesY = [0.95, 1.32, 1.08]; // left, tall center, right
    const electricMatBase = new THREE.MeshBasicMaterial({
      color: 0x4df8ff,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
    });

    for (const team of ['home', 'away'] as const) {
      const z = team === 'home' ? GOAL_Z : -GOAL_Z;
      const haloMat = team === 'home' ? homeHaloMat : awayHaloMat;
      for (let i = 0; i < 3; i++) {
        const sy = scalesY[i];
        const ringCenterY = 14.6 * sy;
        const ringRadius = 3.2 * 1.15 * 1.30; // +30% enlarged diameter for clearer Power/Finesse targets
        const poleH = ringCenterY - ringRadius;

        const hoopGroup = new THREE.Group();
        hoopGroup.position.set(xs[i], 0, z);

        // Clean titanium-white & championship gold pedestal base
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 1.32, 1.25, 8), baseTitaniumMat);
        ped.position.y = 0.625;
        ped.castShadow = true;
        ped.receiveShadow = true;
        hoopGroup.add(ped);

        const collar = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.16, 8, 18), goldMat);
        collar.rotation.x = Math.PI / 2;
        collar.position.y = 1.3;
        hoopGroup.add(collar);

        // Crisp neon LED collar at pedestal base
        const baseGlow = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.09, 6, 24), haloMat);
        baseGlow.rotation.x = Math.PI / 2;
        baseGlow.position.y = 0.25;
        hoopGroup.add(baseGlow);

        // Slender gleaming golden vertical shaft
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.30, poleH, 12), goldMat);
        pole.position.y = poleH * 0.5;
        pole.castShadow = true;
        hoopGroup.add(pole);

        // Gleaming metallic golden hoop ring
        const ring = new THREE.Mesh(new THREE.TorusGeometry(ringRadius, 0.28, 16, 48), goldMat);
        ring.position.y = ringCenterY;
        ring.castShadow = true;
        hoopGroup.add(ring);

        // Sharp inner neon esports energy ring so target hoops pop unmistakably against any sky
        const innerHalo = new THREE.Mesh(new THREE.TorusGeometry(ringRadius - 0.34, 0.085, 8, 48), haloMat);
        innerHalo.position.y = ringCenterY;
        hoopGroup.add(innerHalo);

        // Translucent hard-light energy aperture membrane (clear center, crisp glowing cyan/orange rim)
        const fieldMat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          uniforms: {
            uColor: { value: new THREE.Color(team === 'home' ? 0x00e5ff : 0xff9c00) },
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
            varying vec2 vUv;
            void main() {
              vec2 p = vUv * 2.0 - 1.0;
              float r = length(p);
              if (r > 1.0) discard;
              float rim = smoothstep(0.62, 0.98, r);
              float ringLine = smoothstep(0.06, 0.015, abs(r - 0.86));
              float alpha = rim * 0.24 + ringLine * 0.36;
              if (alpha < 0.01) discard;
              vec3 col = uColor * (1.25 + ringLine * 0.65);
              gl_FragColor = vec4(col, alpha);
            }
          `,
        });
        const energyField = new THREE.Mesh(new THREE.CircleGeometry(ringRadius - 0.32, 40), fieldMat);
        energyField.position.y = ringCenterY;
        hoopGroup.add(energyField);

        this.group.add(hoopGroup);

        // Electrified conductive lightning ring overlay
        const elecRing = new THREE.Mesh(
          new THREE.TorusGeometry(ringRadius + 0.42, 0.30, 10, 40),
          electricMatBase.clone()
        );
        elecRing.position.set(xs[i], ringCenterY, z);
        this.group.add(elecRing);

        this.hoops.push({
          team,
          index: i,
          position: new THREE.Vector3(xs[i], 0, z),
          ringCenter: new THREE.Vector3(xs[i], ringCenterY, z),
          ringRadius,
          electrified: false,
          electricTimer: 4 + Math.random() * 8,
          electricMesh: elecRing,
        });
      }
    }
  }

  private setupBarrierDome(): void {
    const geo = new THREE.SphereGeometry(1, 64, 36, 0, Math.PI * 2, 0, Math.PI * 0.52);
    geo.scale(DOME_RX, DOME_HEIGHT, DOME_RZ);

    // Sharp, crisp high-saturation neon-cyan hexagonal esports barrier dome (zero polar UV pinch!)
    this.barrierMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPlayerPos: { value: new THREE.Vector3(0, 20, 0) },
        uRipplePos: { value: new THREE.Vector3(0, 200, 0) },
        uRippleTime: { value: 99 },
        uNightBoost: { value: 1.0 },
        uColor: { value: new THREE.Color(0x00eaff) },
        uRimColor: { value: new THREE.Color(0xb8faff) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uPlayerPos;
        uniform vec3 uRipplePos;
        uniform float uRippleTime;
        uniform float uNightBoost;
        uniform vec3 uColor;
        uniform vec3 uRimColor;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        // Crisp 2D hexagonal distance field
        float hexDist(vec2 p) {
          p = abs(p);
          float c = dot(p, normalize(vec2(1.0, 1.7320508)));
          return max(c, p.x);
        }

        float hexGrid(vec2 uv) {
          vec2 r = vec2(1.0, 1.7320508);
          vec2 h = r * 0.5;
          vec2 a = mod(uv, r) - h;
          vec2 b = mod(uv - h, r) - h;
          vec2 gv = dot(a, a) < dot(b, b) ? a : b;
          float d = 0.5 - hexDist(gv);
          return smoothstep(0.072, 0.012, d);
        }

        void main() {
          // Blend cylindrical side hex grid with planar top-cap hex grid to eliminate zenith polar UV pinching
          float normY = clamp(vWorldPos.y / ${DOME_HEIGHT.toFixed(1)}, 0.0, 1.0);
          float topBlend = smoothstep(0.68, 0.90, normY);
          float sideHex = hexGrid(vUv * vec2(112.0, 48.0));
          float topHex = hexGrid(vWorldPos.xz * 0.085);
          float hexEdge = mix(sideHex, topHex, topBlend);
          float scan = 0.84 + 0.16 * sin(uTime * 3.4 + vWorldPos.y * 0.085 + vWorldPos.x * 0.02);

          // Nearly invisible at low altitude so castle & mountains stay unobstructed
          float altMask = smoothstep(55.0, 142.0, vWorldPos.y);

          // Proximity reveal near player
          float distToPlayer = distance(vWorldPos, uPlayerPos);
          float prox = smoothstep(54.0, 8.0, distToPlayer);

          // Contact ripple wave (blazing orange-gold esports shield impact)
          float rDist = distance(vWorldPos, uRipplePos);
          float wave = exp(-abs(rDist - uRippleTime * 54.0) * 0.18) * exp(-uRippleTime * 1.6);

          // Crisp geometric zenith energy arch
          float bandGlow = smoothstep(105.0, 168.0, vWorldPos.y) * (0.18 + hexEdge * 0.92);

          float alpha = (
            bandGlow * 0.08 +
            altMask * hexEdge * 0.05 +
            prox * (0.20 + hexEdge * 0.90) +
            wave * (0.62 + hexEdge * 1.0)
          ) * scan * uNightBoost;

          alpha = clamp(alpha, 0.0, 0.95);
          if (alpha < 0.012) discard;

          vec3 col = mix(uColor, uRimColor, hexEdge * 0.65) * 1.15;
          col = mix(col, vec3(1.0, 0.68, 0.12), wave * 0.9);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const dome = new THREE.Mesh(geo, this.barrierMat);
    dome.position.y = 0;
    this.group.add(dome);
  }

  public triggerBarrierRipple(pos: THREE.Vector3): void {
    this.barrierMat.uniforms.uRipplePos.value.copy(pos);
    this.barrierMat.uniforms.uRippleTime.value = 0;
  }

  private createWeatherParticleTexture(isRain: boolean): THREE.CanvasTexture {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size * 0.5;
    const cy = size * 0.5;

    if (isRain) {
      // Sleek slanted raindrop streak
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.14);
      const grad = ctx.createLinearGradient(0, -size * 0.46, 0, size * 0.46);
      grad.addColorStop(0.0, 'rgba(200, 235, 255, 0.0)');
      grad.addColorStop(0.35, 'rgba(215, 242, 255, 0.72)');
      grad.addColorStop(0.82, 'rgba(245, 252, 255, 0.96)');
      grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(-3.2, -size * 0.46, 6.4, size * 0.92);
      ctx.restore();
    } else {
      // Soft glowing snowflake puff
      const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, size * 0.46);
      grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.98)');
      grad.addColorStop(0.45, 'rgba(232, 246, 255, 0.72)');
      grad.addColorStop(1.0, 'rgba(210, 235, 255, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private setupWeatherParticles(): void {
    const wxSpan = DOME_RX * 2.2;
    const wyMax = DOME_HEIGHT * 0.95;
    const wzSpan = DOME_RZ * 2.2;

    // Rain particles
    const rainCount = 3600;
    const rainPos = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * wxSpan;
      rainPos[i * 3 + 1] = Math.random() * wyMax;
      rainPos[i * 3 + 2] = (Math.random() - 0.5) * wzSpan;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainMat = new THREE.PointsMaterial({
      color: 0xd0ecff,
      map: this.createWeatherParticleTexture(true),
      size: 1.65,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(rainGeo, rainMat);
    this.rainPoints.visible = false;
    this.scene.add(this.rainPoints);

    // Snow particles
    const snowCount = 2900;
    const snowPos = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * wxSpan;
      snowPos[i * 3 + 1] = Math.random() * wyMax;
      snowPos[i * 3 + 2] = (Math.random() - 0.5) * wzSpan;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    const snowMat = new THREE.PointsMaterial({
      color: 0xffffff,
      map: this.createWeatherParticleTexture(false),
      size: 1.55,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.snowPoints = new THREE.Points(snowGeo, snowMat);
    this.snowPoints.visible = false;
    this.scene.add(this.snowPoints);
  }

  private getEnvPreset(timeOfDay: TimeOfDay, weather: WeatherType) {
    const isStorm = weather === 'storm';
    const isSnow = weather === 'snow';
    if (timeOfDay === 'morning') {
      return {
        skyTop: isStorm ? 0x162a45 : isSnow ? 0x4086d6 : 0x1278f5,
        skyHorizon: isStorm ? 0x4a6988 : isSnow ? 0xd2edff : 0xb4ecff,
        skySun: isStorm ? 0x7aa4cc : isSnow ? 0xeef8ff : 0xfff7d6,
        skyCloud: isStorm ? 0x485f78 : isSnow ? 0xeaf4ff : 0xffffff,
        cloudOpacity: isStorm ? 0.84 : isSnow ? 0.72 : 0.62,
        hemiSky: isStorm ? 0xb4d4f0 : isSnow ? 0xebf6ff : 0xe4f7ff,
        hemiGround: isStorm ? 0x2c5c42 : isSnow ? 0x7ba4be : 0x3f9154,
        hemiIntensity: isStorm ? 1.25 : isSnow ? 1.76 : 1.78,
        dirColor: isStorm ? 0xc8e4ff : isSnow ? 0xf2faff : 0xfffaf0,
        dirIntensity: isStorm ? 1.48 : isSnow ? 2.25 : 3.05,
        dirPos: [-150, 225, -110] as [number, number, number],
        barrierBoost: isStorm ? 1.45 : 1.18,
        floodIntensity: isStorm ? 640 : 0,
        floodConeOpacity: 0.0,
        godRayColor: 0xfff6d4,
        godRayOpacity: isStorm || isSnow ? 0.0 : 0.30,
        fogColor: isStorm ? 0x456280 : isSnow ? 0xcce8fa : 0xaee2ff,
        fogDensity: isStorm ? 0.0021 : isSnow ? 0.0018 : 0.00058,
      };
    }
    if (timeOfDay === 'dusk') {
      return {
        skyTop: isStorm ? 0x181c38 : isSnow ? 0x2a3b6e : 0x232678,
        skyHorizon: isStorm ? 0x585272 : isSnow ? 0xa2bce0 : 0xff8c38,
        skySun: isStorm ? 0x927c92 : isSnow ? 0xd6e6ff : 0xffb84d,
        skyCloud: isStorm ? 0x4b4866 : isSnow ? 0xd0def2 : 0xffd19e,
        cloudOpacity: isStorm ? 0.84 : isSnow ? 0.72 : 0.62,
        hemiSky: isStorm ? 0xa2b2d4 : isSnow ? 0xd2e2fa : 0xffd5a8,
        hemiGround: isStorm ? 0x2c3040 : isSnow ? 0x5a7088 : 0x444236,
        hemiIntensity: isStorm ? 1.18 : isSnow ? 1.52 : 1.62,
        dirColor: isStorm ? 0xbfb2cc : isSnow ? 0xe0ecff : 0xffaa4d,
        dirIntensity: isStorm ? 1.4 : isSnow ? 2.1 : 3.05,
        dirPos: [-200, 96, -135] as [number, number, number],
        barrierBoost: isStorm ? 1.68 : 1.42,
        floodIntensity: isStorm ? 900 : 0,
        floodConeOpacity: 0.0,
        godRayColor: 0xffbc68,
        godRayOpacity: isStorm || isSnow ? 0.0 : 0.28,
        fogColor: isStorm ? 0x4b4e6a : isSnow ? 0x94aed2 : 0xe08a58,
        fogDensity: isStorm ? 0.0022 : isSnow ? 0.0018 : 0.00072,
      };
    }
    // Night (Electric High-Saturation Esports Arena Night)
    return {
      skyTop: isStorm ? 0x050b1c : isSnow ? 0x0c1b3b : 0x06102b,
      skyHorizon: isStorm ? 0x142644 : isSnow ? 0x2a4b7c : 0x14386e,
      skySun: isStorm ? 0x5882b5 : isSnow ? 0xb8d8ff : 0x70c4ff,
      skyCloud: isStorm ? 0x1d3152 : isSnow ? 0x3d5c8c : 0x244270,
      cloudOpacity: isStorm ? 0.80 : isSnow ? 0.62 : 0.44,
      hemiSky: isStorm ? 0x7aa4d4 : isSnow ? 0xb0d4ff : 0x8cc8ff,
      hemiGround: isStorm ? 0x1d3632 : isSnow ? 0x3d5870 : 0x24483a,
      hemiIntensity: isStorm ? 1.18 : isSnow ? 1.45 : 1.38,
      dirColor: isStorm ? 0x96bced : isSnow ? 0xd4e8ff : 0xb2dcff,
      dirIntensity: isStorm ? 1.25 : isSnow ? 1.75 : 1.92,
      dirPos: [95, 195, -95] as [number, number, number],
      barrierBoost: isStorm ? 2.25 : 2.0,
      floodIntensity: isStorm ? 1950 : isSnow ? 1680 : 1650,
      floodConeOpacity: isStorm ? 0.20 : isSnow ? 0.16 : 0.15,
      godRayColor: 0x78c8ff,
      godRayOpacity: 0.0,
      fogColor: isStorm ? 0x122138 : isSnow ? 0x244068 : 0x10264c,
      fogDensity: isStorm ? 0.0022 : isSnow ? 0.0019 : 0.0013,
    };
  }

  private readonly tmpColA = new THREE.Color();
  private readonly tmpColB = new THREE.Color();
  private readonly tmpColC = new THREE.Color();

  private blendHex(cClear: number, cStorm: number, cSnow: number, wClear: number, wStorm: number, wSnow: number, out: THREE.Color): void {
    this.tmpColA.setHex(cClear);
    this.tmpColB.setHex(cStorm);
    this.tmpColC.setHex(cSnow);
    out.setRGB(
      this.tmpColA.r * wClear + this.tmpColB.r * wStorm + this.tmpColC.r * wSnow,
      this.tmpColA.g * wClear + this.tmpColB.g * wStorm + this.tmpColC.g * wSnow,
      this.tmpColA.b * wClear + this.tmpColB.b * wStorm + this.tmpColC.b * wSnow
    );
  }

  public applyBlendedEnvironment(
    timeOfDay: TimeOfDay,
    clearWeight: number,
    stormWeight: number,
    snowWeight: number,
    pitchWetness: number
  ): void {
    const sum = Math.max(0.0001, clearWeight + stormWeight + snowWeight);
    const wC = clearWeight / sum;
    const wR = stormWeight / sum;
    const wS = snowWeight / sum;

    const pClear = this.getEnvPreset(timeOfDay, 'clear');
    const pStorm = this.getEnvPreset(timeOfDay, 'storm');
    const pSnow = this.getEnvPreset(timeOfDay, 'snow');

    // Sky uniforms
    this.blendHex(pClear.skyTop, pStorm.skyTop, pSnow.skyTop, wC, wR, wS, this.skyMat.uniforms.uTopColor.value);
    this.blendHex(pClear.skyHorizon, pStorm.skyHorizon, pSnow.skyHorizon, wC, wR, wS, this.skyMat.uniforms.uHorizonColor.value);
    this.blendHex(pClear.skySun, pStorm.skySun, pSnow.skySun, wC, wR, wS, this.skyMat.uniforms.uSunColor.value);
    this.blendHex(pClear.skyCloud, pStorm.skyCloud, pSnow.skyCloud, wC, wR, wS, this.skyMat.uniforms.uCloudColor.value);
    this.skyMat.uniforms.uCloudOpacity.value =
      pClear.cloudOpacity * wC + pStorm.cloudOpacity * wR + pSnow.cloudOpacity * wS;

    // Sync soft puffy billboard cloud tint & opacity with sky/weather preset
    const cloudTint = this.skyMat.uniforms.uCloudColor.value as THREE.Color;
    const cloudOpMult = THREE.MathUtils.clamp((this.skyMat.uniforms.uCloudOpacity.value as number) / 0.62, 0.45, 1.25);
    for (const cs of this.cloudSprites) {
      cs.mat.color.copy(cloudTint);
      cs.mat.opacity = Math.min(0.92, cs.baseOpacity * cloudOpMult);
    }

    // Directional & Hemisphere lights
    this.blendHex(pClear.hemiSky, pStorm.hemiSky, pSnow.hemiSky, wC, wR, wS, this.hemiLight.color);
    this.blendHex(pClear.hemiGround, pStorm.hemiGround, pSnow.hemiGround, wC, wR, wS, this.hemiLight.groundColor);
    this.baseHemiIntensity = pClear.hemiIntensity * wC + pStorm.hemiIntensity * wR + pSnow.hemiIntensity * wS;

    this.blendHex(pClear.dirColor, pStorm.dirColor, pSnow.dirColor, wC, wR, wS, this.dirLight.color);
    this.baseDirIntensity = pClear.dirIntensity * wC + pStorm.dirIntensity * wR + pSnow.dirIntensity * wS;
    this.dirLight.position.set(pClear.dirPos[0], pClear.dirPos[1], pClear.dirPos[2]);

    this.barrierMat.uniforms.uNightBoost.value =
      pClear.barrierBoost * wC + pStorm.barrierBoost * wR + pSnow.barrierBoost * wS;

    // Stadium floodlights & cones
    const floodInt = pClear.floodIntensity * wC + pStorm.floodIntensity * wR + pSnow.floodIntensity * wS;
    const coneOp = pClear.floodConeOpacity * wC + pStorm.floodConeOpacity * wR + pSnow.floodConeOpacity * wS;
    for (const pl of this.floodLights) pl.intensity = floodInt;
    for (const cone of this.floodCones) (cone.material as THREE.MeshBasicMaterial).opacity = coneOp;

    // God rays smoothly fade in/out
    const rayOp = pClear.godRayOpacity * wC + pStorm.godRayOpacity * wR + pSnow.godRayOpacity * wS;
    this.godRaysGroup.visible = rayOp > 0.008;
    for (const m of this.godRayMats) {
      m.color.setHex(pClear.godRayColor);
      m.opacity = rayOp;
    }

    // Pitch surface wetness/roughness/metalness & frosty look
    const wet = THREE.MathUtils.clamp(pitchWetness, 0, 1);
    const frost = THREE.MathUtils.clamp(wS, 0, 1);
    const dry = Math.max(0, 1 - Math.max(wet, frost));
    const normSum = Math.max(0.0001, dry + wet + frost);
    const pDry = dry / normSum;
    const pWet = wet / normSum;
    const pFrost = frost / normSum;

    this.blendHex(0xffffff, 0x99aeb8, 0xd6ecff, pDry, pWet, pFrost, this.pitchMat.color);
    this.pitchMat.roughness = 0.84 * pDry + 0.18 * pWet + 0.66 * pFrost;
    this.pitchMat.metalness = 0.03 * pDry + 0.34 * pWet + 0.06 * pFrost;

    // Frost tint on outer ground & tent roofs
    for (const sm of this.snowCapMats) {
      sm.emissive.setRGB(0.157 * frost, 0.227 * frost, 0.29 * frost);
    }

    // Rain & Snow particle smooth opacity fade
    const rainMat = this.rainPoints.material as THREE.PointsMaterial;
    rainMat.opacity = 0.74 * wR;
    this.rainPoints.visible = wR > 0.01;

    const snowMat = this.snowPoints.material as THREE.PointsMaterial;
    snowMat.opacity = 0.88 * wS;
    this.snowPoints.visible = wS > 0.01;

    // Atmospheric fog (mutate in-place to avoid per-frame allocations)
    const fogDensity = pClear.fogDensity * wC + pStorm.fogDensity * wR + pSnow.fogDensity * wS;
    if (!(this.scene.fog instanceof THREE.FogExp2)) {
      this.scene.fog = new THREE.FogExp2(pClear.fogColor, fogDensity);
    }
    const fog = this.scene.fog as THREE.FogExp2;
    this.blendHex(pClear.fogColor, pStorm.fogColor, pSnow.fogColor, wC, wR, wS, fog.color);
    fog.density = fogDensity;

    // Apply intensities (preserving active lightning flash)
    this.hemiLight.intensity = this.baseHemiIntensity + this.lightningFlash * 2.2;
    this.dirLight.intensity = this.baseDirIntensity + this.lightningFlash * 4.5;
  }

  public applyEnvironment(timeOfDay: TimeOfDay, weather: WeatherType): void {
    const wC = weather === 'clear' ? 1 : 0;
    const wR = weather === 'storm' ? 1 : 0;
    const wS = weather === 'snow' ? 1 : 0;
    this.applyBlendedEnvironment(timeOfDay, wC, wR, wS, wR);
  }

  /** Boost a house hex color for UnrealBloomPass visibility (handles dark onyx gracefully) */
  private boostFireworkColor(hex: number, multiplier: number): THREE.Color {
    const c = new THREE.Color(hex);
    const luma = c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
    if (luma < 0.14) {
      // Dark onyx accent (e.g. TERRA secondary): lift into a warm shimmering obsidian-gold gleam so it blooms cleanly
      c.setRGB(0.68, 0.56, 0.34);
    }
    c.multiplyScalar(multiplier);
    return c;
  }

  private spawnStarBurst(
    origin: THREE.Vector3,
    primaryHex: number,
    secondaryHex: number,
    count: number,
    speedMin: number,
    speedMax: number,
    baseSize: number,
    maxLife: number,
    drag = 1.6,
    gravity = 11.5,
    twinkle = true
  ): void {
    const pos = new Float32Array(count * 3);
    const cols = new Float32Array(count * 3);
    const vels = new Float32Array(count * 3);
    const c1 = this.boostFireworkColor(primaryHex, 1.55);
    const c2 = this.boostFireworkColor(secondaryHex, 1.45);
    const cCore = new THREE.Color(1.45, 1.38, 1.18);

    for (let i = 0; i < count; i++) {
      pos[i * 3] = origin.x + (Math.random() - 0.5) * 0.6;
      pos[i * 3 + 1] = origin.y + (Math.random() - 0.5) * 0.6;
      pos[i * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.6;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      vels[i * 3] = Math.sin(phi) * Math.cos(theta) * spd;
      vels[i * 3 + 1] = Math.cos(phi) * spd + 5.5;
      vels[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * spd;
      const mod = i % 7;
      const c = mod === 0 ? cCore : mod % 2 === 1 ? c1 : c2;
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const mat = new THREE.PointsMaterial({
      size: baseSize,
      map: this.fireworkStarTex,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const pts = new THREE.Points(geo, mat);
    this.scene.add(pts);
    this.fireworkBursts.push({
      points: pts,
      vels,
      drag,
      gravity,
      twinkle,
      baseSize,
      life: 0,
      maxLife,
    });
  }

  private spawnShockwaveRing(
    origin: THREE.Vector3,
    hex: number,
    delay: number,
    maxLife: number,
    startScale: number,
    endScale: number,
    rotX = 0,
    rotY = 0
  ): void {
    const geo = new THREE.TorusGeometry(1.0, 0.085, 10, 48);
    const col = this.boostFireworkColor(hex, 1.65);
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    mesh.rotation.set(rotX, rotY, 0);
    mesh.scale.setScalar(startScale);
    mesh.visible = delay <= 0;
    this.scene.add(mesh);
    this.shockwaveRings.push({
      mesh,
      delay,
      life: 0,
      maxLife,
      startScale,
      endScale,
      baseOpacity: 0.95,
    });
  }

  private spawnFlashLight(origin: THREE.Vector3, hex: number, peakIntensity: number, distance: number, maxLife: number): void {
    const col = this.boostFireworkColor(hex, 1.15);
    const light = new THREE.PointLight(col, peakIntensity, distance, 1.45);
    light.position.copy(origin);
    this.scene.add(light);
    this.fireworkLights.push({ light, life: 0, maxLife, peakIntensity });
  }

  private spawnStandRocket(
    launchPos: THREE.Vector3,
    apexPos: THREE.Vector3,
    delay: number,
    flightTime: number,
    primaryHex: number,
    secondaryHex: number,
    burstScale: number
  ): void {
    const headCol = this.boostFireworkColor(secondaryHex, 1.8);
    const headGeo = new THREE.SphereGeometry(0.65, 8, 6);
    const headMat = new THREE.MeshBasicMaterial({
      color: headCol,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const head = new THREE.Mesh(headGeo, headMat);
    head.position.copy(launchPos);
    head.visible = false;
    this.scene.add(head);

    const trailLen = 18;
    const trailHistory: THREE.Vector3[] = [];
    const trailArr = new Float32Array(trailLen * 3);
    const trailCols = new Float32Array(trailLen * 3);
    const cHead = this.boostFireworkColor(secondaryHex, 1.7);
    const cTail = this.boostFireworkColor(primaryHex, 1.1);
    const tmpCol = new THREE.Color();
    for (let i = 0; i < trailLen; i++) {
      trailHistory.push(launchPos.clone());
      trailArr[i * 3] = launchPos.x;
      trailArr[i * 3 + 1] = launchPos.y;
      trailArr[i * 3 + 2] = launchPos.z;
      const t = i / (trailLen - 1);
      tmpCol.copy(cHead).lerp(cTail, t).multiplyScalar(1 - t * 0.72);
      trailCols[i * 3] = tmpCol.r;
      trailCols[i * 3 + 1] = tmpCol.g;
      trailCols[i * 3 + 2] = tmpCol.b;
    }
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailArr, 3));
    trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCols, 3));
    const trailMat = new THREE.PointsMaterial({
      size: 2.3,
      map: this.fireworkStarTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const trailPoints = new THREE.Points(trailGeo, trailMat);
    trailPoints.visible = false;
    this.scene.add(trailPoints);

    // Ballistic initial velocity to reach apexPos in flightTime under gentle gravity (g = 18)
    const g = 18;
    const vel = new THREE.Vector3(
      (apexPos.x - launchPos.x) / flightTime,
      (apexPos.y - launchPos.y + 0.5 * g * flightTime * flightTime) / flightTime,
      (apexPos.z - launchPos.z) / flightTime
    );

    this.fireworkRockets.push({
      head,
      trailPoints,
      trailHistory,
      pos: launchPos.clone(),
      vel,
      delay,
      life: 0,
      flightTime,
      primaryHex,
      secondaryHex,
      burstScale,
    });
  }

  public spawnGoalFireworks(
    origin: THREE.Vector3,
    primaryHex: number,
    secondaryHex: number,
    isPowerShot = false
  ): void {
    const scale = isPowerShot ? 1.28 : 1.0;

    // 1. Expanding magical shockwave rings through the scored hoop
    this.spawnShockwaveRing(origin, primaryHex, 0.0, 0.72, 3.2, 26 * scale, 0, 0);
    this.spawnShockwaveRing(origin, secondaryHex, 0.09, 0.85, 2.8, 32 * scale, 0.28, 0.18);
    this.spawnShockwaveRing(origin, primaryHex, 0.17, 0.95, 2.4, 22 * scale, Math.PI * 0.48, 0);

    // 2. Immediate vibrant star/sparkle burst at the scored hoop + shimmering willow glitter layer
    this.spawnStarBurst(
      origin,
      primaryHex,
      secondaryHex,
      isPowerShot ? 240 : 190,
      14 * scale,
      36 * scale,
      isPowerShot ? 3.8 : 3.2,
      1.95,
      1.75,
      12.0,
      true
    );
    this.spawnStarBurst(
      origin,
      secondaryHex,
      primaryHex,
      isPowerShot ? 95 : 70,
      5,
      16 * scale,
      2.4,
      2.45,
      2.4,
      6.2,
      true
    );

    // 3. Brief dynamic point-light flash at the scored hoop illuminating nearby grass pitch & golden hoops
    this.spawnFlashLight(origin, primaryHex, isPowerShot ? 3200 : 2300, 120, 0.95);
    this.spawnFlashLight(
      new THREE.Vector3(origin.x, Math.max(6, origin.y - 6), origin.z),
      secondaryHex,
      isPowerShot ? 1800 : 1300,
      95,
      0.65
    );

    // 4. Staggered rising firework trails launching from stadium stands & bursting above the stands
    const isNearGoal = Math.abs(origin.z) > GOAL_Z * 0.55;
    const zSign = origin.z >= 0 ? 1 : -1;
    const rocketSpecs: Array<{ lx: number; lz: number; ax: number; ay: number; az: number; delay: number; dur: number }> = isNearGoal
      ? [
          { lx: -ARENA_RX * 0.62, lz: zSign * (ARENA_RZ * 0.86), ax: -ARENA_RX * 0.48, ay: 74, az: zSign * (ARENA_RZ * 0.92), delay: 0.04, dur: 0.46 },
          { lx: ARENA_RX * 0.62, lz: zSign * (ARENA_RZ * 0.86), ax: ARENA_RX * 0.48, ay: 76, az: zSign * (ARENA_RZ * 0.92), delay: 0.12, dur: 0.50 },
          { lx: -ARENA_RX * 0.26, lz: zSign * (ARENA_RZ + 4), ax: -ARENA_RX * 0.22, ay: 84, az: zSign * (ARENA_RZ + 8), delay: 0.24, dur: 0.54 },
          { lx: ARENA_RX * 0.28, lz: zSign * (ARENA_RZ + 4), ax: ARENA_RX * 0.24, ay: 86, az: zSign * (ARENA_RZ + 8), delay: 0.34, dur: 0.56 },
          { lx: 0, lz: zSign * (ARENA_RZ + 10), ax: 0, ay: 94, az: zSign * (ARENA_RZ + 12), delay: 0.48, dur: 0.58 },
        ]
      : [
          { lx: -ARENA_RX - 8, lz: -ARENA_RZ * 0.44, ax: -ARENA_RX - 2, ay: 78, az: -ARENA_RZ * 0.38, delay: 0.05, dur: 0.50 },
          { lx: ARENA_RX + 8, lz: -ARENA_RZ * 0.44, ax: ARENA_RX + 2, ay: 80, az: -ARENA_RZ * 0.38, delay: 0.15, dur: 0.52 },
          { lx: -ARENA_RX - 8, lz: ARENA_RZ * 0.44, ax: -ARENA_RX - 2, ay: 78, az: ARENA_RZ * 0.38, delay: 0.25, dur: 0.52 },
          { lx: ARENA_RX + 8, lz: ARENA_RZ * 0.44, ax: ARENA_RX + 2, ay: 80, az: ARENA_RZ * 0.38, delay: 0.35, dur: 0.54 },
          { lx: 0, lz: -ARENA_RZ - 8, ax: 0, ay: 94, az: -ARENA_RZ - 4, delay: 0.46, dur: 0.58 },
        ];

    if (isPowerShot && isNearGoal) {
      rocketSpecs.push(
        { lx: -ARENA_RX * 0.86, lz: zSign * (ARENA_RZ * 0.68), ax: -ARENA_RX * 0.74, ay: 72, az: zSign * (ARENA_RZ * 0.74), delay: 0.60, dur: 0.50 },
        { lx: ARENA_RX * 0.86, lz: zSign * (ARENA_RZ * 0.68), ax: ARENA_RX * 0.74, ay: 72, az: zSign * (ARENA_RZ * 0.74), delay: 0.66, dur: 0.50 }
      );
    }

    for (let i = 0; i < rocketSpecs.length; i++) {
      const rs = rocketSpecs[i];
      const swap = i % 2 === 1;
      this.spawnStandRocket(
        new THREE.Vector3(rs.lx, 22, rs.lz),
        new THREE.Vector3(rs.ax, rs.ay, rs.az),
        rs.delay,
        rs.dur,
        swap ? secondaryHex : primaryHex,
        swap ? primaryHex : secondaryHex,
        scale
      );
    }
  }

  /** Pick a dramatic random stadium location for a dynamic storm lightning strike */
  private pickLightningStrikeTarget(): THREE.Vector3 {
    const roll = Math.random();
    if (roll < 0.30) {
      // Near center circle
      const ang = Math.random() * Math.PI * 2;
      const rad = 8 + Math.random() * 42;
      return new THREE.Vector3(Math.cos(ang) * rad, 0, Math.sin(ang) * rad * 1.2);
    }
    if (roll < 0.56) {
      // Penalty box edge
      const side = Math.random() < 0.5 ? -1 : 1;
      return new THREE.Vector3(
        (Math.random() - 0.5) * 110,
        0,
        side * (GOAL_Z - 54 + (Math.random() - 0.5) * 32)
      );
    }
    if (roll < 0.80) {
      // Sidelines
      const side = Math.random() < 0.5 ? -1 : 1;
      return new THREE.Vector3(
        side * (ARENA_RX * 0.74 + (Math.random() - 0.5) * 18),
        0,
        (Math.random() - 0.5) * 240
      );
    }
    // Stand tower tops (20 towers around perimeter)
    const idx = Math.floor(Math.random() * 20);
    const angle = (idx / 20) * Math.PI * 2 + 0.12;
    const rx = ARENA_RX + 18.5;
    const rz = ARENA_RZ + 18.5;
    const towerH = 48 + (idx % 3) * 7;
    return new THREE.Vector3(Math.cos(angle) * rx, towerH + 28, Math.sin(angle) * rz);
  }

  private addBoltSegment(
    parent: THREE.Group,
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    coreRadius: number,
    glowRadius: number,
    coreMat: THREE.MeshBasicMaterial,
    glowMat: THREE.MeshBasicMaterial
  ): void {
    const dir = new THREE.Vector3().subVectors(p1, p0);
    const len = dir.length();
    if (len < 0.05) return;
    const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());

    const coreMesh = new THREE.Mesh(new THREE.CylinderGeometry(coreRadius * 0.85, coreRadius, len + 0.25, 6, 1, true), coreMat);
    coreMesh.position.copy(mid);
    coreMesh.quaternion.copy(quat);
    parent.add(coreMesh);

    const glowMesh = new THREE.Mesh(new THREE.CylinderGeometry(glowRadius * 0.85, glowRadius, len + 0.35, 6, 1, true), glowMat);
    glowMesh.position.copy(mid);
    glowMesh.quaternion.copy(quat);
    parent.add(glowMesh);
  }

  /**
   * Spawns a vivid 3D jagged cyan-white lightning bolt striking down into the stadium,
   * complete with 0.15s full-stadium flash, blue arc sparks, rising smoke, and a glowing scorch mark.
   */
  public spawnLightningStrike(customTarget?: THREE.Vector3): THREE.Vector3 {
    const target = customTarget ? customTarget.clone() : this.pickLightningStrikeTarget();
    const startY = DOME_HEIGHT - 4;
    const startPos = new THREE.Vector3(
      target.x + (Math.random() - 0.5) * 32,
      startY,
      target.z + (Math.random() - 0.5) * 32
    );

    const boltGroup = new THREE.Group();
    // Bright HDR cyan-white core (> 1.0 so UnrealBloomPass blooms vividly)
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 2.8, 3.2),
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const glowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.35, 1.35, 2.2),
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // Build main jagged trunk from cloud top to impact point
    const segments = 18;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const p = new THREE.Vector3().lerpVectors(startPos, target, t);
      if (i > 0 && i < segments) {
        const jitterAmp = Math.sin(t * Math.PI) * 9.5;
        p.x += (Math.random() - 0.5) * jitterAmp * 2;
        p.z += (Math.random() - 0.5) * jitterAmp * 2;
      }
      pts.push(p);
    }

    for (let i = 0; i < segments; i++) {
      const taper = 1.0 - (i / segments) * 0.25;
      this.addBoltSegment(boltGroup, pts[i], pts[i + 1], 0.55 * taper, 1.85 * taper, coreMat, glowMat);
    }

    // Add 3 jagged branching forks splitting mid-way down
    const forkIndices = [4, 8, 12];
    for (const fi of forkIndices) {
      let cur = pts[fi].clone();
      const forkDirX = (Math.random() - 0.5) * 2;
      const forkDirZ = (Math.random() - 0.5) * 2;
      const forkSteps = 4;
      for (let s = 0; s < forkSteps; s++) {
        const next = cur.clone().add(
          new THREE.Vector3(
            forkDirX * (5 + Math.random() * 5) + (Math.random() - 0.5) * 5,
            -(8 + Math.random() * 7),
            forkDirZ * (5 + Math.random() * 5) + (Math.random() - 0.5) * 5
          )
        );
        if (next.y < 1) next.y = 1;
        const fScale = (1 - s / forkSteps) * 0.6;
        this.addBoltSegment(boltGroup, cur, next, 0.34 * fScale, 1.15 * fScale, coreMat, glowMat);
        cur = next;
      }
    }

    this.scene.add(boltGroup);
    this.activeLightningBolts.push({
      group: boltGroup,
      coreMat,
      glowMat,
      life: 0,
      maxLife: 0.36,
    });

    // Full-stadium 0.15s bright flash illuminating pitch & distant castle silhouette
    this.lightningFlash = 1.0;
    this.lightningFlashHold = 0.15;
    this.lightningStrikeCount += 1;

    // Intense transient point-light at impact & mid-column
    const impactLightPos = target.clone();
    impactLightPos.y += 4.5;
    this.spawnFlashLight(impactLightPos, 0x70eaff, 4600, 185, 0.42);
    this.spawnFlashLight(pts[Math.floor(segments * 0.5)], 0x9ceeff, 3600, 260, 0.32);

    // Blue electric arc sparks bursting outward from impact point
    const sparkOrigin = target.clone();
    sparkOrigin.y += 0.8;
    this.spawnStarBurst(sparkOrigin, 0x36e8ff, 0xe8fbff, 56, 12, 34, 2.9, 0.95, 2.2, 22.0, true);
    this.spawnShockwaveRing(sparkOrigin, 0x45f0ff, 0, 0.48, 1.2, 14.5, Math.PI * 0.5, 0);

    // Rising smoke puffs at impact site
    for (let i = 0; i < 12; i++) {
      const smMat = new THREE.MeshBasicMaterial({
        map: this.smokeTex,
        color: i % 3 === 0 ? 0x9be2ff : 0x6f859e,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const smMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), smMat);
      smMesh.position.set(
        target.x + (Math.random() - 0.5) * 4.5,
        target.y + 1.2 + Math.random() * 1.8,
        target.z + (Math.random() - 0.5) * 4.5
      );
      smMesh.rotation.y = Math.random() * Math.PI * 2;
      this.scene.add(smMesh);
      this.lightningSmokePuffs.push({
        mesh: smMesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 4.2,
          4.5 + Math.random() * 5.2,
          (Math.random() - 0.5) * 4.2
        ),
        life: 0,
        maxLife: 1.5 + Math.random() * 0.9,
        startScale: 0.9 + Math.random() * 0.5,
        endScale: 3.4 + Math.random() * 1.4,
      });
    }

    // Brief glowing scorch mark on the grass pitch
    if (target.y <= 1.2) {
      const scorchGeo = new THREE.PlaneGeometry(11.5, 11.5);
      scorchGeo.rotateX(-Math.PI / 2);
      const scorchMat = new THREE.MeshBasicMaterial({
        map: this.scorchTex,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      });
      const scorchMesh = new THREE.Mesh(scorchGeo, scorchMat);
      scorchMesh.position.set(target.x, 0.09, target.z);
      scorchMesh.rotation.y = Math.random() * Math.PI * 2;
      this.scene.add(scorchMesh);

      const glowGeo = new THREE.RingGeometry(1.4, 4.6, 28);
      glowGeo.rotateX(-Math.PI / 2);
      const emberMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.45, 1.55, 2.2),
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const glowMesh = new THREE.Mesh(glowGeo, emberMat);
      glowMesh.position.set(target.x, 0.11, target.z);
      this.scene.add(glowMesh);

      if (this.lightningScorchMarks.length >= 6) {
        const oldest = this.lightningScorchMarks.shift()!;
        this.scene.remove(oldest.mesh);
        this.scene.remove(oldest.glowMesh);
        oldest.mesh.geometry.dispose();
        (oldest.mesh.material as THREE.Material).dispose();
        oldest.glowMesh.geometry.dispose();
        (oldest.glowMesh.material as THREE.Material).dispose();
      }
      this.lightningScorchMarks.push({
        mesh: scorchMesh,
        glowMesh,
        life: 0,
        maxLife: 4.8,
      });
    }

    return target;
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    weather: WeatherType,
    onLightning?: (strikePos: THREE.Vector3) => void,
    stormWeight?: number,
    snowWeight?: number,
    onLightningWarning?: () => void
  ): number {
    // Update sky & barrier shaders
    this.skyMat.uniforms.uTime.value = elapsed;
    this.skyMat.uniforms.uFlash.value = this.lightningFlash;
    this.barrierMat.uniforms.uTime.value = elapsed;
    this.barrierMat.uniforms.uPlayerPos.value.copy(playerPos);
    this.barrierMat.uniforms.uRippleTime.value += dt;

    // Gently drift soft puffy billboard clouds across the sky dome
    for (const cs of this.cloudSprites) {
      const a = cs.baseAngle + elapsed * cs.driftSpeed;
      cs.sprite.position.set(Math.cos(a) * cs.distX, cs.alt + Math.sin(elapsed * 0.25 + cs.baseAngle) * 3.5, Math.sin(a) * cs.distZ);
    }

    // Animate waterfalls
    for (const wf of this.waterfallMats) {
      wf.uniforms.uTime.value = elapsed;
    }

    // Animate waving flags
    for (const f of this.flags) {
      const phase = (f.userData.basePhase as number) || 0;
      f.rotation.z = Math.sin(elapsed * 4.2 + phase) * 0.08;
      f.rotation.y = Math.sin(elapsed * 3.1 + phase) * 0.14;
    }

    // Flicker burning braziers & rising smoke/embers
    for (const fl of this.brazierFlames) {
      const ph = (fl.userData.phase as number) || 0;
      const s = 0.86 + Math.sin(elapsed * 14 + ph) * 0.16 + Math.cos(elapsed * 23 + ph) * 0.08;
      fl.scale.set(0.92 + Math.sin(elapsed * 11 + ph) * 0.1, s, 0.92 + Math.cos(elapsed * 13 + ph) * 0.1);
    }
    for (let i = 0; i < this.brazierLights.length; i++) {
      this.brazierLights[i].intensity = 28 + Math.sin(elapsed * 13 + i * 2.1) * 7;
    }
    const ePos = this.emberPoints.geometry.attributes.position.array as Float32Array;
    for (let i = 0; i < this.emberPhases.length; i++) {
      const t = (this.emberPhases[i] + elapsed * 0.22) % 1.0;
      const ox = this.emberOrigins[i * 3];
      const oy = this.emberOrigins[i * 3 + 1];
      const oz = this.emberOrigins[i * 3 + 2];
      ePos[i * 3] = ox + Math.sin(elapsed * 2.2 + i) * (0.6 + t * 2.4);
      ePos[i * 3 + 1] = oy + t * 15.0;
      ePos[i * 3 + 2] = oz + Math.cos(elapsed * 1.9 + i) * (0.6 + t * 2.4);
    }
    this.emberPoints.geometry.attributes.position.needsUpdate = true;

    // Twinkle crowd cheering lights
    (this.crowdSparkles.material as THREE.PointsMaterial).opacity = 0.45 + 0.35 * Math.sin(elapsed * 5.2);

    // Update electrified conductive hoops
    for (const h of this.hoops) {
      h.electricTimer -= dt;
      if (h.electricTimer <= 0) {
        h.electrified = !h.electrified;
        h.electricTimer = h.electrified ? 4.5 : 8 + Math.random() * 10;
      }
      const mat = h.electricMesh.material as THREE.MeshBasicMaterial;
      if (h.electrified) {
        mat.opacity = 0.62 + 0.35 * Math.sin(elapsed * 26 + h.index);
        h.electricMesh.rotation.z += dt * 4.5;
      } else {
        mat.opacity = 0;
      }
    }

    const rWeight = stormWeight !== undefined ? stormWeight : weather === 'storm' ? 1 : 0;
    const sWeight = snowWeight !== undefined ? snowWeight : weather === 'snow' ? 1 : 0;

    if (!this.weatherParticlesEnabled) {
      if (this.rainPoints) this.rainPoints.visible = false;
      if (this.snowPoints) this.snowPoints.visible = false;
    }

    // Rain movement (smoothly active whenever rWeight > 0.01)
    if (rWeight > 0.01 && this.rainPoints.visible) {
      const arr = this.rainPoints.geometry.attributes.position.array as Float32Array;
      const fallSpeed = 52 + 22 * rWeight;
      const windDrift = 4 + 5 * rWeight;
      const wxSpan = DOME_RX * 2.2;
      const wyMax = DOME_HEIGHT * 0.95;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= fallSpeed * dt;
        arr[i] += windDrift * dt;
        if (arr[i + 1] < 0) {
          arr[i + 1] = wyMax;
          arr[i] = (Math.random() - 0.5) * wxSpan;
        }
      }
      this.rainPoints.geometry.attributes.position.needsUpdate = true;
    }

    // Dynamic 3D Lightning Strikes every 3–7 seconds during Stormy weather
    // with a 1.2s pre-strike warning cue so flashes, bolts, and thunder stay balanced
    if (rWeight > 0.42) {
      this.lightningTimer -= dt;
      if (!this.lightningWarningFired && this.lightningTimer <= 1.2 && this.lightningTimer > 0) {
        this.lightningWarningFired = true;
        if (onLightningWarning) onLightningWarning();
      }
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 3.0 + Math.random() * 4.0; // 3..7 seconds (~2.5x more frequent)
        this.lightningWarningFired = false;
        const strikePos = this.spawnLightningStrike();
        if (onLightning) onLightning(strikePos);
      }
    } else {
      this.lightningWarningFired = false;
      if (this.lightningTimer < 2.2) {
        this.lightningTimer = 2.2 + Math.random() * 1.4;
      }
    }

    // Full-stadium 0.15s flash hold + rapid decay
    if (this.lightningFlashHold > 0) {
      this.lightningFlashHold = Math.max(0, this.lightningFlashHold - dt);
      this.lightningFlash = 0.88 + Math.sin(elapsed * 95) * 0.12;
      this.dirLight.intensity = this.baseDirIntensity + this.lightningFlash * 5.8;
      this.hemiLight.intensity = this.baseHemiIntensity + this.lightningFlash * 2.8;
    } else if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);
      this.dirLight.intensity = this.baseDirIntensity + this.lightningFlash * 5.2;
      this.hemiLight.intensity = this.baseHemiIntensity + this.lightningFlash * 2.5;
    } else {
      this.dirLight.intensity = this.baseDirIntensity;
      this.hemiLight.intensity = this.baseHemiIntensity;
    }

    // Update active 3D lightning bolts (flicker & fade)
    for (let i = this.activeLightningBolts.length - 1; i >= 0; i--) {
      const bolt = this.activeLightningBolts[i];
      bolt.life += dt;
      if (bolt.life >= bolt.maxLife) {
        this.scene.remove(bolt.group);
        bolt.group.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            (obj as THREE.Mesh).geometry.dispose();
          }
        });
        bolt.coreMat.dispose();
        bolt.glowMat.dispose();
        this.activeLightningBolts.splice(i, 1);
        continue;
      }
      const t = bolt.life / bolt.maxLife;
      const flicker = t < 0.45 ? (0.72 + 0.28 * Math.sin(bolt.life * 115)) : Math.max(0, 1 - (t - 0.45) / 0.55);
      bolt.coreMat.opacity = flicker;
      bolt.glowMat.opacity = 0.58 * flicker;
    }

    // Update rising lightning impact smoke puffs
    for (let i = this.lightningSmokePuffs.length - 1; i >= 0; i--) {
      const sm = this.lightningSmokePuffs[i];
      sm.life += dt;
      if (sm.life >= sm.maxLife) {
        this.scene.remove(sm.mesh);
        sm.mesh.geometry.dispose();
        (sm.mesh.material as THREE.Material).dispose();
        this.lightningSmokePuffs.splice(i, 1);
        continue;
      }
      const t = sm.life / sm.maxLife;
      sm.mesh.position.addScaledVector(sm.vel, dt);
      sm.vel.multiplyScalar(Math.max(0.2, 1 - 1.2 * dt));
      const sc = THREE.MathUtils.lerp(sm.startScale, sm.endScale, t);
      sm.mesh.scale.setScalar(sc);
      (sm.mesh.material as THREE.MeshBasicMaterial).opacity = 0.56 * (1 - t) * (1 - t * 0.4);
    }

    // Update glowing grass scorch marks
    for (let i = this.lightningScorchMarks.length - 1; i >= 0; i--) {
      const sc = this.lightningScorchMarks[i];
      sc.life += dt;
      if (sc.life >= sc.maxLife) {
        this.scene.remove(sc.mesh);
        this.scene.remove(sc.glowMesh);
        sc.mesh.geometry.dispose();
        (sc.mesh.material as THREE.Material).dispose();
        sc.glowMesh.geometry.dispose();
        (sc.glowMesh.material as THREE.Material).dispose();
        this.lightningScorchMarks.splice(i, 1);
        continue;
      }
      const t = sc.life / sc.maxLife;
      // Glowing cyan ember ring cools over first 45% of life; scorch fades smoothly over full duration
      const glowFade = Math.max(0, 1 - t / 0.45);
      (sc.glowMesh.material as THREE.MeshBasicMaterial).opacity = glowFade * glowFade * 0.85;
      (sc.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - Math.pow(t, 2.2)) * 0.88);
    }

    // Snow movement (smoothly active whenever sWeight > 0.01)
    if (sWeight > 0.01 && this.snowPoints.visible) {
      const arr = this.snowPoints.geometry.attributes.position.array as Float32Array;
      const wyMax = DOME_HEIGHT * 0.95;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= (8 + 3 * sWeight) * dt;
        arr[i] += Math.sin(elapsed + i) * 3.2 * dt;
        if (arr[i + 1] < 0) {
          arr[i + 1] = wyMax;
        }
      }
      this.snowPoints.geometry.attributes.position.needsUpdate = true;
    }

    // Update rising firework rockets & trails (detonate into aerial stand bursts + point-light flash)
    for (let i = this.fireworkRockets.length - 1; i >= 0; i--) {
      const rk = this.fireworkRockets[i];
      if (rk.delay > 0) {
        rk.delay -= dt;
        continue;
      }
      if (!rk.head.visible) {
        rk.head.visible = true;
        rk.trailPoints.visible = true;
      }
      rk.life += dt;
      rk.vel.y -= 18 * dt;
      rk.pos.addScaledVector(rk.vel, dt);
      rk.head.position.copy(rk.pos);

      // Shift trail history
      for (let t = rk.trailHistory.length - 1; t > 0; t--) {
        rk.trailHistory[t].copy(rk.trailHistory[t - 1]);
      }
      rk.trailHistory[0].copy(rk.pos);
      const tArr = rk.trailPoints.geometry.attributes.position.array as Float32Array;
      for (let t = 0; t < rk.trailHistory.length; t++) {
        const pt = rk.trailHistory[t];
        tArr[t * 3] = pt.x + (Math.random() - 0.5) * 0.25;
        tArr[t * 3 + 1] = pt.y + (Math.random() - 0.5) * 0.25;
        tArr[t * 3 + 2] = pt.z + (Math.random() - 0.5) * 0.25;
      }
      rk.trailPoints.geometry.attributes.position.needsUpdate = true;

      if (rk.life >= rk.flightTime) {
        // Detonate high above stadium stands!
        this.spawnStarBurst(
          rk.pos,
          rk.primaryHex,
          rk.secondaryHex,
          135,
          12 * rk.burstScale,
          30 * rk.burstScale,
          3.4 * rk.burstScale,
          1.75,
          1.85,
          10.5,
          true
        );
        this.spawnShockwaveRing(rk.pos, rk.secondaryHex, 0, 0.6, 1.5, 16 * rk.burstScale, Math.PI * 0.5, 0);
        this.spawnFlashLight(rk.pos, rk.primaryHex, 2400 * rk.burstScale, 135, 0.7);

        this.scene.remove(rk.head);
        rk.head.geometry.dispose();
        (rk.head.material as THREE.Material).dispose();
        this.scene.remove(rk.trailPoints);
        rk.trailPoints.geometry.dispose();
        (rk.trailPoints.material as THREE.Material).dispose();
        this.fireworkRockets.splice(i, 1);
      }
    }

    // Update glowing star/sparkle firework bursts
    for (let i = this.fireworkBursts.length - 1; i >= 0; i--) {
      const fw = this.fireworkBursts[i];
      fw.life += dt;
      if (fw.life >= fw.maxLife) {
        this.scene.remove(fw.points);
        fw.points.geometry.dispose();
        (fw.points.material as THREE.Material).dispose();
        this.fireworkBursts.splice(i, 1);
        continue;
      }
      const arr = fw.points.geometry.attributes.position.array as Float32Array;
      const dragFactor = Math.max(0.2, 1 - fw.drag * dt);
      for (let j = 0; j < arr.length; j += 3) {
        fw.vels[j] *= dragFactor;
        fw.vels[j + 1] = fw.vels[j + 1] * dragFactor - fw.gravity * dt;
        fw.vels[j + 2] *= dragFactor;
        arr[j] += fw.vels[j] * dt;
        arr[j + 1] += fw.vels[j + 1] * dt;
        arr[j + 2] += fw.vels[j + 2] * dt;
      }
      fw.points.geometry.attributes.position.needsUpdate = true;
      const tNorm = fw.life / fw.maxLife;
      const mat = fw.points.material as THREE.PointsMaterial;
      const twinkleMul = fw.twinkle && tNorm > 0.35 ? 0.72 + 0.28 * Math.sin(elapsed * 32 + i * 2.1) : 1.0;
      mat.opacity = Math.max(0, (1 - tNorm * tNorm) * twinkleMul);
      mat.size = fw.baseSize * (1 - tNorm * 0.42);
    }

    // Update expanding magical shockwave rings
    for (let i = this.shockwaveRings.length - 1; i >= 0; i--) {
      const ring = this.shockwaveRings[i];
      if (ring.delay > 0) {
        ring.delay -= dt;
        continue;
      }
      if (!ring.mesh.visible) ring.mesh.visible = true;
      ring.life += dt;
      if (ring.life >= ring.maxLife) {
        this.scene.remove(ring.mesh);
        ring.mesh.geometry.dispose();
        (ring.mesh.material as THREE.Material).dispose();
        this.shockwaveRings.splice(i, 1);
        continue;
      }
      const t = ring.life / ring.maxLife;
      const eased = 1 - Math.pow(1 - t, 3);
      const s = THREE.MathUtils.lerp(ring.startScale, ring.endScale, eased);
      ring.mesh.scale.setScalar(s);
      const mat = ring.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = ring.baseOpacity * (1 - t) * (1 - t * 0.35);
    }

    // Update brief dynamic point-light flashes illuminating grass & stands
    for (let i = this.fireworkLights.length - 1; i >= 0; i--) {
      const fl = this.fireworkLights[i];
      fl.life += dt;
      if (fl.life >= fl.maxLife) {
        this.scene.remove(fl.light);
        this.fireworkLights.splice(i, 1);
        continue;
      }
      const t = fl.life / fl.maxLife;
      fl.light.intensity = fl.peakIntensity * Math.pow(1 - t, 2.1);
    }

    return this.lightningFlash;
  }
}
