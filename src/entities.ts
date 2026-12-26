import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { applyFresnelRimLight, applyRimLightToObject } from './rimLight';
import {
  createArmbandTexture,
  createAthleticClothTextures,
  createBroomRuneTexture,
  createBroomWoodTexture,
  createHouseCrestTexture,
  createLeatherTexture,
  createSatinLeatherTextures,
  createStylizedFaceTexture,
  createWoodGrainTexture,
} from './textures';
import {
  BROOMS,
  BroomCosmetics,
  BroomId,
  DEFAULT_COSMETICS,
  HARD_LIGHT_GOAL_VFX,
  HARD_LIGHT_TRAILS,
  HOUSES,
  HouseId,
  IronThorn,
  PlayerRole,
  RiderEntity,
  RiderRig,
  RUNE_STYLES,
  StarlightSprite,
  TAIL_STYLES,
  WOOD_FINISHES,
} from './types';
import { getTeamConfig, isNationId, TeamId } from './tournaments';
import { GOAL_Z } from './stadium';

export interface LoadedModels {
  broom: THREE.Group | null;
  wizard: THREE.Group | null;
  houseRiders: Partial<Record<HouseId, THREE.Group>>;
  sprite: THREE.Group;
  externalFiles: Set<string>;
}

/**
 * Checks public/models/manifest.json (zero 404s) for optional user-supplied
 * external .glb models (player_ignis.glb, player_aquar.glb, player_aura.glb,
 * player_terra.glb, wizard.glb, broom.glb, stadium.glb, castle.glb, tower.glb).
 */
export async function fetchExternalModelManifest(): Promise<Set<string>> {
  try {
    const res = await fetch('public/models/manifest.json', { cache: 'no-cache' });
    if (!res.ok) return new Set();
    const data = (await res.json()) as { models?: string[] };
    return new Set(Array.isArray(data.models) ? data.models : []);
  } catch {
    return new Set();
  }
}

export async function loadHeroModels(loader: GLTFLoader): Promise<LoadedModels> {
  const externalFiles = await fetchExternalModelManifest();

  const loadOptional = async (filename: string): Promise<THREE.Group | null> => {
    if (!externalFiles.has(filename)) return null;
    try {
      const gltf = await loader.loadAsync(`public/models/${filename}`);
      const root = gltf.scene;
      if (gltf.animations && gltf.animations.length > 0) {
        root.userData.animations = gltf.animations;
      }
      return root;
    } catch {
      return null;
    }
  };

  const [extBroom, extWizard, extIgnis, extAquar, extAura, extTerra, spriteGltf] = await Promise.all([
    loadOptional('broom.glb'),
    loadOptional('wizard.glb'),
    loadOptional('player_ignis.glb'),
    loadOptional('player_aquar.glb'),
    loadOptional('player_aura.glb'),
    loadOptional('player_terra.glb'),
    loader.loadAsync('assets/models/starlight_sprite.glb').catch(() => null),
  ]);

  const houseRiders: Partial<Record<HouseId, THREE.Group>> = {};
  if (extIgnis) houseRiders.IGNIS = extIgnis;
  if (extAquar) houseRiders.AQUAR = extAquar;
  if (extAura) houseRiders.AURA = extAura;
  if (extTerra) houseRiders.TERRA = extTerra;

  let spriteScene: THREE.Group;
  if (spriteGltf) {
    spriteScene = spriteGltf.scene;
  } else {
    spriteScene = new THREE.Group();
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 20, 16),
      applyFresnelRimLight(
        new THREE.MeshStandardMaterial({
          color: 0xffd740,
          metalness: 0.92,
          roughness: 0.16,
          emissive: 0xaa6c00,
          emissiveIntensity: 0.8,
          flatShading: false,
        }),
        { color: 0xfff0a0, power: 2.2, intensity: 0.85 }
      )
    );
    spriteScene.add(orb);
  }

  return {
    broom: extBroom,
    wizard: extWizard,
    houseRiders,
    sprite: spriteScene,
    externalFiles,
  };
}

let sharedWoodTex: THREE.CanvasTexture | null = null;
let sharedLeatherTex: THREE.CanvasTexture | null = null;

function getWoodTex(): THREE.CanvasTexture {
  if (!sharedWoodTex) sharedWoodTex = createWoodGrainTexture('#784826', '#3a1e0d');
  return sharedWoodTex;
}

function getLeatherTex(): THREE.CanvasTexture {
  if (!sharedLeatherTex) sharedLeatherTex = createLeatherTexture('#613b25');
  return sharedLeatherTex;
}

/**
 * Builds a tapered TubeGeometry along a CatmullRomCurve3 so the broom shaft
 * has an organic sculpted racing profile (slender pointed nose, ergonomic grip swell, graceful tail choke).
 */
function createTaperedCurveTube(
  curve: THREE.CatmullRomCurve3,
  tubularSegments: number,
  radialSegments: number,
  radiusAtT: (t: number) => number
): THREE.BufferGeometry {
  const geo = new THREE.TubeGeometry(curve, tubularSegments, 1.0, radialSegments, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const vert = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, center);
    const r = radiusAtT(t);
    for (let j = 0; j <= radialSegments; j++) {
      const idx = i * (radialSegments + 1) + j;
      vert.fromBufferAttribute(pos, idx);
      vert.sub(center).multiplyScalar(r).add(center);
      pos.setXYZ(idx, vert.x, vert.y, vert.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sleek, organic Stylized PBR sky-glider / racing broomstick using
 * CatmullRomCurve3 + tapered TubeGeometry, LatheGeometry sculpted bristles,
 * multi-layered tapered tail blades/fins, and Fresnel rim lighting.
 */
function buildProceduralBroom(broomId: BroomId, cosmetics: BroomCosmetics = DEFAULT_COSMETICS): THREE.Group {
  const cfg = BROOMS[broomId];
  const woodCfg = WOOD_FINISHES[cosmetics.wood] || WOOD_FINISHES.walnut;
  const tailCfg = TAIL_STYLES[cosmetics.tail] || TAIL_STYLES.classic;
  const runeCfg = RUNE_STYLES[cosmetics.rune] || RUNE_STYLES.none;
  const group = new THREE.Group();

  const woodTex = createBroomWoodTexture(woodCfg.id);
  const woodMat = applyFresnelRimLight(
    new THREE.MeshStandardMaterial({
      map: woodTex,
      color: woodCfg.tintColor,
      roughness: woodCfg.roughness,
      metalness: woodCfg.metalness,
      flatShading: false,
    }),
    { color: 0xffdf88, power: 2.8, intensity: 0.55 }
  );

  const hasRunes = runeCfg.pattern !== 'none';
  const metalMat = applyFresnelRimLight(
    new THREE.MeshStandardMaterial({
      color: hasRunes ? runeCfg.metalColor : cfg.accentColor,
      roughness: 0.18,
      metalness: 0.9,
      emissive: hasRunes ? runeCfg.metalEmissive : cfg.glowColor,
      emissiveIntensity: hasRunes ? runeCfg.emissiveIntensity * 0.72 : 0.34,
      flatShading: false,
    }),
    { color: 0x7df5ff, power: 2.2, intensity: 0.72 }
  );

  const twigMat = applyFresnelRimLight(
    new THREE.MeshStandardMaterial({
      map: getWoodTex(),
      color: tailCfg.bristleColor,
      roughness: tailCfg.id === 'frost' ? 0.32 : 0.68,
      metalness: tailCfg.id === 'frost' ? 0.28 : 0.08,
      emissive: tailCfg.tipEmissive,
      emissiveIntensity: tailCfg.tipEmissiveIntensity * 0.26,
      flatShading: false,
    }),
    { color: 0xffd97d, power: 2.6, intensity: 0.52 }
  );

  const tipAccentMat = applyFresnelRimLight(
    new THREE.MeshStandardMaterial({
      color: tailCfg.tipColor,
      roughness: 0.24,
      metalness: 0.25,
      emissive: tailCfg.tipEmissive,
      emissiveIntensity: Math.max(0.45, tailCfg.tipEmissiveIntensity),
      flatShading: false,
    }),
    { color: 0x70f8ff, power: 2.0, intensity: 0.85 }
  );

  // Organic S-curved aerodynamic racing shaft (aligned along -Z forward, +Z tail)
  const shaftCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.055, -1.52), // Sleek slightly upturned nose tip
    new THREE.Vector3(0, 0.025, -0.92), // Forward hand-grip arch
    new THREE.Vector3(0, -0.032, -0.18), // Ergonomic low-slung saddle dip
    new THREE.Vector3(0, 0.015, 0.44),  // Rising lumbar sweep
    new THREE.Vector3(0, 0.032, 0.88),  // Tail choke entry
  ]);

  const shaftRadius = (t: number): number => {
    if (t < 0.14) return THREE.MathUtils.lerp(0.014, 0.054, Math.pow(t / 0.14, 0.65));
    if (t < 0.55) return 0.054 + Math.sin(((t - 0.14) / 0.41) * Math.PI) * 0.019;
    return THREE.MathUtils.lerp(0.058, 0.076, (t - 0.55) / 0.45);
  };

  const shaftGeo = createTaperedCurveTube(shaftCurve, 36, 16, shaftRadius);
  const shaft = new THREE.Mesh(shaftGeo, woodMat);
  shaft.castShadow = true;
  group.add(shaft);

  // Polished aerodynamic brass nose cap
  const nosePos = shaftCurve.getPointAt(0.015);
  const noseCap = new THREE.Mesh(new THREE.SphereGeometry(0.026, 14, 10), metalMat);
  noseCap.position.copy(nosePos);
  noseCap.scale.set(0.85, 0.85, 1.8);
  group.add(noseCap);

  // Glowing arcane rune sleeve following the exact curved shaft contour
  if (hasRunes) {
    const runeTex = createBroomRuneTexture(runeCfg.id);
    const runeSleeveMat = new THREE.MeshBasicMaterial({
      map: runeTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const runeGeo = createTaperedCurveTube(shaftCurve, 32, 16, (t) => shaftRadius(t) + 0.0045);
    const runeSleeve = new THREE.Mesh(runeGeo, runeSleeveMat);
    runeSleeve.userData.isRuneSleeve = true;
    group.add(runeSleeve);
  }

  // Sculpted metallic ferrule rings aligned precisely to the curve tangent
  const zAxis = new THREE.Vector3(0, 0, 1);
  for (const tVal of [0.22, 0.48, 0.78, 0.94]) {
    const pt = shaftCurve.getPointAt(tVal);
    const tan = shaftCurve.getTangentAt(tVal).normalize();
    const r = shaftRadius(tVal) + 0.006;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.016, 10, 24), metalMat);
    ring.position.copy(pt);
    ring.quaternion.setFromUnitVectors(zAxis, tan);
    group.add(ring);
  }

  // Twin curved aerodynamic footrest stirrups using CatmullRomCurve3 + TubeGeometry
  for (const sx of [-1, 1]) {
    const stirrupCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 0.04, -0.02, 0.14),
      new THREE.Vector3(sx * 0.16, -0.14, 0.18),
      new THREE.Vector3(sx * 0.21, -0.26, 0.24),
      new THREE.Vector3(sx * 0.11, -0.28, 0.26),
    ]);
    const stirrup = new THREE.Mesh(new THREE.TubeGeometry(stirrupCurve, 14, 0.014, 8, false), metalMat);
    group.add(stirrup);
  }

  // Sculpted LatheGeometry multi-layered aerodynamic tail bristle core (zero rigid cylinders)
  const tailProfile = [
    new THREE.Vector2(0.068, 0.0),
    new THREE.Vector2(0.115, 0.14),
    new THREE.Vector2(0.205, 0.36),
    new THREE.Vector2(0.248, 0.58),
    new THREE.Vector2(0.225, 0.84),
    new THREE.Vector2(0.142, 1.12),
    new THREE.Vector2(0.048, 1.32),
    new THREE.Vector2(0.001, 1.44),
  ];
  const tailCoreGeo = new THREE.LatheGeometry(tailProfile, 22);
  tailCoreGeo.rotateX(Math.PI / 2); // Align lathe Y axis along +Z tail
  const tailCore = new THREE.Mesh(tailCoreGeo, twigMat);
  tailCore.position.set(0, 0.032, 0.84);
  tailCore.scale.set(0.95, 0.82, 1.0);
  tailCore.castShadow = true;
  group.add(tailCore);

  // Outer sleek tapered bristle blades & glowing elemental energy fins (two radial tiers)
  const outerFinCount = 10;
  for (let i = 0; i < outerFinCount; i++) {
    const ang = (i / outerFinCount) * Math.PI * 2;
    const finLen = i % 2 === 0 ? 0.88 : 0.68;
    const finGeo = new THREE.ConeGeometry(0.042, finLen, 8);
    finGeo.rotateX(Math.PI / 2);
    finGeo.scale(0.55, 1.15, 1.0);
    const fin = new THREE.Mesh(finGeo, i % 2 === 0 ? tipAccentMat : twigMat);
    fin.position.set(Math.cos(ang) * 0.175, 0.032 + Math.sin(ang) * 0.145, 1.44 + (i % 2) * 0.14);
    fin.rotation.z = ang;
    fin.rotation.x = Math.sin(ang) * 0.12;
    fin.rotation.y = -Math.cos(ang) * 0.12;
    group.add(fin);
  }

  // Twin horizontal aerodynamic stabilizer wing-fins on the tail choke
  for (const sx of [-1, 1]) {
    const wingCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 0.08, 0.03, 0.88),
      new THREE.Vector3(sx * 0.25, 0.05, 1.16),
      new THREE.Vector3(sx * 0.18, 0.03, 1.62),
    ]);
    const wingFin = new THREE.Mesh(
      createTaperedCurveTube(wingCurve, 14, 8, (t) => 0.026 * (1 - t * 0.65)),
      tipAccentMat
    );
    group.add(wingFin);
  }

  // Glowing metallic binding collar at the tail choke
  const tailCollar = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.02, 10, 24), tipAccentMat);
  tailCollar.position.set(0, 0.032, 0.88);
  group.add(tailCollar);

  return group;
}

/** Apply distinctive wood/metallic finish, Fresnel rim light, and glowing aura for each broom model */
export function applyBroomAppearance(
  broomObj: THREE.Object3D,
  broomId: BroomId,
  cosmetics: BroomCosmetics = DEFAULT_COSMETICS
): void {
  const cfg = BROOMS[broomId];
  const woodCfg = WOOD_FINISHES[cosmetics.wood] || WOOD_FINISHES.walnut;
  const tailCfg = TAIL_STYLES[cosmetics.tail] || TAIL_STYLES.classic;
  const runeCfg = RUNE_STYLES[cosmetics.rune] || RUNE_STYLES.none;
  const hasRunes = runeCfg.pattern !== 'none';
  const woodTex = createBroomWoodTexture(woodCfg.id);

  let meshIdx = 0;
  broomObj.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      m.castShadow = true;
      const orig = m.material as THREE.MeshStandardMaterial;
      if (orig && typeof orig.clone === 'function') {
        const cloned = orig.clone();
        cloned.flatShading = false;
        const nameLower = (orig.name || m.name || '').toLowerCase();
        if (nameLower.includes('gold') || nameLower.includes('ring') || nameLower.includes('trim') || nameLower.includes('metal') || meshIdx === 1) {
          cloned.color.setHex(hasRunes ? runeCfg.metalColor : cfg.accentColor);
          cloned.metalness = 0.88;
          cloned.roughness = 0.18;
          cloned.emissive.setHex(hasRunes ? runeCfg.metalEmissive : cfg.glowColor);
          cloned.emissiveIntensity = hasRunes ? runeCfg.emissiveIntensity * 0.72 : 0.35;
          applyFresnelRimLight(cloned, { color: 0x7df5ff, power: 2.2, intensity: 0.72 });
        } else if (nameLower.includes('tail') || nameLower.includes('twig') || nameLower.includes('bristle')) {
          cloned.color.setHex(tailCfg.bristleColor);
          cloned.emissive.setHex(tailCfg.tipEmissive);
          cloned.emissiveIntensity = tailCfg.tipEmissiveIntensity * 0.35;
          applyFresnelRimLight(cloned, { color: 0xffd97d, power: 2.5, intensity: 0.55 });
        } else if (meshIdx === 0 || nameLower.includes('shaft') || nameLower.includes('wood') || nameLower.includes('handle')) {
          cloned.map = woodTex;
          cloned.color.setHex(woodCfg.tintColor);
          cloned.roughness = woodCfg.roughness;
          cloned.metalness = woodCfg.metalness;
          applyFresnelRimLight(cloned, { color: 0xffdf88, power: 2.7, intensity: 0.55 });
        }
        m.material = cloned;
      }
      meshIdx++;
    }
  });
}

function cloneOrBuildBroom(
  models: LoadedModels,
  broomId: BroomId,
  cosmetics: BroomCosmetics = DEFAULT_COSMETICS
): THREE.Group {
  if (models.broom) {
    const b = models.broom.clone(true);
    applyBroomAppearance(b, broomId, cosmetics);
    return b;
  }
  return buildProceduralBroom(broomId, cosmetics);
}

let sharedShowcaseParticleTex: THREE.CanvasTexture | null = null;
function getShowcaseParticleTex(): THREE.CanvasTexture {
  if (sharedShowcaseParticleTex) return sharedShowcaseParticleTex;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.38, 'rgba(255,255,255,0.72)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  sharedShowcaseParticleTex = new THREE.CanvasTexture(canvas);
  sharedShowcaseParticleTex.colorSpace = THREE.SRGBColorSpace;
  return sharedShowcaseParticleTex;
}

export function createBroomShowcaseMesh(
  models: LoadedModels,
  broomId: BroomId,
  cosmetics: BroomCosmetics = DEFAULT_COSMETICS
): THREE.Group {
  const root = new THREE.Group();
  const cfg = BROOMS[broomId];
  const tailCfg = TAIL_STYLES[cosmetics.tail] || TAIL_STYLES.classic;
  const runeCfg = RUNE_STYLES[cosmetics.rune] || RUNE_STYLES.none;
  const hlTrail = HARD_LIGHT_TRAILS[cosmetics.hardLightTrail || 'azure'] || HARD_LIGHT_TRAILS.azure;
  const goalVfx = HARD_LIGHT_GOAL_VFX[cosmetics.goalVfx || 'azure'] || HARD_LIGHT_GOAL_VFX.azure;
  const accentGlow = hlTrail.primaryColor || (runeCfg.pattern !== 'none' ? runeCfg.runeColor : cfg.glowColor);

  const broom = cloneOrBuildBroom(models, broomId, cosmetics);
  broom.scale.setScalar(2.15);
  root.add(broom);

  // Glowing Hard-Light pedestal halo underneath reflecting equipped Hard-Light Trail
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(1.55, 1.92, 48),
    new THREE.MeshBasicMaterial({
      color: accentGlow,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = -0.95;
  root.add(halo);

  // Live animated Goal Energy Ring VFX preview pulse (reflects equipped goalVfx!)
  const goalRingMat = new THREE.MeshBasicMaterial({
    color: goalVfx.primaryColor,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const goalRing = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.055, 12, 48), goalRingMat);
  goalRing.position.set(0, 0.05, 0);
  root.add(goalRing);

  const goalRing2Mat = new THREE.MeshBasicMaterial({
    color: goalVfx.secondaryColor,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const goalRing2 = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.032, 10, 48), goalRing2Mat);
  goalRing2.position.set(0, 0.05, 0);
  goalRing2.rotation.x = Math.PI * 0.35;
  root.add(goalRing2);

  const glowLight = new THREE.PointLight(accentGlow, 26, 16, 1.4);
  glowLight.position.set(0, 1.2, 1.5);
  root.add(glowLight);

  // Live 3D Hard-Light energy trail particle stream in the 360° workshop preview!
  const pCount = 80;
  const positions = new Float32Array(pCount * 3);
  const colors = new Float32Array(pCount * 3);
  const ages = new Float32Array(pCount);
  const speeds = new Float32Array(pCount);
  const offsets = new Float32Array(pCount * 2);

  const c1 = new THREE.Color(hlTrail.primaryColor);
  const c2 = new THREE.Color(hlTrail.secondaryColor);
  const tmpC = new THREE.Color();

  for (let i = 0; i < pCount; i++) {
    ages[i] = Math.random();
    speeds[i] = 0.62 + Math.random() * 0.72;
    offsets[i * 2] = (Math.random() - 0.5) * 0.82;
    offsets[i * 2 + 1] = (Math.random() - 0.5) * 0.62;
    tmpC.copy(c1).lerp(c2, Math.random());
    colors[i * 3] = tmpC.r;
    colors[i * 3 + 1] = tmpC.g;
    colors[i * 3 + 2] = tmpC.b;
  }

  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const pMat = new THREE.PointsMaterial({
    size: 0.40,
    map: getShowcaseParticleTex(),
    vertexColors: true,
    transparent: true,
    opacity: 0.94,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const particles = new THREE.Points(pGeo, pMat);
  particles.frustumCulled = false;
  root.add(particles);

  root.userData.updateShowcaseFX = (dt: number, elapsed: number) => {
    const posAttr = pGeo.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < pCount; i++) {
      ages[i] += dt * speeds[i];
      if (ages[i] >= 1) {
        ages[i] -= 1;
        offsets[i * 2] = (Math.random() - 0.5) * 0.68;
        offsets[i * 2 + 1] = (Math.random() - 0.5) * 0.52;
      }
      const t = ages[i];
      const swirl = elapsed * 3.1 + i * 0.7;
      const spread = 0.32 + t * 1.18;
      // Broom tail sits around local +Z = 2.6..3.3 after 2.15 scale
      arr[i * 3] = offsets[i * 2] * spread + Math.cos(swirl) * 0.18 * t;
      arr[i * 3 + 1] = offsets[i * 2 + 1] * spread + Math.sin(swirl) * 0.16 * t + (tailCfg.id === 'ember' ? t * 0.45 : 0);
      arr[i * 3 + 2] = 2.35 + t * 3.4;
    }
    posAttr.needsUpdate = true;

    // Animate Goal Energy Ring pulse in the 3D workshop
    const pulse = (elapsed * 0.65) % 1;
    const ringScale = 0.85 + pulse * 0.85;
    goalRing.scale.setScalar(ringScale);
    goalRing.rotation.y = elapsed * 0.55;
    goalRingMat.opacity = (1 - pulse) * 0.68;

    const pulse2 = (elapsed * 0.65 + 0.5) % 1;
    goalRing2.scale.setScalar(0.8 + pulse2 * 0.95);
    goalRing2.rotation.z = -elapsed * 0.7;
    goalRing2Mat.opacity = (1 - pulse2) * 0.52;

    // Gentle pulse on rune sleeve if present
    broom.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.userData.isRuneSleeve) {
        const mat = (obj as THREE.Mesh).material as THREE.MeshBasicMaterial;
        mat.opacity = 0.72 + Math.sin(elapsed * 3.8) * 0.24;
      }
    });
  };

  return root;
}

/**
 * Animates subdivided cape (16x14) and flowing lower robe-hem (16x10) vertices with
 * multi-layer traveling sine waves driven by BOTH flight speed AND turn centrifugal force
 * so cloth ripples dynamically in the slipstream and whips naturally outward during sharp turns.
 */
export function updateCapeClothAnimation(
  capeObj: THREE.Object3D | undefined,
  elapsed: number,
  speed: number,
  phaseOffset = 0,
  turnCentrifugal = 0
): void {
  if (!capeObj) return;
  const spdNorm = THREE.MathUtils.clamp(speed / 42, 0, 1.5);
  const turnWhip = THREE.MathUtils.clamp(turnCentrifugal, -1.6, 1.6);
  const flutterFreq = 7.8 + speed * 0.25;
  const flutterAmp = 0.055 + Math.min(0.17, speed * 0.0038);
  capeObj.rotation.x = Math.sin(elapsed * flutterFreq + phaseOffset) * flutterAmp;
  capeObj.rotation.z = THREE.MathUtils.lerp(capeObj.rotation.z, -turnWhip * 0.26, 0.22);

  const clothEntries = capeObj.userData.clothMeshes as
    | Array<{
        mesh: THREE.Mesh;
        basePos: Float32Array;
        height: number;
        isSkirt?: boolean;
      }>
    | undefined;
  if (!clothEntries) return;

  const waveSpeed = 8.8 + speed * 0.36;
  const primaryAmp = 0.048 + spdNorm * 0.155;
  const secondaryAmp = 0.02 + spdNorm * 0.062;
  const tertiaryAmp = 0.012 + spdNorm * 0.032;

  for (const entry of clothEntries) {
    const pos = entry.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const base = entry.basePos;
    const invH = 1 / Math.max(0.01, entry.height);

    if (entry.isSkirt) {
      for (let i = 0; i < pos.count; i++) {
        const i3 = i * 3;
        const bx = base[i3];
        const by = base[i3 + 1];
        const bz = base[i3 + 2];
        const t = THREE.MathUtils.clamp(-by * invH, 0, 1);
        const weight = t * (0.25 + 0.75 * t);
        const w1 = Math.sin(t * 6.4 - elapsed * (waveSpeed * 0.92) + bx * 3.2 + phaseOffset) * (primaryAmp * 0.62);
        const w2 = Math.cos(t * 11.5 - elapsed * (waveSpeed * 1.38) - bx * 4.5 + phaseOffset) * (secondaryAmp * 0.65);
        const sideWhip = -turnWhip * 0.24 * weight * (0.4 + 0.6 * spdNorm);
        arr[i3] = bx * (1 + 0.08 * spdNorm * t) + sideWhip;
        arr[i3 + 1] = by + Math.abs(turnWhip) * 0.04 * weight;
        arr[i3 + 2] = bz + (w1 + w2) * weight + weight * spdNorm * 0.18;
      }
    } else {
      for (let i = 0; i < pos.count; i++) {
        const i3 = i * 3;
        const bx = base[i3];
        const by = base[i3 + 1];
        const bz = base[i3 + 2];
        // t = 0 at shoulders (anchored), t = 1 at bottom hem (maximum billow & centrifugal whip)
        const t = THREE.MathUtils.clamp(-by * invH, 0, 1);
        const weight = t * (0.24 + 0.76 * t);
        const wave1 = Math.sin(t * 7.6 - elapsed * waveSpeed + bx * 2.9 + phaseOffset) * primaryAmp;
        const wave2 = Math.cos(t * 13.4 - elapsed * (waveSpeed * 1.46) - bx * 4.4 + phaseOffset) * secondaryAmp;
        const wave3 = Math.sin(t * 19.0 - elapsed * (waveSpeed * 1.85) + bx * 6.2 + phaseOffset) * tertiaryAmp;
        const edgeFlutter =
          Math.sin(elapsed * (waveSpeed * 1.18) + bx * 5.8 + phaseOffset) * 0.028 * Math.abs(bx) * t;
        // Outward centrifugal swing opposite to turn direction
        const centrifugalX = -turnWhip * 0.48 * weight * (0.45 + 0.55 * spdNorm);
        const centrifugalLift = Math.abs(turnWhip) * 0.10 * weight;
        arr[i3] = bx * (1 + 0.06 * spdNorm * t) + centrifugalX;
        arr[i3 + 1] = by + centrifugalLift;
        arr[i3 + 2] = bz + (wave1 + wave2 + wave3 + edgeFlutter) * weight;
      }
    }
    pos.needsUpdate = true;
    entry.mesh.geometry.computeVertexNormals();
  }
}

export interface RiderAnimOptions {
  speed: number;
  roll: number;
  sprinting: boolean;
  hovering: boolean;
  hasBall: boolean;
  chargingPass: boolean;
  chargingShot: boolean;
  chargeAmount: number;
  throwAnimTimer: number;
  throwAnimDuration: number;
  throwAnimType: string;
  catchAnimTimer: number;
  slothFlip: number;
  skillDir: number;
  lookYawBias?: number;
  phaseOffset?: number;
}

/**
 * Drives the articulated hero-shooter RiderRig every frame:
 * - Dynamic forward-leaning riding posture (38°-42° cruise, deeper ~54° aerodynamic sprint tuck)
 * - Upper torso banking into turns + head looking into the turn/target direction
 * - Subtle wind-driven hair tail sway
 * - Two-hand broom grip when empty-handed vs. single-hand broom + tucked right arm cradling the orb when carrying
 * - Clear pull-back wind-up and explosive forward whip arm swing for both passing & shooting
 * - High-subdivision cape & robe hem cloth ripples with turn centrifugal force
 */
export function updateRiderProceduralAnimation(
  riderBody: THREE.Object3D | undefined,
  rig: RiderRig | undefined,
  capeObj: THREE.Object3D | undefined,
  dt: number,
  elapsed: number,
  opts: RiderAnimOptions
): void {
  const spdNorm = THREE.MathUtils.clamp(opts.speed / 44, 0, 1.4);
  const lerpFast = Math.min(1, dt * 18);
  const lerpMed = Math.min(1, dt * 11);
  const phase = opts.phaseOffset ?? 0;

  // 1. Sloth Grip upside-down inversion on riderBody root
  if (riderBody) {
    const baseY = typeof riderBody.userData.baseY === 'number' ? riderBody.userData.baseY : -0.18;
    if (opts.slothFlip > 0.001) {
      riderBody.rotation.z = opts.slothFlip * Math.PI * (opts.skillDir || 1);
      riderBody.position.y = THREE.MathUtils.lerp(baseY, -0.66, opts.slothFlip);
    } else {
      riderBody.rotation.z = THREE.MathUtils.lerp(riderBody.rotation.z, 0, Math.min(1, dt * 16));
      riderBody.position.y = THREE.MathUtils.lerp(riderBody.position.y, baseY, Math.min(1, dt * 16));
    }
  }

  if (rig) {
    // 2. Torso dynamic forward lean (cruise ~39°, deeper ~54° sprint tuck, relaxed upright on hover)
    const sprintTuck = opts.sprinting ? 0.24 : 0;
    const speedTuck = spdNorm * 0.11;
    const hoverRelax = opts.hovering ? -0.14 : 0;
    const breathMicro = Math.sin(elapsed * 3.4 + phase) * 0.018;
    const targetTorsoPitch = rig.baseTorsoPitch - sprintTuck - speedTuck - hoverRelax + breathMicro;

    // 3. Arm & torso throw/pass/carry/grip state machine
    let targetTorsoYaw = 0;
    // Left arm always holds broom grip firmly (adjusts slightly for sprint tuck)
    const targetLeftArmRx = 1.14 + (opts.sprinting ? 0.16 : 0);
    const targetLeftArmRy = 0.08;
    const targetLeftArmRz = 0.22;
    const targetLeftForearmRx = 0.44 + (opts.sprinting ? 0.14 : 0);

    // Right arm defaults to gripping the forward broom shaft when empty-handed
    let targetRightArmRx = 1.14 + (opts.sprinting ? 0.16 : 0);
    let targetRightArmRy = -0.08;
    let targetRightArmRz = -0.22;
    let targetRightForearmRx = 0.44 + (opts.sprinting ? 0.14 : 0);

    if (opts.catchAnimTimer > 0) {
      // Reach forward & pull orb smoothly into arm tuck
      const u = THREE.MathUtils.clamp(1 - opts.catchAnimTimer / 0.34, 0, 1);
      const s = Math.sin(u * Math.PI);
      targetRightArmRx = THREE.MathUtils.lerp(0.15, 1.65, s);
      targetRightArmRy = 0.24 * s;
      targetRightArmRz = -0.12 - 0.28 * s;
      targetRightForearmRx = THREE.MathUtils.lerp(1.25, 0.35, s);
      targetTorsoYaw = 0.16 * s;
    } else if (opts.chargingPass || opts.chargingShot) {
      // Dramatic athletic pull-back wind-up behind shoulder with torso coil
      const w = THREE.MathUtils.clamp(0.48 + opts.chargeAmount * 0.52, 0, 1);
      targetRightArmRx = THREE.MathUtils.lerp(0.2, -1.62, w);
      targetRightArmRy = -0.44 * w;
      targetRightArmRz = -0.68 * w;
      targetRightForearmRx = THREE.MathUtils.lerp(1.15, 0.78, w);
      targetTorsoYaw = -0.32 * w;
    } else if (opts.throwAnimTimer > 0 && opts.throwAnimDuration > 0) {
      const u = THREE.MathUtils.clamp(1 - opts.throwAnimTimer / opts.throwAnimDuration, 0, 1);
      const loftBias = opts.throwAnimType === 'lob' ? -0.34 : 0.18;
      if (u < 0.22) {
        // Rapid pull-back snap
        const t = u / 0.22;
        targetRightArmRx = THREE.MathUtils.lerp(0.1, -1.78, t);
        targetRightArmRy = -0.42 * t;
        targetRightArmRz = -0.72 * t;
        targetRightForearmRx = 0.85;
        targetTorsoYaw = -0.32 * t;
      } else if (u < 0.56) {
        // Explosive forward whip release!
        const t = (u - 0.22) / 0.34;
        const whip = THREE.MathUtils.smoothstep(t, 0, 1);
        targetRightArmRx = THREE.MathUtils.lerp(-1.78, 1.52 + loftBias, whip);
        targetRightArmRy = THREE.MathUtils.lerp(-0.42, 0.36, whip);
        targetRightArmRz = THREE.MathUtils.lerp(-0.72, 0.14, whip);
        targetRightForearmRx = THREE.MathUtils.lerp(0.85, 0.16, whip);
        targetTorsoYaw = THREE.MathUtils.lerp(-0.32, 0.32, whip);
      } else {
        // Follow-through return to broom grip
        const t = (u - 0.56) / 0.44;
        const ease = 1 - t * t;
        targetRightArmRx = THREE.MathUtils.lerp(1.14, 1.52 + loftBias, ease);
        targetRightArmRy = 0.36 * ease - 0.08 * (1 - ease);
        targetRightArmRz = 0.14 * ease - 0.22 * (1 - ease);
        targetRightForearmRx = THREE.MathUtils.lerp(0.44, 0.16, ease);
        targetTorsoYaw = 0.32 * ease;
      }
    } else if (opts.hasBall) {
      // Carrying orb: single-hand broom control (left), right arm securely tucked cradling the orb!
      targetRightArmRx = -0.18 + (opts.sprinting ? 0.12 : 0);
      targetRightArmRy = -0.14;
      targetRightArmRz = -0.44;
      targetRightForearmRx = 1.38;
      targetTorsoYaw = -0.08;
    }

    // Torso banks smoothly into turns alongside the broom
    const targetTorsoBank = THREE.MathUtils.clamp(opts.roll * 0.42, -0.38, 0.38);
    rig.torsoPivot.rotation.x = THREE.MathUtils.lerp(rig.torsoPivot.rotation.x, targetTorsoPitch, lerpMed);
    rig.torsoPivot.rotation.y = THREE.MathUtils.lerp(rig.torsoPivot.rotation.y, targetTorsoYaw, lerpFast);
    rig.torsoPivot.rotation.z = THREE.MathUtils.lerp(rig.torsoPivot.rotation.z, targetTorsoBank, lerpMed);

    // Head counter-pitches to stay eyes-forward on horizon & turns naturally toward turn/target direction
    const extraLean = rig.torsoPivot.rotation.x - rig.baseTorsoPitch;
    const targetHeadPitch = rig.baseHeadPitch - extraLean * 0.85;
    const turnLookYaw = THREE.MathUtils.clamp(-opts.roll * 0.58 + (opts.lookYawBias ?? 0), -0.58, 0.58);
    const targetHeadRoll = THREE.MathUtils.clamp(-opts.roll * 0.25, -0.22, 0.22);
    rig.headPivot.rotation.x = THREE.MathUtils.lerp(rig.headPivot.rotation.x, targetHeadPitch, lerpMed);
    rig.headPivot.rotation.y = THREE.MathUtils.lerp(rig.headPivot.rotation.y, turnLookYaw, lerpMed);
    rig.headPivot.rotation.z = THREE.MathUtils.lerp(rig.headPivot.rotation.z, targetHeadRoll, lerpMed);

    // Wind-swept rear hair locks sway subtly with flight speed & turn whip
    const hairFlutter = Math.sin(elapsed * (9.5 + opts.speed * 0.26) + phase) * (0.045 + spdNorm * 0.085);
    rig.hairSwayPivot.rotation.x = 0.08 + spdNorm * 0.22 + hairFlutter;
    rig.hairSwayPivot.rotation.y = THREE.MathUtils.lerp(
      rig.hairSwayPivot.rotation.y,
      THREE.MathUtils.clamp(-opts.roll * 0.32, -0.32, 0.32),
      lerpMed
    );

    // Apply smooth arm & forearm articulation
    rig.leftArmPivot.rotation.x = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.x, targetLeftArmRx, lerpFast);
    rig.leftArmPivot.rotation.y = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.y, targetLeftArmRy, lerpFast);
    rig.leftArmPivot.rotation.z = THREE.MathUtils.lerp(rig.leftArmPivot.rotation.z, targetLeftArmRz, lerpFast);
    rig.leftForearmPivot.rotation.x = THREE.MathUtils.lerp(rig.leftForearmPivot.rotation.x, targetLeftForearmRx, lerpFast);

    rig.rightArmPivot.rotation.x = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.x, targetRightArmRx, lerpFast);
    rig.rightArmPivot.rotation.y = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.y, targetRightArmRy, lerpFast);
    rig.rightArmPivot.rotation.z = THREE.MathUtils.lerp(rig.rightArmPivot.rotation.z, targetRightArmRz, lerpFast);
    rig.rightForearmPivot.rotation.x = THREE.MathUtils.lerp(rig.rightForearmPivot.rotation.x, targetRightForearmRx, lerpFast);
  }

  // 4. High-subdivision cape & robe hem cloth dynamics driven by speed + turn centrifugal force
  if (capeObj) {
    updateCapeClothAnimation(capeObj, elapsed, opts.speed, phase, opts.roll * 1.45);
  }
}

/**
 * Builds a sleek, stylized hero-shooter 3D athlete rider with ZERO BoxGeometry:
 * - Sculpted LatheGeometry broad-shouldered, tapered-waist athletic torso + curved chest armor
 * - Tapered CylinderGeometry & CapsuleGeometry limbs with smooth spherical joints (flatShading: false)
 * - Sculpted oval/jawline LatheGeometry head with stylized Canvas face texture (detailed brows/eyes/shading)
 * - Layered 3D curved hair locks (front bangs, side locks, wind-swaying rear hair locks)
 * - Sleek aerial flight goggles with brushed metal frame, strap, and glowing cyan/amber translucent lenses
 * - Layered 3D robes & gear: high standing collar, diagonal chest sash, belt + 3D metal buckle,
 *   dark brown satin leather pauldrons/bracers/knee pads/gloves/riding boots
 * - High-subdivision flowing cape (16x14) & lower robe hem (16x10)
 * - Distinct PBR roughness/metalness contrast + team-differentiated Fresnel rim lighting
 */
function buildProceduralRider(
  houseId: TeamId,
  cosmetics: BroomCosmetics = DEFAULT_COSMETICS,
  team: 'home' | 'away' = 'home',
  role: PlayerRole = 'striker',
  variantIndex = 0
): { rider: THREE.Group; cape: THREE.Object3D; throwingArm: THREE.Object3D; rig: RiderRig } {
  const house = getTeamConfig(houseId);
  const robeStyle = cosmetics.robe || 'standard';
  const crestStyle = cosmetics.crest || 'classic';
  const isCaptain = robeStyle === 'captain';
  const isVice = robeStyle === 'vice_captain';
  const isAgile = role === 'starhunter';
  const isHeavy = role === 'guardian';
  const rider = new THREE.Group();

  // Body physique differentiation by role (fine-tuned further by stats in applyRiderPhysiqueVisual)
  const shoulderScaleX = isHeavy ? 1.14 : isAgile ? 0.90 : 1.0;
  const torsoDepthZ = isHeavy ? 1.08 : isAgile ? 0.88 : 1.0;
  const limbThick = isHeavy ? 1.10 : isAgile ? 0.89 : 1.0;

  // Team-differentiated Fresnel Rim Light:
  // Allies (home): bright warm gold / crisp cyan-white rim
  // Opponents (away): vivid crimson / emerald rim for instant readability in high-speed aerial play & rain
  const primaryRimHex =
    team === 'home'
      ? houseId === 'AQUAR' || houseId === 'AURA'
        ? 0xb8f8ff
        : 0xffe48c
      : houseId === 'AQUAR'
        ? 0x4dffb8
        : 0xff5e72;
  const accentRimHex = team === 'home' ? 0xc8fbff : 0xff8092;

  // 1. Distinct PBR Materials (Matte cloth vs Satin leather vs Brushed metal)
  const clothTex = createAthleticClothTextures(houseId);
  const leatherTex = createSatinLeatherTextures();
  const faceTex = createStylizedFaceTexture(variantIndex);

  // Matte woven athletic cloth (high roughness ~0.82-0.90)
  const robeMat = applyFresnelRimLight(
    new THREE.MeshStandardMaterial({
      map: clothTex.map,
      roughnessMap: clothTex.roughnessMap,
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.04,
      side: THREE.DoubleSide,
      flatShading: false,
    }),
    { color: primaryRimHex, power: 2.25, intensity: 0.82 }
  );

  // House secondary diagonal armor / trim fabric (semi-matte athletic panel)
  const trimMat = applyFresnelRimLight(
    new THREE.MeshStandardMaterial({
      color: house.secondaryColor,
      roughness: 0.42,
      metalness: 0.34,
      flatShading: false,
    }),
    { color: accentRimHex, power: 2.15, intensity: 0.72 }
  );

  // Brushed metallic gold/silver trim, buckle, collar piping, goggle frame
  const metalBaseColor = isCaptain ? 0xffd857 : houseId === 'IGNIS' || houseId === 'TERRA' ? 0xf2c65a : 0xdce8f8;
  const metalEmissive = isCaptain ? 0x7d4e00 : 0x1e2c42;
  const metalTrimMat = applyFresnelRimLight(
    new THREE.MeshStandardMaterial({
      color: metalBaseColor,
      roughness: isCaptain ? 0.17 : 0.22,
      metalness: 0.92,
      emissive: metalEmissive,
      emissiveIntensity: isCaptain ? 0.36 : 0.16,
      flatShading: false,
    }),
    { color: 0xfff4c8, power: 2.0, intensity: 0.85 }
  );

  // Dark brown satin leather for shoulder guards, bracers, knee pads, belt, gloves, boots
  const leatherMat = applyFresnelRimLight(
    new THREE.MeshStandardMaterial({
      map: leatherTex.map,
      roughnessMap: leatherTex.roughnessMap,
      color: 0xffffff,
      roughness: 0.46,
      metalness: 0.14,
      flatShading: false,
    }),
    { color: primaryRimHex, power: 2.55, intensity: 0.56 }
  );

  // Stylized athletic pants / undersuit (dark matte slate)
  const pantsMat = applyFresnelRimLight(
    new THREE.MeshStandardMaterial({
      color: 0x222836,
      roughness: 0.78,
      metalness: 0.06,
      flatShading: false,
    }),
    { color: primaryRimHex, power: 2.6, intensity: 0.48 }
  );

  // Stylized head/face material with Canvas face texture
  const faceMat = applyFresnelRimLight(
    new THREE.MeshStandardMaterial({
      map: faceTex,
      roughness: 0.58,
      metalness: 0.02,
      flatShading: false,
    }),
    { color: 0xffe8cc, power: 2.9, intensity: 0.38 }
  );

  // Neck skin tone matched to face variant
  const neckSkinColors = [0xf0c19d, 0xe1ab84, 0xf3cab0, 0xc48963];
  const skinMat = applyFresnelRimLight(
    new THREE.MeshStandardMaterial({
      color: neckSkinColors[((variantIndex % 4) + 4) % 4],
      roughness: 0.60,
      metalness: 0.02,
      flatShading: false,
    }),
    { color: 0xffe8cc, power: 2.9, intensity: 0.36 }
  );

  // Rich stylized hair tones varied per player
  const hairColors = [0x1f191a, 0x3b2417, 0x6e4223, 0x1c2536, 0x8f582c];
  const hairMat = applyFresnelRimLight(
    new THREE.MeshStandardMaterial({
      color: hairColors[((variantIndex % hairColors.length) + hairColors.length) % hairColors.length],
      roughness: 0.46,
      metalness: 0.12,
      flatShading: false,
    }),
    { color: primaryRimHex, power: 2.35, intensity: 0.68 }
  );

  // Glowing translucent aerial flight goggle lenses (cyan for cool/home, amber for warm/IGNIS/TERRA)
  const useAmberLens = houseId === 'IGNIS' || houseId === 'TERRA';
  const lensMat = new THREE.MeshStandardMaterial({
    color: useAmberLens ? 0xffbe38 : 0x28f0ff,
    emissive: useAmberLens ? 0xff8c1a : 0x0ec8ee,
    emissiveIntensity: 0.95,
    roughness: 0.08,
    metalness: 0.28,
    transparent: true,
    opacity: 0.80,
    flatShading: false,
  });

  // ==================== A. LOWER BODY: PELVIS, BENT LEGS, KNEE PADS & RIDING BOOTS ====================
  const pelvisProfile = [
    new THREE.Vector2(0.001, -0.10),
    new THREE.Vector2(0.145, -0.07),
    new THREE.Vector2(0.190, 0.02),
    new THREE.Vector2(0.175, 0.11),
    new THREE.Vector2(0.155, 0.15),
  ];
  const pelvisGeo = new THREE.LatheGeometry(pelvisProfile, 22);
  pelvisGeo.scale(1.02 * shoulderScaleX, 1.0, 0.88 * torsoDepthZ);
  const pelvis = new THREE.Mesh(pelvisGeo, pantsMat);
  pelvis.position.set(0, 0.04, 0.14);
  pelvis.castShadow = true;
  rider.add(pelvis);

  for (const sx of [-1, 1]) {
    // Smooth spherical hip joint
    const hipJoint = new THREE.Mesh(new THREE.SphereGeometry(0.084 * limbThick, 14, 12), pantsMat);
    hipJoint.position.set(sx * 0.135 * shoulderScaleX, 0.04, 0.15);
    rider.add(hipJoint);

    // Tapered CylinderGeometry thigh (wider at hip, tapered to knee)
    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.086 * limbThick, 0.066 * limbThick, 0.29, 16),
      pantsMat
    );
    thigh.position.set(sx * 0.168 * shoulderScaleX, -0.04, 0.21);
    thigh.rotation.set(0.62, 0, sx * -0.18);
    thigh.castShadow = true;
    rider.add(thigh);

    // Smooth spherical knee joint
    const kneeX = sx * 0.195 * shoulderScaleX;
    const kneeY = -0.13;
    const kneeZ = 0.29;
    const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(0.068 * limbThick, 14, 12), pantsMat);
    kneeJoint.position.set(kneeX, kneeY, kneeZ);
    rider.add(kneeJoint);

    // Sculpted dark brown satin leather knee pad + metallic edge rim
    const kneePad = new THREE.Mesh(
      new THREE.SphereGeometry(0.076 * limbThick, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      leatherMat
    );
    kneePad.position.set(kneeX, kneeY, kneeZ - 0.015);
    kneePad.rotation.set(-Math.PI * 0.42, 0, sx * -0.15);
    kneePad.castShadow = true;
    rider.add(kneePad);

    const kneeRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.072 * limbThick, 0.009, 8, 18),
      metalTrimMat
    );
    kneeRim.position.set(kneeX, kneeY - 0.005, kneeZ - 0.005);
    kneeRim.rotation.set(0.18, sx * -0.15, 0);
    rider.add(kneeRim);

    // Tapered CylinderGeometry lower leg / tall leather riding boot shaft
    const shin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.069 * limbThick, 0.050 * limbThick, 0.27, 16),
      leatherMat
    );
    shin.position.set(sx * 0.195 * shoulderScaleX, -0.25, 0.25);
    shin.rotation.set(-0.34, 0, sx * 0.04);
    shin.castShadow = true;
    rider.add(shin);

    // Flared riding boot top cuff collar + metallic buckle strap
    const bootCuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.078 * limbThick, 0.068 * limbThick, 0.055, 16),
      leatherMat
    );
    bootCuff.position.set(sx * 0.195 * shoulderScaleX, -0.16, 0.28);
    bootCuff.rotation.set(-0.34, 0, 0);
    rider.add(bootCuff);

    const bootStrap = new THREE.Mesh(
      new THREE.TorusGeometry(0.062 * limbThick, 0.009, 8, 16),
      metalTrimMat
    );
    bootStrap.position.set(sx * 0.195 * shoulderScaleX, -0.26, 0.245);
    bootStrap.rotation.set(Math.PI / 2 - 0.34, 0, 0);
    rider.add(bootStrap);

    // Smooth ankle joint + sculpted aerodynamic riding boot resting on stirrup
    const ankleJoint = new THREE.Mesh(new THREE.SphereGeometry(0.052 * limbThick, 12, 10), leatherMat);
    ankleJoint.position.set(sx * 0.192 * shoulderScaleX, -0.35, 0.205);
    rider.add(ankleJoint);

    const bootFoot = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.052 * limbThick, 0.135, 10, 14),
      leatherMat
    );
    bootFoot.position.set(sx * 0.192 * shoulderScaleX, -0.365, 0.155);
    bootFoot.rotation.set(Math.PI * 0.48, 0, 0);
    bootFoot.scale.set(0.92, 1.0, 0.82);
    rider.add(bootFoot);
  }

  // ==================== B. ARTICULATED TORSO PIVOT (39° FORWARD LEAN) ====================
  const baseTorsoPitch = -0.68; // ~39° heroic forward lean hugging the broom
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.12, 0.13);
  torsoPivot.rotation.x = baseTorsoPitch;
  rider.add(torsoPivot);

  // Sculpted LatheGeometry hero athletic torso: narrow tapered waist -> flared ribcage -> broad chest -> collar yoke
  const torsoProfile = [
    new THREE.Vector2(0.175, -0.05), // Lower hip tunic junction
    new THREE.Vector2(0.150, 0.06),  // Trim athletic waist
    new THREE.Vector2(0.166, 0.18),  // Lower ribcage taper
    new THREE.Vector2(0.228, 0.34),  // Sculpted chest / pectoral breadth
    new THREE.Vector2(0.246, 0.45),  // Broad heroic shoulder yoke
    new THREE.Vector2(0.162, 0.53),  // Clavicle taper
    new THREE.Vector2(0.088, 0.57),  // Neck collar base
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoProfile, 28);
  torsoGeo.scale(1.08 * shoulderScaleX, 1.0, 0.78 * torsoDepthZ);
  const torso = new THREE.Mesh(torsoGeo, robeMat);
  torso.castShadow = true;
  torsoPivot.add(torso);

  // Layered 3D curved athletic chest-plate / diagonal house-colored harness overlay
  const chestArmorGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.172, 0.16),
      new THREE.Vector2(0.236, 0.34),
      new THREE.Vector2(0.248, 0.45),
      new THREE.Vector2(0.172, 0.52),
    ],
    22,
    Math.PI * 0.62,
    Math.PI * 0.76
  );
  chestArmorGeo.scale(1.09 * shoulderScaleX, 1.0, 0.82 * torsoDepthZ);
  const chestArmor = new THREE.Mesh(chestArmorGeo, trimMat);
  chestArmor.castShadow = true;
  torsoPivot.add(chestArmor);

  // Diagonal sculpted athletic sash strap sweeping across chest (left shoulder -> right hip)
  const sashCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.18 * shoulderScaleX, 0.51, -0.11 * torsoDepthZ),
    new THREE.Vector3(-0.04 * shoulderScaleX, 0.34, -0.195 * torsoDepthZ),
    new THREE.Vector3(0.12 * shoulderScaleX, 0.16, -0.155 * torsoDepthZ),
    new THREE.Vector3(0.17 * shoulderScaleX, 0.06, 0.04 * torsoDepthZ),
    new THREE.Vector3(0.02 * shoulderScaleX, 0.26, 0.195 * torsoDepthZ),
    new THREE.Vector3(-0.14 * shoulderScaleX, 0.49, 0.11 * torsoDepthZ),
  ], true);
  const sashStrap = new THREE.Mesh(
    new THREE.TubeGeometry(sashCurve, 32, isCaptain ? 0.028 : 0.022, 8, true),
    isCaptain ? metalTrimMat : leatherMat
  );
  torsoPivot.add(sashStrap);

  // High standing sculpted athletic collar on ALL riders (with crisp metallic rim piping)
  const collarH = isCaptain ? 0.155 : isVice ? 0.13 : 0.115;
  const collarGeo = new THREE.CylinderGeometry(
    0.158 * shoulderScaleX,
    0.186 * shoulderScaleX,
    collarH,
    22,
    1,
    true,
    -Math.PI * 0.72,
    Math.PI * 1.44
  );
  const collar = new THREE.Mesh(collarGeo, robeMat);
  collar.position.set(0, 0.56, 0.015);
  collar.rotation.x = 0.14;
  torsoPivot.add(collar);

  const collarRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.158 * shoulderScaleX, isCaptain ? 0.016 : 0.012, 10, 24, Math.PI * 1.44),
    metalTrimMat
  );
  collarRim.position.set(0, 0.56 + collarH * 0.48, 0.025);
  collarRim.rotation.set(Math.PI / 2 + 0.14, 0, -Math.PI * 0.72);
  torsoPivot.add(collarRim);

  // Captain / Vice-Captain shoulder cape clasps & decorative chest piping
  if (isVice || isCaptain) {
    for (const sx of [-1, 1]) {
      const clasp = new THREE.Mesh(
        new THREE.SphereGeometry(isCaptain ? 0.042 : 0.032, 14, 12),
        metalTrimMat
      );
      clasp.position.set(sx * 0.155 * shoulderScaleX, 0.49, -0.14 * torsoDepthZ);
      torsoPivot.add(clasp);
    }
    const claspChain = new THREE.Mesh(
      new THREE.TorusGeometry(0.14 * shoulderScaleX, isCaptain ? 0.013 : 0.009, 8, 20, Math.PI),
      metalTrimMat
    );
    claspChain.position.set(0, 0.48, -0.165 * torsoDepthZ);
    claspChain.rotation.set(Math.PI * 0.85, 0, Math.PI);
    torsoPivot.add(claspChain);
  }

  // House Crest Badge on the left chest plate
  const crestTex = createHouseCrestTexture(houseId, crestStyle);
  const chestCrestMat = new THREE.MeshStandardMaterial({
    map: crestTex,
    transparent: true,
    alphaTest: 0.15,
    roughness: 0.30,
    metalness: 0.34,
    emissive: isCaptain ? 0x3b2a08 : 0x111522,
    emissiveIntensity: isCaptain ? 0.36 : 0.14,
    side: THREE.DoubleSide,
  });
  const chestCrest = new THREE.Mesh(new THREE.PlaneGeometry(0.165, 0.165), chestCrestMat);
  chestCrest.position.set(-0.115 * shoulderScaleX, 0.37, -0.195 * torsoDepthZ);
  chestCrest.rotation.set(0.08, Math.PI + 0.35, 0);
  torsoPivot.add(chestCrest);

  // Sculpted Dark Brown Satin Leather Waist Belt + 3D Metallic Buckle + Side Utility Pouches
  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.168 * shoulderScaleX, 0.178 * shoulderScaleX, 0.082, 24),
    leatherMat
  );
  belt.scale.set(1.06, 1.0, 0.84 * torsoDepthZ);
  belt.position.set(0, 0.06, 0);
  torsoPivot.add(belt);

  const beltBuckleOuter = new THREE.Mesh(
    new THREE.TorusGeometry(0.052, 0.014, 10, 20),
    metalTrimMat
  );
  beltBuckleOuter.position.set(0, 0.06, -0.155 * torsoDepthZ);
  torsoPivot.add(beltBuckleOuter);

  const beltBuckleCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, 0.022, 16),
    trimMat
  );
  beltBuckleCore.rotation.x = Math.PI / 2;
  beltBuckleCore.position.set(0, 0.06, -0.152 * torsoDepthZ);
  torsoPivot.add(beltBuckleCore);

  for (const sx of [-1, 1]) {
    const hipPouch = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.052, 8, 12), leatherMat);
    hipPouch.position.set(sx * 0.185 * shoulderScaleX, 0.055, -0.02);
    hipPouch.rotation.z = sx * 0.15;
    torsoPivot.add(hipPouch);
  }

  // High-subdivision flowing lower robe hem / coattail (16x10 segments, wraps back & flanks)
  const skirtH = 0.46;
  const skirtW = 0.72 * shoulderScaleX;
  const skirtGeo = new THREE.PlaneGeometry(skirtW, skirtH, 16, 10);
  skirtGeo.translate(0, -skirtH * 0.5, 0);
  const sPos = skirtGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    const x = sPos.getX(i);
    const y = sPos.getY(i);
    const t = Math.abs(y) / skirtH;
    const nx = x / (skirtW * 0.5); // -1..1
    const wrapAngle = nx * Math.PI * 0.62;
    const rad = (0.175 + t * 0.135) * shoulderScaleX;
    sPos.setX(i, Math.sin(wrapAngle) * rad);
    sPos.setZ(i, Math.cos(wrapAngle) * rad * 0.85 * torsoDepthZ);
  }
  skirtGeo.computeVertexNormals();
  const skirtBasePos = new Float32Array((skirtGeo.attributes.position as THREE.BufferAttribute).array);
  const skirtMesh = new THREE.Mesh(skirtGeo, robeMat);
  skirtMesh.position.set(0, 0.03, 0.01);
  skirtMesh.rotation.x = 0.28;
  skirtMesh.castShadow = true;
  torsoPivot.add(skirtMesh);

  // ==================== C. SCULPTED NECK, OVAL FACE HEAD, LAYERED HAIR & FLIGHT GOGGLES ====================
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.072, 0.13, 16), skinMat);
  neck.position.set(0, 0.60, -0.01);
  torsoPivot.add(neck);

  const baseHeadPitch = 0.62; // Counter-pitches torso lean so hero looks confidently forward along flight path
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.72, -0.02);
  headPivot.rotation.x = baseHeadPitch;
  torsoPivot.add(headPivot);

  // Sculpted oval/jawline hero head using LatheGeometry (U=0.5 faces -Z forward!)
  const headProfile = [
    new THREE.Vector2(0.001, -0.175), // Sculpted chin tip
    new THREE.Vector2(0.076, -0.148), // Clean jawline taper
    new THREE.Vector2(0.124, -0.095), // Lower cheek
    new THREE.Vector2(0.150, -0.020), // Cheekbone / eye line
    new THREE.Vector2(0.156, 0.052),  // Brow & temple
    new THREE.Vector2(0.144, 0.118),  // Upper cranium
    new THREE.Vector2(0.092, 0.164),  // Crown taper
    new THREE.Vector2(0.001, 0.180),  // Crown apex
  ];
  const headGeo = new THREE.LatheGeometry(headProfile, 28);
  headGeo.scale(0.95, 1.04, 1.02);
  const headMesh = new THREE.Mesh(headGeo, faceMat);
  headMesh.castShadow = true;
  headPivot.add(headMesh);

  // Layered stylized anime/hero-shooter hair: sculpted crown + back volume + curved front bangs + wind-swaying rear locks
  const hairCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.172, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat
  );
  hairCrown.scale.set(1.0, 1.06, 1.08);
  hairCrown.position.set(0, 0.02, 0.018);
  hairCrown.rotation.x = -0.24;
  headPivot.add(hairCrown);

  // Back-of-head sculpted hair shell so there are zero gaps between hair strands from side profile
  const hairBackCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.162, 20, 14, -Math.PI * 0.62, Math.PI * 1.24, Math.PI * 0.25, Math.PI * 0.56),
    hairMat
  );
  hairBackCap.position.set(0, 0.01, 0.032);
  headPivot.add(hairBackCap);

  // 4 layered curved front bangs sweeping stylishly across the forehead & temples
  const frontBangCurves: Array<{ pts: [number, number, number][]; rMax: number }> = [
    {
      pts: [
        [-0.025, 0.16, -0.03],
        [-0.052, 0.14, -0.142],
        [-0.088, 0.078, -0.166],
      ],
      rMax: 0.044,
    },
    {
      pts: [
        [0.02, 0.165, -0.04],
        [0.032, 0.138, -0.148],
        [0.008, 0.078, -0.172],
      ],
      rMax: 0.042,
    },
    {
      pts: [
        [0.048, 0.155, -0.03],
        [0.095, 0.122, -0.126],
        [0.125, 0.048, -0.140],
      ],
      rMax: 0.038,
    },
    {
      pts: [
        [-0.068, 0.148, -0.02],
        [-0.122, 0.108, -0.108],
        [-0.142, 0.032, -0.116],
      ],
      rMax: 0.036,
    },
  ];
  for (const bang of frontBangCurves) {
    const curve = new THREE.CatmullRomCurve3(bang.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const geo = createTaperedCurveTube(curve, 12, 8, (t) => bang.rMax * Math.sin(Math.min(1, t * 0.85 + 0.15) * Math.PI));
    const mesh = new THREE.Mesh(geo, hairMat);
    headPivot.add(mesh);
  }

  // 2 sculpted side locks framing the cheekbones/jawline
  for (const sx of [-1, 1]) {
    const sideCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 0.135, 0.095, -0.015),
      new THREE.Vector3(sx * 0.156, 0.015, -0.035),
      new THREE.Vector3(sx * 0.132, -0.075, -0.03),
    ]);
    const sideLock = new THREE.Mesh(
      createTaperedCurveTube(sideCurve, 10, 8, (t) => 0.034 * (1 - t * 0.70)),
      hairMat
    );
    headPivot.add(sideLock);
  }

  // Wind-swaying rear layered hair locks (overlapping sculpted aerodynamic anime spikes)
  const hairSwayPivot = new THREE.Group();
  hairSwayPivot.position.set(0, 0.03, 0.075);
  headPivot.add(hairSwayPivot);

  const rearLockSpecs: Array<{ pts: [number, number, number][]; rMax: number }> = [
    { pts: [[0, 0.09, 0.0], [0, 0.055, 0.12], [0, -0.02, 0.24]], rMax: 0.072 },
    { pts: [[-0.05, 0.08, 0.0], [-0.078, 0.035, 0.11], [-0.095, -0.04, 0.22]], rMax: 0.062 },
    { pts: [[0.05, 0.08, 0.0], [0.078, 0.035, 0.11], [0.095, -0.04, 0.22]], rMax: 0.062 },
    { pts: [[-0.082, 0.02, 0.0], [-0.108, -0.035, 0.095], [-0.115, -0.105, 0.175]], rMax: 0.052 },
    { pts: [[0.082, 0.02, 0.0], [0.108, -0.035, 0.095], [0.115, -0.105, 0.175]], rMax: 0.052 },
    { pts: [[0, -0.01, 0.02], [0, -0.075, 0.11], [0, -0.145, 0.185]], rMax: 0.064 },
  ];
  for (const spec of rearLockSpecs) {
    const curve = new THREE.CatmullRomCurve3(spec.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const geo = createTaperedCurveTube(curve, 12, 10, (t) => spec.rMax * (1 - t * 0.82));
    const lock = new THREE.Mesh(geo, hairMat);
    lock.castShadow = true;
    hairSwayPivot.add(lock);
  }

  // Sleek Aerial Flight Goggles: textured strap + brushed metal pods + bridge + glowing cyan/amber translucent lenses
  const goggleStrap = new THREE.Mesh(
    new THREE.TorusGeometry(0.166, 0.016, 10, 28),
    leatherMat
  );
  goggleStrap.rotation.x = Math.PI / 2 - 0.14;
  goggleStrap.position.set(0, 0.044, 0.005);
  headPivot.add(goggleStrap);

  // Aerodynamic metallic nose bridge connecting twin goggle frames
  const noseBridge = new THREE.Mesh(
    new THREE.TorusGeometry(0.028, 0.009, 8, 14, Math.PI),
    metalTrimMat
  );
  noseBridge.position.set(0, 0.044, -0.160);
  noseBridge.rotation.set(0.15, 0, 0);
  headPivot.add(noseBridge);

  for (const sx of [-1, 1]) {
    const gx = sx * 0.064;
    const gy = 0.050;
    const gz = -0.154;
    // Sculpted metallic outer bezel
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.050, 0.012, 10, 22), metalTrimMat);
    rim.scale.set(1.16, 0.88, 1.0);
    rim.position.set(gx, gy, gz);
    rim.rotation.y = sx * -0.26;
    headPivot.add(rim);

    // Side metallic strap hinge
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.026, 12), metalTrimMat);
    hinge.position.set(sx * 0.160, 0.044, -0.05);
    hinge.rotation.z = Math.PI / 2;
    headPivot.add(hinge);

    // Glowing translucent cyan/amber curved lens
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.047, 16, 12), lensMat);
    lens.scale.set(1.14, 0.86, 0.38);
    lens.position.set(gx, gy, gz - 0.004);
    lens.rotation.y = sx * -0.26;
    headPivot.add(lens);
  }

  // ==================== D. ARTICULATED ARMS, LEATHER PAULDRONS, BRACERS & FLIGHT GLOVES ====================
  const buildArticulatedArm = (
    sx: -1 | 1
  ): { armPivot: THREE.Group; forearmPivot: THREE.Group; ballAnchor?: THREE.Object3D } => {
    const armPivot = new THREE.Group();
    armPivot.position.set(sx * 0.255 * shoulderScaleX, 0.45, -0.01);
    torsoPivot.add(armPivot);

    // Smooth spherical shoulder joint
    const shoulderJoint = new THREE.Mesh(new THREE.SphereGeometry(0.074 * limbThick, 14, 12), robeMat);
    armPivot.add(shoulderJoint);

    // Sculpted dark brown satin leather shoulder guard (pauldron) + brushed metallic trim
    const pauldronR = (isHeavy ? 0.128 : isCaptain ? 0.122 : isVice ? 0.106 : 0.098) * (isAgile ? 0.90 : 1.0);
    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(pauldronR, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
      isCaptain ? metalTrimMat : leatherMat
    );
    pauldron.position.set(sx * 0.018, 0.022, 0.0);
    pauldron.rotation.set(0.08, 0, sx * -0.42);
    pauldron.castShadow = true;
    armPivot.add(pauldron);

    const pauldronTrim = new THREE.Mesh(
      new THREE.TorusGeometry(pauldronR * 0.96, isCaptain ? 0.015 : 0.011, 8, 22),
      isCaptain || isVice || isHeavy ? metalTrimMat : trimMat
    );
    pauldronTrim.position.set(sx * 0.024, 0.006, 0.0);
    pauldronTrim.rotation.set(Math.PI / 2 + 0.08, sx * 0.42, 0);
    armPivot.add(pauldronTrim);

    // Tapered CylinderGeometry upper arm (extending along -Y from 0 to -0.26)
    const upperArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068 * limbThick, 0.054 * limbThick, 0.25, 16),
      robeMat
    );
    upperArm.position.set(0, -0.13, 0);
    upperArm.castShadow = true;
    armPivot.add(upperArm);

    // Captain ("C") or Vice-Captain ("VC") Armband on left upper arm
    if (sx === -1 && (isCaptain || isVice)) {
      const armbandTex = createArmbandTexture(isCaptain ? 'captain' : 'vice_captain', houseId);
      const armbandMat = new THREE.MeshStandardMaterial({
        map: armbandTex,
        roughness: 0.30,
        metalness: 0.35,
        emissive: isCaptain ? 0x6b4a00 : 0x223654,
        emissiveIntensity: isCaptain ? 0.45 : 0.22,
      });
      const armband = new THREE.Mesh(
        new THREE.CylinderGeometry(0.066 * limbThick, 0.062 * limbThick, 0.095, 18, 1, true),
        armbandMat
      );
      armband.position.set(0, -0.13, 0);
      armPivot.add(armband);
    }

    // Smooth spherical elbow joint
    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.055 * limbThick, 14, 12), robeMat);
    elbowJoint.position.set(0, -0.26, 0);
    armPivot.add(elbowJoint);

    // Forearm pivot at elbow
    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(0, -0.26, 0);
    armPivot.add(forearmPivot);

    // Tapered CylinderGeometry forearm
    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055 * limbThick, 0.044 * limbThick, 0.22, 16),
      robeMat
    );
    forearm.position.set(0, -0.11, 0);
    forearm.castShadow = true;
    forearmPivot.add(forearm);

    // Sculpted dark brown satin leather forearm bracer + metallic cuff straps
    const bracer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.057 * limbThick, 0.048 * limbThick, 0.145, 16),
      leatherMat
    );
    bracer.position.set(0, -0.14, 0);
    forearmPivot.add(bracer);

    for (const strapY of [-0.085, -0.185]) {
      const strap = new THREE.Mesh(
        new THREE.TorusGeometry(0.052 * limbThick, 0.008, 8, 16),
        metalTrimMat
      );
      strap.position.set(0, strapY, 0);
      strap.rotation.x = Math.PI / 2;
      forearmPivot.add(strap);
    }

    // Open-cuff flared flight glove + wrist sphere + sculpted palm & curled fingers
    const gloveCuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.062 * limbThick, 0.047 * limbThick, 0.055, 16, 1, true),
      leatherMat
    );
    gloveCuff.position.set(0, -0.195, 0);
    forearmPivot.add(gloveCuff);

    const wristJoint = new THREE.Mesh(new THREE.SphereGeometry(0.043 * limbThick, 12, 10), leatherMat);
    wristJoint.position.set(0, -0.22, 0);
    forearmPivot.add(wristJoint);

    const glovePalm = new THREE.Mesh(new THREE.SphereGeometry(0.048 * limbThick, 12, 10), leatherMat);
    glovePalm.scale.set(0.88, 1.12, 0.78);
    glovePalm.position.set(0, -0.255, 0);
    forearmPivot.add(glovePalm);

    // Curled gripping fingers & thumb
    const fingers = new THREE.Mesh(new THREE.CapsuleGeometry(0.028 * limbThick, 0.045, 8, 10), leatherMat);
    fingers.position.set(0, -0.29, -0.015);
    fingers.rotation.x = 0.45;
    forearmPivot.add(fingers);

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.018 * limbThick, 0.036, 6, 8), leatherMat);
    thumb.position.set(-sx * 0.034, -0.265, -0.024);
    thumb.rotation.set(0.4, 0, sx * 0.55);
    forearmPivot.add(thumb);

    let ballAnchor: THREE.Object3D | undefined;
    if (sx === 1) {
      ballAnchor = new THREE.Object3D();
      ballAnchor.position.set(0.08, -0.24, -0.12);
      forearmPivot.add(ballAnchor);
    }

    // Default broom-grip rest pose
    armPivot.rotation.set(1.14, sx * -0.08, sx * -0.22);
    forearmPivot.rotation.set(0.44, 0, 0);

    return { armPivot, forearmPivot, ballAnchor };
  };

  const leftArm = buildArticulatedArm(-1);
  const rightArm = buildArticulatedArm(1);

  // ==================== E. HIGH-SUBDIVISION FLOWING CAPE (16x14) WITH CENTRIFUGAL WHIP ====================
  const capePivot = new THREE.Group();
  capePivot.position.set(0, 0.48, 0.12 * torsoDepthZ);

  const capeW = (isCaptain ? 0.92 : isVice ? 0.86 : 0.80) * shoulderScaleX;
  const capeH = isCaptain ? 1.60 : isVice ? 1.50 : 1.44;
  // 16x14 subdivisions (exceeds 12x8 requirement on both axes for silky multi-wave cloth)
  const capeGeo = new THREE.PlaneGeometry(capeW, capeH, 16, 14);
  capeGeo.translate(0, -capeH / 2, 0);

  const pos = capeGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = Math.abs(y) / capeH;
    pos.setX(i, pos.getX(i) * (0.60 + t * 0.74));
    pos.setZ(i, Math.sin(t * Math.PI) * 0.15);
  }
  capeGeo.computeVertexNormals();
  const capeBasePos = new Float32Array((capeGeo.attributes.position as THREE.BufferAttribute).array);

  const capeMesh = new THREE.Mesh(capeGeo, robeMat);
  capeMesh.rotation.x = -0.48; // Streams naturally backward from angled torso over the broom tail
  capeMesh.castShadow = true;
  capePivot.add(capeMesh);

  capePivot.userData.clothMeshes = [
    { mesh: capeMesh, basePos: capeBasePos, height: capeH, isSkirt: false },
    { mesh: skirtMesh, basePos: skirtBasePos, height: skirtH, isSkirt: true },
  ];

  // Embroidered House Crest on the back of the flowing cape (visible in chase cam & 360° preview)
  const capeCrestSize = isCaptain ? 0.60 : isVice ? 0.54 : 0.48;
  const capeCrestMat = new THREE.MeshStandardMaterial({
    map: crestTex,
    transparent: true,
    alphaTest: 0.12,
    roughness: 0.34,
    metalness: 0.30,
    emissive: isCaptain ? 0x453008 : 0x161d2e,
    emissiveIntensity: isCaptain ? 0.42 : 0.18,
    side: THREE.DoubleSide,
  });
  const capeCrest = new THREE.Mesh(new THREE.PlaneGeometry(capeCrestSize, capeCrestSize), capeCrestMat);
  capeCrest.position.set(0, -capeH * 0.42, 0.185);
  capeMesh.add(capeCrest);

  if (isCaptain) {
    const crestRing = new THREE.Mesh(
      new THREE.RingGeometry(capeCrestSize * 0.48, capeCrestSize * 0.54, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffd84d,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
      })
    );
    crestRing.position.set(0, -capeH * 0.42, 0.178);
    capeMesh.add(crestRing);
  }

  torsoPivot.add(capePivot);

  const rig: RiderRig = {
    torsoPivot,
    headPivot,
    hairSwayPivot,
    leftArmPivot: leftArm.armPivot,
    rightArmPivot: rightArm.armPivot,
    leftForearmPivot: leftArm.forearmPivot,
    rightForearmPivot: rightArm.forearmPivot,
    capePivot,
    ballHoldAnchor: rightArm.ballAnchor!,
    baseTorsoPitch,
    baseHeadPitch,
  };
  rider.userData.rig = rig;

  return { rider, cape: capePivot, throwingArm: rightArm.armPivot, rig };
}

/**
 * Creates a soft translucent white aerodynamic wind trail mesh for a rider's broom tail.
 */
export function createWindTrailMesh(scene: THREE.Scene, segments = 14): { mesh: THREE.Mesh; history: THREE.Vector3[] } {
  const vertexCount = segments * 2;
  const positions = new Float32Array(vertexCount * 3);
  const alphas = new Float32Array(vertexCount);
  const indices: number[] = [];

  for (let i = 0; i < segments; i++) {
    const t = 1 - i / (segments - 1);
    alphas[i * 2] = t * t * 0.45;
    alphas[i * 2 + 1] = t * t * 0.45;
    if (i < segments - 1) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geo.setIndex(indices);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(0xeef8ff) },
      uOpacity: { value: 0.0 },
    },
    vertexShader: `
      attribute float aAlpha;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vAlpha;
      void main() {
        float a = vAlpha * uOpacity;
        if (a < 0.005) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const history: THREE.Vector3[] = [];
  for (let i = 0; i < segments; i++) history.push(new THREE.Vector3());
  return { mesh, history };
}

export function createRiderMesh(
  models: LoadedModels,
  houseId: TeamId,
  role: PlayerRole,
  broomId: BroomId = 'meteor260',
  showRoleRing = true,
  cosmetics: BroomCosmetics = DEFAULT_COSMETICS,
  team: 'home' | 'away' = 'home',
  variantIndex = 0
): {
  root: THREE.Group;
  cape?: THREE.Object3D;
  throwingArm?: THREE.Object3D;
  riderBody: THREE.Object3D;
  broom: THREE.Object3D;
  rig?: RiderRig;
} {
  const house = getTeamConfig(houseId);
  const root = new THREE.Group();

  const broom = cloneOrBuildBroom(models, broomId, cosmetics);
  broom.scale.setScalar(1.38);
  broom.position.set(0, -0.34, 0);
  root.add(broom);

  let cape: THREE.Object3D | undefined;
  let throwingArm: THREE.Object3D | undefined;
  let riderBody: THREE.Object3D;
  let rig: RiderRig | undefined;
  const externalRiderTemplate = (!isNationId(houseId) ? models.houseRiders[houseId] : undefined) || models.wizard;
  if (externalRiderTemplate) {
    const extRider = externalRiderTemplate.clone(true);
    extRider.scale.setScalar(1.35);
    extRider.position.set(0, -0.05, 0.1);
    extRider.userData.baseY = -0.05;
    extRider.userData.baseZ = 0.1;
    const rimHex = team === 'home' ? 0xffe48c : 0xff5e72;
    applyRimLightToObject(extRider, { color: rimHex, power: 2.3, intensity: 0.78 });
    extRider.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.castShadow = true;
        const origMat = m.material as THREE.MeshStandardMaterial;
        if (origMat && origMat.name === 'RobePrimary') {
          origMat.color.setHex(house.primaryColor);
        } else if (origMat && origMat.name === 'RobeTrim') {
          origMat.color.setHex(house.secondaryColor);
        }
        const nLower = m.name.toLowerCase();
        if (nLower.includes('cape') || nLower.includes('cloak')) cape = m;
        if (nLower.includes('rightarm') || nLower.includes('throwarm')) throwingArm = m;
      }
    });
    root.add(extRider);
    riderBody = extRider;
  } else {
    const built = buildProceduralRider(houseId, cosmetics, team, role, variantIndex);
    built.rider.scale.setScalar(1.35);
    built.rider.position.set(0, -0.18, 0.08);
    built.rider.userData.baseY = -0.18;
    built.rider.userData.baseZ = 0.08;
    root.add(built.rider);
    cape = built.cape;
    throwingArm = built.throwingArm;
    riderBody = built.rider;
    rig = built.rig;
  }

  if (showRoleRing) {
    // Role indicator ring beneath broom for crisp broadcast readability
    const ringColor = role === 'starhunter' ? 0xffd447 : role === 'guardian' ? 0x00e5ff : house.primaryColor;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.16, 28),
      new THREE.MeshBasicMaterial({ color: ringColor, side: THREE.DoubleSide, transparent: true, opacity: 0.68 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.68;
    root.add(ring);
  }

  return { root, cape, throwingArm, riderBody, broom, rig };
}

export function createScoringBall(): THREE.Group {
  const group = new THREE.Group();
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.68, 24, 18),
    new THREE.MeshStandardMaterial({
      map: getLeatherTex(),
      color: 0xd91c2b,
      roughness: 0.32,
      metalness: 0.18,
      emissive: 0x620810,
      emissiveIntensity: 0.65,
    })
  );
  sphere.castShadow = true;
  group.add(sphere);

  // Golden equatorial seam band
  const seam = new THREE.Mesh(
    new THREE.TorusGeometry(0.69, 0.048, 8, 24),
    new THREE.MeshStandardMaterial({ color: 0xffd447, metalness: 0.88, roughness: 0.22 })
  );
  group.add(seam);

  // Soft outer glow halo for high-speed visibility & Bloom
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(0.98, 16, 12),
    new THREE.MeshBasicMaterial({
      color: 0xff5266,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  group.add(halo);
  return group;
}

export function createIronThorn(scene: THREE.Scene, x: number, z: number): IronThorn {
  const group = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.62, 1),
    new THREE.MeshStandardMaterial({
      color: 0x1d2028,
      roughness: 0.32,
      metalness: 0.88,
      emissive: 0x7a0d18,
      emissiveIntensity: 0.9,
    })
  );
  core.castShadow = true;
  group.add(core);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.88, 0.06, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xff304d, transparent: true, opacity: 0.78 })
  );
  group.add(ring);

  scene.add(group);
  return {
    mesh: group,
    position: new THREE.Vector3(x, 22, z),
    velocity: new THREE.Vector3(0, 0, 0),
    targetId: null,
    retargetTimer: 1.5,
  };
}

export function createStarlightSprite(scene: THREE.Scene, models: LoadedModels): StarlightSprite {
  const root = new THREE.Group();
  const model = models.sprite.clone(true);
  model.scale.setScalar(1.42);
  let wingL: THREE.Object3D | undefined;
  let wingR: THREE.Object3D | undefined;
  model.traverse((o) => {
    if (o.name.includes('SpriteWing_-1')) wingL = o;
    if (o.name.includes('SpriteWing_1')) wingR = o;
    if ((o as THREE.Mesh).isMesh) {
      const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
      if (mat && mat.emissive) {
        mat.emissive.setHex(0xffc938);
        mat.emissiveIntensity = 0.85;
      }
    }
  });
  root.add(model);

  // Bright golden stardust aura (blooms naturally with UnrealBloomPass!)
  const aura = new THREE.Mesh(
    new THREE.SphereGeometry(1.55, 16, 12),
    new THREE.MeshBasicMaterial({
      color: 0xffe875,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  root.add(aura);

  const light = new THREE.PointLight(0xffd84d, 42, 32, 1.5);
  root.add(light);

  scene.add(root);
  return {
    mesh: root,
    wingL,
    wingR,
    position: new THREE.Vector3(24, 58, -18),
    velocity: new THREE.Vector3(),
    waypoint: new THREE.Vector3(-30, 72, 35),
    flashTimer: 0,
    phaseCycleTimer: 0,
    evadeCooldown: 0,
    retargetTimer: 1.5,
    visible: false,
    caught: false,
  };
}

/**
 * Visually differentiates rider physiques by stats & role:
 * - High-DEF / High-PHY defenders & guardians: broader shoulders, deeper chest,
 *   reinforced metallic shoulder pauldrons and sculpted chest cuirass mounted on torsoPivot.
 * - High-AGI / Starhunter agile flyers: slimmer, sleeker aerodynamic silhouette.
 */
export function applyRiderPhysiqueVisual(rider: RiderEntity): void {
  const def = rider.stats?.def ?? 75;
  const phy = rider.stats?.phy ?? 82;
  const agi = rider.stats?.agi ?? 86;
  if (!rider.riderBodyMesh) return;
  if (rider.riderBodyMesh.userData.physiqueApplied) return;
  rider.riderBodyMesh.userData.physiqueApplied = true;

  const isStrong = def >= 85 || phy >= 92;
  const isSleek = !isStrong && (rider.role === 'starhunter' || (agi >= 93 && phy <= 86));

  if (isSleek) {
    // Sleek, aerodynamic agile silhouette
    rider.riderBodyMesh.scale.multiply(new THREE.Vector3(0.92, 1.03, 0.92));
    return;
  }

  if (!isStrong) return;

  // Broader, more imposing defender/guardian athletic silhouette
  rider.riderBodyMesh.scale.multiply(new THREE.Vector3(1.09, 1.03, 1.06));

  const rimHex = rider.team === 'home' ? 0xb8f8ff : 0xff6b7a;
  const armorMat = applyFresnelRimLight(
    new THREE.MeshStandardMaterial({
      color: 0xd8e2f0,
      roughness: 0.22,
      metalness: 0.88,
      emissive: 0x1b2b44,
      emissiveIntensity: 0.24,
      flatShading: false,
    }),
    { color: rimHex, power: 2.1, intensity: 0.80 }
  );

  // Attach reinforced armor onto torsoPivot when articulated rig is available so it moves cleanly with sprint tuck & banking!
  const attachParent = rider.rig ? rider.rig.torsoPivot : rider.riderBodyMesh;
  if (rider.rig) {
    for (const sx of [-1, 1]) {
      const pad = new THREE.Mesh(
        new THREE.SphereGeometry(0.142, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
        armorMat
      );
      pad.position.set(sx * 0.285, 0.47, -0.01);
      pad.rotation.set(0.08, 0, sx * -0.44);
      pad.castShadow = true;
      attachParent.add(pad);
    }
    const chestPlate = new THREE.Mesh(
      new THREE.LatheGeometry(
        [
          new THREE.Vector2(0.185, 0.17),
          new THREE.Vector2(0.252, 0.34),
          new THREE.Vector2(0.264, 0.45),
          new THREE.Vector2(0.185, 0.52),
        ],
        20,
        Math.PI * 0.65,
        Math.PI * 0.70
      ),
      armorMat
    );
    chestPlate.scale.set(1.12, 1.0, 0.86);
    attachParent.add(chestPlate);
  } else {
    for (const sx of [-1, 1]) {
      const pad = new THREE.Mesh(
        new THREE.SphereGeometry(0.135, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
        armorMat
      );
      pad.position.set(sx * 0.255, 0.59, -0.10);
      pad.rotation.set(-0.35, 0, sx * -0.45);
      pad.castShadow = true;
      attachParent.add(pad);
    }
    const chestPlate = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 18, 14, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.22, Math.PI * 0.48),
      armorMat
    );
    chestPlate.scale.set(1.02, 0.95, 0.72);
    chestPlate.position.set(0, 0.44, -0.05);
    chestPlate.rotation.set(-0.58, Math.PI, 0);
    attachParent.add(chestPlate);
  }
}

export function createTeams(
  scene: THREE.Scene,
  models: LoadedModels,
  homeHouse: TeamId,
  awayHouse: TeamId,
  playerStaminaMax: number,
  playerBroomId: BroomId = 'meteor260',
  playerCosmetics: BroomCosmetics = DEFAULT_COSMETICS
): RiderEntity[] {
  const riders: RiderEntity[] = [];
  const specs: Array<{ role: PlayerRole; idx: number; label: string; offset: [number, number, number] }> = [
    { role: 'striker', idx: 1, label: 'STRIKER - #1', offset: [0, 18, 36] },
    { role: 'striker', idx: 2, label: 'STRIKER - #2', offset: [-34, 20, -6] },
    { role: 'striker', idx: 3, label: 'STRIKER - #3', offset: [34, 20, -6] },
    { role: 'guardian', idx: 0, label: 'GUARDIAN', offset: [0, 18, GOAL_Z - 8] },
    { role: 'starhunter', idx: 0, label: 'STARHUNTER', offset: [56, 48, 36] },
  ];

  const homeTailCfg = TAIL_STYLES[playerCosmetics.tail] || TAIL_STYLES.classic;

  for (const team of ['home', 'away'] as const) {
    const houseId = team === 'home' ? homeHouse : awayHouse;
    const zSign = team === 'home' ? 1 : -1;
    const broomForTeam: BroomId = team === 'home' ? playerBroomId : 'meteor260';
    const cosmeticsForTeam: BroomCosmetics = team === 'home' ? playerCosmetics : DEFAULT_COSMETICS;
    for (let sIdx = 0; sIdx < specs.length; sIdx++) {
      const s = specs[sIdx];
      const variantIndex = (team === 'home' ? 0 : 2) + sIdx;
      const { root, cape, throwingArm, riderBody, broom, rig } = createRiderMesh(
        models,
        houseId,
        s.role,
        broomForTeam,
        true,
        cosmeticsForTeam,
        team,
        variantIndex
      );
      const pos = new THREE.Vector3(s.offset[0] * zSign, s.offset[1], s.offset[2] * zSign);
      root.position.copy(pos);
      scene.add(root);
      const trail = createWindTrailMesh(scene);
      if (team === 'home') {
        const hlTrailCfg = HARD_LIGHT_TRAILS[playerCosmetics.hardLightTrail || 'azure'] || HARD_LIGHT_TRAILS.azure;
        ((trail.mesh.material as THREE.ShaderMaterial).uniforms.uColor.value as THREE.Color).setHex(hlTrailCfg.primaryColor);
      }
      for (const h of trail.history) h.copy(pos);

      const initQuat = new THREE.Quaternion();
      if (team === 'away') {
        initQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
      }
      root.quaternion.copy(initQuat);

      const defaultStats =
        s.role === 'guardian'
          ? { pace: 82, sho: 72, pas: 85, agi: 86, def: 93, phy: 92 }
          : s.role === 'starhunter'
            ? { pace: 94, sho: 78, pas: 83, agi: 94, def: 77, phy: 88 }
            : { pace: 88, sho: 87, pas: 86, agi: 88, def: 76, phy: 85 };

      const entity: RiderEntity = {
        id: `${team}_${s.role}_${s.idx}`,
        team,
        role: s.role,
        index: s.idx,
        label: s.label,
        stats: defaultStats,
        mesh: root,
        riderBodyMesh: riderBody,
        broomMesh: broom,
        capeMesh: cape,
        throwingArmMesh: throwingArm,
        rig,
        throwAnimTimer: 0,
        throwAnimDuration: 0.42,
        throwAnimType: 'bullet',
        windTrailMesh: trail.mesh,
        windTrailHistory: trail.history,
        position: pos,
        velocity: new THREE.Vector3(),
        quaternion: initQuat,
        noInputTimer: 0,
        yaw: team === 'home' ? 0 : Math.PI,
        pitch: 0,
        roll: 0,
        stamina: team === 'home' ? playerStaminaMax : 100,
        staminaMax: team === 'home' ? playerStaminaMax : 100,
        hovering: false,
        sprinting: false,
        dodgeTimer: 0,
        dodgeDir: 1,
        dodgeCooldown: 0,
        skillMove: 'none',
        skillTimer: 0,
        skillDuration: 0,
        skillDir: 1,
        skillCooldown: 0,
        skillCooldownMax: 1.5,
        skillInvulnTimer: 0,
        skillHitboxScale: 1.0,
        skillPhaseTriggered: false,
        skillBeatTriggered: false,
        aiFeintedTimer: 0,
        stunTimer: 0,
        tackleCooldown: 0,
        aiTarget: pos.clone(),
        aiDecisionTimer: Math.random() * 0.6,
      };
      if (team === 'away') {
        applyRiderPhysiqueVisual(entity);
      }
      riders.push(entity);
    }
  }
  return riders;
}

export function createTrainingRider(
  scene: THREE.Scene,
  models: LoadedModels,
  homeHouse: HouseId,
  broomId: BroomId,
  playerStaminaMax: number,
  playerCosmetics: BroomCosmetics = DEFAULT_COSMETICS,
  idx = 1,
  spawnPos: [number, number, number] = [0, 18, 42]
): RiderEntity {
  const { root, cape, throwingArm, riderBody, broom, rig } = createRiderMesh(
    models,
    homeHouse,
    'striker',
    broomId,
    true,
    playerCosmetics,
    'home',
    idx - 1
  );
  const pos = new THREE.Vector3(spawnPos[0], spawnPos[1], spawnPos[2]);
  root.position.copy(pos);
  scene.add(root);
  const trail = createWindTrailMesh(scene);
  const tailCfg = TAIL_STYLES[playerCosmetics.tail] || TAIL_STYLES.classic;
  ((trail.mesh.material as THREE.ShaderMaterial).uniforms.uColor.value as THREE.Color).setHex(tailCfg.trailColor);
  for (const h of trail.history) h.copy(pos);

  return {
    id: `home_striker_${idx}`,
    team: 'home',
    role: 'striker',
    index: idx,
    label: `TRAINING • STRIKER #${idx}`,
    stats: { pace: 92, sho: 95, pas: 90, agi: 94, def: 76, phy: 88 },
    mesh: root,
    riderBodyMesh: riderBody,
    broomMesh: broom,
    capeMesh: cape,
    throwingArmMesh: throwingArm,
    rig,
    throwAnimTimer: 0,
    throwAnimDuration: 0.42,
    throwAnimType: 'bullet',
    windTrailMesh: trail.mesh,
    windTrailHistory: trail.history,
    position: pos,
    velocity: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    noInputTimer: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    stamina: playerStaminaMax,
    staminaMax: playerStaminaMax,
    hovering: false,
    sprinting: false,
    dodgeTimer: 0,
    dodgeDir: 1,
    dodgeCooldown: 0,
    skillMove: 'none',
    skillTimer: 0,
    skillDuration: 0,
    skillDir: 1,
    skillCooldown: 0,
    skillCooldownMax: 1.5,
    skillInvulnTimer: 0,
    skillHitboxScale: 1.0,
    skillPhaseTriggered: false,
    skillBeatTriggered: false,
    aiFeintedTimer: 0,
    stunTimer: 0,
    tackleCooldown: 0,
    aiTarget: pos.clone(),
    aiDecisionTimer: 0,
  };
}
