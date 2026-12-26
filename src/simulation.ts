import * as THREE from 'three';
import { AudioSystem } from './audio';
import {
  applyRiderPhysiqueVisual,
  createBroomShowcaseMesh,
  createIronThorn,
  createRiderMesh,
  createScoringBall,
  createStarlightSprite,
  createTeams,
  createTrainingRider,
  createWindTrailMesh,
  LoadedModels,
  updateCapeClothAnimation,
  updateRiderProceduralAnimation,
} from './entities';
import { ARENA_RX, ARENA_RZ, DOME_HEIGHT, DOME_RX, DOME_RZ, GOAL_Z, HOOP_SPACING_X, StadiumBuilder } from './stadium';
import {
  ActiveSkillMove,
  BROOMS,
  BroomCosmetics,
  BroomId,
  CameraMode,
  computeEffectivePlayerStats,
  DEFAULT_COSMETICS,
  DEFAULT_GAME_SETTINGS,
  FinesseCurveMode,
  FinesseCurveSolution,
  GameSettings,
  getSquadPlayer,
  GoalBroadcastInfo,
  HARD_LIGHT_GOAL_VFX,
  HoopGoal,
  HOUSES,
  HouseId,
  InspectMode,
  IronThorn,
  MatchConfig,
  MatchPhase,
  PassType,
  PenaltyState,
  RiderEntity,
  RiderRig,
  ScreenState,
  ShotType,
  SKILL_MOVES,
  SkillMoveType,
  StarlightSprite,
  SwipeShotPayload,
  WeatherType,
  MatchEndSummary,
} from './types';
import { getTeamConfig, getTeamTactics, TeamId } from './tournaments';
import {
  applyClubTacticsToAI,
  computeClubEffectiveStats,
  getCoachById,
  getPlayerFitness,
} from './clubManager';
import { WorldIndicators } from './indicators';
import { BroomWeatherFX } from './weatherFx';
import { FlightFXSystem } from './flightFx';
import { CurveShotFX } from './curveFx';
import { cancelHaptics, triggerGoalHaptics as playGoalHaptics, triggerSkillMoveHaptics } from './haptics';

export interface ControlInput {
  moveX: number; // -1..1 (turn left/right)
  moveY: number; // -1..1 (pitch up/down: +1 climb/forward-up, -1 dive)
  sprinting: boolean;
}

export interface SimulationCallbacks {
  onGoalBanner: (title: string, sub: string) => void;
  onGoalBroadcast: (info: GoalBroadcastInfo) => void;
  onTacticalText: (text: string) => void;
  onPenaltyUI: (pen: PenaltyState) => void;
  onMatchEnd: (homeScore: number, awayScore: number, reason: string, summary?: MatchEndSummary) => void;
  onEarnStarlight?: (amount: number, reason: string) => void;
}

export class MatchSimulation {
  public static readonly PHASE2_START = 210; // 3:30
  public static readonly PHASE3_START = 330; // 5:30
  public static readonly WEATHER_HOLD_MATCH = 68; // seconds before next dynamic weather shift
  public static readonly WEATHER_HOLD_TRAINING = 75;
  public static readonly WEATHER_TRANSITION_DURATION = 12; // smooth 12s blend

  public screen: ScreenState = 'loading';
  public config: MatchConfig;
  public settings: GameSettings = { ...DEFAULT_GAME_SETTINGS };
  public cameraMode: CameraMode = 1;

  public applySettings(s: GameSettings): void {
    this.settings = { ...DEFAULT_GAME_SETTINGS, ...s };
  }

  // Dynamic Mid-Match Weather State
  public currentWeather: WeatherType = 'clear';
  public fromWeather: WeatherType = 'clear';
  public weatherTransition = 1; // 0..1 (1 = settled)
  public clearWeight = 1;
  public stormWeight = 0;
  public snowWeight = 0;
  public pitchWetness = 0;
  private weatherHoldTimer = 0;

  public homeScore = 0;
  public awayScore = 0;
  public homeGoals = 0;
  public awayGoals = 0;
  public homePowerGoals = 0;
  public homeFinesseGoals = 0;
  public scenarioTimeLimit = 0;
  public scenarioWeatherLocked = false;
  public homeCaughtSprite = false;
  public awayCaughtSprite = false;
  public trainingGoals = 0;
  public trainingAttempts = 0;
  public trainingPoints = 0;
  public riders: RiderEntity[] = [];
  public activeRiderIndex = 0;

  public getHomeTeamId(): TeamId {
    return this.config.homeTeam || this.config.homeHouse;
  }

  public getAwayTeamId(): TeamId {
    return this.config.awayTeam || this.config.awayHouse;
  }

  // Background 3-phase dynamic pacing (5–7 min target, no HUD countdown)
  public matchElapsed = 0;
  private announcedPhase2 = false;
  private announcedPhase3 = false;
  private aiSpriteCatchCooldown = 0;

  // Lobby 3D Showcase & Broom/Wardrobe 360 Inspector
  public lobbyShowcaseRoot: THREE.Group | null = null;
  private lobbyShowcaseCape?: THREE.Object3D;
  private lobbyShowcaseRiderBody?: THREE.Object3D;
  private lobbyShowcaseRig?: RiderRig;
  private lobbyPreviewBall!: THREE.Group;
  private lobbySkillMove: SkillMoveType = 'none';
  private lobbySkillTimer = 0;
  private lobbySkillDuration = 0.6;
  public broomInspectRoot: THREE.Group | null = null;
  public inspectingBroom: BroomId | null = null;
  public inspectMode: InspectMode = 'none';
  public readonly showcaseCenter = new THREE.Vector3(0, 22, 0);

  // Training ball auto-return
  private trainingBallReturnTimer = 0;

  // Scoring ball (魔球) + glowing Power Shot trail & 3D Finesse Curve Ribbon Trail
  public ballMesh: THREE.Group;
  private ballHaloMat: THREE.MeshBasicMaterial | null = null;
  private ballTrailMesh: THREE.Mesh;
  private ballTrailHistory: THREE.Vector3[] = [];
  public ballPos = new THREE.Vector3(0, 20, 0);
  public ballVel = new THREE.Vector3();
  public ballCurve = 0;
  public ballCarrierId: string | null = null;
  public lastShooterId: string | null = null;
  public ballPickupLock = 0;
  public lastScorerTeam: 'home' | 'away' = 'home';

  // 3D Multi-Directional Finesse Curve (Magnus Force) & Power Shot VFX state
  public finesseActive = false;
  public powerShotActive = false;
  public reboundCount = 0;
  public finesseElapsed = 0;
  public finesseFlightTime = 1.0;
  public finesseMagnusAccel = new THREE.Vector3();
  public finesseSpinAxis = new THREE.Vector3(0, 1, 0);
  public finesseSpinSpeed = 28;
  public finesseCurveMode: FinesseCurveMode = 'none';
  public finesseInitialLaunchPos = new THREE.Vector3();
  public finesseInitialLaunchDir = new THREE.Vector3(0, 0, -1);
  public finesseTargetTeam: 'home' | 'away' | null = null;
  public finesseTargetHoopPos = new THREE.Vector3();
  public finesseKeeperBaited = false;
  private finessePreviewPoints: THREE.Vector3[] = [];
  private finessePreviewTargetPos = new THREE.Vector3();
  private curveFx: CurveShotFX;

  // Smart Auto-Aim & Input cache
  public lastInput: ControlInput = { moveX: 0, moveY: 0, sprinting: false };
  public lastAutoAimHoop: HoopGoal | null = null;
  public inEffectiveShotRange = false;

  // Hazards & Starlight Sprite
  public ironThorns: IronThorn[] = [];
  public sprite!: StarlightSprite;
  public opponentChasingSprite = false;
  public nearSpriteForCatch = false;

  // Shot & Pass charging + Pass landing marker
  public chargingShot = false;
  public shotCharge = 0; // 0..1
  public shotType: ShotType = 'normal';
  public lastShotType: ShotType = 'normal';

  public chargingPass = false;
  public passCharge = 0; // 0..1
  public passLandingPos = new THREE.Vector3();
  public passLandingTimer = 0;
  private passLandingMaxTimer = 1.4;
  public passActive = false;
  public passType: PassType = 'bullet';
  public lastPassType: PassType = 'bullet';
  public passElapsed = 0;
  public passFlightTime = 0.65;
  public passMagnusAccel = new THREE.Vector3();
  public passTargetId: string | null = null;
  public passCurveActive = false;
  public inOpponentBox = false;

  // Camera FX, Skill Move Slow-Mo & Goal Celebration state
  public thornWarningAlpha = 0;
  public speedLinesAlpha = 0;
  public cameraShake = 0;
  public slowMoTimer = 0;
  public skillBeatCount = 0;
  public tackleCamTimer = 0;
  public tackleCamTarget = new THREE.Vector3();
  public cameraSwitchTimer = 0;
  public goalCamTimer = 0;
  public goalScorerId: string | null = null;
  private pendingKickoffTeam: 'home' | 'away' | null = null;

  // In-world 3D indicators, broom weather splash/frost FX & high-speed flight light trails/afterimages
  private indicators: WorldIndicators;
  private weatherFx: BroomWeatherFX;
  private flightFx: FlightFXSystem;

  // Penalty Shootout state
  public penalty: PenaltyState = {
    active: false,
    round: 1,
    turn: 'player_shoot',
    phase: 'choose',
    phaseTimer: 0,
    homeResults: [],
    awayResults: [],
    chosenShot: 'normal',
    chosenLane: 0,
    aiLane: 0,
    ballPos: new THREE.Vector3(0, 18, -(GOAL_Z - 28)),
    ballVel: new THREE.Vector3(),
    ballCurve: 0,
  };

  private scene: THREE.Scene;
  private stadium: StadiumBuilder;
  private models: LoadedModels;
  private audio: AudioSystem;
  private cb: SimulationCallbacks;

  private elapsed = 0;
  private tacticalTimer = 0;
  private barrierSoundCooldown = 0;
  private passLockTimer = 0;

  constructor(
    scene: THREE.Scene,
    stadium: StadiumBuilder,
    models: LoadedModels,
    audio: AudioSystem,
    config: MatchConfig,
    cb: SimulationCallbacks
  ) {
    this.scene = scene;
    this.stadium = stadium;
    this.models = models;
    this.audio = audio;
    this.config = config;
    this.cb = cb;

    this.ballMesh = createScoringBall();
    // Cache outer glow halo material so we can tint it cyan-gold during 3D Finesse Shots
    const haloObj = this.ballMesh.children[2] as THREE.Mesh | undefined;
    if (haloObj && haloObj.material instanceof THREE.MeshBasicMaterial) {
      this.ballHaloMat = haloObj.material;
    }
    this.scene.add(this.ballMesh);

    for (let i = 0; i < 28; i++) {
      this.finessePreviewPoints.push(new THREE.Vector3());
    }

    this.lobbyPreviewBall = createScoringBall();
    this.lobbyPreviewBall.visible = false;
    this.scene.add(this.lobbyPreviewBall);

    const bTrail = createWindTrailMesh(this.scene, 14);
    this.ballTrailMesh = bTrail.mesh;
    this.ballTrailHistory = bTrail.history;
    ((this.ballTrailMesh.material as THREE.ShaderMaterial).uniforms.uColor.value as THREE.Color).setHex(0xffb84d);

    this.indicators = new WorldIndicators(this.scene);
    this.weatherFx = new BroomWeatherFX(this.scene);
    this.weatherFx.setTailStyle(config.cosmetics?.tail || DEFAULT_COSMETICS.tail);
    this.flightFx = new FlightFXSystem(
      this.scene,
      config.homeHouse,
      config.awayHouse,
      config.broom,
      config.cosmetics || DEFAULT_COSMETICS
    );
    this.curveFx = new CurveShotFX(this.scene);
    this.setWeather(config.weather, true);

    this.rebuildEntities();
    this.refreshLobbyShowcase(config.homeHouse, config.broom, config.cosmetics || DEFAULT_COSMETICS);
    this.setMatchEntitiesVisible(false);
  }

  public get activeRider(): RiderEntity {
    return this.riders[this.activeRiderIndex] || this.riders[0];
  }

  public get playerHasBall(): boolean {
    return !!this.activeRider && this.ballCarrierId === this.activeRider.id;
  }

  public get teammateHasBall(): boolean {
    if (!this.ballCarrierId || !this.activeRider) return false;
    if (this.ballCarrierId === this.activeRider.id) return false;
    const carrier = this.riders.find((r) => r.id === this.ballCarrierId);
    return !!carrier && carrier.team === 'home';
  }

  public get allyChaserCount(): number {
    if (!this.activeRider) return 0;
    return this.riders.filter((r) => r.team === 'home' && r.role === 'striker' && r.id !== this.activeRider.id).length;
  }

  public getPassButtonMode(): 'pass' | 'call' | 'switch' {
    if (this.playerHasBall) return 'pass';
    if (this.teammateHasBall) return 'call';
    return 'switch';
  }

  public get isActiveFlight(): boolean {
    return this.screen === 'playing' || this.screen === 'training';
  }

  public get matchPhase(): MatchPhase {
    if (this.matchElapsed < MatchSimulation.PHASE2_START) return 1;
    if (this.matchElapsed < MatchSimulation.PHASE3_START) return 2;
    return 3;
  }

  public getPlayerSpriteCatchRadius(): number {
    if (this.matchPhase === 1) return 0;
    if (this.matchPhase === 2) return 11;
    const climaxT = THREE.MathUtils.clamp((this.matchElapsed - MatchSimulation.PHASE3_START) / 90, 0, 1);
    return 15 + climaxT * 7; // 15m -> 22m forgiving catch window in Climax Phase
  }

  public setMatchElapsed(seconds: number): void {
    this.matchElapsed = Math.max(0, seconds);
    const phase = this.matchPhase;
    if (phase === 1) {
      this.announcedPhase2 = false;
      this.announcedPhase3 = false;
      this.opponentChasingSprite = false;
      this.nearSpriteForCatch = false;
      if (this.sprite && !this.sprite.caught) {
        this.sprite.visible = false;
        this.sprite.mesh.visible = false;
        this.sprite.position.set(0, DOME_HEIGHT + 45, 0);
      }
    } else if (this.screen === 'playing' && this.sprite && !this.sprite.caught) {
      if (phase === 2) this.announcedPhase3 = false;
      if (!this.sprite.visible || this.sprite.position.y > DOME_HEIGHT - 8) {
        this.spawnSpriteInSky(phase === 2 ? 64 : 48);
        this.sprite.phaseCycleTimer = phase === 2 ? 12 : 24;
      }
    }
  }

  private spawnSpriteInSky(baseAlt = 60): void {
    const ang = Math.random() * Math.PI * 2;
    const rad = 0.25 + Math.random() * 0.48;
    this.sprite.position.set(
      Math.cos(ang) * DOME_RX * rad,
      baseAlt + (Math.random() - 0.3) * 26,
      Math.sin(ang) * DOME_RZ * rad
    );
    this.sprite.velocity.set(0, 0, 0);
    this.pickSpriteWaypoint(this.matchPhase === 3 ? 34 : 46, this.matchPhase === 3 ? 66 : 94);
    this.sprite.visible = true;
    this.sprite.mesh.visible = true;
    this.sprite.mesh.position.copy(this.sprite.position);
  }

  private pickSpriteWaypoint(minY: number, maxY: number): void {
    const ang = Math.random() * Math.PI * 2;
    const rad = 0.22 + Math.random() * 0.56;
    this.sprite.waypoint.set(
      Math.cos(ang) * DOME_RX * rad,
      minY + Math.random() * (maxY - minY),
      Math.sin(ang) * DOME_RZ * rad
    );
  }

  private setMatchEntitiesVisible(visible: boolean): void {
    for (const r of this.riders) {
      r.mesh.visible = visible;
      if (r.windTrailMesh) r.windTrailMesh.visible = visible;
    }
    for (const t of this.ironThorns) t.mesh.visible = visible;
    this.ballMesh.visible = visible;
    this.ballTrailMesh.visible = visible;
  }

  public refreshLobbyShowcase(
    houseId: HouseId,
    broomId: BroomId,
    cosmetics: BroomCosmetics = this.config.cosmetics || DEFAULT_COSMETICS
  ): void {
    if (this.lobbyShowcaseRoot) {
      this.scene.remove(this.lobbyShowcaseRoot);
      this.lobbyShowcaseRoot = null;
    }
    const { root, cape, riderBody, rig } = createRiderMesh(
      this.models,
      houseId,
      'striker',
      broomId,
      false,
      cosmetics,
      'home',
      0
    );
    root.position.copy(this.showcaseCenter);
    root.scale.setScalar(1.45);
    this.scene.add(root);
    this.lobbyShowcaseRoot = root;
    this.lobbyShowcaseCape = cape;
    this.lobbyShowcaseRiderBody = riderBody;
    this.lobbyShowcaseRig = rig;
    this.lobbyShowcaseRoot.visible =
      (this.screen === 'lobby' || this.screen === 'setup' || this.screen === 'loading') &&
      this.inspectMode !== 'broom';
  }

  public previewLobbySkillMove(move: ActiveSkillMove): void {
    const cfg = SKILL_MOVES[move];
    this.lobbySkillMove = move;
    this.lobbySkillDuration = Math.max(0.75, cfg.duration * 1.45);
    this.lobbySkillTimer = this.lobbySkillDuration;
    this.flightFx.emitLobbySkillBurst(this.showcaseCenter, 26);
    this.audio.playSkillMoveSfx(move, 1);
  }

  public setBroomInspect(
    broomId: BroomId | null,
    cosmetics: BroomCosmetics = this.config.cosmetics || DEFAULT_COSMETICS,
    mode: InspectMode = broomId ? 'broom' : 'none',
    previewHouse?: HouseId
  ): void {
    this.inspectingBroom = broomId;
    this.inspectMode = broomId ? mode : 'none';
    if (this.broomInspectRoot) {
      this.scene.remove(this.broomInspectRoot);
      this.broomInspectRoot = null;
    }
    if (broomId && this.inspectMode === 'broom') {
      const mesh = createBroomShowcaseMesh(this.models, broomId, cosmetics);
      mesh.position.copy(this.showcaseCenter);
      this.scene.add(mesh);
      this.broomInspectRoot = mesh;
    } else if (broomId && this.inspectMode === 'rider') {
      this.refreshLobbyShowcase(previewHouse || this.config.homeHouse, broomId, cosmetics);
    }
    if (this.lobbyShowcaseRoot) {
      this.lobbyShowcaseRoot.visible =
        (this.screen === 'lobby' || this.screen === 'setup' || this.screen === 'loading') &&
        this.inspectMode !== 'broom';
    }
  }

  public setWeather(target: WeatherType, instant = false): void {
    if (instant) {
      this.fromWeather = target;
      this.currentWeather = target;
      this.weatherTransition = 1;
      this.weatherHoldTimer = 0;
      this.clearWeight = target === 'clear' ? 1 : 0;
      this.stormWeight = target === 'storm' ? 1 : 0;
      this.snowWeight = target === 'snow' ? 1 : 0;
      this.pitchWetness = target === 'storm' ? 1 : 0;
      this.stadium.applyBlendedEnvironment(
        this.config.timeOfDay,
        this.clearWeight,
        this.stormWeight,
        this.snowWeight,
        this.pitchWetness
      );
      return;
    }

    if (target === this.currentWeather && this.weatherTransition >= 1) return;
    this.fromWeather = this.currentWeather;
    this.currentWeather = target;
    this.weatherTransition = 0;
    this.weatherHoldTimer = 0;

    if (this.isActiveFlight) {
      if (target === 'storm') {
        this.cb.onTacticalText('⛈️ 突如其來的暴雨籠罩球場！衝刺體力消耗增加 25%！');
        this.audio.commentate(
          '突如其來的暴雨籠罩球場！雷電交加，衝刺體力消耗大幅增加！',
          'A sudden thunderstorm rolls over the arena! Heavy rain is pouring down!',
          true
        );
        this.audio.playLightningWarning();
        this.audio.playThunder(0.35, 0.8);
      } else if (target === 'snow') {
        this.cb.onTacticalText('❄️ 氣溫驟降，天空開始飄起大雪！體力回復減慢 30%！');
        this.audio.commentate(
          '氣溫驟降，天空開始飄起大雪！場地結霜，體力回復速度將會減慢！',
          'Snow begins to fall across the Sky Magic Arena! Stamina recovery will slow down!',
          true
        );
      } else {
        this.cb.onTacticalText('☀️ 烏雲散去，陽光重現賽場！能見度恢復清晰！');
        this.audio.commentate(
          '烏雲散去，陽光重現賽場！球場能見度與體力節奏恢復正常！',
          'The storm clouds break apart and warm sunlight returns to the pitch!',
          true
        );
      }
    }
  }

  public triggerNextWeather(): void {
    const order: WeatherType[] = ['clear', 'storm', 'snow'];
    const idx = order.indexOf(this.currentWeather);
    const next = order[(idx + 1) % order.length];
    this.setWeather(next, false);
  }

  private stepWeather(dt: number): void {
    // Automatically cycle weather during active matches and gradually in training (unless locked by Legend Scenario)
    if (this.isActiveFlight && this.goalCamTimer <= 0 && !this.scenarioWeatherLocked) {
      if (this.weatherTransition >= 1) {
        this.weatherHoldTimer += dt;
        const holdTarget =
          this.screen === 'training'
            ? MatchSimulation.WEATHER_HOLD_TRAINING
            : MatchSimulation.WEATHER_HOLD_MATCH;
        if (this.weatherHoldTimer >= holdTarget) {
          this.triggerNextWeather();
        }
      }
    }

    if (this.weatherTransition < 1) {
      this.weatherTransition = Math.min(1, this.weatherTransition + dt / MatchSimulation.WEATHER_TRANSITION_DURATION);
    }

    const t = this.weatherTransition;
    const smooth = t * t * (3 - 2 * t);

    const wFromClear = this.fromWeather === 'clear' ? 1 : 0;
    const wFromStorm = this.fromWeather === 'storm' ? 1 : 0;
    const wFromSnow = this.fromWeather === 'snow' ? 1 : 0;

    const wToClear = this.currentWeather === 'clear' ? 1 : 0;
    const wToStorm = this.currentWeather === 'storm' ? 1 : 0;
    const wToSnow = this.currentWeather === 'snow' ? 1 : 0;

    this.clearWeight = THREE.MathUtils.lerp(wFromClear, wToClear, smooth);
    this.stormWeight = THREE.MathUtils.lerp(wFromStorm, wToStorm, smooth);
    this.snowWeight = THREE.MathUtils.lerp(wFromSnow, wToSnow, smooth);

    // Pitch wetness rises quickly in rain and lingers slightly as clouds clear
    if (this.stormWeight > this.pitchWetness) {
      this.pitchWetness = Math.min(this.stormWeight, this.pitchWetness + dt * 0.22);
    } else {
      const dryRate = this.snowWeight > 0.2 ? 0.14 : 0.065;
      this.pitchWetness = Math.max(this.stormWeight, this.pitchWetness - dt * dryRate);
    }

    this.stadium.applyBlendedEnvironment(
      this.config.timeOfDay,
      this.clearWeight,
      this.stormWeight,
      this.snowWeight,
      this.pitchWetness
    );

    this.weatherFx.update(
      dt,
      this.elapsed,
      this.riders,
      this.activeRider || null,
      this.pitchWetness,
      this.snowWeight,
      this.isActiveFlight && this.goalCamTimer <= 0
    );
  }

  private clearFinesseState(clearTrail = true): void {
    this.finesseActive = false;
    this.powerShotActive = false;
    this.passActive = false;
    this.passCurveActive = false;
    this.passElapsed = 0;
    this.passMagnusAccel.set(0, 0, 0);
    this.passTargetId = null;
    this.finesseElapsed = 0;
    this.finesseFlightTime = 1.0;
    this.finesseMagnusAccel.set(0, 0, 0);
    this.finesseCurveMode = 'none';
    this.finesseTargetTeam = null;
    this.finesseKeeperBaited = false;
    if (clearTrail) {
      this.curveFx.clear();
    } else {
      this.curveFx.stopTrail();
    }
  }

  public enterLobby(config?: MatchConfig): void {
    if (config) this.config = { ...config };
    this.screen = 'lobby';
    this.chargingShot = false;
    this.shotCharge = 0;
    this.chargingPass = false;
    this.passCharge = 0;
    this.passLandingTimer = 0;
    this.tackleCamTimer = 0;
    this.goalCamTimer = 0;
    this.goalScorerId = null;
    this.pendingKickoffTeam = null;
    this.thornWarningAlpha = 0;
    this.speedLinesAlpha = 0;
    this.opponentChasingSprite = false;
    this.nearSpriteForCatch = false;
    this.setBroomInspect(null);
    cancelHaptics();
    this.weatherFx.clear();
    this.flightFx.clear();
    this.clearFinesseState(true);
    this.stadium.applyHouses(this.config.homeHouse, this.config.awayHouse);
    this.setWeather(this.config.weather, true);
    this.setMatchEntitiesVisible(false);
    this.refreshLobbyShowcase(this.config.homeHouse, this.config.broom, this.config.cosmetics || DEFAULT_COSMETICS);
    if (this.sprite) {
      this.sprite.caught = false;
      this.sprite.visible = true;
      this.sprite.mesh.visible = true;
      this.sprite.position.set(24, 58, -18);
    }
  }

  public rebuildEntities(): void {
    // Clear existing
    for (const r of this.riders) {
      this.scene.remove(r.mesh);
      if (r.windTrailMesh) this.scene.remove(r.windTrailMesh);
    }
    for (const t of this.ironThorns) this.scene.remove(t.mesh);
    if (this.sprite) this.scene.remove(this.sprite.mesh);

    const broom = BROOMS[this.config.broom];
    const cosmetics = this.config.cosmetics || DEFAULT_COSMETICS;
    const homeTeam = this.getHomeTeamId();
    const awayTeam = this.getAwayTeamId();
    this.weatherFx.setTailStyle(cosmetics.tail);
    this.flightFx.setTheme(homeTeam, awayTeam, this.config.broom, cosmetics);
    this.riders = createTeams(
      this.scene,
      this.models,
      homeTeam,
      awayTeam,
      broom.staminaMax,
      this.config.broom,
      cosmetics
    );
    // Apply custom FC Mobile Lineup player names, effective stats, and defender armor visuals to the 5 home starters
    if (this.config.lineup) {
      const assignHomePlayer = (rider: RiderEntity | undefined, playerId: string, posEn: string) => {
        if (!rider) return;
        const sp = getSquadPlayer(playerId);
        rider.playerId = sp.id;
        rider.label = `${sp.zhName} (${posEn} #${sp.number})`;
        rider.stats = computeClubEffectiveStats(sp, this.config.broom, this.config.clubManager);
        const phyNorm = THREE.MathUtils.clamp((rider.stats.phy - 70) / 29, 0, 1);
        const fitPct = getPlayerFitness(this.config.clubManager, sp.id) / 100;
        const fitStaminaScale = 0.78 + fitPct * 0.22;
        rider.staminaMax = Math.round(broom.staminaMax * (0.90 + phyNorm * 0.22) * fitStaminaScale);
        rider.stamina = rider.staminaMax;
        rider.staminaExhausted = false;
        applyRiderPhysiqueVisual(rider);
      };
      const homeStrikers = this.riders.filter((r) => r.team === 'home' && r.role === 'striker');
      assignHomePlayer(homeStrikers[0], this.config.lineup.st, 'ST');
      assignHomePlayer(homeStrikers[1], this.config.lineup.lw, 'LW');
      assignHomePlayer(homeStrikers[2], this.config.lineup.rw, 'RW');
      const homeGk = this.riders.find((r) => r.team === 'home' && r.role === 'guardian');
      assignHomePlayer(homeGk, this.config.lineup.gk, 'GK');
      const homeSth = this.riders.find((r) => r.team === 'home' && r.role === 'starhunter');
      assignHomePlayer(homeSth, this.config.lineup.sth, 'STH');
    }
    this.activeRiderIndex = 0;

    this.ironThorns = [
      createIronThorn(this.scene, -68, -26),
      createIronThorn(this.scene, 68, 26),
    ];
    this.sprite = createStarlightSprite(this.scene, this.models);

    this.resetKickoff('home');
  }

  public startNewMatch(config: MatchConfig): void {
    this.config = { ...config, cosmetics: { ...(config.cosmetics || DEFAULT_COSMETICS) } };
    const ctx = config.tournamentContext;
    this.homeScore = ctx?.startHomeScore ?? 0;
    this.awayScore = ctx?.startAwayScore ?? 0;
    this.homeGoals = 0;
    this.awayGoals = 0;
    this.homePowerGoals = 0;
    this.homeFinesseGoals = 0;
    this.scenarioTimeLimit = ctx?.timeLimitSec ?? 0;
    this.scenarioWeatherLocked = Boolean(ctx?.lockWeather);
    this.homeCaughtSprite = false;
    this.awayCaughtSprite = false;
    this.matchElapsed = 0;
    this.announcedPhase2 = false;
    this.announcedPhase3 = false;
    this.aiSpriteCatchCooldown = 0;
    this.opponentChasingSprite = false;
    this.nearSpriteForCatch = false;
    this.screen = 'playing';
    this.penalty.active = false;
    this.chargingShot = false;
    this.shotCharge = 0;
    this.chargingPass = false;
    this.passCharge = 0;
    this.passLandingTimer = 0;
    this.tackleCamTimer = 0;
    this.slowMoTimer = 0;
    this.skillBeatCount = 0;
    this.goalCamTimer = 0;
    this.goalScorerId = null;
    this.pendingKickoffTeam = null;
    this.thornWarningAlpha = 0;
    this.setBroomInspect(null);
    if (this.lobbyShowcaseRoot) this.lobbyShowcaseRoot.visible = false;

    const homeTeam = this.getHomeTeamId();
    const awayTeam = this.getAwayTeamId();
    this.weatherFx.clear();
    this.flightFx.clear();
    this.clearFinesseState(true);
    this.stadium.applyHouses(homeTeam, awayTeam);
    this.setWeather(config.weather, true);
    this.rebuildEntities();
    this.setMatchEntitiesVisible(true);

    // Phase 1 (0:00 - 3:30): Starlight Sprite stays completely hidden above the clouds
    if (this.sprite) {
      this.sprite.caught = false;
      this.sprite.visible = false;
      this.sprite.mesh.visible = false;
      this.sprite.position.set(0, DOME_HEIGHT + 45, 0);
      this.sprite.phaseCycleTimer = 0;
    }

    this.audio.playWhistle(false);
    const home = getTeamConfig(homeTeam);
    const away = getTeamConfig(awayTeam);
    this.audio.commentate(
      `開賽哨聲響起！${home.zhName} 對決 ${away.zhName}，天空魔法球賽正式開始！`,
      `And the whistle blows! ${home.enName} takes on ${away.enName} in the Sky Magic Arena!`,
      true
    );
  }

  public startTraining(config: MatchConfig): void {
    this.config = { ...config, cosmetics: { ...(config.cosmetics || DEFAULT_COSMETICS) } };
    this.trainingGoals = 0;
    this.trainingAttempts = 0;
    this.trainingPoints = 0;
    this.trainingBallReturnTimer = 0;
    this.screen = 'training';
    this.penalty.active = false;
    this.chargingShot = false;
    this.shotCharge = 0;
    this.chargingPass = false;
    this.passCharge = 0;
    this.passLandingTimer = 0;
    this.tackleCamTimer = 0;
    this.slowMoTimer = 0;
    this.skillBeatCount = 0;
    this.goalCamTimer = 0;
    this.goalScorerId = null;
    this.pendingKickoffTeam = null;
    this.thornWarningAlpha = 0;
    this.opponentChasingSprite = false;
    this.nearSpriteForCatch = false;
    this.setBroomInspect(null);
    if (this.lobbyShowcaseRoot) this.lobbyShowcaseRoot.visible = false;

    this.weatherFx.clear();
    this.flightFx.clear();
    this.clearFinesseState(true);
    this.stadium.applyHouses(config.homeHouse, config.awayHouse);
    this.setWeather(config.weather, true);

    // Clear all match entities — solo player only, no opponents, no iron thorns
    for (const r of this.riders) {
      this.scene.remove(r.mesh);
      if (r.windTrailMesh) this.scene.remove(r.windTrailMesh);
    }
    for (const t of this.ironThorns) this.scene.remove(t.mesh);
    this.ironThorns = [];
    if (this.sprite) {
      this.sprite.mesh.visible = false;
    }

    const broom = BROOMS[config.broom];
    const cosmetics = this.config.cosmetics || DEFAULT_COSMETICS;
    this.weatherFx.setTailStyle(cosmetics.tail);
    this.flightFx.setTheme(config.homeHouse, config.awayHouse, config.broom, cosmetics);

    // Spawn player + 2 active ally Strikers (LW / RW) so full Passing / Calling / Switching works in Training too!
    const solo = createTrainingRider(this.scene, this.models, config.homeHouse, config.broom, broom.staminaMax, cosmetics, 1, [0, 18, 42]);
    const allyL = createTrainingRider(this.scene, this.models, config.homeHouse, config.broom, broom.staminaMax, cosmetics, 2, [-36, 20, 8]);
    const allyR = createTrainingRider(this.scene, this.models, config.homeHouse, config.broom, broom.staminaMax, cosmetics, 3, [36, 22, 8]);
    const assignTrainPlayer = (rider: RiderEntity, playerId: string | undefined, posEn: string) => {
      if (!playerId) return;
      const sp = getSquadPlayer(playerId);
      rider.playerId = sp.id;
      rider.label = `${sp.zhName} (${posEn} #${sp.number})`;
      rider.stats = computeEffectivePlayerStats(sp, config.broom);
      const phyNorm = THREE.MathUtils.clamp((rider.stats.phy - 70) / 29, 0, 1);
      rider.staminaMax = Math.round(broom.staminaMax * (0.90 + phyNorm * 0.22));
      rider.stamina = rider.staminaMax;
      rider.staminaExhausted = false;
      applyRiderPhysiqueVisual(rider);
    };
    assignTrainPlayer(solo, this.config.lineup?.st, 'ST');
    assignTrainPlayer(allyL, this.config.lineup?.lw, 'LW');
    assignTrainPlayer(allyR, this.config.lineup?.rw, 'RW');

    this.riders = [solo, allyL, allyR];
    this.activeRiderIndex = 0;
    this.ballCarrierId = solo.id;
    this.ballPos.set(0, 18, 40);
    this.ballVel.set(0, 0, 0);
    this.ballCurve = 0;
    this.ballPickupLock = 0;
    this.ballMesh.visible = true;
    this.ballTrailMesh.visible = true;

    this.audio.playWhistle(false);
    this.cb.onTacticalText('自由練習場：2 名隊友已就位！可隨時傳球 (PASS)、要球 (CALL) 與射門！');
    this.audio.commentate(
      `自由練習場｜裝備「${broom.zhName}」，2 名隊友已就位配合傳接球！`,
      `Welcome to Free Training! Two teammates are flying forward with you for pass and shoot drills!`,
      true
    );
  }

  private resetKickoff(possessionTeam: 'home' | 'away'): void {
    this.flightFx.clear();
    this.clearFinesseState(true);
    this.ballPos.set(0, 20, 0);
    this.ballVel.set(0, 0, 0);
    this.ballCurve = 0;
    this.ballPickupLock = 0.25;
    // Give kickoff ball to team's Striker #1 and place 2 wing strikers ahead in open passing lanes
    const striker = this.riders.find((r) => r.team === possessionTeam && r.role === 'striker' && r.index === 1);
    if (striker) {
      const zSign = possessionTeam === 'home' ? 1 : -1;
      striker.position.set(0, 18, 32 * zSign);
      striker.velocity.set(0, 0, -14 * zSign);
      striker.quaternion.identity();
      if (possessionTeam === 'away') {
        striker.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
      }
      striker.mesh.position.copy(striker.position);
      striker.mesh.quaternion.copy(striker.quaternion);
      striker.noInputTimer = 0;
      striker.yaw = possessionTeam === 'home' ? 0 : Math.PI;
      striker.pitch = 0;
      striker.roll = 0;
      this.ballCarrierId = striker.id;
      if (possessionTeam === 'home') {
        this.activeRiderIndex = this.riders.indexOf(striker);
      }

      // Position the 2 supporting strikers cleanly on Left & Right forward wings
      const wingMates = this.riders
        .filter((r) => r.team === possessionTeam && r.role === 'striker' && r.id !== striker.id)
        .sort((a, b) => a.index - b.index);
      wingMates.forEach((mate, idx) => {
        const sideSign = idx % 2 === 0 ? -1 : 1;
        mate.position.set(sideSign * 34, 20 + idx * 1.5, -6 * zSign);
        mate.velocity.set(0, 0, -18 * zSign);
        mate.quaternion.identity();
        if (possessionTeam === 'away') {
          mate.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
        }
        mate.mesh.position.copy(mate.position);
        mate.mesh.quaternion.copy(mate.quaternion);
        mate.yaw = possessionTeam === 'home' ? 0 : Math.PI;
        mate.pitch = 0;
        mate.roll = 0;
        mate.hovering = false;
      });
    } else {
      this.ballCarrierId = null;
    }
  }

  public toggleHover(): void {
    if (!this.isActiveFlight) return;
    const p = this.activeRider;
    p.hovering = !p.hovering;
    if (p.hovering) {
      p.velocity.multiplyScalar(0.15);
      this.cb.onTacticalText('已啟動半空懸停煞停，等待傳球或瞄準');
    } else {
      this.cb.onTacticalText('解除懸停，恢復高速飛行');
    }
  }

  public triggerBarrelRoll(dir: number): boolean {
    return this.triggerSkillMove('barrel_roll', dir);
  }

  public triggerSkillMove(move: ActiveSkillMove, dir = 1): boolean {
    if (!this.isActiveFlight) return false;
    const p = this.activeRider;
    if (!p || p.skillCooldown > 0 || p.stunTimer > 0 || p.skillTimer > 0) return false;
    const cfg = SKILL_MOVES[move];
    const broom = BROOMS[this.config.broom];
    const phyStat = p.stats?.phy ?? 85;
    const phyNorm = THREE.MathUtils.clamp((phyStat - 70) / 29, 0, 1);
    const phyDrainMult = 1.18 - phyNorm * 0.36;
    const staminaCost = cfg.staminaCost * phyDrainMult;
    if (p.stamina < staminaCost) {
      this.cb.onTacticalText('⚡ 體力不足，無法施展空中花式動作');
      return false;
    }

    const preRatio = p.stamina / Math.max(1, p.staminaMax);
    const isLowStamina = Boolean(p.staminaExhausted) || preRatio < 0.25;
    p.stamina = Math.max(0, p.stamina - staminaCost);
    if (p.stamina <= 0.5) {
      p.staminaExhausted = true;
    }
    const agi = p.stats?.agi ?? 85;
    const agiNorm = THREE.MathUtils.clamp((agi - 75) / 22, 0, 1);
    const cdScale = (1.0 - agiNorm * 0.30) * (isLowStamina ? 1.45 : 1.0); // Low stamina extends cooldown by 45%
    const durScale = 1.0 - agiNorm * 0.12; // Faster startup & execution
    const invulnScale = 1.0 + agiNorm * 0.24; // More forgiving dodge window

    const effDuration = cfg.duration * durScale;
    const effCooldown = cfg.cooldown * cdScale * (broom.skillCooldownMult ?? 1.0);
    const effInvuln = Math.min(effDuration * 1.05, cfg.invulnDuration * invulnScale);

    p.skillMove = move;
    p.skillDuration = effDuration;
    p.skillTimer = effDuration;
    p.skillDir = dir >= 0 ? 1 : -1;
    p.skillCooldown = effCooldown;
    p.skillCooldownMax = effCooldown;
    p.skillInvulnTimer = effInvuln;
    p.skillHitboxScale = cfg.hitboxScale * (1.0 - agiNorm * 0.12);
    p.skillPhaseTriggered = false;
    p.skillBeatTriggered = false;

    // Keep legacy dodge fields in sync for external checks
    p.dodgeTimer = effInvuln;
    p.dodgeDir = p.skillDir;
    p.dodgeCooldown = effCooldown;
    p.hovering = false;

    const fwd = this.getRiderForward(p);
    const right = this.getRiderRight(p);
    const agilityFactor = THREE.MathUtils.clamp((broom.turnRate / 2.35) * (0.94 + agiNorm * 0.24), 0.95, 1.48);

    if (move === 'lane_change') {
      // 油炸丸子 → 空中瞬移變向: crisp rapid lateral lane shift
      p.velocity.addScaledVector(right, p.skillDir * 27 * agilityFactor);
      p.velocity.addScaledVector(fwd, 7 * agilityFactor);
      this.cb.onTacticalText(`⚡ ${cfg.zhName}（${cfg.enName}）！極速變線！`);
    } else if (move === 'roulette') {
      // 馬賽迴旋 → 360° 螺旋迴旋過人: horizontal 360° spin + exit burst
      p.velocity.addScaledVector(fwd, 18 * agilityFactor);
      p.velocity.addScaledVector(right, p.skillDir * 10 * agilityFactor);
      this.cameraShake = Math.max(this.cameraShake, 0.22);
      this.cb.onTacticalText(`🌪️ ${cfg.zhName}（${cfg.enName}）！螺旋突破！`);
    } else if (move === 'rainbow_flick') {
      // 彩虹過人 → 彩虹挑球過頂: flick ball overhead & weave low underneath
      p.velocity.y = Math.min(p.velocity.y, -4) - 6;
      p.velocity.addScaledVector(fwd, 20 * agilityFactor);
      this.cb.onTacticalText(`🌈 ${cfg.zhName}（${cfg.enName}）！彩虹過頂！`);
    } else if (move === 'elastico') {
      // 牛尾巴 → 掃帚甩尾假切: Phase 1 feint dip to -dir, Phase 2 explosive cut to +dir
      p.velocity.addScaledVector(right, -p.skillDir * 17 * agilityFactor);
      p.velocity.addScaledVector(fwd, 6 * agilityFactor);
      this.cb.onTacticalText(`🐍 ${cfg.zhName}（${cfg.enName}）！甩尾假切！`);
    } else if (move === 'heel_to_heel') {
      // 腳跟磕球 → 拋球直線爆衝: tap ball forward + straight-line sprint explosion
      p.velocity.addScaledVector(fwd, 32 * agilityFactor);
      this.cameraShake = Math.max(this.cameraShake, 0.2);
      this.cb.onTacticalText(`🚀 ${cfg.zhName}（${cfg.enName}）！直線爆衝！`);
    } else if (move === 'fake_shot') {
      // 假射真扣 → 假射急煞轉向: Phase 1 air-brake shot fake, Phase 2 crisp carve
      p.velocity.multiplyScalar(0.45);
      p.velocity.y += 4;
      this.cb.onTacticalText(`🎯 ${cfg.zhName}（${cfg.enName}）！騙過防線！`);
    } else if (move === 'barrel_roll') {
      p.velocity.addScaledVector(right, p.skillDir * 24 * agilityFactor);
      this.cb.onTacticalText(`🌀 ${cfg.zhName}（${cfg.enName}）！`);
    } else if (move === 'sloth_grip') {
      p.velocity.addScaledVector(fwd, 9 * agilityFactor);
      this.cb.onTacticalText(`🦇 ${cfg.zhName}（${cfg.enName}）！縮小受擊判定！`);
    }

    // Immediate defender proximity check for feint/evasion
    this.checkSkillMoveBeatDefenders(p, move);

    this.flightFx.triggerSkillMoveBurst(p, move);
    this.audio.playSkillMoveSfx(move, p.skillDir);
    triggerSkillMoveHaptics(move);
    return true;
  }

  private checkSkillMoveBeatDefenders(p: RiderEntity, move: ActiveSkillMove): void {
    if (this.screen !== 'playing' || p.skillBeatTriggered) return;
    const agiNorm = THREE.MathUtils.clamp(((p.stats?.agi ?? 85) - 75) / 22, 0, 1);
    const baseRadius =
      move === 'fake_shot' || move === 'elastico'
        ? 22
        : move === 'rainbow_flick' || move === 'roulette'
          ? 18
          : 15.5;
    const triggerRadius = baseRadius * (1.0 + agiNorm * 0.22);
    let beatAny = false;
    for (const opp of this.riders) {
      if (opp.team !== 'away' || opp.stunTimer > 0) continue;
      // Fake Shot can also bait the opposing Guardian into diving early!
      if (opp.role === 'guardian' && move !== 'fake_shot') continue;
      const dist = opp.position.distanceTo(p.position);
      const maxDist = opp.role === 'guardian' ? 32 : triggerRadius;
      if (dist <= maxDist) {
        const overshootDur = move === 'fake_shot' || move === 'elastico' ? 1.35 : move === 'rainbow_flick' ? 1.15 : 0.9;
        opp.aiFeintedTimer = Math.max(opp.aiFeintedTimer, overshootDur);
        if (move === 'fake_shot') {
          const side = p.skillDir || 1;
          opp.velocity.x -= side * 16;
          opp.velocity.multiplyScalar(1.12);
        } else if (move === 'elastico') {
          const right = this.getRiderRight(p);
          opp.velocity.addScaledVector(right, -p.skillDir * 15);
        } else if (move === 'rainbow_flick') {
          opp.velocity.y += 10;
        } else if (move === 'roulette' && dist < 12) {
          const push = opp.position.clone().sub(p.position).normalize();
          opp.velocity.addScaledVector(push, 14);
        }
        beatAny = true;
      }
    }
    if (beatAny) {
      this.onSkillMoveSuccess(p, 'defender', move);
    }
  }

  private onSkillMoveSuccess(
    p: RiderEntity,
    reason: 'defender' | 'thorn',
    move: SkillMoveType
  ): void {
    if (p.skillBeatTriggered) return;
    p.skillBeatTriggered = true;
    this.skillBeatCount += 1;

    // 0.15s subtle slow-motion emphasis + stamina reward
    this.slowMoTimer = 0.15;
    p.stamina = Math.min(p.staminaMax, p.stamina + 14);
    this.cameraShake = Math.max(this.cameraShake, 0.22);
    this.audio.playSkillBeatAccent();

    if (reason === 'thorn') {
      this.cb.onTacticalText('✨ 極限花式閃避！完美避開重擊球並回復體力！');
      this.audio.commentate(
        '不可思議的空中花式閃避！毫釐之差躲開高速重擊球！',
        'What an acrobatic skill dodge! Evaded the heavy bludgeon orb by inches!',
        false
      );
      return;
    }

    if (move === 'lane_change') {
      this.cb.onTacticalText('⚡ 空中瞬移變向過人！徹底甩開防守！(+體力)');
      this.audio.commentate(
        '絕妙的空中瞬移變向！瞬間切線過人，防守球員完全跟不上節奏！',
        'What a silky skill move! Completely fooled the defender with that Lane Change!',
        true
      );
    } else if (move === 'roulette') {
      this.cb.onTacticalText('🌪️ 360° 螺旋迴旋過人！華麗擺脫包夾！(+體力)');
      this.audio.commentate(
        '華麗絕倫的 360 度螺旋迴旋過人！單手護球轉身把對手甩在身後！',
        'Sensational 360 Roulette in mid-air! Completely fooled the defender!',
        true
      );
    } else if (move === 'rainbow_flick') {
      this.cb.onTacticalText('🌈 彩虹挑球過頂！戲耍敵方防線！(+體力)');
      this.audio.commentate(
        '太不可思議了！彩虹挑球過頂直接戲耍防守者，空中完美重新接球！',
        'Unbelievable Rainbow Flick right over the defender! Pure aerial magic!',
        true
      );
    } else if (move === 'elastico') {
      this.cb.onTacticalText('🐍 掃帚甩尾假切晃飛對手！(+體力)');
      this.audio.commentate(
        '致命的掃帚甩尾假切！一個假動作就把防守者重心徹底騙飛！',
        'What a silky Elastico! Completely fooled the defender and burst clear!',
        true
      );
    } else if (move === 'heel_to_heel') {
      this.cb.onTacticalText('🚀 拋球直線爆衝！強行超車甩開追兵！(+體力)');
      this.audio.commentate(
        '霸氣的拋球直線爆衝！靠著純粹極速硬吃對手防線！',
        'Explosive Heel to Heel flick! Pure pace leaving the defender in the dust!',
        true
      );
    } else if (move === 'fake_shot') {
      this.cb.onTacticalText('🎯 假射急煞轉向！騙過門將拉出射門空檔！(+體力)');
      this.audio.commentate(
        '冷靜致命的假射急煞轉向！直接騙倒對方防守，拉出絕佳射門角度！',
        'Ice-cold Fake Shot! Completely fooled the defender and opened up the hoops!',
        true
      );
    } else if (move === 'sloth_grip') {
      this.cb.onTacticalText('🦇 樹懶抱翻轉驚險躲開空中攔截！(+體力)');
      this.audio.commentate(
        '精彩絕倫的樹懶抱翻轉！倒掛掃帚底部帥氣閃過對手撞搶！',
        'Incredible Sloth Grip roll! Slipped right beneath the challenge!',
        true
      );
    } else {
      this.cb.onTacticalText('🌀 桶滾閃避過人成功！(+體力)');
      this.audio.commentate(
        '俐落的空中桶滾閃避！直接把防守球員甩在身後！',
        'What a silky skill move! Completely fooled the defender!',
        true
      );
    }
  }

  public getFinesseModeLabel(mode: FinesseCurveMode): { zh: string; en: string } {
    switch (mode) {
      case 'banana_left':
      case 'banana_right':
        return { zh: '香蕉橫向弧線', en: 'Banana Curve' };
      case 'dip_drop':
        return { zh: '急墜電梯弧線', en: 'Top-Spin Dip' };
      case 'rising_lob':
        return { zh: '急升過頂弧線', en: 'Rising Lob Curve' };
      case 'spiral_drop':
        return { zh: '3D 螺旋下墜弧線', en: '3D Spiral Drop' };
      case 'spiral_rise':
        return { zh: '3D 螺旋急升弧線', en: '3D Spiral Lob' };
      default:
        return { zh: '立體弧線搓射', en: '3D Finesse Curve' };
    }
  }

  /** Effective shooting range scales with player SHO (high SHO >= 90 unlocks full-red Power Shot right after crossing midfield!) */
  public getEffectiveShotRange(rider: RiderEntity): number {
    const sho = rider.stats?.sho ?? 85;
    return 124 + Math.max(0, sho - 72) * 4.35;
  }

  /** Green/optimal sweet-spot window widens noticeably for high-SHO players */
  public getPerfectChargeZone(rider: RiderEntity): { min: number; max: number } {
    const sho = rider.stats?.sho ?? 85;
    const halfW = 0.08 + THREE.MathUtils.clamp((sho - 70) / 26, 0, 1) * 0.14;
    const center = 0.66;
    return {
      min: THREE.MathUtils.clamp(center - halfW, 0.36, 0.60),
      max: THREE.MathUtils.clamp(center + halfW, 0.74, 0.92),
    };
  }

  /** Returns true when a rider is inside the opponent's scoring box/zone (triggers auto-curved box passing) */
  public isInOpponentBox(rider: RiderEntity): boolean {
    if (rider.team === 'home') {
      return rider.position.z <= -(GOAL_Z - 98) && Math.abs(rider.position.x) <= 98;
    }
    return rider.position.z >= GOAL_Z - 98 && Math.abs(rider.position.x) <= 98;
  }

  /** Combines rider forward vector with live joystick micro-input for intuitive aiming & forward guide arrow */
  public getPlayerAimDir(rider: RiderEntity): THREE.Vector3 {
    const fwd = this.getRiderForward(rider);
    const right = this.getRiderRight(rider);
    const up = this.getRiderUp(rider);
    return fwd
      .addScaledVector(right, this.lastInput.moveX * 0.34)
      .addScaledVector(up, this.lastInput.moveY * 0.22)
      .normalize();
  }

  /** Returns the target goal Z plane for Swipe-to-Shoot raycasting */
  public getTargetGoalZForSwipe(): number {
    if (this.screen === 'penalty') return -GOAL_Z;
    const p = this.activeRider;
    if (this.screen === 'training' && p) {
      const fwd = this.getRiderForward(p);
      if (fwd.z > 0.25 && p.position.z > -20) return GOAL_Z;
    }
    return -GOAL_Z;
  }

  /**
   * Smart Auto-Aim Assist: combines player facing + joystick micro-input + opposing Guardian
   * gap analysis to automatically lock onto the most open/threatening of the 3 golden hoops.
   */
  public selectBestTargetHoop(
    shooter: RiderEntity,
    preferredHoopIndex?: number,
    fromPos?: THREE.Vector3
  ): {
    hoop: HoopGoal;
    distance: number;
    inRange: boolean;
    aimAlignment: number;
    keeper: RiderEntity | null;
  } | null {
    const startPos = fromPos || shooter.position;
    const aimDir = this.getPlayerAimDir(shooter);
    let targetHoops: HoopGoal[];
    if (this.screen === 'training') {
      const preferHome = aimDir.z > 0.25 && shooter.position.z > -20;
      const sideHoops = this.stadium.hoops.filter((h) => h.team === (preferHome ? 'home' : 'away'));
      targetHoops = sideHoops.length > 0 ? sideHoops : this.stadium.hoops;
    } else {
      targetHoops = this.stadium.hoops.filter((h) => h.team === 'away');
    }
    if (targetHoops.length === 0) return null;

    const keeper = this.riders.find((r) => r.role === 'guardian' && r.team === targetHoops[0].team) || null;
    if (preferredHoopIndex !== undefined) {
      const forced = targetHoops.find((h) => h.index === preferredHoopIndex);
      if (forced) {
        const toH = forced.ringCenter.clone().sub(startPos);
        const dist = toH.length();
        const align = toH.normalize().dot(aimDir);
        const effRange = this.getEffectiveShotRange(shooter);
        return {
          hoop: forced,
          distance: dist,
          inRange: dist <= effRange && align > 0.2,
          aimAlignment: align,
          keeper,
        };
      }
    }

    let bestHoop = targetHoops[1] || targetHoops[0];
    let bestScore = -999;
    let bestAlign = -1;
    let bestDist = 999;
    const isLowShooter = startPos.y < 11.5;

    for (const h of targetHoops) {
      const toH = h.ringCenter.clone().sub(startPos);
      const dist = toH.length();
      const align = toH.normalize().dot(aimDir);
      let score = align * 1.15;

      // Openness bonus: strongly favor hoops where the opposing Guardian leaves the largest gap!
      if (keeper) {
        const keeperDist = keeper.position.distanceTo(h.ringCenter);
        score += THREE.MathUtils.clamp(keeperDist / 26, 0, 1) * 0.34;
      }
      if (h.electrified) score -= 0.22;
      if (isLowShooter && h.index === 1) score += 0.05;

      if (score > bestScore) {
        bestScore = score;
        bestHoop = h;
        bestAlign = align;
        bestDist = dist;
      }
    }

    const effRange = this.getEffectiveShotRange(shooter);
    return {
      hoop: bestHoop,
      distance: bestDist,
      inRange: bestDist <= effRange && bestAlign > 0.38,
      aimAlignment: bestAlign,
      keeper,
    };
  }

  /**
   * Computes dynamic shot target offset inside/around the hoop based on:
   * charge precision (green perfect zone), player SHO stat, and distance to goal.
   */
  private computeShotAimPoint(
    shooter: RiderEntity,
    hoop: HoopGoal,
    keeper: RiderEntity | null,
    charge: number,
    shotType: ShotType,
    customTargetPos?: THREE.Vector3
  ): THREE.Vector3 {
    const aimPoint = customTargetPos ? customTargetPos.clone() : hoop.ringCenter.clone();
    // Keep custom swipe target tightly anchored near the chosen hoop
    if (customTargetPos) {
      const dx = THREE.MathUtils.clamp(customTargetPos.x - hoop.ringCenter.x, -hoop.ringRadius * 0.72, hoop.ringRadius * 0.72);
      const dy = THREE.MathUtils.clamp(customTargetPos.y - hoop.ringCenter.y, -hoop.ringRadius * 0.65, hoop.ringRadius * 0.65);
      aimPoint.set(hoop.ringCenter.x + dx, hoop.ringCenter.y + dy, hoop.ringCenter.z);
    } else if (keeper) {
      // Aim slightly toward the corner away from the keeper
      const awaySign = keeper.position.x >= hoop.ringCenter.x ? -1 : 1;
      aimPoint.x += awaySign * hoop.ringRadius * 0.36;
    }

    const sho = shooter.stats?.sho ?? 85;
    const shoNorm = THREE.MathUtils.clamp((sho - 70) / 29, 0, 1);
    const dist = shooter.position.distanceTo(hoop.ringCenter);
    const effRange = this.getEffectiveShotRange(shooter);
    const rangeExcess = Math.max(0, (dist - effRange) / 70);

    const perf = this.getPerfectChargeZone(shooter);
    const inPerfect = charge >= perf.min && charge <= perf.max;
    const overcharged = charge > perf.max + 0.06;

    let scatter = 0.45 + (1 - shoNorm) * 1.65 + rangeExcess * 2.4;
    if (inPerfect) {
      scatter *= 0.28; // Green zone = pinpoint finish!
    } else if (overcharged) {
      scatter *= shotType === 'power' ? 1.45 : 1.75; // Overcharge risks rim clang!
    }
    if (shotType === 'power' && sho >= 90) {
      scatter *= 0.72; // Long-shot cannon bonus
    }

    aimPoint.x += (Math.random() - 0.5) * scatter;
    aimPoint.y += (Math.random() - 0.5) * scatter * 0.75;
    return aimPoint;
  }

  public computeFinesseCurve(
    shooter: RiderEntity,
    charge: number,
    customStartPos?: THREE.Vector3,
    overrides?: { targetHoopIndex?: number; customTargetPos?: THREE.Vector3; curveX?: number; curveY?: number; isLob?: boolean }
  ): FinesseCurveSolution | null {
    const startPos = customStartPos ? customStartPos.clone() : this.ballPos.clone();
    const lock = this.selectBestTargetHoop(shooter, overrides?.targetHoopIndex, startPos);
    if (!lock) return null;

    const bestHoop = lock.hoop;
    const keeper = lock.keeper;
    const destPoint = overrides?.customTargetPos
      ? this.computeShotAimPoint(shooter, bestHoop, keeper, charge, 'finesse', overrides.customTargetPos)
      : bestHoop.ringCenter.clone();

    const toHoop = destPoint.clone().sub(startPos);
    const dist = Math.max(10, toHoop.length());
    // Finesse Shot intentionally uses slower initial speed for sweeping 3D Magnus curve
    const powerFactor = overrides?.isLob ? 0.62 : 0.64 + 0.44 * THREE.MathUtils.clamp(charge, 0, 1);
    const nomSpeed = 58 * powerFactor;
    const flightTime = THREE.MathUtils.clamp(dist / nomSpeed, 0.52, 2.45);

    // Goal-plane horizontal basis (rightXZ points to shooter's right when facing the hoop)
    const goalDirXZ = new THREE.Vector3(toHoop.x, 0, toHoop.z);
    if (goalDirXZ.lengthSq() < 1e-4) goalDirXZ.set(0, 0, -1);
    else goalDirXZ.normalize();
    const rightXZ = new THREE.Vector3(-goalDirXZ.z, 0, goalDirXZ.x).normalize();

    const dxFromHoop = startPos.x - bestHoop.ringCenter.x;
    const dyFromHoop = startPos.y - bestHoop.ringCenter.y;
    const absDz = Math.max(12, Math.abs(bestHoop.ringCenter.z - startPos.z));
    const horizAngle = Math.atan2(dxFromHoop, absDz);

    const distScale = THREE.MathUtils.clamp(dist / 56, 0.44, 1.42);
    const chargeBoost = 0.72 + 0.38 * THREE.MathUtils.clamp(charge, 0, 1);
    const latCap = Math.min(14.5, dist * 0.27);
    const gravityY = -6.5;
    const gravMidBow = -0.125 * gravityY * flightTime * flightTime;

    let lateralDeflect: number;
    let verticalDeflect: number;
    let hasStrongWing: boolean;
    let hasHighDrop: boolean;
    let hasLowRise: boolean;
    let outwardSign: number;

    if (overrides && (Math.abs(overrides.curveX || 0) > 0.14 || Math.abs(overrides.curveY || 0) > 0.14 || overrides.isLob)) {
      // Swipe-to-Shoot direct curve mapping: "draw the curve you want to fly!"
      const cx = overrides.curveX || 0;
      const cy = overrides.isLob ? -0.78 : overrides.curveY || 0;
      lateralDeflect = THREE.MathUtils.clamp(cx * latCap * 0.92, -latCap, latCap);
      outwardSign = lateralDeflect >= 0 ? 1 : -1;
      hasStrongWing = Math.abs(cx) > 0.24;

      const dropCap = Math.min(12.0, dist * 0.23);
      if (cy > 0.18) {
        hasHighDrop = true;
        hasLowRise = false;
        verticalDeflect = Math.min(dropCap, cy * dropCap * 0.92);
      } else if (cy < -0.18) {
        hasHighDrop = false;
        hasLowRise = true;
        const midStraightY = 0.5 * (startPos.y + bestHoop.ringCenter.y);
        const maxSafeLowBow = Math.max(1.8, midStraightY + gravMidBow - 2.6);
        verticalDeflect = -Math.min(Math.abs(cy) * dropCap * 0.9, maxSafeLowBow);
      } else {
        hasHighDrop = false;
        hasLowRise = false;
        verticalDeflect = 1.2 * distScale;
      }
    } else {
      // Auto 3D relative-position Magnus detection (Side Banana / High Drop / Low Lob / 3D Spiral)
      const wingSignFlip = rightXZ.x >= 0 ? 1 : -1;
      const wingLocal = dxFromHoop * wingSignFlip;
      const wingStrength = THREE.MathUtils.clamp(Math.abs(dxFromHoop) / 20 + Math.abs(horizAngle) * 1.25, 0, 1.35);

      if (Math.abs(wingLocal) > 4.2) {
        outwardSign = Math.sign(wingLocal);
      } else if (keeper) {
        const keeperLocal = (keeper.position.x - bestHoop.ringCenter.x) * wingSignFlip;
        outwardSign = keeperLocal >= 0 ? -1 : 1;
      } else {
        outwardSign = wingLocal >= 0 ? 1 : -1;
      }

      const latMag = Math.min(latCap, (4.4 + wingStrength * 6.8) * distScale * chargeBoost);
      lateralDeflect = outwardSign * latMag;

      verticalDeflect = 1.35 * distScale;
      hasHighDrop = dyFromHoop > 3.8;
      hasLowRise = dyFromHoop < -2.8;
      hasStrongWing = wingStrength > 0.32;

      if (hasHighDrop) {
        const highStrength = THREE.MathUtils.clamp((dyFromHoop - 3.8) / 15, 0.3, 1.35);
        const dropCap = Math.min(11.5, dist * 0.22);
        verticalDeflect = Math.min(dropCap, (4.4 + highStrength * 5.8) * distScale * chargeBoost);
      } else if (hasLowRise) {
        const lowStrength = THREE.MathUtils.clamp((-2.8 - dyFromHoop) / 9.5, 0.32, 1.35);
        const rawLowBow = (4.0 + lowStrength * 5.4) * distScale * chargeBoost;
        const midStraightY = 0.5 * (startPos.y + bestHoop.ringCenter.y);
        const maxSafeLowBow = Math.max(1.5, midStraightY + gravMidBow - 2.6);
        const riseCap = Math.min(10.5, dist * 0.21, maxSafeLowBow);
        verticalDeflect = -Math.min(rawLowBow, riseCap);
      }
    }

    // Convert desired midpoint deflections into exact progressive Magnus acceleration A_M
    const invDenom = 1 / (0.125 * flightTime * flightTime);
    const magLatAccel = THREE.MathUtils.clamp(-lateralDeflect * invDenom, -82, 82);
    const magVertAccel = THREE.MathUtils.clamp(-verticalDeflect * invDenom, -74, 74);

    const magnusAccel = new THREE.Vector3()
      .addScaledVector(rightXZ, magLatAccel)
      .add(new THREE.Vector3(0, magVertAccel, 0));

    // Exact initial velocity so P(T) = destPoint under gravity + progressive Magnus force
    const initialVel = new THREE.Vector3(
      toHoop.x / flightTime - 0.4 * magnusAccel.x * flightTime,
      toHoop.y / flightTime - 0.5 * gravityY * flightTime - 0.4 * magnusAccel.y * flightTime,
      toHoop.z / flightTime - 0.4 * magnusAccel.z * flightTime
    );

    const spinAxis = new THREE.Vector3().crossVectors(initialVel, magnusAccel);
    if (spinAxis.lengthSq() < 1e-4) spinAxis.set(0, 1, 0);
    else spinAxis.normalize();
    const spinSpeed = THREE.MathUtils.clamp(22 + magnusAccel.length() * 0.34, 22, 44);

    let curveMode: FinesseCurveMode;
    if (hasStrongWing && hasHighDrop) curveMode = 'spiral_drop';
    else if (hasStrongWing && hasLowRise) curveMode = 'spiral_rise';
    else if (hasHighDrop) curveMode = 'dip_drop';
    else if (hasLowRise) curveMode = 'rising_lob';
    else curveMode = outwardSign >= 0 ? 'banana_left' : 'banana_right';

    return {
      targetHoop: bestHoop,
      startPos,
      initialVel,
      magnusAccel,
      flightTime,
      curveMode,
      spinAxis,
      spinSpeed,
      lateralCurve: lateralDeflect,
      verticalCurve: verticalDeflect,
    };
  }

  public sampleFinesseCurvePoints(sol: FinesseCurveSolution, outPoints: THREE.Vector3[]): void {
    const n = outPoints.length;
    if (n < 2) return;
    const T = sol.flightTime;
    const gY = -6.5;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const t = u * T;
      const t2 = t * t;
      const mFactor = 0.2 * t2 + (0.2 * t2 * t) / T;
      outPoints[i].set(
        sol.startPos.x + sol.initialVel.x * t + sol.magnusAccel.x * mFactor,
        Math.max(1.6, sol.startPos.y + sol.initialVel.y * t + 0.5 * gY * t2 + sol.magnusAccel.y * mFactor),
        sol.startPos.z + sol.initialVel.z * t + sol.magnusAccel.z * mFactor
      );
    }
  }

  public startShotCharge(type: ShotType): void {
    if (!this.isActiveFlight || !this.playerHasBall) return;
    this.chargingShot = true;
    this.shotType = type;
    this.shotCharge = 0.08;
    if (type === 'power') {
      this.audio.playPowerShotCharge();
      this.cb.onTacticalText('🔥 POWER SHOT 大力抽射拉弓蓄力中...');
    } else if (type === 'finesse') {
      const sol = this.computeFinesseCurve(this.activeRider, this.shotCharge);
      const lbl = sol ? this.getFinesseModeLabel(sol.curveMode).zh : '3D 立體弧線';
      this.cb.onTacticalText(`✨ FINESSE 鎖定：${lbl}瞄準中...`);
    }
  }

  public setShotType(type: ShotType): void {
    if (!this.chargingShot) return;
    if (this.shotType !== type) {
      this.shotType = type;
      if (type === 'power') {
        this.audio.playShotLockConfirm('power');
        this.audio.playPowerShotCharge();
        this.cb.onTacticalText('🔥 鎖定 POWER SHOT 大力抽射！');
      } else if (type === 'finesse') {
        this.audio.playShotLockConfirm('finesse');
        const sol = this.computeFinesseCurve(this.activeRider, this.shotCharge);
        const lbl = sol ? this.getFinesseModeLabel(sol.curveMode).zh : '3D 立體弧線';
        this.cb.onTacticalText(`✨ 鎖定 FINESSE：${lbl}！`);
      }
    }
  }

  public releaseShot(): void {
    if (!this.isActiveFlight || !this.chargingShot || !this.playerHasBall) {
      this.chargingShot = false;
      this.shotCharge = 0;
      return;
    }
    const p = this.activeRider;
    const type = this.shotType;
    const charge = this.shotCharge;
    this.chargingShot = false;
    this.shotCharge = 0;
    this.executePlayerShot(p, type, charge);
  }

  /** Executes an iPad Swipe-to-Shoot gesture in Open Play or Free Training */
  public fireSwipeShot(payload: SwipeShotPayload): void {
    if (this.screen === 'penalty') {
      this.submitPenaltySwipeShot(payload);
      return;
    }
    if (!this.isActiveFlight || !this.playerHasBall) return;
    this.chargingShot = false;
    this.shotCharge = 0;
    const p = this.activeRider;
    this.executePlayerShot(p, payload.shotType, payload.power, {
      targetHoopIndex: payload.targetHoopIndex,
      customTargetPos: payload.targetWorldPos,
      curveX: payload.curveX,
      curveY: payload.curveY,
      isLob: payload.isLob,
      fromSwipe: true,
    });
  }

  /** Unified shot execution for Button Shots & Swipe-to-Shoot with sharp 3-way differentiation */
  private executePlayerShot(
    p: RiderEntity,
    type: ShotType,
    charge: number,
    opts?: {
      targetHoopIndex?: number;
      customTargetPos?: THREE.Vector3;
      curveX?: number;
      curveY?: number;
      isLob?: boolean;
      fromSwipe?: boolean;
    }
  ): void {
    const isPower = type === 'power';
    const isFinesse = type === 'finesse' || Boolean(opts?.isLob);

    if (isFinesse) {
      const sol = this.computeFinesseCurve(p, charge, undefined, opts);
      if (sol) {
        this.clearFinesseState(false);
        this.lastShooterId = p.id;
        this.ballCarrierId = null;
        this.ballPickupLock = 0.42;
        p.throwAnimDuration = 0.44;
        p.throwAnimTimer = p.throwAnimDuration;
        p.throwAnimType = 'curve';
        this.ballVel.copy(sol.initialVel);
        this.ballCurve = 0;
        this.lastShotType = 'finesse';

        this.finesseActive = true;
        this.powerShotActive = false;
        this.finesseElapsed = 0;
        this.finesseFlightTime = sol.flightTime;
        this.finesseMagnusAccel.copy(sol.magnusAccel);
        this.finesseSpinAxis.copy(sol.spinAxis);
        this.finesseSpinSpeed = sol.spinSpeed;
        this.finesseCurveMode = sol.curveMode;
        this.finesseInitialLaunchPos.copy(sol.startPos);
        this.finesseInitialLaunchDir.copy(sol.initialVel).normalize();
        this.finesseTargetTeam = sol.targetHoop.team;
        this.finesseTargetHoopPos.copy(sol.targetHoop.ringCenter);
        this.finesseKeeperBaited = false;
        this.curveFx.startTrail(this.ballPos, this.ballVel, 'finesse');

        if (this.screen === 'training') {
          this.trainingAttempts += 1;
          this.trainingBallReturnTimer = 2.8;
        }

        this.audio.playShotRelease('finesse');
        const modeLbl = this.getFinesseModeLabel(sol.curveMode);
        this.cb.onTacticalText(
          opts?.fromSwipe ? `✨ 畫線 ${modeLbl.zh}出手！` : `✨ FINESSE ${modeLbl.zh}出手！`
        );
        if (sol.curveMode === 'spiral_drop' || sol.curveMode === 'spiral_rise') {
          this.audio.commentate(
            `不可思議的 ${modeLbl.zh}！魔球在空中劃出立體複合螺旋軌跡！`,
            `Sensational ${modeLbl.en}! A compound 3D spiral curve bending through the sky!`,
            false
          );
        } else if (sol.curveMode === 'dip_drop') {
          this.audio.commentate(
            '高空急墜電梯弧線！魔球越過防線後在門前急速下墜！',
            'A wicked Top-Spin Dip! Plunging sharply right in front of the golden hoops!',
            false
          );
        } else if (sol.curveMode === 'rising_lob') {
          this.audio.commentate(
            '絕妙的低空急升挑射！魔球騙過門將後在空中急速拉升！',
            'A sublime Rising Lob Curve! Starting low before soaring over the Guardian!',
            false
          );
        } else {
          this.audio.commentate(
            '漂亮的香蕉弧線搓射！魔球大幅度水平內彎繞過守門員！',
            'A gorgeous Banana Finesse Shot bending right around the Guardian!',
            false
          );
        }
        return;
      }
    }

    // Normal Shot vs Power Shot (1.8x speed + fiery gold-red ribbon + sonic boom!)
    this.clearFinesseState(false);
    const lock = this.selectBestTargetHoop(p, opts?.targetHoopIndex);
    const bestHoop = lock ? lock.hoop : this.stadium.hoops.find((h) => h.team === 'away') || this.stadium.hoops[0];
    const keeper = lock ? lock.keeper : null;
    const aimPoint = this.computeShotAimPoint(p, bestHoop, keeper, charge, type, opts?.customTargetPos);

    const powerFactor = 0.72 + 0.42 * THREE.MathUtils.clamp(charge, 0, 1);
    const shoBonus = 1.0 + THREE.MathUtils.clamp(((p.stats?.sho ?? 85) - 80) / 19, 0, 1) * 0.14;
    const normalSpeed = 72 * powerFactor * shoBonus;
    // Power Shot flies at 1.8x Normal Shot speed!
    const speed = isPower ? normalSpeed * 1.8 : normalSpeed;

    // Gentle gravity lift compensation so straight shots arrive cleanly on target
    const dist = Math.max(8, aimPoint.distanceTo(this.ballPos));
    const estT = dist / Math.max(20, speed);
    const compensatedAim = aimPoint.clone();
    compensatedAim.y += 0.5 * 6.5 * estT * estT * (isPower ? 0.78 : 0.88);
    const dir = compensatedAim.sub(this.ballPos).normalize();

    this.lastShooterId = p.id;
    this.ballCarrierId = null;
    this.ballPickupLock = 0.42;
    p.throwAnimDuration = isPower ? 0.48 : 0.40;
    p.throwAnimTimer = p.throwAnimDuration;
    p.throwAnimType = isPower ? 'bullet' : 'bullet';
    this.ballVel.copy(dir.multiplyScalar(speed));
    this.ballCurve = 0;
    this.lastShotType = type;
    this.powerShotActive = isPower;
    if (isPower) {
      this.curveFx.startTrail(this.ballPos, this.ballVel, 'power');
    }

    if (this.screen === 'training') {
      this.trainingAttempts += 1;
      this.trainingBallReturnTimer = 2.5;
    }

    this.audio.playShotRelease(isPower);
    if (isPower) {
      this.cameraShake = Math.max(this.cameraShake, 0.62);
      this.cb.onTacticalText(opts?.fromSwipe ? '🔥 畫線 POWER SHOT 重砲轟門！' : '🔥 POWER SHOT 大力抽射直轟球門！');
      this.audio.commentate('驚人的 Power Shot 大力抽射！熾熱金紅尾跡伴隨音爆直轟球門！', 'What a thunderous Power Shot ripping through the air!', false);
    } else {
      this.cb.onTacticalText(opts?.fromSwipe ? '畫線快射出手！' : '快速普通射門出手！');
    }
  }

  public getBestPassTarget(isLob = false): RiderEntity | null {
    if (!this.isActiveFlight || !this.activeRider) return null;
    const p = this.activeRider;
    const mates = this.riders.filter((r) => r.team === 'home' && r.id !== p.id && r.role === 'striker');
    if (mates.length === 0) return null;

    // Prioritize joystick steering direction if actively tilted, otherwise player's current aim direction
    const aimDir = this.getPlayerAimDir(p).clone();
    if (Math.hypot(this.lastInput.moveX, this.lastInput.moveY) > 0.16) {
      const right = this.getRiderRight(p);
      const fwd = this.getRiderForward(p);
      aimDir
        .copy(fwd)
        .addScaledVector(right, this.lastInput.moveX * 0.95)
        .add(new THREE.Vector3(0, this.lastInput.moveY * 0.35, 0))
        .normalize();
    }

    let best = mates[0];
    let bestScore = -999;
    for (const m of mates) {
      const toM = m.position.clone().sub(p.position);
      const dist = Math.max(1, toM.length());
      const align = toM.normalize().dot(aimDir);
      // Reward teammates with open space (farther from nearest opponent defender)
      let nearestOpp = 60;
      for (const opp of this.riders) {
        if (opp.team !== p.team) {
          const dOpp = opp.position.distanceTo(m.position);
          if (dOpp < nearestOpp) nearestOpp = dOpp;
        }
      }
      const openBonus = THREE.MathUtils.clamp(nearestOpp / 35, 0, 1) * 0.6;
      const distPenalty = isLob ? dist * 0.004 : dist * 0.011;
      const score = align * 2.25 + openBonus - distPenalty;
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return best;
  }

  public startPassCharge(): void {
    if (!this.isActiveFlight) return;
    if (this.playerHasBall) {
      this.chargingPass = true;
      this.passCharge = 0.1;
    } else if (this.teammateHasBall) {
      this.callForPass();
    } else if (this.screen === 'training' && !this.passActive) {
      this.returnTrainingBallToPlayer();
    } else {
      this.switchNearestTeammate();
    }
  }

  public releasePass(forceLob = false): PassType | null {
    if (!this.chargingPass) return null;
    const charged = this.passCharge;
    this.chargingPass = false;
    this.passCharge = 0;
    const isLob = forceLob || charged >= 0.36;
    return this.performPass(isLob, charged);
  }

  public callForPass(): PassType | null {
    if (!this.isActiveFlight || !this.activeRider) return null;
    if (!this.teammateHasBall) return null;
    const carrier = this.riders.find((r) => r.id === this.ballCarrierId && r.team === 'home');
    if (!carrier) return null;
    const dist = carrier.position.distanceTo(this.activeRider.position);
    const useLob = dist > 78;
    const passKind = this.executePassBetween(carrier, this.activeRider, useLob, useLob ? 0.62 : 0.22, true);
    if (passKind) {
      this.audio.commentate(
        `隊友回應要球！${carrier.label} 立刻傳出精準好球！`,
        `Call answered! Instant return pass coming right in!`,
        false
      );
    }
    return passKind;
  }

  public performPass(isLob: boolean, chargeRatio = 0.25): PassType | null {
    if (!this.isActiveFlight) return null;
    if (this.teammateHasBall) {
      return this.callForPass();
    }
    if (!this.playerHasBall) {
      if (this.screen === 'training' && !this.passActive) {
        this.returnTrainingBallToPlayer();
      }
      return null;
    }
    const p = this.activeRider;
    const best = this.getBestPassTarget(isLob);
    if (!best) return null;
    return this.executePassBetween(p, best, isLob, chargeRatio, false);
  }

  private executePassBetween(
    passer: RiderEntity,
    target: RiderEntity,
    isLob: boolean,
    chargeRatio: number,
    isCallPass: boolean
  ): PassType | null {
    const pasStat = passer.stats?.pas ?? 86;
    const pasNorm = THREE.MathUtils.clamp((pasStat - 72) / 27, 0, 1);
    const inBox = this.isInOpponentBox(passer);
    this.inOpponentBox = inBox;

    // Predict target's flight velocity & heading to lead the pass into open space ahead of them
    const mateRunVel = target.velocity.clone();
    if (mateRunVel.length() < 12) {
      const mateFwd = this.getRiderForward(target);
      const attackBias = new THREE.Vector3(0, 0, passer.team === 'home' ? -1 : 1);
      mateRunVel.copy(mateFwd.multiplyScalar(0.65).addScaledVector(attackBias, 0.35).normalize().multiplyScalar(17));
    }

    // Iterative lead-target solver: P_lead = P_mate + V_mate * T_flight
    const baseSpeed = isLob ? 54 + pasNorm * 9 : inBox ? 72 + pasNorm * 10 : 94 + pasNorm * 14;
    const minT = isLob ? 0.65 : 0.22;
    const maxT = isLob ? 2.0 : 1.1;
    let flightTime = THREE.MathUtils.clamp(target.position.distanceTo(this.ballPos) / baseSpeed, minT, maxT);
    const leadPos = target.position.clone();

    for (let iter = 0; iter < 3; iter++) {
      leadPos.copy(target.position).addScaledVector(mateRunVel, flightTime * (isLob ? 0.78 : 0.86));
      const strideDir = mateRunVel.clone().normalize();
      leadPos.addScaledVector(strideDir, isLob ? 4.8 : 2.8);
      leadPos.y = THREE.MathUtils.clamp(leadPos.y, 7.5, 56);
      const radNorm = Math.hypot(leadPos.x / (DOME_RX * 0.86), leadPos.z / (DOME_RZ * 0.86));
      if (radNorm > 1) {
        leadPos.x /= radNorm;
        leadPos.z /= radNorm;
      }
      const nextDist = Math.max(8, leadPos.distanceTo(this.ballPos));
      flightTime = THREE.MathUtils.clamp(nextDist / baseSpeed, minT, maxT);
    }

    const startPos = this.ballPos.clone();
    const toLead = leadPos.clone().sub(startPos);
    const dist = Math.max(8, toLead.length());
    const gY = -6.5;

    // Horizontal basis perpendicular to the pass lane
    const laneXZ = new THREE.Vector3(toLead.x, 0, toLead.z);
    if (laneXZ.lengthSq() < 1e-4) laneXZ.set(0, 0, -1);
    else laneXZ.normalize();
    const rightXZ = new THREE.Vector3(-laneXZ.z, 0, laneXZ.x).normalize();

    let actualPassType: PassType = isLob ? 'lob' : 'bullet';
    const magnusAccel = new THREE.Vector3(0, 0, 0);
    let useCurveRibbon = false;

    if (inBox) {
      // Auto-Curved Passing Inside the Box: detect opposing defenders & keeper near the passing lane
      let worstThreat = 0;
      let blockerLatSum = 0;
      let blockerNearVert = false;
      let closestOppLat = 0;
      let closestOppDist = Infinity;

      for (const opp of this.riders) {
        if (opp.team === passer.team) continue;
        const rel = opp.position.clone().sub(startPos);
        const proj = THREE.MathUtils.clamp(rel.dot(toLead) / Math.max(1, toLead.lengthSq()), 0.08, 0.92);
        const closestPt = startPos.clone().addScaledVector(toLead, proj);
        const diff = opp.position.clone().sub(closestPt);
        const dLane = diff.length();
        const latSigned = diff.dot(rightXZ);

        if (dLane < closestOppDist) {
          closestOppDist = dLane;
          closestOppLat = latSigned;
        }
        const threatRadius = opp.role === 'guardian' ? 34 : 26;
        if (dLane < threatRadius) {
          const weight = (1 - dLane / threatRadius) * (opp.role === 'guardian' ? 1.45 : 1.0);
          worstThreat = Math.max(worstThreat, weight);
          blockerLatSum += (latSigned >= 0 ? 1 : -1) * weight;
          if (Math.abs(diff.y) < 10) blockerNearVert = true;
        }
      }

      // Bend cleanly around the open side of defenders/keeper inside the box!
      actualPassType = 'curve';
      useCurveRibbon = true;
      flightTime = THREE.MathUtils.clamp(dist / (66 + pasNorm * 10), 0.36, 1.4);
      const bendSign =
        Math.abs(blockerLatSum) > 0.05
          ? blockerLatSum >= 0
            ? -1
            : 1
          : closestOppLat >= 0
            ? -1
            : 1;
      const latCap = Math.min(13.5, dist * 0.30);
      const lateralDeflect = bendSign * Math.min(latCap, 6.2 + worstThreat * 5.8);
      const verticalDeflect = isLob
        ? Math.min(16, 10 + chargeRatio * 6)
        : blockerNearVert
          ? Math.min(7.5, 3.2 + worstThreat * 3.4)
          : 2.2;

      const invDenom = 1 / (0.125 * flightTime * flightTime);
      const magLat = THREE.MathUtils.clamp(-lateralDeflect * invDenom, -78, 78);
      const magVert = THREE.MathUtils.clamp(-verticalDeflect * invDenom, -68, 68);
      magnusAccel.addScaledVector(rightXZ, magLat).add(new THREE.Vector3(0, magVert, 0));
    } else if (isLob) {
      // High parabolic Lob / Hail Mary Pass soaring gracefully over defenders' heads
      const extraArc = Math.min(24, 10.5 + THREE.MathUtils.clamp((chargeRatio - 0.34) / 0.66, 0, 1) * 13.5);
      const invDenom = 1 / (0.125 * flightTime * flightTime);
      magnusAccel.set(0, THREE.MathUtils.clamp(-extraArc * invDenom, -65, 0), 0);
    }

    // Exact initial velocity so P(flightTime) = leadPos under gravity + progressive Magnus curve
    const initialVel = new THREE.Vector3(
      toLead.x / flightTime - 0.4 * magnusAccel.x * flightTime,
      toLead.y / flightTime - 0.5 * gY * flightTime - 0.4 * magnusAccel.y * flightTime,
      toLead.z / flightTime - 0.4 * magnusAccel.z * flightTime
    );

    this.clearFinesseState(false);
    this.lastShooterId = passer.id;
    this.ballCarrierId = null;
    this.ballPickupLock = 0.16;
    this.passLockTimer = 0.22;
    this.ballVel.copy(initialVel);
    this.ballCurve = 0;

    this.passActive = true;
    this.passType = actualPassType;
    this.lastPassType = actualPassType;
    this.passElapsed = 0;
    this.passFlightTime = flightTime;
    this.passMagnusAccel.copy(magnusAccel);
    this.passTargetId = target.id;
    this.passCurveActive = useCurveRibbon || magnusAccel.lengthSq() > 0.1;

    if (useCurveRibbon) {
      this.curveFx.startTrail(this.ballPos, this.ballVel, 'pass_curve');
    }

    // Trigger Quarterback single-arm throw animation on passer
    passer.throwAnimType = actualPassType;
    passer.throwAnimDuration = actualPassType === 'lob' ? 0.48 : 0.42;
    passer.throwAnimTimer = passer.throwAnimDuration;

    // Show glowing pass landing marker at the predicted lead catch coordinates
    this.passLandingPos.copy(leadPos);
    this.passLandingMaxTimer = Math.max(1.25, flightTime + 0.55);
    this.passLandingTimer = this.passLandingMaxTimer;

    // Direct target teammate straight into the predicted landing ring; control & camera switch smoothly upon catch!
    target.hovering = false;
    target.aiTarget.copy(leadPos);

    this.audio.playPassRelease(actualPassType);
    if (!isCallPass) {
      if (actualPassType === 'curve') {
        this.cb.onTacticalText(`✨ 禁區青金弧線傳球！繞開防線送給 ${target.label}！`);
        this.audio.commentate(`漂亮的禁區弧線傳球！繞過防守者飛向 ${target.label}！`, 'Sublime curved box pass bending around the defense!', false);
      } else if (actualPassType === 'lob') {
        this.cb.onTacticalText(`🏈 高拋長傳越頂轉移給 ${target.label}！`);
        this.audio.commentate(`四分衛高拋長傳越過防線頭頂，直指 ${target.label}！`, 'High arcing lob pass over the defenders!', false);
      } else {
        this.cb.onTacticalText(`⚡ 子彈快傳直塞給 ${target.label}！`);
        this.audio.commentate(`俐落子彈快傳！魔球直飛前方空檔！`, 'Crisp bullet pass right into open space!', false);
      }
    } else {
      this.cb.onTacticalText(`📣 ${passer.label} 回傳中，準備接球！`);
    }
    return actualPassType;
  }

  public returnTrainingBallToPlayer(): void {
    if (this.screen !== 'training' || !this.activeRider) return;
    this.clearFinesseState(false);
    this.ballCarrierId = this.activeRider.id;
    this.ballVel.set(0, 0, 0);
    this.ballCurve = 0;
    this.ballPickupLock = 0;
    this.passLandingTimer = 0;
    this.trainingBallReturnTimer = 0;
    this.audio.playPassCatch();
    this.cb.onTacticalText('✨ 魔球已回到手中，隨時可傳球或射門！');
  }

  public getNextSwitchTeammate(): RiderEntity | null {
    if (!this.isActiveFlight) return null;
    const candidates = this.riders.filter((r) => r.team === 'home' && r.role === 'striker');
    let best: RiderEntity | null = null;
    let bestDist = Infinity;
    for (const c of candidates) {
      if (this.riders.indexOf(c) === this.activeRiderIndex) continue;
      const d = c.position.distanceTo(this.ballPos);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    return best;
  }

  public switchNearestTeammate(): void {
    if (!this.isActiveFlight) return;
    const best = this.getNextSwitchTeammate();
    if (best) {
      this.activeRiderIndex = this.riders.indexOf(best);
      this.cameraSwitchTimer = 0.55;
      this.audio.playUiClick();
      this.cb.onTacticalText(`🔄 切換球員：${best.label}`);
    }
  }

  public toggleStarhunterRole(): void {
    if (this.screen !== 'playing') return;
    const cur = this.activeRider;
    if (cur.role === 'starhunter') {
      const striker = this.riders.find((r) => r.team === 'home' && r.role === 'striker');
      if (striker) {
        this.activeRiderIndex = this.riders.indexOf(striker);
        this.cb.onTacticalText('切換回前鋒指揮進攻！');
      }
    } else {
      const hunter = this.riders.find((r) => r.team === 'home' && r.role === 'starhunter');
      if (hunter) {
        this.activeRiderIndex = this.riders.indexOf(hunter);
        this.cb.onTacticalText('已切換為追星手！鎖定高空星輝球！');
        this.audio.commentate('玩家切換至追星手，準備在高空展開極速追捕！', 'Switching to the Starhunter! High-altitude pursuit is on!', false);
      }
    }
  }

  public attemptTackle(): void {
    if (this.screen !== 'playing' || this.playerHasBall) return;
    const p = this.activeRider;
    if (p.tackleCooldown > 0 || p.stunTimer > 0) return;

    const defNorm = THREE.MathUtils.clamp(((p.stats?.def ?? 78) - 70) / 26, 0, 1);
    const phyNorm = THREE.MathUtils.clamp(((p.stats?.phy ?? 84) - 75) / 22, 0, 1);
    p.tackleCooldown = 1.4 - defNorm * 0.25;

    const fwd = this.getRiderForward(p);
    p.velocity.addScaledVector(fwd, 18 + phyNorm * 6);
    this.audio.playWhoosh(false);

    // High DEF/PHY expands aerial tackle radius (8.4m -> 12.2m) & boosts steal rate
    const tackleRadius = 8.4 + defNorm * 3.8;
    const stealSuccessChance = THREE.MathUtils.clamp(0.68 + defNorm * 0.22 + phyNorm * 0.14, 0.65, 0.99);

    for (const opp of this.riders) {
      if (opp.team === 'away' && opp.position.distanceTo(p.position) < tackleRadius) {
        const knocked = Math.random() < stealSuccessChance;
        opp.stunTimer = knocked ? 1.55 + phyNorm * 0.45 : 0.75;
        opp.velocity.copy(fwd.clone().multiplyScalar(22 + phyNorm * 9));
        if (this.ballCarrierId === opp.id) {
          if (knocked) {
            this.ballCarrierId = p.id;
            this.ballPickupLock = 0.4;
            this.audio.commentate('霸氣撞搶成功！將對手撞飛並奪回魔球！', 'Huge aerial tackle! Dispossessed in mid-air!', true);
          } else {
            // Knocked ball loose into open air for a scramble
            this.ballCarrierId = null;
            this.ballPickupLock = 0.28;
            this.ballVel.copy(fwd).multiplyScalar(14).add(new THREE.Vector3(0, 6, 0));
            this.cb.onTacticalText('猛烈撞擊把魔球撞脫！快衝搶無主球！');
          }
        } else {
          this.cb.onTacticalText('猛烈碰撞！成功撞開對手！');
        }
        this.audio.playImpact(true);
        this.cameraShake = 0.5 + phyNorm * 0.16;
        // Brief dramatic knockback close-up camera moment
        this.tackleCamTimer = 0.85;
        this.tackleCamTarget.copy(opp.position);
        break;
      }
    }
  }

  public catchStarlightSprite(): void {
    if (this.screen !== 'playing' || this.sprite.caught || !this.sprite.visible) return;
    const dist = this.activeRider.position.distanceTo(this.sprite.position);
    if (dist > this.getPlayerSpriteCatchRadius()) return;
    this.onSpriteCaught('home');
  }

  private onSpriteCaught(team: 'home' | 'away'): void {
    this.sprite.caught = true;
    this.sprite.visible = false;
    this.sprite.mesh.visible = false;
    this.opponentChasingSprite = false;
    this.nearSpriteForCatch = false;
    if (team === 'home') {
      this.homeScore += 150;
      this.homeCaughtSprite = true;
    } else {
      this.awayScore += 150;
      this.awayCaughtSprite = true;
    }

    const teamId = team === 'home' ? this.getHomeTeamId() : this.getAwayTeamId();
    const house = getTeamConfig(teamId);
    this.stadium.spawnGoalFireworks(this.sprite.position, house.primaryColor, house.secondaryColor, true);
    this.audio.playSpriteCatch();
    this.audio.playWhistle(true);
    this.cameraShake = Math.max(this.cameraShake, 1.2);

    this.cb.onGoalBanner(`${house.enName} +150`, `${house.zhName}追星手成功捕獲星輝球！`);
    this.audio.commentate(
      `不可思議！${house.zhName}成功抓取星輝球獲得 150 分！`,
      `UNBELIEVABLE! ${house.enName} catches the Starlight Sprite for 150 points!`,
      true
    );

    // Check tie -> Penalty Shootout!
    if (this.homeScore === this.awayScore) {
      this.startPenaltyShootout();
    } else {
      this.screen = 'gameover';
      if (team === 'home') this.cb.onEarnStarlight?.(80, '捕獲星輝球');
      this.cb.onEarnStarlight?.(this.homeScore > this.awayScore ? 60 : 30, this.homeScore > this.awayScore ? '比賽勝利' : '完成賽事');
      const winText = this.homeScore > this.awayScore ? '恭喜獲勝！稱霸天空魔法球場！' : '惜敗對手，調整戰術再戰一場！';
      this.cb.onMatchEnd(this.homeScore, this.awayScore, winText, {
        homeScore: this.homeScore,
        awayScore: this.awayScore,
        homeGoals: this.homeGoals,
        awayGoals: this.awayGoals,
        homePowerGoals: this.homePowerGoals,
        homeFinesseGoals: this.homeFinesseGoals,
        homeCaughtSprite: this.homeCaughtSprite,
        awayCaughtSprite: this.awayCaughtSprite,
        reason: winText,
      });
    }
  }

  public debugFinishMatch(playerWins = true): void {
    if (this.screen !== 'playing') return;
    if (playerWins) {
      if (this.homeGoals === 0) {
        this.homeGoals = 5;
        this.homePowerGoals = Math.max(this.homePowerGoals, 1);
        this.homeFinesseGoals = Math.max(this.homeFinesseGoals, 1);
        this.homeScore = Math.max(this.homeScore + 50, this.awayScore + 20);
      }
      if (this.awayGoals === 0) {
        this.awayGoals = 1;
        this.awayScore += 10;
      }
      this.onSpriteCaught('home');
    } else {
      if (this.homeGoals === 0) {
        this.homeGoals = 1;
        this.homeScore += 10;
      }
      if (this.awayGoals === 0) {
        this.awayGoals = 2;
        this.awayScore += 20;
      }
      this.onSpriteCaught('away');
    }
  }

  public startPenaltyShootout(): void {
    this.screen = 'penalty';
    this.chargingShot = false;
    this.penalty = {
      active: true,
      round: 1,
      turn: 'player_shoot',
      phase: 'choose',
      phaseTimer: 0,
      homeResults: [],
      awayResults: [],
      chosenShot: 'normal',
      chosenLane: 0,
      aiLane: 0,
      ballPos: new THREE.Vector3(0, 18, -(GOAL_Z - 28)),
      ballVel: new THREE.Vector3(),
      ballCurve: 0,
    };
    this.audio.playWhistle(false);
    this.audio.commentate(
      '雙方總分打平！立即進入五輪制「魔法十二碼決勝大戰」！',
      'We are level! Heading straight into a five-round Penalty Shootout!',
      true
    );
    this.cb.onPenaltyUI(this.penalty);
  }

  public submitPenaltyChoice(lane: -1 | 0 | 1, shotType: ShotType = 'normal'): void {
    if (this.screen !== 'penalty' || this.penalty.phase !== 'choose') return;
    const pen = this.penalty;
    pen.chosenLane = lane;
    pen.chosenShot = shotType;
    pen.aiLane = ([-1, 0, 1] as const)[Math.floor(Math.random() * 3)];
    pen.phase = 'flying';
    pen.phaseTimer = 0;

    const targetZ = pen.turn === 'player_shoot' ? -GOAL_Z : GOAL_Z;
    const startZ = pen.turn === 'player_shoot' ? -(GOAL_Z - 34) : GOAL_Z - 34;
    const shootLane = pen.turn === 'player_shoot' ? pen.chosenLane : pen.aiLane;
    const hoopX = shootLane * HOOP_SPACING_X;
    const hoopY = shootLane === 0 ? 18.0 : shootLane === -1 ? 13.0 : 14.7;

    pen.ballPos.set(0, 17, startZ);
    const speed = shotType === 'power' ? 92 : shotType === 'finesse' ? 50 : 58;
    const dir = new THREE.Vector3(hoopX, hoopY, targetZ).sub(pen.ballPos).normalize();
    pen.ballVel.copy(dir.multiplyScalar(speed));
    pen.ballCurve = shotType === 'finesse' ? (shootLane >= 0 ? -16 : 16) : 0;
    this.audio.playShotRelease(shotType);
    this.cb.onPenaltyUI(pen);
  }

  /** iPad Swipe-to-Shoot during Penalty Shootout attack turn */
  public submitPenaltySwipeShot(payload: SwipeShotPayload): void {
    if (this.screen !== 'penalty' || this.penalty.phase !== 'choose' || this.penalty.turn !== 'player_shoot') return;
    const lane: -1 | 0 | 1 = payload.targetHoopIndex === 0 ? -1 : payload.targetHoopIndex === 2 ? 1 : 0;
    const pen = this.penalty;
    pen.chosenLane = lane;
    pen.chosenShot = payload.shotType;
    pen.aiLane = ([-1, 0, 1] as const)[Math.floor(Math.random() * 3)];
    pen.phase = 'flying';
    pen.phaseTimer = 0;

    const targetZ = -GOAL_Z;
    const startZ = -(GOAL_Z - 34);
    const hoopX = lane * HOOP_SPACING_X;
    const hoopY = lane === 0 ? 18.0 : lane === -1 ? 13.0 : 14.7;
    const cornerOffsetX = THREE.MathUtils.clamp(payload.targetWorldPos.x - hoopX, -2.1, 2.1);

    pen.ballPos.set(0, 17, startZ);
    const baseSpeed = payload.shotType === 'power' ? 96 : payload.shotType === 'finesse' ? 50 : 58 + payload.power * 12;
    const dir = new THREE.Vector3(hoopX + cornerOffsetX, hoopY, targetZ).sub(pen.ballPos).normalize();
    pen.ballVel.copy(dir.multiplyScalar(baseSpeed));
    pen.ballCurve = payload.shotType === 'finesse' ? -payload.curveX * 22 : 0;
    this.audio.playShotRelease(payload.shotType);
    if (payload.shotType === 'power') {
      this.cameraShake = Math.max(this.cameraShake, 0.45);
    }
    this.cb.onPenaltyUI(pen);
  }

  public forcePlayerGoal(isPowerShot = false): void {
    if (!this.isActiveFlight) return;
    this.lastShotType = isPowerShot ? 'power' : 'normal';
    this.lastShooterId = this.activeRider.id;
    if (this.screen === 'training') {
      this.trainingAttempts = Math.max(this.trainingAttempts + 1, this.trainingGoals + 1);
    }
    const hoop = this.stadium.hoops.find((h) => h.team === 'away' && h.index === 1);
    if (hoop) this.awardGoal('home', hoop.ringCenter);
  }

  public getGoalCelebrationScorer(): RiderEntity | null {
    if (!this.goalScorerId) return this.activeRider || null;
    return this.riders.find((r) => r.id === this.goalScorerId) || this.activeRider || null;
  }

  private triggerGoalHaptics(isPowerShot: boolean): void {
    playGoalHaptics(isPowerShot);
  }

  private awardGoal(scoringTeam: 'home' | 'away', pos: THREE.Vector3): void {
    const shotTypeUsed = this.lastShotType;
    const isPowerShot = shotTypeUsed === 'power';
    this.lastShotType = 'normal';
    this.chargingShot = false;
    this.shotCharge = 0;
    this.chargingPass = false;
    this.passCharge = 0;
    this.passLandingTimer = 0;

    if (this.screen === 'training') {
      this.trainingGoals += 1;
      this.trainingPoints += 10;
      this.cb.onEarnStarlight?.(10, '練習進球');
      const goalVfx = HARD_LIGHT_GOAL_VFX[this.config.cosmetics?.goalVfx || 'azure'] || HARD_LIGHT_GOAL_VFX.azure;
      this.stadium.spawnGoalFireworks(pos, goalVfx.primaryColor, goalVfx.secondaryColor, isPowerShot);
      this.audio.playGoalCheer(isPowerShot);
      this.cameraShake = Math.max(this.cameraShake, isPowerShot ? 1.18 : 0.88);
      this.triggerGoalHaptics(isPowerShot);
      this.cb.onGoalBroadcast({
        scoringTeam: 'home',
        houseId: this.config.homeHouse,
        scorerLabel: this.activeRider ? this.activeRider.label : 'STRIKER - #1',
        shotType: shotTypeUsed,
        points: 10,
        homeScore: this.trainingPoints,
        awayScore: 0,
        isTraining: true,
      });
      this.audio.commentate(
        `練習射門入環！目前得分 ${this.trainingPoints} 分！`,
        `Brilliant training finish through the hoop!`,
        false
      );
      this.trainingBallReturnTimer = 1.6;
      return;
    }

    if (scoringTeam === 'home') {
      this.homeScore += 10;
      this.homeGoals += 1;
      if (shotTypeUsed === 'power') this.homePowerGoals += 1;
      if (shotTypeUsed === 'finesse') this.homeFinesseGoals += 1;
      this.cb.onEarnStarlight?.(20, '進球獎勵');
    } else {
      this.awayScore += 10;
      this.awayGoals += 1;
    }

    const scoringHouseId = scoringTeam === 'home' ? this.getHomeTeamId() : this.getAwayTeamId();
    const house = getTeamConfig(scoringHouseId);
    const isPlayerGoal = scoringTeam === 'home';

    // Identify scorer rider for close-up aerial celebration
    let scorer = this.riders.find((r) => r.id === this.lastShooterId && r.team === scoringTeam);
    if (!scorer) {
      scorer = this.riders.find((r) => r.team === scoringTeam && r.role === 'striker') || this.activeRider;
    }
    this.goalScorerId = scorer ? scorer.id : null;
    if (this.settings.goalCelebrationCam) {
      this.goalCamTimer = 2.65;
      this.pendingKickoffTeam = scoringTeam === 'home' ? 'away' : 'home';
    } else {
      this.goalCamTimer = 0;
      this.pendingKickoffTeam = null;
      this.resetKickoff(scoringTeam === 'home' ? 'away' : 'home');
    }

    const goalVfx = HARD_LIGHT_GOAL_VFX[this.config.cosmetics?.goalVfx || 'azure'] || HARD_LIGHT_GOAL_VFX.azure;
    const fxPrimary = isPlayerGoal ? goalVfx.primaryColor : house.primaryColor;
    const fxSecondary = isPlayerGoal ? goalVfx.secondaryColor : house.secondaryColor;
    this.stadium.spawnGoalFireworks(pos, fxPrimary, fxSecondary, isPowerShot);
    this.audio.playGoalCheer(isPowerShot);
    // Punchier camera shake for Power Shots and player goals
    const shakeStrength = isPowerShot ? 1.28 : isPlayerGoal ? 0.96 : 0.72;
    this.cameraShake = Math.max(this.cameraShake, shakeStrength);
    if (isPlayerGoal) this.triggerGoalHaptics(isPowerShot);

    this.cb.onGoalBroadcast({
      scoringTeam,
      houseId: scoringHouseId,
      scorerLabel: scorer ? scorer.label : 'STRIKER - #1',
      shotType: shotTypeUsed,
      points: 10,
      homeScore: this.homeScore,
      awayScore: this.awayScore,
      isTraining: false,
    });
    const homeCfg = getTeamConfig(this.getHomeTeamId());
    const awayCfg = getTeamConfig(this.getAwayTeamId());
    this.audio.commentate(
      `球進了！${house.zhName} 得分！目前比數 ${homeCfg.abbr} ${this.homeScore} - ${this.awayScore} ${awayCfg.abbr}！`,
      `GOAL for ${house.enName}! What a finish through the golden ring!`,
      true
    );
  }

  private static readonly LOCAL_X = new THREE.Vector3(1, 0, 0);
  private static readonly LOCAL_Y = new THREE.Vector3(0, 1, 0);
  private static readonly LOCAL_Z = new THREE.Vector3(0, 0, 1);
  private static readonly WORLD_UP = new THREE.Vector3(0, 1, 0);

  private readonly tmpDeltaQuat = new THREE.Quaternion();
  private readonly tmpTargetQuat = new THREE.Quaternion();
  private readonly tmpBasisMat = new THREE.Matrix4();
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpVecC = new THREE.Vector3();

  public getRiderForward(r: RiderEntity): THREE.Vector3 {
    return new THREE.Vector3(0, 0, -1).applyQuaternion(r.quaternion).normalize();
  }

  public getRiderUp(r: RiderEntity): THREE.Vector3 {
    return new THREE.Vector3(0, 1, 0).applyQuaternion(r.quaternion).normalize();
  }

  public getRiderRight(r: RiderEntity): THREE.Vector3 {
    return new THREE.Vector3(1, 0, 0).applyQuaternion(r.quaternion).normalize();
  }

  /** Builds a horizon-leveled orientation quaternion from a forward direction without Euler conversion */
  private setQuaternionFromForward(out: THREE.Quaternion, forward: THREE.Vector3): THREE.Quaternion {
    const fwd = this.tmpVecA.copy(forward).normalize();
    const right = this.tmpVecB.crossVectors(fwd, MatchSimulation.WORLD_UP);
    if (right.lengthSq() < 1e-5) {
      right.set(1, 0, 0);
    } else {
      right.normalize();
    }
    const up = this.tmpVecC.crossVectors(right, fwd).normalize();
    const back = fwd.negate();
    this.tmpBasisMat.makeBasis(right, up, back);
    return out.setFromRotationMatrix(this.tmpBasisMat).normalize();
  }

  public getSpeedLinesColor(): string {
    return this.flightFx.getPlayerCssHex();
  }

  public updateFlightFX(dt: number, cameraPos: THREE.Vector3): void {
    const active = this.isActiveFlight && this.goalCamTimer <= 0;
    this.flightFx.update(dt, this.elapsed, this.riders, this.activeRider || null, cameraPos, active);
    const finesseInFlight = this.isActiveFlight && !this.ballCarrierId && this.finesseActive;
    const powerInFlight = this.isActiveFlight && !this.ballCarrierId && this.powerShotActive;
    const curvedPassInFlight =
      this.isActiveFlight && !this.ballCarrierId && this.passActive && this.passType === 'curve';
    const penSpecialInFlight =
      this.screen === 'penalty' &&
      this.penalty.phase === 'flying' &&
      (this.penalty.chosenShot === 'finesse' || this.penalty.chosenShot === 'power');
    if (penSpecialInFlight) {
      const mode = this.penalty.chosenShot === 'power' ? 'power' : 'finesse';
      this.curveFx.update(dt, this.elapsed, this.penalty.ballPos, this.penalty.ballVel, true, mode);
    } else if (powerInFlight) {
      this.curveFx.update(dt, this.elapsed, this.ballPos, this.ballVel, true, 'power');
    } else if (curvedPassInFlight) {
      this.curveFx.update(dt, this.elapsed, this.ballPos, this.ballVel, true, 'pass_curve');
    } else {
      this.curveFx.update(dt, this.elapsed, this.ballPos, this.ballVel, finesseInFlight, 'finesse');
    }
  }

  /**
   * Called ~1.2s before a dynamic 3D storm lightning bolt strikes to play the static warning cue.
   */
  public handleLightningWarning(): void {
    this.audio.playLightningWarning();
  }

  /**
   * Called whenever a dynamic 3D storm lightning bolt strikes inside the stadium.
   * Triggers subtle camera shake, distance-delayed echoing thunderclap, and gentle
   * air turbulence if the player is flying very close (purely atmospheric, no penalty).
   */
  public handleLightningStrike(strikePos: THREE.Vector3): void {
    const p = this.activeRider;
    let dist = 140;
    if (p && this.isActiveFlight) {
      dist = Math.hypot(p.position.x - strikePos.x, p.position.z - strikePos.z);
    }
    const proximity = THREE.MathUtils.clamp(1 - dist / 260, 0.32, 1.0);
    const delaySec = THREE.MathUtils.clamp(dist / 340, 0.06, 0.48);

    // Subtle camera shake scaled by proximity
    this.cameraShake = Math.max(this.cameraShake, 0.14 + proximity * 0.24);
    this.audio.playThunder(delaySec, proximity);

    // Near-miss air turbulence (purely immersive feel, no foul or score deduction)
    if (p && this.isActiveFlight && dist < 30 && this.goalCamTimer <= 0) {
      p.turbulenceTimer = 0.48;
      p.turbulenceRoll = (Math.random() < 0.5 ? -1 : 1) * 0.65;
      const pushX = p.position.x - strikePos.x;
      const pushZ = p.position.z - strikePos.z;
      const pushLen = Math.max(0.1, Math.hypot(pushX, pushZ));
      p.velocity.x += (pushX / pushLen) * 6.5;
      p.velocity.y += 3.2;
      p.velocity.z += (pushZ / pushLen) * 6.5;
      this.cb.onTacticalText('⚡ 落雷掠過身旁！強風氣流造成短暫顛簸！');
    }
  }

  public updateWorldIndicators(cameraPos: THREE.Vector3): void {
    const show = this.isActiveFlight && this.goalCamTimer <= 0;
    const isCharging = this.chargingShot || this.chargingPass;
    const chargingKind: 'shot' | 'pass' = this.chargingShot ? 'shot' : 'pass';
    const chargeVal = this.chargingShot ? this.shotCharge : this.passCharge;
    const nextSwitch =
      this.isActiveFlight && this.playerHasBall
        ? this.getBestPassTarget(this.chargingPass && this.passCharge >= 0.36)
        : this.isActiveFlight && this.passActive && this.passTargetId
          ? this.riders.find((r) => r.id === this.passTargetId) || null
          : this.isActiveFlight && !this.playerHasBall
            ? this.getNextSwitchTeammate()
            : null;
    const passAlpha =
      this.passLandingTimer > 0
        ? THREE.MathUtils.clamp(this.passLandingTimer / Math.max(0.35, this.passLandingMaxTimer * 0.4), 0, 1)
        : 0;

    let finessePreviewActive = false;
    let finesseTarget: THREE.Vector3 | null = null;
    let aimDir: THREE.Vector3 | null = null;
    let lockedHoopPos: THREE.Vector3 | null = null;
    let inShotRange = false;
    let perfectZoneMin = 0.52;
    let perfectZoneMax = 0.80;

    if (show && this.activeRider) {
      this.inOpponentBox = this.isInOpponentBox(this.activeRider);
      const perf = this.getPerfectChargeZone(this.activeRider);
      perfectZoneMin = perf.min;
      perfectZoneMax = perf.max;

      if (this.playerHasBall) {
        aimDir = this.getPlayerAimDir(this.activeRider);
        const lock = this.selectBestTargetHoop(this.activeRider);
        if (lock) {
          this.lastAutoAimHoop = lock.hoop;
          this.inEffectiveShotRange = lock.inRange;
          inShotRange = lock.inRange;
          lockedHoopPos = lock.hoop.ringCenter;
        } else {
          this.lastAutoAimHoop = null;
          this.inEffectiveShotRange = false;
        }

        if (this.chargingShot && this.shotType === 'finesse') {
          const sol = this.computeFinesseCurve(this.activeRider, this.shotCharge);
          if (sol) {
            this.finesseCurveMode = sol.curveMode;
            this.sampleFinesseCurvePoints(sol, this.finessePreviewPoints);
            this.finessePreviewTargetPos.copy(sol.targetHoop.ringCenter);
            finessePreviewActive = true;
            finesseTarget = this.finessePreviewTargetPos;
          }
        }
      } else {
        this.lastAutoAimHoop = null;
        this.inEffectiveShotRange = false;
      }
    }

    const activeStaminaRatio = this.activeRider
      ? THREE.MathUtils.clamp(this.activeRider.stamina / Math.max(1, this.activeRider.staminaMax), 0, 1)
      : 1;

    this.indicators.update({
      visible: show,
      elapsed: this.elapsed,
      cameraPos,
      activeRider: this.activeRider || null,
      nextSwitchRider: nextSwitch,
      staminaRatio: activeStaminaRatio,
      staminaExhausted: Boolean(this.activeRider?.staminaExhausted),
      hasBall: this.playerHasBall,
      inShotRange,
      aimDir,
      lockedHoopPos,
      charging: isCharging,
      chargingKind,
      chargeRatio: chargeVal,
      perfectZoneMin,
      perfectZoneMax,
      shotType: this.chargingShot ? this.shotType : undefined,
      finessePreviewActive,
      finessePreviewPoints: finessePreviewActive ? this.finessePreviewPoints : undefined,
      finesseTargetPos: finesseTarget,
      passLandingActive: this.passLandingTimer > 0,
      passLandingPos: this.passLandingPos,
      passLandingAlpha: passAlpha,
      passType: this.lastPassType,
    });
  }

  public step(dt: number, input: ControlInput): void {
    this.elapsed += dt;
    this.lastInput = input;
    if (this.barrierSoundCooldown > 0) this.barrierSoundCooldown -= dt;
    if (this.ballPickupLock > 0) this.ballPickupLock -= dt;
    if (this.passLockTimer > 0) this.passLockTimer -= dt;
    if (this.aiSpriteCatchCooldown > 0) this.aiSpriteCatchCooldown -= dt;
    if (this.cameraShake > 0) this.cameraShake = Math.max(0, this.cameraShake - dt * 1.45);
    if (this.slowMoTimer > 0) this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
    if (this.tackleCamTimer > 0) this.tackleCamTimer = Math.max(0, this.tackleCamTimer - dt);
    if (this.cameraSwitchTimer > 0) this.cameraSwitchTimer = Math.max(0, this.cameraSwitchTimer - dt);
    if (this.passLandingTimer > 0) this.passLandingTimer = Math.max(0, this.passLandingTimer - dt);

    if (this.screen === 'loading' || this.screen === 'lobby' || this.screen === 'setup') {
      // Animate hovering 3D lobby showcase player & broom inspector
      this.updateSprite(dt);
      if (this.lobbySkillTimer > 0) {
        this.lobbySkillTimer = Math.max(0, this.lobbySkillTimer - dt);
        if (this.lobbySkillTimer <= 0) {
          this.lobbySkillMove = 'none';
        }
      }

      if (this.lobbyShowcaseRoot && this.lobbyShowcaseRoot.visible) {
        const hoverY = this.showcaseCenter.y + Math.sin(this.elapsed * 2.1) * 0.42;
        let ox = 0;
        let oy = 0;
        let oz = 0;
        let rx = Math.cos(this.elapsed * 1.1) * 0.035;
        let ry = 0;
        let rz = Math.sin(this.elapsed * 1.4) * 0.055;
        let slothFlip = 0;
        let showPreviewBall = false;
        let bx = this.showcaseCenter.x;
        let by = hoverY;
        let bz = this.showcaseCenter.z - 2.0;

        if (this.lobbySkillTimer > 0 && this.lobbySkillMove !== 'none') {
          const u = THREE.MathUtils.clamp(1 - this.lobbySkillTimer / Math.max(0.01, this.lobbySkillDuration), 0, 1);
          const s = Math.sin(u * Math.PI);
          if (this.lobbySkillMove === 'lane_change') {
            ox = Math.sin(u * Math.PI) * 2.6;
            rz = -Math.sin(u * Math.PI * 2) * 0.55;
            showPreviewBall = true;
            bx = this.showcaseCenter.x + ox + Math.cos(u * Math.PI) * 1.1;
            by = hoverY + 0.1;
            bz = this.showcaseCenter.z - 2.0;
          } else if (this.lobbySkillMove === 'roulette') {
            ry = u * Math.PI * 2;
            rz = s * 0.32;
            oz = -s * 1.2;
            showPreviewBall = true;
            bx = this.showcaseCenter.x + Math.sin(ry) * 1.6;
            by = hoverY + 0.1;
            bz = this.showcaseCenter.z + oz - Math.cos(ry) * 1.6;
          } else if (this.lobbySkillMove === 'rainbow_flick') {
            oy = -s * 1.15;
            rx = -s * 0.28;
            oz = -s * 1.4;
            showPreviewBall = true;
            bx = this.showcaseCenter.x;
            by = hoverY + 0.4 + s * 4.4;
            bz = this.showcaseCenter.z + THREE.MathUtils.lerp(1.4, -3.2, u);
          } else if (this.lobbySkillMove === 'elastico') {
            if (u < 0.42) {
              const t = u / 0.42;
              ox = -Math.sin(t * Math.PI * 0.5) * 1.85;
              rz = Math.sin(t * Math.PI * 0.5) * 0.58;
            } else {
              const t = (u - 0.42) / 0.58;
              ox = THREE.MathUtils.lerp(-1.85, 2.65, t);
              rz = -Math.sin(t * Math.PI) * 0.68;
              oz = -Math.sin(t * Math.PI) * 1.1;
            }
          } else if (this.lobbySkillMove === 'heel_to_heel') {
            rx = -s * 0.34;
            oz = -s * 2.4;
            showPreviewBall = true;
            bx = this.showcaseCenter.x;
            by = hoverY - 0.15 + s * 0.65;
            bz = this.showcaseCenter.z + oz - 1.9 - s * 3.4;
          } else if (this.lobbySkillMove === 'fake_shot') {
            if (u < 0.42) {
              const t = u / 0.42;
              rx = Math.sin(t * Math.PI * 0.5) * 0.45;
              oy = Math.sin(t * Math.PI * 0.5) * 0.65;
            } else {
              const t = (u - 0.42) / 0.58;
              ox = Math.sin(t * Math.PI) * 2.3;
              ry = -Math.sin(t * Math.PI) * 0.72;
              rz = -Math.sin(t * Math.PI) * 0.52;
            }
            showPreviewBall = true;
            bx = this.showcaseCenter.x + ox;
            by = hoverY + oy + (u < 0.42 ? 0.8 : 0.1);
            bz = this.showcaseCenter.z - 2.1;
          } else if (this.lobbySkillMove === 'barrel_roll') {
            ox = s * 1.8;
            rz = u * Math.PI * 2;
          } else if (this.lobbySkillMove === 'sloth_grip') {
            if (u < 0.18) slothFlip = THREE.MathUtils.smoothstep(u / 0.18, 0, 1);
            else if (u > 0.82) slothFlip = THREE.MathUtils.smoothstep((1 - u) / 0.18, 0, 1);
            else slothFlip = 1.0;
            oz = -s * 1.1;
          }
        }

        this.lobbyShowcaseRoot.position.set(this.showcaseCenter.x + ox, hoverY + oy, this.showcaseCenter.z + oz);
        this.lobbyShowcaseRoot.rotation.set(rx, ry, rz);

        const capeSimSpeed = this.lobbySkillTimer > 0 ? 44 : 20;
        updateRiderProceduralAnimation(
          this.lobbyShowcaseRiderBody,
          this.lobbyShowcaseRig,
          this.lobbyShowcaseCape,
          dt,
          this.elapsed,
          {
            speed: capeSimSpeed,
            roll: rz * 0.8,
            sprinting: this.lobbySkillTimer > 0,
            hovering: false,
            hasBall: showPreviewBall,
            chargingPass: false,
            chargingShot: false,
            chargeAmount: 0,
            throwAnimTimer: 0,
            throwAnimDuration: 0.42,
            throwAnimType: 'bullet',
            catchAnimTimer: 0,
            slothFlip,
            skillDir: 1,
            lookYawBias: Math.sin(this.elapsed * 0.9) * 0.16,
            phaseOffset: 0,
          }
        );

        this.lobbyPreviewBall.visible = showPreviewBall;
        if (showPreviewBall) {
          this.lobbyPreviewBall.position.set(bx, by, bz);
          this.lobbyPreviewBall.rotation.x += dt * 8;
          this.lobbyPreviewBall.rotation.y += dt * 6;
        }
      } else {
        this.lobbyPreviewBall.visible = false;
      }

      if (this.broomInspectRoot) {
        this.broomInspectRoot.position.set(
          this.showcaseCenter.x,
          this.showcaseCenter.y + Math.sin(this.elapsed * 2.4) * 0.22,
          this.showcaseCenter.z
        );
        if (typeof this.broomInspectRoot.userData.updateShowcaseFX === 'function') {
          this.broomInspectRoot.userData.updateShowcaseFX(dt, this.elapsed);
        }
      }
      this.audio.updateContinuous(dt, false, 0, 0, 0, 1, false, this.currentWeather, this.stormWeight);
      return;
    }
    this.lobbyPreviewBall.visible = false;

    if (this.screen === 'penalty') {
      this.stepWeather(dt);
      this.stepPenalty(dt);
      this.audio.updateContinuous(dt, true, 12, 18, 0, 1, false, this.currentWeather, this.stormWeight);
      return;
    }

    if (!this.isActiveFlight) {
      this.audio.updateContinuous(dt, false, 0, 0, 0, 1, false, this.currentWeather, this.stormWeight);
      return;
    }

    // Brief cinematic aerial celebration freeze/orbit before resuming kickoff
    if (this.goalCamTimer > 0) {
      this.stepWeather(dt);
      this.goalCamTimer = Math.max(0, this.goalCamTimer - dt);
      const scorer = this.getGoalCelebrationScorer();
      if (scorer) {
        // Heroic celebratory climb & joyous barrel-wave hover (pure quaternion)
        scorer.position.y += dt * 1.25;
        this.tmpDeltaQuat.setFromAxisAngle(MatchSimulation.WORLD_UP, dt * 1.15);
        scorer.quaternion.premultiply(this.tmpDeltaQuat).normalize();
        scorer.roll = Math.sin(this.elapsed * 6.5) * 0.34;
        scorer.mesh.position.copy(scorer.position);
        scorer.mesh.quaternion.copy(scorer.quaternion);
        this.tmpDeltaQuat.setFromAxisAngle(MatchSimulation.LOCAL_Z, scorer.roll);
        scorer.mesh.quaternion.multiply(this.tmpDeltaQuat);
        if (scorer.capeMesh) {
          updateCapeClothAnimation(scorer.capeMesh, this.elapsed, 34, scorer.index);
        }
      }
      if (this.goalCamTimer <= 0 && this.pendingKickoffTeam) {
        const nextTeam = this.pendingKickoffTeam;
        this.pendingKickoffTeam = null;
        this.goalScorerId = null;
        this.resetKickoff(nextTeam);
      }
      this.audio.updateContinuous(
        dt,
        true,
        12,
        scorer ? scorer.position.y : 20,
        0,
        1,
        false,
        this.currentWeather,
        this.stormWeight
      );
      return;
    }

    // Subtle 0.15s slow-motion emphasis when a skill move beats a defender or dodges an Iron Thorn
    const simDt = this.slowMoTimer > 0 ? dt * 0.42 : dt;

    if (this.screen === 'playing') {
      this.matchElapsed += simDt;
      if (this.scenarioTimeLimit > 0 && this.matchElapsed >= this.scenarioTimeLimit) {
        this.screen = 'gameover';
        this.audio.playWhistle(true);
        const winText =
          this.homeScore > this.awayScore
            ? '時間到！成功完成傳奇劇本逆轉勝！'
            : '挑戰時間結束，未能在限時內反超比分。';
        this.cb.onMatchEnd(this.homeScore, this.awayScore, winText, {
          homeScore: this.homeScore,
          awayScore: this.awayScore,
          homeGoals: this.homeGoals,
          awayGoals: this.awayGoals,
          homePowerGoals: this.homePowerGoals,
          homeFinesseGoals: this.homeFinesseGoals,
          homeCaughtSprite: this.homeCaughtSprite,
          awayCaughtSprite: this.awayCaughtSprite,
          reason: winText,
        });
        return;
      }
    }

    // 0. Update Dynamic Mid-Match Weather Cycle & Broom Water-Splash / Frost Wake FX
    this.stepWeather(simDt);

    // 1. Update Active Player Flight
    this.stepPlayerRider(simDt, this.activeRider, input);

    // 2. Update AI Riders (both Match and Training modes so 2 ally Strikers actively fly forward into open space!)
    if (this.screen === 'playing' || this.screen === 'training') {
      for (let i = 0; i < this.riders.length; i++) {
        if (i === this.activeRiderIndex) continue;
        this.stepAIRider(simDt, this.riders[i]);
      }
    }

    // 3. Update Scoring Ball (魔球)
    this.stepScoringBall(simDt);

    // Training mode: auto-return ball after ~3.2s only when truly loose (never interrupt active passes or teammate carries!)
    if (this.screen === 'training' && !this.playerHasBall && !this.teammateHasBall && !this.passActive) {
      if (this.trainingBallReturnTimer > 0) {
        this.trainingBallReturnTimer -= simDt;
        if (this.trainingBallReturnTimer <= 0) {
          this.returnTrainingBallToPlayer();
        }
      } else {
        this.trainingBallReturnTimer = 3.2;
      }
    } else {
      this.trainingBallReturnTimer = 0;
    }

    // 4 & 5. Update Homing Iron Thorns & Starlight Sprite (match mode only)
    if (this.screen === 'playing') {
      this.stepIronThorns(simDt);
      this.updateSprite(simDt);
    }

    // 6. Sync meshes using pure quaternion orientation + local-axis skill move & visual bank offsets
    const updateTrailRibbon = (mesh: THREE.Mesh, history: THREE.Vector3[], headPos: THREE.Vector3, width: number, opacity: number) => {
      for (let i = history.length - 1; i > 0; i--) {
        history[i].copy(history[i - 1]);
      }
      history[0].copy(headPos);
      const posAttr = mesh.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < history.length; i++) {
        const pt = history[i];
        const taper = (1 - i / (history.length - 1)) * width;
        arr[i * 6 + 0] = pt.x;
        arr[i * 6 + 1] = pt.y + taper;
        arr[i * 6 + 2] = pt.z;
        arr[i * 6 + 3] = pt.x;
        arr[i * 6 + 4] = pt.y - taper;
        arr[i * 6 + 5] = pt.z;
      }
      posAttr.needsUpdate = true;
      (mesh.material as THREE.ShaderMaterial).uniforms.uOpacity.value = opacity;
    };

    for (const r of this.riders) {
      r.mesh.position.copy(r.position);

      let pitchExtra = 0;
      let yawExtra = 0;
      let rollExtra = 0;
      let slothFlip = 0;

      if (r.skillTimer > 0 && r.skillDuration > 0 && r.skillMove !== 'none') {
        const u = THREE.MathUtils.clamp(1 - r.skillTimer / r.skillDuration, 0, 1);
        const s = Math.sin(u * Math.PI);
        if (r.skillMove === 'lane_change') {
          rollExtra = -Math.sin(u * Math.PI * 2) * 0.62 * r.skillDir;
          yawExtra = s * 0.24 * r.skillDir;
        } else if (r.skillMove === 'roulette') {
          yawExtra = u * Math.PI * 2 * r.skillDir;
          rollExtra = s * 0.36 * r.skillDir;
          pitchExtra = s * 0.14;
        } else if (r.skillMove === 'rainbow_flick') {
          pitchExtra = -s * 0.32;
          rollExtra = Math.sin(u * Math.PI * 2) * 0.28 * r.skillDir;
        } else if (r.skillMove === 'elastico') {
          if (u < 0.42) {
            const t = u / 0.42;
            rollExtra = Math.sin(t * Math.PI * 0.5) * 0.65 * r.skillDir;
            yawExtra = Math.sin(t * Math.PI * 0.5) * 0.26 * r.skillDir;
          } else {
            const t = (u - 0.42) / 0.58;
            rollExtra = -Math.sin(t * Math.PI) * 0.78 * r.skillDir;
            yawExtra = -Math.sin(t * Math.PI) * 0.34 * r.skillDir;
          }
        } else if (r.skillMove === 'heel_to_heel') {
          pitchExtra = -s * 0.34;
        } else if (r.skillMove === 'fake_shot') {
          if (u < 0.42) {
            const t = u / 0.42;
            pitchExtra = Math.sin(t * Math.PI * 0.5) * 0.48;
          } else {
            const t = (u - 0.42) / 0.58;
            yawExtra = -Math.sin(t * Math.PI) * 0.62 * r.skillDir;
            rollExtra = -Math.sin(t * Math.PI) * 0.54 * r.skillDir;
          }
        } else if (r.skillMove === 'barrel_roll') {
          rollExtra = u * Math.PI * 2 * r.skillDir;
        } else if (r.skillMove === 'sloth_grip') {
          // Smoothly flip upside-down under the broom shaft, hold, then flip back up
          if (u < 0.16) slothFlip = THREE.MathUtils.smoothstep(u / 0.16, 0, 1);
          else if (u > 0.84) slothFlip = THREE.MathUtils.smoothstep((1 - u) / 0.16, 0, 1);
          else slothFlip = 1.0;
        }
      } else if (r.dodgeTimer > 0) {
        rollExtra = (1 - r.dodgeTimer / 0.42) * Math.PI * 2 * r.dodgeDir;
      }

      // Pure quaternion mesh orientation: start from broom.quaternion and apply cosmetic bank & skill move offsets locally
      r.mesh.quaternion.copy(r.quaternion);
      if (Math.abs(yawExtra) > 1e-5) {
        this.tmpDeltaQuat.setFromAxisAngle(MatchSimulation.LOCAL_Y, yawExtra);
        r.mesh.quaternion.multiply(this.tmpDeltaQuat);
      }
      if (Math.abs(pitchExtra) > 1e-5) {
        this.tmpDeltaQuat.setFromAxisAngle(MatchSimulation.LOCAL_X, pitchExtra);
        r.mesh.quaternion.multiply(this.tmpDeltaQuat);
      }
      const totalRoll = r.roll + rollExtra;
      if (Math.abs(totalRoll) > 1e-5) {
        this.tmpDeltaQuat.setFromAxisAngle(MatchSimulation.LOCAL_Z, totalRoll);
        r.mesh.quaternion.multiply(this.tmpDeltaQuat);
      }

      // Animate rider hanging upside-down beneath the broom shaft during Sloth Grip
      // + Quarterback single-arm wind-up & explosive forward whip throw during passing!
      if (r.throwAnimTimer > 0) {
        r.throwAnimTimer = Math.max(0, r.throwAnimTimer - simDt);
      }
      if (r.catchAnimTimer && r.catchAnimTimer > 0) {
        r.catchAnimTimer = Math.max(0, r.catchAnimTimer - simDt);
      }
      const isPlayerRider = Boolean(this.activeRider && r.id === this.activeRider.id);
      const hasBall = this.ballCarrierId === r.id;
      const isChargingThisPass = this.chargingPass && isPlayerRider && hasBall;
      const isChargingThisShot = this.chargingShot && isPlayerRider && hasBall;

      // Subtle head glance toward aiming/steering input or locked target hoop
      let lookYawBias = 0;
      if (isPlayerRider) {
        lookYawBias = -this.lastInput.moveX * 0.28;
      } else if (hasBall && this.lastAutoAimHoop) {
        lookYawBias = THREE.MathUtils.clamp((r.position.x - this.lastAutoAimHoop.ringCenter.x) * 0.012, -0.25, 0.25);
      }

      const rSpeed = r.velocity.length();
      updateRiderProceduralAnimation(r.riderBodyMesh, r.rig, r.capeMesh, dt, this.elapsed, {
        speed: rSpeed,
        roll: r.roll,
        sprinting: r.sprinting,
        hovering: r.hovering,
        hasBall,
        chargingPass: isChargingThisPass,
        chargingShot: isChargingThisShot,
        chargeAmount: isChargingThisShot ? this.shotCharge : this.passCharge,
        throwAnimTimer: r.throwAnimTimer,
        throwAnimDuration: r.throwAnimDuration,
        throwAnimType: r.throwAnimType,
        catchAnimTimer: r.catchAnimTimer || 0,
        slothFlip,
        skillDir: r.skillDir,
        lookYawBias,
        phaseOffset: r.index * 1.37 + (r.team === 'away' ? 2.1 : 0),
      });
      if (r.windTrailMesh) {
        r.windTrailMesh.visible = false;
      }
    }

    // Glowing Power Shot / Quarterback spiral airflow trail (yields cleanly to CurveShotFX wide ribbon during Finesse & Box Curve Passes)
    const ballSpeed = this.ballVel.length();
    const yieldsToRibbon = this.finesseActive || (this.passActive && this.passType === 'curve');
    const ballTrailOp = !this.ballCarrierId && !yieldsToRibbon ? THREE.MathUtils.clamp((ballSpeed - 24) / 40, 0, 1.0) : 0;
    const ballTrailMat = this.ballTrailMesh.material as THREE.ShaderMaterial;
    const trailHex = this.passActive
      ? this.passType === 'lob'
        ? 0xffe478
        : 0x56f6ff
      : ballSpeed > 65
        ? 0xffc845
        : 0xff5a68;
    (ballTrailMat.uniforms.uColor.value as THREE.Color).setHex(trailHex);
    const trailWidth = this.passActive ? (this.passType === 'bullet' ? 0.52 : 0.44) : ballSpeed > 65 ? 0.58 : 0.34;
    updateTrailRibbon(this.ballTrailMesh, this.ballTrailHistory, this.ballPos, trailWidth, ballTrailOp);

    // 7. Continuous audio & speed lines (harmonized with sprint, dive, sharp turns & all 4 skill moves)
    const p = this.activeRider;
    const speed = p.velocity.length();
    const turnKick = Math.abs(p.roll) > 0.28 && speed > 22 ? Math.abs(p.roll) * 0.32 : 0;
    const rollKick = p.skillTimer > 0 || p.dodgeTimer > 0 ? 0.46 : 0;
    const sprintKick = p.sprinting && speed > 26 ? 0.16 : 0;
    const targetSpeedLines = THREE.MathUtils.clamp((speed - 27) / 26 + turnKick + rollKick + sprintKick, 0, 0.85);
    this.speedLinesAlpha = THREE.MathUtils.lerp(this.speedLinesAlpha, targetSpeedLines, Math.min(1, dt * 8));
    this.audio.updateContinuous(
      dt,
      true,
      speed,
      p.position.y,
      Math.abs(input.moveX),
      p.stamina / p.staminaMax,
      p.sprinting,
      this.currentWeather,
      this.stormWeight
    );

    // 8. Periodic tactical ticker update
    this.tacticalTimer -= dt;
    if (this.tacticalTimer <= 0) {
      this.tacticalTimer = 3.2;
      this.emitTacticalUpdate();
    }
  }

  private stepPlayerRider(dt: number, p: RiderEntity, input: ControlInput): void {
    const broom = BROOMS[this.config.broom];
    if (p.dodgeCooldown > 0) p.dodgeCooldown = Math.max(0, p.dodgeCooldown - dt);
    if (p.skillCooldown > 0) p.skillCooldown = Math.max(0, p.skillCooldown - dt);
    if (p.tackleCooldown > 0) p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
    if (p.dodgeTimer > 0) p.dodgeTimer = Math.max(0, p.dodgeTimer - dt);
    if (p.skillInvulnTimer > 0) p.skillInvulnTimer = Math.max(0, p.skillInvulnTimer - dt);

    if (p.skillTimer > 0) {
      p.skillTimer = Math.max(0, p.skillTimer - dt);
      const u = p.skillDuration > 0 ? 1 - p.skillTimer / p.skillDuration : 1;

      // Phase-2 explosive snaps for multi-phase football-adapted aerial skills
      if (!p.skillPhaseTriggered) {
        const agilityFactor = THREE.MathUtils.clamp(broom.turnRate / 2.35, 0.95, 1.35);
        if (p.skillMove === 'elastico' && u >= 0.42) {
          p.skillPhaseTriggered = true;
          const fwdSnap = this.getRiderForward(p);
          const rightSnap = this.getRiderRight(p);
          p.velocity.addScaledVector(rightSnap, p.skillDir * 34 * agilityFactor);
          p.velocity.addScaledVector(fwdSnap, 15 * agilityFactor);
          this.tmpDeltaQuat.setFromAxisAngle(MatchSimulation.LOCAL_Y, -p.skillDir * 0.28 * agilityFactor);
          p.quaternion.multiply(this.tmpDeltaQuat).normalize();
          this.flightFx.triggerSkillMoveBurst(p, 'elastico');
        } else if (p.skillMove === 'fake_shot' && u >= 0.42) {
          p.skillPhaseTriggered = true;
          const fwdSnap = this.getRiderForward(p);
          const rightSnap = this.getRiderRight(p);
          p.velocity.addScaledVector(rightSnap, p.skillDir * 24 * agilityFactor);
          p.velocity.addScaledVector(fwdSnap, 17 * agilityFactor);
          this.tmpDeltaQuat.setFromAxisAngle(MatchSimulation.LOCAL_Y, -p.skillDir * 0.42 * agilityFactor);
          p.quaternion.multiply(this.tmpDeltaQuat).normalize();
          this.flightFx.triggerSkillMoveBurst(p, 'fake_shot');
        } else if (p.skillMove === 'roulette' && u >= 0.55) {
          p.skillPhaseTriggered = true;
          const fwdSnap = this.getRiderForward(p);
          p.velocity.addScaledVector(fwdSnap, 18 * agilityFactor);
        }
      }

      if (p.skillMove !== 'none' && !p.skillBeatTriggered) {
        this.checkSkillMoveBeatDefenders(p, p.skillMove);
      }

      if (p.skillTimer <= 0) {
        p.skillMove = 'none';
        p.skillHitboxScale = 1.0;
        p.skillPhaseTriggered = false;
      }
    }

    if (p.stunTimer > 0) {
      p.stunTimer -= dt;
      p.angularSpeed = 0;
      p.velocity.multiplyScalar(Math.max(0, 1 - 2.2 * dt));
      p.position.addScaledVector(p.velocity, dt);
      this.enforceBarrier(p, true);
      return;
    }

    // Shot & Pass charging progress
    if (this.chargingShot) {
      const rate = this.shotType === 'power' ? 2.0 : 1.45; // Power Shot ~0.5s full charge
      this.shotCharge = Math.min(1, this.shotCharge + dt * rate);
      if (this.shotType === 'power') {
        // Subtle wind-up tension rumble while pulling back a Power Shot
        this.cameraShake = Math.max(this.cameraShake, 0.14 + this.shotCharge * 0.12);
        if (this.shotCharge >= 1.0) {
          this.releaseShot();
        }
      }
    }
    if (this.chargingPass) {
      if (!this.playerHasBall) {
        this.chargingPass = false;
        this.passCharge = 0;
      } else {
        this.passCharge = Math.min(1, this.passCharge + dt * 1.65);
      }
    }

    // Stat-driven flight feel: AGI -> tighter turn radius & smoother banking; PAC -> faster accel & top speed
    const paceStat = p.stats?.pace ?? 88;
    const agiStat = p.stats?.agi ?? 88;
    const agiTurnMult = 0.88 + THREE.MathUtils.clamp((agiStat - 70) / 29, 0, 1) * 0.34;
    const pacSpeedMult = 0.90 + THREE.MathUtils.clamp((paceStat - 70) / 29, 0, 1) * 0.28;
    const pacSprintBonus = THREE.MathUtils.clamp((paceStat - 75) / 24, 0, 1) * 0.14;
    const pacAccelLerp = (3.6 + THREE.MathUtils.clamp((paceStat - 70) / 29, 0, 1) * 1.9) * (broom.accelBonus ?? 1.0);
    const agiBankLerp = 6.5 + THREE.MathUtils.clamp((agiStat - 70) / 29, 0, 1) * 4.2;

    // Pure Local-Axis Quaternion Steering — ZERO pitch clamps when free360Loop is enabled!
    // Enables unlimited 360°, 720°+ vertical loops with zero gimbal lock at ±90° / 180°.
    const sensScale = 0.45 + (Math.max(0, Math.min(100, this.settings.sensitivity)) / 100) * 1.05;
    const turnScale = (this.chargingShot && this.shotType === 'power' ? 0.5 : 1.0) * sensScale * agiTurnMult;
    const pitchDelta = input.moveY * broom.turnRate * 0.85 * turnScale * dt;
    const yawDelta = -input.moveX * broom.turnRate * turnScale * dt;

    if (Math.abs(pitchDelta) > 1e-6) {
      if (this.settings.free360Loop) {
        this.tmpDeltaQuat.setFromAxisAngle(MatchSimulation.LOCAL_X, pitchDelta);
        p.quaternion.multiply(this.tmpDeltaQuat);
      } else {
        const prevQuat = this.tmpTargetQuat.copy(p.quaternion);
        this.tmpDeltaQuat.setFromAxisAngle(MatchSimulation.LOCAL_X, pitchDelta);
        p.quaternion.multiply(this.tmpDeltaQuat).normalize();
        const nextFwd = this.getRiderForward(p);
        const nextUp = this.getRiderUp(p);
        if (Math.abs(nextFwd.y) > 0.92 || nextUp.y < 0.25) {
          p.quaternion.copy(prevQuat);
        }
      }
    }
    if (Math.abs(yawDelta) > 1e-6) {
      this.tmpDeltaQuat.setFromAxisAngle(MatchSimulation.LOCAL_Y, yawDelta);
      p.quaternion.multiply(this.tmpDeltaQuat);
    }
    p.quaternion.normalize();

    // Auto-leveling: 100% DISABLED while any directional input is active, or when invertedAutoLevel is off.
    // Smoothly auto-levels back to horizon after > 0.6s with no directional input.
    const hasDirectionalInput = Math.abs(input.moveX) > 0.05 || Math.abs(input.moveY) > 0.05;
    if (hasDirectionalInput) {
      p.noInputTimer = 0;
    } else if (this.settings.invertedAutoLevel) {
      p.noInputTimer += dt;
      if (p.noInputTimer > 0.6) {
        const curFwd = this.getRiderForward(p);
        const horizFwd = new THREE.Vector3(curFwd.x, 0, curFwd.z);
        if (horizFwd.lengthSq() < 1e-4) {
          // If stopped pointing straight up/down, derive horizontal heading from localUp
          const curUp = this.getRiderUp(p);
          const sign = curFwd.y >= 0 ? -1 : 1;
          horizFwd.set(curUp.x * sign, 0, curUp.z * sign);
        }
        if (horizFwd.lengthSq() > 1e-4) {
          this.setQuaternionFromForward(this.tmpTargetQuat, horizFwd);
          p.quaternion.slerp(this.tmpTargetQuat, Math.min(1, dt * 2.4)).normalize();
        }
      }
    }

    const safeDt = Math.max(0.001, dt);
    const rawAngSpeed = (Math.abs(yawDelta) + Math.abs(pitchDelta) * 0.7) / safeDt;
    p.angularSpeed = THREE.MathUtils.lerp(p.angularSpeed ?? 0, rawAngSpeed, Math.min(1, dt * 10));
    const targetRoll = -input.moveX * (0.52 + (agiTurnMult - 0.88) * 0.35);
    p.roll = THREE.MathUtils.lerp(p.roll, targetRoll, Math.min(1, dt * agiBankLerp));

    // Brief near-miss lightning air turbulence wobble
    if (p.turbulenceTimer && p.turbulenceTimer > 0) {
      p.turbulenceTimer = Math.max(0, p.turbulenceTimer - dt);
      p.roll += Math.sin(this.elapsed * 38) * (p.turbulenceRoll ?? 0.5) * (p.turbulenceTimer / 0.48) * 0.25;
    }

    // Flight velocity direction directly from broom's local forward vector: (0, 0, -1).applyQuaternion(broom.quaternion)
    const fwd = this.getRiderForward(p);

    // PHY-linked stamina consumption & recovery + weather modifiers (Storm: +25% drain; Snow: -30% recovery)
    const phyStat = p.stats?.phy ?? 85;
    const phyNorm = THREE.MathUtils.clamp((phyStat - 70) / 29, 0, 1);
    const phyDrainMult = 1.18 - phyNorm * 0.36;  // High PHY drains slower (0.82x at 99 PHY)
    const phyRecovMult = 0.82 + phyNorm * 0.42;  // High PHY recovers faster (1.24x at 99 PHY)
    const drainMult = (1.0 + 0.25 * this.stormWeight) * phyDrainMult;
    const recovMult = (1.0 - 0.30 * this.snowWeight) * phyRecovMult;

    // Exhausted hysteresis: once depleted, cannot sprint until stamina recovers to 18%
    if (p.stamina <= 0.5) {
      p.staminaExhausted = true;
    } else if (p.staminaExhausted && p.stamina >= p.staminaMax * 0.18) {
      p.staminaExhausted = false;
    }

    const curSpeed = p.velocity.length();
    const pitchRate = Math.abs(pitchDelta) / safeDt;
    // Sustained high-speed climbs & tight vertical loops also consume stamina
    const climbDrain = !p.hovering && fwd.y > 0.34 && curSpeed > 18 ? (fwd.y - 0.34) * 14.0 : 0;
    const loopDrain = !p.hovering && pitchRate > 1.15 && curSpeed > 16 ? (pitchRate - 1.15) * 7.5 : 0;
    const maneuverDrain = climbDrain + loopDrain;

    p.sprinting = input.sprinting && !p.staminaExhausted && p.stamina > 1.5 && !p.hovering;
    if (p.sprinting) {
      p.stamina = Math.max(0, p.stamina - (broom.sprintDrain + maneuverDrain) * drainMult * dt);
      if (p.stamina <= 0.5) {
        p.staminaExhausted = true;
        this.cb.onTacticalText('😮‍💨 體力見紅！放開衝刺回氣或傳球給隊友輪流推進！');
      }
    } else if (maneuverDrain > 0.5) {
      p.stamina = Math.max(0, p.stamina - maneuverDrain * drainMult * 0.65 * dt);
      if (p.stamina <= 0.5) p.staminaExhausted = true;
    } else {
      // Smooth recovery when cruising, hovering, or off-ball
      const stateBonus = p.hovering ? 1.25 : !this.playerHasBall ? 1.18 : 1.0;
      p.stamina = Math.min(p.staminaMax, p.stamina + broom.staminaRecovery * recovMult * stateBonus * dt);
    }

    const staminaRatio = p.stamina / Math.max(1, p.staminaMax);
    if (p.hovering) {
      p.velocity.multiplyScalar(Math.max(0, 1 - 6.5 * dt));
    } else {
      let targetSpeed = broom.maxSpeed * pacSpeedMult * (p.sprinting ? broom.sprintBonus + pacSprintBonus : 1.0);
      // Low-stamina / red fatigue slightly reduces top cruise speed (encouraging passing to teammates)
      if (p.staminaExhausted || staminaRatio < 0.25) {
        const fatigueScale = 0.86 + (Math.min(0.25, staminaRatio) / 0.25) * 0.14;
        targetSpeed *= fatigueScale;
      }
      if (this.chargingShot && this.shotType === 'power') {
        targetSpeed *= 0.58; // Slight slowdown during Power Shot charge (vulnerable to tackle!)
      }
      // High-altitude dive gravity acceleration (computed from forward.y, zero Euler!)
      if (fwd.y < -0.18 && p.position.y > 26) {
        const diveFactor = Math.abs(fwd.y) * Math.min(1.5, p.position.y / 60);
        targetSpeed += broom.diveBoost * diveFactor;
      }
      const desiredVel = fwd.clone().multiplyScalar(targetSpeed);
      p.velocity.lerp(desiredVel, Math.min(1, dt * pacAccelLerp));
    }

    p.position.addScaledVector(p.velocity, dt);
    this.enforceBarrier(p, true);
  }

  private stepAIRider(dt: number, r: RiderEntity): void {
    // Off-ball / AI riders steadily recover stamina (especially teammates you passed away from)
    const broom = BROOMS[this.config.broom];
    const aiPhyNorm = THREE.MathUtils.clamp(((r.stats?.phy ?? 85) - 70) / 29, 0, 1);
    const aiRecovMult = (1.0 - 0.30 * this.snowWeight) * (0.82 + aiPhyNorm * 0.42);
    const offBallBonus = this.ballCarrierId !== r.id ? 1.28 : 0.72;
    const coachRecov = r.team === 'home' ? 1 + (getCoachById(this.config.clubManager?.activeCoachId)?.staminaRecoveryBonus ?? 0) : 1;
    r.stamina = Math.min(r.staminaMax, r.stamina + broom.staminaRecovery * aiRecovMult * offBallBonus * coachRecov * dt);
    if (r.staminaExhausted && r.stamina >= r.staminaMax * 0.18) {
      r.staminaExhausted = false;
    }

    if (r.stunTimer > 0) {
      r.stunTimer -= dt;
      r.velocity.multiplyScalar(Math.max(0, 1 - 2.5 * dt));
      r.position.addScaledVector(r.velocity, dt);
      this.enforceBarrier(r, false);
      return;
    }

    const diffSpeed = this.config.difficulty === 'novice' ? 0.76 : this.config.difficulty === 'varsity' ? 0.94 : 1.12;
    const teamId = r.team === 'home' ? this.getHomeTeamId() : this.getAwayTeamId();
    const baseTactics = getTeamTactics(teamId);
    const tactics = r.team === 'home' ? applyClubTacticsToAI(baseTactics, this.config.clubManager) : baseTactics;
    let baseSpeed =
      (r.role === 'starhunter'
        ? 33 * tactics.seekerAgility
        : r.role === 'guardian'
          ? 33.5
          : 28 * tactics.speedMod) * diffSpeed;
    r.aiDecisionTimer -= dt;

    if (r.role === 'guardian') {
      // Patrol in front of own 3 enlarged hoops (z = ±(GOAL_Z - 8))
      const guardZ = r.team === 'home' ? GOAL_Z - 8 : -(GOAL_Z - 8);
      if (this.finesseActive && !this.ballCarrierId && this.finesseTargetTeam === r.team) {
        const u = this.finesseElapsed / Math.max(0.25, this.finesseFlightTime);
        if (u < 0.56) {
          // Phase 1: Baited by the ball's deceptive INITIAL launch vector!
          // Project the initial straight launch ray onto the guardian's goal plane
          const dz = guardZ - this.finesseInitialLaunchPos.z;
          const dirZ = Math.abs(this.finesseInitialLaunchDir.z) > 0.08 ? this.finesseInitialLaunchDir.z : (r.team === 'away' ? -1 : 1);
          const tHit = THREE.MathUtils.clamp(dz / dirZ, 8, 220);
          const baitX = THREE.MathUtils.clamp(
            this.finesseInitialLaunchPos.x + this.finesseInitialLaunchDir.x * tHit,
            -(HOOP_SPACING_X + 14),
            HOOP_SPACING_X + 14
          );
          const baitY = THREE.MathUtils.clamp(
            this.finesseInitialLaunchPos.y + this.finesseInitialLaunchDir.y * tHit,
            7.5,
            27.5
          );
          r.aiTarget.set(baitX, baitY, guardZ);
          baseSpeed *= 1.18; // Commits decisively to the false initial heading
          r.aiFeintedTimer = Math.max(r.aiFeintedTimer, 0.55);
          this.finesseKeeperBaited = true;

          // Exaggerated weight-shift lean toward the bait direction
          const leanX = THREE.MathUtils.clamp((baitX - r.position.x) * 0.085, -0.78, 0.78);
          r.roll = THREE.MathUtils.lerp(r.roll, r.team === 'away' ? leanX : -leanX, Math.min(1, dt * 9.5));
        } else if (u <= 1.28) {
          // Phase 2: Late realization as the Magnus curve whips sharply near goal -> desperate opposite dive!
          const panicX = THREE.MathUtils.clamp(this.ballPos.x, -(HOOP_SPACING_X + 10), HOOP_SPACING_X + 10);
          const panicY = THREE.MathUtils.clamp(this.ballPos.y, 9.0, 25.5);
          r.aiTarget.set(panicX, panicY, guardZ);
          baseSpeed *= 1.38; // Frantic late scramble in reverse direction
          const diveRoll = THREE.MathUtils.clamp((panicX - r.position.x) * 0.11, -1.05, 1.05);
          r.roll = THREE.MathUtils.lerp(r.roll, r.team === 'away' ? diveRoll : -diveRoll, Math.min(1, dt * 13.0));
        } else {
          const trackX = THREE.MathUtils.clamp(this.ballPos.x * 0.80, -(HOOP_SPACING_X + 6.5), HOOP_SPACING_X + 6.5);
          const trackY = THREE.MathUtils.clamp(this.ballPos.y, 9.5, 24.5);
          r.aiTarget.set(trackX, trackY, guardZ);
        }
      } else {
        const trackX = THREE.MathUtils.clamp(this.ballPos.x * 0.80, -(HOOP_SPACING_X + 6.5), HOOP_SPACING_X + 6.5);
        const trackY = THREE.MathUtils.clamp(this.ballPos.y, 9.5, 24.5);
        r.aiTarget.set(trackX, trackY, guardZ);
      }
    } else if (r.role === 'starhunter') {
      const phase = this.matchPhase;
      // Phase 1 (0:00-3:30) or sprite hidden/caught: patrol high altitude without chasing
      if (phase === 1 || this.sprite.caught || !this.sprite.visible) {
        const ang = this.elapsed * 0.45 + (r.team === 'home' ? 0 : Math.PI);
        r.aiTarget.set(Math.cos(ang) * (ARENA_RX * 0.56), 62 + Math.sin(ang * 2) * 16, Math.sin(ang) * (ARENA_RZ * 0.54));
      } else if (phase === 2) {
        // Phase 2 (3:30-5:30): Early Appearance & Tug-of-War — chase at moderate speed, very low AI catch rate
        baseSpeed *= 0.92;
        const distSprite = r.position.distanceTo(this.sprite.position);
        r.aiTarget.copy(this.sprite.position);
        if (distSprite < 2.6 * tactics.seekerAgility && !this.sprite.caught && this.aiSpriteCatchCooldown <= 0) {
          this.aiSpriteCatchCooldown = 1.8;
          // Keep opponent AI capture success rate extremely low (~3%) so matches don't end prematurely
          if (Math.random() < 0.03 * tactics.seekerAgility) {
            this.onSpriteCaught(r.team);
            return;
          } else {
            // Sprite slips away in an evasive burst!
            const awayDir = this.sprite.position.clone().sub(r.position).normalize();
            this.sprite.velocity.copy(awayDir.multiplyScalar(52));
            this.pickSpriteWaypoint(52, 92);
          }
        }
      } else {
        // Phase 3 (5:30-7:00+): Climax Chase — aggressive AI pursuit & escalating catch rate
        const climaxT = THREE.MathUtils.clamp((this.matchElapsed - MatchSimulation.PHASE3_START) / 90, 0, 1);
        baseSpeed *= 1.18 + climaxT * 0.28;
        const distSprite = r.position.distanceTo(this.sprite.position);
        r.aiTarget.copy(this.sprite.position);
        const aiCatchDist = (3.6 + climaxT * 1.4) * Math.min(1.22, tactics.seekerAgility);
        if (distSprite < aiCatchDist && !this.sprite.caught && this.aiSpriteCatchCooldown <= 0) {
          this.aiSpriteCatchCooldown = 1.2;
          const aiCatchChance = (0.14 + climaxT * 0.54) * tactics.seekerAgility;
          if (Math.random() < aiCatchChance) {
            this.onSpriteCaught(r.team);
            return;
          } else {
            const awayDir = this.sprite.position.clone().sub(r.position).normalize();
            this.sprite.velocity.copy(awayDir.multiplyScalar(28 - climaxT * 10));
          }
        }
      }
    } else {
      // Striker AI
      const attackZ = r.team === 'home' ? -GOAL_Z : GOAL_Z;
      if (this.passActive && this.passTargetId === r.id && this.ballCarrierId === null) {
        // Active Pass Receiver: sprint straight into the predicted glowing landing circle!
        r.aiTarget.copy(this.passLandingPos);
        baseSpeed *= 1.3;
      } else if (this.ballCarrierId === r.id) {
        // Fly toward enemy hoops; teams with high passFreq (e.g. Ireland) execute fast-break passes
        r.aiTarget.set((r.index - 2) * 28, 17, attackZ * 0.74);
        const distToGoal = Math.abs(r.position.z - attackZ);
        const shotRange = 64 + tactics.powerShotFreq * 22; // Power-shot teams shoot from farther out
        if (this.screen === 'playing' && distToGoal > 56 && distToGoal < 140 && r.aiDecisionTimer <= 0 && Math.random() < tactics.passFreq * 0.45) {
          const forwardMate = this.riders.find(
            (m) =>
              m.team === r.team &&
              m.role === 'striker' &&
              m.id !== r.id &&
              Math.abs(m.position.z - attackZ) + 12 < distToGoal
          );
          if (forwardMate) {
            r.aiDecisionTimer = 1.45;
            this.lastShooterId = r.id;
            this.ballCarrierId = null;
            this.ballPickupLock = 0.25;
            const lead = forwardMate.position.clone().addScaledVector(forwardMate.velocity, 0.35);
            this.ballVel.copy(lead.sub(this.ballPos).normalize().multiplyScalar(58 * diffSpeed * tactics.speedMod));
            this.ballCurve = 0;
            this.clearFinesseState(false);
            this.audio.playPassRelease('bullet');
          }
        } else if (this.screen === 'playing' && distToGoal < shotRange && r.aiDecisionTimer <= 0) {
          r.aiDecisionTimer = 1.6;
          const enemyHoops = this.stadium.hoops.filter((h) => h.team !== r.team);
          const pick = enemyHoops[Math.floor(Math.random() * enemyHoops.length)];
          if (pick) {
            this.lastShooterId = r.id;
            this.ballCarrierId = null;
            this.ballPickupLock = 0.45;
            const aim = pick.ringCenter.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3.0, (Math.random() - 0.5) * 2.0, 0));
            const roll = Math.random();
            if (roll < tactics.powerShotFreq) {
              // Power Shot tendency (e.g. Bulgaria, USA)
              this.ballVel.copy(aim.sub(this.ballPos).normalize().multiplyScalar(78 * diffSpeed));
              this.ballCurve = 0;
              this.clearFinesseState(false);
              this.lastShotType = 'power';
              this.powerShotActive = true;
              this.audio.playShotRelease(true);
            } else if (roll < tactics.powerShotFreq + tactics.finesseShotFreq) {
              // Finesse Curve Shot tendency (e.g. France, Japan)
              this.ballVel.copy(aim.sub(this.ballPos).normalize().multiplyScalar(60 * diffSpeed));
              this.ballCurve = (Math.random() < 0.5 ? -1 : 1) * 0.58;
              this.clearFinesseState(false);
              this.lastShotType = 'finesse';
              this.audio.playShotRelease('finesse');
            } else {
              this.ballVel.copy(aim.sub(this.ballPos).normalize().multiplyScalar(62 * diffSpeed));
              this.ballCurve = 0;
              this.clearFinesseState(false);
              this.lastShotType = 'normal';
              this.audio.playShotRelease(false);
            }
          }
        }
      } else if (this.ballCarrierId === null) {
        // Chase loose ball
        r.aiTarget.copy(this.ballPos);
      } else {
        const carrier = this.riders.find((x) => x.id === this.ballCarrierId);
        if (carrier && carrier.team === r.team) {
          // 2 Active Ally Chasers: always split cleanly into Left & Right attacking lanes ahead of the carrier
          const supportMates = this.riders
            .filter((m) => m.team === r.team && m.role === 'striker' && m.id !== carrier.id)
            .sort((a, b) => a.index - b.index);
          const slotIdx = Math.max(0, supportMates.findIndex((m) => m.id === r.id));
          const sideSign = slotIdx % 2 === 0 ? -1 : 1;
          const weaveX = Math.sin(this.elapsed * 1.05 + r.index * 2.3) * 7.5;
          const weaveZ = Math.cos(this.elapsed * 0.85 + r.index * 1.7) * 6.5;
          const targetX = THREE.MathUtils.clamp(
            carrier.position.x * 0.35 + sideSign * 38 + weaveX,
            -(ARENA_RX * 0.68),
            ARENA_RX * 0.68
          );
          const forwardPush = r.team === 'home' ? -46 : 46;
          const rawZ = carrier.position.z + forwardPush + weaveZ;
          const minZ = -(GOAL_Z - 36);
          const maxZ = GOAL_Z - 36;
          const targetZ = THREE.MathUtils.clamp(rawZ, minZ, maxZ);
          const targetY = THREE.MathUtils.clamp(
            carrier.position.y + (slotIdx % 2 === 0 ? 1.5 : 4.0) + Math.sin(this.elapsed * 1.3 + r.index) * 2.2,
            13,
            34
          );
          r.aiTarget.set(targetX, targetY, targetZ);
          baseSpeed = Math.max(baseSpeed * 1.18, carrier.velocity.length() * 1.08);

          // Separation push so ally Strikers never overlap with each other or the ball carrier
          for (const other of this.riders) {
            if (other.id === r.id || other.team !== r.team || other.role !== 'striker') continue;
            const sep = r.position.clone().sub(other.position);
            const sepDist = sep.length();
            if (sepDist > 0.01 && sepDist < 22) {
              r.aiTarget.addScaledVector(sep.normalize(), (22 - sepDist) * 1.15);
            }
          }
        } else if (carrier) {
          // Defend / pursue ball carrier
          r.aiTarget.copy(carrier.position);
          // Occasional AI tackle scaled by team's tackleAggression (e.g. Bulgaria physicality)
          const effectiveTackleDist = 4.5 * Math.min(1.25, tactics.tackleAggression) * (carrier.skillHitboxScale || 1.0);
          if (r.team === 'away' && r.position.distanceTo(carrier.position) < effectiveTackleDist && r.aiDecisionTimer <= 0) {
            r.aiDecisionTimer = Math.max(1.35, 2.4 / tactics.tackleAggression);
            if (carrier.skillInvulnTimer > 0 || carrier.dodgeTimer > 0) {
              // Missed tackle against an active skill move -> defender overshoots!
              r.aiFeintedTimer = 0.95;
              if (carrier.id === this.activeRider.id) {
                this.onSkillMoveSuccess(carrier, 'defender', carrier.skillMove);
              }
            } else {
              // High PHY + Broom collision resistance (e.g. Aegis X2) gives strong ball protection against aerial tackles!
              const carrierPhy = carrier.stats?.phy ?? 84;
              const broomResist = carrier.team === 'home' ? (broom.collisionResist ?? 0) : 0;
              const shieldChance = THREE.MathUtils.clamp((carrierPhy - 82) / 24 + broomResist * 0.55, 0, 0.72);
              if (carrier.id === this.activeRider.id && !(this.chargingShot && this.shotType === 'power') && Math.random() < shieldChance) {
                // Shrugged off the tackle cleanly!
                const pushAway = r.position.clone().sub(carrier.position).normalize();
                r.velocity.addScaledVector(pushAway, 18);
                r.stunTimer = 0.55;
                this.audio.playImpact(false);
                this.cameraShake = Math.max(this.cameraShake, 0.25);
                this.cb.onTacticalText('🛡️ 強悍體格硬扛撞搶！穩穩護住魔球！');
              } else {
                if (carrier.id === this.activeRider.id && this.chargingShot) {
                  this.chargingShot = false;
                  this.shotCharge = 0;
                  this.cb.onTacticalText('蓄力射門被對手撞斷！');
                }
                carrier.stunTimer = 0.8 * (1 - broomResist * 0.42);
                this.ballCarrierId = r.id;
                this.ballPickupLock = 0.5;
                this.audio.playImpact(false);
              }
            }
          }
        }
      }
    }

    const toTarget = r.aiTarget.clone().sub(r.position);
    const dist = toTarget.length();
    const isGuardianFinesseReacting =
      r.role === 'guardian' && this.finesseActive && !this.ballCarrierId && this.finesseTargetTeam === r.team;
    if (dist > 0.5) {
      const dir = toTarget.normalize();
      const desiredVel = dir.clone().multiplyScalar(Math.min(baseSpeed, dist * 3.0));
      r.velocity.lerp(desiredVel, Math.min(1, dt * (isGuardianFinesseReacting ? 5.6 : 3.5)));
      if (isGuardianFinesseReacting) {
        // Keep guardian facing the incoming shot so their lateral weight-shift & late reverse dive read clearly!
        const faceBall = this.ballPos.clone().sub(r.position);
        if (faceBall.lengthSq() > 0.1) {
          this.setQuaternionFromForward(this.tmpTargetQuat, faceBall);
          r.quaternion.slerp(this.tmpTargetQuat, Math.min(1, dt * 6.5)).normalize();
        }
      } else {
        this.setQuaternionFromForward(this.tmpTargetQuat, dir);
        r.quaternion.slerp(this.tmpTargetQuat, Math.min(1, dt * 4.5)).normalize();
        r.roll = THREE.MathUtils.lerp(r.roll, 0, Math.min(1, dt * 4.0));
      }
    } else if (!isGuardianFinesseReacting) {
      r.roll = THREE.MathUtils.lerp(r.roll, 0, Math.min(1, dt * 4.0));
    }
    if (r.aiFeintedTimer > 0) {
      r.aiFeintedTimer = Math.max(0, r.aiFeintedTimer - dt);
    }
    r.position.addScaledVector(r.velocity, dt);
    this.enforceBarrier(r, false);
  }

  private stepScoringBall(dt: number): void {
    if (this.ballCarrierId) {
      const carrier = this.riders.find((r) => r.id === this.ballCarrierId);
      if (carrier) {
        if (this.finesseActive) this.clearFinesseState(false);
        if (this.ballHaloMat) {
          this.ballHaloMat.color.setHex(0xff5266);
          this.ballHaloMat.opacity = 0.28;
        }
        const fwd = this.getRiderForward(carrier);
        const up = this.getRiderUp(carrier);
        const right = this.getRiderRight(carrier);
        const inBallTossSkill =
          carrier.skillTimer > 0 &&
          carrier.skillDuration > 0 &&
          (carrier.skillMove === 'rainbow_flick' ||
            carrier.skillMove === 'heel_to_heel' ||
            carrier.skillMove === 'lane_change' ||
            carrier.skillMove === 'fake_shot');

        if (!inBallTossSkill && carrier.rig?.ballHoldAnchor) {
          carrier.mesh.updateMatrixWorld(true);
          carrier.rig.ballHoldAnchor.getWorldPosition(this.ballPos);
        } else {
          this.ballPos.copy(carrier.position).addScaledVector(fwd, 1.45);
          this.ballPos.y -= 0.15;
          if (carrier.skillTimer > 0 && carrier.skillDuration > 0) {
            const u = THREE.MathUtils.clamp(1 - carrier.skillTimer / carrier.skillDuration, 0, 1);
            const arc = Math.sin(u * Math.PI);
            if (carrier.skillMove === 'rainbow_flick') {
              // Flick ball from behind high over the defender's head and re-catch in front
              this.ballPos.addScaledVector(up, arc * 5.2);
              this.ballPos.addScaledVector(fwd, THREE.MathUtils.lerp(-2.2, 2.0, u));
            } else if (carrier.skillMove === 'heel_to_heel') {
              // Tap ball forward into open space while sprinting to catch up
              this.ballPos.addScaledVector(fwd, arc * 4.4);
              this.ballPos.addScaledVector(up, arc * 0.65);
            } else if (carrier.skillMove === 'lane_change') {
              // Quick hand-to-hand lateral ball switch
              this.ballPos.addScaledVector(right, Math.sin(u * Math.PI * 2) * 1.15 * carrier.skillDir);
            } else if (carrier.skillMove === 'fake_shot' && u < 0.42) {
              // Raised arm power-shot windup
              this.ballPos.addScaledVector(up, Math.sin((u / 0.42) * Math.PI * 0.5) * 1.1);
            }
          }
        }
        this.ballMesh.position.copy(this.ballPos);
        this.ballMesh.visible = true;
        return;
      }
    }

    this.ballMesh.visible = true;
    const prevZ = this.ballPos.z;

    // 3D Multi-Directional Magnus Curve physics (Finesse Shots & Quarterback Lob / Box Curved Passes!)
    if (this.finesseActive) {
      const T = Math.max(0.25, this.finesseFlightTime);
      const uMid = Math.min(1.0, (this.finesseElapsed + dt * 0.5) / T);
      // Fade Magnus smoothly after passing the target plane so missed balls settle naturally
      const postFade =
        this.finesseElapsed <= T
          ? 1.0
          : Math.max(0, 1 - (this.finesseElapsed - T) / 0.45);
      const weight = (0.4 + 1.2 * uMid) * postFade;
      if (weight > 0.001) {
        this.ballVel.addScaledVector(this.finesseMagnusAccel, weight * dt);
      }
      this.finesseElapsed += dt;
      if (this.finesseElapsed > T + 0.55) {
        this.clearFinesseState(false);
      }
      if (this.ballHaloMat) {
        this.ballHaloMat.color.setHex(0x2ef6ff);
        this.ballHaloMat.opacity = 0.52;
      }
    } else if (this.passActive) {
      const T = Math.max(0.2, this.passFlightTime);
      if (this.passCurveActive && this.passMagnusAccel.lengthSq() > 0.01) {
        const uMid = Math.min(1.0, (this.passElapsed + dt * 0.5) / T);
        const postFade =
          this.passElapsed <= T
            ? 1.0
            : Math.max(0, 1 - (this.passElapsed - T) / 0.35);
        const weight = (0.4 + 1.2 * uMid) * postFade;
        if (weight > 0.001) {
          this.ballVel.addScaledVector(this.passMagnusAccel, weight * dt);
        }
      }
      // Magnetic catch homing as the pass nears the intended teammate's hands
      if (this.passTargetId && this.passElapsed > 0.08) {
        const targetRider = this.riders.find((r) => r.id === this.passTargetId);
        if (targetRider && targetRider.stunTimer <= 0) {
          const tFwd = this.getRiderForward(targetRider);
          const handPos = targetRider.position.clone().addScaledVector(tFwd, 1.35);
          const toHand = handPos.sub(this.ballPos);
          const dHand = toHand.length();
          const nearArrival = this.passElapsed >= T * 0.68;
          if (dHand < 11.5 || (nearArrival && dHand < 20)) {
            const pullSpeed = Math.max(this.ballVel.length(), 62);
            const desiredVel = toHand.normalize().multiplyScalar(pullSpeed);
            const pullLerp = dHand < 7.0 ? Math.min(1, dt * 16) : Math.min(1, dt * 7.5);
            this.ballVel.lerp(desiredVel, pullLerp);
          }
        }
      }
      this.passElapsed += dt;
      if (this.passElapsed > T + 0.85) {
        this.passActive = false;
        this.passCurveActive = false;
        this.curveFx.stopTrail();
      }
      if (this.ballHaloMat) {
        if (this.passType === 'curve') {
          this.ballHaloMat.color.setHex(0x36f5ff);
          this.ballHaloMat.opacity = 0.56;
        } else if (this.passType === 'lob') {
          this.ballHaloMat.color.setHex(0xffdf66);
          this.ballHaloMat.opacity = 0.48;
        } else {
          this.ballHaloMat.color.setHex(0x52f2ff);
          this.ballHaloMat.opacity = 0.44;
        }
      }
    } else {
      if (Math.abs(this.ballCurve) > 0.1) {
        this.ballVel.x += this.ballCurve * dt;
      }
      if (this.ballHaloMat) {
        if (this.powerShotActive) {
          this.ballHaloMat.color.setHex(0xff9a1f);
          this.ballHaloMat.opacity = 0.68;
        } else {
          this.ballHaloMat.color.setHex(0xff5266);
          this.ballHaloMat.opacity = 0.28;
        }
      }
    }

    const prevX = this.ballPos.x;
    const prevY = this.ballPos.y;
    this.ballVel.y -= 6.5 * dt; // Gentle magical gravity
    this.ballPos.addScaledVector(this.ballVel, dt);

    // Floor bounce
    if (this.ballPos.y < 1.2) {
      this.ballPos.y = 1.2;
      this.ballVel.y = Math.abs(this.ballVel.y) * 0.65;
      if (this.finesseActive || this.powerShotActive || this.passActive) this.clearFinesseState(false);
    }

    // Keep ball inside dome
    const norm = Math.hypot(this.ballPos.x / DOME_RX, this.ballPos.z / DOME_RZ);
    if (norm > 0.96) {
      this.ballPos.x /= norm * 1.04;
      this.ballPos.z /= norm * 1.04;
      this.ballVel.x *= -0.7;
      this.ballVel.z *= -0.7;
      if (this.finesseActive || this.powerShotActive || this.passActive) this.clearFinesseState(false);
    }

    // Check Guardian block: high-speed / Power / edge shots are parried back into play for live rebounds!
    for (const g of this.riders) {
      const saveRadius =
        this.passActive && this.passType === 'curve'
          ? 2.3
          : this.finesseActive && this.finesseKeeperBaited && g.aiFeintedTimer > 0
            ? 3.25
            : 4.65;
      const distG = g.position.distanceTo(this.ballPos);
      if (g.role === 'guardian' && distG < saveRadius && this.ballPickupLock <= 0) {
        const bSpeed = this.ballVel.length();
        const isParryRebound = this.powerShotActive || this.finesseActive || bSpeed > 72 || distG > 2.35;
        this.clearFinesseState(false);
        if (isParryRebound) {
          // Single-hand parry rebound back into the attacking box — play continues live!
          const fieldDirZ = g.team === 'away' ? 1 : -1;
          const lateralKick = (this.ballPos.x - g.position.x) * 4.5 + (Math.random() - 0.5) * 16;
          this.ballCarrierId = null;
          this.ballPickupLock = 0.28;
          this.ballVel.set(
            lateralKick,
            Math.max(6, Math.abs(this.ballVel.y) * 0.45 + 7),
            fieldDirZ * Math.max(22, Math.min(44, bSpeed * 0.36))
          );
          this.reboundCount += 1;
          this.cameraShake = Math.max(this.cameraShake, 0.36);
          this.audio.playImpact(true);
          this.cb.onTacticalText('🧤 守門員單手神撲拍出！門前補射良機！');
          this.audio.commentate('守門員單手飛身把球撲出！魔球彈回場內，雙方前鋒衝搶補射！', 'Parried away by the Guardian! Live rebound right in front of the hoops!', false);
        } else {
          this.ballCarrierId = g.id;
          this.ballPickupLock = 0.5;
          this.audio.playImpact(false);
          this.audio.commentate('守門員穩穩將球沒收！成功化解危機！', 'Clean catch by the Guardian!', false);
        }
        return;
      }
    }

    // Check Hoop Goal / Realistic Rim Rebound / Electrified Ring (exact interpolated plane crossing!)
    for (const h of this.stadium.hoops) {
      const hz = h.ringCenter.z;
      const crossed = (prevZ < hz && this.ballPos.z >= hz) || (prevZ > hz && this.ballPos.z <= hz);
      if (crossed) {
        const dzStep = this.ballPos.z - prevZ;
        const tCross = Math.abs(dzStep) > 1e-5 ? THREE.MathUtils.clamp((hz - prevZ) / dzStep, 0, 1) : 1;
        const hitX = prevX + (this.ballPos.x - prevX) * tCross;
        const hitY = prevY + (this.ballPos.y - prevY) * tCross;
        const dRing = Math.hypot(hitX - h.ringCenter.x, hitY - h.ringCenter.y);
        // Synchronized to enlarged golden hoop: inner opening = ringRadius - 0.18, outer rim collider = ringRadius + 1.15
        if (dRing < h.ringRadius - 0.18) {
          if (h.electrified) {
            // Electrified conductive ring zaps and bounces the ball back!
            this.ballVel.z = -Math.sign(this.ballVel.z || -1) * Math.max(24, Math.abs(this.ballVel.z) * 0.72);
            this.ballVel.y += 8;
            this.reboundCount += 1;
            this.ballPickupLock = 0.24;
            this.clearFinesseState(false);
            this.audio.playHoopClang();
            this.audio.commentate('魔球擊中雷擊導電圓環！電流將球震飛回場內！', 'Zapped back into play by the electrified conductive hoop!', false);
          } else {
            const scoringTeam = h.team === 'away' ? 'home' : 'away';
            this.clearFinesseState(false);
            this.awardGoal(scoringTeam, h.ringCenter);
            return;
          }
        } else if (dRing < h.ringRadius + 1.15) {
          // Realistic Metallic Hoop Rim Rebound — bounces back into play for chasers to fight for!
          const fieldDirZ = h.team === 'away' ? 1 : -1;
          const outX = hitX - h.ringCenter.x;
          const outY = hitY - h.ringCenter.y;
          const outLen = Math.max(0.1, Math.hypot(outX, outY));
          this.ballPos.set(hitX, hitY, hz + fieldDirZ * 0.9);
          this.ballVel.set(
            (outX / outLen) * 16 + this.ballVel.x * 0.25,
            Math.max(5.5, (outY / outLen) * 10 + 5.5),
            fieldDirZ * Math.max(20, Math.min(46, Math.abs(this.ballVel.z) * 0.56))
          );
          this.ballPickupLock = 0.22;
          this.reboundCount += 1;
          this.clearFinesseState(false);
          this.cameraShake = Math.max(this.cameraShake, 0.32);
          this.audio.playHoopClang();
          this.cb.onTacticalText('💥 噹！中框反彈！雙方前鋒衝搶補射！');
          this.audio.commentate('噹！魔球砸在金色球門外框上彈回場內！快搶二次補射！', 'CLANG off the golden rim! Live rebound back into the arena!', false);
        }
      }
    }

    // Check Rider pickup (generous magnetic in-stride catch for intended receiver, tighter intercept on curved box passes)
    if (this.ballPickupLock <= 0) {
      for (const r of this.riders) {
        if (r.role === 'starhunter' || r.stunTimer > 0) continue;
        // Avoid passer accidentally re-catching their own pass during the initial throw window
        if (this.passActive && r.id === this.lastShooterId && this.passElapsed < 0.35) continue;
        const isIntendedReceiver = this.passActive && r.id === this.passTargetId;
        const isOppVsCurvedPass = this.passActive && this.passType === 'curve' && r.team === 'away';
        const catchRadius = isIntendedReceiver
          ? (this.passElapsed >= this.passFlightTime * 0.9 ? 8.5 : 6.0)
          : isOppVsCurvedPass
            ? 2.1
            : 3.6;
        if (r.position.distanceTo(this.ballPos) < catchRadius) {
          const wasPass = this.passActive;
          const prevActiveId = this.activeRider?.id;
          this.ballCarrierId = r.id;
          this.ballCurve = 0;
          this.clearFinesseState(false);
          this.passLandingTimer = 0;
          if (wasPass || isIntendedReceiver) {
            r.catchAnimTimer = 0.34;
            this.audio.playPassCatch();
          }
          if (r.team === 'home') {
            const newIdx = this.riders.indexOf(r);
            if (newIdx >= 0 && newIdx !== this.activeRiderIndex) {
              this.activeRiderIndex = newIdx;
              this.cameraSwitchTimer = 0.65;
            }
            if (wasPass && (isIntendedReceiver || r.id !== prevActiveId)) {
              this.cb.onTacticalText(`✨ 精準接球！${r.label} 順勢接應推進！`);
              this.audio.commentate(
                `精準接球！${r.label} 在空中穩穩接住魔球！`,
                `Clean mid-air catch! Possession flows seamlessly!`,
                false
              );
            }
          }
          break;
        }
      }
    }

    this.ballMesh.position.copy(this.ballPos);
    if (this.finesseActive) {
      // High-speed physical Magnus spin around the true spin axis!
      this.ballMesh.rotateOnWorldAxis(this.finesseSpinAxis, dt * this.finesseSpinSpeed);
    } else if (this.passActive && this.ballVel.lengthSq() > 1) {
      // Tight Quarterback spiral spin around the ball's flight velocity axis!
      const velAxis = this.tmpVecA.copy(this.ballVel).normalize();
      this.ballMesh.rotateOnWorldAxis(velAxis, dt * 36);
    } else {
      this.ballMesh.rotation.x += dt * 6;
      this.ballMesh.rotation.y += dt * 4;
    }
  }

  private stepIronThorns(dt: number): void {
    let closestToPlayer = Infinity;
    const p = this.activeRider;
    const diffMult = this.config.difficulty === 'novice' ? 0.78 : this.config.difficulty === 'varsity' ? 0.96 : 1.15;

    for (const thorn of this.ironThorns) {
      thorn.retargetTimer -= dt;
      if (thorn.retargetTimer <= 0 || !thorn.targetId) {
        thorn.retargetTimer = 4.5 + Math.random() * 3.5;
        // Prefer targeting active player or ball carrier
        const pool = this.riders.filter((r) => r.role !== 'guardian');
        const pick = Math.random() < 0.45 ? p : pool[Math.floor(Math.random() * pool.length)];
        thorn.targetId = pick ? pick.id : null;
      }
      const target = this.riders.find((r) => r.id === thorn.targetId) || p;
      const toT = target.position.clone().sub(thorn.position);
      const dist = toT.length();
      const desired = toT.normalize().multiplyScalar(29 * diffMult);
      thorn.velocity.lerp(desired, Math.min(1, dt * 2.2));
      thorn.position.addScaledVector(thorn.velocity, dt);
      thorn.mesh.position.copy(thorn.position);
      thorn.mesh.rotation.x += dt * 7;
      thorn.mesh.rotation.y += dt * 9;

      const distPlayer = thorn.position.distanceTo(p.position);
      if (distPlayer < closestToPlayer) closestToPlayer = distPlayer;

      // Hit / Skill-Dodge check (scales hitbox by skillHitboxScale, e.g. 0.42 during Sloth Grip)
      const hitRadius = 2.6 * (target.skillHitboxScale || 1.0);
      const isInvuln = target.skillInvulnTimer > 0 || target.dodgeTimer > 0;
      if (isInvuln && dist < 4.8 && target.stunTimer <= 0) {
        // Dodged incoming Iron Thorn with an aerial skill move!
        thorn.velocity.multiplyScalar(-0.85);
        thorn.retargetTimer = 0.25;
        if (target.id === p.id) {
          this.audio.playWhoosh(true);
          this.onSkillMoveSuccess(target, 'thorn', target.skillMove);
        }
      } else if (dist < hitRadius && target.stunTimer <= 0) {
        // Hit! Stun & drop ball
        target.stunTimer = 1.5;
        if (this.ballCarrierId === target.id) {
          this.ballCarrierId = null;
          this.ballPickupLock = 0.6;
          this.ballVel.set((Math.random() - 0.5) * 14, 9, (Math.random() - 0.5) * 14);
        }
        if (target.id === p.id) {
          if (this.chargingShot) {
            this.chargingShot = false;
            this.shotCharge = 0;
          }
          this.cameraShake = 0.65;
          this.audio.playImpact(true);
          this.audio.commentate('遭到鐵棘球重擊！暫時暈眩並失去控球！', 'Crushed by an Iron Thorn! Brief stun and ball dropped!', false);
        }
        thorn.velocity.multiplyScalar(-1.1);
        thorn.retargetTimer = 0.1;
      }
    }

    // Screen-edge red warning flash when Iron Thorn closes in on player
    this.thornWarningAlpha = closestToPlayer < 24 ? THREE.MathUtils.clamp((24 - closestToPlayer) / 16, 0, 0.95) : 0;
  }

  private updateSprite(dt: number): void {
    const sp = this.sprite;
    if (sp.caught) return;

    sp.flashTimer += dt;
    if (sp.evadeCooldown > 0) sp.evadeCooldown = Math.max(0, sp.evadeCooldown - dt);
    if (sp.retargetTimer > 0) sp.retargetTimer -= dt;

    // Wing flutter animation
    const flap = Math.sin(this.elapsed * 34) * 0.65;
    if (sp.wingL) sp.wingL.rotation.z = flap;
    if (sp.wingR) sp.wingR.rotation.z = -flap;

    // Lobby / Loading / Setup ambient decorative flight
    if (this.screen !== 'playing') {
      sp.visible = true;
      sp.mesh.visible = true;
      const toWp = sp.waypoint.clone().sub(sp.position);
      if (toWp.length() < 6) {
        this.pickSpriteWaypoint(42, 92);
      } else {
        const desired = toWp.normalize().multiplyScalar(28);
        sp.velocity.lerp(desired, Math.min(1, dt * 2.4));
        sp.position.addScaledVector(sp.velocity, dt);
      }
      sp.mesh.position.copy(sp.position);
      sp.mesh.rotation.y += dt * 4.5;
      return;
    }

    const phase = this.matchPhase;

    // Phase 1 (0:00 - 3:30 | Chaser Attack/Defense Phase): completely hidden above the clouds
    if (phase === 1) {
      sp.visible = false;
      sp.mesh.visible = false;
      sp.position.set(0, DOME_HEIGHT + 45, 0);
      this.nearSpriteForCatch = false;
      this.opponentChasingSprite = false;
      return;
    }

    // Phase 2 (3:30 - 5:30 | Early Appearance & Tug-of-War Phase)
    if (phase === 2) {
      if (!this.announcedPhase2) {
        this.announcedPhase2 = true;
        this.spawnSpriteInSky(66);
        sp.phaseCycleTimer = 11 + Math.random() * 3;
        this.cb.onTacticalText('✨ 高空雲層閃現金芒！星輝球首度現身！');
        this.audio.commentate(
          '高空雲層閃現金色光芒！星輝球首度現身球場上空！',
          'A golden flash breaks through the clouds! The Starlight Sprite has been spotted!',
          true
        );
      }

      // Intermittent cloud-hide / high-altitude flash appearances
      sp.phaseCycleTimer -= dt;
      if (sp.phaseCycleTimer <= 0) {
        if (sp.visible) {
          // Vanish briefly above the clouds
          sp.visible = false;
          sp.mesh.visible = false;
          sp.position.set(0, DOME_HEIGHT + 45, 0);
          sp.phaseCycleTimer = 7 + Math.random() * 4;
          this.nearSpriteForCatch = false;
          this.opponentChasingSprite = false;
          return;
        } else {
          // Reappear at high altitude
          this.spawnSpriteInSky(64);
          sp.phaseCycleTimer = 10 + Math.random() * 4;
        }
      }

      if (!sp.visible) {
        this.nearSpriteForCatch = false;
        this.opponentChasingSprite = false;
        return;
      }

      // Very fast flight with frequent sharp turns & active evasion from approaching Starhunters
      const toWp = sp.waypoint.clone().sub(sp.position);
      if (toWp.length() < 10 || sp.retargetTimer <= 0) {
        this.pickSpriteWaypoint(48, 96);
        sp.retargetTimer = 1.1 + Math.random() * 1.0;
      }

      // Active evasion when any Starhunter approaches within 34m
      let closestHunter: RiderEntity | null = null;
      let closestHunterDist = Infinity;
      for (const r of this.riders) {
        if (r.role === 'starhunter' || r.id === this.activeRider.id) {
          const d = r.position.distanceTo(sp.position);
          if (d < closestHunterDist) {
            closestHunterDist = d;
            closestHunter = r;
          }
        }
      }
      if (closestHunter && closestHunterDist < 34 && sp.evadeCooldown <= 0) {
        const away = sp.position.clone().sub(closestHunter.position).normalize();
        const perp = new THREE.Vector3(-away.z, 0.35, away.x).normalize();
        const dashDir = away.multiplyScalar(0.65).addScaledVector(perp, Math.random() < 0.5 ? 0.75 : -0.75).normalize();
        sp.velocity.copy(dashDir.multiplyScalar(54));
        this.pickSpriteWaypoint(52, 96);
        sp.evadeCooldown = 1.15;
        sp.retargetTimer = 1.1;
      } else {
        const desired = sp.waypoint.clone().sub(sp.position).normalize().multiplyScalar(46);
        sp.velocity.lerp(desired, Math.min(1, dt * 4.4));
      }
      sp.position.addScaledVector(sp.velocity, dt);
      this.clampSpriteInsideDome(sp, 44, 102);

      sp.mesh.position.copy(sp.position);
      sp.mesh.rotation.y += dt * 6.0;

      const distP = this.activeRider.position.distanceTo(sp.position);
      this.nearSpriteForCatch = distP < this.getPlayerSpriteCatchRadius();
      const oppHunter = this.riders.find((r) => r.team === 'away' && r.role === 'starhunter');
      this.opponentChasingSprite = !!oppHunter && oppHunter.position.distanceTo(sp.position) < 22;
      return;
    }

    // Phase 3 (5:30 - 7:00+ | Climax Chase Phase)
    const climaxT = THREE.MathUtils.clamp((this.matchElapsed - MatchSimulation.PHASE3_START) / 90, 0, 1);
    if (!this.announcedPhase3) {
      this.announcedPhase3 = true;
      if (!sp.visible || sp.position.y > DOME_HEIGHT - 8) {
        this.spawnSpriteInSky(48);
      }
      sp.phaseCycleTimer = 24;
      this.cb.onTacticalText('🔥 決勝高潮！星輝球體力下降，雙方追星手全力衝刺！');
      this.audio.commentate(
        '比賽進入白熱化決勝階段！星輝球開始疲乏，雙方追星手展開終極衝刺！',
        'Climax phase! The Starlight Sprite is slowing down — both Starhunters are closing in!',
        true
      );
    }

    // Appearance duration lengthens; becomes continuously visible after climaxT >= 0.35
    if (climaxT >= 0.35) {
      if (!sp.visible || sp.position.y > DOME_HEIGHT - 8) {
        this.spawnSpriteInSky(44);
      }
      sp.visible = true;
      sp.mesh.visible = true;
    } else {
      sp.phaseCycleTimer -= dt;
      if (sp.phaseCycleTimer <= 0) {
        if (sp.visible) {
          sp.visible = false;
          sp.mesh.visible = false;
          sp.position.set(0, DOME_HEIGHT + 45, 0);
          sp.phaseCycleTimer = 2.5 + Math.random() * 1.5;
          this.nearSpriteForCatch = false;
          this.opponentChasingSprite = false;
          return;
        } else {
          this.spawnSpriteInSky(46);
          sp.phaseCycleTimer = 20 + Math.random() * 6;
        }
      }
      if (!sp.visible) {
        this.nearSpriteForCatch = false;
        this.opponentChasingSprite = false;
        return;
      }
    }

    // Gradually decreasing stamina, speed, and evasion frequency
    const spriteSpeed = THREE.MathUtils.lerp(35, 19, climaxT);
    const evadeDist = THREE.MathUtils.lerp(24, 9, climaxT);
    const evadeCd = THREE.MathUtils.lerp(2.2, 5.5, climaxT);
    const evadeBurst = THREE.MathUtils.lerp(38, 22, climaxT);

    const toWp = sp.waypoint.clone().sub(sp.position);
    if (toWp.length() < 8 || sp.retargetTimer <= 0) {
      this.pickSpriteWaypoint(30, 64);
      sp.retargetTimer = 2.6 + climaxT * 1.4;
    }

    let closestHunter: RiderEntity | null = null;
    let closestHunterDist = Infinity;
    for (const r of this.riders) {
      if (r.role === 'starhunter' || r.id === this.activeRider.id) {
        const d = r.position.distanceTo(sp.position);
        if (d < closestHunterDist) {
          closestHunterDist = d;
          closestHunter = r;
        }
      }
    }
    if (closestHunter && closestHunterDist < evadeDist && sp.evadeCooldown <= 0) {
      const away = sp.position.clone().sub(closestHunter.position).normalize();
      sp.velocity.lerp(away.multiplyScalar(evadeBurst), 0.75);
      sp.evadeCooldown = evadeCd;
    } else {
      const desired = sp.waypoint.clone().sub(sp.position).normalize().multiplyScalar(spriteSpeed);
      sp.velocity.lerp(desired, Math.min(1, dt * (2.6 - climaxT * 0.8)));
    }

    sp.position.addScaledVector(sp.velocity, dt);
    this.clampSpriteInsideDome(sp, 26, 76);

    sp.mesh.position.copy(sp.position);
    sp.mesh.rotation.y += dt * (4.5 - climaxT * 1.6);

    // More forgiving player catch window in Climax Phase
    const distP = this.activeRider.position.distanceTo(sp.position);
    this.nearSpriteForCatch = distP < this.getPlayerSpriteCatchRadius();

    // Aggressive opponent Starhunter pursuit reliably triggers urgent warning banner
    const oppHunter = this.riders.find((r) => r.team === 'away' && r.role === 'starhunter');
    this.opponentChasingSprite = !!oppHunter && oppHunter.position.distanceTo(sp.position) < 58;
  }

  private clampSpriteInsideDome(sp: StarlightSprite, minY: number, maxY: number): void {
    sp.position.y = THREE.MathUtils.clamp(sp.position.y, minY, maxY);
    const norm = Math.hypot(sp.position.x / DOME_RX, sp.position.z / DOME_RZ);
    if (norm > 0.82) {
      sp.position.x /= norm / 0.81;
      sp.position.z /= norm / 0.81;
      sp.velocity.x *= -0.7;
      sp.velocity.z *= -0.7;
    }
  }

  private stepPenalty(dt: number): void {
    const pen = this.penalty;
    this.ballMesh.visible = true;

    // Position and animate home & away Guardians so Keeper behind-the-back 3rd-person view shows the dive!
    for (const r of this.riders) {
      if (r.windTrailMesh) r.windTrailMesh.visible = false;
      if (r.role === 'guardian') {
        r.mesh.visible = true;
        const isHome = r.team === 'home';
        const targetLane =
          pen.phase === 'choose'
            ? 0
            : isHome
              ? pen.turn === 'player_save'
                ? pen.chosenLane
                : 0
              : pen.turn === 'player_shoot'
                ? pen.aiLane
                : 0;
        const targetX = targetLane * (HOOP_SPACING_X - 1);
        const targetY = targetLane === 0 ? 16.5 : targetLane === -1 ? 13.5 : 14.8;
        const targetZ = isHome ? GOAL_Z - 4 : -(GOAL_Z - 4);
        r.position.lerp(new THREE.Vector3(targetX, targetY, targetZ), Math.min(1, dt * 10));
        r.quaternion.setFromAxisAngle(MatchSimulation.LOCAL_Y, isHome ? 0 : Math.PI);
        r.roll = THREE.MathUtils.lerp(r.roll, -targetLane * (isHome ? 0.55 : -0.55), Math.min(1, dt * 10));
        r.mesh.position.copy(r.position);
        r.mesh.quaternion.copy(r.quaternion);
        this.tmpDeltaQuat.setFromAxisAngle(MatchSimulation.LOCAL_Z, r.roll);
        r.mesh.quaternion.multiply(this.tmpDeltaQuat);
        if (r.capeMesh) {
          updateCapeClothAnimation(r.capeMesh, this.elapsed, 24, isHome ? 0 : 2);
        }
      } else {
        r.mesh.visible = false;
      }
    }

    if (pen.phase === 'choose') {
      const startZ = pen.turn === 'player_shoot' ? -(GOAL_Z - 34) : GOAL_Z - 34;
      pen.ballPos.set(0, 17, startZ);
      this.ballMesh.position.copy(pen.ballPos);
      return;
    }

    if (pen.phase === 'flying') {
      pen.phaseTimer += dt;
      if (Math.abs(pen.ballCurve) > 0.1) pen.ballVel.x += pen.ballCurve * dt;
      pen.ballPos.addScaledVector(pen.ballVel, dt);
      this.ballMesh.position.copy(pen.ballPos);

      const targetZ = pen.turn === 'player_shoot' ? -GOAL_Z : GOAL_Z;
      const reached = pen.turn === 'player_shoot' ? pen.ballPos.z <= targetZ : pen.ballPos.z >= targetZ;
      if (reached || pen.phaseTimer > 1.5) {
        pen.phase = 'result';
        pen.phaseTimer = 0;

        const shootLane = pen.turn === 'player_shoot' ? pen.chosenLane : pen.aiLane;
        const saveLane = pen.turn === 'player_shoot' ? pen.aiLane : pen.chosenLane;
        // Power Shot has a small chance to beat keeper even on same lane
        const saved = shootLane === saveLane && !(pen.turn === 'player_shoot' && pen.chosenShot === 'power' && Math.random() < 0.38);

        if (saved) {
          this.audio.playHoopClang();
          this.cameraShake = Math.max(this.cameraShake, 0.32);
          this.cb.onGoalBanner('SAVED!', '看守手飛身神撲化解射門！');
        } else {
          const isPlayerGoal = pen.turn === 'player_shoot';
          const isPowerShot = isPlayerGoal && pen.chosenShot === 'power';
          this.audio.playGoalCheer(isPowerShot);
          const scoringTeam = isPlayerGoal ? 'home' : 'away';
          const house = getTeamConfig(scoringTeam === 'home' ? this.getHomeTeamId() : this.getAwayTeamId());
          this.stadium.spawnGoalFireworks(pen.ballPos, house.primaryColor, house.secondaryColor, isPowerShot);
          this.cameraShake = Math.max(this.cameraShake, isPowerShot ? 1.2 : isPlayerGoal ? 0.92 : 0.72);
          if (isPlayerGoal) this.triggerGoalHaptics(isPowerShot);
          this.cb.onGoalBanner(
            isPowerShot ? 'POWER PENALTY GOAL!' : 'PENALTY GOAL!',
            `${house.zhName}十二碼罰入！魔法煙火綻放全場！`
          );
        }

        if (pen.turn === 'player_shoot') {
          pen.homeResults.push(saved ? 'miss' : 'goal');
        } else {
          pen.awayResults.push(saved ? 'miss' : 'goal');
        }
        this.cb.onPenaltyUI(pen);
      }
      return;
    }

    if (pen.phase === 'result') {
      pen.phaseTimer += dt;
      if (pen.phaseTimer >= 1.6) {
        // Advance turn or check winner
        if (pen.turn === 'player_shoot') {
          pen.turn = 'player_save';
          pen.phase = 'choose';
        } else {
          const homeG = pen.homeResults.filter((x) => x === 'goal').length;
          const awayG = pen.awayResults.filter((x) => x === 'goal').length;
          if (pen.round >= 5 && homeG !== awayG) {
            this.homeScore += homeG * 10;
            this.awayScore += awayG * 10;
            this.homeGoals += homeG;
            this.awayGoals += awayG;
            this.screen = 'gameover';
            this.audio.playWhistle(true);
            const msg = homeG > awayG ? `十二碼 ${homeG}:${awayG} 險勝奪冠！` : `十二碼 ${homeG}:${awayG} 惜敗對手！`;
            this.cb.onMatchEnd(this.homeScore, this.awayScore, msg, {
              homeScore: this.homeScore,
              awayScore: this.awayScore,
              homeGoals: this.homeGoals,
              awayGoals: this.awayGoals,
              homeCaughtSprite: this.homeCaughtSprite,
              awayCaughtSprite: this.awayCaughtSprite,
              reason: msg,
            });
            return;
          }
          pen.round += 1;
          pen.turn = 'player_shoot';
          pen.phase = 'choose';
        }
        this.cb.onPenaltyUI(pen);
      }
    }
  }

  private enforceBarrier(r: RiderEntity, isPlayer: boolean): void {
    // Ground floor clamp
    if (r.position.y < 2.2) {
      r.position.y = 2.2;
      if (r.velocity.y < 0) r.velocity.y *= -0.35;
    }

    // Ellipsoidal magical barrier dome check
    const nx = r.position.x / DOME_RX;
    const ny = Math.max(0, r.position.y) / DOME_HEIGHT;
    const nz = r.position.z / DOME_RZ;
    const radSq = nx * nx + ny * ny + nz * nz;
    if (radSq > 0.96) {
      const rad = Math.sqrt(radSq);
      const pull = 0.955 / rad;
      r.position.x *= pull;
      r.position.y *= pull;
      r.position.z *= pull;

      // Smooth inward bounce
      const normal = new THREE.Vector3(nx / DOME_RX, ny / DOME_HEIGHT, nz / DOME_RZ).normalize();
      const vn = r.velocity.dot(normal);
      if (vn > 0) {
        r.velocity.addScaledVector(normal, -vn * 1.65);
      }

      if (isPlayer) {
        this.stadium.triggerBarrierRipple(r.position);
        if (this.barrierSoundCooldown <= 0) {
          this.barrierSoundCooldown = 0.45;
          this.audio.playBarrierResonance();
          this.cb.onTacticalText('觸碰高空魔法結界，已平滑彈回場內');
        }
      }
    }
  }

  private emitTacticalUpdate(): void {
    if (this.screen === 'training') {
      if (this.playerHasBall) {
        this.cb.onTacticalText('自由練習：長按射門、右滑 Power Shot 或下滑 Finesse 搓射');
      } else {
        this.cb.onTacticalText('魔球飛行中，即將自動歸位（或按傳球鍵立即召回）');
      }
      return;
    }
    if (this.opponentChasingSprite && this.sprite.visible) {
      this.cb.onTacticalText('⚠️ 對手追星手正在追擊星輝球！');
      return;
    }
    if (this.activeRider.role === 'starhunter') {
      if (!this.sprite.visible) {
        this.cb.onTacticalText(
          this.matchPhase === 1
            ? '高空雲層尚無星輝球蹤跡，可切回前鋒專注攻防配合'
            : '星輝球暫時隱入雲層，請在高空警戒等待再度閃現！'
        );
      } else {
        const d = Math.round(this.activeRider.position.distanceTo(this.sprite.position));
        this.cb.onTacticalText(`距離星輝球 ${d} 公尺，注意高度差箭咀`);
      }
      return;
    }
    if (this.playerHasBall) {
      this.cb.onTacticalText('前鋒隊友已插上，可射門或雙擊快傳');
    } else if (this.ballCarrierId) {
      const c = this.riders.find((r) => r.id === this.ballCarrierId);
      if (c && c.team === 'away') {
        this.cb.onTacticalText('敵方持球推進中！衝刺撞搶或切人攔截');
      } else {
        this.cb.onTacticalText('隊友控球中，飛往空檔接應傳球');
      }
    } else {
      this.cb.onTacticalText('魔球處於無主狀態，全力衝刺搶球！');
    }
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * Math.min(1, t);
  }
}
