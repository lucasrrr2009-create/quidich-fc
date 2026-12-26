import { DOME_RX, DOME_RZ } from './stadium';
import { loadSetting, saveSetting } from './platform';
import {
  ActiveSkillMove,
  BROOMS,
  BroomCosmetics,
  BroomId,
  BroomProgression,
  CameraMode,
  computeEffectivePlayerStats,
  computeTeamOVR,
  CREST_STYLES,
  CrestStyleId,
  DEFAULT_COSMETICS,
  DEFAULT_GAME_SETTINGS,
  DEFAULT_LINEUP,
  DEFAULT_PROGRESSION,
  DEFAULT_SKILL_ENABLED,
  DEFAULT_SKILL_SLOTS,
  DifficultyLevel,
  GameSettings,
  getSquadPlayer,
  GoalBroadcastInfo,
  HARD_LIGHT_GOAL_VFX,
  HARD_LIGHT_TRAILS,
  HardLightId,
  HOUSES,
  HouseId,
  InspectMode,
  LobbySubView,
  MatchConfig,
  MatchEndSummary,
  PassType,
  PenaltyState,
  ROBE_STYLES,
  RobeStyleId,
  RUNE_STYLES,
  RuneStyleId,
  ScreenState,
  SettingsTab,
  ShotType,
  SKILL_MOVE_LIST,
  SKILL_MOVES,
  SkillDirection,
  SkillEnabledMap,
  SQUAD_ROSTER,
  SQUAD_SLOT_META,
  SquadSlotKey,
  TAIL_STYLES,
  TailStyleId,
  TimeOfDay,
  VaultTab,
  WeatherType,
  WOOD_FINISHES,
  WoodFinishId,
} from './types';
import {
  BracketMatch,
  createDefaultTournamentSave,
  createEmptyWorldCup,
  createHouseCupSeason,
  getNextHouseCupMatch,
  getNextWorldCupMatch,
  getSortedHouseStandings,
  getTeamConfig,
  HOUSE_CUP_REWARDS,
  HOUSE_IDS,
  isNationId,
  NATION_IDS,
  NATION_TEAMS,
  NationId,
  recordHouseCupPlayerMatch,
  recordWorldCupPlayerMatch,
  renderNationCrestSVG,
  saveTournamentSave,
  startNewWorldCup,
  TeamId,
  TournamentSaveData,
  WORLD_CUP_REWARDS,
} from './tournaments';
import {
  createDefaultLegendsSave,
  getLegendChapter,
  getLegendProgressCount,
  getLegendStage,
  isLegendStageUnlocked,
  LEGEND_CHAPTERS,
  LegendId,
  LegendsSaveData,
  recordLegendStageResult,
  saveLegendsSave,
} from './legends';
import {
  applyPostMatchFatigue,
  CLUB_COACHES,
  CLUB_FORMATIONS,
  ClubManagerSaveData,
  ClubTab,
  CoachId,
  computeClubEffectiveStats,
  computeClubTeamOVR,
  computeTacticalRatings,
  createDefaultClubSave,
  DefenseIntensity,
  FormationId,
  FULL_SQUAD_RECOVERY_COST,
  getCoachById,
  getFitnessStatus,
  getFormationById,
  getOwnedSquadPlayers,
  getPlayerFitness,
  getPlayerSellValue,
  getTransferPlayerById,
  MARKET_REFRESH_COST,
  PassingStyle,
  QUICK_RECOVERY_COST,
  rollTransferMarketListings,
  saveClubManagerSave,
  syncTransferRosterRegistry,
  TempoStyle,
} from './clubManager';
import { MatchSimulation } from './simulation';

export interface HUDCallbacks {
  onEnterLobby: () => void;
  onOpenSetup: () => void;
  onStartMatch: (cfg: MatchConfig) => void;
  onStartTraining: (cfg: MatchConfig) => void;
  onReturnLobby: () => void;
  onConfigChanged: (cfg: MatchConfig) => void;
  onSettingsChanged: (settings: GameSettings) => void;
  onProgressionChanged: (prog: BroomProgression) => void;
  onLobbySubViewChange: (
    sub: LobbySubView,
    previewBroom?: BroomId,
    previewCosmetics?: BroomCosmetics,
    inspectMode?: InspectMode,
    previewHouse?: HouseId
  ) => void;
  onPreviewSkillMove: (move: ActiveSkillMove) => void;
  onBroomDrag: (dx: number, dy: number) => void;
  onUiClick: () => void;
  onCameraChange: (cam: CameraMode) => void;
  onToggleMute: () => boolean;
  onJoystickMove: (x: number, y: number) => void;
  onSprintState: (active: boolean) => void;
  onBarrelRoll: (dir: number) => void;
  onSkillMove: (move: ActiveSkillMove, dir?: number) => boolean;
  onShotStart: (type: ShotType) => void;
  onShotSwipeType: (type: ShotType) => void;
  onShotRelease: () => void;
  onPassStart: () => void;
  onPassRelease: (forceLob: boolean) => PassType | null;
  onPass: (isLob: boolean) => void;
  onCallForPass: () => PassType | null;
  onHoverToggle: () => void;
  onTackle: () => void;
  onSwitchTeammate: () => void;
  onToggleStarhunter: () => void;
  onCatchSprite: () => void;
  onPenaltyChoice: (lane: -1 | 0 | 1, shotType: ShotType) => void;
}

const WEATHER_ZH: Record<WeatherType, string> = {
  clear: '晴天',
  storm: '暴雨雷電',
  snow: '下雪',
};

const TIME_ZH: Record<TimeOfDay, string> = {
  morning: '早上',
  dusk: '黃昏',
  night: '夜間',
};

const DIFF_ZH: Record<DifficultyLevel, string> = {
  novice: '見習生',
  varsity: '學院主力',
  worldcup: '世界盃級',
};

const DIR_LABELS: Record<SkillDirection, { arrow: string; zh: string; swipeZh: string }> = {
  up: { arrow: '↑', zh: '上', swipeZh: '↑ 向上滑動' },
  down: { arrow: '↓', zh: '下', swipeZh: '↓ 向下滑動' },
  left: { arrow: '←', zh: '左', swipeZh: '← 向左滑動' },
  right: { arrow: '→', zh: '右', swipeZh: '→ 向右滑動' },
};

const TACTIC_PLANS = ['平衡', '全力進攻', '高位壓迫', '快速反擊'];

const LOADING_TIPS: string[] = [
  '💡 比賽小貼士：向右滑動射門掣可觸發 POWER SHOT 大力抽射',
  '💡 比賽小貼士：在「花式配置」自由綁定上／下／左／右 4 款空中花式，賽中一滑即發！',
  '💡 比賽小貼士：彩虹挑球過頂可將魔球挑過防守者頭頂並壓低身位重接！',
  '💡 比賽小貼士：假射急煞轉向能騙使對方守門員與防守者提前撲空！',
  '💡 比賽小貼士：在「我的球隊」點擊球場球員卡可檢視能力並隨時換人！',
  '💡 比賽小貼士：大廳中央 3D 球員支援手指 360° 拖曳旋轉檢視！',
];

export class GameHUD {
  private cb: HUDCallbacks;
  public config: MatchConfig;
  public settings: GameSettings;
  public skillEnabled: SkillEnabledMap;
  public progression: BroomProgression;
  public tournamentSave: TournamentSaveData;
  public legendsSave: LegendsSaveData;
  public clubSave: ClubManagerSaveData;
  private clubTab: ClubTab = 'coaches';
  private selectedLegendId: LegendId = 'carlos';
  private selectedNationDraft: NationId = 'IRL';
  private lastTournamentResultMode: 'none' | 'worldcup' | 'housecup' | 'legend' = 'none';
  public lobbySubView: LobbySubView = 'none';
  private vaultTab: VaultTab = 'model';
  private previewBroomId: BroomId;
  private previewCosmetics: BroomCosmetics;
  private selectedLineupSlot: SquadSlotKey = 'sth';
  private showDetailTrait = false;
  private tacticPlanIdx = 0;
  private selectedSkillDir: SkillDirection = 'up';
  private activeSettingsTab: SettingsTab = 'controls';
  private draftSettings: GameSettings;
  private toastTimer: number | null = null;
  private skillToastTimer: number | null = null;

  // Loading screen progress state
  public loadingProgress = 0; // 0..100
  public loadingReady = false;
  private tipTimer = 0;
  private tipIndex = 0;

  // DOM refs
  private loadingOverlay = document.getElementById('loading-overlay')!;
  private loadingFill = document.getElementById('loading-fill')!;
  private loadingPct = document.getElementById('loading-pct')!;
  private loadingTip = document.getElementById('loading-tip')!;
  private loadingTapPrompt = document.getElementById('loading-tap-prompt')!;

  private lobbyOverlay = document.getElementById('lobby-overlay')!;
  private modalLineup = document.getElementById('modal-lineup')!;
  private modalSkills = document.getElementById('modal-skills')!;
  private modalBrooms = document.getElementById('modal-brooms')!;
  private modalHouse = document.getElementById('modal-house')!;
  private modalControls = document.getElementById('modal-controls')!;
  private modalSettings = document.getElementById('modal-settings')!;
  private modalWorldCup = document.getElementById('modal-worldcup')!;
  private modalHouseCup = document.getElementById('modal-housecup')!;
  private modalLegends = document.getElementById('modal-legends')!;
  private modalClub = document.getElementById('modal-club')!;
  private hudScenarioPill = document.getElementById('hud-scenario-pill');
  private hudScenarioTimer = document.getElementById('hud-scenario-timer');
  private hudScenarioObj = document.getElementById('hud-scenario-obj');

  private titleOverlay = document.getElementById('title-overlay')!;
  private hudLayer = document.getElementById('hud-layer')!;
  private resultOverlay = document.getElementById('result-overlay')!;
  private penaltyHud = document.getElementById('penalty-hud')!;
  private reticleWrap = document.getElementById('reticle-wrap')!;

  private trainingTopbar = document.getElementById('training-topbar')!;
  private trainingStatsCapsule = document.getElementById('training-stats-capsule')!;
  private trainingAttemptsCount = document.getElementById('training-attempts-count')!;
  private trainingPointsCount = document.getElementById('training-points-count')!;
  private topCenterStack = document.getElementById('top-center-stack')!;
  private fcScoreBar = document.getElementById('fc-score-bar')!;
  private fcScoreboard = document.getElementById('fc-scoreboard')!;

  private swatchHome = document.getElementById('swatch-home')!;
  private swatchAway = document.getElementById('swatch-away')!;
  private abbrHome = document.getElementById('abbr-home')!;
  private abbrAway = document.getElementById('abbr-away')!;
  private scoreHomeEl = document.getElementById('score-home')!;
  private scoreAwayEl = document.getElementById('score-away')!;
  private hudRoleEl = document.getElementById('hud-role')!;
  private hudStaminaEl = document.getElementById('hud-stamina')!;
  private hudWeatherEl = document.getElementById('hud-weather')!;
  private hudSpeedEl = document.getElementById('hud-speed')!;

  private commentaryBar = document.getElementById('commentary-bar')!;
  private spriteAlert = document.getElementById('sprite-alert')!;
  private tacticalTicker = document.getElementById('tactical-ticker')!;
  private radarCanvas = document.getElementById('radar-canvas') as HTMLCanvasElement;
  private radarCtx = this.radarCanvas.getContext('2d')!;

  private fxSpeedlines = document.getElementById('fx-speedlines')!;
  private fxRaindrops = document.getElementById('fx-raindrops')!;
  private fxFrost = document.getElementById('fx-frost')!;
  private fxThornWarn = document.getElementById('fx-thorn-warn')!;
  private fxLightning = document.getElementById('fx-lightning')!;
  private fxGoalBanner = document.getElementById('fx-goal-banner')!;
  private fxGoalTitle = document.getElementById('fx-goal-title')!;
  private fxGoalSub = document.getElementById('fx-goal-sub')!;

  private fcGoalWipe = document.getElementById('fc-goal-wipe')!;
  private fcGoalBroadcast = document.getElementById('fc-goal-broadcast')!;
  private goalCardCrest = document.getElementById('goal-card-crest')!;
  private goalCardRole = document.getElementById('goal-card-role')!;
  private goalCardOvr = document.getElementById('goal-card-ovr')!;
  private goalHouseTag = document.getElementById('goal-house-tag')!;
  private goalShotTag = document.getElementById('goal-shot-tag')!;
  private goalScoreline = document.getElementById('goal-scoreline')!;

  private chargeBarWrap = document.getElementById('charge-bar-wrap')!;
  private chargeBarFill = document.getElementById('charge-bar-fill')!;
  private chargeLabel = document.getElementById('charge-label')!;

  private btnActShoot = document.getElementById('btn-act-shoot')!;
  private btnActPass = document.getElementById('btn-act-pass')!;
  private btnActSprint = document.getElementById('btn-act-sprint')!;
  private btnActHover = document.getElementById('btn-act-hover')!;
  private shootGestureGuide = document.getElementById('shoot-gesture-guide');
  private swipeHintOverlay = document.getElementById('swipe-hint-overlay');
  private swipeHintTimer: number | null = null;
  private swipeHintSeen = false;
  private btnRoleSwitch = document.getElementById('btn-role-switch')!;
  private btnCatchSprite = document.getElementById('btn-catch-sprite')!;
  private skillPopupToast = document.getElementById('skill-popup-toast')!;
  private skillPopupIcon = document.getElementById('skill-popup-icon')!;
  private skillPopupZh = document.getElementById('skill-popup-zh')!;
  private skillPopupEn = document.getElementById('skill-popup-en')!;

  private goalBannerTimer = 0;
  private goalBroadcastTimer = 0;
  private lastPassTapTime = 0;
  private isOffenseMode = true;
  private passButtonMode: 'pass' | 'call' | 'switch' = 'pass';
  private lastActionRenderKey = '';
  private swipeFlashTimers: Partial<Record<'shoot' | 'sprint' | 'pass', number>> = {};
  private sfxMuted = false;

  private rerenderSetupUI?: () => void;

  constructor(
    initialConfig: MatchConfig,
    initialProgression: BroomProgression,
    cb: HUDCallbacks,
    initialTournaments?: TournamentSaveData,
    initialLegends?: LegendsSaveData,
    initialClub?: ClubManagerSaveData
  ) {
    this.settings = { ...DEFAULT_GAME_SETTINGS, ...(initialConfig.settings || {}) };
    this.draftSettings = { ...this.settings };
    this.skillEnabled = { ...DEFAULT_SKILL_ENABLED, ...(initialConfig.skillEnabled || {}) };
    this.clubSave = initialClub || createDefaultClubSave();
    syncTransferRosterRegistry(this.clubSave.ownedTransferIds);
    this.config = {
      ...initialConfig,
      cosmetics: { ...DEFAULT_COSMETICS, ...(initialConfig.cosmetics || {}) },
      skillSlots: { ...DEFAULT_SKILL_SLOTS, ...(initialConfig.skillSlots || {}) },
      skillEnabled: { ...this.skillEnabled },
      lineup: { ...DEFAULT_LINEUP, ...(initialConfig.lineup || {}) },
      clubManager: structuredClone(this.clubSave),
      settings: { ...this.settings },
    };
    this.progression = {
      starlightPoints: Number.isFinite(initialProgression.starlightPoints)
        ? initialProgression.starlightPoints
        : DEFAULT_PROGRESSION.starlightPoints,
      unlockedBrooms: [...new Set([...DEFAULT_PROGRESSION.unlockedBrooms, ...(initialProgression.unlockedBrooms || [])])],
      unlockedHardLightTrails: [
        ...new Set([...DEFAULT_PROGRESSION.unlockedHardLightTrails, ...(initialProgression.unlockedHardLightTrails || [])]),
      ],
      unlockedGoalVfx: [
        ...new Set([...DEFAULT_PROGRESSION.unlockedGoalVfx, ...(initialProgression.unlockedGoalVfx || [])]),
      ],
      unlockedWoods: [...new Set([...DEFAULT_PROGRESSION.unlockedWoods, ...(initialProgression.unlockedWoods || [])])],
      unlockedTails: [...new Set([...DEFAULT_PROGRESSION.unlockedTails, ...(initialProgression.unlockedTails || [])])],
      unlockedRunes: [...new Set([...DEFAULT_PROGRESSION.unlockedRunes, ...(initialProgression.unlockedRunes || [])])],
      unlockedRobes: [...new Set([...DEFAULT_PROGRESSION.unlockedRobes, ...(initialProgression.unlockedRobes || [])])],
      unlockedCrests: [...new Set([...DEFAULT_PROGRESSION.unlockedCrests, ...(initialProgression.unlockedCrests || [])])],
    };
    this.tournamentSave = initialTournaments || createDefaultTournamentSave(this.config.homeHouse);
    this.legendsSave = initialLegends || createDefaultLegendsSave();
    if (this.tournamentSave.worldCup.playerTeam) {
      this.selectedNationDraft = this.tournamentSave.worldCup.playerTeam;
    }
    this.previewBroomId = this.config.broom;
    this.previewCosmetics = { ...this.config.cosmetics };
    this.cb = cb;

    this.buildCustomizationUI();
    this.buildLobbyUI();
    this.bindHUDControls();
    this.bindJoystick();
    this.bindActionButtons();
    this.applyControlHints();
    this.applyCommentaryVisibility();
    this.syncLobbyHeader();
    this.syncAudioLabels();
  }

  private emitProgressionSave(): void {
    this.cb.onProgressionChanged({
      starlightPoints: this.progression.starlightPoints,
      unlockedBrooms: [...this.progression.unlockedBrooms],
      unlockedHardLightTrails: [...this.progression.unlockedHardLightTrails],
      unlockedGoalVfx: [...this.progression.unlockedGoalVfx],
      unlockedWoods: [...this.progression.unlockedWoods],
      unlockedTails: [...this.progression.unlockedTails],
      unlockedRunes: [...this.progression.unlockedRunes],
      unlockedRobes: [...this.progression.unlockedRobes],
      unlockedCrests: [...this.progression.unlockedCrests],
    });
  }

  private showToast(msg: string): void {
    const el = document.getElementById('lobby-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      el.classList.remove('show');
      this.toastTimer = null;
    }, 2100);
  }

  private applyCommentaryVisibility(): void {
    if (this.commentaryBar) {
      this.commentaryBar.style.display = this.settings.zhTextCommentary ? '' : 'none';
    }
  }

  private getVaultInspectMode(): InspectMode {
    return this.vaultTab === 'robe' || this.vaultTab === 'crest' ? 'rider' : 'broom';
  }

  private applyControlHints(): void {
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    const hint = document.getElementById('controls-hint-text');
    if (hint && isTouch) {
      hint.textContent = '平板觸控：左下 360° 搖桿飛行・右下衝刺/花式(四向滑動與雙擊)、射門(右大力/下搓)、傳球(雙擊直塞)、懸停';
    }
  }

  public updateLoading(dt: number): void {
    if (!this.loadingReady) {
      this.loadingProgress = Math.min(100, this.loadingProgress + dt * 52);
      const pct = Math.round(this.loadingProgress);
      this.loadingFill.style.width = `${pct}%`;
      this.loadingPct.textContent = `${pct}%`;
      if (this.loadingProgress >= 100) {
        this.loadingReady = true;
        this.loadingTapPrompt.style.display = 'inline-block';
      }
    }
    this.tipTimer += dt;
    if (this.tipTimer >= 2.2) {
      this.tipTimer = 0;
      this.tipIndex = (this.tipIndex + 1) % LOADING_TIPS.length;
      this.loadingTip.textContent = LOADING_TIPS[this.tipIndex];
    }
  }

  public addStarlightPoints(amount: number): void {
    if (amount <= 0) return;
    this.progression.starlightPoints += amount;
    this.syncLobbyHeader();
    if (this.lobbySubView === 'brooms') {
      this.renderBroomVault();
    }
    this.emitProgressionSave();
  }

  private isAllCosmeticsUnlocked(): boolean {
    const allWoods = Object.keys(WOOD_FINISHES).every((id) =>
      this.progression.unlockedWoods.includes(id as WoodFinishId)
    );
    const allTails = Object.keys(TAIL_STYLES).every((id) =>
      this.progression.unlockedTails.includes(id as TailStyleId)
    );
    const allRunes = Object.keys(RUNE_STYLES).every((id) =>
      this.progression.unlockedRunes.includes(id as RuneStyleId)
    );
    const allRobes = Object.keys(ROBE_STYLES).every((id) =>
      this.progression.unlockedRobes.includes(id as RobeStyleId)
    );
    const allCrests = Object.keys(CREST_STYLES).every((id) =>
      this.progression.unlockedCrests.includes(id as CrestStyleId)
    );
    return allWoods && allTails && allRunes && allRobes && allCrests;
  }

  private cloneConfig(): MatchConfig {
    return {
      ...this.config,
      cosmetics: { ...this.config.cosmetics },
      skillSlots: { ...this.config.skillSlots },
      skillEnabled: { ...this.skillEnabled },
      lineup: { ...this.config.lineup },
      clubManager: structuredClone(this.clubSave),
      settings: { ...this.settings },
    };
  }

  public syncLobbyHeader(): void {
    const house = HOUSES[this.config.homeHouse];
    const broom = BROOMS[this.config.broom];
    const crestStyle = this.config.cosmetics.crest || 'classic';
    const teamOvr = computeClubTeamOVR(this.config.lineup, this.config.broom, this.clubSave);
    const featuredPlayer = getSquadPlayer(this.config.lineup[this.selectedLineupSlot]);

    const crest = document.getElementById('lobby-house-crest');
    if (crest) {
      crest.innerHTML = this.renderCrestSVG(house.id, crestStyle);
      crest.style.borderColor = house.secondaryHex;
    }

    const ovrNum = document.getElementById('lobby-ovr-num');
    if (ovrNum) ovrNum.textContent = String(teamOvr);
    const cardOvr = document.getElementById('lobby-card-ovr');
    if (cardOvr) cardOvr.textContent = String(teamOvr);
    const skillsOvr = document.getElementById('skills-ovr-num');
    if (skillsOvr) skillsOvr.textContent = String(teamOvr);

    const cardHouseCrest = document.getElementById('lobby-card-house-crest');
    if (cardHouseCrest) cardHouseCrest.innerHTML = this.renderCrestSVG(house.id, crestStyle);
    const cardHouseName = document.getElementById('lobby-card-house-name');
    if (cardHouseName) cardHouseName.textContent = `${house.zhName}首發`;

    // Compute starting-5 team averages for the My Team Lobby Card (with Coach & Conditioning buffs)
    const slots: SquadSlotKey[] = ['lw', 'st', 'rw', 'sth', 'gk'];
    let pacSum = 0, shoSum = 0, pasSum = 0, phySum = 0;
    for (const s of slots) {
      const st = computeClubEffectiveStats(getSquadPlayer(this.config.lineup[s]), this.config.broom, this.clubSave);
      pacSum += st.pace;
      shoSum += st.sho;
      pasSum += st.pas;
      phySum += st.phy;
    }
    const setTxt = (id: string, val: number) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(Math.round(val / slots.length));
    };
    setTxt('lobby-stat-pac', pacSum);
    setTxt('lobby-stat-sho', shoSum);
    setTxt('lobby-stat-pas', pasSum);
    setTxt('lobby-stat-phy', phySum);

    const heroLabel = document.getElementById('lobby-hero-label');
    if (heroLabel) {
      heroLabel.textContent = `⟳ 拖曳 360° 檢視 • ${featuredPlayer.zhName} • ${broom.zhName}`;
    }

    const lobbyPts = document.getElementById('lobby-starlight-pts');
    if (lobbyPts) lobbyPts.textContent = `✨ ${this.progression.starlightPoints} 魔力`;
    const lineupPts = document.getElementById('lineup-starlight-pts');
    if (lineupPts) lineupPts.textContent = `✨ ${this.progression.starlightPoints}`;
    const vaultPts = document.getElementById('vault-starlight-pts');
    if (vaultPts) vaultPts.textContent = `✨ ${this.progression.starlightPoints}`;

    // Live Gold Coins currency & tournament/legends/club hub card status badges
    const galFormatted = this.tournamentSave.galleons.toLocaleString('en-US');
    const lobbyGal = document.getElementById('lobby-galleons');
    if (lobbyGal) lobbyGal.textContent = `🪙 ${galFormatted} 金幣`;
    const wcGal = document.getElementById('wc-galleons-pill');
    if (wcGal) wcGal.textContent = `🪙 ${galFormatted} 金幣`;
    const hcGal = document.getElementById('hc-galleons-pill');
    if (hcGal) hcGal.textContent = `🪙 ${galFormatted} 金幣`;
    const legGal = document.getElementById('legends-coins-pill');
    if (legGal) legGal.textContent = `🪙 ${galFormatted} 金幣`;
    const clubGal = document.getElementById('club-coins-pill');
    if (clubGal) clubGal.textContent = `🪙 ${galFormatted} 金幣`;
    const vaultGal = document.getElementById('vault-coins-pill');
    if (vaultGal) vaultGal.textContent = `🪙 ${galFormatted} 金幣`;

    const activeCoach = getCoachById(this.clubSave.activeCoachId);
    const activeForm = getFormationById(this.clubSave.tactics.formation);
    const clubStatus = document.getElementById('lobby-club-status');
    if (clubStatus) {
      clubStatus.textContent = activeCoach
        ? `${activeForm.code} • 教練：${activeCoach.zhName.split('・')[0]} (+${activeCoach.ovrBonus} OVR)`
        : `${activeForm.zhName} • 尚未聘請教練`;
    }
    const clubPill = document.getElementById('club-status-pill');
    if (clubPill) {
      clubPill.textContent = activeCoach
        ? `👔 ${activeCoach.zhName.split('・')[0]} • ${activeForm.code} • OVR ${teamOvr}`
        : `👔 CLUB MANAGER • ${activeForm.code} • OVR ${teamOvr}`;
    }

    const legStatus = document.getElementById('lobby-legends-status');
    if (legStatus) {
      const cnt = this.legendsSave.unlockedLegends.length;
      legStatus.textContent = cnt >= 3 ? '⭐ 全 3 位傳奇球星已解鎖！' : `已解鎖 ${cnt} / 3 位傳奇球星`;
    }

    const wcStatus = document.getElementById('lobby-wc-status');
    if (wcStatus) {
      const wc = this.tournamentSave.worldCup;
      if (!wc.active || wc.stage === 'select' || !wc.playerTeam) {
        wcStatus.textContent = '8 支國家隊・爭奪世界冠軍';
      } else {
        const pt = NATION_TEAMS[wc.playerTeam];
        const stageZh: Record<string, string> = {
          qf: '8 強賽進行中',
          sf: '晉級準決賽',
          final: '晉級世界盃決賽！',
          champion: '🏆 世界盃冠軍！',
          eliminated: '本屆已止步・可重賽',
        };
        wcStatus.textContent = `${pt.zhName} (${pt.abbr}) • ${stageZh[wc.stage] || '進行中'}`;
      }
    }

    const hcStatus = document.getElementById('lobby-hc-status');
    if (hcStatus) {
      const hc = this.tournamentSave.houseCup;
      const sorted = getSortedHouseStandings(hc);
      const myRank = sorted.findIndex((r) => r.houseId === hc.playerHouse) + 1;
      const myHouse = HOUSES[hc.playerHouse];
      if (hc.completed && hc.champion) {
        hcStatus.textContent = `🏆 賽季結束 • 冠軍：${HOUSES[hc.champion].zhName}`;
      } else {
        hcStatus.textContent = `${myHouse.zhName} • 第 ${hc.currentRound} / 6 輪 • 第 ${myRank} 名`;
      }
    }

    // Sync bottom 5-tab active indicator
    document.querySelectorAll('#lobby-bottom-nav .bnav-tab').forEach((btn) => {
      const target = (btn as HTMLElement).dataset.bnav as LobbySubView;
      btn.classList.toggle('active', target === this.lobbySubView);
    });
  }

  private isPlayerUnlocked(p: { isLegend?: boolean; legendId?: LegendId }): boolean {
    if (!p.isLegend || !p.legendId) return true;
    return this.legendsSave.unlockedLegends.includes(p.legendId);
  }

  private openLineupBench(): void {
    const overlay = document.getElementById('lineup-bench-overlay');
    if (!overlay) return;
    const activeMeta = SQUAD_SLOT_META[this.selectedLineupSlot];
    const titleEl = document.getElementById('roster-slot-title');
    if (titleEl) {
      titleEl.innerHTML = `替換「${activeMeta.posZh} (${activeMeta.posEn})」 <span class="en">SWAP ROSTER</span>`;
    }

    const strip = document.getElementById('lineup-roster-strip')!;
    strip.innerHTML = '';
    const ownedTransferSet = new Set(this.clubSave.ownedTransferIds);
    const soldSet = new Set(this.clubSave.soldPlayerIds);
    syncTransferRosterRegistry(this.clubSave.ownedTransferIds);
    const rolePlayers = SQUAD_ROSTER.filter((p) => {
      if (p.role !== activeMeta.role) return false;
      if (soldSet.has(p.id)) return false;
      if (getTransferPlayerById(p.id) && !ownedTransferSet.has(p.id)) return false;
      return true;
    }).sort((a, b) => b.ovr - a.ovr);
    const currentId = this.config.lineup[this.selectedLineupSlot];
    for (const p of rolePlayers) {
      const isCurrent = p.id === currentId;
      const unlocked = this.isPlayerUnlocked(p);
      const fitInfo = getFitnessStatus(getPlayerFitness(this.clubSave, p.id));
      const inOtherSlot = (Object.keys(this.config.lineup) as SquadSlotKey[]).find(
        (k) => k !== this.selectedLineupSlot && this.config.lineup[k] === p.id
      );
      const card = document.createElement('button');
      card.className = `roster-player-card ${isCurrent ? 'equipped' : ''} ${p.isLegend ? 'legend-card' : ''} ${!unlocked ? 'locked-legend' : ''}`;
      card.innerHTML = `
        <div class="roster-p-top">
          <span style="color:${p.isLegend ? '#ffd447' : '#82eeff'};">${p.isLegend ? '<span class="legend-crown-tag">⭐ LEGEND</span> ' : ''}${p.roleAbbr} #${p.number}</span>
          <span class="roster-p-ovr">OVR ${p.ovr}</span>
        </div>
        <div class="roster-p-name">${p.zhName}</div>
        <div style="font-size:10.5px;color:#b8d8de;line-height:1.3;">${p.traitZh}</div>
        <div class="roster-p-meta">
          <span>PAC ${p.stats.pace} • SHO ${p.stats.sho} • <span style="color:${fitInfo.colorHex};">體力 ${fitInfo.fitness}%</span></span>
          <span class="${isCurrent ? 'eq' : ''}">${!unlocked ? '🔒 通關傳奇章節解鎖' : isCurrent ? '✓ 上陣中' : inOtherSlot ? `換位(${SQUAD_SLOT_META[inOtherSlot].posEn})` : '點擊替換'}</span>
        </div>
      `;
      card.onclick = () => {
        this.cb.onUiClick();
        if (!unlocked) {
          this.showToast(`🔒 請先於「傳奇章節」通關 ${p.zhName} 全部 3 場挑戰賽解鎖！`);
          return;
        }
        if (inOtherSlot) {
          this.config.lineup[inOtherSlot] = currentId;
        }
        this.config.lineup[this.selectedLineupSlot] = p.id;
        overlay.classList.remove('open');
        this.renderLineupScreen();
        this.syncLobbyHeader();
        this.cb.onConfigChanged(this.cloneConfig());
        this.showToast(`✓ 已換上 ${p.zhName}（OVR ${p.ovr}）`);
      };
      strip.appendChild(card);
    }
    overlay.classList.add('open');
  }

  private autoArrangeLineup(): void {
    const ownedPool = getOwnedSquadPlayers(this.clubSave, this.legendsSave.unlockedLegends);
    const pickBest = (role: 'striker' | 'starhunter' | 'guardian', count: number) =>
      ownedPool
        .filter((p) => p.role === role)
        .sort((a, b) => b.ovr - a.ovr)
        .slice(0, count);
    const fwds = pickBest('striker', 3);
    const sth = pickBest('starhunter', 1)[0];
    const gk = pickBest('guardian', 1)[0];
    if (fwds.length === 3 && sth && gk) {
      this.config.lineup = {
        st: fwds[0].id,
        lw: fwds[1].id,
        rw: fwds[2].id,
        sth: sth.id,
        gk: gk.id,
      };
      this.renderLineupScreen();
      this.syncLobbyHeader();
      this.cb.onConfigChanged(this.cloneConfig());
      const teamOvr = computeClubTeamOVR(this.config.lineup, this.config.broom, this.clubSave);
      this.showToast(`✨ 自動編隊完成！最佳陣容 OVR ${teamOvr}`);
    }
  }

  private renderLineupScreen(): void {
    const house = HOUSES[this.config.homeHouse];
    const crestStyle = this.config.cosmetics.crest || 'classic';
    const teamOvr = computeClubTeamOVR(this.config.lineup, this.config.broom, this.clubSave);
    const activeForm = getFormationById(this.clubSave.tactics.formation);
    const activeCoach = getCoachById(this.clubSave.activeCoachId);

    const crestEl = document.getElementById('lineup-house-crest');
    if (crestEl) crestEl.innerHTML = this.renderCrestSVG(house.id, crestStyle);
    const ovrEl = document.getElementById('lineup-team-ovr');
    if (ovrEl) ovrEl.textContent = String(teamOvr);
    const titleEl = document.getElementById('lineup-house-title');
    if (titleEl) titleEl.textContent = `${house.zhName} (${house.enName})`;
    const formTagEl = document.getElementById('lineup-formation-tag');
    if (formTagEl) formTagEl.textContent = `🏟️ ${activeForm.zhName}`;
    const tacticEl = document.getElementById('lineup-tactic-label');
    if (tacticEl) {
      tacticEl.textContent = activeCoach
        ? `${activeForm.zhName} • 教練：${activeCoach.zhName.split('・')[0]}`
        : `${activeForm.zhName} • ${TACTIC_PLANS[this.tacticPlanIdx]}`;
    }

    // 1. Center Oval Pitch: 5 Glowing Player Cards aligned to active Club Formation
    const pitchCoords: Record<SquadSlotKey, { x: number; y: number }> = {
      lw: { x: 22, y: 28 },
      st: { x: 50, y: 20 },
      rw: { x: 78, y: 28 },
      sth: { x: 50, y: 53 },
      gk: { x: 50, y: 82 },
    };
    for (const posItem of activeForm.positions) {
      pitchCoords[posItem.slot] = { x: posItem.xPct, y: posItem.yPct };
    }
    const slotsWrap = document.getElementById('lineup-pitch-slots')!;
    slotsWrap.innerHTML = '';
    const slotKeys: SquadSlotKey[] = ['lw', 'st', 'rw', 'sth', 'gk'];
    for (const key of slotKeys) {
      const meta = SQUAD_SLOT_META[key];
      const player = getSquadPlayer(this.config.lineup[key]);
      const fitInfo = getFitnessStatus(getPlayerFitness(this.clubSave, player.id));
      const pos = pitchCoords[key];
      const card = document.createElement('button');
      card.className = `pitch-player-card ${this.selectedLineupSlot === key ? 'active' : ''}`;
      card.style.left = `${pos.x}%`;
      card.style.top = `${pos.y}%`;
      card.style.background = house.bannerGradient;
      card.innerHTML = `
        <div class="pcard-top">
          <div class="pcard-ovr-col">
            <span class="pcard-ovr-num">${player.ovr}</span>
            <span class="pcard-ovr-lbl">OVR</span>
          </div>
          <div class="pcard-avatar-ring">#${player.number}</div>
        </div>
        <div class="pcard-name">${player.zhName.split('・')[0]}</div>
        <div class="pcard-role">${meta.roleZh}</div>
        <span class="pcard-chem-pill" style="color:${fitInfo.colorHex};">${fitInfo.fitness}%</span>
      `;
      card.onclick = () => {
        this.cb.onUiClick();
        this.selectedLineupSlot = key;
        this.showDetailTrait = false;
        this.renderLineupScreen();
        this.syncLobbyHeader();
      };
      slotsWrap.appendChild(card);
    }

    // 2. Right Detailed Player Stats Panel
    const detailPanel = document.getElementById('lineup-detail-panel')!;
    const selPlayer = getSquadPlayer(this.config.lineup[this.selectedLineupSlot]);
    const selMeta = SQUAD_SLOT_META[this.selectedLineupSlot];
    const effStats = computeClubEffectiveStats(selPlayer, this.config.broom, this.clubSave);
    const staminaStars = effStats.phy >= 90 ? 5 : effStats.phy >= 84 ? 4 : 3;
    const skillStars = effStats.agi >= 93 ? 5 : effStats.agi >= 88 ? 4 : 3;
    const starHtml = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);

    const statItems: Array<[string, string, number]> = [
      ['速度', 'PAC', effStats.pace],
      ['射門', 'SHO', effStats.sho],
      ['傳球', 'PAS', effStats.pas],
      ['靈活', 'AGI', effStats.agi],
      ['搶斷', 'DEF', effStats.def],
      ['體格', 'PHY', effStats.phy],
    ];

    detailPanel.innerHTML = `
      <div class="detail-hero-card" style="background:${house.bannerGradient};">
        <div class="detail-hero-ovr">
          <span class="num">${selPlayer.ovr}</span>
          <span class="lbl">OVR</span>
        </div>
        <div class="detail-hero-info">
          <div class="detail-hero-name">${selPlayer.zhName}</div>
          <div class="detail-hero-en">${selPlayer.enName}</div>
          <div style="font-size:11px;color:#e8f7f7;margin-top:1px;">${selMeta.posEn} / ${selMeta.roleZh} • #${selPlayer.number}</div>
          <div class="detail-hero-stars">★★★★★</div>
        </div>
      </div>

      <div class="detail-rating-rows">
        <div class="detail-rating-row"><span>耐力</span><span class="stars">${starHtml(staminaStars)}</span></div>
        <div class="detail-rating-row"><span>花式動作</span><span class="stars">${starHtml(skillStars)}</span></div>
      </div>

      <div class="detail-6stat-grid">
        ${statItems
          .map(
            ([zh, en, val]) => `
          <div class="detail-stat-box">
            <div class="detail-stat-lbl"><span class="zh">${zh}</span><span class="en">${en}</span></div>
            <span class="detail-stat-val ${val >= 90 ? 'elite' : ''}">${val}</span>
          </div>
        `
          )
          .join('')}
      </div>

      <div class="detail-trait-box ${this.showDetailTrait ? 'show' : ''}">
        <strong>球員特性：</strong>${selPlayer.traitZh}<br/>
        <span style="color:#9cfef5;">魔掃加成已套用：${BROOMS[this.config.broom].zhName}</span>
      </div>

      <div class="detail-actions">
        <button class="detail-btn primary" id="btn-detail-swap">⇄ 換人</button>
        <button class="detail-btn" id="btn-detail-info">ℹ️ 詳情</button>
        <button class="detail-btn" id="btn-detail-skills">⚡ 花式配置</button>
      </div>
    `;

    document.getElementById('btn-detail-swap')!.onclick = () => {
      this.cb.onUiClick();
      this.openLineupBench();
    };
    document.getElementById('btn-detail-info')!.onclick = () => {
      this.cb.onUiClick();
      this.showDetailTrait = !this.showDetailTrait;
      this.renderLineupScreen();
    };
    document.getElementById('btn-detail-skills')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('skills');
    };
  }

  private openSkillPickerForDirection(dir: SkillDirection): void {
    const overlay = document.getElementById('skill-picker-overlay');
    const list = document.getElementById('skill-picker-list');
    const title = document.getElementById('skill-picker-title');
    if (!overlay || !list) return;
    if (title) {
      title.innerHTML = `更換「${DIR_LABELS[dir].swipeZh}」花式 <span class="en">SELECT SKILL</span>`;
    }
    const currentMove = this.config.skillSlots[dir];
    list.innerHTML = '';
    for (const sk of SKILL_MOVE_LIST) {
      const btn = document.createElement('button');
      btn.className = `skill-pick-item ${sk.id === currentMove ? 'current' : ''}`;
      const stars = '★'.repeat(sk.stars) + '☆'.repeat(5 - sk.stars);
      btn.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
          <strong style="font-size:14px;">${sk.icon} ${sk.zhName}</strong>
          <span style="color:#f0c966;font-size:11px;">${stars}</span>
        </div>
        <div style="font-family:var(--font-display);font-size:10px;color:#32f0df;">${sk.enName}</div>
        <div style="font-size:11px;color:#cce6ea;line-height:1.35;">${sk.tacticalZh}</div>
      `;
      btn.onclick = () => {
        this.cb.onUiClick();
        this.config.skillSlots[dir] = sk.id;
        this.skillEnabled[dir] = true;
        overlay.classList.remove('open');
        this.cb.onConfigChanged(this.cloneConfig());
        this.renderSkillMovesScreen();
        this.cb.onPreviewSkillMove(sk.id);
        this.showToast(`✓ 已綁定「${DIR_LABELS[dir].zh}」→ ${sk.zhName}`);
      };
      list.appendChild(btn);
    }
    overlay.classList.add('open');
  }

  private renderSkillMovesScreen(): void {
    const dir = this.selectedSkillDir;
    const activeSkill = SKILL_MOVES[this.config.skillSlots[dir]];
    const starsStr = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);

    // 1. Top-Left Selected Skill Info Panel
    const infoEl = document.getElementById('skills-selected-info')!;
    infoEl.innerHTML = `
      <div class="skill-info-head">
        <span>花式動作演示</span>
        <span class="skill-cur-pill">當前選取</span>
      </div>
      <div class="skill-sel-title">${activeSkill.zhName}</div>
      <div class="skill-sel-en">${activeSkill.enName}</div>
      <div class="skill-sel-stars">${starsStr(activeSkill.stars)}</div>
      <div class="skill-sel-desc">${activeSkill.tacticalZh}</div>
      <div class="skill-sel-tags">
        <span class="skill-tag-chip">${activeSkill.originZh}</span>
        <span class="skill-tag-chip">${activeSkill.stars}星花式</span>
        <span class="skill-tag-chip">${DIR_LABELS[dir].swipeZh}</span>
      </div>
      <div class="skill-info-btns">
        <button class="btn-skill-swap" id="btn-skill-swap-open">⇄ 更換花式</button>
        <button class="btn-skill-try" id="btn-skill-try-demo">▶ 試玩</button>
      </div>
    `;
    document.getElementById('btn-skill-swap-open')!.onclick = () => {
      this.cb.onUiClick();
      this.openSkillPickerForDirection(this.selectedSkillDir);
    };
    document.getElementById('btn-skill-try-demo')!.onclick = () => {
      this.cb.onUiClick();
      const banner = document.getElementById('skill-preview-banner');
      if (banner) banner.textContent = `${activeSkill.icon} 正在 3D 示範：${activeSkill.zhName}`;
      this.cb.onPreviewSkillMove(activeSkill.id);
    };

    // 2. Center Preview Banner
    const previewBanner = document.getElementById('skill-preview-banner');
    if (previewBanner) {
      previewBanner.textContent = `點擊觀看「${activeSkill.zhName}」示範`;
    }

    // 3. Top-Right Sprint & Skill 4-Direction Diagram
    const diagBox = document.getElementById('skills-diagram-box')!;
    (['up', 'down', 'left', 'right'] as SkillDirection[]).forEach((d) => {
      const btn = diagBox.querySelector(`.diag-dir-btn[data-dir="${d}"]`) as HTMLButtonElement | null;
      if (!btn) return;
      const sk = SKILL_MOVES[this.config.skillSlots[d]];
      btn.classList.toggle('active', d === this.selectedSkillDir);
      btn.innerHTML = `
        <span class="diag-arrow">${DIR_LABELS[d].arrow}</span>
        <span class="diag-name">${sk.zhName}</span>
      `;
      btn.onclick = () => {
        this.cb.onUiClick();
        this.selectedSkillDir = d;
        this.renderSkillMovesScreen();
        this.cb.onPreviewSkillMove(sk.id);
      };
    });

    // 4. Bottom 4 Equipped Skill Move Cards (Down, Right, Left, Up — matching Ref 3)
    const enabledCount = (['up', 'down', 'left', 'right'] as SkillDirection[]).filter((d) => this.skillEnabled[d]).length;
    const eqHead = document.getElementById('skills-equipped-heading');
    if (eqHead) eqHead.textContent = `已裝備花式動作 (${enabledCount} / 4)`;

    const cardsWrap = document.getElementById('skills-equipped-cards')!;
    cardsWrap.innerHTML = '';
    const cardOrder: SkillDirection[] = ['down', 'right', 'left', 'up'];
    for (const d of cardOrder) {
      const sk = SKILL_MOVES[this.config.skillSlots[d]];
      const isSelected = d === this.selectedSkillDir;
      const isEnabled = this.skillEnabled[d];

      const card = document.createElement('div');
      card.className = `eq-skill-card ${isSelected ? 'active' : ''} ${isEnabled ? '' : 'disabled'}`;
      card.innerHTML = `
        <div class="eq-skill-top">
          <div class="eq-skill-icon-box">${sk.icon}</div>
          <div class="eq-skill-meta">
            <div class="eq-skill-zh">${sk.zhName}</div>
            <div class="eq-skill-en">${sk.enName}</div>
            <div class="eq-skill-stars">${starsStr(sk.stars)}</div>
            <div class="eq-skill-dir">${DIR_LABELS[d].swipeZh}</div>
          </div>
        </div>
        <div class="eq-skill-foot">
          ${isSelected ? '<span class="eq-using-pill">使用中</span>' : '<span></span>'}
          <div class="eq-toggle-wrap ${isEnabled ? '' : 'off'}" data-toggle-dir="${d}">
            <span>${isEnabled ? '已啟用' : '已停用'}</span>
            <div class="glass-switch sm green ${isEnabled ? 'on' : ''}"></div>
          </div>
        </div>
      `;

      const toggleEl = card.querySelector(`[data-toggle-dir="${d}"]`) as HTMLElement;
      toggleEl.onclick = (e) => {
        e.stopPropagation();
        this.cb.onUiClick();
        this.skillEnabled[d] = !this.skillEnabled[d];
        this.cb.onConfigChanged(this.cloneConfig());
        this.renderSkillMovesScreen();
      };

      card.onclick = () => {
        this.cb.onUiClick();
        this.selectedSkillDir = d;
        this.renderSkillMovesScreen();
        this.cb.onPreviewSkillMove(sk.id);
      };
      cardsWrap.appendChild(card);
    }
  }

  private syncAudioLabels(): void {
    const sfxLobby = document.getElementById('btn-lobby-sfx');
    const btnTitleMute = document.getElementById('btn-title-mute');
    const btnSetSfxQuick = document.getElementById('btn-settings-sfx-quick');

    if (sfxLobby) sfxLobby.textContent = this.sfxMuted ? '🔇' : '🔊';
    if (btnSetSfxQuick) btnSetSfxQuick.textContent = this.sfxMuted ? '🔇' : '🔊';
    if (btnTitleMute) btnTitleMute.textContent = this.sfxMuted ? '🔇 音效關閉' : '🔊 音效開啟';
  }

  public setLobbySubView(sub: LobbySubView): void {
    this.lobbySubView = sub;
    this.modalLineup.classList.toggle('open', sub === 'lineup');
    this.modalSkills.classList.toggle('open', sub === 'skills');
    this.modalBrooms.classList.toggle('open', sub === 'brooms');
    this.modalHouse.classList.toggle('open', sub === 'house');
    this.modalControls.classList.toggle('open', sub === 'controls');
    this.modalSettings.classList.toggle('open', sub === 'settings');
    this.modalWorldCup.classList.toggle('open', sub === 'worldcup');
    this.modalHouseCup.classList.toggle('open', sub === 'housecup');
    this.modalLegends.classList.toggle('open', sub === 'legends');
    this.modalClub.classList.toggle('open', sub === 'club');

    // Close nested popovers when switching views
    document.getElementById('lineup-bench-overlay')?.classList.remove('open');
    document.getElementById('skill-picker-overlay')?.classList.remove('open');

    // Keep lobby cards hidden while a modal/drawer is open so they don't overlap
    this.lobbyOverlay.style.opacity = sub === 'none' ? '1' : '0';
    this.lobbyOverlay.style.pointerEvents = 'none';

    if (sub === 'lineup') {
      this.renderLineupScreen();
      this.cb.onLobbySubViewChange('lineup');
    } else if (sub === 'skills') {
      this.renderSkillMovesScreen();
      this.cb.onLobbySubViewChange('skills');
    } else if (sub === 'brooms') {
      this.previewBroomId = this.config.broom;
      this.previewCosmetics = { ...this.config.cosmetics };
      this.renderBroomVault();
      this.cb.onLobbySubViewChange(
        'brooms',
        this.previewBroomId,
        { ...this.previewCosmetics },
        this.getVaultInspectMode(),
        this.config.homeHouse
      );
    } else if (sub === 'house') {
      this.renderHouseSwitcher();
      this.cb.onLobbySubViewChange('house');
    } else if (sub === 'settings') {
      this.draftSettings = { ...this.settings };
      this.renderSettingsModal();
      this.cb.onLobbySubViewChange('settings');
    } else if (sub === 'worldcup') {
      this.syncLobbyHeader();
      this.renderWorldCupModal();
      this.cb.onLobbySubViewChange('worldcup');
    } else if (sub === 'housecup') {
      this.syncLobbyHeader();
      this.renderHouseCupModal();
      this.cb.onLobbySubViewChange('housecup');
    } else if (sub === 'legends') {
      this.syncLobbyHeader();
      this.renderLegendsModal();
      this.cb.onLobbySubViewChange('legends');
    } else if (sub === 'club') {
      this.syncLobbyHeader();
      this.renderClubManagerModal();
      this.cb.onLobbySubViewChange('club');
    } else {
      this.syncLobbyHeader();
      this.cb.onLobbySubViewChange(sub);
    }
  }

  /* ==================== CLUB MANAGER MODE (COACHES / TACTICS / FITNESS / TRANSFERS) ==================== */

  public openClubManager(tab?: ClubTab): void {
    if (tab) this.clubTab = tab;
    this.setLobbySubView('club');
  }

  private persistClubManager(): void {
    this.config.clubManager = structuredClone(this.clubSave);
    saveClubManagerSave(this.clubSave);
    this.syncLobbyHeader();
    this.cb.onConfigChanged(this.cloneConfig());
  }

  private renderClubManagerModal(): void {
    const body = document.getElementById('club-body');
    if (!body) return;

    // Sync tab active states
    document.querySelectorAll('#club-tabs-bar .club-tab-btn').forEach((btn) => {
      const t = (btn as HTMLElement).dataset.clubTab as ClubTab;
      btn.classList.toggle('active', t === this.clubTab);
    });

    const teamOvr = computeClubTeamOVR(this.config.lineup, this.config.broom, this.clubSave);
    const activeCoach = getCoachById(this.clubSave.activeCoachId);
    const activeForm = getFormationById(this.clubSave.tactics.formation);
    const starterIds = Object.values(this.config.lineup);
    const avgStarterFit = Math.round(
      starterIds.reduce((sum, id) => sum + getPlayerFitness(this.clubSave, id), 0) / starterIds.length
    );

    const summaryHtml = `
      <div class="club-summary-strip">
        <div class="club-summary-metrics">
          <div class="club-metric-chip"><span class="k">球隊總評 OVR</span><span class="v gold">${teamOvr}</span></div>
          <div class="club-metric-chip"><span class="k">總教練</span><span class="v mint">${activeCoach ? activeCoach.zhName : '未指派'}</span></div>
          <div class="club-metric-chip"><span class="k">陣型</span><span class="v">${activeForm.zhName}</span></div>
          <div class="club-metric-chip"><span class="k">首發平均體力</span><span class="v" style="color:${getFitnessStatus(avgStarterFit).colorHex};">${avgStarterFit}%</span></div>
        </div>
        <div style="font-size:12px;color:#9ccce0;font-weight:700;">已簽約轉會球星：${this.clubSave.ownedTransferIds.length} 人</div>
      </div>
    `;

    if (this.clubTab === 'coaches') {
      body.innerHTML = `
        ${summaryHtml}
        <div class="club-coaches-grid">
          ${CLUB_COACHES.map((c) => {
            const hired = this.clubSave.hiredCoaches.includes(c.id);
            const active = this.clubSave.activeCoachId === c.id;
            const canAfford = this.tournamentSave.galleons >= c.cost;
            return `
              <div class="club-coach-card ${active ? 'equipped' : ''}">
                <div class="club-coach-top">
                  <div class="club-coach-avatar" style="border-color:${c.accentHex};">${c.avatarEmoji}</div>
                  <div>
                    <div class="club-coach-name">${c.zhName}</div>
                    <div class="club-coach-en">${c.enName}</div>
                    <span class="club-coach-title" style="color:${c.accentHex};">${c.titleZh} • ${c.titleEn}</span>
                  </div>
                </div>
                <div style="font-size:12px;font-weight:800;color:#82eeff;">${c.specialtyZh}</div>
                <div class="club-coach-desc">${c.descZh}</div>
                <div class="club-buff-row">
                  ${c.buffBadges.map((b) => `<span class="club-buff-pill">${b}</span>`).join('')}
                </div>
                <div class="club-card-footer">
                  <span class="club-price-tag">${hired ? (active ? '✓ 執教中' : '✓ 已招募') : `🪙 ${c.cost.toLocaleString()} 金幣`}</span>
                  ${
                    active
                      ? `<button class="club-action-btn ghost" data-coach-unequip="${c.id}" type="button">暫時卸任</button>`
                      : hired
                        ? `<button class="club-action-btn mint" data-coach-equip="${c.id}" type="button">指派執教</button>`
                        : `<button class="club-action-btn primary" data-coach-hire="${c.id}" type="button" ${canAfford ? '' : 'disabled'}>${canAfford ? '招募並執教' : '金幣不足'}</button>`
                  }
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;

      body.querySelectorAll<HTMLButtonElement>('[data-coach-hire]').forEach((btn) => {
        btn.onclick = () => {
          const cid = btn.dataset.coachHire as CoachId;
          const coach = getCoachById(cid);
          if (!coach) return;
          if (this.tournamentSave.galleons < coach.cost) {
            this.showToast('🪙 金幣不足，參與賽事或傳奇挑戰可賺取金幣！');
            return;
          }
          this.cb.onUiClick();
          this.tournamentSave.galleons -= coach.cost;
          if (!this.clubSave.hiredCoaches.includes(cid)) this.clubSave.hiredCoaches.push(cid);
          this.clubSave.activeCoachId = cid;
          this.persistTournaments();
          this.persistClubManager();
          this.renderClubManagerModal();
          this.showToast(`🎓 成功招募並指派「${coach.zhName}」執教！（OVR +${coach.ovrBonus}）`);
        };
      });
      body.querySelectorAll<HTMLButtonElement>('[data-coach-equip]').forEach((btn) => {
        btn.onclick = () => {
          const cid = btn.dataset.coachEquip as CoachId;
          const coach = getCoachById(cid);
          if (!coach) return;
          this.cb.onUiClick();
          this.clubSave.activeCoachId = cid;
          this.persistClubManager();
          this.renderClubManagerModal();
          this.showToast(`✓ 已指派「${coach.zhName}」擔任總教練！`);
        };
      });
      body.querySelectorAll<HTMLButtonElement>('[data-coach-unequip]').forEach((btn) => {
        btn.onclick = () => {
          this.cb.onUiClick();
          this.clubSave.activeCoachId = null;
          this.persistClubManager();
          this.renderClubManagerModal();
          this.showToast('已卸任目前總教練');
        };
      });
      return;
    }

    if (this.clubTab === 'tactics') {
      const ratings = computeTacticalRatings(this.clubSave.tactics, activeCoach);
      const tempoOpts: Array<{ id: TempoStyle; zh: string; en: string }> = [
        { id: 'balanced', zh: '均衡控制', en: 'BALANCED' },
        { id: 'high_press', zh: '高位壓迫', en: 'HIGH PRESS' },
        { id: 'counter', zh: '快速反擊', en: 'COUNTER' },
      ];
      const passOpts: Array<{ id: PassingStyle; zh: string; en: string }> = [
        { id: 'short', zh: '短傳滲透', en: 'SHORT PASS' },
        { id: 'long_ball', zh: '長傳直塞', en: 'LONG BALL' },
      ];
      const defOpts: Array<{ id: DefenseIntensity; zh: string; en: string }> = [
        { id: 'conservative', zh: '穩健聯防', en: 'CONSERVATIVE' },
        { id: 'aggressive', zh: '積極逼搶', en: 'AGGRESSIVE' },
      ];

      body.innerHTML = `
        ${summaryHtml}
        <div class="club-tactics-layout">
          <div class="club-pitch-card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
              <div>
                <div style="font-size:15px;font-weight:900;color:#fff;">${activeForm.zhName}</div>
                <div style="font-family:var(--font-display);font-size:11px;color:#5cffc4;">${activeForm.enName}</div>
              </div>
              <span class="club-buff-pill">${activeForm.tagZh}</span>
            </div>
            <div class="club-pitch-canvas">
              <div class="club-pitch-hoops top"><span class="club-pitch-hoop-ring"></span><span class="club-pitch-hoop-ring"></span><span class="club-pitch-hoop-ring"></span></div>
              <div class="club-pitch-midline"></div>
              <div class="club-pitch-circle"></div>
              <div class="club-pitch-hoops bot"><span class="club-pitch-hoop-ring"></span><span class="club-pitch-hoop-ring"></span><span class="club-pitch-hoop-ring"></span></div>
              ${activeForm.positions
                .map((pos) => {
                  const p = getSquadPlayer(this.config.lineup[pos.slot]);
                  return `
                    <div class="club-pitch-node ${pos.slot}" style="left:${pos.xPct}%;top:${pos.yPct}%;">
                      <div class="club-pitch-dot">${pos.label}</div>
                      <span class="club-pitch-pname">${p.zhName.split('・')[0]} (${p.ovr})</span>
                    </div>
                  `;
                })
                .join('')}
            </div>
            <div class="club-rating-bars">
              <div class="club-rbar-item">
                <div class="club-rbar-top"><span>進攻火力 ATK</span><span>${ratings.atk}</span></div>
                <div class="club-rbar-track"><div class="club-rbar-fill" style="width:${ratings.atk}%;background:#ff6b4a;"></div></div>
              </div>
              <div class="club-rbar-item">
                <div class="club-rbar-top"><span>防線穩固 DEF</span><span>${ratings.def}</span></div>
                <div class="club-rbar-track"><div class="club-rbar-fill" style="width:${ratings.def}%;background:#3ceeff;"></div></div>
              </div>
              <div class="club-rbar-item">
                <div class="club-rbar-top"><span>中場控球 CTRL</span><span>${ratings.ctrl}</span></div>
                <div class="club-rbar-track"><div class="club-rbar-fill" style="width:${ratings.ctrl}%;background:#ffd447;"></div></div>
              </div>
              <div class="club-rbar-item">
                <div class="club-rbar-top"><span>反擊極速 SPD</span><span>${ratings.spd}</span></div>
                <div class="club-rbar-track"><div class="club-rbar-fill" style="width:${ratings.spd}%;background:#38ffb3;"></div></div>
              </div>
            </div>
          </div>

          <div>
            <div style="font-size:13px;font-weight:900;color:#ffe57a;margin-bottom:8px;">選擇魁地奇戰術陣型 (FORMATIONS)</div>
            <div class="club-formations-grid">
              ${CLUB_FORMATIONS.map((f) => {
                const isAct = f.id === this.clubSave.tactics.formation;
                return `
                  <button class="club-form-btn ${isAct ? 'active' : ''}" data-formation="${f.id}" type="button">
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                      <strong style="font-size:14px;">${f.zhName}</strong>
                      <span style="font-family:var(--font-display);font-size:11px;color:#5cffc4;">${f.tagZh}</span>
                    </div>
                    <div style="font-size:11.5px;color:#b8d8e8;line-height:1.4;">${f.descZh}</div>
                  </button>
                `;
              }).join('')}
            </div>

            <div class="club-tactic-group">
              <div class="club-tactic-group-hdr"><span>進攻節奏 (ATTACKING TEMPO)</span><span style="color:#5cffc4;font-size:11px;">影響 AI 衝刺與射門頻率</span></div>
              <div class="club-seg-row">
                ${tempoOpts
                  .map(
                    (o) =>
                      `<button class="club-seg-btn ${this.clubSave.tactics.tempo === o.id ? 'active' : ''}" data-tempo="${o.id}" type="button">${o.zh} <span style="opacity:.7;font-size:10px;">${o.en}</span></button>`
                  )
                  .join('')}
              </div>
            </div>

            <div class="club-tactic-group">
              <div class="club-tactic-group-hdr"><span>傳球風格 (PASSING STYLE)</span><span style="color:#5cffc4;font-size:11px;">影響隊友跑位與傳導策略</span></div>
              <div class="club-seg-row">
                ${passOpts
                  .map(
                    (o) =>
                      `<button class="club-seg-btn ${this.clubSave.tactics.passing === o.id ? 'active' : ''}" data-passing="${o.id}" type="button">${o.zh} <span style="opacity:.7;font-size:10px;">${o.en}</span></button>`
                  )
                  .join('')}
              </div>
            </div>

            <div class="club-tactic-group">
              <div class="club-tactic-group-hdr"><span>防守強度 (DEFENSIVE INTENSITY)</span><span style="color:#5cffc4;font-size:11px;">影響 AI 撞搶距離與積極度</span></div>
              <div class="club-seg-row">
                ${defOpts
                  .map(
                    (o) =>
                      `<button class="club-seg-btn ${this.clubSave.tactics.defense === o.id ? 'active' : ''}" data-defense="${o.id}" type="button">${o.zh} <span style="opacity:.7;font-size:10px;">${o.en}</span></button>`
                  )
                  .join('')}
              </div>
            </div>
          </div>
        </div>
      `;

      body.querySelectorAll<HTMLButtonElement>('[data-formation]').forEach((btn) => {
        btn.onclick = () => {
          this.cb.onUiClick();
          this.clubSave.tactics.formation = btn.dataset.formation as FormationId;
          this.persistClubManager();
          this.renderClubManagerModal();
          this.showToast(`📐 已切換陣型：${getFormationById(this.clubSave.tactics.formation).zhName}`);
        };
      });
      body.querySelectorAll<HTMLButtonElement>('[data-tempo]').forEach((btn) => {
        btn.onclick = () => {
          this.cb.onUiClick();
          this.clubSave.tactics.tempo = btn.dataset.tempo as TempoStyle;
          this.persistClubManager();
          this.renderClubManagerModal();
        };
      });
      body.querySelectorAll<HTMLButtonElement>('[data-passing]').forEach((btn) => {
        btn.onclick = () => {
          this.cb.onUiClick();
          this.clubSave.tactics.passing = btn.dataset.passing as PassingStyle;
          this.persistClubManager();
          this.renderClubManagerModal();
        };
      });
      body.querySelectorAll<HTMLButtonElement>('[data-defense]').forEach((btn) => {
        btn.onclick = () => {
          this.cb.onUiClick();
          this.clubSave.tactics.defense = btn.dataset.defense as DefenseIntensity;
          this.persistClubManager();
          this.renderClubManagerModal();
        };
      });
      return;
    }

    if (this.clubTab === 'conditioning') {
      const ownedPlayers = getOwnedSquadPlayers(this.clubSave, this.legendsSave.unlockedLegends);
      const slotEntries = Object.entries(this.config.lineup) as Array<[SquadSlotKey, string]>;
      const starterMap = new Map<string, SquadSlotKey>();
      for (const [slot, pid] of slotEntries) starterMap.set(pid, slot);

      const sortedSquad = [...ownedPlayers].sort((a, b) => {
        const aStart = starterMap.has(a.id) ? 0 : 1;
        const bStart = starterMap.has(b.id) ? 0 : 1;
        if (aStart !== bStart) return aStart - bStart;
        return getPlayerFitness(this.clubSave, a.id) - getPlayerFitness(this.clubSave, b.id);
      });

      const needsHealCount = ownedPlayers.filter((p) => getPlayerFitness(this.clubSave, p.id) < 100).length;
      const canAffordAll = this.tournamentSave.galleons >= FULL_SQUAD_RECOVERY_COST && needsHealCount > 0;

      body.innerHTML = `
        ${summaryHtml}
        <div class="club-summary-strip" style="margin-bottom:14px;">
          <div style="font-size:12.5px;color:#cde7f5;line-height:1.45;">
            💚 球員體力低於 <strong>55%</strong> 將進入「需要輪休」狀態並影響速度與耐力上限。可使用魔法理療恢復或輪換替補上陣。
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="club-action-btn cyan" id="btn-club-rotate-rested" type="button">🔄 一鍵輪換充沛替補</button>
            <button class="club-action-btn mint" id="btn-club-heal-all" type="button" ${canAffordAll ? '' : 'disabled'}>
              ✨ 全隊體力恢復 (🪙 ${FULL_SQUAD_RECOVERY_COST})
            </button>
          </div>
        </div>
        <div class="club-cond-grid">
          ${sortedSquad
            .map((p) => {
              const slotKey = starterMap.get(p.id);
              const fit = getPlayerFitness(this.clubSave, p.id);
              const info = getFitnessStatus(fit);
              const canHeal = fit < 100 && this.tournamentSave.galleons >= QUICK_RECOVERY_COST;
              const bestBenchForSlot = slotKey
                ? ownedPlayers
                    .filter((b) => b.role === p.role && !starterMap.has(b.id))
                    .sort((a, b) => getPlayerFitness(this.clubSave, b.id) - getPlayerFitness(this.clubSave, a.id))[0]
                : null;
              return `
                <div class="club-cond-card ${slotKey ? 'starter' : ''} ${info.tier === 'fatigued' ? 'fatigued' : ''}">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <div>
                      <span style="font-family:var(--font-display);font-size:11px;font-weight:900;color:${slotKey ? '#3ceeff' : '#8cb3c7'};">
                        ${slotKey ? `★ 首發 ${SQUAD_SLOT_META[slotKey].posEn}` : `替補 ${p.roleAbbr}`} • OVR ${p.ovr}
                      </span>
                      <div style="font-size:15px;font-weight:900;color:#fff;">${p.zhName}</div>
                    </div>
                    <span class="club-status-badge" style="color:${info.colorHex};">${info.labelZh}</span>
                  </div>
                  <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:800;color:#cde6f2;">
                    <span>比賽體力 (MATCH FITNESS)</span>
                    <span style="color:${info.colorHex};font-family:var(--font-display);">${fit}%</span>
                  </div>
                  <div class="club-fit-track">
                    <div class="club-fit-fill" style="width:${fit}%;background:${info.colorHex};"></div>
                  </div>
                  <div class="club-card-footer">
                    ${
                      fit < 100
                        ? `<button class="club-action-btn primary" data-heal-player="${p.id}" type="button" ${canHeal ? '' : 'disabled'}>✨ 魔法理療 (🪙 ${QUICK_RECOVERY_COST})</button>`
                        : `<span style="font-size:12px;font-weight:800;color:#38ffb3;">✓ 體力已達 100%</span>`
                    }
                    ${
                      slotKey && bestBenchForSlot && getPlayerFitness(this.clubSave, bestBenchForSlot.id) > fit
                        ? `<button class="club-action-btn ghost" data-swap-slot="${slotKey}" data-swap-in="${bestBenchForSlot.id}" type="button">換上 ${bestBenchForSlot.zhName.split('・')[0]} (${getPlayerFitness(this.clubSave, bestBenchForSlot.id)}%)</button>`
                        : !slotKey
                          ? `<button class="club-action-btn ghost" data-promote-bench="${p.id}" type="button">換入首發</button>`
                          : ''
                    }
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;

      document.getElementById('btn-club-heal-all')?.addEventListener('click', () => {
        if (this.tournamentSave.galleons < FULL_SQUAD_RECOVERY_COST) {
          this.showToast('🪙 金幣不足！');
          return;
        }
        this.cb.onUiClick();
        this.tournamentSave.galleons -= FULL_SQUAD_RECOVERY_COST;
        for (const p of ownedPlayers) this.clubSave.playerFitness[p.id] = 100;
        this.persistTournaments();
        this.persistClubManager();
        this.renderClubManagerModal();
        this.showToast('✨ 全隊魔法理療完成！所有球員體力恢復至 100%！');
      });

      document.getElementById('btn-club-rotate-rested')?.addEventListener('click', () => {
        this.cb.onUiClick();
        const slots: SquadSlotKey[] = ['lw', 'st', 'rw', 'sth', 'gk'];
        const used = new Set<string>();
        let swapped = 0;
        for (const sk of slots) {
          const role = SQUAD_SLOT_META[sk].role;
          const candidates = ownedPlayers
            .filter((p) => p.role === role && !used.has(p.id))
            .sort((a, b) => {
              const fa = getPlayerFitness(this.clubSave, a.id);
              const fb = getPlayerFitness(this.clubSave, b.id);
              if (fb !== fa) return fb - fa;
              return b.ovr - a.ovr;
            });
          if (candidates[0]) {
            if (this.config.lineup[sk] !== candidates[0].id) swapped += 1;
            this.config.lineup[sk] = candidates[0].id;
            used.add(candidates[0].id);
          }
        }
        this.persistClubManager();
        this.renderClubManagerModal();
        this.showToast(swapped > 0 ? `🔄 已輪換 ${swapped} 名高體力替補球員進入首發！` : '✓ 目前首發已是最高體力配置！');
      });

      body.querySelectorAll<HTMLButtonElement>('[data-heal-player]').forEach((btn) => {
        btn.onclick = () => {
          const pid = btn.dataset.healPlayer!;
          if (this.tournamentSave.galleons < QUICK_RECOVERY_COST) {
            this.showToast('🪙 金幣不足！');
            return;
          }
          this.cb.onUiClick();
          this.tournamentSave.galleons -= QUICK_RECOVERY_COST;
          this.clubSave.playerFitness[pid] = 100;
          this.persistTournaments();
          this.persistClubManager();
          this.renderClubManagerModal();
          this.showToast(`✨ ${getSquadPlayer(pid).zhName} 已完成魔法恢復理療（100%）！`);
        };
      });

      body.querySelectorAll<HTMLButtonElement>('[data-swap-slot]').forEach((btn) => {
        btn.onclick = () => {
          const sk = btn.dataset.swapSlot as SquadSlotKey;
          const inId = btn.dataset.swapIn!;
          this.cb.onUiClick();
          this.config.lineup[sk] = inId;
          this.persistClubManager();
          this.renderClubManagerModal();
          this.showToast(`🔄 已將 ${getSquadPlayer(inId).zhName} 輪換上陣（${SQUAD_SLOT_META[sk].posEn}）`);
        };
      });

      body.querySelectorAll<HTMLButtonElement>('[data-promote-bench]').forEach((btn) => {
        btn.onclick = () => {
          const pid = btn.dataset.promoteBench!;
          const p = getSquadPlayer(pid);
          const candidateSlots: SquadSlotKey[] =
            p.role === 'striker' ? ['lw', 'st', 'rw'] : p.role === 'starhunter' ? ['sth'] : ['gk'];
          // Replace the most fatigued starter in the matching role
          const targetSlot = candidateSlots.sort(
            (a, b) =>
              getPlayerFitness(this.clubSave, this.config.lineup[a]) -
              getPlayerFitness(this.clubSave, this.config.lineup[b])
          )[0];
          this.cb.onUiClick();
          this.config.lineup[targetSlot] = pid;
          this.persistClubManager();
          this.renderClubManagerModal();
          this.showToast(`🔄 已將 ${p.zhName} 換入首發（${SQUAD_SLOT_META[targetSlot].posEn}）`);
        };
      });
      return;
    }

    // Tab 4: TRANSFER MARKET
    const listings = this.clubSave.marketListingIds
      .map((id) => getTransferPlayerById(id))
      .filter((p): p is NonNullable<typeof p> => p !== null && !this.clubSave.ownedTransferIds.includes(p.id));
    const starterSet = new Set(Object.values(this.config.lineup));
    const ownedPlayers = getOwnedSquadPlayers(this.clubSave, this.legendsSave.unlockedLegends);
    const sellableBench = ownedPlayers.filter((p) => !starterSet.has(p.id) && !p.isLegend);

    const renderStatCell = (k: string, v: number) => `
      <div class="club-tm-stat-cell">
        <div class="row"><span class="k">${k}</span><span class="v">${v}</span></div>
        <div class="club-tm-stat-bar"><span style="width:${v}%;"></span></div>
      </div>
    `;

    body.innerHTML = `
      ${summaryHtml}
      <div class="club-section-title" style="margin-top:0;">
        <span>💼 自由球員轉會市場 (FREE AGENTS • ${listings.length} 名可簽約)</span>
        <button class="club-action-btn cyan" id="btn-club-refresh-market" type="button">
          🔄 刷新市場 (🪙 ${MARKET_REFRESH_COST})
        </button>
      </div>
      <div class="club-tm-grid">
        ${
          listings.length > 0
            ? listings
                .map((p) => {
                  const canAfford = this.tournamentSave.galleons >= p.price;
                  return `
                    <div class="club-tm-card">
                      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                        <div>
                          <div style="font-family:var(--font-display);font-size:11px;font-weight:800;color:#5cffc4;">
                            ${p.marketRoleAbbr} • ${p.marketRoleZh} • ${p.tierTag}
                          </div>
                          <div style="font-size:16px;font-weight:900;color:#fff;">${p.zhName}</div>
                          <div style="font-family:var(--font-display);font-size:10.5px;color:#8dbbd0;">${p.enName} #${p.number}</div>
                        </div>
                        <div class="legend-ovr-pill"><span class="num">${p.ovr}</span><span class="lbl">OVR</span></div>
                      </div>
                      <div style="font-size:12px;color:#c2dfec;line-height:1.38;">${p.traitZh}</div>
                      <div class="club-tm-stats6">
                        ${renderStatCell('PAC', p.stats.pace)}
                        ${renderStatCell('SHO', p.stats.sho)}
                        ${renderStatCell('PAS', p.stats.pas)}
                        ${renderStatCell('AGI', p.stats.agi)}
                        ${renderStatCell('DEF', p.stats.def)}
                        ${renderStatCell('PHY', p.stats.phy)}
                      </div>
                      <div class="club-card-footer">
                        <span class="club-price-tag">🪙 ${p.price.toLocaleString()} 金幣</span>
                        <button class="club-action-btn primary" data-buy-player="${p.id}" type="button" ${canAfford ? '' : 'disabled'}>
                          ${canAfford ? '✍️ 簽約加盟' : '金幣不足'}
                        </button>
                      </div>
                    </div>
                  `;
                })
                .join('')
            : `<div class="club-summary-strip" style="grid-column:1/-1;">🏆 市場內所有自由球星均已網羅至您的俱樂部！點擊「刷新市場」查看是否有新自由球員。</div>`
        }
      </div>

      <div class="club-section-title">
        <span>💰 出售 / 解約替補球員 (SELL SURPLUS BENCH • ${sellableBench.length} 名可出售)</span>
        <span style="font-size:11.5px;color:#9cc8dc;font-weight:600;">首發球員與傳奇球星受保護不可出售</span>
      </div>
      <div class="club-cond-grid">
        ${
          sellableBench.length > 0
            ? sellableBench
                .map((p) => {
                  const val = getPlayerSellValue(p);
                  return `
                    <div class="club-cond-card">
                      <div style="display:flex;justify-content:space-between;align-items:center;">
                        <div>
                          <span style="font-family:var(--font-display);font-size:11px;color:#82eeff;">${p.roleAbbr} #${p.number} • OVR ${p.ovr}</span>
                          <div style="font-size:14.5px;font-weight:900;color:#fff;">${p.zhName}</div>
                        </div>
                        <span class="club-price-tag">+🪙 ${val.toLocaleString()}</span>
                      </div>
                      <div class="club-card-footer">
                        <span style="font-size:11.5px;color:#9cc8dc;">PAC ${p.stats.pace} • SHO ${p.stats.sho} • DEF ${p.stats.def}</span>
                        <button class="club-action-btn danger" data-sell-player="${p.id}" type="button">出售轉會</button>
                      </div>
                    </div>
                  `;
                })
                .join('')
            : `<div class="club-summary-strip" style="grid-column:1/-1;">目前沒有可出售的冗餘替補球員。</div>`
        }
      </div>
    `;

    document.getElementById('btn-club-refresh-market')?.addEventListener('click', () => {
      if (this.tournamentSave.galleons < MARKET_REFRESH_COST) {
        this.showToast('🪙 金幣不足，無法刷新市場！');
        return;
      }
      this.cb.onUiClick();
      this.tournamentSave.galleons -= MARKET_REFRESH_COST;
      this.clubSave.marketListingIds = rollTransferMarketListings(this.clubSave.ownedTransferIds, 8);
      this.persistTournaments();
      this.persistClubManager();
      this.renderClubManagerModal();
      this.showToast('🔄 轉會市場已刷新，最新自由球星名單上架！');
    });

    body.querySelectorAll<HTMLButtonElement>('[data-buy-player]').forEach((btn) => {
      btn.onclick = () => {
        const pid = btn.dataset.buyPlayer!;
        const tp = getTransferPlayerById(pid);
        if (!tp) return;
        if (this.tournamentSave.galleons < tp.price) {
          this.showToast('🪙 金幣不足！');
          return;
        }
        this.cb.onUiClick();
        this.tournamentSave.galleons -= tp.price;
        if (!this.clubSave.ownedTransferIds.includes(pid)) {
          this.clubSave.ownedTransferIds.push(pid);
        }
        this.clubSave.soldPlayerIds = this.clubSave.soldPlayerIds.filter((id) => id !== pid);
        this.clubSave.playerFitness[pid] = 100;
        this.clubSave.marketListingIds = this.clubSave.marketListingIds.filter((id) => id !== pid);
        syncTransferRosterRegistry(this.clubSave.ownedTransferIds);
        this.persistTournaments();
        this.persistClubManager();
        this.renderClubManagerModal();
        this.showToast(`🎉 成功簽下「${tp.zhName}」(OVR ${tp.ovr})！已加入球隊陣容名單！`);
      };
    });

    body.querySelectorAll<HTMLButtonElement>('[data-sell-player]').forEach((btn) => {
      btn.onclick = () => {
        const pid = btn.dataset.sellPlayer!;
        if (starterSet.has(pid)) {
          this.showToast('⚠️ 無法出售目前首發上陣的球員！');
          return;
        }
        const sp = getSquadPlayer(pid);
        const val = getPlayerSellValue(sp);
        this.cb.onUiClick();
        this.tournamentSave.galleons += val;
        if (this.clubSave.ownedTransferIds.includes(pid)) {
          this.clubSave.ownedTransferIds = this.clubSave.ownedTransferIds.filter((id) => id !== pid);
        } else if (!this.clubSave.soldPlayerIds.includes(pid)) {
          this.clubSave.soldPlayerIds.push(pid);
        }
        this.persistTournaments();
        this.persistClubManager();
        this.renderClubManagerModal();
        this.showToast(`💰 已出售「${sp.zhName}」，獲得 +${val.toLocaleString()} 金幣！`);
      };
    });
  }

  /* ==================== LEGENDS EVENT HUB (ICONS / SCENARIO CHALLENGES) ==================== */

  private persistLegends(): void {
    saveLegendsSave(this.legendsSave);
    this.syncLobbyHeader();
  }

  public startLegendStageMatch(stageId: string): void {
    const stage = getLegendStage(stageId);
    if (!stage) return;
    const ch = getLegendChapter(stage.legendId);
    const matchCfg: MatchConfig = {
      ...this.cloneConfig(),
      homeTeam: this.config.homeHouse,
      awayTeam: stage.opponentTeam,
      weather: stage.weather,
      timeOfDay: stage.timeOfDay,
      difficulty: stage.difficulty,
      tournamentContext: {
        mode: 'legend',
        stageLabelZh: `傳奇章節 • ${ch.zhName} ${stage.titleZh}`,
        stageLabelEn: `${ch.enName} • ${stage.titleEn}`,
        homeTeam: this.config.homeHouse,
        awayTeam: stage.opponentTeam,
        playerTeam: this.config.homeHouse,
        legendStageId: stage.id,
        startHomeScore: stage.startHomeScore,
        startAwayScore: stage.startAwayScore,
        timeLimitSec: stage.timeLimitSec,
        lockWeather: stage.lockWeather,
        requiredSpecialShot: stage.requiredSpecialShot,
        objectiveZh: stage.objectiveZh,
      },
    };
    this.cb.onStartMatch(matchCfg);
  }

  public renderLegendsModal(): void {
    const body = document.getElementById('legends-body');
    const progPill = document.getElementById('legends-progress-pill');
    if (!body) return;

    const unlockedCount = this.legendsSave.unlockedLegends.length;
    if (progPill) {
      progPill.textContent = `⭐ LEGENDS • ${unlockedCount} / ${LEGEND_CHAPTERS.length} 已解鎖`;
    }

    const activeChapter = getLegendChapter(this.selectedLegendId);
    const chapterUnlocked = this.legendsSave.unlockedLegends.includes(activeChapter.id);

    body.innerHTML = `
      <div class="ow-slant-header">
        <div>
          <div class="ow-slant-title">⭐ 傳奇球星章節 • LEGENDS EVENT</div>
          <div class="ow-slant-sub">通關每位傳奇球星的 3 場遞進式「劇本逆轉挑戰賽」，即可永久解鎖該傳奇球星卡並派上場征戰！</div>
        </div>
        <span class="currency-pill gold" style="padding:5px 12px;">已解鎖 ${unlockedCount} / 3 位傳奇</span>
      </div>

      <div class="legends-star-grid" id="legends-star-grid">
        ${LEGEND_CHAPTERS.map((ch) => {
          const cleared = getLegendProgressCount(this.legendsSave, ch.id);
          const isUnlocked = this.legendsSave.unlockedLegends.includes(ch.id);
          const isSel = ch.id === this.selectedLegendId;
          return `
            <button type="button" class="legend-star-card ${isSel ? 'selected' : ''}" data-legend-id="${ch.id}" style="background:${ch.bannerGradient};">
              <div class="legend-card-top">
                <div class="legend-ovr-pill">
                  <span class="num">${ch.ovr}</span>
                  <span class="lbl">OVR</span>
                </div>
                <span class="legend-status-pill ${isUnlocked ? 'unlocked' : ''}">
                  ${isUnlocked ? '✓ 已永久解鎖' : `進度 ${cleared} / 3`}
                </span>
              </div>
              <div>
                <div class="legend-name-zh">${ch.zhName}</div>
                <div class="legend-name-en">${ch.enName} • ${ch.roleAbbr} ${ch.roleZh}</div>
              </div>
              <div class="legend-spec-txt">${ch.specialtyZh}</div>
              <div class="legend-mini-stats">
                <span class="legend-mini-stat">PAC <b>${ch.stats.pace}</b></span>
                <span class="legend-mini-stat">SHO <b>${ch.stats.sho}</b></span>
                <span class="legend-mini-stat">AGI <b>${ch.stats.agi}</b></span>
                <span class="legend-mini-stat">DEF <b>${ch.stats.def}</b></span>
                <span class="legend-mini-stat">PHY <b>${ch.stats.phy}</b></span>
              </div>
            </button>
          `;
        }).join('')}
      </div>

      <div class="ow-slant-header" style="border-left-color:${activeChapter.accentHex};">
        <div>
          <div class="ow-slant-title">${activeChapter.zhName}（${activeChapter.enName}）— 劇本逆轉挑戰賽</div>
          <div class="ow-slant-sub">${chapterUnlocked ? '🏆 此傳奇球星已永久解鎖！可前往「陣容編排」將其派上場！' : '依序通關以下 3 場遞進式劇本挑戰，永久解鎖 OVR 97 傳奇球星卡與高額金幣獎勵！'}</div>
        </div>
        ${chapterUnlocked ? `<button type="button" class="stage-play-btn cleared" id="btn-legend-to-lineup" style="width:auto;padding:8px 16px;">👥 前往陣容編排 ▶</button>` : ''}
      </div>

      <div class="legend-stages-grid">
        ${activeChapter.stages
          .map((st) => {
            const isCleared = this.legendsSave.completedStages.includes(st.id);
            const isUnlocked = isLegendStageUnlocked(this.legendsSave, st);
            const opp = getTeamConfig(st.opponentTeam);
            const mins = Math.floor(st.timeLimitSec / 60);
            const secs = String(st.timeLimitSec % 60).padStart(2, '0');
            return `
              <div class="legend-stage-card ${isCleared ? 'cleared' : !isUnlocked ? 'locked' : ''}">
                <div style="display:flex;flex-direction:column;gap:8px;">
                  <div class="stage-badge-row">
                    <span class="stage-num-tag">${st.titleEn}</span>
                    <span class="stage-score-chip">開局 ${st.startHomeScore} - ${st.startAwayScore}</span>
                  </div>
                  <div style="font-size:16px;font-weight:900;color:#fff;">${st.titleZh}</div>
                  <div style="font-size:12px;color:#cde8f6;line-height:1.45;">${st.descZh}</div>
                  <div class="stage-meta-pills">
                    <span class="stage-meta-pill">⏱ 限時 ${mins}:${secs}</span>
                    <span class="stage-meta-pill">${st.weather === 'storm' ? '⛈️ 鎖定雷雨' : '☀️ 標準天氣'}</span>
                    <span class="stage-meta-pill">🆚 ${opp.zhName}</span>
                    <span class="stage-meta-pill" style="color:#ffd447;">🪙 +${st.rewardCoins.toLocaleString()} 金幣</span>
                  </div>
                </div>
                <button
                  type="button"
                  class="stage-play-btn ${isCleared ? 'cleared' : ''}"
                  data-stage-id="${st.id}"
                  ${!isUnlocked ? 'disabled' : ''}
                >
                  ${!isUnlocked ? '🔒 通關上一場解鎖' : isCleared ? '✓ 已通關 • 再次挑戰 ▶' : '🔥 開始逆轉挑戰 ▶'}
                </button>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    body.querySelectorAll<HTMLButtonElement>('[data-legend-id]').forEach((btn) => {
      btn.onclick = () => {
        const lid = btn.dataset.legendId as LegendId;
        if (!lid || lid === this.selectedLegendId) return;
        this.cb.onUiClick();
        this.selectedLegendId = lid;
        this.renderLegendsModal();
      };
    });

    body.querySelectorAll<HTMLButtonElement>('[data-stage-id]').forEach((btn) => {
      btn.onclick = () => {
        const sid = btn.dataset.stageId;
        if (!sid || btn.disabled) return;
        this.cb.onUiClick();
        this.startLegendStageMatch(sid);
      };
    });

    const toLineupBtn = document.getElementById('btn-legend-to-lineup');
    if (toLineupBtn) {
      toLineupBtn.onclick = () => {
        this.cb.onUiClick();
        this.setLobbySubView('lineup');
      };
    }
  }

  /* ==================== OFFICIAL TOURNAMENTS UI ==================== */

  private renderTrophySVG(accent = '#ffd447'): string {
    return `<svg class="award-trophy-svg" viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="trGrad" x1="16" y1="10" x2="64" y2="70" gradientUnits="userSpaceOnUse">
          <stop stop-color="#fff7c2"/>
          <stop offset="0.45" stop-color="${accent}"/>
          <stop offset="1" stop-color="#b86b00"/>
        </linearGradient>
      </defs>
      <path d="M22 14 H58 V30 C58 43 49 51 40 53 C31 51 22 43 22 30 Z" fill="url(#trGrad)" stroke="#fff7cc" stroke-width="2.2"/>
      <path d="M22 19 H12 C12 31 16 37 24 38" stroke="${accent}" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M58 19 H68 C68 31 64 37 56 38" stroke="${accent}" stroke-width="3.2" stroke-linecap="round"/>
      <rect x="35" y="52" width="10" height="12" rx="2" fill="url(#trGrad)"/>
      <path d="M24 66 H56 L59 72 H21 Z" fill="url(#trGrad)" stroke="#fff7cc" stroke-width="1.6"/>
      <polygon points="40,21 43,28 50,28 44.5,32.5 46.5,39.5 40,35.2 33.5,39.5 35.5,32.5 30,28 37,28" fill="#fffdf0"/>
    </svg>`;
  }

  private persistTournaments(): void {
    saveTournamentSave(this.tournamentSave);
    this.syncLobbyHeader();
  }

  public selectWorldCupTeam(nation: NationId): void {
    this.selectedNationDraft = nation;
    this.tournamentSave.worldCup = startNewWorldCup(nation);
    this.persistTournaments();
    this.renderWorldCupModal();
    this.showToast(`🌍 已選擇「${NATION_TEAMS[nation].zhName}」出戰世界盃淘汰賽！`);
  }

  public resetWorldCup(): void {
    this.tournamentSave.worldCup = createEmptyWorldCup();
    this.persistTournaments();
    this.renderWorldCupModal();
    this.showToast('↺ 世界盃淘汰賽已重置，請重新選擇國家隊');
  }

  public startWorldCupNextMatch(): void {
    const wc = this.tournamentSave.worldCup;
    const next = getNextWorldCupMatch(wc);
    if (!next || !wc.playerTeam) return;
    const stageMap: Record<'qf' | 'sf' | 'final', { zh: string; en: string }> = {
      qf: { zh: '世界盃 8 強賽', en: 'WORLD CUP QUARTERFINAL' },
      sf: { zh: '世界盃 準決賽', en: 'WORLD CUP SEMIFINAL' },
      final: { zh: '世界盃 總決賽', en: 'WORLD CUP GRAND FINAL' },
    };
    const matchCfg: MatchConfig = {
      ...this.cloneConfig(),
      homeTeam: wc.playerTeam,
      awayTeam: next.opponent,
      difficulty: next.stage === 'final' ? 'worldcup' : this.config.difficulty,
      tournamentContext: {
        mode: 'worldcup',
        stageLabelZh: stageMap[next.stage].zh,
        stageLabelEn: stageMap[next.stage].en,
        homeTeam: wc.playerTeam,
        awayTeam: next.opponent,
        playerTeam: wc.playerTeam,
      },
    };
    this.cb.onStartMatch(matchCfg);
  }

  public renderWorldCupModal(): void {
    const body = document.getElementById('worldcup-body');
    const pill = document.getElementById('wc-stage-pill');
    if (!body) return;
    const wc = this.tournamentSave.worldCup;

    const stagePillText: Record<string, string> = {
      select: '🌍 WORLD CUP • 選擇國家隊',
      qf: '🌍 WORLD CUP • 8 強淘汰賽',
      sf: '🌍 WORLD CUP • 準決賽 SEMIFINALS',
      final: '🏆 WORLD CUP • 總決賽 GRAND FINAL',
      champion: '🏆 WORLD CUP CHAMPION • 奪冠結算',
      eliminated: '🌍 WORLD CUP • 淘汰賽結束',
    };
    if (pill) pill.textContent = stagePillText[wc.stage] || '🌍 WORLD CUP';

    // 1) Team Selection Screen
    if (!wc.active || wc.stage === 'select' || !wc.playerTeam) {
      const sel = NATION_TEAMS[this.selectedNationDraft];
      body.innerHTML = `
        <div class="ow-slant-header">
          <div>
            <div class="ow-slant-title">選擇代表國家隊 • 8 強單敗淘汰賽</div>
            <div class="ow-slant-sub">每支國家隊皆擁有專屬高對比球衣、隊徽與鮮明 AI 戰術傾向；每贏一場晉級並贏取高額金幣獎勵！</div>
          </div>
          <button class="ow-btn-primary" id="btn-wc-confirm-team" type="button"><span>代表 ${sel.zhName} 出戰 ▶</span></button>
        </div>
        <div class="wc-nation-grid" id="wc-nation-grid">
          ${NATION_IDS.map((nid) => {
            const n = NATION_TEAMS[nid];
            const isSel = nid === this.selectedNationDraft;
            return `
              <button class="wc-nation-card ${isSel ? 'selected' : ''}" data-nation="${nid}" type="button" style="background:${n.bannerGradient};">
                <div class="wc-nc-stripe" style="background:linear-gradient(90deg, ${n.primaryHex}, ${n.secondaryHex});"></div>
                <div class="wc-nc-top">
                  <div class="wc-nc-crest">${renderNationCrestSVG(nid)}</div>
                  <div class="wc-nc-names">
                    <div class="wc-nc-zh">${n.zhName}</div>
                    <div class="wc-nc-en">${n.enName} (${n.abbr})</div>
                  </div>
                  <div class="wc-nc-ovr">${n.ovr}</div>
                </div>
                <div class="wc-nc-tactic-badge">⚡ ${n.tactics.tacticTagZh} • ${n.tactics.tacticTagEn}</div>
                <div class="wc-nc-desc">${n.tactics.tacticDescZh}</div>
              </button>
            `;
          }).join('')}
        </div>
      `;

      body.querySelectorAll('.wc-nation-card').forEach((el) => {
        el.addEventListener('click', () => {
          const nid = (el as HTMLElement).dataset.nation as NationId;
          if (!nid) return;
          this.cb.onUiClick();
          this.selectedNationDraft = nid;
          this.renderWorldCupModal();
        });
      });
      document.getElementById('btn-wc-confirm-team')?.addEventListener('click', () => {
        this.cb.onUiClick();
        this.selectWorldCupTeam(this.selectedNationDraft);
      });
      return;
    }

    // 2) World Cup Champion Award Settlement Screen
    const champHtml =
      wc.stage === 'champion' && wc.champion
        ? (() => {
            const ch = NATION_TEAMS[wc.champion];
            return `
              <div class="award-hero-card">
                ${this.renderTrophySVG('#ffd447')}
                <div class="award-title-en">SKY MAGIC WORLD CUP CHAMPION</div>
                <div class="award-title-zh">🏆 ${ch.zhName}（${ch.enName}）榮獲世界盃總冠軍！</div>
                <div style="display:flex;align-items:center;gap:12px;">
                  <div style="width:52px;height:52px;">${renderNationCrestSVG(ch.id)}</div>
                  <div style="text-align:left;">
                    <div style="font-size:15px;font-weight:900;color:#ffe480;">連克三強登頂世界之巔</div>
                    <div style="font-size:12px;color:#bfe8f5;">總奪冠金幣獎勵已自動發放並儲存進度</div>
                  </div>
                </div>
                <div class="award-stats-strip">
                  <div class="award-stat-box"><div class="k">本屆勝場</div><div class="v">${wc.matchesWon} 勝</div></div>
                  <div class="award-stat-box"><div class="k">累計進球</div><div class="v">${wc.goalsScored} 球</div></div>
                  <div class="award-stat-box"><div class="k">捕獲星輝球</div><div class="v">${wc.snitchCatches} 次</div></div>
                  <div class="award-stat-box"><div class="k">累計金幣</div><div class="v">+${wc.galleonsEarned.toLocaleString()}</div></div>
                </div>
                <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:4px;">
                  <button class="ow-btn-primary" id="btn-wc-new-run" type="button"><span>開啟新一屆世界盃 ▶</span></button>
                </div>
              </div>
            `;
          })()
        : '';

    // 3) Bracket Tree Renderer (8強 → 準決賽 → 決賽)
    const renderBracketMatch = (m: BracketMatch | null, label: string): string => {
      if (!m) return '';
      const renderRow = (tid: NationId | null, score: number | null) => {
        if (!tid) {
          return `<div class="wc-team-row"><div class="wc-tr-left"><span class="wc-tr-name" style="color:#6c88a8;">待晉級隊伍 (TBD)</span></div><span class="wc-tr-score">-</span></div>`;
        }
        const t = NATION_TEAMS[tid];
        const isWin = m.played && m.winner === tid;
        const isLose = m.played && m.winner !== null && m.winner !== tid;
        const isPlayer = tid === wc.playerTeam;
        return `
          <div class="wc-team-row ${isWin ? 'winner' : ''} ${isLose ? 'loser' : ''} ${isPlayer ? 'is-player' : ''}">
            <div class="wc-tr-left">
              <div class="wc-tr-crest">${renderNationCrestSVG(tid)}</div>
              <div>
                <div class="wc-tr-name">${t.zhName}${isPlayer ? ' ★' : ''}</div>
                <div class="wc-tr-abbr">${t.abbr} • OVR ${t.ovr}</div>
              </div>
            </div>
            <div class="wc-tr-score">${score !== null ? score : '-'}</div>
          </div>
        `;
      };
      return `
        <div class="wc-match-card ${m.isPlayerMatch ? 'player-match' : ''}" aria-label="${label}">
          ${renderRow(m.home, m.homeScore)}
          ${renderRow(m.away, m.awayScore)}
        </div>
      `;
    };

    const nextMatch = getNextWorldCupMatch(wc);
    let actionBarHtml = '';
    if (nextMatch) {
      const myTeam = NATION_TEAMS[wc.playerTeam];
      const oppTeam = NATION_TEAMS[nextMatch.opponent];
      const rewardAmt =
        nextMatch.stage === 'qf'
          ? WORLD_CUP_REWARDS.qfWin
          : nextMatch.stage === 'sf'
            ? WORLD_CUP_REWARDS.sfWin
            : WORLD_CUP_REWARDS.finalWin;
      const stageName = nextMatch.stage === 'qf' ? '8 強賽' : nextMatch.stage === 'sf' ? '準決賽' : '總決賽';
      actionBarHtml = `
        <div class="wc-scouting-bar">
          <div class="wc-scout-vs">
            <div class="wc-scout-crest">${renderNationCrestSVG(myTeam.id)}</div>
            <div>
              <div style="font-size:12px;color:#ffd447;font-weight:900;">下一場：世界盃 ${stageName} • 勝場獎勵 +${rewardAmt.toLocaleString()} 金幣</div>
              <div style="font-size:16px;font-weight:900;color:#fff;">${myTeam.zhName} (${myTeam.abbr}) VS ${oppTeam.zhName} (${oppTeam.abbr})</div>
              <div style="font-size:12px;color:#9ceee8;">對手戰術：<strong>${oppTeam.tactics.tacticTagZh}</strong> — ${oppTeam.tactics.tacticDescZh}</div>
            </div>
            <div class="wc-scout-crest">${renderNationCrestSVG(oppTeam.id)}</div>
          </div>
          <button class="ow-btn-primary" id="btn-wc-play-next" type="button"><span>開賽：迎戰 ${oppTeam.zhName} ▶</span></button>
        </div>
      `;
    } else if (wc.stage === 'eliminated') {
      const champ = wc.champion ? NATION_TEAMS[wc.champion] : null;
      actionBarHtml = `
        <div class="wc-scouting-bar">
          <div>
            <div style="font-size:16px;font-weight:900;color:#ff8092;">本屆世界盃已止步${champ ? ` • 本屆冠軍：${champ.zhName} (${champ.abbr})` : ''}</div>
            <div style="font-size:12px;color:#bfe8f5;">累計獲得 +${wc.galleonsEarned.toLocaleString()} 金幣 • 可隨時重選國家隊再戰世界盃！</div>
          </div>
          <button class="ow-btn-primary" id="btn-wc-new-run" type="button"><span>重新挑戰世界盃 ▶</span></button>
        </div>
      `;
    }

    body.innerHTML = `
      ${champHtml}
      ${actionBarHtml}
      <div class="wc-bracket-wrap">
        <div class="wc-round-col">
          <div class="wc-round-head"><span>8 強賽 • QUARTERFINALS</span></div>
          ${wc.qf.map((m, i) => renderBracketMatch(m, `QF ${i + 1}`)).join('')}
        </div>
        <div class="wc-round-col">
          <div class="wc-round-head"><span>準決賽 • SEMIFINALS</span></div>
          ${wc.sf.map((m, i) => renderBracketMatch(m, `SF ${i + 1}`)).join('')}
        </div>
        <div class="wc-round-col">
          <div class="wc-round-head final-head"><span>🏆 世界盃總決賽 • FINAL</span></div>
          ${renderBracketMatch(wc.final, 'FINAL')}
        </div>
      </div>
    `;

    document.getElementById('btn-wc-play-next')?.addEventListener('click', () => {
      this.cb.onUiClick();
      this.startWorldCupNextMatch();
    });
    document.getElementById('btn-wc-new-run')?.addEventListener('click', () => {
      this.cb.onUiClick();
      this.resetWorldCup();
    });
  }

  public resetHouseCup(houseId?: HouseId): void {
    const h = houseId || this.config.homeHouse;
    this.tournamentSave.houseCup = createHouseCupSeason(h);
    this.persistTournaments();
    this.renderHouseCupModal();
    this.showToast(`🏆 已開啟「${HOUSES[h].zhName}」全新學院盃雙循環賽季！`);
  }

  public startHouseCupNextMatch(): void {
    const hc = this.tournamentSave.houseCup;
    const next = getNextHouseCupMatch(hc);
    if (!next) return;
    const matchCfg: MatchConfig = {
      ...this.cloneConfig(),
      homeHouse: hc.playerHouse,
      awayHouse: next.opponent,
      homeTeam: hc.playerHouse,
      awayTeam: next.opponent,
      tournamentContext: {
        mode: 'housecup',
        stageLabelZh: `學院盃 第 ${next.round} / 6 輪`,
        stageLabelEn: `HOUSE CUP ROUND ${next.round}/6`,
        homeTeam: hc.playerHouse,
        awayTeam: next.opponent,
        playerTeam: hc.playerHouse,
      },
    };
    this.cb.onStartMatch(matchCfg);
  }

  public renderHouseCupModal(): void {
    const body = document.getElementById('housecup-body');
    const pill = document.getElementById('hc-round-pill');
    if (!body) return;
    const hc = this.tournamentSave.houseCup;
    const sorted = getSortedHouseStandings(hc);
    const nextMatch = getNextHouseCupMatch(hc);

    if (pill) {
      pill.textContent = hc.completed
        ? '🏆 HOUSE CUP • 賽季結算'
        : `🏆 HOUSE CUP • 第 ${hc.currentRound} / 6 輪`;
    }

    const canPickHouse = hc.currentRound === 1 && !hc.completed && hc.fixtures.every((f) => !f.played);

    const awardHtml =
      hc.completed && hc.champion && hc.mvp
        ? (() => {
            const champ = HOUSES[hc.champion];
            const mvpHouse = HOUSES[hc.mvp.houseId];
            return `
              <div class="award-hero-card">
                ${this.renderTrophySVG('#32f0df')}
                <div class="award-title-en">HOUSE CUP SEASON CHAMPION &amp; MVP</div>
                <div class="award-title-zh">🏆 ${champ.zhName}（${champ.enName}）奪得學院盃總冠軍！</div>
                <div class="award-mvp-card">
                  <div style="width:46px;height:46px;flex-shrink:0;">${this.renderCrestSVG(mvpHouse.id, 'royal')}</div>
                  <div style="flex:1;">
                    <div style="font-family:var(--font-display);font-size:11px;color:#32f0df;font-weight:800;letter-spacing:1.4px;">⭐ 賽季最有價值球員 • SEASON MVP</div>
                    <div style="font-size:18px;font-weight:900;color:#fff;">${hc.mvp.playerNameZh} <span style="font-size:12px;color:#ffd447;">(${hc.mvp.roleZh} • ${mvpHouse.zhName})</span></div>
                    <div style="font-size:12px;color:#c8e8f8;">賽季進球 ${hc.mvp.goals} 球 • 捕獲星輝球 ${hc.mvp.catches} 次 • 綜合評分 ${hc.mvp.rating}</div>
                  </div>
                </div>
                <div class="award-stats-strip">
                  <div class="award-stat-box"><div class="k">賽季總勝場</div><div class="v">${hc.standings[hc.playerHouse].wins} 勝</div></div>
                  <div class="award-stat-box"><div class="k">學院總得分</div><div class="v">${hc.standings[hc.playerHouse].totalPoints}</div></div>
                  <div class="award-stat-box"><div class="k">賽季金幣獎勵</div><div class="v">+${hc.galleonsEarned.toLocaleString()}</div></div>
                </div>
                <button class="ow-btn-primary cyan" id="btn-hc-new-season" type="button"><span>開啟全新學院盃賽季 ▶</span></button>
              </div>
            `;
          })()
        : '';

    const housePickerHtml = canPickHouse
      ? `
        <div class="ow-slant-header cyan">
          <div>
            <div class="ow-slant-title">選擇代表學院（四學院雙循環共 6 輪）</div>
            <div class="ow-slant-sub">開賽前可自由切換代表學院；每場賽後自動更新積分榜並儲存賽季進度。</div>
          </div>
          <div class="hc-house-pick-row">
            ${HOUSE_IDS.map((hid) => {
              const h = HOUSES[hid];
              return `<button class="hc-house-chip ${hid === hc.playerHouse ? 'active' : ''}" data-hc-house="${hid}" type="button" style="border-left:4px solid ${h.primaryHex};">${h.zhName} (${h.abbr})</button>`;
            }).join('')}
          </div>
        </div>
      `
      : '';

    const nextPanelHtml = nextMatch
      ? (() => {
          const myH = HOUSES[hc.playerHouse];
          const oppH = HOUSES[nextMatch.opponent];
          return `
            <div class="hc-panel" style="border-color:rgba(255,212,71,0.55);margin-bottom:12px;">
              <div style="font-family:var(--font-display);font-size:11px;color:#ffd447;font-weight:800;letter-spacing:1.2px;">NEXT FIXTURE • 第 ${nextMatch.round} / 6 輪</div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin:10px 0 12px;">
                <div style="display:flex;align-items:center;gap:8px;">
                  <div style="width:40px;height:40px;">${this.renderCrestSVG(myH.id, this.config.cosmetics.crest || 'classic')}</div>
                  <div><div style="font-size:15px;font-weight:900;">${myH.zhName}</div><div style="font-size:11px;color:#9ceee8;">${myH.enName}</div></div>
                </div>
                <div style="font-family:var(--font-display);font-size:18px;font-weight:900;color:#ffd447;">VS</div>
                <div style="display:flex;align-items:center;gap:8px;text-align:right;">
                  <div><div style="font-size:15px;font-weight:900;">${oppH.zhName}</div><div style="font-size:11px;color:#ff9fb0;">${oppH.enName}</div></div>
                  <div style="width:40px;height:40px;">${this.renderCrestSVG(oppH.id, 'classic')}</div>
                </div>
              </div>
              <div style="font-size:11.5px;color:#bfe8f5;margin-bottom:10px;">勝場獎勵：+${HOUSE_CUP_REWARDS.matchWin} 金幣 • 奪冠額外獎勵：+${HOUSE_CUP_REWARDS.championBonus.toLocaleString()} 金幣</div>
              <button class="ow-btn-primary cyan" id="btn-hc-play-next" type="button" style="width:100%;"><span>開始第 ${nextMatch.round} 輪聯賽 ▶</span></button>
            </div>
          `;
        })()
      : '';

    body.innerHTML = `
      ${awardHtml}
      ${housePickerHtml}
      <div class="hc-2col-body">
        <div class="hc-panel">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
            <div style="font-size:16px;font-weight:900;color:#fff;">📊 學院盃積分榜與數據統計</div>
            <div style="font-family:var(--font-display);font-size:11px;color:#32f0df;">STANDINGS</div>
          </div>
          <table class="hc-table">
            <thead>
              <tr>
                <th>排名</th>
                <th>學院</th>
                <th>已賽</th>
                <th>勝場</th>
                <th>總得分</th>
                <th>進球數</th>
                <th>星輝球</th>
              </tr>
            </thead>
            <tbody>
              ${sorted
                .map((row, idx) => {
                  const h = HOUSES[row.houseId];
                  const isMe = row.houseId === hc.playerHouse;
                  const rankCls = idx === 0 ? 'r1' : idx === 1 ? 'r2' : idx === 2 ? 'r3' : '';
                  return `
                    <tr class="${isMe ? 'is-player-row' : ''}">
                      <td><span class="hc-rank-pill ${rankCls}">${idx + 1}</span></td>
                      <td>
                        <div class="hc-house-cell">
                          <div class="hc-house-crest">${this.renderCrestSVG(h.id, 'classic')}</div>
                          <div>
                            <div style="font-size:13.5px;font-weight:900;color:#fff;">${h.zhName}${isMe ? ' ★' : ''}</div>
                            <div style="font-family:var(--font-display);font-size:10px;color:#8ec8e8;">${h.enName}</div>
                          </div>
                        </div>
                      </td>
                      <td>${row.played}</td>
                      <td style="color:#38ffb3;font-weight:900;">${row.wins}</td>
                      <td style="color:#ffd447;font-weight:900;">${row.totalPoints}</td>
                      <td>${row.goalsScored}</td>
                      <td>✨ ${row.snitchCatches}</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>

        <div>
          ${nextPanelHtml}
          <div class="hc-panel">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
              <div style="font-size:14px;font-weight:900;color:#fff;">📅 6 輪雙循環賽程表</div>
              <div style="font-family:var(--font-display);font-size:10.5px;color:#8ad6ee;">SCHEDULE</div>
            </div>
            <div class="hc-fixture-list">
              ${hc.fixtures
                .map((f) => {
                  const hh = HOUSES[f.home];
                  const ah = HOUSES[f.away];
                  const isPlayerFix = f.home === hc.playerHouse || f.away === hc.playerHouse;
                  const isCurrent = !f.played && f.round === hc.currentRound && isPlayerFix;
                  const scoreTxt = f.played ? `${f.homeScore} - ${f.awayScore}` : 'VS';
                  return `
                    <div class="hc-fixture-row ${isCurrent ? 'current' : ''}">
                      <span style="font-family:var(--font-display);font-size:10.5px;color:#8ad6ee;min-width:34px;">R${f.round}</span>
                      <span style="flex:1;font-weight:${isPlayerFix ? '900' : '600'};color:${isPlayerFix ? '#fff' : '#b8d4ec'};">${hh.zhName} <span style="color:#ffd447;margin:0 4px;">${scoreTxt}</span> ${ah.zhName}</span>
                      <span style="font-size:10.5px;color:${f.played ? '#38ffb3' : isCurrent ? '#ffd447' : '#7b98b8'};">${f.played ? '已完賽' : isCurrent ? '本輪出戰' : '待開賽'}</span>
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>
        </div>
      </div>
    `;

    body.querySelectorAll('.hc-house-chip').forEach((el) => {
      el.addEventListener('click', () => {
        const hid = (el as HTMLElement).dataset.hcHouse as HouseId;
        if (!hid || hid === hc.playerHouse) return;
        this.cb.onUiClick();
        this.resetHouseCup(hid);
      });
    });
    document.getElementById('btn-hc-play-next')?.addEventListener('click', () => {
      this.cb.onUiClick();
      this.startHouseCupNextMatch();
    });
    document.getElementById('btn-hc-new-season')?.addEventListener('click', () => {
      this.cb.onUiClick();
      this.resetHouseCup(this.tournamentSave.houseCup.playerHouse);
    });
  }

  private notifyVaultPreview(): void {
    this.cb.onLobbySubViewChange(
      'brooms',
      this.previewBroomId,
      { ...this.previewCosmetics },
      this.getVaultInspectMode(),
      this.config.homeHouse
    );
  }

  private renderBroomVault(): void {
    const list = document.getElementById('vault-broom-list')!;
    const houseBar = document.getElementById('vault-house-bar')!;
    const ovrTag = document.getElementById('vault-selected-ovr')!;
    const traitEl = document.getElementById('vault-broom-trait')!;
    const statsEl = document.getElementById('vault-broom-stats')!;
    const equipBtn = document.getElementById('btn-vault-equip')!;
    const unlockAllBtn = document.getElementById('btn-vault-unlock-all')!;
    const vaultPts = document.getElementById('vault-starlight-pts')!;
    const captionEl = document.getElementById('vault-preview-caption')!;

    vaultPts.textContent = `✨ ${this.progression.starlightPoints}`;
    unlockAllBtn.style.display = this.isAllCosmeticsUnlocked() ? 'none' : 'inline-flex';

    // Sync active tab buttons
    document.querySelectorAll('#vault-tabs .vault-tab-btn').forEach((btn) => {
      const tab = (btn as HTMLElement).dataset.tab as VaultTab;
      btn.classList.toggle('active', tab === this.vaultTab);
    });

    const curHouse = HOUSES[this.config.homeHouse];
    const curBroom = BROOMS[this.previewBroomId];
    const curHlTrail = HARD_LIGHT_TRAILS[this.previewCosmetics.hardLightTrail || 'azure'] || HARD_LIGHT_TRAILS.azure;
    const curGoalVfx = HARD_LIGHT_GOAL_VFX[this.previewCosmetics.goalVfx || 'azure'] || HARD_LIGHT_GOAL_VFX.azure;
    const curWood = WOOD_FINISHES[this.previewCosmetics.wood];
    const curTail = TAIL_STYLES[this.previewCosmetics.tail];
    const curRune = RUNE_STYLES[this.previewCosmetics.rune];
    const curRobe = ROBE_STYLES[this.previewCosmetics.robe] || ROBE_STYLES.standard;
    const curCrest = CREST_STYLES[this.previewCosmetics.crest] || CREST_STYLES.classic;

    const vaultCoinsEl = document.getElementById('vault-coins-pill');
    if (vaultCoinsEl) {
      vaultCoinsEl.textContent = `🪙 ${this.tournamentSave.galleons.toLocaleString('en-US')} 金幣`;
    }

    const isRiderTab = this.vaultTab === 'robe' || this.vaultTab === 'crest';
    houseBar.classList.toggle('show', isRiderTab);
    list.classList.toggle('single-col', this.vaultTab === 'robe');

    if (isRiderTab) {
      const allHouses = Object.values(HOUSES);
      houseBar.innerHTML = '';
      for (const h of allHouses) {
        const chip = document.createElement('button');
        chip.className = `vault-house-chip ${this.config.homeHouse === h.id ? 'active' : ''}`;
        chip.innerHTML = `<span class="dot" style="background:${h.primaryHex};border-color:${h.secondaryHex};"></span><span>${h.enName}</span>`;
        chip.onclick = () => {
          this.cb.onUiClick();
          this.config.homeHouse = h.id;
          if (this.config.awayHouse === h.id) {
            this.config.awayHouse = allHouses.find((x) => x.id !== h.id)!.id;
          }
          this.syncLobbyHeader();
          this.rerenderSetupUI?.();
          this.cb.onConfigChanged({ ...this.config, cosmetics: { ...this.config.cosmetics } });
          this.renderBroomVault();
          this.notifyVaultPreview();
        };
        houseBar.appendChild(chip);
      }
    }

    ovrTag.textContent = isRiderTab ? `${curHouse.enName}` : `OVR ${curBroom.ovr}`;
    captionEl.textContent = isRiderTab
      ? `⟳ 360° 預覽：${curHouse.zhName}（${curHouse.enName}）｜ ${curRobe.zhName} • ${curCrest.zhName}`
      : `⟳ 360° 預覽：${curBroom.zhName} ｜ ${curHlTrail.zhName} • ${curGoalVfx.zhName}`;

    list.innerHTML = '';
    equipBtn.classList.remove('equipped', 'unlock-ready', 'locked-poor');

    if (this.vaultTab === 'model') {
      for (const b of Object.values(BROOMS)) {
        const unlocked = this.progression.unlockedBrooms.includes(b.id);
        const isSelected = this.previewBroomId === b.id;
        const isEquipped = this.config.broom === b.id;
        const item = document.createElement('button');
        item.className = `vault-item ${isSelected ? 'selected' : ''} ${unlocked ? '' : 'locked'}`;
        item.innerHTML = `
          <div class="vault-item-top">
            <span>${b.zhName}</span>
            ${unlocked ? `<span class="vault-ovr">OVR ${b.ovr}</span>` : `<span class="vault-cost-badge">🪙 ${b.cost.toLocaleString()}</span>`}
          </div>
          <div class="vault-item-sub">
            <span>${b.tag}</span>
            <span class="${isEquipped ? 'status-eq' : unlocked ? 'status-own' : ''}">${isEquipped ? '✓ 已裝備' : unlocked ? '已擁有' : isSelected ? '預覽中' : '未解鎖'}</span>
          </div>
        `;
        item.onclick = () => {
          this.cb.onUiClick();
          this.previewBroomId = b.id;
          this.renderBroomVault();
          this.notifyVaultPreview();
        };
        list.appendChild(item);
      }

      const eqBroom = BROOMS[this.config.broom];
      const renderDeltaBar = (label: string, val: number, base: number) => {
        const diff = val - base;
        const minV = Math.min(val, base);
        const deltaCls = diff > 0 ? 'pos' : diff < 0 ? 'neg' : 'eq';
        const deltaText = diff > 0 ? `+${diff}` : diff < 0 ? `${diff}` : '—';
        const diffSegment =
          diff > 0
            ? `<div class="stat-val-gain" style="left:${base}%;width:${diff}%;"></div>`
            : diff < 0
              ? `<div class="stat-val-loss" style="left:${val}%;width:${-diff}%;"></div>`
              : '';
        return `
          <div class="stat-line">
            <span>${label}</span>
            <div class="stat-track-delta">
              <div class="stat-val-base" style="width:${minV}%;"></div>
              ${diffSegment}
            </div>
            <strong style="width:24px;text-align:right;color:#ffd447;">${val}</strong>
            <span class="stat-delta ${deltaCls}">${deltaText}</span>
          </div>
        `;
      };

      traitEl.textContent = curBroom.traitZh;
      statsEl.innerHTML =
        renderDeltaBar('速度 PACE', curBroom.bars.speed, eqBroom.bars.speed) +
        renderDeltaBar('靈活 AGI', curBroom.bars.agility, eqBroom.bars.agility) +
        renderDeltaBar('耐力 PHY', curBroom.bars.stamina, eqBroom.bars.stamina);

      const unlocked = this.progression.unlockedBrooms.includes(curBroom.id);
      const alreadyEquipped = this.config.broom === this.previewBroomId;
      if (!unlocked) {
        const canAfford = this.tournamentSave.galleons >= curBroom.cost;
        equipBtn.textContent = canAfford
          ? `🪙 購買並裝備「${curBroom.zhName}」（-${curBroom.cost.toLocaleString()} 金幣）`
          : `金幣不足（需 ${curBroom.cost.toLocaleString()} 金幣）`;
        equipBtn.classList.add(canAfford ? 'unlock-ready' : 'locked-poor');
      } else if (alreadyEquipped) {
        equipBtn.textContent = '✓ 已裝備此型號';
        equipBtn.classList.add('equipped');
      } else {
        equipBtn.textContent = `裝備「${curBroom.zhName}」`;
      }
      return;
    }

    if (this.vaultTab === 'trail') {
      for (const tr of Object.values(HARD_LIGHT_TRAILS)) {
        const unlocked = this.progression.unlockedHardLightTrails.includes(tr.id);
        const isSelected = (this.previewCosmetics.hardLightTrail || 'azure') === tr.id;
        const isEquipped = (this.config.cosmetics.hardLightTrail || 'azure') === tr.id;
        const item = document.createElement('button');
        item.className = `vault-item ${isSelected ? 'selected' : ''} ${unlocked ? '' : 'locked'}`;
        item.innerHTML = `
          <div class="vault-item-top">
            <span class="vault-swatch-row"><span class="vault-swatch" style="background:${tr.swatchCss};box-shadow:0 0 10px ${tr.primaryHex};"></span><span>${tr.zhName}</span></span>
            ${unlocked ? '' : `<span class="vault-cost-badge">🪙 ${tr.cost.toLocaleString()}</span>`}
          </div>
          <div class="vault-item-sub">
            <span>${tr.enName}</span>
            <span class="${isEquipped ? 'status-eq' : unlocked ? 'status-own' : ''}">${isEquipped ? '✓ 已裝備' : unlocked ? '已擁有' : isSelected ? '預覽中' : '未解鎖'}</span>
          </div>
        `;
        item.onclick = () => {
          this.cb.onUiClick();
          this.previewCosmetics.hardLightTrail = tr.id;
          this.renderBroomVault();
          this.notifyVaultPreview();
        };
        list.appendChild(item);
      }

      traitEl.textContent = curHlTrail.descZh;
      statsEl.innerHTML = `
        <div class="vault-loadout-summary">
          <span class="vault-chip">⚡ 硬光尾跡：${curHlTrail.zhName}</span>
          <span class="vault-chip">💫 入球光環：${curGoalVfx.zhName}</span>
        </div>
      `;

      const unlocked = this.progression.unlockedHardLightTrails.includes(curHlTrail.id);
      const equipped = (this.config.cosmetics.hardLightTrail || 'azure') === curHlTrail.id;
      if (!unlocked) {
        const canAfford = this.tournamentSave.galleons >= curHlTrail.cost;
        equipBtn.textContent = canAfford
          ? `🪙 解鎖並裝備（-${curHlTrail.cost.toLocaleString()} 金幣）`
          : `金幣不足（需 ${curHlTrail.cost.toLocaleString()} 金幣）`;
        equipBtn.classList.add(canAfford ? 'unlock-ready' : 'locked-poor');
      } else if (equipped) {
        equipBtn.textContent = '✓ 已裝備此硬光尾跡';
        equipBtn.classList.add('equipped');
      } else {
        equipBtn.textContent = `裝備「${curHlTrail.zhName}」`;
      }
      return;
    }

    if (this.vaultTab === 'goalvfx') {
      for (const gv of Object.values(HARD_LIGHT_GOAL_VFX)) {
        const unlocked = this.progression.unlockedGoalVfx.includes(gv.id);
        const isSelected = (this.previewCosmetics.goalVfx || 'azure') === gv.id;
        const isEquipped = (this.config.cosmetics.goalVfx || 'azure') === gv.id;
        const item = document.createElement('button');
        item.className = `vault-item ${isSelected ? 'selected' : ''} ${unlocked ? '' : 'locked'}`;
        item.innerHTML = `
          <div class="vault-item-top">
            <span class="vault-swatch-row"><span class="vault-swatch" style="background:${gv.swatchCss};box-shadow:0 0 10px ${gv.primaryHex};"></span><span>${gv.zhName}</span></span>
            ${unlocked ? '' : `<span class="vault-cost-badge">🪙 ${gv.cost.toLocaleString()}</span>`}
          </div>
          <div class="vault-item-sub">
            <span>${gv.enName}</span>
            <span class="${isEquipped ? 'status-eq' : unlocked ? 'status-own' : ''}">${isEquipped ? '✓ 已裝備' : unlocked ? '已擁有' : isSelected ? '預覽中' : '未解鎖'}</span>
          </div>
        `;
        item.onclick = () => {
          this.cb.onUiClick();
          this.previewCosmetics.goalVfx = gv.id;
          this.renderBroomVault();
          this.notifyVaultPreview();
        };
        list.appendChild(item);
      }

      traitEl.textContent = curGoalVfx.descZh;
      statsEl.innerHTML = `
        <div class="vault-loadout-summary">
          <span class="vault-chip">💫 入球光環：${curGoalVfx.zhName}</span>
          <span class="vault-chip">⚡ 硬光尾跡：${curHlTrail.zhName}</span>
        </div>
      `;

      const unlocked = this.progression.unlockedGoalVfx.includes(curGoalVfx.id);
      const equipped = (this.config.cosmetics.goalVfx || 'azure') === curGoalVfx.id;
      if (!unlocked) {
        const canAfford = this.tournamentSave.galleons >= curGoalVfx.cost;
        equipBtn.textContent = canAfford
          ? `🪙 解鎖並裝備（-${curGoalVfx.cost.toLocaleString()} 金幣）`
          : `金幣不足（需 ${curGoalVfx.cost.toLocaleString()} 金幣）`;
        equipBtn.classList.add(canAfford ? 'unlock-ready' : 'locked-poor');
      } else if (equipped) {
        equipBtn.textContent = '✓ 已裝備此入球光環';
        equipBtn.classList.add('equipped');
      } else {
        equipBtn.textContent = `裝備「${curGoalVfx.zhName}」`;
      }
      return;
    }

    const renderCosmeticSummary = () => `
      <div class="vault-loadout-summary">
        <span class="vault-chip">🪵 ${curWood.zhName}</span>
        <span class="vault-chip">🌪️ ${curTail.zhName}</span>
        <span class="vault-chip">✨ ${curRune.zhName}</span>
      </div>
    `;

    const renderWardrobeSummary = () => `
      <div class="vault-loadout-summary">
        <span class="vault-chip">🏛️ ${curHouse.zhName} (${curHouse.enName})</span>
        <span class="vault-chip">🧥 ${curRobe.zhName}</span>
        <span class="vault-chip">🛡️ ${curCrest.zhName}</span>
      </div>
    `;

    if (this.vaultTab === 'wood') {
      for (const w of Object.values(WOOD_FINISHES)) {
        const unlocked = this.progression.unlockedWoods.includes(w.id);
        const isSelected = this.previewCosmetics.wood === w.id;
        const isEquipped = this.config.cosmetics.wood === w.id;
        const item = document.createElement('button');
        item.className = `vault-item ${isSelected ? 'selected' : ''} ${unlocked ? '' : 'locked'}`;
        item.innerHTML = `
          <div class="vault-item-top">
            <span class="vault-swatch-row"><span class="vault-swatch" style="background:${w.swatchCss};"></span><span>${w.zhName}</span></span>
            ${unlocked ? '' : `<span class="vault-cost-badge">🔒 ${w.cost}</span>`}
          </div>
          <div class="vault-item-sub">
            <span>${w.tag}</span>
            <span class="${isEquipped ? 'status-eq' : unlocked ? 'status-own' : ''}">${isEquipped ? '✓ 已裝備' : unlocked ? '已擁有' : isSelected ? '預覽中' : '未解鎖'}</span>
          </div>
        `;
        item.onclick = () => {
          this.cb.onUiClick();
          this.previewCosmetics.wood = w.id;
          this.renderBroomVault();
          this.notifyVaultPreview();
        };
        list.appendChild(item);
      }

      traitEl.textContent = curWood.descZh;
      statsEl.innerHTML = renderCosmeticSummary();

      const unlocked = this.progression.unlockedWoods.includes(curWood.id);
      const equipped = this.config.cosmetics.wood === curWood.id;
      if (!unlocked) {
        const canAfford = this.progression.starlightPoints >= curWood.cost;
        equipBtn.textContent = canAfford
          ? `✨ 解鎖並裝備（-${curWood.cost} 魔力）`
          : `魔力不足（需 ${curWood.cost} 點）`;
        equipBtn.classList.add(canAfford ? 'unlock-ready' : 'locked-poor');
      } else if (equipped) {
        equipBtn.textContent = '✓ 已裝備此木質';
        equipBtn.classList.add('equipped');
      } else {
        equipBtn.textContent = `裝備「${curWood.zhName}」`;
      }
      return;
    }

    if (this.vaultTab === 'tail') {
      for (const t of Object.values(TAIL_STYLES)) {
        const unlocked = this.progression.unlockedTails.includes(t.id);
        const isSelected = this.previewCosmetics.tail === t.id;
        const isEquipped = this.config.cosmetics.tail === t.id;
        const item = document.createElement('button');
        item.className = `vault-item ${isSelected ? 'selected' : ''} ${unlocked ? '' : 'locked'}`;
        item.innerHTML = `
          <div class="vault-item-top">
            <span class="vault-swatch-row"><span class="vault-swatch" style="background:${t.swatchCss};"></span><span>${t.zhName}</span></span>
            ${unlocked ? '' : `<span class="vault-cost-badge">🔒 ${t.cost}</span>`}
          </div>
          <div class="vault-item-sub">
            <span>${t.tag}</span>
            <span class="${isEquipped ? 'status-eq' : unlocked ? 'status-own' : ''}">${isEquipped ? '✓ 已裝備' : unlocked ? '已擁有' : isSelected ? '預覽中' : '未解鎖'}</span>
          </div>
        `;
        item.onclick = () => {
          this.cb.onUiClick();
          this.previewCosmetics.tail = t.id;
          this.renderBroomVault();
          this.notifyVaultPreview();
        };
        list.appendChild(item);
      }

      traitEl.textContent = curTail.descZh;
      statsEl.innerHTML = renderCosmeticSummary();

      const unlocked = this.progression.unlockedTails.includes(curTail.id);
      const equipped = this.config.cosmetics.tail === curTail.id;
      if (!unlocked) {
        const canAfford = this.progression.starlightPoints >= curTail.cost;
        equipBtn.textContent = canAfford
          ? `✨ 解鎖並裝備（-${curTail.cost} 魔力）`
          : `魔力不足（需 ${curTail.cost} 點）`;
        equipBtn.classList.add(canAfford ? 'unlock-ready' : 'locked-poor');
      } else if (equipped) {
        equipBtn.textContent = '✓ 已裝備此尾羽';
        equipBtn.classList.add('equipped');
      } else {
        equipBtn.textContent = `裝備「${curTail.zhName}」`;
      }
      return;
    }

    if (this.vaultTab === 'rune') {
      for (const r of Object.values(RUNE_STYLES)) {
        const unlocked = this.progression.unlockedRunes.includes(r.id);
        const isSelected = this.previewCosmetics.rune === r.id;
        const isEquipped = this.config.cosmetics.rune === r.id;
        const item = document.createElement('button');
        item.className = `vault-item ${isSelected ? 'selected' : ''} ${unlocked ? '' : 'locked'}`;
        item.innerHTML = `
          <div class="vault-item-top">
            <span class="vault-swatch-row"><span class="vault-swatch" style="background:${r.swatchCss};box-shadow:0 0 8px ${r.runeColorHex};"></span><span>${r.zhName}</span></span>
            ${unlocked ? '' : `<span class="vault-cost-badge">🔒 ${r.cost}</span>`}
          </div>
          <div class="vault-item-sub">
            <span>${r.tag}</span>
            <span class="${isEquipped ? 'status-eq' : unlocked ? 'status-own' : ''}">${isEquipped ? '✓ 已裝備' : unlocked ? '已擁有' : isSelected ? '預覽中' : '未解鎖'}</span>
          </div>
        `;
        item.onclick = () => {
          this.cb.onUiClick();
          this.previewCosmetics.rune = r.id;
          this.renderBroomVault();
          this.notifyVaultPreview();
        };
        list.appendChild(item);
      }

      traitEl.textContent = curRune.descZh;
      statsEl.innerHTML = renderCosmeticSummary();

      const unlocked = this.progression.unlockedRunes.includes(curRune.id);
      const equipped = this.config.cosmetics.rune === curRune.id;
      if (!unlocked) {
        const canAfford = this.progression.starlightPoints >= curRune.cost;
        equipBtn.textContent = canAfford
          ? `✨ 解鎖並裝備（-${curRune.cost} 魔力）`
          : `魔力不足（需 ${curRune.cost} 點）`;
        equipBtn.classList.add(canAfford ? 'unlock-ready' : 'locked-poor');
      } else if (equipped) {
        equipBtn.textContent = '✓ 已裝備此銘文';
        equipBtn.classList.add('equipped');
      } else {
        equipBtn.textContent = `裝備「${curRune.zhName}」`;
      }
      return;
    }

    if (this.vaultTab === 'robe') {
      for (const rb of Object.values(ROBE_STYLES)) {
        const unlocked = this.progression.unlockedRobes.includes(rb.id);
        const isSelected = this.previewCosmetics.robe === rb.id;
        const isEquipped = this.config.cosmetics.robe === rb.id;
        const swatchBg =
          rb.id === 'captain'
            ? `linear-gradient(135deg, #ffd84d 0%, ${curHouse.primaryHex} 55%, #6e4508 100%)`
            : rb.id === 'vice_captain'
              ? `linear-gradient(135deg, #e8f2ff 0%, ${curHouse.primaryHex} 55%, #23334d 100%)`
              : `linear-gradient(135deg, ${curHouse.secondaryHex} 0%, ${curHouse.primaryHex} 60%, #101828 100%)`;
        const rankPill =
          rb.id === 'captain'
            ? `<span class="vault-rank-badge captain">正隊長 C</span>`
            : rb.id === 'vice_captain'
              ? `<span class="vault-rank-badge vice">副隊長 VC</span>`
              : '';
        const item = document.createElement('button');
        item.className = `vault-item ${isSelected ? 'selected' : ''} ${unlocked ? '' : 'locked'}`;
        item.innerHTML = `
          <div class="vault-item-top">
            <span class="vault-swatch-row"><span class="vault-swatch" style="background:${swatchBg};"></span><span>${curHouse.enName} ${rb.zhName}</span></span>
            ${unlocked ? rankPill : `<span class="vault-cost-badge">🔒 ${rb.cost}</span>`}
          </div>
          <div class="vault-item-sub">
            <span>${curHouse.zhName}・${rb.tag}</span>
            <span class="${isEquipped ? 'status-eq' : unlocked ? 'status-own' : ''}">${isEquipped ? '✓ 已裝備' : unlocked ? '已擁有' : isSelected ? '預覽中' : '未解鎖'}</span>
          </div>
        `;
        item.onclick = () => {
          this.cb.onUiClick();
          this.previewCosmetics.robe = rb.id;
          this.renderBroomVault();
          this.notifyVaultPreview();
        };
        list.appendChild(item);
      }

      traitEl.textContent = curRobe.descZh;
      statsEl.innerHTML = renderWardrobeSummary();

      const unlocked = this.progression.unlockedRobes.includes(curRobe.id);
      const equipped = this.config.cosmetics.robe === curRobe.id;
      if (!unlocked) {
        const canAfford = this.progression.starlightPoints >= curRobe.cost;
        equipBtn.textContent = canAfford
          ? `✨ 解鎖並裝備（-${curRobe.cost} 魔力）`
          : `魔力不足（需 ${curRobe.cost} 點）`;
        equipBtn.classList.add(canAfford ? 'unlock-ready' : 'locked-poor');
      } else if (equipped) {
        equipBtn.textContent = '✓ 已裝備此法袍';
        equipBtn.classList.add('equipped');
      } else {
        equipBtn.textContent = `裝備「${curRobe.zhName}」`;
      }
      return;
    }

    // Crest tab (學院徽章)
    for (const c of Object.values(CREST_STYLES)) {
      const unlocked = this.progression.unlockedCrests.includes(c.id);
      const isSelected = this.previewCosmetics.crest === c.id;
      const isEquipped = this.config.cosmetics.crest === c.id;
      const item = document.createElement('button');
      item.className = `vault-item ${isSelected ? 'selected' : ''} ${unlocked ? '' : 'locked'}`;
      item.innerHTML = `
        <div class="vault-item-top">
          <span class="vault-swatch-row"><span class="vault-crest-svg">${this.renderCrestSVG(curHouse.id, c.id)}</span><span>${c.zhName}</span></span>
          ${unlocked ? '' : `<span class="vault-cost-badge">🔒 ${c.cost}</span>`}
        </div>
        <div class="vault-item-sub">
          <span>${curHouse.enName}・${c.tag}</span>
          <span class="${isEquipped ? 'status-eq' : unlocked ? 'status-own' : ''}">${isEquipped ? '✓ 已裝備' : unlocked ? '已擁有' : isSelected ? '預覽中' : '未解鎖'}</span>
        </div>
      `;
      item.onclick = () => {
        this.cb.onUiClick();
        this.previewCosmetics.crest = c.id;
        this.renderBroomVault();
        this.notifyVaultPreview();
      };
      list.appendChild(item);
    }

    traitEl.textContent = curCrest.descZh;
    statsEl.innerHTML = renderWardrobeSummary();

    const unlocked = this.progression.unlockedCrests.includes(curCrest.id);
    const equipped = this.config.cosmetics.crest === curCrest.id;
    if (!unlocked) {
      const canAfford = this.progression.starlightPoints >= curCrest.cost;
      equipBtn.textContent = canAfford
        ? `✨ 解鎖並裝備（-${curCrest.cost} 魔力）`
        : `魔力不足（需 ${curCrest.cost} 點）`;
      equipBtn.classList.add(canAfford ? 'unlock-ready' : 'locked-poor');
    } else if (equipped) {
      equipBtn.textContent = '✓ 已裝備此徽章';
      equipBtn.classList.add('equipped');
    } else {
      equipBtn.textContent = `裝備「${curCrest.zhName}」`;
    }
  }

  private renderHouseSwitcher(): void {
    const list = document.getElementById('house-switch-list')!;
    const houses = Object.values(HOUSES);
    const activeCrest = this.config.cosmetics.crest || 'classic';
    list.innerHTML = '';
    for (const h of houses) {
      const btn = document.createElement('button');
      const isSelected = this.config.homeHouse === h.id;
      const accentBorder = h.id === 'TERRA' ? '#f5be2e' : h.secondaryHex;
      btn.className = `house-card ${isSelected ? 'selected' : ''}`;
      btn.style.background = h.bannerGradient;
      btn.style.borderColor = isSelected ? '#ffd447' : `${accentBorder}88`;
      btn.innerHTML = `
        <div class="house-crest-mini" style="border-color:${accentBorder};">${this.renderCrestSVG(h.id, activeCrest)}</div>
        <div class="house-card-meta">
          <div class="house-card-title-row">
            <span class="house-card-zh">${h.zhName}</span>
            <span class="house-card-en" style="color:${accentBorder};">${h.enName}</span>
            ${isSelected ? '<span class="house-active-pill">✓ 代表中</span>' : ''}
          </div>
          <div class="house-card-emblem">${h.emblemZh} <span class="en">• ${h.emblemEn}</span></div>
          <div class="house-card-motto">${h.mottoZh} <span class="en">| ${h.mottoEn}</span></div>
        </div>
      `;
      btn.onclick = () => {
        this.cb.onUiClick();
        this.config.homeHouse = h.id as HouseId;
        if (this.config.awayHouse === h.id) {
          this.config.awayHouse = houses.find((x) => x.id !== h.id)!.id;
        }
        this.syncLobbyHeader();
        this.renderHouseSwitcher();
        this.rerenderSetupUI?.();
        this.cb.onConfigChanged(this.cloneConfig());
      };
      list.appendChild(btn);
    }

    // Quick Robe rank selector inside House & Appearance modal
    const robeBox = document.getElementById('house-robe-quick');
    if (robeBox) {
      robeBox.innerHTML = '';
      for (const rb of Object.values(ROBE_STYLES)) {
        const b = document.createElement('button');
        b.className = `opt-btn ${this.config.cosmetics.robe === rb.id ? 'selected' : ''}`;
        b.style.textAlign = 'center';
        b.innerHTML = `<span>${rb.shortZh}</span><span class="en">${rb.rankBadge || 'STD'}</span>`;
        b.onclick = () => {
          this.cb.onUiClick();
          this.config.cosmetics.robe = rb.id;
          this.previewCosmetics.robe = rb.id;
          this.syncLobbyHeader();
          this.renderHouseSwitcher();
          this.cb.onConfigChanged(this.cloneConfig());
        };
        robeBox.appendChild(b);
      }
    }
  }

  private renderSettingsModal(): void {
    // Sync left category tab highlight
    document.querySelectorAll('#settings-sidebar .settings-cat-btn').forEach((btn) => {
      const tab = (btn as HTMLElement).dataset.stab as SettingsTab;
      btn.classList.toggle('active', tab === this.activeSettingsTab);
    });

    const panel = document.getElementById('settings-main-panel');
    if (!panel) return;
    panel.innerHTML = '';

    const s = this.draftSettings;

    const addSegmentedRow = <T extends string | number>(
      label: string,
      hint: string,
      options: Array<{ value: T; label: string }>,
      current: T,
      onChange: (val: T) => void
    ) => {
      const row = document.createElement('div');
      row.className = 'setting-row';
      row.innerHTML = `<div class="setting-label-col"><span class="setting-label">${label}</span>${hint ? `<span class="setting-hint">${hint}</span>` : ''}</div>`;
      const group = document.createElement('div');
      group.className = 'seg-pill-group';
      for (const opt of options) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `seg-pill-btn ${current === opt.value ? 'active' : ''}`;
        b.textContent = opt.label;
        b.onclick = () => {
          this.cb.onUiClick();
          onChange(opt.value);
          this.renderSettingsModal();
        };
        group.appendChild(b);
      }
      row.appendChild(group);
      panel.appendChild(row);
    };

    const addToggleRow = (
      label: string,
      hint: string,
      current: boolean,
      onChange: (val: boolean) => void
    ) => {
      const row = document.createElement('div');
      row.className = 'setting-row';
      row.innerHTML = `<div class="setting-label-col"><span class="setting-label">${label}</span>${hint ? `<span class="setting-hint">${hint}</span>` : ''}</div>`;
      const wrap = document.createElement('div');
      wrap.className = 'glass-toggle-row';
      wrap.innerHTML = `
        <div class="glass-switch ${current ? 'on' : ''}"></div>
        <span class="toggle-status-txt ${current ? '' : 'off'}">${current ? '已啟用' : '已關閉'}</span>
      `;
      wrap.onclick = () => {
        this.cb.onUiClick();
        onChange(!current);
        this.renderSettingsModal();
      };
      row.appendChild(wrap);
      panel.appendChild(row);
    };

    const addSliderRow = (
      label: string,
      hint: string,
      current: number,
      onChange: (val: number) => void
    ) => {
      const row = document.createElement('div');
      row.className = 'setting-row';
      row.innerHTML = `<div class="setting-label-col"><span class="setting-label">${label}</span>${hint ? `<span class="setting-hint">${hint}</span>` : ''}</div>`;
      const wrap = document.createElement('div');
      wrap.className = 'glass-slider-wrap';
      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '0';
      slider.max = '100';
      slider.step = '1';
      slider.value = String(current);
      slider.className = 'glass-slider';
      const valSpan = document.createElement('span');
      valSpan.className = 'glass-slider-val';
      valSpan.textContent = `${current}%`;
      slider.oninput = () => {
        const v = Number(slider.value);
        valSpan.textContent = `${v}%`;
        onChange(v);
      };
      wrap.appendChild(slider);
      wrap.appendChild(valSpan);
      row.appendChild(wrap);
      panel.appendChild(row);
    };

    if (this.activeSettingsTab === 'controls') {
      addSegmentedRow(
        '虛擬搖桿模式',
        '浮動模式會跟隨手指觸碰點出現，固定模式鎖定左下角',
        [
          { value: 'floating', label: '浮動' },
          { value: 'fixed', label: '固定' },
        ],
        s.joystickMode,
        (v) => { s.joystickMode = v; }
      );
      addSegmentedRow(
        '自動切換球員',
        '傳球或失去控球時自動切換至最接近魔球的隊友',
        [
          { value: 'on', label: '開' },
          { value: 'off', label: '關' },
        ],
        s.autoSwitchPlayer ? 'on' : 'off',
        (v) => { s.autoSwitchPlayer = v === 'on'; }
      );
      addToggleRow('手勢滑動出招', '在右下「衝刺 / 花式」掣四方向滑動觸發空中花式', s.gestureSkillSwipe, (v) => {
        s.gestureSkillSwipe = v;
      });
      addToggleRow('螢幕畫線射門（開／關）', '持球或十二碼進攻時，在球場中央至上方空白區直接劃線即可射門與控制 3D 弧線', s.swipeToShoot, (v) => {
        s.swipeToShoot = v;
      });
      addToggleRow('360° 自由翻轉回環', '解除俯仰角鎖定，允許無限制 360° 垂直翻轉特技', s.free360Loop, (v) => {
        s.free360Loop = v;
      });
      addToggleRow('倒飛自動回正', '放開方向操作 0.6 秒後自動平滑回正至水平姿態', s.invertedAutoLevel, (v) => {
        s.invertedAutoLevel = v;
      });
      addSliderRow('操控靈敏度', '調整魔掃俯仰與轉向反應速度（0–100%）', s.sensitivity, (v) => {
        s.sensitivity = v;
      });
      addSegmentedRow<1 | 2 | 3>(
        '默認比賽鏡頭',
        '開賽時自動套用的預設視角',
        [
          { value: 1, label: '第三人稱追尾' },
          { value: 2, label: 'FC TV 轉播' },
          { value: 3, label: '高空戰術' },
        ],
        s.defaultCamera,
        (v) => { s.defaultCamera = v; }
      );
    } else if (this.activeSettingsTab === 'graphics') {
      addSegmentedRow(
        '畫質等級',
        '調整渲染解析度與動態陰影品質',
        [
          { value: 'high', label: '高' },
          { value: 'medium', label: '中' },
          { value: 'low', label: '省電' },
        ],
        s.quality,
        (v) => { s.quality = v; }
      );
      addToggleRow('Bloom 魔法輝光特效', '魔掃尾焰、星輝球與射門光軌的泛光輝光效果', s.bloomEnabled, (v) => {
        s.bloomEnabled = v;
      });
      addToggleRow('天氣粒子特效', '開啟暴雨雨滴、暴雪雪花與低空飛沫特效', s.weatherParticles, (v) => {
        s.weatherParticles = v;
      });
      addSegmentedRow<60 | 30>(
        '幀率上限',
        '平板或行動裝置可選擇 30 FPS 以降低發熱與耗電',
        [
          { value: 60, label: '60 FPS' },
          { value: 30, label: '30 FPS' },
        ],
        s.fpsCap,
        (v) => { s.fpsCap = v; }
      );
      addSegmentedRow<TimeOfDay>(
        '球場時間（大廳預覽）',
        '即時切換背景 3D 球場日照氛圍',
        [
          { value: 'morning', label: TIME_ZH.morning },
          { value: 'dusk', label: TIME_ZH.dusk },
          { value: 'night', label: TIME_ZH.night },
        ],
        this.config.timeOfDay,
        (v) => {
          this.config.timeOfDay = v;
          this.rerenderSetupUI?.();
          this.cb.onConfigChanged(this.cloneConfig());
        }
      );
      addSegmentedRow<WeatherType>(
        '球場天氣（大廳預覽）',
        '即時切換晴天、暴雨雷電或下雪效果',
        [
          { value: 'clear', label: WEATHER_ZH.clear },
          { value: 'storm', label: WEATHER_ZH.storm },
          { value: 'snow', label: WEATHER_ZH.snow },
        ],
        this.config.weather,
        (v) => {
          this.config.weather = v;
          this.rerenderSetupUI?.();
          this.cb.onConfigChanged(this.cloneConfig());
        }
      );
    } else if (this.activeSettingsTab === 'camera') {
      addSliderRow(
        '鏡頭滑動靈敏度（Camera Swipe Sensitivity）',
        '調整空白區域單指滑動 360° 環顧視角的旋轉靈敏度（0–100%，即時生效）',
        s.cameraSwipeSensitivity,
        (v) => {
          s.cameraSwipeSensitivity = v;
          this.settings.cameraSwipeSensitivity = v;
          this.config.settings = { ...this.settings };
          this.cb.onSettingsChanged({ ...this.settings });
        }
      );
      addToggleRow(
        '鬆手自動回正鏡頭（Auto-Recenter Camera）',
        '向前飛行鬆開手指 1.8 秒後自動平滑轉回正後方（關閉可長駐側／後方視角，雙擊空白處仍可即刻回正）',
        s.autoRecenterCamera,
        (v) => {
          s.autoRecenterCamera = v;
          this.settings.autoRecenterCamera = v;
          this.config.settings = { ...this.settings };
          this.cb.onSettingsChanged({ ...this.settings });
        }
      );
      addToggleRow('埋門動態拉角', '持球接近對手三環球門時自動斜向拉開射門視野', s.attackDynamicAngle, (v) => {
        s.attackDynamicAngle = v;
      });
      addToggleRow('高速動態 FOV 拉闊', '衝刺俯衝與花式動作時動態拉闊廣角增強極速感', s.dynamicFov, (v) => {
        s.dynamicFov = v;
      });
      addToggleRow('入球慶祝特寫', '進球瞬間切換至近距離 3D 空中環繞慶祝鏡頭', s.goalCelebrationCam, (v) => {
        s.goalCelebrationCam = v;
      });
    } else {
      addSliderRow('主音量（Master）', '即時控制整體音樂與賽事音效總輸出音量', s.masterVolume, (v) => {
        s.masterVolume = v;
        this.settings.masterVolume = v;
        this.config.settings = { ...this.settings };
        this.cb.onSettingsChanged({ ...this.settings });
      });
      addSliderRow('環境與觀眾席音效（Ambience）', '即時控制觀眾席氛圍、暴雨細雨與雷鳴音效比例', s.ambientVolume, (v) => {
        s.ambientVolume = v;
        this.settings.ambientVolume = v;
        this.config.settings = { ...this.settings };
        this.cb.onSettingsChanged({ ...this.settings });
      });
      addSliderRow('賽事與動作音效（SFX）', '即時控制射門、傳球、花式動作、球門撞框與介面點擊音效', s.sfxVolume, (v) => {
        s.sfxVolume = v;
        this.settings.sfxVolume = v;
        this.config.settings = { ...this.settings };
        this.cb.onSettingsChanged({ ...this.settings });
      });
      addSliderRow('飛行與呼吸聲', '即時控制飛梭破風氣流與衝刺喘息音效比例', s.flightBreathVolume, (v) => {
        s.flightBreathVolume = v;
        this.settings.flightBreathVolume = v;
        this.config.settings = { ...this.settings };
        this.cb.onSettingsChanged({ ...this.settings });
      });
      addToggleRow('中文文字旁述欄', '在比賽畫面頂部中央顯示即時繁體中文賽況字幕', s.zhTextCommentary, (v) => {
        s.zhTextCommentary = v;
        this.settings.zhTextCommentary = v;
        this.config.settings = { ...this.settings };
        this.applyCommentaryVisibility();
        this.cb.onSettingsChanged({ ...this.settings });
      });
    }
    this.syncAudioLabels();
  }

  private bind360DragStage(el: HTMLElement | null): void {
    if (!el) return;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    el.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });
    el.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      this.cb.onBroomDrag(dx, dy);
    });
    const endDrag = () => { dragging = false; };
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
  }

  private buildLobbyUI(): void {
    // Loading screen tap to unlock audio & enter lobby
    const enterFromLoading = () => {
      if (!this.loadingReady) {
        this.loadingProgress = 100;
        this.loadingReady = true;
        this.loadingFill.style.width = '100%';
        this.loadingPct.textContent = '100%';
      }
      this.cb.onEnterLobby();
    };
    this.loadingOverlay.addEventListener('pointerdown', enterFromLoading);
    this.loadingOverlay.addEventListener('keydown', (e) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        enterFromLoading();
      }
    });

    // Home Lobby 3 Main Cards
    document.getElementById('card-my-team')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('lineup');
    };
    document.getElementById('card-play')!.onclick = () => {
      this.cb.onUiClick();
      this.rerenderSetupUI?.();
      this.cb.onOpenSetup();
    };
    document.getElementById('card-training')!.onclick = () => {
      this.cb.onUiClick();
      this.cb.onStartTraining(this.cloneConfig());
    };
    document.getElementById('card-club')?.addEventListener('click', () => {
      this.cb.onUiClick();
      this.setLobbySubView('club');
    });
    document.getElementById('btn-club-back')?.addEventListener('click', () => {
      this.cb.onUiClick();
      this.setLobbySubView('none');
    });
    document.getElementById('btn-club-to-lineup')?.addEventListener('click', () => {
      this.cb.onUiClick();
      this.setLobbySubView('lineup');
    });
    document.querySelectorAll('#club-tabs-bar .club-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onUiClick();
        const tab = (btn as HTMLElement).dataset.clubTab as ClubTab;
        if (tab) {
          this.clubTab = tab;
          this.renderClubManagerModal();
        }
      });
    });
    document.getElementById('card-legends')?.addEventListener('click', () => {
      this.cb.onUiClick();
      this.setLobbySubView('legends');
    });
    document.getElementById('btn-legends-back')?.addEventListener('click', () => {
      this.cb.onUiClick();
      this.setLobbySubView('none');
    });
    document.getElementById('card-worldcup')?.addEventListener('click', () => {
      this.cb.onUiClick();
      this.setLobbySubView('worldcup');
    });
    document.getElementById('card-housecup')?.addEventListener('click', () => {
      this.cb.onUiClick();
      this.setLobbySubView('housecup');
    });
    document.getElementById('btn-worldcup-back')?.addEventListener('click', () => {
      this.cb.onUiClick();
      this.setLobbySubView('none');
    });
    document.getElementById('btn-wc-reset')?.addEventListener('click', () => {
      this.cb.onUiClick();
      this.resetWorldCup();
    });
    document.getElementById('btn-housecup-back')?.addEventListener('click', () => {
      this.cb.onUiClick();
      this.setLobbySubView('none');
    });
    document.getElementById('btn-hc-reset')?.addEventListener('click', () => {
      this.cb.onUiClick();
      this.resetHouseCup();
    });

    // Home Lobby Left Vertical Shortcut Rail
    document.getElementById('rail-club')?.addEventListener('click', () => {
      this.cb.onUiClick();
      this.setLobbySubView('club');
    });
    document.getElementById('rail-brooms')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('brooms');
    };
    document.getElementById('rail-house')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('house');
    };
    document.getElementById('rail-controls')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('controls');
    };
    document.getElementById('rail-settings')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('settings');
    };

    // Home Lobby Bottom 5-Tab Navigation Bar
    document.querySelectorAll('#lobby-bottom-nav .bnav-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = (btn as HTMLElement).dataset.bnav as LobbySubView;
        this.cb.onUiClick();
        this.setLobbySubView(target || 'none');
      });
    });

    // Lobby Topbar controls
    document.getElementById('btn-lobby-sfx')!.onclick = () => {
      this.sfxMuted = this.cb.onToggleMute();
      this.syncAudioLabels();
    };
    document.getElementById('btn-lobby-settings')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('settings');
    };

    // Lineup Quick Actions & Header Buttons
    document.getElementById('btn-lineup-back')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('none');
    };
    document.getElementById('btn-lineup-to-brooms')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('brooms');
    };
    document.getElementById('btn-lineup-to-settings')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('settings');
    };
    document.getElementById('btn-lineup-plan')!.onclick = () => {
      this.cb.onUiClick();
      this.tacticPlanIdx = (this.tacticPlanIdx + 1) % TACTIC_PLANS.length;
      this.renderLineupScreen();
      this.showToast(`📋 比賽計劃已切換：${TACTIC_PLANS[this.tacticPlanIdx]}`);
    };
    document.getElementById('btn-lineup-auto')!.onclick = () => {
      this.cb.onUiClick();
      this.autoArrangeLineup();
    };
    document.getElementById('btn-lineup-subs')!.onclick = () => {
      this.cb.onUiClick();
      this.openLineupBench();
    };
    document.getElementById('btn-lineup-edit')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('house');
    };
    document.getElementById('btn-bench-close')!.onclick = () => {
      this.cb.onUiClick();
      document.getElementById('lineup-bench-overlay')?.classList.remove('open');
    };

    // Skill Moves Screen Buttons
    document.getElementById('btn-skills-back')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('none');
    };
    document.getElementById('btn-skills-to-settings')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('settings');
    };
    document.getElementById('btn-skill-center-play')!.onclick = () => {
      this.cb.onUiClick();
      const move = this.config.skillSlots[this.selectedSkillDir];
      const sk = SKILL_MOVES[move];
      const banner = document.getElementById('skill-preview-banner');
      if (banner) banner.textContent = `${sk.icon} 正在 3D 示範：${sk.zhName}`;
      this.cb.onPreviewSkillMove(move);
    };
    document.getElementById('subnav-skills-house')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('house');
    };
    document.getElementById('subnav-skills-lineup')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('lineup');
    };
    document.getElementById('btn-skill-picker-close')!.onclick = () => {
      this.cb.onUiClick();
      document.getElementById('skill-picker-overlay')?.classList.remove('open');
    };

    // Brooms, House, Controls close/back buttons
    document.getElementById('btn-brooms-back')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('none');
    };
    document.getElementById('btn-house-back')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('none');
    };
    document.getElementById('btn-controls-close')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('none');
    };

    // Game Settings Screen Buttons
    document.getElementById('btn-settings-back')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('none');
    };
    document.getElementById('btn-settings-close')!.onclick = () => {
      this.cb.onUiClick();
      this.setLobbySubView('none');
    };
    document.getElementById('btn-settings-sfx-quick')!.onclick = () => {
      this.sfxMuted = this.cb.onToggleMute();
      this.syncAudioLabels();
    };
    document.querySelectorAll('#settings-sidebar .settings-cat-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn as HTMLElement).dataset.stab as SettingsTab;
        if (!tab || tab === this.activeSettingsTab) return;
        this.cb.onUiClick();
        this.activeSettingsTab = tab;
        this.renderSettingsModal();
      });
    });
    document.getElementById('btn-settings-reset')!.onclick = () => {
      this.cb.onUiClick();
      this.draftSettings = { ...DEFAULT_GAME_SETTINGS };
      this.renderSettingsModal();
      this.showToast('↺ 已重設為預設值（請按「套用設定」保存）');
    };
    document.getElementById('btn-settings-apply')!.onclick = () => {
      this.cb.onUiClick();
      this.settings = { ...this.draftSettings };
      this.config.settings = { ...this.settings };
      this.applyCommentaryVisibility();
      this.syncAudioLabels();
      this.cb.onSettingsChanged({ ...this.settings });
      this.cb.onConfigChanged(this.cloneConfig());
      this.showToast('✓ 設定已套用並保存！');
    };

    // Wardrobe & Broom Vault category tabs (Model / Wood / Tail / Rune / Robe / Crest)
    document.querySelectorAll('#vault-tabs .vault-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn as HTMLElement).dataset.tab as VaultTab;
        if (!tab || tab === this.vaultTab) return;
        this.cb.onUiClick();
        this.vaultTab = tab;
        this.renderBroomVault();
        this.notifyVaultPreview();
      });
    });

    // Equip or Purchase+Equip current workshop selection
    document.getElementById('btn-vault-equip')!.onclick = () => {
      this.cb.onUiClick();
      let configChanged = false;
      let progChanged = false;
      let coinsChanged = false;

      if (this.vaultTab === 'model') {
        const broom = BROOMS[this.previewBroomId];
        const unlocked = this.progression.unlockedBrooms.includes(broom.id);
        if (!unlocked) {
          if (this.tournamentSave.galleons < broom.cost) {
            this.showToast(`🪙 金幣不足！需要 ${broom.cost.toLocaleString()} 金幣`);
            return;
          }
          this.tournamentSave.galleons -= broom.cost;
          this.progression.unlockedBrooms.push(broom.id);
          progChanged = true;
          coinsChanged = true;
          this.showToast(`🧹 成功購買並裝備「${broom.zhName}」！`);
        }
        this.config.broom = this.previewBroomId;
        configChanged = true;
      } else if (this.vaultTab === 'trail') {
        const tr = HARD_LIGHT_TRAILS[this.previewCosmetics.hardLightTrail || 'azure'];
        const unlocked = this.progression.unlockedHardLightTrails.includes(tr.id);
        if (!unlocked) {
          if (this.tournamentSave.galleons < tr.cost) {
            this.showToast(`🪙 金幣不足！需要 ${tr.cost.toLocaleString()} 金幣`);
            return;
          }
          this.tournamentSave.galleons -= tr.cost;
          this.progression.unlockedHardLightTrails.push(tr.id);
          progChanged = true;
          coinsChanged = true;
          this.showToast(`⚡ 已解鎖並裝備「${tr.zhName}」硬光尾跡！`);
        }
        this.config.cosmetics.hardLightTrail = tr.id;
        configChanged = true;
      } else if (this.vaultTab === 'goalvfx') {
        const gv = HARD_LIGHT_GOAL_VFX[this.previewCosmetics.goalVfx || 'azure'];
        const unlocked = this.progression.unlockedGoalVfx.includes(gv.id);
        if (!unlocked) {
          if (this.tournamentSave.galleons < gv.cost) {
            this.showToast(`🪙 金幣不足！需要 ${gv.cost.toLocaleString()} 金幣`);
            return;
          }
          this.tournamentSave.galleons -= gv.cost;
          this.progression.unlockedGoalVfx.push(gv.id);
          progChanged = true;
          coinsChanged = true;
          this.showToast(`💫 已解鎖並裝備「${gv.zhName}」入球特效！`);
        }
        this.config.cosmetics.goalVfx = gv.id;
        configChanged = true;
      } else if (this.vaultTab === 'wood') {
        const wood = WOOD_FINISHES[this.previewCosmetics.wood];
        const unlocked = this.progression.unlockedWoods.includes(wood.id);
        if (!unlocked) {
          if (this.progression.starlightPoints < wood.cost) return;
          this.progression.starlightPoints -= wood.cost;
          this.progression.unlockedWoods.push(wood.id);
          progChanged = true;
        }
        this.config.cosmetics.wood = wood.id;
        configChanged = true;
      } else if (this.vaultTab === 'tail') {
        const tail = TAIL_STYLES[this.previewCosmetics.tail];
        const unlocked = this.progression.unlockedTails.includes(tail.id);
        if (!unlocked) {
          if (this.progression.starlightPoints < tail.cost) return;
          this.progression.starlightPoints -= tail.cost;
          this.progression.unlockedTails.push(tail.id);
          progChanged = true;
        }
        this.config.cosmetics.tail = tail.id;
        configChanged = true;
      } else if (this.vaultTab === 'rune') {
        const rune = RUNE_STYLES[this.previewCosmetics.rune];
        const unlocked = this.progression.unlockedRunes.includes(rune.id);
        if (!unlocked) {
          if (this.progression.starlightPoints < rune.cost) return;
          this.progression.starlightPoints -= rune.cost;
          this.progression.unlockedRunes.push(rune.id);
          progChanged = true;
        }
        this.config.cosmetics.rune = rune.id;
        configChanged = true;
      } else if (this.vaultTab === 'robe') {
        const robe = ROBE_STYLES[this.previewCosmetics.robe];
        const unlocked = this.progression.unlockedRobes.includes(robe.id);
        if (!unlocked) {
          if (this.progression.starlightPoints < robe.cost) return;
          this.progression.starlightPoints -= robe.cost;
          this.progression.unlockedRobes.push(robe.id);
          progChanged = true;
        }
        this.config.cosmetics.robe = robe.id;
        configChanged = true;
      } else if (this.vaultTab === 'crest') {
        const crest = CREST_STYLES[this.previewCosmetics.crest];
        const unlocked = this.progression.unlockedCrests.includes(crest.id);
        if (!unlocked) {
          if (this.progression.starlightPoints < crest.cost) return;
          this.progression.starlightPoints -= crest.cost;
          this.progression.unlockedCrests.push(crest.id);
          progChanged = true;
        }
        this.config.cosmetics.crest = crest.id;
        configChanged = true;
      }

      if (coinsChanged) this.persistTournaments();
      this.syncLobbyHeader();
      this.renderBroomVault();
      this.rerenderSetupUI?.();

      if (progChanged) {
        this.emitProgressionSave();
      }
      if (configChanged) {
        this.cb.onConfigChanged(this.cloneConfig());
      }
    };

    // Convenient Unlock All cosmetics button
    document.getElementById('btn-vault-unlock-all')!.onclick = () => {
      this.cb.onUiClick();
      this.progression.unlockedBrooms = Object.keys(BROOMS) as BroomId[];
      this.progression.unlockedHardLightTrails = Object.keys(HARD_LIGHT_TRAILS) as HardLightId[];
      this.progression.unlockedGoalVfx = Object.keys(HARD_LIGHT_GOAL_VFX) as HardLightId[];
      this.progression.unlockedWoods = Object.keys(WOOD_FINISHES) as WoodFinishId[];
      this.progression.unlockedTails = Object.keys(TAIL_STYLES) as TailStyleId[];
      this.progression.unlockedRunes = Object.keys(RUNE_STYLES) as RuneStyleId[];
      this.progression.unlockedRobes = Object.keys(ROBE_STYLES) as RobeStyleId[];
      this.progression.unlockedCrests = Object.keys(CREST_STYLES) as CrestStyleId[];
      this.config.broom = this.previewBroomId;
      this.config.cosmetics = { ...this.previewCosmetics };
      this.syncLobbyHeader();
      this.renderBroomVault();
      this.emitProgressionSave();
      this.cb.onConfigChanged(this.cloneConfig());
      this.showToast('🔓 已解鎖所有魔掃與硬光電競外觀！');
    };

    // 360° Drag Orbit across Home Lobby, Skill Moves, Brooms, and House stages
    this.bind360DragStage(document.getElementById('lobby-drag-stage'));
    this.bind360DragStage(document.getElementById('skills-drag-stage'));
    this.bind360DragStage(document.getElementById('broom-drag-stage'));
    this.bind360DragStage(document.getElementById('house-drag-stage'));

    // Pre-match setup back to lobby
    document.getElementById('btn-setup-back')!.onclick = () => {
      this.cb.onUiClick();
      this.cb.onReturnLobby();
    };

    // Training top-left Return Home button
    document.getElementById('btn-training-home')!.onclick = () => {
      this.cb.onUiClick();
      this.cb.onReturnLobby();
    };
  }

  private buildCustomizationUI(): void {
    const houses = Object.values(HOUSES);
    const homeBox = document.getElementById('pick-home-house')!;
    const awayBox = document.getElementById('pick-away-house')!;

    const renderHouses = () => {
      homeBox.innerHTML = '';
      awayBox.innerHTML = '';
      for (const h of houses) {
        const b1 = document.createElement('button');
        b1.className = `opt-btn ${this.config.homeHouse === h.id ? 'selected' : ''}`;
        b1.style.borderLeft = `4px solid ${h.primaryHex}`;
        b1.innerHTML = `<span class="setup-house-row"><span class="setup-house-crest">${this.renderCrestSVG(h.id, 'classic')}</span><span>${h.zhName}</span></span><span class="en">${h.enName} (${h.abbr})</span>`;
        b1.onclick = () => {
          this.cb.onUiClick();
          this.config.homeHouse = h.id as HouseId;
          if (this.config.awayHouse === h.id) {
            this.config.awayHouse = houses.find((x) => x.id !== h.id)!.id;
          }
          renderHouses();
          this.syncLobbyHeader();
          this.cb.onConfigChanged({ ...this.config });
        };
        homeBox.appendChild(b1);

        const b2 = document.createElement('button');
        b2.className = `opt-btn ${this.config.awayHouse === h.id ? 'selected' : ''}`;
        b2.style.borderLeft = `4px solid ${h.primaryHex}`;
        b2.innerHTML = `<span class="setup-house-row"><span class="setup-house-crest">${this.renderCrestSVG(h.id, 'classic')}</span><span>${h.zhName}</span></span><span class="en">${h.enName} (${h.abbr})</span>`;
        b2.onclick = () => {
          this.cb.onUiClick();
          this.config.awayHouse = h.id as HouseId;
          if (this.config.homeHouse === h.id) {
            this.config.homeHouse = houses.find((x) => x.id !== h.id)!.id;
          }
          renderHouses();
          this.syncLobbyHeader();
          this.cb.onConfigChanged({ ...this.config });
        };
        awayBox.appendChild(b2);
      }
    };

    // Brooms
    const broomBox = document.getElementById('pick-broom')!;
    const broomTag = document.getElementById('broom-type-tag')!;
    const broomStats = document.getElementById('broom-stats-view')!;
    const renderBrooms = () => {
      broomBox.innerHTML = '';
      for (const b of Object.values(BROOMS)) {
        const btn = document.createElement('button');
        btn.className = `opt-btn ${this.config.broom === b.id ? 'selected' : ''}`;
        btn.innerHTML = `<span>${b.zhName}</span><span class="en">OVR ${b.ovr} • ${b.tag}</span>`;
        btn.onclick = () => {
          this.cb.onUiClick();
          this.config.broom = b.id as BroomId;
          renderBrooms();
          this.syncLobbyHeader();
          this.cb.onConfigChanged({ ...this.config });
        };
        broomBox.appendChild(btn);
      }
      const cur = BROOMS[this.config.broom];
      broomTag.textContent = `${cur.tag} • OVR ${cur.ovr}`;
      broomStats.innerHTML = `
        <div class="stat-line"><span>最高極速</span><div class="stat-track"><div class="stat-val" style="width:${cur.bars.speed}%"></div></div></div>
        <div class="stat-line"><span>靈活轉向</span><div class="stat-track"><div class="stat-val" style="width:${cur.bars.agility}%"></div></div></div>
        <div class="stat-line"><span>耐力回復</span><div class="stat-track"><div class="stat-val" style="width:${cur.bars.stamina}%"></div></div></div>
      `;
    };

    // Time, Weather, Difficulty
    const makeRow = <T extends string>(
      elId: string,
      entries: Array<[T, string]>,
      getVal: () => T,
      setVal: (v: T) => void
    ) => {
      const box = document.getElementById(elId)!;
      const render = () => {
        box.innerHTML = '';
        for (const [key, label] of entries) {
          const btn = document.createElement('button');
          btn.className = `opt-btn ${getVal() === key ? 'selected' : ''}`;
          btn.style.textAlign = 'center';
          btn.textContent = label;
          btn.onclick = () => {
            this.cb.onUiClick();
            setVal(key);
            render();
            this.cb.onConfigChanged({ ...this.config });
          };
          box.appendChild(btn);
        }
      };
      return render;
    };

    const renderTime = makeRow<TimeOfDay>(
      'pick-time',
      [['morning', TIME_ZH.morning], ['dusk', TIME_ZH.dusk], ['night', TIME_ZH.night]],
      () => this.config.timeOfDay,
      (v) => (this.config.timeOfDay = v)
    );
    const renderWeather = makeRow<WeatherType>(
      'pick-weather',
      [['clear', WEATHER_ZH.clear], ['storm', WEATHER_ZH.storm], ['snow', WEATHER_ZH.snow]],
      () => this.config.weather,
      (v) => (this.config.weather = v)
    );
    const renderDiff = makeRow<DifficultyLevel>(
      'pick-diff',
      [['novice', DIFF_ZH.novice], ['varsity', DIFF_ZH.varsity], ['worldcup', DIFF_ZH.worldcup]],
      () => this.config.difficulty,
      (v) => (this.config.difficulty = v)
    );

    this.rerenderSetupUI = () => {
      renderHouses();
      renderBrooms();
      renderTime();
      renderWeather();
      renderDiff();
    };
    this.rerenderSetupUI();
  }

  private bindHUDControls(): void {
    document.getElementById('btn-start-match')!.onclick = () => {
      this.cb.onUiClick();
      this.cb.onStartMatch({
        ...this.config,
        homeTeam: undefined,
        awayTeam: undefined,
        tournamentContext: null,
      });
    };
    document.getElementById('btn-result-tournament')?.addEventListener('click', () => {
      this.cb.onUiClick();
      const mode = this.lastTournamentResultMode;
      this.cb.onReturnLobby();
      if (mode === 'worldcup') this.setLobbySubView('worldcup');
      else if (mode === 'housecup') this.setLobbySubView('housecup');
      else if (mode === 'legend') this.setLobbySubView('legends');
    });
    document.getElementById('btn-rematch')!.onclick = () => {
      this.cb.onUiClick();
      this.cb.onStartMatch({ ...this.config });
    };
    document.getElementById('btn-back-setup')!.onclick = () => {
      this.cb.onUiClick();
      this.cb.onReturnLobby();
    };
    document.getElementById('btn-menu-return')!.onclick = () => {
      this.cb.onUiClick();
      this.cb.onReturnLobby();
    };

    const btnTitleMute = document.getElementById('btn-title-mute')!;
    btnTitleMute.onclick = () => {
      this.sfxMuted = this.cb.onToggleMute();
      this.syncAudioLabels();
    };

    // Camera 1-5 buttons
    const camBtns = Array.from(document.querySelectorAll('#cam-switcher .cam-btn'));
    camBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = Number((btn as HTMLElement).dataset.cam) as CameraMode;
        this.setActiveCameraButton(mode);
        this.cb.onCameraChange(mode);
      });
    });

    this.btnRoleSwitch.onclick = () => this.cb.onToggleStarhunter();
    this.btnCatchSprite.onclick = () => this.cb.onCatchSprite();
  }

  public setActiveCameraButton(mode: CameraMode): void {
    document.querySelectorAll('#cam-switcher .cam-btn').forEach((b) => {
      b.classList.toggle('active', Number((b as HTMLElement).dataset.cam) === mode);
    });
  }

  private bindJoystick(): void {
    const zone = document.getElementById('joystick-zone')!;
    const base = document.getElementById('joystick-base')!;
    const knob = document.getElementById('joystick-knob')!;
    let pointerId: number | null = null;
    let originX = 0;
    let originY = 0;
    const maxR = 44;

    const updateStick = (clientX: number, clientY: number) => {
      let cx = originX;
      let cy = originY;
      if (this.settings.joystickMode === 'fixed') {
        const rect = zone.getBoundingClientRect();
        cx = rect.left + rect.width * 0.5;
        cy = rect.top + rect.height * 0.5;
      }
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.cb.onJoystickMove(dx / maxR, -dy / maxR);
    };

    zone.addEventListener('pointerdown', (e) => {
      pointerId = e.pointerId;
      zone.setPointerCapture(pointerId);
      const rect = zone.getBoundingClientRect();
      if (this.settings.joystickMode === 'floating') {
        originX = e.clientX;
        originY = e.clientY;
        const offX = Math.max(-28, Math.min(28, e.clientX - (rect.left + rect.width * 0.5)));
        const offY = Math.max(-28, Math.min(28, e.clientY - (rect.top + rect.height * 0.5)));
        base.style.transform = `translate(${offX}px, ${offY}px)`;
      } else {
        base.style.transform = 'translate(0px, 0px)';
        originX = rect.left + rect.width * 0.5;
        originY = rect.top + rect.height * 0.5;
      }
      updateStick(e.clientX, e.clientY);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointerId) return;
      updateStick(e.clientX, e.clientY);
    });
    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      base.style.transform = 'translate(0px, 0px)';
      knob.style.transform = 'translate(0px, 0px)';
      this.cb.onJoystickMove(0, 0);
    };
    zone.addEventListener('pointerup', endStick);
    zone.addEventListener('pointercancel', endStick);
  }

  private setSwipeFeedback(
    key: 'shoot' | 'sprint' | 'pass',
    btn: HTMLElement,
    variantClass: 'swipe-power' | 'swipe-finesse' | 'swipe-dodge' | 'swipe-sloth' | 'swipe-feint' | 'swipe-spin' | 'swipe-pass',
    labelText: string,
    subText: string,
    autoClearMs?: number
  ): void {
    const existing = this.swipeFlashTimers[key];
    if (existing !== undefined) {
      window.clearTimeout(existing);
      delete this.swipeFlashTimers[key];
    }
    btn.classList.remove(
      'swipe-power',
      'swipe-finesse',
      'swipe-dodge',
      'swipe-sloth',
      'swipe-feint',
      'swipe-spin',
      'swipe-pass'
    );
    btn.classList.add('swipe-active', variantClass);
    const lbl = btn.querySelector('.lbl');
    const sub = btn.querySelector('.sub');
    if (lbl) lbl.textContent = labelText;
    if (sub) sub.textContent = subText;
    if (autoClearMs && autoClearMs > 0) {
      this.swipeFlashTimers[key] = window.setTimeout(() => {
        delete this.swipeFlashTimers[key];
        this.clearSwipeFeedback(btn);
        this.lastActionRenderKey = '';
      }, autoClearMs);
    }
  }

  private clearSwipeFeedback(btn: HTMLElement): void {
    btn.classList.remove(
      'swipe-active',
      'swipe-power',
      'swipe-finesse',
      'swipe-dodge',
      'swipe-sloth',
      'swipe-feint',
      'swipe-spin',
      'swipe-pass'
    );
  }

  public flashSkillMoveFeedback(move: ActiveSkillMove): void {
    const cfg = SKILL_MOVES[move];
    const clearMs = Math.max(680, Math.round(cfg.duration * 1000) + 180);
    this.setSwipeFeedback('sprint', this.btnActSprint, cfg.cssVariant, cfg.shortEn, cfg.zhName, clearMs);

    // Pop up floating skill badge next to the Sprint/Skill button
    this.skillPopupIcon.textContent = cfg.icon;
    this.skillPopupZh.textContent = cfg.zhName;
    this.skillPopupEn.textContent = cfg.enName;
    this.skillPopupToast.classList.add('show');
    if (this.skillToastTimer !== null) {
      window.clearTimeout(this.skillToastTimer);
    }
    this.skillToastTimer = window.setTimeout(() => {
      this.skillPopupToast.classList.remove('show');
      this.skillToastTimer = null;
    }, Math.max(950, clearMs + 260));
  }

  public flashPassFeedback(kind: PassType | 'call' | 'switch'): void {
    if (kind === 'curve') {
      this.setSwipeFeedback('pass', this.btnActPass, 'swipe-finesse', 'CURVE PASS', '禁區弧線傳球', 520);
    } else if (kind === 'lob') {
      this.setSwipeFeedback('pass', this.btnActPass, 'swipe-pass', 'LOB PASS', '高拋長傳', 520);
    } else if (kind === 'bullet') {
      this.setSwipeFeedback('pass', this.btnActPass, 'swipe-pass', 'BULLET PASS', '子彈快傳', 380);
    } else if (kind === 'call') {
      this.setSwipeFeedback('pass', this.btnActPass, 'swipe-pass', 'CALL', '隊友傳球中', 450);
    } else {
      this.setSwipeFeedback('pass', this.btnActPass, 'swipe-pass', 'SWITCH', '已切換隊友', 320);
    }
  }

  private bindActionButtons(): void {
    // 1. SPRINT & SKILL (Hold = Sprint; Swipe Up/Down/Left/Right = Equipped 4-Direction Skill Moves!)
    let sprintStartX = 0;
    let sprintStartY = 0;
    let sprintSwiped = false;
    this.btnActSprint.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      sprintStartX = e.clientX;
      sprintStartY = e.clientY;
      sprintSwiped = false;
      this.btnActSprint.setPointerCapture(e.pointerId);
      this.btnActSprint.classList.add('pressed');
      this.cb.onSprintState(true);
      if (!this.isOffenseMode) {
        this.cb.onTackle();
      }
    });
    this.btnActSprint.addEventListener('pointermove', (e) => {
      if (!this.btnActSprint.classList.contains('pressed') || sprintSwiped) return;
      const dx = e.clientX - sprintStartX;
      const dy = e.clientY - sprintStartY;
      if (Math.hypot(dx, dy) > 22) {
        sprintSwiped = true;
        let swipeDir: SkillDirection;
        let lateralSign = 1;
        if (Math.abs(dx) >= Math.abs(dy)) {
          swipeDir = dx > 0 ? 'right' : 'left';
          lateralSign = dx > 0 ? 1 : -1;
        } else if (dy < 0) {
          swipeDir = 'up';
          lateralSign = dx >= 0 ? 1 : -1;
        } else {
          swipeDir = 'down';
          lateralSign = dx >= 0 ? 1 : -1;
        }
        const move = this.config.skillSlots[swipeDir];
        if (this.cb.onSkillMove(move, lateralSign)) {
          this.flashSkillMoveFeedback(move);
        }
      }
    });
    const endSprint = (e: PointerEvent) => {
      e.stopPropagation();
      this.btnActSprint.classList.remove('pressed');
      this.cb.onSprintState(false);
    };
    this.btnActSprint.addEventListener('pointerup', endSprint);
    this.btnActSprint.addEventListener('pointercancel', endSprint);

    // 2. Shoot (Offense: hold to charge, swipe right = POWER SHOT, swipe down = FINESSE) / Barrel Roll (Defense)
    let shootStartX = 0;
    let shootStartY = 0;
    let shootSwipeMode: ShotType = 'normal';
    this.btnActShoot.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      shootStartX = e.clientX;
      shootStartY = e.clientY;
      shootSwipeMode = 'normal';
      this.btnActShoot.setPointerCapture(e.pointerId);
      this.btnActShoot.classList.add('pressed');
      if (this.isOffenseMode) {
        this.cb.onShotStart('normal');
        if (this.shootGestureGuide) {
          this.shootGestureGuide.classList.remove('lock-power', 'lock-finesse');
          this.shootGestureGuide.classList.add('open');
        }
      } else {
        if (this.cb.onSkillMove('barrel_roll', 1)) {
          this.setSwipeFeedback('shoot', this.btnActShoot, 'swipe-dodge', 'BARREL ROLL', '桶滾閃避', 520);
        }
      }
    });
    this.btnActShoot.addEventListener('pointermove', (e) => {
      if (!this.isOffenseMode || !this.btnActShoot.classList.contains('pressed')) return;
      const dx = e.clientX - shootStartX;
      const dy = e.clientY - shootStartY;
      if (dx > 20 && Math.abs(dx) > Math.abs(dy) && shootSwipeMode !== 'power') {
        shootSwipeMode = 'power';
        this.cb.onShotSwipeType('power');
        this.setSwipeFeedback('shoot', this.btnActShoot, 'swipe-power', 'POWER SHOT', '大力抽射');
        if (this.shootGestureGuide) {
          this.shootGestureGuide.classList.remove('lock-finesse');
          this.shootGestureGuide.classList.add('open', 'lock-power');
        }
      } else if (dy > 20 && Math.abs(dy) >= Math.abs(dx) && shootSwipeMode !== 'finesse') {
        shootSwipeMode = 'finesse';
        this.cb.onShotSwipeType('finesse');
        this.setSwipeFeedback('shoot', this.btnActShoot, 'swipe-finesse', 'FINESSE', '弧線搓射');
        if (this.shootGestureGuide) {
          this.shootGestureGuide.classList.remove('lock-power');
          this.shootGestureGuide.classList.add('open', 'lock-finesse');
        }
      }
    });
    const endShoot = (e: PointerEvent) => {
      e.stopPropagation();
      if (this.shootGestureGuide) {
        this.shootGestureGuide.classList.remove('open', 'lock-power', 'lock-finesse');
      }
      if (!this.btnActShoot.classList.contains('pressed')) return;
      this.btnActShoot.classList.remove('pressed');
      if (this.isOffenseMode) {
        this.cb.onShotRelease();
        if (shootSwipeMode !== 'normal') {
          const vClass = shootSwipeMode === 'power' ? 'swipe-power' : 'swipe-finesse';
          const lbl = shootSwipeMode === 'power' ? 'POWER SHOT' : 'FINESSE';
          const sub = shootSwipeMode === 'power' ? '大力抽射' : '弧線搓射';
          this.setSwipeFeedback('shoot', this.btnActShoot, vClass, lbl, sub, 320);
        } else {
          this.clearSwipeFeedback(this.btnActShoot);
          this.lastActionRenderKey = '';
        }
      }
      shootSwipeMode = 'normal';
    };
    this.btnActShoot.addEventListener('pointerup', endShoot);
    this.btnActShoot.addEventListener('pointercancel', endShoot);

    // 3. Pass / Call / Switch (Highest z-index, stopPropagation prevents Swipe-to-Shoot from ever swallowing iPad touches!)
    let passDownMode: 'pass' | 'call' | 'switch' = 'pass';
    this.btnActPass.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        this.btnActPass.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic pointer events without active capture
      }
      this.btnActPass.classList.add('pressed');
      passDownMode = this.passButtonMode;
      if (passDownMode === 'pass') {
        this.cb.onPassStart();
      } else if (passDownMode === 'call') {
        const res = this.cb.onCallForPass();
        if (res) {
          this.setSwipeFeedback('pass', this.btnActPass, 'swipe-pass', 'CALL', '隊友傳球中', 450);
        }
      } else {
        this.cb.onSwitchTeammate();
        this.setSwipeFeedback('pass', this.btnActPass, 'swipe-pass', 'SWITCH', '已切換隊友', 320);
      }
    });
    this.btnActPass.addEventListener('pointermove', (e) => {
      if (this.btnActPass.classList.contains('pressed')) {
        e.stopPropagation();
      }
    });
    const endPass = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (!this.btnActPass.classList.contains('pressed')) return;
      this.btnActPass.classList.remove('pressed');
      if (passDownMode === 'pass') {
        const now = performance.now();
        const isDouble = now - this.lastPassTapTime < 260;
        this.lastPassTapTime = now;
        const passKind = this.cb.onPassRelease(isDouble);
        if (passKind === 'curve') {
          this.setSwipeFeedback('pass', this.btnActPass, 'swipe-finesse', 'CURVE PASS', '禁區弧線傳球', 520);
        } else if (passKind === 'lob') {
          this.setSwipeFeedback('pass', this.btnActPass, 'swipe-pass', 'LOB PASS', '高拋長傳', 520);
        } else if (passKind === 'bullet') {
          this.setSwipeFeedback('pass', this.btnActPass, 'swipe-pass', 'BULLET PASS', '子彈快傳', 380);
        }
      }
    };
    this.btnActPass.addEventListener('pointerup', endPass);
    this.btnActPass.addEventListener('pointercancel', endPass);

    // 4. Hover Brake toggle
    this.btnActHover.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.btnActHover.classList.add('pressed');
      this.cb.onHoverToggle();
    });
    this.btnActHover.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      this.btnActHover.classList.remove('pressed');
    });
    this.btnActHover.addEventListener('pointercancel', (e) => {
      e.stopPropagation();
      this.btnActHover.classList.remove('pressed');
    });
  }

  private renderCrestSVG(teamId: TeamId, crestStyle: CrestStyleId = 'classic'): string {
    if (isNationId(teamId)) {
      return `<span class="crest-badge-wrap style-${crestStyle}">${renderNationCrestSVG(teamId)}</span>`;
    }
    const h = HOUSES[teamId as HouseId] || HOUSES.IGNIS;
    return `<span class="crest-badge-wrap style-${crestStyle}"><img class="crest-img" src="${h.crestImg}" alt="${h.enName} ${h.emblemEn}" /></span>`;
  }

  private renderActionButtons(
    mode: 'offense' | 'defense' | 'training',
    passBtnMode: 'pass' | 'call' | 'switch' = 'pass'
  ): void {
    const iconShoot = `<svg viewBox="0 0 32 32" fill="none"><circle cx="20" cy="14" r="7" stroke="#fff" stroke-width="2.2"/><path d="M16 14h8M20 10v8M4 21l9-4M6 15l7-2M8 26l7-4" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`;
    const iconSprint = `<svg viewBox="0 0 32 32" fill="none"><circle cx="21" cy="7" r="3" fill="#fff"/><path d="M13 13l5-2 4 4-3 5 4 5M14 20l-5 5M6 12h6M4 17h6" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const iconPass = `<svg viewBox="0 0 32 32" fill="none"><circle cx="23" cy="11" r="4.5" fill="#fff"/><path d="M6 24 C10 15, 16 14, 19 15" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><path d="M15 11 L20 15 L15 19" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const iconCall = `<svg viewBox="0 0 32 32" fill="none"><circle cx="9" cy="11" r="4.5" fill="#ffe066"/><path d="M26 24 C22 15, 16 14, 13 15" stroke="#ffe066" stroke-width="2.2" stroke-linecap="round"/><path d="M17 11 L12 15 L17 19" stroke="#ffe066" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const iconHover = `<svg viewBox="0 0 32 32" fill="none"><path d="M5 17 C10 10, 15 12, 16 16 C17 12, 22 10, 27 17 C22 20, 18 20, 16 23 C14 20, 10 20, 5 17 Z" stroke="#fff" stroke-width="2" fill="rgba(255,255,255,0.22)"/></svg>`;
    const iconSwitch = `<svg viewBox="0 0 32 32" fill="none"><path d="M7 12h16l-4-4M25 20H9l4 4" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const powerArrowsHtml = `<span class="power-arrows" aria-hidden="true"><span>›</span><span>›</span><span>›</span></span>`;

    this.btnActHover.innerHTML = `${iconHover}<span class="lbl">懸停</span><span class="sub">懸停煞停</span>`;

    // Force-display and style the bottom-right PASS / CALL / SWITCH button cleanly in all flight modes
    this.btnActPass.classList.remove('pass-mode-pass', 'pass-mode-call', 'pass-mode-switch');
    this.btnActPass.classList.add(`pass-mode-${passBtnMode}`);
    if (!this.btnActPass.classList.contains('swipe-active')) {
      if (passBtnMode === 'pass') {
        this.btnActPass.innerHTML = `${iconPass}<span class="lbl">傳球</span><span class="en-tag">PASS</span><span class="sub">短按快傳 / 長按高拋</span>`;
      } else if (passBtnMode === 'call') {
        this.btnActPass.innerHTML = `${iconCall}<span class="lbl">要球</span><span class="en-tag">CALL</span><span class="sub">呼叫隊友傳球</span>`;
      } else {
        this.btnActPass.innerHTML = `${iconSwitch}<span class="lbl">換人</span><span class="en-tag">SWITCH</span><span class="sub">切換最近隊友</span>`;
      }
    }

    if (mode === 'training' || mode === 'offense') {
      if (!this.btnActShoot.classList.contains('swipe-active')) {
        this.btnActShoot.innerHTML = `${powerArrowsHtml}${iconShoot}<span class="lbl">射門</span><span class="sub">右大力 / 下搓射</span>`;
      }
      if (!this.btnActSprint.classList.contains('swipe-active')) {
        this.btnActSprint.innerHTML = `${iconSprint}<span class="lbl">衝刺/花式</span><span class="sub">四向滑動花式</span>`;
      }
    } else {
      if (!this.btnActShoot.classList.contains('swipe-active')) {
        this.btnActShoot.innerHTML = `${iconSprint}<span class="lbl">桶滾</span><span class="sub">翻滾閃避</span>`;
      }
      if (!this.btnActSprint.classList.contains('swipe-active')) {
        this.btnActSprint.innerHTML = `${iconShoot}<span class="lbl">撞搶/花式</span><span class="sub">四向滑動花式</span>`;
      }
    }
  }

  private lastCrestKey = '';

  public showScreen(screen: ScreenState): void {
    const isFlight = screen === 'playing' || screen === 'training';
    const isTraining = screen === 'training';

    this.loadingOverlay.style.display = screen === 'loading' ? 'flex' : 'none';
    this.lobbyOverlay.style.display = screen === 'lobby' ? 'flex' : 'none';
    if (screen !== 'lobby') {
      this.lobbySubView = 'none';
      this.modalLineup.classList.remove('open');
      this.modalSkills.classList.remove('open');
      this.modalBrooms.classList.remove('open');
      this.modalHouse.classList.remove('open');
      this.modalControls.classList.remove('open');
      this.modalSettings.classList.remove('open');
      this.modalWorldCup.classList.remove('open');
      this.modalHouseCup.classList.remove('open');
      this.modalLegends.classList.remove('open');
    } else {
      this.lobbyOverlay.style.opacity = '1';
      this.fxGoalBanner.classList.remove('show');
      this.fcGoalBroadcast.classList.remove('show');
      this.goalBannerTimer = 0;
      this.goalBroadcastTimer = 0;
      this.syncLobbyHeader();
    }

    this.titleOverlay.style.display = screen === 'setup' ? 'flex' : 'none';
    this.hudLayer.style.display = isFlight || screen === 'penalty' ? 'block' : 'none';
    this.penaltyHud.style.display = screen === 'penalty' ? 'block' : 'none';
    this.resultOverlay.style.display = screen === 'gameover' ? 'flex' : 'none';
    this.reticleWrap.style.display = isFlight ? 'block' : 'none';

    // Minimalist Training HUD vs Match Broadcast Scoreboard
    this.trainingTopbar.style.display = isTraining ? 'flex' : 'none';
    this.trainingStatsCapsule.style.display = isTraining ? 'flex' : 'none';
    this.fcScoreboard.style.display = isTraining ? 'none' : 'flex';
    this.fcScoreBar.style.display = isTraining ? 'none' : 'flex';
    this.topCenterStack.style.display = isTraining ? 'none' : 'flex';
    this.btnRoleSwitch.style.display = isTraining ? 'none' : 'block';

    // Hide flight touch controls during penalty shootout
    document.getElementById('joystick-zone')!.style.display = isFlight ? 'block' : 'none';
    document.getElementById('action-cluster')!.style.display = isFlight ? 'block' : 'none';
    document.getElementById('tactical-dock')!.style.display = isFlight ? 'flex' : 'none';

    // Reset broadcast overlays on screen switch
    this.fcGoalBroadcast.classList.remove('show');
    this.fcGoalWipe.classList.remove('active');
    this.goalBroadcastTimer = 0;
    this.hideTrainingSwipeHint();

    if (screen === 'playing') {
      this.clearSwipeFeedback(this.btnActPass);
      this.clearSwipeFeedback(this.btnActShoot);
      this.clearSwipeFeedback(this.btnActSprint);
      this.isOffenseMode = true;
      this.passButtonMode = 'pass';
      this.lastActionRenderKey = 'offense_pass';
      this.renderActionButtons('offense', 'pass');
      this.setTacticalText('開賽推進！長按射門、畫線射門或按傳球 (PASS) 與 2 名隊友配合');
    } else if (screen === 'training') {
      this.clearSwipeFeedback(this.btnActPass);
      this.clearSwipeFeedback(this.btnActShoot);
      this.clearSwipeFeedback(this.btnActSprint);
      this.isOffenseMode = true;
      this.passButtonMode = 'pass';
      this.lastActionRenderKey = 'training_pass';
      this.renderActionButtons('training', 'pass');
      this.showTrainingSwipeHintIfFirstTime();
    }
  }

  private hideTrainingSwipeHint(): void {
    if (this.swipeHintTimer !== null) {
      window.clearTimeout(this.swipeHintTimer);
      this.swipeHintTimer = null;
    }
    this.swipeHintOverlay?.classList.remove('show');
  }

  private showTrainingSwipeHintIfFirstTime(): void {
    if (!this.settings.swipeToShoot || !this.swipeHintOverlay || this.swipeHintSeen) return;
    loadSetting('sky_magic_swipe_hint_seen').then((val) => {
      if (val === '1' || this.swipeHintSeen) {
        this.swipeHintSeen = true;
        return;
      }
      this.swipeHintSeen = true;
      saveSetting('sky_magic_swipe_hint_seen', '1');
      if (!this.swipeHintOverlay) return;
      this.swipeHintOverlay.classList.add('show');
      this.swipeHintOverlay.onclick = () => this.hideTrainingSwipeHint();
      if (this.swipeHintTimer !== null) window.clearTimeout(this.swipeHintTimer);
      this.swipeHintTimer = window.setTimeout(() => {
        this.hideTrainingSwipeHint();
      }, 6200);
    });
  }

  public setCommentaryText(zhText: string): void {
    this.commentaryBar.textContent = zhText.startsWith('【實時旁述】') ? zhText : `【實時旁述】${zhText}`;
  }

  public setTacticalText(text: string): void {
    this.tacticalTicker.textContent = text;
  }

  public showGoalBanner(title: string, sub: string): void {
    this.fxGoalTitle.textContent = title;
    this.fxGoalSub.textContent = sub;
    this.fxGoalBanner.classList.add('show');
    this.goalBannerTimer = 2.4;
  }

  public showGoalBroadcast(info: GoalBroadcastInfo): void {
    const house = getTeamConfig(info.houseId);
    const broom = BROOMS[this.config.broom];
    const home = getTeamConfig(this.config.homeTeam || this.config.homeHouse);
    const away = getTeamConfig(this.config.awayTeam || this.config.awayHouse);

    // Apply house/nation theme colors to diagonal wipe & left player card
    this.fcGoalWipe.style.setProperty('--goal-primary', house.primaryHex);
    this.fcGoalWipe.style.setProperty('--goal-secondary', house.secondaryHex);
    this.fcGoalBroadcast.style.setProperty('--goal-primary', house.primaryHex);
    this.fcGoalBroadcast.style.setProperty('--goal-secondary', house.secondaryHex);

    // Retrigger FC-style diagonal screen wipe animation
    this.fcGoalWipe.classList.remove('active');
    void this.fcGoalWipe.offsetWidth;
    this.fcGoalWipe.classList.add('active');

    // Populate left-side player card + large GOAL! banner
    const crestToUse: CrestStyleId = info.scoringTeam === 'home' ? (this.config.cosmetics.crest || 'classic') : 'classic';
    this.goalCardCrest.innerHTML = this.renderCrestSVG(info.houseId, crestToUse);
    this.goalCardRole.textContent = info.scorerLabel;
    this.goalCardOvr.textContent = `OVR ${info.scoringTeam === 'home' ? broom.ovr : 89}`;
    this.goalHouseTag.textContent = `${house.enName} • ${house.zhName}`;
    this.goalShotTag.textContent =
      info.shotType === 'power'
        ? 'POWER SHOT +10'
        : info.shotType === 'finesse'
          ? 'FINESSE +10'
          : '+10 精彩入環';
    this.goalScoreline.textContent = info.isTraining
      ? `POINTS ${info.homeScore}`
      : `${home.abbr} ${info.homeScore} - ${info.awayScore} ${away.abbr}`;

    this.fcGoalBroadcast.classList.add('show');
    this.goalBroadcastTimer = info.isTraining ? 1.85 : 2.55;
  }

  public showResult(homeScore: number, awayScore: number, desc: string, summary?: MatchEndSummary): void {
    const home = getTeamConfig(this.config.homeTeam || this.config.homeHouse);
    const away = getTeamConfig(this.config.awayTeam || this.config.awayHouse);
    const badgeEl = document.getElementById('result-tournament-badge');
    const galEl = document.getElementById('result-galleons-reward');
    const btnTourney = document.getElementById('btn-result-tournament');
    const btnRematch = document.getElementById('btn-rematch');

    const ctx = this.config.tournamentContext;
    // Update player match fitness (starters drain, bench recovers) after every completed match
    this.clubSave = applyPostMatchFatigue(this.clubSave, this.config.lineup);
    this.persistClubManager();
    let finalTitle = homeScore > awayScore ? '🏆 勝利！' : '比賽結束';
    let finalDesc = desc;
    this.lastTournamentResultMode = 'none';

    if (ctx && ctx.mode === 'worldcup') {
      this.lastTournamentResultMode = 'worldcup';
      const goals = summary ? summary.homeGoals : Math.max(0, Math.floor((homeScore % 150) / 10));
      const caught = summary ? summary.homeCaughtSprite : homeScore >= 150;
      const res = recordWorldCupPlayerMatch(this.tournamentSave.worldCup, homeScore, awayScore, goals, caught);
      this.tournamentSave.worldCup = res.state;
      this.tournamentSave.galleons += res.galleonsAwarded;
      if (res.isChampion) this.tournamentSave.worldCupTrophies += 1;
      this.persistTournaments();

      if (badgeEl) {
        badgeEl.style.display = 'inline-block';
        badgeEl.textContent = `🌍 ${ctx.stageLabelZh} • ${ctx.stageLabelEn}`;
      }
      if (galEl) {
        galEl.style.display = 'block';
        galEl.textContent = `🪙 獲得世界盃獎勵：+${res.galleonsAwarded.toLocaleString()} 金幣`;
      }
      if (btnTourney) {
        btnTourney.style.display = '';
        btnTourney.textContent = res.isChampion ? '🏆 領取世界盃冠軍獎盃 ▶' : '查看淘汰賽晉級圖 ▶';
      }
      if (btnRematch) btnRematch.style.display = 'none';

      if (res.isChampion) {
        finalTitle = '🏆 世界盃總冠軍！';
        finalDesc = `${home.zhName} 登頂世界之巔！進度與金幣已自動儲存！`;
      } else if (res.advanced) {
        finalTitle = '🔥 成功晉級下一輪！';
        finalDesc = `淘汰 ${away.zhName}，賽程晉級表與金幣獎勵已自動更新！`;
      } else {
        finalTitle = '世界盃止步';
        finalDesc = `惜敗於 ${away.zhName}，已發放參賽金幣獎勵。`;
      }
    } else if (ctx && ctx.mode === 'housecup') {
      this.lastTournamentResultMode = 'housecup';
      const pGoals = summary ? summary.homeGoals : Math.max(0, Math.floor((homeScore % 150) / 10));
      const oGoals = summary ? summary.awayGoals : Math.max(0, Math.floor((awayScore % 150) / 10));
      const pCaught = summary ? summary.homeCaughtSprite : homeScore >= 150;
      const oCaught = summary ? summary.awayCaughtSprite : awayScore >= 150;
      const res = recordHouseCupPlayerMatch(
        this.tournamentSave.houseCup,
        homeScore,
        awayScore,
        pGoals,
        oGoals,
        pCaught,
        oCaught,
        this.config.lineup
      );
      this.tournamentSave.houseCup = res.state;
      this.tournamentSave.galleons += res.galleonsAwarded;
      if (res.isChampion) this.tournamentSave.houseCupTrophies += 1;
      this.persistTournaments();

      if (badgeEl) {
        badgeEl.style.display = 'inline-block';
        badgeEl.textContent = `🏆 ${ctx.stageLabelZh} • ${ctx.stageLabelEn}`;
      }
      if (galEl) {
        galEl.style.display = 'block';
        galEl.textContent = `🪙 獲得學院盃獎勵：+${res.galleonsAwarded.toLocaleString()} 金幣`;
      }
      if (btnTourney) {
        btnTourney.style.display = '';
        btnTourney.textContent = res.seasonFinished ? '🏆 查看冠軍與賽季 MVP ▶' : '查看最新積分榜 ▶';
      }
      if (btnRematch) btnRematch.style.display = 'none';

      if (res.seasonFinished) {
        finalTitle = res.isChampion ? '🏆 學院盃總冠軍！' : '🏆 學院盃賽季結束';
        finalDesc = '6 輪雙循環賽季全部完成！立即查看最終排名與賽季 MVP 頒獎！';
      } else {
        finalTitle = homeScore > awayScore ? '🏆 聯賽取勝！' : '本輪完賽';
        finalDesc = '四學院積分榜與數據統計已自動更新並儲存進度！';
      }
    } else if (ctx && ctx.mode === 'legend' && ctx.legendStageId) {
      this.lastTournamentResultMode = 'legend';
      const stage = getLegendStage(ctx.legendStageId);
      if (stage) {
        const res = recordLegendStageResult(
          this.legendsSave,
          stage,
          homeScore,
          awayScore,
          summary?.homePowerGoals ?? 0,
          summary?.homeFinesseGoals ?? 0
        );
        this.legendsSave = res.state;
        this.tournamentSave.galleons += res.coinsAwarded;
        this.persistLegends();
        this.persistTournaments();

        if (badgeEl) {
          badgeEl.style.display = 'inline-block';
          badgeEl.textContent = `⭐ ${ctx.stageLabelZh}`;
        }
        if (galEl) {
          galEl.style.display = 'block';
          galEl.textContent = res.newlyUnlockedLegend
            ? `🌟 永久解鎖傳奇球星「${res.newlyUnlockedLegend.zhName}」• +${res.coinsAwarded.toLocaleString()} 金幣`
            : `🪙 獲得挑戰獎勵：+${res.coinsAwarded.toLocaleString()} 金幣`;
        }
        if (btnTourney) {
          btnTourney.style.display = '';
          btnTourney.textContent = res.newlyUnlockedLegend ? '⭐ 查看解鎖傳奇球星 ▶' : '返回傳奇章節 ▶';
        }
        if (btnRematch) btnRematch.style.display = res.cleared ? 'none' : '';

        if (res.newlyUnlockedLegend) {
          finalTitle = `🌟 傳奇解鎖：${res.newlyUnlockedLegend.zhName}！`;
          finalDesc = `全 3 場劇本逆轉挑戰通關！已永久解鎖 OVR ${res.newlyUnlockedLegend.ovr} 傳奇球星卡，立即前往「陣容編排」派上場！`;
        } else if (res.cleared) {
          finalTitle = '⭐ 劇本逆轉挑戰成功！';
          finalDesc = `成功通關「${stage.titleZh}」！進度與金幣獎勵已自動保存。`;
        } else {
          finalTitle = '挑戰未達成';
          finalDesc = res.failReasonZh;
        }
      }
    } else {
      if (badgeEl) badgeEl.style.display = 'none';
      if (galEl) galEl.style.display = 'none';
      if (btnTourney) btnTourney.style.display = 'none';
      if (btnRematch) btnRematch.style.display = '';
    }

    document.getElementById('result-title')!.textContent = finalTitle;
    document.getElementById('result-score')!.textContent = `${home.abbr} ${homeScore} - ${awayScore} ${away.abbr}`;
    document.getElementById('result-desc')!.textContent = finalDesc;
    this.showScreen('gameover');
  }

  public updatePenaltyUI(pen: PenaltyState): void {
    const home = getTeamConfig(this.config.homeTeam || this.config.homeHouse);
    const away = getTeamConfig(this.config.awayTeam || this.config.awayHouse);
    const titleEl = document.getElementById('penalty-title')!;
    const dotsEl = document.getElementById('penalty-dots')!;
    const ctrlEl = document.getElementById('penalty-controls')!;

    titleEl.textContent = `十二碼決勝戰 — 第 ${pen.round} 輪（${pen.turn === 'player_shoot' ? '進攻射門 • 可直接螢幕劃線射門' : '看守手背後第三人稱撲救'}）`;
    const fmt = (arr: Array<'goal' | 'miss'>) => {
      let s = '';
      for (let i = 0; i < Math.max(5, arr.length); i++) {
        s += i < arr.length ? (arr[i] === 'goal' ? '●' : '✕') : '○';
      }
      return s;
    };
    dotsEl.textContent = `${home.abbr}: ${fmt(pen.homeResults)}  |  ${away.abbr}: ${fmt(pen.awayResults)}`;

    ctrlEl.innerHTML = '';
    if (pen.phase !== 'choose') return;

    if (pen.turn === 'player_shoot') {
      const opts: Array<{ label: string; lane: -1 | 0 | 1; type: ShotType; gold?: boolean }> = [
        { label: '左環 普通射門', lane: -1, type: 'normal' },
        { label: '中環 POWER SHOT', lane: 0, type: 'power', gold: true },
        { label: '右環 FINESSE 搓射', lane: 1, type: 'finesse' },
      ];
      for (const o of opts) {
        const b = document.createElement('button');
        b.className = `pen-btn ${o.gold ? 'gold' : ''}`;
        b.textContent = o.label;
        b.onclick = () => this.cb.onPenaltyChoice(o.lane, o.type);
        ctrlEl.appendChild(b);
      }
    } else {
      const opts: Array<{ label: string; lane: -1 | 0 | 1 }> = [
        { label: '⬅️ 向左撲救', lane: -1 },
        { label: '⬆️ 堅守中路', lane: 0 },
        { label: '➡️ 向右撲救', lane: 1 },
      ];
      for (const o of opts) {
        const b = document.createElement('button');
        b.className = 'pen-btn gold';
        b.textContent = o.label;
        b.onclick = () => this.cb.onPenaltyChoice(o.lane, 'normal');
        ctrlEl.appendChild(b);
      }
    }
  }

  public updateFrame(dt: number, sim: MatchSimulation, lightningFlash: number): void {
    if (sim.screen === 'loading') {
      this.updateLoading(dt);
      return;
    }

    const home = getTeamConfig(sim.getHomeTeamId());
    const away = getTeamConfig(sim.getAwayTeamId());

    const homeCrest: CrestStyleId = sim.config.cosmetics?.crest || 'classic';
    const crestKey = `${home.id}_${homeCrest}_${away.id}`;
    if (crestKey !== this.lastCrestKey) {
      this.lastCrestKey = crestKey;
      const crestHomeEl = document.getElementById('crest-home');
      const crestAwayEl = document.getElementById('crest-away');
      const tagHomeEl = document.getElementById('tag-home');
      const tagAwayEl = document.getElementById('tag-away');
      if (crestHomeEl) crestHomeEl.innerHTML = this.renderCrestSVG(home.id, homeCrest);
      if (crestAwayEl) crestAwayEl.innerHTML = this.renderCrestSVG(away.id, 'classic');
      if (tagHomeEl) tagHomeEl.style.background = `linear-gradient(90deg, ${home.primaryHex}cc, ${home.primaryHex}66)`;
      if (tagAwayEl) tagAwayEl.style.background = `linear-gradient(90deg, ${away.primaryHex}66, ${away.primaryHex}cc)`;
    }

    this.swatchHome.style.background = home.primaryHex;
    this.swatchAway.style.background = away.primaryHex;
    this.abbrHome.textContent = home.abbr;
    this.abbrAway.textContent = away.abbr;
    this.scoreHomeEl.textContent = String(sim.homeScore);
    this.scoreAwayEl.textContent = String(sim.awayScore);
    this.trainingAttemptsCount.textContent = String(sim.trainingAttempts);
    this.trainingPointsCount.textContent = String(sim.trainingPoints);

    // Live Legend Scenario Countdown & Objective HUD pill
    if (this.hudScenarioPill && this.hudScenarioTimer && this.hudScenarioObj) {
      const ctx = sim.config.tournamentContext;
      const isLegendMatch = sim.screen === 'playing' && ctx?.mode === 'legend' && sim.scenarioTimeLimit > 0;
      this.hudScenarioPill.classList.toggle('show', isLegendMatch);
      if (isLegendMatch) {
        const rem = Math.max(0, Math.ceil(sim.scenarioTimeLimit - sim.matchElapsed));
        const mm = String(Math.floor(rem / 60)).padStart(2, '0');
        const ss = String(rem % 60).padStart(2, '0');
        this.hudScenarioTimer.textContent = `⏱ ${mm}:${ss}`;
        this.hudScenarioTimer.classList.toggle('urgent', rem <= 25);

        let objSuffix = '';
        if (ctx.requiredSpecialShot === 'power') {
          objSuffix = sim.homePowerGoals >= 1 ? ' ✓ Power Shot 達成' : ` • Power Shot ${sim.homePowerGoals}/1`;
        } else if (ctx.requiredSpecialShot === 'finesse') {
          objSuffix = sim.homeFinesseGoals >= 1 ? ' ✓ Finesse 達成' : ` • Finesse ${sim.homeFinesseGoals}/1`;
        } else if (ctx.requiredSpecialShot === 'any_special') {
          const sp = sim.homePowerGoals + sim.homeFinesseGoals;
          objSuffix = sp >= 1 ? ' ✓ 特效射門達成' : ` • 特效射門 ${sp}/1`;
        }
        this.hudScenarioObj.textContent = `⭐ ${ctx.objectiveZh || '限時逆轉獲勝'}${objSuffix}`;
      }
    }

    const p = sim.activeRider;
    if (p) {
      this.hudRoleEl.textContent = p.label;
      const staminaRatio = Math.max(0, Math.min(1, p.stamina / Math.max(1, p.staminaMax)));
      const staminaPct = Math.round(staminaRatio * 100);
      this.hudStaminaEl.style.width = `${staminaPct}%`;

      // Smooth Green (#24ff6b) -> Yellow (#ffe033) -> Red (#ff2c38) color ramp
      let r: number, g: number, b: number;
      if (staminaRatio >= 0.5) {
        const t = (staminaRatio - 0.5) / 0.5;
        r = Math.round(255 + (36 - 255) * t);
        g = Math.round(224 + (255 - 224) * t);
        b = Math.round(51 + (107 - 51) * t);
      } else {
        const t = staminaRatio / 0.5;
        r = 255;
        g = Math.round(44 + (224 - 44) * t);
        b = Math.round(56 + (51 - 56) * t);
      }
      const barCol = `rgb(${r}, ${g}, ${b})`;
      this.hudStaminaEl.style.background = barCol;
      this.hudStaminaEl.style.boxShadow = `0 0 8px rgba(${r}, ${g}, ${b}, 0.65)`;

      const staminaRow = document.getElementById('hud-stamina-row');
      const staminaPctEl = document.getElementById('hud-stamina-pct');
      const isLow = Boolean(p.staminaExhausted) || staminaRatio < 0.25;
      if (staminaRow) staminaRow.classList.toggle('low-stamina', isLow);
      if (staminaPctEl) {
        staminaPctEl.textContent = p.staminaExhausted ? '疲勞' : `${staminaPct}%`;
      }

      this.hudSpeedEl.textContent = `${Math.round(p.velocity.length() * 3.6)} km/h`;
      this.btnRoleSwitch.textContent = p.role === 'starhunter' ? '切換回前鋒' : '切換追星手';
      this.btnActHover.style.borderColor = p.hovering ? '#ffd447' : 'rgba(255,255,255,0.45)';
      this.btnActSprint.classList.toggle('skill-cooldown', p.skillCooldown > 0 || Boolean(p.staminaExhausted));
    }
    const weatherIcons: Record<WeatherType, string> = {
      clear: '☀️',
      storm: '⛈️',
      snow: '❄️',
    };
    const isShifting = sim.weatherTransition < 0.99;
    this.hudWeatherEl.textContent = `${weatherIcons[sim.currentWeather]} ${WEATHER_ZH[sim.currentWeather]}`;
    this.hudWeatherEl.classList.toggle('weather-shift', isShifting);

    // Auto-switch Offense / Defense & PASS / CALL / SWITCH button labels only when state actually changes (preserves active swipe highlights)
    const offense = sim.screen === 'training' ? true : sim.playerHasBall;
    const passBtnMode = sim.getPassButtonMode();
    this.isOffenseMode = offense;
    this.passButtonMode = passBtnMode;
    const desiredMode: 'offense' | 'defense' | 'training' =
      sim.screen === 'training' ? 'training' : offense ? 'offense' : 'defense';
    const actionKey = `${desiredMode}_${passBtnMode}`;
    if (actionKey !== this.lastActionRenderKey) {
      this.lastActionRenderKey = actionKey;
      this.renderActionButtons(desiredMode, passBtnMode);
    }

    // Opponent Starhunter alert & Catch button (match only, when sprite is visible)
    this.spriteAlert.style.display = sim.opponentChasingSprite && sim.screen === 'playing' && sim.sprite.visible ? 'block' : 'none';
    this.btnCatchSprite.style.display =
      sim.nearSpriteForCatch && sim.screen === 'playing' && !sim.sprite.caught && sim.sprite.visible ? 'block' : 'none';

    // Sync Power Shot button glowing >>> animation even when triggered via keyboard (U / Shift+J) or debug
    const isPowerCharging = sim.chargingShot && sim.shotType === 'power';
    if (isPowerCharging && !this.btnActShoot.classList.contains('swipe-power')) {
      this.setSwipeFeedback('shoot', this.btnActShoot, 'swipe-power', 'POWER SHOT', '大力抽射');
    } else if (!isPowerCharging && !this.btnActShoot.classList.contains('pressed') && this.swipeFlashTimers.shoot === undefined && this.btnActShoot.classList.contains('swipe-power')) {
      this.clearSwipeFeedback(this.btnActShoot);
      this.lastActionRenderKey = '';
    }

    // Keep center screen 80% pure: subtle reticle only; charge bar lives diegetically above the player's head in 3D
    const isFlight = sim.screen === 'playing' || sim.screen === 'training';
    this.reticleWrap.style.display = isFlight && sim.cameraMode === 1 && sim.goalCamTimer <= 0 ? 'block' : 'none';
    this.chargeBarWrap.style.opacity = '0';
    this.chargeLabel.style.opacity = '0';
    this.chargeBarFill.style.width = `${Math.round(sim.shotCharge * 100)}%`;

    // Screen-space weather & speed FX (smoothly faded with continuous stormWeight & snowWeight)
    const inArena = isFlight || sim.screen === 'penalty';
    const speedCol = sim.getSpeedLinesColor();
    if (this.fxSpeedlines.dataset.col !== speedCol) {
      this.fxSpeedlines.dataset.col = speedCol;
      this.fxSpeedlines.style.setProperty('--fx-speed-color', speedCol);
    }
    this.fxSpeedlines.style.opacity = String(sim.speedLinesAlpha);
    this.fxThornWarn.style.opacity = String(sim.thornWarningAlpha);
    this.fxRaindrops.style.opacity = inArena ? String(Number((0.68 * sim.stormWeight).toFixed(3))) : '0';
    this.fxFrost.style.opacity = inArena ? String(Number((0.82 * sim.snowWeight).toFixed(3))) : '0';
    this.fxLightning.style.opacity = String(Number((lightningFlash * 0.55).toFixed(3)));

    if (this.goalBannerTimer > 0) {
      this.goalBannerTimer -= dt;
      if (this.goalBannerTimer <= 0) {
        this.fxGoalBanner.classList.remove('show');
      }
    }

    if (this.goalBroadcastTimer > 0) {
      this.goalBroadcastTimer -= dt;
      if (this.goalBroadcastTimer <= 0) {
        this.fcGoalBroadcast.classList.remove('show');
        this.fcGoalWipe.classList.remove('active');
      }
    }

    if (isFlight) {
      this.drawRadar(sim);
    }
  }

  private drawRadar(sim: MatchSimulation): void {
    const ctx = this.radarCtx;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Crisp hero-shooter esports tactical grid & cyan-white court lines
    const pad = 10;
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.52)';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);

    // Halfway line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(w / 2, pad);
    ctx.lineTo(w / 2, h - pad);
    ctx.stroke();

    // Center circle
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, h * 0.24, 0, Math.PI * 2);
    ctx.stroke();

    // Goal boxes left & right (home cyan / away orange accents)
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.72)';
    ctx.strokeRect(pad, h * 0.28, 18, h * 0.44);
    ctx.strokeStyle = 'rgba(255, 156, 0, 0.72)';
    ctx.strokeRect(w - pad - 18, h * 0.28, 18, h * 0.44);

    const mapX = (z: number) => w * 0.5 - (z / DOME_RZ) * (w * 0.42);
    const mapY = (x: number) => h * 0.5 + (x / DOME_RX) * (h * 0.38);
    const pY = sim.activeRider.position.y;
    const homeHex = getTeamConfig(sim.getHomeTeamId()).primaryHex;
    const awayHex = getTeamConfig(sim.getAwayTeamId()).primaryHex;

    const drawDot = (wx: number, wy: number, wz: number, color: string, r: number, showAltArrow = false, ring = false) => {
      const px = mapX(wz);
      const py = mapY(wx);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
      if (ring) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      if (showAltArrow && Math.abs(wy - pY) > 7) {
        ctx.fillStyle = wy > pY ? '#7ef0ff' : '#ffd447';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(wy > pY ? '▲' : '▼', px, py - r - 2);
      }
    };

    // Riders
    for (const r of sim.riders) {
      const isMe = r.id === sim.activeRider.id;
      const col = isMe ? '#ffffff' : r.team === 'home' ? homeHex : awayHex;
      drawDot(r.position.x, r.position.y, r.position.z, col, isMe ? 5.0 : 3.8, !isMe, isMe);
    }
    // Iron Thorns
    for (const t of sim.ironThorns) {
      drawDot(t.position.x, t.position.y, t.position.z, '#1f2430', 3.6, true, true);
    }
    // Scoring Ball
    drawDot(sim.ballPos.x, sim.ballPos.y, sim.ballPos.z, '#ff3344', 4.4, true, true);

    // Golden Winged Starlight Sprite icon (match only, when visible)
    if (sim.screen === 'playing' && !sim.sprite.caught && sim.sprite.visible) {
      const sx = mapX(sim.sprite.position.z);
      const sy = mapY(sim.sprite.position.x);
      ctx.save();
      ctx.translate(sx, sy);
      // Wings
      ctx.strokeStyle = '#fff5b8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-3, 0);
      ctx.quadraticCurveTo(-9, -6, -12, -2);
      ctx.moveTo(3, 0);
      ctx.quadraticCurveTo(9, -6, 12, -2);
      ctx.stroke();
      // Golden orb
      ctx.fillStyle = '#ffd447';
      ctx.beginPath();
      ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (Math.abs(sim.sprite.position.y - pY) > 7) {
        ctx.fillStyle = '#ffd447';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(sim.sprite.position.y > pY ? '▲' : '▼', sx, sy - 7);
      }
    }
  }
}
