import { loadSetting, saveSetting } from './platform';
import {
  DEFAULT_LINEUP,
  getSquadPlayer,
  HOUSES,
  HouseConfig,
  HouseId,
  LineupAssignment,
} from './types';

export type NationId = 'IRL' | 'BUL' | 'FRA' | 'GBR' | 'JPN' | 'BRA' | 'AUS' | 'USA';
export type TeamId = HouseId | NationId;

export interface AITacticsProfile {
  powerShotFreq: number;     // 0..1 chance AI striker fires Power Shot
  finesseShotFreq: number;   // 0..1 chance AI striker fires Finesse Curve Shot
  passFreq: number;          // 0..1 chance AI striker passes on fast break
  tackleAggression: number;  // 0.7..1.45 multiplier on tackle frequency & physicality
  speedMod: number;          // 0.94..1.12 flight speed multiplier
  seekerAgility: number;     // 0.90..1.28 starhunter pursuit & catch modifier
  skillMoveFreq: number;     // 0..1 tendency for evasive flair
  tacticTagZh: string;
  tacticTagEn: string;
  tacticDescZh: string;
}

export interface NationTeamConfig extends Omit<HouseConfig, 'id'> {
  id: NationId;
  isNation: true;
  accentHex: string;
  ovr: number;
  tactics: AITacticsProfile;
}

export type TeamConfig = (HouseConfig & { isNation?: false; ovr?: number; tactics?: AITacticsProfile }) | NationTeamConfig;

export const NATION_IDS: NationId[] = ['IRL', 'BUL', 'FRA', 'GBR', 'JPN', 'BRA', 'AUS', 'USA'];
export const HOUSE_IDS: HouseId[] = ['IGNIS', 'AQUAR', 'AURA', 'TERRA'];

export const HOUSE_TACTICS: Record<HouseId, AITacticsProfile> = {
  IGNIS: {
    powerShotFreq: 0.45,
    finesseShotFreq: 0.28,
    passFreq: 0.48,
    tackleAggression: 1.12,
    speedMod: 1.04,
    seekerAgility: 1.06,
    skillMoveFreq: 0.45,
    tacticTagZh: '熾焰快攻',
    tacticTagEn: 'SOLAR BLITZ',
    tacticDescZh: '高壓前場推進與強勢火力射門。',
  },
  AQUAR: {
    powerShotFreq: 0.34,
    finesseShotFreq: 0.42,
    passFreq: 0.56,
    tackleAggression: 1.18,
    speedMod: 1.02,
    seekerAgility: 1.05,
    skillMoveFreq: 0.50,
    tacticTagZh: '凌厲反擊',
    tacticTagEn: 'TIDAL COUNTER',
    tacticDescZh: '精準攔截後迅速發動弧線反擊。',
  },
  AURA: {
    powerShotFreq: 0.24,
    finesseShotFreq: 0.55,
    passFreq: 0.64,
    tackleAggression: 0.95,
    speedMod: 1.06,
    seekerAgility: 1.12,
    skillMoveFreq: 0.62,
    tacticTagZh: '疾風控場',
    tacticTagEn: 'TEMPEST FLOW',
    tacticDescZh: '極致空中機動與細膩傳導搓射。',
  },
  TERRA: {
    powerShotFreq: 0.52,
    finesseShotFreq: 0.24,
    passFreq: 0.44,
    tackleAggression: 1.24,
    speedMod: 0.99,
    seekerAgility: 1.00,
    skillMoveFreq: 0.32,
    tacticTagZh: '磐岩鐵壁',
    tacticTagEn: 'BASTION WALL',
    tacticDescZh: '強悍身體對抗與穩健重砲終結。',
  },
};

export const NATION_TEAMS: Record<NationId, NationTeamConfig> = {
  IRL: {
    id: 'IRL',
    isNation: true,
    abbr: 'IRL',
    enName: 'IRELAND',
    zhName: '愛爾蘭',
    primaryHex: '#00b865',
    secondaryHex: '#ffd447',
    accentHex: '#38ffb3',
    primaryColor: 0x00b865,
    secondaryColor: 0xffd447,
    crestImg: '',
    emblemZh: '翡翠三葉翼',
    emblemEn: 'EMERALD CLOVER',
    mottoZh: '極速傳導・綠色閃電',
    mottoEn: 'BLITZ PASS • EMERALD FURY',
    ovr: 94,
    bannerGradient: 'linear-gradient(135deg, rgba(0, 168, 92, 0.94) 0%, rgba(6, 48, 32, 0.96) 62%, rgba(255, 212, 71, 0.36) 100%)',
    tactics: {
      powerShotFreq: 0.28,
      finesseShotFreq: 0.44,
      passFreq: 0.80,
      tackleAggression: 1.02,
      speedMod: 1.09,
      seekerAgility: 1.06,
      skillMoveFreq: 0.62,
      tacticTagZh: '高速傳導快攻',
      tacticTagEn: 'FAST BREAK',
      tacticDescZh: '極致高速短傳滲透與反擊快攻，前鋒群連動頻繁。',
    },
  },
  BUL: {
    id: 'BUL',
    isNation: true,
    abbr: 'BUL',
    enName: 'BULGARIA',
    zhName: '保加利亞',
    primaryHex: '#d91e36',
    secondaryHex: '#f5f8fc',
    accentHex: '#ff5268',
    primaryColor: 0xd91e36,
    secondaryColor: 0xf5f8fc,
    crestImg: '',
    emblemZh: '緋紅戰獅',
    emblemEn: 'CRIMSON LION',
    mottoZh: '重砲遠射・鐵血衝撞',
    mottoEn: 'POWER SHOT • IRON IMPACT',
    ovr: 93,
    bannerGradient: 'linear-gradient(135deg, rgba(196, 22, 46, 0.94) 0%, rgba(56, 8, 16, 0.96) 62%, rgba(245, 248, 252, 0.28) 100%)',
    tactics: {
      powerShotFreq: 0.74,
      finesseShotFreq: 0.16,
      passFreq: 0.36,
      tackleAggression: 1.38,
      speedMod: 1.03,
      seekerAgility: 1.15,
      skillMoveFreq: 0.35,
      tacticTagZh: '重砲衝撞流',
      tacticTagEn: 'POWER & BRUTE',
      tacticDescZh: '偏好超遠距 Power Shot 大力抽射與高強度身體衝撞搶斷。',
    },
  },
  FRA: {
    id: 'FRA',
    isNation: true,
    abbr: 'FRA',
    enName: 'FRANCE',
    zhName: '法國',
    primaryHex: '#1859eb',
    secondaryHex: '#ff4265',
    accentHex: '#48b8ff',
    primaryColor: 0x1859eb,
    secondaryColor: 0xff4265,
    crestImg: '',
    emblemZh: '星輝鳶尾',
    emblemEn: 'AZURE FLEUR',
    mottoZh: '弧線藝術・優雅制空',
    mottoEn: 'ARCANE FINESSE • ELEGANCE',
    ovr: 92,
    bannerGradient: 'linear-gradient(135deg, rgba(24, 89, 235, 0.94) 0%, rgba(12, 26, 72, 0.96) 62%, rgba(255, 66, 101, 0.34) 100%)',
    tactics: {
      powerShotFreq: 0.24,
      finesseShotFreq: 0.76,
      passFreq: 0.66,
      tackleAggression: 0.94,
      speedMod: 1.04,
      seekerAgility: 1.08,
      skillMoveFreq: 0.68,
      tacticTagZh: '弧線搓射大師',
      tacticTagEn: 'FINESSE ART',
      tacticDescZh: '擅長高弧度 Finesse 搓射與細膩花式變向撕裂防線。',
    },
  },
  GBR: {
    id: 'GBR',
    isNation: true,
    abbr: 'GBR',
    enName: 'GREAT BRITAIN',
    zhName: '英國',
    primaryHex: '#153a8a',
    secondaryHex: '#ff2b4a',
    accentHex: '#ffffff',
    primaryColor: 0x153a8a,
    secondaryColor: 0xff2b4a,
    crestImg: '',
    emblemZh: '皇家冠盾',
    emblemEn: 'ROYAL CROWN',
    mottoZh: '紀律防守・全能均衡',
    mottoEn: 'ROYAL DISCIPLINE • BALANCED',
    ovr: 92,
    bannerGradient: 'linear-gradient(135deg, rgba(21, 58, 138, 0.94) 0%, rgba(14, 22, 48, 0.96) 62%, rgba(255, 43, 74, 0.36) 100%)',
    tactics: {
      powerShotFreq: 0.42,
      finesseShotFreq: 0.38,
      passFreq: 0.60,
      tackleAggression: 1.18,
      speedMod: 1.03,
      seekerAgility: 1.07,
      skillMoveFreq: 0.48,
      tacticTagZh: '全能鐵壁陣型',
      tacticTagEn: 'ROYAL GUARD',
      tacticDescZh: '攻守紀律嚴明，兼顧穩固禁區防守與高效邊路突襲。',
    },
  },
  JPN: {
    id: 'JPN',
    isNation: true,
    abbr: 'JPN',
    enName: 'JAPAN',
    zhName: '日本',
    primaryHex: '#1c2f7a',
    secondaryHex: '#ff4f9a',
    accentHex: '#ff8cc2',
    primaryColor: 0x1c2f7a,
    secondaryColor: 0xff4f9a,
    crestImg: '',
    emblemZh: '旭櫻天隼',
    emblemEn: 'SAKURA FALCON',
    mottoZh: '神速追星・靈動閃切',
    mottoEn: 'AGILE SEEKER • RAZOR SWIFT',
    ovr: 93,
    bannerGradient: 'linear-gradient(135deg, rgba(28, 47, 122, 0.94) 0%, rgba(18, 16, 46, 0.96) 62%, rgba(255, 79, 154, 0.38) 100%)',
    tactics: {
      powerShotFreq: 0.22,
      finesseShotFreq: 0.64,
      passFreq: 0.72,
      tackleAggression: 0.96,
      speedMod: 1.08,
      seekerAgility: 1.26,
      skillMoveFreq: 0.74,
      tacticTagZh: '極速追星靈動',
      tacticTagEn: 'AGILE SEEKER',
      tacticDescZh: '追星手擁有全賽事頂尖俯衝速度與鎖定能力，搭配精準搓射。',
    },
  },
  BRA: {
    id: 'BRA',
    isNation: true,
    abbr: 'BRA',
    enName: 'BRAZIL',
    zhName: '巴西',
    primaryHex: '#f5c400',
    secondaryHex: '#00a854',
    accentHex: '#24ff8a',
    primaryColor: 0xf5c400,
    secondaryColor: 0x00a854,
    crestImg: '',
    emblemZh: '森巴金星',
    emblemEn: 'SOLAR SAMBA',
    mottoZh: '森巴狂潮・花式破門',
    mottoEn: 'SAMBA FLAIR • GOAL STORM',
    ovr: 94,
    bannerGradient: 'linear-gradient(135deg, rgba(214, 162, 0, 0.94) 0%, rgba(22, 46, 20, 0.96) 62%, rgba(0, 184, 92, 0.42) 100%)',
    tactics: {
      powerShotFreq: 0.46,
      finesseShotFreq: 0.46,
      passFreq: 0.64,
      tackleAggression: 1.04,
      speedMod: 1.08,
      seekerAgility: 1.05,
      skillMoveFreq: 0.86,
      tacticTagZh: '森巴花式狂攻',
      tacticTagEn: 'SAMBA FLAIR',
      tacticDescZh: '華麗空中花式盤帶與高產量進球火力，令對手防不勝防。',
    },
  },
  AUS: {
    id: 'AUS',
    isNation: true,
    abbr: 'AUS',
    enName: 'AUSTRALIA',
    zhName: '澳洲',
    primaryHex: '#f58c00',
    secondaryHex: '#009e6b',
    accentHex: '#ffd147',
    primaryColor: 0xf58c00,
    secondaryColor: 0x009e6b,
    crestImg: '',
    emblemZh: '南十字星翼',
    emblemEn: 'SOUTHERN CROSS',
    mottoZh: '高空壓迫・無盡耐力',
    mottoEn: 'AERIAL PRESS • ENDURANCE',
    ovr: 90,
    bannerGradient: 'linear-gradient(135deg, rgba(218, 120, 0, 0.94) 0%, rgba(16, 44, 34, 0.96) 62%, rgba(0, 168, 114, 0.38) 100%)',
    tactics: {
      powerShotFreq: 0.50,
      finesseShotFreq: 0.30,
      passFreq: 0.54,
      tackleAggression: 1.24,
      speedMod: 1.06,
      seekerAgility: 1.04,
      skillMoveFreq: 0.50,
      tacticTagZh: '高空耐力壓迫',
      tacticTagEn: 'AERIAL PRESS',
      tacticDescZh: '全場高強度緊逼與充沛體能，擅長拖垮對手節奏。',
    },
  },
  USA: {
    id: 'USA',
    isNation: true,
    abbr: 'USA',
    enName: 'USA',
    zhName: '美國',
    primaryHex: '#1c54e8',
    secondaryHex: '#ff2b4a',
    accentHex: '#3ceeff',
    primaryColor: 0x1c54e8,
    secondaryColor: 0xff2b4a,
    crestImg: '',
    emblemZh: '星條蒼鷹',
    emblemEn: 'STAR EAGLE',
    mottoZh: '雷霆直攻・爆發推進',
    mottoEn: 'BLITZ STRIKE • OVERDRIVE',
    ovr: 91,
    bannerGradient: 'linear-gradient(135deg, rgba(28, 84, 232, 0.94) 0%, rgba(18, 22, 54, 0.96) 62%, rgba(255, 43, 74, 0.38) 100%)',
    tactics: {
      powerShotFreq: 0.62,
      finesseShotFreq: 0.24,
      passFreq: 0.52,
      tackleAggression: 1.20,
      speedMod: 1.07,
      seekerAgility: 1.04,
      skillMoveFreq: 0.52,
      tacticTagZh: '強力直攻推進',
      tacticTagEn: 'BLITZ OFFENSE',
      tacticDescZh: '直線極速突破與猛烈遠距離重砲轟炸。',
    },
  },
};

export function isNationId(id: string): id is NationId {
  return id in NATION_TEAMS;
}

export function getTeamConfig(id: TeamId): TeamConfig {
  if (isNationId(id)) return NATION_TEAMS[id];
  return HOUSES[id as HouseId] || HOUSES.IGNIS;
}

export function getTeamTactics(id: TeamId): AITacticsProfile {
  if (isNationId(id)) return NATION_TEAMS[id].tactics;
  return HOUSE_TACTICS[id as HouseId] || HOUSE_TACTICS.IGNIS;
}

/**
 * Generates an Overwatch-style high-contrast geometric vector SVG crest for each National Team.
 */
export function renderNationCrestSVG(nationId: NationId): string {
  const t = NATION_TEAMS[nationId];
  const p = t.primaryHex;
  const s = t.secondaryHex;
  const a = t.accentHex;

  let glyph = '';
  switch (nationId) {
    case 'IRL':
      // Stylized geometric shamrock + speed chevrons
      glyph = `
        <circle cx="32" cy="24" r="7.5" fill="${s}"/>
        <circle cx="24" cy="34" r="7.5" fill="${s}"/>
        <circle cx="40" cy="34" r="7.5" fill="${s}"/>
        <path d="M32 34 L32 49" stroke="${s}" stroke-width="4" stroke-linecap="round"/>
        <circle cx="32" cy="31" r="3.5" fill="${p}"/>`;
      break;
    case 'BUL':
      // Fierce angular crimson-white lightning fangs / lion crown
      glyph = `
        <polygon points="18,42 22,20 32,29 42,20 46,42 32,49" fill="${s}"/>
        <polygon points="24,39 27,27 32,33 37,27 40,39 32,44" fill="${p}"/>
        <polygon points="32,14 36,21 28,21" fill="#ffd447"/>`;
      break;
    case 'FRA':
      // Sleek geometric fleur-de-lis wings
      glyph = `
        <path d="M32 14 L38 28 L32 48 L26 28 Z" fill="#ffffff"/>
        <path d="M29 33 C20 33 17 24 22 19 C22 25 25 28 29 29 Z" fill="${s}"/>
        <path d="M35 33 C44 33 47 24 42 19 C42 25 39 28 35 29 Z" fill="${s}"/>
        <rect x="22" y="34" width="20" height="4" rx="2" fill="#ffd447"/>`;
      break;
    case 'GBR':
      // Geometric Union cross + royal crown
      glyph = `
        <path d="M16 18 L48 46 M48 18 L16 46" stroke="#ffffff" stroke-width="6"/>
        <path d="M16 18 L48 46 M48 18 L16 46" stroke="${s}" stroke-width="2.6"/>
        <path d="M32 14 L32 50 M14 32 L50 32" stroke="#ffffff" stroke-width="8"/>
        <path d="M32 14 L32 50 M14 32 L50 32" stroke="${s}" stroke-width="4.4"/>
        <polygon points="24,20 28,13 32,18 36,13 40,20" fill="#ffd447"/>`;
      break;
    case 'JPN':
      // Rising sun core + sakura-falcon wings
      glyph = `
        <circle cx="32" cy="31" r="11" fill="${s}"/>
        <path d="M13 28 L25 25 L21 36 Z" fill="#ffffff"/>
        <path d="M51 28 L39 25 L43 36 Z" fill="#ffffff"/>
        <polygon points="32,16 35,23 32,21 29,23" fill="#ffffff"/>
        <circle cx="32" cy="31" r="4.5" fill="#ffffff" opacity="0.9"/>`;
      break;
    case 'BRA':
      // Iconic diamond + emerald star core
      glyph = `
        <polygon points="32,14 50,32 32,50 14,32" fill="${s}" stroke="#ffffff" stroke-width="2"/>
        <circle cx="32" cy="32" r="9.5" fill="#123a8a"/>
        <path d="M23 33 Q32 27 41 33" stroke="#ffffff" stroke-width="2.4" fill="none"/>
        <polygon points="32,24 33.8,29 39,29 34.8,32 36.4,37 32,34 27.6,37 29.2,32 25,29 30.2,29" fill="#ffd447" transform="scale(0.65) translate(17,15)"/>`;
      break;
    case 'AUS':
      // Boomerang arc + Southern Cross stars
      glyph = `
        <path d="M16 42 Q26 18 48 22 Q34 28 24 46 Z" fill="${s}" stroke="#ffffff" stroke-width="1.5"/>
        <circle cx="39" cy="33" r="3" fill="#ffffff"/>
        <circle cx="44" cy="40" r="2.4" fill="#ffffff"/>
        <circle cx="33" cy="42" r="2.4" fill="#ffffff"/>
        <circle cx="39" cy="46" r="2" fill="#ffd447"/>`;
      break;
    case 'USA':
      // Bold esports star + twin speed stripes
      glyph = `
        <rect x="16" y="38" width="32" height="4" fill="${s}"/>
        <rect x="19" y="44" width="26" height="3.5" fill="#ffffff"/>
        <polygon points="32,13 36,24 48,24 38,31 42,41 32,35 22,41 26,31 16,24 28,24" fill="#ffffff" stroke="${a}" stroke-width="1.2"/>`;
      break;
  }

  return `<svg class="nation-crest-svg" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-label="${t.zhName} ${t.enName}">
    <defs>
      <linearGradient id="ncg-${nationId}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${p}"/>
        <stop offset="100%" stop-color="#0b1020"/>
      </linearGradient>
    </defs>
    <polygon points="32,3 57,15 53,45 32,61 11,45 7,15" fill="url(#ncg-${nationId})" stroke="${s}" stroke-width="3.2"/>
    <polygon points="32,8 52,18 49,43 32,56 15,43 12,18" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.2"/>
    ${glyph}
  </svg>`;
}

/**
 * Draws a stylized geometric emblem onto a 2D canvas for 3D stadium banners & rider chest crests.
 */
export function drawNationCrestOnCanvas(
  ctx: CanvasRenderingContext2D,
  nationId: NationId,
  cx: number,
  cy: number,
  r: number
): void {
  const t = NATION_TEAMS[nationId];
  ctx.save();
  ctx.translate(cx, cy);

  // Outer hexagonal shield
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.86, -r * 0.45);
  ctx.lineTo(r * 0.72, r * 0.56);
  ctx.lineTo(0, r);
  ctx.lineTo(-r * 0.72, r * 0.56);
  ctx.lineTo(-r * 0.86, -r * 0.45);
  ctx.closePath();
  const grad = ctx.createLinearGradient(-r, -r, r, r);
  grad.addColorStop(0, t.primaryHex);
  grad.addColorStop(1, '#0b1020');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.11);
  ctx.strokeStyle = t.secondaryHex;
  ctx.stroke();

  // Inner bold esports monogram + star accent
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(r * 0.62)}px ChakraPetch, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(t.abbr, 0, r * 0.04);

  // Top accent diamond
  ctx.fillStyle = t.accentHex;
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.72);
  ctx.lineTo(r * 0.16, -r * 0.52);
  ctx.lineTo(0, -r * 0.34);
  ctx.lineTo(-r * 0.16, -r * 0.52);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

/* ==================== 1. WORLD CUP KNOCKOUT TOURNAMENT ==================== */

export type WorldCupStage = 'select' | 'qf' | 'sf' | 'final' | 'champion' | 'eliminated';

export interface BracketMatch {
  id: string;
  home: NationId | null;
  away: NationId | null;
  homeScore: number | null;
  awayScore: number | null;
  winner: NationId | null;
  played: boolean;
  isPlayerMatch: boolean;
}

export interface WorldCupState {
  active: boolean;
  playerTeam: NationId | null;
  stage: WorldCupStage;
  qf: BracketMatch[];
  sf: BracketMatch[];
  final: BracketMatch | null;
  champion: NationId | null;
  galleonsEarned: number;
  matchesWon: number;
  goalsScored: number;
  snitchCatches: number;
}

export const WORLD_CUP_REWARDS = {
  qfWin: 500,
  sfWin: 1000,
  finalWin: 2500,
  eliminatedBonus: 150,
};

export function createEmptyWorldCup(): WorldCupState {
  return {
    active: false,
    playerTeam: null,
    stage: 'select',
    qf: [],
    sf: [],
    final: null,
    champion: null,
    galleonsEarned: 0,
    matchesWon: 0,
    goalsScored: 0,
    snitchCatches: 0,
  };
}

export function startNewWorldCup(playerTeam: NationId): WorldCupState {
  // Shuffle remaining 7 national teams deterministically-ish with Math.random
  const others = NATION_IDS.filter((id) => id !== playerTeam);
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [others[i], others[j]] = [others[j], others[i]];
  }

  const qf: BracketMatch[] = [
    { id: 'qf1', home: playerTeam, away: others[0], homeScore: null, awayScore: null, winner: null, played: false, isPlayerMatch: true },
    { id: 'qf2', home: others[1], away: others[2], homeScore: null, awayScore: null, winner: null, played: false, isPlayerMatch: false },
    { id: 'qf3', home: others[3], away: others[4], homeScore: null, awayScore: null, winner: null, played: false, isPlayerMatch: false },
    { id: 'qf4', home: others[5], away: others[6], homeScore: null, awayScore: null, winner: null, played: false, isPlayerMatch: false },
  ];

  const sf: BracketMatch[] = [
    { id: 'sf1', home: null, away: null, homeScore: null, awayScore: null, winner: null, played: false, isPlayerMatch: false },
    { id: 'sf2', home: null, away: null, homeScore: null, awayScore: null, winner: null, played: false, isPlayerMatch: false },
  ];

  const final: BracketMatch = {
    id: 'final',
    home: null,
    away: null,
    homeScore: null,
    awayScore: null,
    winner: null,
    played: false,
    isPlayerMatch: false,
  };

  return {
    active: true,
    playerTeam,
    stage: 'qf',
    qf,
    sf,
    final,
    champion: null,
    galleonsEarned: 0,
    matchesWon: 0,
    goalsScored: 0,
    snitchCatches: 0,
  };
}

/**
 * Simulates an AI vs AI match using OVR and tactical tendencies (goals = 10 pts, Starlight Orb = 150 pts).
 */
export function simulateAIMatch(
  homeId: TeamId,
  awayId: TeamId
): {
  homeScore: number;
  awayScore: number;
  homeGoals: number;
  awayGoals: number;
  homeCaughtSprite: boolean;
  awayCaughtSprite: boolean;
  winner: TeamId;
} {
  const hTac = getTeamTactics(homeId);
  const aTac = getTeamTactics(awayId);
  const hOvr = isNationId(homeId) ? NATION_TEAMS[homeId].ovr : 90;
  const aOvr = isNationId(awayId) ? NATION_TEAMS[awayId].ovr : 90;

  // Compute goal output influenced by attacking flair, passing, and OVR
  const hAttack = (hOvr - 84) * 0.32 + hTac.powerShotFreq * 2.4 + hTac.passFreq * 2.2 + hTac.skillMoveFreq * 1.8;
  const aAttack = (aOvr - 84) * 0.32 + aTac.powerShotFreq * 2.4 + aTac.passFreq * 2.2 + aTac.skillMoveFreq * 1.8;

  let homeGoals = Math.max(1, Math.round(2.5 + hAttack * (0.55 + Math.random() * 0.85)));
  let awayGoals = Math.max(1, Math.round(2.5 + aAttack * (0.55 + Math.random() * 0.85)));

  // Starlight Orb capture chance weighted by seekerAgility
  const hSeeker = hTac.seekerAgility * (0.75 + Math.random() * 0.5);
  const aSeeker = aTac.seekerAgility * (0.75 + Math.random() * 0.5);
  const homeCaughtSprite = hSeeker >= aSeeker;
  const awayCaughtSprite = !homeCaughtSprite;

  let homeScore = homeGoals * 10 + (homeCaughtSprite ? 150 : 0);
  let awayScore = awayGoals * 10 + (awayCaughtSprite ? 150 : 0);

  // Break ties (penalty shootout winner +10)
  if (homeScore === awayScore) {
    if (Math.random() < 0.5) {
      homeGoals += 1;
      homeScore += 10;
    } else {
      awayGoals += 1;
      awayScore += 10;
    }
  }

  return {
    homeScore,
    awayScore,
    homeGoals,
    awayGoals,
    homeCaughtSprite,
    awayCaughtSprite,
    winner: homeScore > awayScore ? homeId : awayId,
  };
}

export function getNextWorldCupMatch(
  wc: WorldCupState
): { stage: 'qf' | 'sf' | 'final'; match: BracketMatch; opponent: NationId } | null {
  if (!wc.active || !wc.playerTeam) return null;
  if (wc.stage === 'qf') {
    const m = wc.qf.find((x) => x.isPlayerMatch && !x.played);
    if (m && m.home && m.away) {
      const opp = m.home === wc.playerTeam ? m.away : m.home;
      return { stage: 'qf', match: m, opponent: opp };
    }
  } else if (wc.stage === 'sf') {
    const m = wc.sf.find((x) => x.isPlayerMatch && !x.played);
    if (m && m.home && m.away) {
      const opp = m.home === wc.playerTeam ? m.away : m.home;
      return { stage: 'sf', match: m, opponent: opp };
    }
  } else if (wc.stage === 'final' && wc.final && !wc.final.played && wc.final.home && wc.final.away) {
    const opp = wc.final.home === wc.playerTeam ? wc.final.away : wc.final.home;
    return { stage: 'final', match: wc.final, opponent: opp };
  }
  return null;
}

export function recordWorldCupPlayerMatch(
  wc: WorldCupState,
  playerScore: number,
  oppScore: number,
  playerGoals: number,
  playerCaughtSprite: boolean
): {
  state: WorldCupState;
  galleonsAwarded: number;
  advanced: boolean;
  isChampion: boolean;
  eliminated: boolean;
} {
  const next: WorldCupState = structuredClone(wc);
  if (!next.active || !next.playerTeam) {
    return { state: next, galleonsAwarded: 0, advanced: false, isChampion: false, eliminated: false };
  }

  const pTeam = next.playerTeam;
  const playerWon = playerScore >= oppScore;
  next.goalsScored += Math.max(0, playerGoals);
  if (playerCaughtSprite) next.snitchCatches += 1;

  let galleonsAwarded = 0;
  let advanced = false;
  let isChampion = false;
  let eliminated = false;

  const simMatch = (m: BracketMatch) => {
    if (m.played || !m.home || !m.away) return;
    const res = simulateAIMatch(m.home, m.away);
    m.homeScore = res.homeScore;
    m.awayScore = res.awayScore;
    m.winner = res.winner as NationId;
    m.played = true;
  };

  if (next.stage === 'qf') {
    const pm = next.qf.find((m) => m.isPlayerMatch)!;
    if (pm) {
      pm.homeScore = pm.home === pTeam ? playerScore : oppScore;
      pm.awayScore = pm.away === pTeam ? playerScore : oppScore;
      pm.winner = playerWon ? pTeam : (pm.home === pTeam ? pm.away : pm.home);
      pm.played = true;
    }
    for (const m of next.qf) simMatch(m);

    // Populate SF
    next.sf[0].home = next.qf[0].winner;
    next.sf[0].away = next.qf[1].winner;
    next.sf[0].isPlayerMatch = next.sf[0].home === pTeam || next.sf[0].away === pTeam;

    next.sf[1].home = next.qf[2].winner;
    next.sf[1].away = next.qf[3].winner;
    next.sf[1].isPlayerMatch = next.sf[1].home === pTeam || next.sf[1].away === pTeam;

    if (playerWon) {
      next.matchesWon += 1;
      galleonsAwarded = WORLD_CUP_REWARDS.qfWin;
      next.stage = 'sf';
      advanced = true;
    } else {
      // Simulate rest of bracket to crown an AI champion
      for (const m of next.sf) simMatch(m);
      if (next.final) {
        next.final.home = next.sf[0].winner;
        next.final.away = next.sf[1].winner;
        simMatch(next.final);
        next.champion = next.final.winner;
      }
      galleonsAwarded = WORLD_CUP_REWARDS.eliminatedBonus;
      next.stage = 'eliminated';
      eliminated = true;
    }
  } else if (next.stage === 'sf') {
    const pm = next.sf.find((m) => m.isPlayerMatch)!;
    if (pm) {
      pm.homeScore = pm.home === pTeam ? playerScore : oppScore;
      pm.awayScore = pm.away === pTeam ? playerScore : oppScore;
      pm.winner = playerWon ? pTeam : (pm.home === pTeam ? pm.away : pm.home);
      pm.played = true;
    }
    for (const m of next.sf) simMatch(m);

    if (next.final) {
      next.final.home = next.sf[0].winner;
      next.final.away = next.sf[1].winner;
      next.final.isPlayerMatch = next.final.home === pTeam || next.final.away === pTeam;
    }

    if (playerWon) {
      next.matchesWon += 1;
      galleonsAwarded = WORLD_CUP_REWARDS.sfWin;
      next.stage = 'final';
      advanced = true;
    } else {
      if (next.final) {
        simMatch(next.final);
        next.champion = next.final.winner;
      }
      galleonsAwarded = WORLD_CUP_REWARDS.eliminatedBonus;
      next.stage = 'eliminated';
      eliminated = true;
    }
  } else if (next.stage === 'final' && next.final) {
    const pm = next.final;
    pm.homeScore = pm.home === pTeam ? playerScore : oppScore;
    pm.awayScore = pm.away === pTeam ? playerScore : oppScore;
    pm.winner = playerWon ? pTeam : (pm.home === pTeam ? pm.away : pm.home);
    pm.played = true;
    next.champion = pm.winner;

    if (playerWon) {
      next.matchesWon += 1;
      galleonsAwarded = WORLD_CUP_REWARDS.finalWin;
      next.stage = 'champion';
      isChampion = true;
    } else {
      galleonsAwarded = WORLD_CUP_REWARDS.eliminatedBonus * 2;
      next.stage = 'eliminated';
      eliminated = true;
    }
  }

  next.galleonsEarned += galleonsAwarded;
  return { state: next, galleonsAwarded, advanced, isChampion, eliminated };
}

/* ==================== 2. HOUSE CUP SEASON (4-HOUSE DOUBLE ROUND-ROBIN) ==================== */

export interface HouseFixture {
  id: string;
  round: number; // 1..6
  home: HouseId;
  away: HouseId;
  homeScore: number | null;
  awayScore: number | null;
  homeGoals: number;
  awayGoals: number;
  homeCaughtSprite: boolean;
  awayCaughtSprite: boolean;
  played: boolean;
}

export interface HouseStandingRow {
  houseId: HouseId;
  played: number;
  wins: number;
  losses: number;
  totalPoints: number;
  pointsAgainst: number;
  goalsScored: number;
  snitchCatches: number;
}

export interface SeasonMVPInfo {
  houseId: HouseId;
  playerNameZh: string;
  playerNameEn: string;
  roleZh: string;
  goals: number;
  catches: number;
  rating: number;
}

export interface HouseCupState {
  active: boolean;
  playerHouse: HouseId;
  currentRound: number; // 1..6, 7 when finished
  completed: boolean;
  fixtures: HouseFixture[];
  standings: Record<HouseId, HouseStandingRow>;
  champion: HouseId | null;
  mvp: SeasonMVPInfo | null;
  galleonsEarned: number;
}

export const HOUSE_CUP_REWARDS = {
  matchWin: 350,
  matchLoss: 150,
  championBonus: 3000,
  completionBonus: 800,
};

const DOUBLE_RR_SCHEDULE: Array<{ round: number; home: HouseId; away: HouseId }> = [
  // First Half (Rounds 1-3)
  { round: 1, home: 'IGNIS', away: 'AQUAR' },
  { round: 1, home: 'AURA', away: 'TERRA' },
  { round: 2, home: 'IGNIS', away: 'AURA' },
  { round: 2, home: 'AQUAR', away: 'TERRA' },
  { round: 3, home: 'IGNIS', away: 'TERRA' },
  { round: 3, home: 'AQUAR', away: 'AURA' },
  // Second Half (Rounds 4-6, reversed home/away)
  { round: 4, home: 'AQUAR', away: 'IGNIS' },
  { round: 4, home: 'TERRA', away: 'AURA' },
  { round: 5, home: 'AURA', away: 'IGNIS' },
  { round: 5, home: 'TERRA', away: 'AQUAR' },
  { round: 6, home: 'TERRA', away: 'IGNIS' },
  { round: 6, home: 'AURA', away: 'AQUAR' },
];

export function createHouseCupSeason(playerHouse: HouseId): HouseCupState {
  const standings = {} as Record<HouseId, HouseStandingRow>;
  for (const h of HOUSE_IDS) {
    standings[h] = {
      houseId: h,
      played: 0,
      wins: 0,
      losses: 0,
      totalPoints: 0,
      pointsAgainst: 0,
      goalsScored: 0,
      snitchCatches: 0,
    };
  }

  const fixtures: HouseFixture[] = DOUBLE_RR_SCHEDULE.map((item, idx) => ({
    id: `hc_r${item.round}_m${(idx % 2) + 1}`,
    round: item.round,
    home: item.home,
    away: item.away,
    homeScore: null,
    awayScore: null,
    homeGoals: 0,
    awayGoals: 0,
    homeCaughtSprite: false,
    awayCaughtSprite: false,
    played: false,
  }));

  return {
    active: true,
    playerHouse,
    currentRound: 1,
    completed: false,
    fixtures,
    standings,
    champion: null,
    mvp: null,
    galleonsEarned: 0,
  };
}

export function getSortedHouseStandings(hc: HouseCupState): HouseStandingRow[] {
  return HOUSE_IDS.map((id) => hc.standings[id]).sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.goalsScored !== a.goalsScored) return b.goalsScored - a.goalsScored;
    if (b.snitchCatches !== a.snitchCatches) return b.snitchCatches - a.snitchCatches;
    return a.houseId.localeCompare(b.houseId);
  });
}

export function getNextHouseCupMatch(
  hc: HouseCupState
): { round: number; fixture: HouseFixture; opponent: HouseId; isPlayerHome: boolean } | null {
  if (!hc.active || hc.completed || hc.currentRound > 6) return null;
  const fixture = hc.fixtures.find(
    (f) => f.round === hc.currentRound && !f.played && (f.home === hc.playerHouse || f.away === hc.playerHouse)
  );
  if (!fixture) return null;
  const isPlayerHome = fixture.home === hc.playerHouse;
  return {
    round: fixture.round,
    fixture,
    opponent: isPlayerHome ? fixture.away : fixture.home,
    isPlayerHome,
  };
}

function applyFixtureToStandings(standings: Record<HouseId, HouseStandingRow>, f: HouseFixture): void {
  if (!f.played || f.homeScore === null || f.awayScore === null) return;
  const h = standings[f.home];
  const a = standings[f.away];
  h.played += 1;
  a.played += 1;
  h.totalPoints += f.homeScore;
  h.pointsAgainst += f.awayScore;
  a.totalPoints += f.awayScore;
  a.pointsAgainst += f.homeScore;
  h.goalsScored += f.homeGoals;
  a.goalsScored += f.awayGoals;
  if (f.homeCaughtSprite) h.snitchCatches += 1;
  if (f.awayCaughtSprite) a.snitchCatches += 1;
  if (f.homeScore >= f.awayScore) {
    h.wins += 1;
    a.losses += 1;
  } else {
    a.wins += 1;
    h.losses += 1;
  }
}

export function recordHouseCupPlayerMatch(
  hc: HouseCupState,
  playerScore: number,
  oppScore: number,
  playerGoals: number,
  oppGoals: number,
  playerCaughtSprite: boolean,
  oppCaughtSprite: boolean,
  lineup: LineupAssignment = DEFAULT_LINEUP
): {
  state: HouseCupState;
  galleonsAwarded: number;
  seasonFinished: boolean;
  isChampion: boolean;
} {
  const next: HouseCupState = structuredClone(hc);
  if (!next.active || next.completed) {
    return { state: next, galleonsAwarded: 0, seasonFinished: false, isChampion: false };
  }

  const roundFixtures = next.fixtures.filter((f) => f.round === next.currentRound);
  const playerWon = playerScore >= oppScore;

  for (const f of roundFixtures) {
    if (f.played) continue;
    if (f.home === next.playerHouse || f.away === next.playerHouse) {
      const pHome = f.home === next.playerHouse;
      f.homeScore = pHome ? playerScore : oppScore;
      f.awayScore = pHome ? oppScore : playerScore;
      f.homeGoals = pHome ? Math.max(0, playerGoals) : Math.max(0, oppGoals);
      f.awayGoals = pHome ? Math.max(0, oppGoals) : Math.max(0, playerGoals);
      f.homeCaughtSprite = pHome ? playerCaughtSprite : oppCaughtSprite;
      f.awayCaughtSprite = pHome ? oppCaughtSprite : playerCaughtSprite;
      f.played = true;
      applyFixtureToStandings(next.standings, f);
    } else {
      const sim = simulateAIMatch(f.home, f.away);
      f.homeScore = sim.homeScore;
      f.awayScore = sim.awayScore;
      f.homeGoals = sim.homeGoals;
      f.awayGoals = sim.awayGoals;
      f.homeCaughtSprite = sim.homeCaughtSprite;
      f.awayCaughtSprite = sim.awayCaughtSprite;
      f.played = true;
      applyFixtureToStandings(next.standings, f);
    }
  }

  let galleonsAwarded = playerWon ? HOUSE_CUP_REWARDS.matchWin : HOUSE_CUP_REWARDS.matchLoss;
  let seasonFinished = false;
  let isChampion = false;

  next.currentRound += 1;
  if (next.currentRound > 6) {
    next.completed = true;
    seasonFinished = true;
    const sorted = getSortedHouseStandings(next);
    const champRow = sorted[0];
    next.champion = champRow.houseId;
    isChampion = champRow.houseId === next.playerHouse;
    galleonsAwarded += isChampion ? HOUSE_CUP_REWARDS.championBonus : HOUSE_CUP_REWARDS.completionBonus;

    // Pick Season MVP from the Champion House
    if (champRow.houseId === next.playerHouse) {
      const star = champRow.snitchCatches >= 3
        ? getSquadPlayer(lineup.sth)
        : getSquadPlayer(lineup.st);
      next.mvp = {
        houseId: champRow.houseId,
        playerNameZh: star.zhName,
        playerNameEn: star.enName,
        roleZh: star.roleZh,
        goals: Math.max(1, Math.round(champRow.goalsScored * 0.45)),
        catches: champRow.snitchCatches,
        rating: Number(Math.min(9.9, 8.6 + champRow.wins * 0.2 + champRow.snitchCatches * 0.12).toFixed(1)),
      };
    } else {
      const aiStars: Record<HouseId, { zh: string; en: string; role: string }> = {
        IGNIS: { zh: '雷歐・炎翼', en: 'LEO FLARE', role: '前鋒' },
        AQUAR: { zh: '瑟琳・深潮', en: 'SERENE TIDE', role: '追星手' },
        AURA: { zh: '奧利安・風刃', en: 'ORION GALE', role: '前鋒' },
        TERRA: { zh: '巴斯頓・金盾', en: 'BASTION GOLD', role: '前鋒' },
      };
      const s = aiStars[champRow.houseId];
      next.mvp = {
        houseId: champRow.houseId,
        playerNameZh: s.zh,
        playerNameEn: s.en,
        roleZh: s.role,
        goals: Math.max(2, Math.round(champRow.goalsScored * 0.42)),
        catches: champRow.snitchCatches,
        rating: Number(Math.min(9.8, 8.5 + champRow.wins * 0.2).toFixed(1)),
      };
    }
  }

  next.galleonsEarned += galleonsAwarded;
  return { state: next, galleonsAwarded, seasonFinished, isChampion };
}

/* ==================== PERSISTENCE (localStorage + pillowfort.storage) ==================== */

export const TOURNAMENT_STORAGE_KEY = 'sky_magic_tournaments_v1';

export interface ActiveTournamentMatchContext {
  mode: 'worldcup' | 'housecup' | 'legend';
  stageLabelZh: string;
  stageLabelEn: string;
  homeTeam: TeamId;
  awayTeam: TeamId;
  playerTeam: TeamId;
  legendStageId?: string;
  startHomeScore?: number;
  startAwayScore?: number;
  timeLimitSec?: number;
  lockWeather?: boolean;
  requiredSpecialShot?: 'none' | 'power' | 'finesse' | 'any_special';
  objectiveZh?: string;
}

export interface TournamentSaveData {
  schemaVersion: number;
  galleons: number;
  worldCupTrophies: number;
  houseCupTrophies: number;
  worldCup: WorldCupState;
  houseCup: HouseCupState;
}

export function createDefaultTournamentSave(defaultHouse: HouseId = 'IGNIS'): TournamentSaveData {
  return {
    schemaVersion: 1,
    galleons: 12500,
    worldCupTrophies: 0,
    houseCupTrophies: 0,
    worldCup: createEmptyWorldCup(),
    houseCup: createHouseCupSeason(defaultHouse),
  };
}

export async function loadTournamentSave(defaultHouse: HouseId = 'IGNIS'): Promise<TournamentSaveData> {
  const fallback = createDefaultTournamentSave(defaultHouse);
  try {
    let rawStr: string | null = await loadSetting(TOURNAMENT_STORAGE_KEY);
    if (!rawStr) {
      try {
        rawStr = window.localStorage.getItem(TOURNAMENT_STORAGE_KEY);
      } catch {
        // sandboxed iframe
      }
    }
    if (!rawStr) return fallback;
    const parsed = JSON.parse(rawStr);
    if (!parsed || typeof parsed !== 'object') return fallback;

    const merged: TournamentSaveData = {
      schemaVersion: 1,
      galleons: Number.isFinite(parsed.galleons) ? Math.max(0, Math.round(parsed.galleons)) : fallback.galleons,
      worldCupTrophies: Number.isFinite(parsed.worldCupTrophies) ? Math.max(0, Math.round(parsed.worldCupTrophies)) : 0,
      houseCupTrophies: Number.isFinite(parsed.houseCupTrophies) ? Math.max(0, Math.round(parsed.houseCupTrophies)) : 0,
      worldCup:
        parsed.worldCup && typeof parsed.worldCup === 'object' && Array.isArray(parsed.worldCup.qf)
          ? { ...createEmptyWorldCup(), ...parsed.worldCup }
          : fallback.worldCup,
      houseCup:
        parsed.houseCup &&
        typeof parsed.houseCup === 'object' &&
        Array.isArray(parsed.houseCup.fixtures) &&
        parsed.houseCup.fixtures.length === 12 &&
        parsed.houseCup.standings
          ? { ...createHouseCupSeason(defaultHouse), ...parsed.houseCup }
          : fallback.houseCup,
    };
    return merged;
  } catch {
    return fallback;
  }
}

export async function saveTournamentSave(data: TournamentSaveData): Promise<void> {
  const json = JSON.stringify(data);
  try {
    window.localStorage.setItem(TOURNAMENT_STORAGE_KEY, json);
  } catch {
    // Ignore SecurityError in sandboxed iframes
  }
  await saveSetting(TOURNAMENT_STORAGE_KEY, json);
}
