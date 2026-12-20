export interface Theme {
  key: string;
  label: string;

  skyTop: string;
  skyMid: string;
  skyBottom: string;

  fog: string;
  fogNear: number;
  fogFar: number;

  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;

  lightColor: string;
  lightIntensity: number;
  lightDir: [number, number, number];

  /** Direction (world space) where the visible sun/moon sits on the sky dome. */
  sunDir: [number, number, number];
  sunColor: string;
  sunSize: number;

  starCount: number;
  cloudColor: string;
  cloudOpacity: number;

  topColors: string[];
  soilColors: string[];
  rockColors: string[];

  foliageColors: string[];
  trunkColors: string[];
  tuftColors: string[];
  crystalColors: string[];
  crystalChance: number;
  lanternChance: number;
  rockDecoColors: string[];

  moteColor: string;
  moteCount: number;
  moteSize: number;

  sparkColor: string;
  sparkGlow: string;

  beaconBeam: string;
  beaconCore: string;
  beaconBase: string;
  enemyTint: string;
  /** 0..1 strength of the animated aurora on the sky dome. */
  aurora?: number;
  auroraA?: string;
  auroraB?: string;
  /** 0..1 opacity of the painted cloud layer on the sky dome. */
  skyClouds: number;
  skyCloudA: string;
  skyCloudB: string;
}

const THEME_FOREST: Theme = {
  key: "forest",
  label: "Лес светлячков",
  skyTop: "#1d2970",
  skyMid: "#9c4f9c",
  skyBottom: "#ffbe8b",
  fog: "#eea88e",
  fogNear: 28,
  fogFar: 96,
  hemiSky: "#ffd8c2",
  hemiGround: "#3c255e",
  hemiIntensity: 1.18,
  lightColor: "#ffd1a4",
  lightIntensity: 2.55,
  lightDir: [-0.5, 0.82, 0.6],
  sunDir: [-0.42, 0.1, -1],
  sunColor: "#ffb36e",
  sunSize: 30,
  starCount: 54,
  cloudColor: "#ffd2c0",
  cloudOpacity: 0.5,
  topColors: ["#6fdd8f", "#59cf9c", "#87e58a", "#4dc594", "#78d9a4"],
  soilColors: ["#7a456b", "#6a3b62", "#84506f", "#74405f"],
  rockColors: ["#5b4384", "#4b3772", "#6d5296", "#3f2f63"],
  foliageColors: ["#2f9a6c", "#44b97e", "#5fd08d", "#26835f", "#79dc93"],
  trunkColors: ["#56344f", "#6a4057"],
  tuftColors: ["#9ceb8e", "#7adf9c", "#ffd98a"],
  crystalColors: ["#ffe0ff", "#ffb2e6", "#cdb7ff"],
  crystalChance: 0.3,
  lanternChance: 0.22,
  rockDecoColors: ["#6f5385", "#5e4675", "#8a6a9b"],
  moteColor: "#ffe9a8",
  moteCount: 115,
  moteSize: 0.3,
  sparkColor: "#ffd35c",
  sparkGlow: "#ffb347",
  beaconBeam: "#ffe2a0",
  beaconCore: "#fff3c4",
  beaconBase: "#ffc46a",
  enemyTint: "#43255f",
  aurora: 0.22,
  auroraA: "#ffd27a",
  auroraB: "#ff8fd0",
  skyClouds: 0.62,
  skyCloudA: "#7c4d93",
  skyCloudB: "#ffd2ad",
};

const THEME_DUNES: Theme = {
  key: "dunes",
  label: "Кристальные пески",
  skyTop: "#33185f",
  skyMid: "#c44b7e",
  skyBottom: "#ffbd73",
  fog: "#e78c7b",
  fogNear: 27,
  fogFar: 92,
  hemiSky: "#ffc8a0",
  hemiGround: "#4a1e52",
  hemiIntensity: 1.08,
  lightColor: "#ffb67d",
  lightIntensity: 2.7,
  lightDir: [-0.55, 0.78, 0.55],
  sunDir: [-0.2, 0.06, -1],
  sunColor: "#ff9c5a",
  sunSize: 36,
  starCount: 26,
  cloudColor: "#ffb08c",
  cloudOpacity: 0.44,
  topColors: ["#ffc66c", "#ffb45d", "#f8a76a", "#ffd07e", "#f5ae62"],
  soilColors: ["#a8405e", "#8e3355", "#b64c64", "#973e58"],
  rockColors: ["#74345f", "#5c2a55", "#8b3f6b", "#68305c"],
  foliageColors: ["#ff9e7a", "#e86b8a", "#ffc27a", "#f2829a"],
  trunkColors: ["#6e3350", "#7d3a58"],
  tuftColors: ["#ffd27a", "#ffb07a", "#ffe3a4"],
  crystalColors: ["#7fe8ff", "#ff9ad5", "#b49bff", "#ffe38a"],
  crystalChance: 0.68,
  lanternChance: 0,
  rockDecoColors: ["#8a4566", "#7a3a5e", "#9c5474"],
  moteColor: "#ffd1b0",
  moteCount: 80,
  moteSize: 0.27,
  sparkColor: "#ffd35c",
  sparkGlow: "#ffb347",
  beaconBeam: "#ffe6b0",
  beaconCore: "#fff6d8",
  beaconBase: "#ffc978",
  enemyTint: "#54215a",
  skyClouds: 0.42,
  skyCloudA: "#983f76",
  skyCloudB: "#ffbf8a",
};

const THEME_NIGHT: Theme = {
  key: "night",
  label: "Небесный маяк",
  skyTop: "#060a26",
  skyMid: "#211a62",
  skyBottom: "#5b4cae",
  fog: "#2c2662",
  fogNear: 25,
  fogFar: 86,
  hemiSky: "#a7b9ff",
  hemiGround: "#1b1545",
  hemiIntensity: 1.0,
  lightColor: "#bbd3ff",
  lightIntensity: 2.3,
  lightDir: [-0.45, 0.82, 0.6],
  sunDir: [0.32, 0.18, -1],
  sunColor: "#bfe4ff",
  sunSize: 22,
  starCount: 210,
  cloudColor: "#6a6fc0",
  cloudOpacity: 0.33,
  topColors: ["#59b8d8", "#4aa6c9", "#63c7c0", "#4a9bcf", "#6fd0cf"],
  soilColors: ["#2f3270", "#262a60", "#363a7c", "#2a2d68"],
  rockColors: ["#2b2b63", "#20224f", "#3b3377", "#26265a"],
  foliageColors: ["#3e8ca8", "#57b3b5", "#2e6e95", "#6bc6c4"],
  trunkColors: ["#25305c", "#2f3a6b"],
  tuftColors: ["#7fe0d8", "#90c8ff", "#b7a8ff"],
  crystalColors: ["#8cf4ff", "#b7a8ff", "#8cffe0", "#ffe9a0"],
  crystalChance: 0.5,
  lanternChance: 0.55,
  rockDecoColors: ["#3a3b73", "#303364", "#4a4688"],
  moteColor: "#c8f5ff",
  moteCount: 150,
  moteSize: 0.29,
  sparkColor: "#ffd35c",
  sparkGlow: "#ffb347",
  beaconBeam: "#b6fff4",
  beaconCore: "#e4fffa",
  beaconBase: "#76e8d8",
  enemyTint: "#2c1e5c",
  aurora: 1,
  auroraA: "#46ffc6",
  auroraB: "#9b74ff",
  skyClouds: 0.34,
  skyCloudA: "#25246b",
  skyCloudB: "#8d8ee6",
};

export const THEMES: Theme[] = [THEME_FOREST, THEME_DUNES, THEME_NIGHT];

export type ChapterIcon = "forest" | "crystals" | "beacon";

export interface Chapter {
  id: number;
  numeral: string;
  title: string;
  tagline: string;
  parTime: number;
  themeIndex: number;
  /** Card palette */
  from: string;
  to: string;
  accent: string;
  accent2: string;
  icon: ChapterIcon;
}

export const CHAPTERS: Chapter[] = [
  {
    id: 0,
    numeral: "I",
    title: "Лес светлячков",
    tagline: "Прыжки по кронам",
    parTime: 65,
    themeIndex: 0,
    from: "#ffb45e",
    to: "#5648b8",
    accent: "#ffd36b",
    accent2: "#ff8d64",
    icon: "forest",
  },
  {
    id: 1,
    numeral: "II",
    title: "Кристальные пески",
    tagline: "Переправы над каньоном",
    parTime: 80,
    themeIndex: 1,
    from: "#ff7f8e",
    to: "#4c2478",
    accent: "#ff93b1",
    accent2: "#ffd36b",
    icon: "crystals",
  },
  {
    id: 2,
    numeral: "III",
    title: "Небесный маяк",
    tagline: "Подъём по звёздному стеклу",
    parTime: 90,
    themeIndex: 2,
    from: "#3b5bff",
    to: "#0f1140",
    accent: "#8ce7ff",
    accent2: "#ffd36b",
    icon: "beacon",
  },
];

/** Stable seeds so every player explores the same campaign worlds. */
export const CHAPTER_SEEDS = [20260214, 20260607, 20261123];
