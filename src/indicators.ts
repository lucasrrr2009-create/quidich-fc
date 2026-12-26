import * as THREE from 'three';
import { PassType, RiderEntity, ShotType } from './types';

export interface IndicatorUpdateParams {
  visible: boolean;
  elapsed: number;
  cameraPos: THREE.Vector3;
  activeRider: RiderEntity | null;
  nextSwitchRider: RiderEntity | null;
  staminaRatio?: number; // 0..1
  staminaExhausted?: boolean;
  hasBall?: boolean;
  inShotRange?: boolean;
  aimDir?: THREE.Vector3 | null;
  lockedHoopPos?: THREE.Vector3 | null;
  charging: boolean;
  chargingKind?: 'shot' | 'pass';
  chargeRatio: number; // 0..1
  perfectZoneMin?: number; // 0..1
  perfectZoneMax?: number; // 0..1
  shotType?: ShotType;
  finessePreviewActive?: boolean;
  finessePreviewPoints?: THREE.Vector3[];
  finesseTargetPos?: THREE.Vector3 | null;
  passLandingActive: boolean;
  passLandingPos: THREE.Vector3;
  passLandingAlpha: number; // 0..1
  passType?: PassType;
}

/**
 * FC Mobile-inspired 3D in-world real-time state indicators:
 * - Controlled player: bright green solid inverted triangle overhead, glowing directional
 *   ring beneath broom + outer curved stamina arc (green -> yellow -> red), floating forward
 *   guide arrow ~2.5m ahead when carrying ball, and charge bar with SHO-scaled perfect-zone ticks.
 * - Finesse Shot 3D curve preview: semi-transparent cyan-gold glowing 3D dashed ribbon
 *   bending in real time toward the target hoop when FINESSE charge is locked.
 * - Next-switch teammate (off-ball / defense): grayish-white hollow thin inverted triangle.
 * - Pass landing marker: glowing target ring at pass catch coordinates.
 */
export class WorldIndicators {
  private root = new THREE.Group();

  // Controlled player overhead bright green solid inverted triangle
  private activeHeadGroup = new THREE.Group();

  // Controlled player under-broom glowing directional ring + arrow + outer curved stamina arc
  private activeDirGroup = new THREE.Group();
  private activeDirRingMat: THREE.MeshBasicMaterial;
  private activeDirArrowMesh!: THREE.Mesh;
  private activeDirArrowMat: THREE.MeshBasicMaterial;
  private staminaArcMat!: THREE.ShaderMaterial;
  private readonly dirDefaultRingColor = new THREE.Color(0x00f0ff);
  private readonly dirFinesseRingColor = new THREE.Color(0x38f8ff);
  private readonly dirPowerRingColor = new THREE.Color(0xff9c00);
  private readonly staminaGreen = new THREE.Color(0x00f5a0);
  private readonly staminaYellow = new THREE.Color(0xffc400);
  private readonly staminaRed = new THREE.Color(0xff334b);
  private readonly staminaTempColor = new THREE.Color();

  // Ball-carrier floating 3D Forward Guide Arrow (~2.5m ahead of broom, rotates with joystick)
  private carrierGuideGroup = new THREE.Group();
  private carrierGuideScaleGroup = new THREE.Group();
  private carrierShaftMat!: THREE.MeshBasicMaterial;
  private carrierHeadMat!: THREE.MeshBasicMaterial;
  private carrierHaloMat!: THREE.MeshBasicMaterial;
  private carrierHaloMesh!: THREE.Mesh;
  private aimLockRing!: THREE.Mesh;
  private aimLockRingMat!: THREE.MeshBasicMaterial;
  private readonly tmpAimQuat = new THREE.Quaternion();
  private readonly tmpAimMat = new THREE.Matrix4();
  private readonly tmpAimFwd = new THREE.Vector3();
  private readonly tmpAimRight = new THREE.Vector3();
  private readonly tmpAimUp = new THREE.Vector3();
  private readonly guideBaseColor = new THREE.Color(0x52ffb2);
  private readonly guideRangeColor = new THREE.Color(0xffe14d);
  private readonly guidePowerColor = new THREE.Color(0xff4224);
  private readonly guideTempColor = new THREE.Color();

  // Pre-release 3D Finesse Shot cyan-gold glowing dashed curve preview
  private readonly finesseSegments = 28;
  private finesseGroup = new THREE.Group();
  private finesseRibbonGeo!: THREE.BufferGeometry;
  private finesseRibbonMat!: THREE.ShaderMaterial;
  private finesseRibbonMesh!: THREE.Mesh;
  private finesseTipMesh!: THREE.Mesh;
  private finesseTipMat!: THREE.MeshBasicMaterial;
  private finesseTargetRing!: THREE.Mesh;
  private finesseTargetRingMat!: THREE.MeshBasicMaterial;
  private readonly tmpTan = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly tmpWorldUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpAltUp = new THREE.Vector3(1, 0, 0);
  private readonly tmpYAxis = new THREE.Vector3(0, 1, 0);

  // Controlled player above-head green->yellow->red power bar + SHO-scaled perfect zone ticks
  private chargeGroup = new THREE.Group();
  private chargeFillMesh: THREE.Mesh;
  private chargeFillMat: THREE.MeshBasicMaterial;
  private chargeBorderMat: THREE.LineBasicMaterial;
  private chargePerfectBand: THREE.Mesh;
  private chargeTickLeft: THREE.Mesh;
  private chargeTickRight: THREE.Mesh;
  private readonly chargeFillWidth = 2.54;
  private readonly chargeLowColor = new THREE.Color(0x22ff66);
  private readonly chargeMidColor = new THREE.Color(0xffe033);
  private readonly chargeHighColor = new THREE.Color(0xff2438);
  private readonly chargePassBulletColor = new THREE.Color(0x36f5ff);
  private readonly chargePassLobColor = new THREE.Color(0xffd84d);
  private readonly chargeTempColor = new THREE.Color();

  // Next-switch teammate grayish-white hollow thin inverted triangle
  private nextSwitchGroup = new THREE.Group();

  // Pass landing glowing circle marker
  private passLandingGroup = new THREE.Group();
  private passOuterMat: THREE.MeshBasicMaterial;
  private passInnerMesh: THREE.Mesh;
  private passInnerMat: THREE.MeshBasicMaterial;
  private passCoreMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    // 1. Bright green solid inverted triangle (pointing downward)
    const triShape = new THREE.Shape();
    triShape.moveTo(0, 0);
    triShape.lineTo(-0.34, 0.56);
    triShape.lineTo(0.34, 0.56);
    triShape.closePath();

    const triMesh = new THREE.Mesh(
      new THREE.ShapeGeometry(triShape),
      new THREE.MeshBasicMaterial({
        color: 0x22ff66,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.96,
        depthTest: false,
      })
    );
    triMesh.renderOrder = 20;
    this.activeHeadGroup.add(triMesh);

    const triOutlinePts = [
      new THREE.Vector3(0, -0.02, 0.01),
      new THREE.Vector3(-0.37, 0.59, 0.01),
      new THREE.Vector3(0.37, 0.59, 0.01),
    ];
    const triOutline = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(triOutlinePts),
      new THREE.LineBasicMaterial({ color: 0xeafff2, transparent: true, opacity: 0.9, depthTest: false })
    );
    triOutline.renderOrder = 21;
    this.activeHeadGroup.add(triOutline);
    this.root.add(this.activeHeadGroup);

    // 2. Under-broom glowing directional ring with forward arrow (points toward -Z)
    this.activeDirRingMat = new THREE.MeshBasicMaterial({
      color: 0x3dff9a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(new THREE.RingGeometry(1.06, 1.28, 40), this.activeDirRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    this.activeDirGroup.add(outerRing);

    const innerGlowRing = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 1.06, 40),
      new THREE.MeshBasicMaterial({
        color: 0x22ff88,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    innerGlowRing.rotation.x = -Math.PI / 2;
    this.activeDirGroup.add(innerGlowRing);

    // 2S. Thin curved stamina arc around the outside of the direction ring (240° symmetrical rear/side arc)
    this.staminaArcMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uStamina: { value: 1.0 },
        uColor: { value: new THREE.Color(0x24ff6b) },
        uPulse: { value: 0.0 },
      },
      vertexShader: `
        varying vec2 vLocalPos;
        void main() {
          vLocalPos = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uStamina;
        uniform vec3 uColor;
        uniform float uPulse;
        varying vec2 vLocalPos;
        void main() {
          // RingGeometry lies in XY; after rotation.x = -PI/2, +Y maps to -Z (forward) and -Y maps to +Z (rear).
          // Angle 0 at rear (-Y), sweeping symmetrically ±120° (2.094 rad) leaving the front chevron open.
          float ang = atan(vLocalPos.x, -vLocalPos.y); // -PI..PI, 0 is straight behind broom
          float halfSpan = 2.094395; // 120 degrees each side = 240° total arc
          float absAng = abs(ang);
          if (absAng > halfSpan) discard;

          // Normalize 0..1 from left-front end (-halfSpan) across rear to right-front end (+halfSpan)
          // Or fill symmetrically from the rear center outward so it reads like a sleek FC Mobile arc!
          float fillNorm = absAng / halfSpan; // 0 at rear center, 1 at arc tips
          float edgeSoft = smoothstep(halfSpan, halfSpan - 0.06, absAng);

          float filled = 1.0 - smoothstep(uStamina - 0.02, uStamina + 0.015, fillNorm);
          // Background track vs bright filled stamina arc
          vec3 trackCol = vec3(0.05, 0.10, 0.16);
          float trackAlpha = 0.42 * edgeSoft;
          vec3 fillCol = uColor * (1.15 + uPulse * 0.45);
          float fillAlpha = (0.90 + uPulse * 0.10) * edgeSoft;

          vec3 col = mix(trackCol, fillCol, filled);
          float alpha = mix(trackAlpha, fillAlpha, filled);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const staminaArcMesh = new THREE.Mesh(new THREE.RingGeometry(1.38, 1.56, 56), this.staminaArcMat);
    staminaArcMesh.rotation.x = -Math.PI / 2;
    staminaArcMesh.position.y = 0.015;
    staminaArcMesh.renderOrder = 16;
    this.activeDirGroup.add(staminaArcMesh);

    // Forward directional chevron arrow extending in front of ring (-Z)
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 0.62);
    arrowShape.lineTo(-0.42, 0.0);
    arrowShape.lineTo(-0.18, 0.08);
    arrowShape.lineTo(0, 0.34);
    arrowShape.lineTo(0.18, 0.08);
    arrowShape.lineTo(0.42, 0.0);
    arrowShape.closePath();

    this.activeDirArrowMat = new THREE.MeshBasicMaterial({
      color: 0x7affbe,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.activeDirArrowMesh = new THREE.Mesh(new THREE.ShapeGeometry(arrowShape), this.activeDirArrowMat);
    this.activeDirArrowMesh.rotation.x = -Math.PI / 2;
    this.activeDirArrowMesh.position.set(0, 0.02, -1.24);
    this.activeDirGroup.add(this.activeDirArrowMesh);
    this.root.add(this.activeDirGroup);

    // 2A. Ball-Carrier Floating Forward Guide Arrow (~2.5m ahead of broom along -Z)
    this.buildCarrierGuideArrow();
    this.carrierGuideGroup.visible = false;
    this.root.add(this.carrierGuideGroup);

    this.aimLockRingMat = new THREE.MeshBasicMaterial({
      color: 0xffe066,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.aimLockRing = new THREE.Mesh(new THREE.RingGeometry(3.65, 4.30, 40), this.aimLockRingMat);
    this.aimLockRing.renderOrder = 17;
    this.aimLockRing.visible = false;
    this.root.add(this.aimLockRing);

    // 2B. Pre-release 3D Finesse Shot cyan-gold glowing dashed curve preview
    this.buildFinesseCurvePreview();
    this.finesseGroup.visible = false;
    this.root.add(this.finesseGroup);

    // 3. Crisp slanted hard-light esports above-head power bar with SHO-scaled perfect zone bracket
    const barW = 2.74;
    const barH = 0.36;
    const barSkew = 0.22; // Sleek slanted esports angle
    const skewXGeo = (geo: THREE.PlaneGeometry) => {
      const p = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        p.setX(i, p.getX(i) + p.getY(i) * barSkew);
      }
      p.needsUpdate = true;
      return geo;
    };

    const bgMesh = new THREE.Mesh(
      skewXGeo(new THREE.PlaneGeometry(barW, barH)),
      new THREE.MeshBasicMaterial({
        color: 0x0a1324,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthTest: false,
      })
    );
    bgMesh.renderOrder = 22;
    this.chargeGroup.add(bgMesh);

    const dxSkew = (barH / 2) * barSkew;
    const borderPts = [
      new THREE.Vector3(-barW / 2 - dxSkew, -barH / 2, 0.01),
      new THREE.Vector3(barW / 2 - dxSkew, -barH / 2, 0.01),
      new THREE.Vector3(barW / 2 + dxSkew, barH / 2, 0.01),
      new THREE.Vector3(-barW / 2 + dxSkew, barH / 2, 0.01),
    ];
    this.chargeBorderMat = new THREE.LineBasicMaterial({
      color: 0x7df6ff,
      transparent: true,
      opacity: 0.96,
      depthTest: false,
    });
    const borderLoop = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(borderPts),
      this.chargeBorderMat
    );
    borderLoop.renderOrder = 25;
    this.chargeGroup.add(borderLoop);

    const fillW = this.chargeFillWidth;
    const fillH = barH - 0.09;
    const fillGeo = skewXGeo(new THREE.PlaneGeometry(fillW, fillH));
    fillGeo.translate(fillW / 2, 0, 0); // Anchor at left edge
    this.chargeFillMat = new THREE.MeshBasicMaterial({
      color: 0x22ff66,
      transparent: true,
      opacity: 0.98,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    this.chargeFillMesh = new THREE.Mesh(fillGeo, this.chargeFillMat);
    this.chargeFillMesh.position.set(-fillW / 2, 0, 0.006);
    this.chargeFillMesh.renderOrder = 23;
    this.chargeGroup.add(this.chargeFillMesh);

    // Green Perfect-Zone highlight band + crisp slanted left/right tick marks
    const perfGeo = skewXGeo(new THREE.PlaneGeometry(1, barH - 0.04));
    this.chargePerfectBand = new THREE.Mesh(
      perfGeo,
      new THREE.MeshBasicMaterial({
        color: 0x2cff88,
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
        depthTest: false,
      })
    );
    this.chargePerfectBand.position.set(0, 0, 0.009);
    this.chargePerfectBand.renderOrder = 24;
    this.chargeGroup.add(this.chargePerfectBand);

    const tickGeo = skewXGeo(new THREE.PlaneGeometry(0.06, barH + 0.12));
    const tickMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    this.chargeTickLeft = new THREE.Mesh(tickGeo, tickMat);
    this.chargeTickLeft.position.set(0, 0, 0.012);
    this.chargeTickLeft.renderOrder = 26;
    this.chargeGroup.add(this.chargeTickLeft);

    this.chargeTickRight = new THREE.Mesh(tickGeo, tickMat);
    this.chargeTickRight.position.set(0, 0, 0.012);
    this.chargeTickRight.renderOrder = 26;
    this.chargeGroup.add(this.chargeTickRight);

    this.chargeGroup.visible = false;
    this.root.add(this.chargeGroup);

    // 4. Grayish-white hollow thin inverted triangle for next-switch teammate
    const hollowOuter = new THREE.Shape();
    hollowOuter.moveTo(0, 0);
    hollowOuter.lineTo(-0.34, 0.56);
    hollowOuter.lineTo(0.34, 0.56);
    hollowOuter.closePath();

    const hollowHole = new THREE.Path();
    hollowHole.moveTo(0, 0.12);
    hollowHole.lineTo(-0.21, 0.47);
    hollowHole.lineTo(0.21, 0.47);
    hollowHole.closePath();
    hollowOuter.holes.push(hollowHole);

    const hollowMesh = new THREE.Mesh(
      new THREE.ShapeGeometry(hollowOuter),
      new THREE.MeshBasicMaterial({
        color: 0xe2ebf5,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthTest: false,
      })
    );
    hollowMesh.renderOrder = 19;
    this.nextSwitchGroup.add(hollowMesh);
    this.nextSwitchGroup.visible = false;
    this.root.add(this.nextSwitchGroup);

    // 5. Hard-light Pass landing glowing target reticle (hexagonal lock ring + 4 tactical chevrons)
    this.passOuterMat = new THREE.MeshBasicMaterial({
      color: 0x00eeff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const passOuter = new THREE.Mesh(new THREE.RingGeometry(1.26, 1.54, 6), this.passOuterMat);
    passOuter.rotation.x = -Math.PI / 2;
    this.passLandingGroup.add(passOuter);

    this.passInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.passInnerMesh = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.80, 6), this.passInnerMat);
    this.passInnerMesh.rotation.x = -Math.PI / 2;
    this.passLandingGroup.add(this.passInnerMesh);

    // 4 crisp hard-light target lock chevrons around the reticle
    const bracketShape = new THREE.Shape();
    bracketShape.moveTo(0, 0.36);
    bracketShape.lineTo(-0.26, 0.0);
    bracketShape.lineTo(-0.10, 0.0);
    bracketShape.lineTo(0, 0.16);
    bracketShape.lineTo(0.10, 0.0);
    bracketShape.lineTo(0.26, 0.0);
    bracketShape.closePath();
    const bracketGeo = new THREE.ShapeGeometry(bracketShape);
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2;
      const b = new THREE.Mesh(bracketGeo, this.passInnerMat);
      b.rotation.x = -Math.PI / 2;
      b.rotation.z = ang;
      b.position.set(Math.sin(ang) * 1.62, 0.02, Math.cos(ang) * 1.62);
      this.passLandingGroup.add(b);
    }

    this.passCoreMat = new THREE.MeshBasicMaterial({
      color: 0x3ef2ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const passCore = new THREE.Mesh(new THREE.CircleGeometry(0.46, 6), this.passCoreMat);
    passCore.rotation.x = -Math.PI / 2;
    this.passLandingGroup.add(passCore);

    this.passLandingGroup.visible = false;
    this.root.add(this.passLandingGroup);

    this.root.visible = false;
    scene.add(this.root);
  }

  /**
   * Semi-transparent glowing 3D Forward Guide Arrow floating ~2.5m ahead of the ball carrier,
   * rotating smoothly with joystick input, lighting up in shooting range, and stretching
   * green -> yellow -> red while charging a shot.
   */
  private buildCarrierGuideArrow(): void {
    this.carrierShaftMat = new THREE.MeshBasicMaterial({
      color: 0x52ffb2,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.carrierHeadMat = new THREE.MeshBasicMaterial({
      color: 0xa6ffd8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.carrierHaloMat = new THREE.MeshBasicMaterial({
      color: 0xffe066,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // Sleek glowing shaft extending forward along -Z (from z = 0 to z = -1.65)
    const shaftGeo = new THREE.PlaneGeometry(0.32, 1.55);
    shaftGeo.rotateX(-Math.PI / 2);
    shaftGeo.translate(0, 0, -0.78);
    const shaftH = new THREE.Mesh(shaftGeo, this.carrierShaftMat);
    shaftH.renderOrder = 17;
    this.carrierGuideScaleGroup.add(shaftH);

    // Crossed vertical fin so the guide arrow is readable from CAM 1, CAM 2, CAM 3, CAM 4
    const shaftVGeo = new THREE.PlaneGeometry(0.24, 1.55);
    shaftVGeo.rotateY(Math.PI / 2);
    shaftVGeo.rotateZ(Math.PI / 2);
    shaftVGeo.translate(0, 0, -0.78);
    const shaftV = new THREE.Mesh(shaftVGeo, this.carrierShaftMat);
    shaftV.renderOrder = 17;
    this.carrierGuideScaleGroup.add(shaftV);

    // Sculpted chevron arrowhead tip pointing along -Z
    const chevShape = new THREE.Shape();
    chevShape.moveTo(0, 1.15);
    chevShape.lineTo(-0.68, 0.0);
    chevShape.lineTo(-0.28, 0.14);
    chevShape.lineTo(0, 0.62);
    chevShape.lineTo(0.28, 0.14);
    chevShape.lineTo(0.68, 0.0);
    chevShape.closePath();

    const chevGeo = new THREE.ShapeGeometry(chevShape);
    const chevH = new THREE.Mesh(chevGeo, this.carrierHeadMat);
    chevH.rotation.x = -Math.PI / 2;
    chevH.position.set(0, 0.02, -1.35);
    chevH.renderOrder = 18;
    this.carrierGuideScaleGroup.add(chevH);

    // Range-lock glowing halo ring around the arrow base
    this.carrierHaloMesh = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.68, 28), this.carrierHaloMat);
    this.carrierHaloMesh.rotation.x = -Math.PI / 2;
    this.carrierHaloMesh.position.set(0, 0.01, -0.9);
    this.carrierHaloMesh.renderOrder = 17;
    this.carrierGuideScaleGroup.add(this.carrierHaloMesh);

    this.carrierGuideGroup.add(this.carrierGuideScaleGroup);
  }

  private buildFinesseCurvePreview(): void {
    const segs = this.finesseSegments;
    const vertsPerPlane = segs * 2;
    const totalVerts = vertsPerPlane * 2;
    const positions = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const indices: number[] = [];

    for (let plane = 0; plane < 2; plane++) {
      const baseV = plane * vertsPerPlane;
      for (let i = 0; i < segs; i++) {
        const u = i / (segs - 1);
        const vi = baseV + i * 2;
        uvs[vi * 2 + 0] = u;
        uvs[vi * 2 + 1] = 0.0;
        uvs[(vi + 1) * 2 + 0] = u;
        uvs[(vi + 1) * 2 + 1] = 1.0;
        if (i < segs - 1) {
          const a = vi;
          const b = vi + 1;
          const c = vi + 2;
          const d = vi + 3;
          indices.push(a, b, c, b, d, c);
        }
      }
    }

    this.finesseRibbonGeo = new THREE.BufferGeometry();
    this.finesseRibbonGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.finesseRibbonGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.finesseRibbonGeo.setIndex(indices);

    this.finesseRibbonMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      uniforms: {
        uColorCyan: { value: new THREE.Color(0x00dcff) },
        uColorGold: { value: new THREE.Color(0xffc024) },
        uTime: { value: 0 },
        uOpacity: { value: 0.9 },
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
          float crossCore = pow(max(0.0, 1.0 - edgeDist), 1.35);
          float hotLine = pow(max(0.0, 1.0 - edgeDist), 4.2);

          // Animated flowing 3D dashes marching from player toward target hoop
          float dashPhase = fract(vUv.x * 13.0 - uTime * 3.4);
          float dashMask = smoothstep(0.08, 0.2, dashPhase) * (1.0 - smoothstep(0.68, 0.84, dashPhase));

          // Subtle continuous halo spine connecting the dashes so the 3D bend is always readable
          float spine = 0.24 * hotLine;
          float startFade = smoothstep(0.0, 0.05, vUv.x);
          float endFade = 1.0 - smoothstep(0.92, 1.0, vUv.x);

          vec3 col = mix(uColorCyan, uColorGold, clamp(vUv.x * 0.92 + 0.08 * sin(uTime * 5.0), 0.0, 1.0));
          col = col * (1.18 + 0.32 * dashMask) + vec3(1.0, 0.96, 0.82) * hotLine * dashMask * 0.65;

          float alpha = clamp((crossCore * dashMask * 0.88 + spine) * startFade * endFade * uOpacity, 0.0, 0.92);
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.finesseRibbonMesh = new THREE.Mesh(this.finesseRibbonGeo, this.finesseRibbonMat);
    this.finesseRibbonMesh.frustumCulled = false;
    this.finesseRibbonMesh.renderOrder = 18;
    this.finesseGroup.add(this.finesseRibbonMesh);

    // 3D glowing conical arrowhead tip pointing into the target hoop
    this.finesseTipMat = new THREE.MeshBasicMaterial({
      color: 0xffdf66,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.finesseTipMesh = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.9, 12), this.finesseTipMat);
    this.finesseTipMesh.renderOrder = 19;
    this.finesseGroup.add(this.finesseTipMesh);

    // Glowing cyan-gold target lock ring around the destination hoop center
    this.finesseTargetRingMat = new THREE.MeshBasicMaterial({
      color: 0x30f5ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.finesseTargetRing = new THREE.Mesh(new THREE.RingGeometry(3.55, 4.45, 40), this.finesseTargetRingMat);
    this.finesseTargetRing.renderOrder = 18;
    this.finesseGroup.add(this.finesseTargetRing);
  }

  private updateFinesseCurveGeometry(points: THREE.Vector3[], elapsed: number, targetPos: THREE.Vector3 | null): void {
    const segs = this.finesseSegments;
    const count = Math.min(segs, points.length);
    if (count < 2) {
      this.finesseGroup.visible = false;
      return;
    }

    const posAttr = this.finesseRibbonGeo.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const vertsPerPlane = segs * 2;

    for (let i = 0; i < segs; i++) {
      const idx = Math.min(i, count - 1);
      const p = points[idx];
      if (idx < count - 1) {
        this.tmpTan.subVectors(points[idx + 1], p);
      } else {
        this.tmpTan.subVectors(p, points[idx - 1]);
      }
      if (this.tmpTan.lengthSq() < 1e-6) {
        this.tmpTan.set(0, 0, -1);
      } else {
        this.tmpTan.normalize();
      }

      const refUp = Math.abs(this.tmpTan.y) > 0.92 ? this.tmpAltUp : this.tmpWorldUp;
      this.tmpRight.crossVectors(this.tmpTan, refUp).normalize();
      this.tmpUp.crossVectors(this.tmpRight, this.tmpTan).normalize();

      const t = i / (segs - 1);
      const hw = THREE.MathUtils.lerp(0.38, 0.62, Math.sin(t * Math.PI * 0.85));

      const vi0 = i * 2;
      arr[vi0 * 3 + 0] = p.x - this.tmpRight.x * hw;
      arr[vi0 * 3 + 1] = p.y - this.tmpRight.y * hw;
      arr[vi0 * 3 + 2] = p.z - this.tmpRight.z * hw;
      arr[(vi0 + 1) * 3 + 0] = p.x + this.tmpRight.x * hw;
      arr[(vi0 + 1) * 3 + 1] = p.y + this.tmpRight.y * hw;
      arr[(vi0 + 1) * 3 + 2] = p.z + this.tmpRight.z * hw;

      const vi1 = vertsPerPlane + i * 2;
      arr[vi1 * 3 + 0] = p.x - this.tmpUp.x * hw;
      arr[vi1 * 3 + 1] = p.y - this.tmpUp.y * hw;
      arr[vi1 * 3 + 2] = p.z - this.tmpUp.z * hw;
      arr[(vi1 + 1) * 3 + 0] = p.x + this.tmpUp.x * hw;
      arr[(vi1 + 1) * 3 + 1] = p.y + this.tmpUp.y * hw;
      arr[(vi1 + 1) * 3 + 2] = p.z + this.tmpUp.z * hw;
    }
    posAttr.needsUpdate = true;
    this.finesseRibbonMat.uniforms.uTime.value = elapsed;

    // Position and orient 3D arrowhead tip at the end of the preview curve
    const endPt = points[count - 1];
    const prevPt = points[count - 2];
    this.tmpTan.subVectors(endPt, prevPt);
    if (this.tmpTan.lengthSq() > 1e-6) {
      this.tmpTan.normalize();
      this.finesseTipMesh.position.copy(endPt).addScaledVector(this.tmpTan, -0.75);
      this.finesseTipMesh.quaternion.setFromUnitVectors(this.tmpYAxis, this.tmpTan);
      this.finesseTipMesh.visible = true;
      this.finesseTipMat.opacity = 0.8 + Math.sin(elapsed * 9.0) * 0.16;
    } else {
      this.finesseTipMesh.visible = false;
    }

    if (targetPos) {
      this.finesseTargetRing.visible = true;
      this.finesseTargetRing.position.copy(targetPos);
      const pulse = 0.94 + Math.sin(elapsed * 8.0) * 0.09;
      this.finesseTargetRing.scale.setScalar(pulse);
      this.finesseTargetRingMat.opacity = 0.62 + Math.sin(elapsed * 7.0) * 0.2;
    } else {
      this.finesseTargetRing.visible = false;
    }
  }

  public update(params: IndicatorUpdateParams): void {
    this.root.visible = params.visible;
    if (!params.visible) return;

    const { elapsed, cameraPos, activeRider, nextSwitchRider } = params;
    const isFinessePreview = Boolean(
      params.finessePreviewActive &&
      params.finessePreviewPoints &&
      params.finessePreviewPoints.length >= 2
    );

    // 1 & 2. Active rider overhead green triangle & under-broom directional ring
    if (activeRider) {
      const distCam = activeRider.position.distanceTo(cameraPos);
      const triScale = THREE.MathUtils.clamp(distCam / 18, 0.85, 3.0);
      this.activeHeadGroup.visible = true;
      const bob = Math.sin(elapsed * 5.2) * 0.10;
      this.activeHeadGroup.position.set(
        activeRider.position.x,
        activeRider.position.y + 1.82 + bob,
        activeRider.position.z
      );
      this.activeHeadGroup.scale.setScalar(triScale);
      this.activeHeadGroup.lookAt(cameraPos);

      this.activeDirGroup.visible = true;
      this.activeDirGroup.position.set(
        activeRider.position.x,
        activeRider.position.y - 0.74,
        activeRider.position.z
      );
      this.activeDirGroup.rotation.set(0, activeRider.yaw, 0);
      const pulse = 0.56 + Math.sin(elapsed * 4.5) * 0.12;
      this.activeDirRingMat.opacity = pulse;
      const isPowerCharge = params.charging && params.shotType === 'power';
      this.activeDirRingMat.color.copy(
        isFinessePreview ? this.dirFinesseRingColor : isPowerCharge ? this.dirPowerRingColor : this.dirDefaultRingColor
      );
      // Replace straight forward arrow with 3D cyan-gold dashed curve while FINESSE charge is locked!
      this.activeDirArrowMesh.visible = !isFinessePreview && !params.hasBall;
      this.activeDirArrowMat.opacity = 0.84 + Math.sin(elapsed * 6.0) * 0.14;

      // 2S. Update outer curved stamina arc (Green -> Yellow -> Red)
      const sRatio = THREE.MathUtils.clamp(
        params.staminaRatio !== undefined ? params.staminaRatio : activeRider.stamina / Math.max(1, activeRider.staminaMax),
        0,
        1
      );
      this.staminaArcMat.uniforms.uStamina.value = sRatio;
      if (sRatio >= 0.5) {
        this.staminaTempColor.lerpColors(this.staminaYellow, this.staminaGreen, (sRatio - 0.5) / 0.5);
      } else {
        this.staminaTempColor.lerpColors(this.staminaRed, this.staminaYellow, sRatio / 0.5);
      }
      (this.staminaArcMat.uniforms.uColor.value as THREE.Color).copy(this.staminaTempColor);
      const isLowStamina = Boolean(params.staminaExhausted) || sRatio < 0.25;
      this.staminaArcMat.uniforms.uPulse.value = isLowStamina ? 0.5 + 0.5 * Math.sin(elapsed * 12.0) : 0.0;

      // 2A. Ball-Carrier Floating Forward Guide Arrow (~2.5m ahead of broom, rotates with joystick)
      const showCarrierGuide = Boolean(params.hasBall) && !isFinessePreview;
      if (showCarrierGuide) {
        this.carrierGuideGroup.visible = true;
        if (params.aimDir && params.aimDir.lengthSq() > 1e-4) {
          this.tmpAimFwd.copy(params.aimDir).normalize();
        } else {
          this.tmpAimFwd.set(0, 0, -1).applyQuaternion(activeRider.quaternion).normalize();
        }
        const refUp = Math.abs(this.tmpAimFwd.y) > 0.92 ? this.tmpAltUp : this.tmpWorldUp;
        this.tmpAimRight.crossVectors(this.tmpAimFwd, refUp).normalize();
        this.tmpAimUp.crossVectors(this.tmpAimRight, this.tmpAimFwd).normalize();
        const backVec = this.tmpTan.copy(this.tmpAimFwd).negate();
        this.tmpAimMat.makeBasis(this.tmpAimRight, this.tmpAimUp, backVec);
        this.tmpAimQuat.setFromRotationMatrix(this.tmpAimMat);

        this.carrierGuideGroup.position
          .copy(activeRider.position)
          .addScaledVector(this.tmpAimFwd, 2.55)
          .addScaledVector(this.tmpAimUp, -0.15);
        this.carrierGuideGroup.quaternion.copy(this.tmpAimQuat);

        const c = params.charging ? THREE.MathUtils.clamp(params.chargeRatio, 0, 1) : 0;
        const inRange = Boolean(params.inShotRange);
        // Stretch dynamically while charging, or gently pulse when in shooting range
        const lenScale = params.charging
          ? 1.05 + c * 1.15
          : inRange
            ? 1.16 + Math.sin(elapsed * 7.5) * 0.08
            : 0.96;
        const widScale = params.charging ? 1.05 + c * 0.32 : inRange ? 1.12 : 0.95;
        this.carrierGuideScaleGroup.scale.set(widScale, 1.0, lenScale);

        if (params.charging) {
          if (params.shotType === 'power') {
            this.guideTempColor.lerpColors(this.guideRangeColor, this.guidePowerColor, Math.min(1, c * 1.15));
          } else if (c < 0.55) {
            this.guideTempColor.lerpColors(this.chargeLowColor, this.chargeMidColor, c / 0.55);
          } else {
            this.guideTempColor.lerpColors(this.chargeMidColor, this.chargeHighColor, (c - 0.55) / 0.45);
          }
          this.carrierShaftMat.color.copy(this.guideTempColor);
          this.carrierHeadMat.color.copy(this.guideTempColor).lerp(new THREE.Color(0xffffff), 0.25);
          this.carrierShaftMat.opacity = 0.86;
          this.carrierHeadMat.opacity = 0.98;
          this.carrierHaloMat.color.copy(this.guideTempColor);
          this.carrierHaloMat.opacity = 0.55 + Math.sin(elapsed * 14) * 0.2;
          this.carrierHaloMesh.scale.setScalar(1.1 + c * 0.45);
        } else if (inRange) {
          // Lights up brightly when in effective shooting range and aimed at a hoop!
          const glowPulse = 0.5 + 0.5 * Math.sin(elapsed * 7.2);
          this.guideTempColor.lerpColors(this.guideBaseColor, this.guideRangeColor, 0.55 + glowPulse * 0.35);
          this.carrierShaftMat.color.copy(this.guideTempColor);
          this.carrierHeadMat.color.setHex(0xfff5a8);
          this.carrierShaftMat.opacity = 0.82 + glowPulse * 0.14;
          this.carrierHeadMat.opacity = 0.96;
          this.carrierHaloMat.color.setHex(0xffe066);
          this.carrierHaloMat.opacity = 0.42 + glowPulse * 0.28;
          this.carrierHaloMesh.scale.setScalar(1.0 + glowPulse * 0.22);
        } else {
          this.carrierShaftMat.color.copy(this.guideBaseColor);
          this.carrierHeadMat.color.setHex(0xa6ffd8);
          this.carrierShaftMat.opacity = 0.56;
          this.carrierHeadMat.opacity = 0.78;
          this.carrierHaloMat.opacity = 0.0;
        }
      } else {
        this.carrierGuideGroup.visible = false;
      }

      // Subtle auto-aim lock ring on the targeted golden hoop when in range (non-finesse)
      if (showCarrierGuide && params.inShotRange && params.lockedHoopPos) {
        this.aimLockRing.visible = true;
        this.aimLockRing.position.copy(params.lockedHoopPos);
        const lockPulse = 0.95 + Math.sin(elapsed * 8.5) * 0.07;
        this.aimLockRing.scale.setScalar(lockPulse);
        this.aimLockRingMat.color.setHex(isPowerCharge ? 0xff6224 : 0xffe066);
        this.aimLockRingMat.opacity = params.charging ? 0.78 : 0.42 + Math.sin(elapsed * 6.5) * 0.14;
      } else {
        this.aimLockRing.visible = false;
      }

      if (isFinessePreview && params.finessePreviewPoints) {
        this.finesseGroup.visible = true;
        this.updateFinesseCurveGeometry(params.finessePreviewPoints, elapsed, params.finesseTargetPos || null);
      } else {
        this.finesseGroup.visible = false;
      }

      // 3. Above-Head Power Bar (right above the green inverted triangle indicator)
      //    Shot: Green (light/controlled) -> Yellow (mid accurate) -> Red (max Power Shot) + SHO-scaled sweet-spot ticks
      //    Pass: Cyan (Bullet Pass) -> Gold (Lob / Hail Mary Pass)
      if (params.charging) {
        const barScale = THREE.MathUtils.clamp(triScale * 1.02, 0.9, 2.8);
        this.chargeGroup.visible = true;
        this.chargeGroup.position.set(
          activeRider.position.x,
          activeRider.position.y + 1.82 + bob + 0.86 * triScale,
          activeRider.position.z
        );
        this.chargeGroup.scale.setScalar(barScale);
        this.chargeGroup.lookAt(cameraPos);
        const c = THREE.MathUtils.clamp(params.chargeRatio, 0.04, 1.0);
        this.chargeFillMesh.scale.set(c, 1, 1);

        const isPassBar = params.chargingKind === 'pass';
        const fw = this.chargeFillWidth;

        if (isPassBar) {
          // Single white threshold tick at 0.36 separating Short-Tap Bullet Pass vs Long-Press Lob Pass
          this.chargePerfectBand.visible = false;
          this.chargeTickLeft.visible = true;
          this.chargeTickRight.visible = false;
          this.chargeTickLeft.position.x = -fw * 0.5 + 0.36 * fw;
          if (c < 0.36) {
            this.chargeTempColor.copy(this.chargePassBulletColor);
            this.chargeBorderMat.color.setHex(0xb8f8ff);
          } else {
            this.chargeTempColor.lerpColors(this.chargePassBulletColor, this.chargePassLobColor, (c - 0.36) / 0.64);
            this.chargeBorderMat.color.setHex(0xffe888);
          }
          this.chargeFillMat.color.copy(this.chargeTempColor);
        } else {
          const pMin = THREE.MathUtils.clamp(params.perfectZoneMin ?? 0.52, 0.15, 0.82);
          const pMax = THREE.MathUtils.clamp(params.perfectZoneMax ?? 0.80, pMin + 0.08, 0.94);
          const xLeft = -fw * 0.5 + pMin * fw;
          const xRight = -fw * 0.5 + pMax * fw;
          this.chargePerfectBand.visible = true;
          this.chargeTickLeft.visible = true;
          this.chargeTickRight.visible = true;
          this.chargePerfectBand.position.x = (xLeft + xRight) * 0.5;
          this.chargePerfectBand.scale.x = Math.max(0.05, xRight - xLeft);
          this.chargeTickLeft.position.x = xLeft;
          this.chargeTickRight.position.x = xRight;

          // Green (light/controlled) -> Yellow (accurate mid-power) -> Red (max Power Shot)
          if (c < 0.48) {
            this.chargeTempColor.lerpColors(this.chargeLowColor, this.chargeMidColor, (c / 0.48) * 0.65);
            this.chargeBorderMat.color.setHex(params.shotType === 'finesse' ? 0x7ef8ff : 0xd8ffe6);
          } else if (c < 0.78) {
            this.chargeTempColor.lerpColors(this.chargeMidColor, this.chargeHighColor, ((c - 0.48) / 0.30) * 0.35);
            this.chargeBorderMat.color.setHex(params.shotType === 'finesse' ? 0xffe888 : 0xfff3b0);
          } else {
            const redT = THREE.MathUtils.clamp((c - 0.78) / 0.22, 0, 1);
            this.chargeTempColor.lerpColors(new THREE.Color(0xff7b1c), this.chargeHighColor, redT);
            // Hot pulsing border at full red / Power Shot zone
            const hotPulse = 0.5 + 0.5 * Math.sin(elapsed * 22);
            this.chargeBorderMat.color.setHex(hotPulse > 0.5 ? 0xffffff : 0xffaa44);
          }
          this.chargeFillMat.color.copy(this.chargeTempColor);
        }
      } else {
        this.chargeGroup.visible = false;
      }
    } else {
      this.activeHeadGroup.visible = false;
      this.activeDirGroup.visible = false;
      this.carrierGuideGroup.visible = false;
      this.aimLockRing.visible = false;
      this.finesseGroup.visible = false;
      this.chargeGroup.visible = false;
    }

    // 4. Next-switch teammate grayish-white hollow thin inverted triangle
    if (nextSwitchRider) {
      const distNext = nextSwitchRider.position.distanceTo(cameraPos);
      const nextScale = THREE.MathUtils.clamp(distNext / 16, 0.95, 3.4);
      this.nextSwitchGroup.visible = true;
      const bob = Math.sin(elapsed * 4.0 + 1.4) * 0.10;
      this.nextSwitchGroup.position.set(
        nextSwitchRider.position.x,
        nextSwitchRider.position.y + 1.86 + bob,
        nextSwitchRider.position.z
      );
      this.nextSwitchGroup.scale.setScalar(nextScale);
      this.nextSwitchGroup.lookAt(cameraPos);
    } else {
      this.nextSwitchGroup.visible = false;
    }

    // 5. Pass landing glowing target marker (color-coded by Bullet / Lob / Box Curve Pass)
    if (params.passLandingActive && params.passLandingAlpha > 0.01) {
      this.passLandingGroup.visible = true;
      this.passLandingGroup.position.copy(params.passLandingPos);
      this.passLandingGroup.rotation.y = elapsed * 2.8;
      const ringScale = 0.88 + Math.sin(elapsed * 10) * 0.16;
      this.passInnerMesh.scale.setScalar(ringScale);
      const a = THREE.MathUtils.clamp(params.passLandingAlpha, 0, 1);
      if (params.passType === 'curve') {
        this.passOuterMat.color.setHex(0x30f5ff);
        this.passInnerMat.color.setHex(0xffd84d);
        this.passCoreMat.color.setHex(0x52ffea);
      } else if (params.passType === 'lob') {
        this.passOuterMat.color.setHex(0xffd84d);
        this.passInnerMat.color.setHex(0xfff4b0);
        this.passCoreMat.color.setHex(0xffc436);
      } else {
        this.passOuterMat.color.setHex(0x3ef2ff);
        this.passInnerMat.color.setHex(0xaaffdd);
        this.passCoreMat.color.setHex(0x3ef2ff);
      }
      this.passOuterMat.opacity = 0.88 * a;
      this.passInnerMat.opacity = 0.76 * a;
      this.passCoreMat.opacity = 0.34 * a;
    } else {
      this.passLandingGroup.visible = false;
    }
  }
}
