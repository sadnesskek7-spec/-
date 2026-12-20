import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

import { CHAPTERS, CHAPTER_SEEDS, THEMES, type Theme } from "./content";
import { SoundManager } from "./audio";
import { createCampaignWorld } from "./campaign";
import { armPlate, createCoursePlatforms, isOnIsland, springPoint, stepCoursePlatform, type CoursePlatform } from "./course-play";
import { buildCourseScenery, type CourseScenery } from "./course-scenery";
import {
  beaconPlinthGeometry,
  crystalGeometry,
  decoRockGeometry,
  enemyBodyGeometry,
  enemyEyeGeometry,
  enemyPupilGeometry,
  foliageBlobGeometry,
  grassDripGeometry,
  grassTuftGeometry,
  islandCapGeometry,
  islandRimGeometry,
  rockUndersideGeometry,
  springPadGeometry,
  stalactiteGeometry,
  trunkGeometry,
} from "./models";
import {
  getCloudTexture,
  getGlowTexture,
  getSkyCloudTexture,
  getSparkTexture,
  getSurface,
  initTextureLibrary,
  repeatTexture,
  type SurfaceKind,
} from "./textures";
import {
  MAX_HEARTS,
  type CourseNotice,
  type EngineCallbacks,
  type HudState,
  type RunConfig,
  type RunMode,
  type RunResult,
} from "./types";
import {
  clamp,
  generateWorldData,
  hashSeed,
  mulberry32,
  pick,
  wrap,
  type EnemyData,
  type Island,
  type SparkData,
  type WorldData,
} from "./worldgen";

// ----------------------------------------------------------------- constants

const FIXED_DT = 1 / 120;
const GRAVITY = 23.5;
const TERMINAL_VELOCITY = 24;
const JUMP_VELOCITY = 8.7;
const DOUBLE_JUMP_VELOCITY = 8.0;
const BOUNCE_VELOCITY = 8.5;
const RUN_SPEED = 6.35;
const DASH_SPEED = 14.2;
const DASH_TIME = 0.17;
const DASH_COOLDOWN = 0.9;
const JUMP_BUFFER_TIME = 0.13;
const COYOTE_TIME = 0.1;
const FOOT_PAD = 0.32;
const MAX_REVIVES = 1;
const MAX_PARTICLES = 300;
const GHOST_COUNT = 6;
const RING_COUNT = 14;
const TAU = Math.PI * 2;

type GameState = "attract" | "playing" | "won" | "dead";

// ------------------------------------------------------------------ helpers

function damp(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

function hexMix(a: string, b: string, t: number): string {
  return `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;
}

function disposeObject3D(root: THREE.Object3D): void {
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();
  root.traverse((obj) => {
    const maybeRenderable = obj as THREE.Mesh | THREE.Points | THREE.Sprite;
    const material = maybeRenderable.material as THREE.Material | THREE.Material[] | undefined;
    if (material) {
      if (Array.isArray(material)) material.forEach((m) => materials.add(m));
      else materials.add(material);
    }
    if (obj instanceof THREE.Sprite) return;
    const geometry = (obj as THREE.Mesh | THREE.Points).geometry as THREE.BufferGeometry | undefined;
    if (geometry) geometries.add(geometry);
    if (obj instanceof THREE.InstancedMesh) obj.dispose();
  });
  materials.forEach((material) => material.dispose());
  geometries.forEach((geometry) => geometry.dispose());
}

interface InstanceSpec {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rx?: number;
  ry?: number;
  rz?: number;
  color: string;
}

function addSpec(
  list: InstanceSpec[],
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  color: string,
  ry = 0,
  rx = 0,
  rz = 0,
): void {
  list.push({ x, y, z, sx, sy, sz, color, ry, rx, rz });
}

interface InstanceOptions {
  cast?: boolean;
  receive?: boolean;
}

function addInstanced(
  group: THREE.Group,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  specs: InstanceSpec[],
  options: InstanceOptions = {},
): THREE.InstancedMesh | null {
  if (specs.length === 0) {
    geometry.dispose();
    material.dispose();
    return null;
  }
  const mesh = new THREE.InstancedMesh(geometry, material, specs.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < specs.length; i += 1) {
    const s = specs[i] as InstanceSpec;
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(s.rx ?? 0, s.ry ?? 0, s.rz ?? 0);
    dummy.scale.set(s.sx, s.sy, s.sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    color.set(s.color);
    mesh.setColorAt(i, color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.castShadow = options.cast ?? false;
  mesh.receiveShadow = options.receive ?? false;
  group.add(mesh);
  return mesh;
}

type WindKind = "tuft" | "blob" | "cone";

const WIND_PARAMS: Record<WindKind, { k: number; b: number; amp: number }> = {
  tuft: { k: 2.0, b: 0.5, amp: 0.15 },
  blob: { k: 0.5, b: 0.5, amp: 0.085 },
  cone: { k: 1.0, b: 0.5, amp: 0.07 },
};

/** Vertex-shader sway, phase-shifted per instance so foliage never moves in lockstep. */
function applyWind(
  material: THREE.Material,
  kind: WindKind,
  uniform: { value: number },
): THREE.Material {
  const { k, b, amp } = WIND_PARAMS[kind];
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uniform;
    shader.vertexShader =
      "uniform float uWindTime;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 wOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 wOrigin = vec3(0.0);
        #endif
        float wH = clamp(position.y * ${k.toFixed(2)} + ${b.toFixed(2)}, 0.0, 1.0);
        float wPhase = uWindTime * 1.65 + wOrigin.x * 0.47 + wOrigin.z * 0.31;
        float wGust = 0.75 + 0.25 * sin(uWindTime * 0.37 + wOrigin.z * 0.05);
        transformed.x += sin(wPhase) * ${amp.toFixed(3)} * wH * wGust;
        transformed.z += cos(wPhase * 0.83 + 1.3) * ${(amp * 0.7).toFixed(3)} * wH * wGust;`,
      );
  };
  material.customProgramCacheKey = () => `lumi-wind-${kind}`;
  return material;
}

/** Instance colour also feeds emissive, so crystals glow in their own hue under bloom. */
function applySelfGlow(material: THREE.Material, strength: number): THREE.Material {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
      #ifdef USE_COLOR
        totalEmissiveRadiance += vColor.rgb * ${strength.toFixed(2)};
      #endif`,
    );
  };
  material.customProgramCacheKey = () => `lumi-glow-${strength.toFixed(2)}`;
  return material;
}

// ------------------------------------------------------------------ interfaces

interface RingFx {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  max: number;
  size: number;
}

/** One fading dash afterimage: body + head silhouette on an additive mat. */
interface GhostFx {
  group: THREE.Group;
  mat: THREE.MeshBasicMaterial;
}

interface PlayerRig {
  flame: THREE.Sprite;
  root: THREE.Group;
  visual: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
  scarfTail: THREE.Group;
  earL: THREE.Mesh;
  earR: THREE.Mesh;
  armL: THREE.Group;
  armR: THREE.Group;
  footL: THREE.Group;
  footR: THREE.Group;
}

interface EnemyKit {
  bodyGeo: THREE.BufferGeometry;
  hornGeo: THREE.BufferGeometry;
  eyeGeo: THREE.BufferGeometry;
  pupilGeo: THREE.BufferGeometry;
  bodyMat: THREE.MeshStandardMaterial;
  hornMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshBasicMaterial;
  pupilMat: THREE.MeshBasicMaterial;
}

interface EnemyView {
  data: EnemyData;
  group: THREE.Group;
}

interface SparkInstance {
  data: SparkData;
  index: number;
}

interface SparkView {
  mesh: THREE.InstancedMesh;
  halo: THREE.Points;
  haloAttribute: THREE.BufferAttribute;
  haloPositions: Float32Array;
  haloIndexById: Map<number, number>;
  instances: SparkInstance[];
  twinklePositions?: Float32Array;
  twinkleIndexById?: Map<number, number>;
  twinkleSizes?: Float32Array;
  twinkleAttribute?: THREE.BufferAttribute;
  twinkleSizeAttribute?: THREE.BufferAttribute;
}

interface BeaconView {
  group: THREE.Group;
  core: THREE.Mesh;
  ring: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
  halo: THREE.Sprite;
  orbit: THREE.Group;
}

interface CloudView {
  sprite: THREE.Sprite;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  drift: number;
}

interface SkyView {
  uniforms: Record<string, THREE.IUniform> | null;
  group: THREE.Group;
  clouds: CloudView[];
}

interface MoteSystem {
  points: THREE.Points;
  geometry: THREE.BufferGeometry;
  positionAttribute: THREE.BufferAttribute;
  colorAttribute: THREE.BufferAttribute;
  positions: Float32Array;
  colors: Float32Array;
  baseX: Float32Array;
  baseZ: Float32Array;
  baseY: Float32Array;
  phase: Float32Array;
  driftX: Float32Array;
  driftZ: Float32Array;
  count: number;
  baseColor: THREE.Color;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
  r: number;
  g: number;
  b: number;
}

const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.26 },
    uGrain: { value: 0.022 },
    uAberration: { value: 0.0011 },
    uGain: { value: new THREE.Vector3(1.04, 1.0, 0.94) },
    uLift: { value: new THREE.Vector3(0.02, 0.008, 0.036) },
    uRadial: { value: 0 },
    uFlash: { value: new THREE.Color(1, 1, 1) },
    uFlashAmount: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uAberration;
    uniform vec3 uGain;
    uniform vec3 uLift;
    uniform float uRadial;
    uniform vec3 uFlash;
    uniform float uFlashAmount;
    varying vec2 vUv;

    float grainHash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    // Scene fetch with a radial zoom-blur: taps march from the pixel toward
    // the centre, so a dash reads as rushing through the frame. Falls back to
    // a single tap when idle, keeping the everyday path free.
    vec3 scene(vec2 uv) {
      if (uRadial < 0.002) return texture2D(tDiffuse, uv).rgb;
      vec2 delta = (vec2(0.5) - uv) * uRadial;
      vec3 sum = texture2D(tDiffuse, uv).rgb;
      sum += texture2D(tDiffuse, uv + delta * 0.33).rgb;
      sum += texture2D(tDiffuse, uv + delta * 0.66).rgb;
      sum += texture2D(tDiffuse, uv + delta).rgb;
      return sum * 0.25;
    }

    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 shift = c * (uAberration * (0.35 + r2 * 2.4));
      vec3 col;
      col.r = scene(vUv + shift).r;
      col.g = scene(vUv).g;
      col.b = scene(vUv - shift).b;

      // Display-space grade. The S-curve adds depth in the mid-tones while the
      // tinted lift warms the shadows and the gain stays neutral up high, so
      // sunlit petals keep their saturation instead of washing out to pastel.
      col = clamp(col, 0.0, 1.0);
      vec3 sCurve = col * col * (3.0 - 2.0 * col);
      col = mix(col, sCurve, 0.44);
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float shadowMask = pow(1.0 - lum, 1.6);
      col = col * (uGain * mix(1.0, 0.965, lum)) + uLift * shadowMask * 0.62;
      col *= 1.0 - uVignette * pow(smoothstep(0.1, 0.8, r2), 1.25);

      float grain = grainHash(gl_FragCoord.xy + fract(uTime) * 97.0) - 0.5;
      col += grain * uGrain * (1.0 - lum * 0.6);

      // Event flash sits above the grade: damage reddens, pickups glow gold,
      // the finish line washes the frame in warm white.
      col = mix(col, uFlash, clamp(uFlashAmount, 0.0, 1.0));
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

// --------------------------------------------------------------------- engine

export class GameEngine {
  private readonly host: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly isMobile: boolean;
  private readonly sfx = new SoundManager();

  private readonly glowTexture: THREE.DataTexture;
  private readonly sparkTexture: THREE.DataTexture;
  private readonly cloudTexture: THREE.DataTexture;

  private readonly rig: PlayerRig;
  private readonly playerRoot: THREE.Group;
  private readonly shadow: THREE.Mesh;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly dirLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly playerLight: THREE.PointLight;
  private readonly lightDirVec = new THREE.Vector3(0, 1, 0);
  private readonly windUniform = { value: 0 };
  /** Device growth used by point-sprite shaders; follows adaptive resolution. */
  private readonly pixelRatioUniform = { value: 1 };
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private pmrem: THREE.PMREMGenerator | null = null;
  private readonly envMaps = new Map<string, THREE.Texture>();
  /** 2 = bloom + 2K shadows, 1 = bloom + 1K shadows, 0 = plain render. */
  private quality = 2;
  private rings: RingFx[] = [];
  private ringGeo: THREE.RingGeometry | null = null;
  private ringCursor = 0;
  private camTilt = 0;

  // --- VFX state: dash afterimages, screen flash, radial rush, timers ---
  private readonly ghosts: GhostFx[] = [];
  private ghostCursor = 0;
  private ghostGeoBody: THREE.SphereGeometry | null = null;
  private ghostGeoHead: THREE.SphereGeometry | null = null;
  private fxRadial = 0;
  private fxFlash = 0;
  private readonly fxFlashColor = new THREE.Color(1, 1, 1);
  private readonly scheduled: { at: number; run: () => void }[] = [];
  private readonly enemyKit: EnemyKit;
  private readonly enemyGroup: THREE.Group;

  private particles!: Particle[];
  private particlePoints!: THREE.Points;
  private particleGeometry!: THREE.BufferGeometry;
  private particlePositions!: Float32Array;
  private particleColors!: Float32Array;
  private particleCursor = 0;

  private readonly tempObject = new THREE.Object3D();
  private readonly zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

  // world & visuals
  private state: GameState = "attract";
  private paused = false;
  private mode: RunMode = "campaign";
  private chapterId = 0;
  private seed = 1;
  private themeIndex = 0;
  private dayKey: string | undefined = undefined;
  private theme: Theme = THEMES[0];
  private endless = false;
  private parTime = 0;
  private difficulty = 0.22;
  private world: WorldData | null = null;
  private worldGroup: THREE.Group | null = null;
  private enemyViews: EnemyView[] = [];
  private sparkView: SparkView | null = null;
  private beacon: BeaconView | null = null;
  private sky: SkyView | null = null;
  private motes: MoteSystem | null = null;
  private courseView: CourseScenery | null = null;
  private coursePlatforms = new Map<number, CoursePlatform>();

  // run state
  private hearts = MAX_HEARTS;
  private heartsLost = 0;
  private sparksCollected = 0;
  private combo = 0;
  private comboTimer = 0;
  private score = 0;
  private elapsed = 0;
  private revives = 0;
  private currentIsland = 0;
  private safeIsland = 0;
  private bestForwardZ = 0;
  private checkpoint = 0;
  private relicFound = false;
  private courseNotice: CourseNotice | null = null;
  private courseNoticeUntil = 0;

  // player physics
  private readonly pos = new THREE.Vector3();
  private readonly vel = new THREE.Vector3();
  private readonly dashDir = new THREE.Vector3(0, 0, -1);
  private grounded = false;
  private supportIsland = -1;
  private jumpsUsed = 0;
  private coyote = 0;
  private jumpBuffer = 0;
  private dashTime = 0;
  private dashCooldown = 0;
  private invuln = 0;
  private landTimer = 0;
  private facing = 0;
  private runPhase = 0;
  private dashTrailTimer = 0;
  private runDustTimer = 0;
  private jumpQueued = false;
  private dashQueued = false;
  private readonly keys = new Set<string>();
  private virtualX = 0;
  private virtualZ = 0;

  // camera & timing
  private cameraMode: "attract" | "follow" = "attract";
  private readonly camLook = new THREE.Vector3();
  private camShake = 0;
  private camSnap = true;
  private attractAngle = 0.65;
  private animTime = 0;
  private accumulator = 0;
  private hudClock = 0;
  private lastFrame = 0;
  private raf = 0;
  private disposed = false;

  // resolution & adaptive quality
  private pixelRatio: number;
  private readonly minPixelRatio: number;
  private qualityTime = 0;
  private qualityFrames = 0;

  constructor(host: HTMLElement, callbacks: EngineCallbacks) {
    this.host = host;
    this.callbacks = callbacks;

    this.isMobile =
      typeof window !== "undefined" &&
      (window.innerWidth < 820 ||
        (typeof window.matchMedia === "function" &&
          window.matchMedia("(pointer: coarse)").matches));

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobile,
      powerPreference: "high-performance",
      alpha: false,
    });
    initTextureLibrary(this.renderer.capabilities.getMaxAnisotropy());
    // Post-processing runs at this resolution, so keep the start conservative.
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.35 : 1.75);
    this.minPixelRatio = this.isMobile ? 0.68 : 0.82;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Khronos PBR Neutral keeps the stylised palette saturated under bloom.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = true;
    // PCFSoftShadowMap was deprecated in r182; PCF is already soft and honours
    // shadow.radius, which lets the light rig tune the penumbra per theme.
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.position = "absolute";
    canvas.style.inset = "0";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    canvas.setAttribute("aria-hidden", "true");
    host.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#140a2e");
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 460);
    this.camera.position.set(0, 6, 10);

    this.theme = THEMES[0];
    this.glowTexture = getGlowTexture();
    this.sparkTexture = getSparkTexture();
    this.cloudTexture = getCloudTexture();

    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0x444444, 1.1);
    this.scene.add(this.hemiLight);
    this.dirLight = new THREE.DirectionalLight(0xffffff, 2);
    this.dirLight.castShadow = true;
    const shadowCam = this.dirLight.shadow.camera;
    shadowCam.left = -15;
    shadowCam.right = 15;
    shadowCam.top = 15;
    shadowCam.bottom = -15;
    shadowCam.near = 1;
    shadowCam.far = 90;
    shadowCam.updateProjectionMatrix();
    this.dirLight.shadow.bias = -0.0006;
    this.dirLight.shadow.normalBias = 0.045;
    // PCF honours radius as a penumbra multiplier; 4 keeps the soft falloff
    // the old PCFSoft kernel provided while staying acne-free.
    this.dirLight.shadow.radius = 4;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    // Lumi carries a warm little light that paints the grass around him.
    this.playerLight = new THREE.PointLight(0xffb565, 5.5, 6.5, 2);
    this.scene.add(this.playerLight);

    // Soft counter-light keeps unlit sides from going flat black.
    this.fillLight = new THREE.DirectionalLight(0xffffff, 0.85);
    this.scene.add(this.fillLight);

    this.enemyGroup = new THREE.Group();
    this.scene.add(this.enemyGroup);
    this.enemyKit = this.createEnemyKit();

    this.pixelRatioUniform.value = this.pixelRatio;

    this.rig = this.createPlayerRig();
    this.playerRoot = this.rig.root;
    this.playerRoot.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.castShadow = true;
    });
    this.scene.add(this.playerRoot);

    // Dash afterimages: a small ring of additive mint silhouettes dropped at
    // the hero's past positions. Slightly smaller than the rig so a trailing
    // ghost never z-fights the real body it overlaps.
    this.ghostGeoBody = new THREE.SphereGeometry(1, 10, 8);
    this.ghostGeoHead = new THREE.SphereGeometry(1, 12, 9);
    for (let i = 0; i < GHOST_COUNT; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x9ff5e6,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      mat.toneMapped = false;
      const group = new THREE.Group();
      const body = new THREE.Mesh(this.ghostGeoBody, mat);
      body.position.y = 0.62;
      body.scale.set(0.34, 0.39, 0.31);
      const head = new THREE.Mesh(this.ghostGeoHead, mat);
      head.position.set(0, 1.06, -0.02);
      head.scale.set(0.36, 0.33, 0.33);
      group.add(body, head);
      group.visible = false;
      group.renderOrder = 1;
      this.scene.add(group);
      this.ghosts.push({ group, mat });
    }

    // Soft contact shadow: the glow sprite's radial alpha fades the disc out
    // at the rim, so Lumi lands on a gradient instead of a hard circle.
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: 0x120a26,
      map: this.glowTexture,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24), this.shadowMat);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.renderOrder = 2;
    this.shadow.visible = false;
    this.scene.add(this.shadow);

    this.initParticles();
    this.initRings();
    this.initPostProcessing();
    this.setQuality(this.isMobile ? 1 : 2);

    this.handleResize();
    window.addEventListener("resize", this.handleResize);
    window.addEventListener("orientationchange", this.handleResize);
    window.addEventListener("keydown", this.handleKeyDown, { passive: false });
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleWindowBlur);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", this.handleResize);
    }

    this.toAttract();
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  // -------------------------------------------------------------- public API

  startRun(config: RunConfig): void {
    this.sfx.unlock();

    const chapter = CHAPTERS[Math.max(0, Math.min(CHAPTERS.length - 1, config.chapterId))] ?? CHAPTERS[0];
    this.mode = config.mode;
    this.chapterId = chapter.id;
    this.seed = config.seed >>> 0 || 1;
    this.endless = config.mode === "daily";
    this.themeIndex = this.endless
      ? ((config.themeIndex % THEMES.length) + THEMES.length) % THEMES.length
      : chapter.themeIndex;
    this.theme = THEMES[this.themeIndex] ?? THEMES[0];
    this.dayKey = config.dayKey;
    this.parTime = this.endless ? 0 : chapter.parTime;
    this.difficulty = 0.38;
    this.world = this.endless
      ? generateWorldData({ seed: this.seed, count: 30, difficulty: this.difficulty, endless: true, withEnemies: true })
      : createCampaignWorld(chapter.id, this.seed);
    this.coursePlatforms = createCoursePlatforms(this.world.islands);

    this.paused = false;
    this.state = "playing";
    this.hearts = MAX_HEARTS;
    this.heartsLost = 0;
    this.sparksCollected = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.score = 0;
    this.elapsed = 0;
    this.revives = 0;
    this.currentIsland = 0;
    this.safeIsland = 0;
    this.bestForwardZ = 0;
    this.checkpoint = 0;
    this.relicFound = false;
    this.courseNotice = null;
    this.courseNoticeUntil = 0;

    this.accumulator = 0;
    this.hudClock = 0;
    this.runPhase = 0;
    this.dashTrailTimer = 0;
    this.jumpBuffer = 0;
    this.dashTime = 0;
    this.dashCooldown = 0;
    this.invuln = 0;
    this.landTimer = 0;
    this.coyote = 0;
    this.jumpsUsed = 0;
    this.jumpQueued = false;
    this.dashQueued = false;
    this.virtualX = 0;
    this.virtualZ = 0;
    this.keys.clear();
    this.camShake = 0;
    this.camSnap = true;

    this.applyTheme(this.theme);
    this.buildSky(this.theme);
    this.rebuildWorldObjects();
    this.advanceCoursePlatforms();
    this.resetTransientEffects();
    this.placeAtIsland(0, 0);

    this.facing = 0;
    this.rig.root.rotation.y = 0;
    this.rig.visual.visible = true;
    this.cameraMode = "follow";
    this.sfx.setPaused(false);
    this.sfx.setMood(this.themeIndex);
    this.pushHud(true);
  }

  toAttract(): void {
    this.mode = "campaign";
    this.chapterId = 0;
    this.seed = CHAPTER_SEEDS[0];
    this.themeIndex = 0;
    this.dayKey = undefined;
    this.theme = THEMES[0];
    this.endless = false;
    this.parTime = 0;
    this.world = createCampaignWorld(0, this.seed);
    this.world.enemies = [];
    this.coursePlatforms.clear();

    this.paused = false;
    this.state = "attract";
    this.hearts = MAX_HEARTS;
    this.heartsLost = 0;
    this.sparksCollected = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.score = 0;
    this.elapsed = 0;
    this.revives = 0;
    this.checkpoint = 0;
    this.relicFound = false;
    this.accumulator = 0;
    this.hudClock = 0;
    this.runPhase = 0;
    this.dashTime = 0;
    this.dashCooldown = 0;
    this.invuln = 0;
    this.combo = 0;
    this.jumpQueued = false;
    this.dashQueued = false;
    this.virtualX = 0;
    this.virtualZ = 0;
    this.keys.clear();
    this.camShake = 0;
    this.camSnap = true;

    this.applyTheme(this.theme);
    this.buildSky(this.theme);
    this.rebuildWorldObjects();
    this.resetTransientEffects();

    const at = this.world.course?.sections[1]?.island ?? 0;
    this.currentIsland = at;
    this.safeIsland = at;
    this.placeAtIsland(at, 0);

    this.facing = 0;
    this.rig.root.rotation.y = 0;
    this.rig.visual.visible = true;
    this.cameraMode = "attract";
    this.attractAngle = 0.32;
    this.camera.fov = 48;
    this.updateCamera(0);
    this.camera.updateProjectionMatrix();

    this.sfx.setPaused(false);
    this.sfx.setMood(0);
    this.updatePlayerVisual(0);
  }

  revive(): boolean {
    if (this.state !== "dead" || !this.canContinue()) return false;

    if (this.endless) this.revives += 1;
    this.hearts = MAX_HEARTS;
    this.state = "playing";
    this.paused = false;
    this.accumulator = 0;
    this.jumpQueued = false;
    this.dashQueued = false;
    this.keys.clear();
    this.virtualX = 0;
    this.virtualZ = 0;
    this.placeAtIsland(this.safeIsland, 2.2);
    this.camSnap = true;
    this.camShake = 0;
    this.dashCooldown = 0;
    this.rig.visual.visible = true;
    this.sfx.setPaused(false);
    this.sfx.respawn();
    this.pushHud(true);
    return true;
  }

  private canContinue(): boolean {
    return this.world?.course ? this.checkpoint > 0 : this.revives < MAX_REVIVES;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.jumpQueued = false;
      this.dashQueued = false;
      this.jumpBuffer = 0;
      this.virtualX = 0;
      this.virtualZ = 0;
      this.keys.clear();
    }
    this.sfx.setPaused(paused);
  }

  isPaused(): boolean {
    return this.paused;
  }

  isRunning(): boolean {
    return this.state === "playing";
  }

  setSoundEnabled(enabled: boolean): void {
    this.sfx.setEnabled(enabled);
  }

  setVirtualMove(x: number, z: number): void {
    this.virtualX = clamp(x, -1, 1);
    this.virtualZ = clamp(z, -1, 1);
  }

  queueJump(): void {
    if (this.state === "playing" && !this.paused) this.jumpQueued = true;
  }

  queueDash(): void {
    if (this.state === "playing" && !this.paused) this.dashQueued = true;
  }

  unlockAudio(): void {
    this.sfx.unlock();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener("orientationchange", this.handleResize);
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleWindowBlur);
    if (window.visualViewport) {
      window.visualViewport.removeEventListener("resize", this.handleResize);
    }

    this.clearWorldObjects();
    this.clearSky();
    this.scene.remove(this.enemyGroup);
    disposeObject3D(this.playerRoot);
    disposeObject3D(this.shadow);
    disposeObject3D(this.particlePoints);
    for (const ghost of this.ghosts) {
      this.scene.remove(ghost.group);
      ghost.mat.dispose();
    }
    this.ghosts.length = 0;
    this.ghostGeoBody?.dispose();
    this.ghostGeoHead?.dispose();
    this.scheduled.length = 0;

    const kit = this.enemyKit;
    kit.bodyGeo.dispose();
    kit.hornGeo.dispose();
    kit.eyeGeo.dispose();
    kit.pupilGeo.dispose();
    kit.bodyMat.dispose();
    kit.hornMat.dispose();
    kit.eyeMat.dispose();
    kit.pupilMat.dispose();

    for (const ring of this.rings) {
      this.scene.remove(ring.mesh);
      ring.mat.dispose();
    }
    this.rings = [];
    this.ringGeo?.dispose();
    this.scene.remove(this.playerLight);
    this.playerLight.dispose();
    this.dirLight.shadow.map?.dispose();
    this.composer?.dispose();
    this.bloomPass?.dispose();

    this.gradePass?.dispose();
    for (const env of this.envMaps.values()) env.dispose();
    this.envMaps.clear();
    this.pmrem?.dispose();
    this.pmrem = null;
    this.sfx.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.host) {
      this.host.removeChild(this.renderer.domElement);
    }
  }

  // ------------------------------------------------------------- palette / sky

  private applyTheme(theme: Theme): void {
    this.scene.background = new THREE.Color(theme.fog);
    this.scene.fog = new THREE.Fog(new THREE.Color(theme.fog), theme.fogNear, theme.fogFar);

    this.hemiLight.color.set(theme.hemiSky);
    this.hemiLight.groundColor.set(theme.hemiGround);
    this.hemiLight.intensity = theme.hemiIntensity;

    this.dirLight.color.set(theme.lightColor);
    this.dirLight.intensity = theme.lightIntensity;
    this.lightDirVec.set(theme.lightDir[0], theme.lightDir[1], theme.lightDir[2]).normalize();
    this.updateLightRig();

    this.playerLight.color.set(theme.key === "night" ? "#ffcf86" : "#ffb565");
    this.playerLight.intensity = theme.key === "night" ? 7.5 : 5.5;
    if (this.bloomPass) {
      this.bloomPass.strength = theme.key === "night" ? 0.86 : theme.key === "dunes" ? 0.56 : 0.64;
      this.bloomPass.threshold = theme.key === "night" ? 0.62 : 0.78;
    }

    this.fillLight.color.set(hexMix(theme.skyMid, theme.sunColor, 0.42));
    this.fillLight.intensity = 0.92;
    this.fillLight.position
      .set(-theme.lightDir[0], 0.42, -theme.lightDir[2])
      .normalize()
      .multiplyScalar(30);

    // Environment reflections (a tiny theme-coloured sky run through PMREM).
    this.scene.environment = this.getEnvironment(theme);
    this.scene.environmentIntensity = theme.key === "night" ? 0.5 : 0.4;

    // Display-space grade: tinted shadows, warm highlights, gentle grain.
    const grade = this.gradePass?.uniforms;
    if (grade) {
      if (theme.key === "night") {
        grade.uGain.value.set(0.95, 1.0, 1.09);
        grade.uLift.value.set(0.005, 0.012, 0.036);
        grade.uVignette.value = 0.32;
      } else if (theme.key === "dunes") {
        grade.uGain.value.set(1.05, 1.0, 0.925);
        grade.uLift.value.set(0.032, 0.008, 0.028);
        grade.uVignette.value = 0.29;
      } else {
        grade.uGain.value.set(1.045, 1.005, 0.935);
        grade.uLift.value.set(0.02, 0.007, 0.036);
        grade.uVignette.value = 0.27;
      }
      grade.uGrain.value = 0.022;
      grade.uAberration.value = 0.0011;
    }
  }

  // ------------------------------------------------------------- input / loop

  private readonly handleResize = (): void => {
    const w = this.host.clientWidth || window.innerWidth || 1;
    const h = this.host.clientHeight || window.innerHeight || 1;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(this.pixelRatio);
      this.composer.setSize(w, h);
    }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.pixelRatioUniform.value = this.pixelRatio;
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

    if (event.code === "Escape" || event.code === "KeyP") {
      if (this.state === "playing") {
        event.preventDefault();
        this.callbacks.onPauseRequest?.();
      }
      return;
    }

    if (this.state !== "playing" || this.paused) return;

    const code = event.code;
    if (
      code === "Space" ||
      code === "ArrowUp" ||
      code === "ArrowDown" ||
      code === "ArrowLeft" ||
      code === "ArrowRight"
    ) {
      event.preventDefault();
    }

    this.keys.add(code);
    if (event.repeat) return;

    if (code === "Space") this.jumpQueued = true;
    if (code === "ShiftLeft" || code === "ShiftRight" || code === "KeyX") {
      this.dashQueued = true;
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private readonly handleWindowBlur = (): void => {
    if (this.state === "playing" && !this.paused) {
      this.callbacks.onPauseRequest?.();
    }
  };

  private readonly loop = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);

    const rawDt = clamp((now - this.lastFrame) / 1000, 0, 0.05);
    this.lastFrame = now;
    if (rawDt <= 0) return;

    const worldDt = this.paused ? 0 : rawDt;
    this.animTime += worldDt;

    if (this.state === "playing" && worldDt > 0) {
      this.accumulator += worldDt;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < 8 && this.state === "playing") {
        this.physicsStep(FIXED_DT);
        this.accumulator -= FIXED_DT;
        steps += 1;
      }
      if (this.accumulator > FIXED_DT * 2) this.accumulator = 0;
      if (this.state === "playing") this.pushHud(false, worldDt);
    }

    this.updatePlayerVisual(worldDt);
    this.updateShadow();
    this.updateSparkVisuals(this.animTime);
    this.updateEnemyVisuals(this.elapsed);
    this.updateBeacon(worldDt);
    this.courseView?.update(this.animTime, this.checkpoint, this.relicFound);
    if (worldDt > 0) this.updateParticles(worldDt);
    this.updateCamera(worldDt);
    this.updateSkyAndMotes(this.animTime);
    if (worldDt > 0) this.updateRings(worldDt);
    this.updateGhosts(worldDt);
    if (worldDt > 0) {
      // Scheduled VFX (win fireworks) fire against the animation clock.
      if (this.scheduled.length > 0) {
        for (let i = this.scheduled.length - 1; i >= 0; i -= 1) {
          const item = this.scheduled[i];
          if (item && this.animTime >= item.at) {
            this.scheduled.splice(i, 1);
            item.run();
          }
        }
      }
      // Radial rush follows the dash; flashes decay fast after each pop.
      const radialTarget = this.dashTime > 0 && this.state === "playing" ? 0.065 : 0;
      this.fxRadial = damp(this.fxRadial, radialTarget, 11, worldDt);
      this.fxFlash = Math.max(0, this.fxFlash - worldDt * 2.6);
    }
    this.windUniform.value = this.animTime;
    this.updateLightRig();

    if (this.gradePass) {
      const grade = this.gradePass.uniforms;
      grade.uTime.value = this.animTime;
      grade.uRadial.value = this.fxRadial;
      grade.uFlashAmount.value = this.fxFlash;
      (grade.uFlash.value as THREE.Color).copy(this.fxFlashColor);
    }

    if (this.composer && this.quality > 0) this.composer.render(rawDt);
    else this.renderer.render(this.scene, this.camera);
    this.adaptQuality(rawDt);
  };

  private adaptQuality(rawDt: number): void {
    if (this.paused) return;
    this.qualityTime += rawDt;
    this.qualityFrames += 1;
    if (this.qualityTime < 3) return;

    const avg = this.qualityTime / Math.max(1, this.qualityFrames);
    this.qualityTime = 0;
    this.qualityFrames = 0;

    if (avg <= 1 / 40) return;

    // Graceful degradation: crisp shadows first, then resolution, then effects.
    if (this.quality === 2) {
      this.setQuality(1);
    } else if (this.pixelRatio > this.minPixelRatio + 0.01) {
      this.pixelRatio = Math.max(this.minPixelRatio, this.pixelRatio * 0.82);
      this.handleResize();
    } else if (this.quality === 1) {
      this.setQuality(0);
    }
  }

  // ---------------------------------------------------------------- gameplay

  private physicsStep(dt: number): void {
    const world = this.world;
    if (!world || this.state !== "playing") return;
    this.elapsed += dt;
    this.advanceCoursePlatforms();

    // Timers.
    this.comboTimer = Math.max(0, this.comboTimer - dt);
    if (this.comboTimer <= 0) this.combo = 0;
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    this.coyote = Math.max(0, this.coyote - dt);
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.landTimer = Math.max(0, this.landTimer - dt);

    // Movement input.
    let ix = 0;
    let iz = 0;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) ix -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) ix += 1;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) iz -= 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) iz += 1;
    ix += this.virtualX;
    iz += this.virtualZ;
    const inputLen = Math.hypot(ix, iz);
    if (inputLen > 1) {
      ix /= inputLen;
      iz /= inputLen;
    }

    // Dash.
    if (this.dashQueued) {
      this.dashQueued = false;
      if (this.dashCooldown <= 0) {
        const len = Math.hypot(ix, iz);
        const dirX = len > 0.2 ? ix / len : 0;
        const dirZ = len > 0.2 ? iz / len : -1;
        this.dashDir.set(dirX, 0, dirZ);
        this.dashTime = DASH_TIME;
        this.dashCooldown = DASH_COOLDOWN;
        this.dashTrailTimer = 0;
        this.sfx.dash();
        // Pop on ignition: shockwave ring, mint flash and a wider burst.
        this.spawnRing(this.pos.x, this.pos.y + 0.08, this.pos.z, "#8ff1dd", 1.7, 0.34);
        this.spawnBurst(
          this.pos.x,
          this.pos.y + 0.7,
          this.pos.z,
          12,
          "#8ff1dd",
          1.4,
          0.34,
          -0.4,
        );
        this.flash("#c9fff4", 0.2);
        this.camShake = Math.max(this.camShake, 0.1);
      }
    }

    // Stay on (or step off) the current island.
    if (this.grounded) {
      const support = this.supportIsland >= 0 ? world.islands[this.supportIsland] : undefined;
      const stillOn =
        !!support &&
        this.coursePlatforms.get(support.index)?.solid !== false &&
        Math.abs(this.pos.y - support.y) < 0.25 &&
        isOnIsland(support, this.pos.x, this.pos.z, FOOT_PAD);
      if (!stillOn) {
        this.grounded = false;
        this.supportIsland = -1;
        this.coyote = COYOTE_TIME;
        this.jumpsUsed = 0;
      } else if (support) {
        this.pos.y = support.y;
        this.vel.y = 0;
      }
    }

    // Jump: ground jump within coyote time, then up to two air jumps if the
    // hero simply walked off a ledge.
    if (this.jumpQueued) {
      this.jumpQueued = false;
      this.jumpBuffer = JUMP_BUFFER_TIME;
    }
    if (this.jumpBuffer > 0) {
      if (this.grounded || this.coyote > 0) {
        this.vel.y = JUMP_VELOCITY;
        this.grounded = false;
        this.supportIsland = -1;
        this.coyote = 0;
        this.jumpsUsed = 1;
        this.jumpBuffer = 0;
        this.landTimer = 0;
        this.sfx.jump();
        this.spawnRing(this.pos.x, this.pos.y + 0.06, this.pos.z, "#ffe9c0", 1.0, 0.3);
        this.spawnBurst(this.pos.x, this.pos.y + 0.08, this.pos.z, 7, "#ffe9c0", 1.1, 0.26, -1.2);
      } else if (this.jumpsUsed < 2) {
        this.jumpsUsed = Math.min(2, this.jumpsUsed + 1);
        this.vel.y = DOUBLE_JUMP_VELOCITY;
        this.jumpBuffer = 0;
        this.sfx.doubleJump();
        // Double jump: a wide mid-air shockwave plus a taller echo ring that
        // blooms a beat later, and a mint flash to sell the flip.
        this.spawnRing(this.pos.x, this.pos.y + 0.1, this.pos.z, "#a6fff1", 2.0, 0.44);
        this.spawnBurst(this.pos.x, this.pos.y + 0.12, this.pos.z, 18, "#a6fff1", 2.1, 0.42, -0.7);
        this.schedule(0.07, () => {
          if (this.state !== "playing") return;
          this.spawnRing(this.pos.x, this.pos.y + 0.34, this.pos.z, "#e5fffa", 2.7, 0.4);
        });
        this.flash("#d7fff5", 0.13);
      }
    }

    // Horizontal velocity.
    if (this.dashTime > 0) {
      this.dashTime = Math.max(0, this.dashTime - dt);
      this.vel.x = this.dashDir.x * DASH_SPEED;
      this.vel.z = this.dashDir.z * DASH_SPEED;
      if (this.dashTime === 0) {
        this.vel.x *= 0.62;
        this.vel.z *= 0.62;
      }
      this.dashTrailTimer -= dt;
      if (this.dashTrailTimer <= 0) {
        this.dashTrailTimer = 0.026;
        // Afterimage every tick, doubled sparkle trail behind the hero.
        this.dropGhost();
        this.spawnBurst(
          this.pos.x - this.dashDir.x * 0.25,
          this.pos.y + 0.65,
          this.pos.z - this.dashDir.z * 0.25,
          2,
          Math.random() < 0.3 ? "#ffffff" : "#8ff1dd",
          0.4,
          0.3,
          0.2,
        );
      }
    } else {
      const targetX = ix * RUN_SPEED;
      const targetZ = iz * RUN_SPEED;
      const rate = this.grounded ? (inputLen > 0.05 ? 16 : 12) : 6.5;
      const k = 1 - Math.exp(-rate * dt);
      this.vel.x += (targetX - this.vel.x) * k;
      this.vel.z += (targetZ - this.vel.z) * k;
    }

    // Gravity.
    if (!this.grounded) {
      const scale = this.dashTime > 0 ? 0.26 : 1;
      this.vel.y -= GRAVITY * scale * dt;
      if (this.vel.y < -TERMINAL_VELOCITY) this.vel.y = -TERMINAL_VELOCITY;
    }

    // Integrate and resolve platform tops (one-way, like a classic platformer).
    const prevY = this.pos.y;
    if (this.grounded) {
      this.pos.x += this.vel.x * dt;
      this.pos.z += this.vel.z * dt;
      const support = this.supportIsland >= 0 ? world.islands[this.supportIsland] : undefined;
      if (support) this.pos.y = support.y;
    } else {
      this.pos.x += this.vel.x * dt;
      this.pos.z += this.vel.z * dt;
      this.pos.y += this.vel.y * dt;

      if (this.vel.y <= 0) {
        let best: Island | null = null;
        for (const isl of world.islands) {
          if (prevY < isl.y - 0.06 || this.pos.y > isl.y + 0.02) continue;
          if (this.coursePlatforms.get(isl.index)?.solid === false) continue;
          if (isOnIsland(isl, this.pos.x, this.pos.z, FOOT_PAD)) {
            if (!best || isl.y > best.y) best = isl;
          }
        }
        if (best) this.landOn(best);
      }
    }
    if (this.grounded) this.trySpring(world.islands[this.supportIsland]);

    // Face the direction of travel.
    const faceOnInput = inputLen > 0.18;
    if (faceOnInput) {
      this.facing = turnTowards(this.facing, Math.atan2(-ix, -iz), 1 - Math.exp(-13 * dt));
    } else if (Math.hypot(this.vel.x, this.vel.z) > 0.7) {
      this.facing = turnTowards(
        this.facing,
        Math.atan2(-this.vel.x, -this.vel.z),
        1 - Math.exp(-8 * dt),
      );
    }

    // Distance & score: only never-before-reached metres pay out.
    const forward = this.endless ? -this.pos.z : Math.min(world.pathLength, -this.pos.z);
    if (forward > this.bestForwardZ) {
      const gain = forward - this.bestForwardZ;
      this.bestForwardZ = forward;
      this.score += gain * (this.endless ? 10 : 2);
    }

    this.collectNearbySparks(dt);
    this.collectRelic();
    this.resolveEnemies();
    if (this.state !== "playing") return;

    const localFall = world.course ? (world.islands[this.currentIsland]?.y ?? 0) - 6.0 : -Infinity;
    if (this.pos.y < Math.max(localFall, world.minIslandY - 5.5)) {
      this.loseHeart("fall");
      return;
    }

    if (!this.endless && this.beacon) {
      const b = this.beacon.group.position;
      const dx = this.pos.x - b.x;
      const dz = this.pos.z - b.z;
      const last = world.islands[world.islands.length - 1];
      if (dx * dx + dz * dz < 1.35 * 1.35 && last && this.supportIsland === last.index) {
        this.finishRun(true);
        return;
      }
    }

    this.maybeExtendDailyWorld();
  }

  private advanceCoursePlatforms(): void {
    for (const platform of this.coursePlatforms.values()) {
      stepCoursePlatform(platform, this.elapsed);
      const island = platform.island;
      if (this.grounded && this.supportIsland === island.index) {
        this.pos.x += platform.dx;
        this.pos.y += platform.dy;
        this.pos.z += platform.dz;
      }
      if (platform.justBroke && Math.abs(this.pos.z - island.z) < 13) {
        this.sfx.glass(true);
        this.spawnBurst(island.x, island.y, island.z, 15, "#a7b9ff", 2.05, 0.64, -7);
      }
    }
  }

  private landOn(isl: Island): void {
    const impact = -this.vel.y;
    if (isl.recovery) {
      this.spawnBurst(this.pos.x, isl.y + 0.04, this.pos.z, 10, "#bfffee", 1.5, 0.45, -1);
      this.placeAtIsland(this.safeIsland);
      this.camSnap = true;
      this.sfx.respawn();
      this.notifyCourse("recovery");
      return;
    }
    this.pos.y = isl.y;
    this.grounded = true;
    this.supportIsland = isl.index;
    this.currentIsland = isl.index;
    if (!this.world?.course) this.safeIsland = isl.index;
    this.jumpsUsed = 0;
    this.coyote = 0;
    this.landTimer = 0.2;
    this.dashTime = 0;
    // Harder landings shake the camera further and kick up a wider dust ring.
    this.camShake = Math.max(this.camShake, clamp(0.06 + impact * 0.016, 0.06, 0.32));

    this.vel.y = 0;
    if (armPlate(this.coursePlatforms.get(isl.index), this.elapsed)) this.sfx.glass(false);
    const next = this.world?.course?.sections.findIndex(({ island }) => island === isl.index) ?? -1;
    if (next > this.checkpoint) {
      this.checkpoint = next;
      this.safeIsland = isl.index;
      this.dashCooldown = 0;
      this.sfx.checkpoint();
      this.spawnRing(isl.x, isl.y + 0.07, isl.z, "#7af3db", 3.3, 0.72);
      this.spawnRing(isl.x, isl.y + 0.16, isl.z, "#d8fff6", 2.1, 0.55);
      this.notifyCourse("checkpoint");
    }
    if (this.invuln <= 0) {
      this.spawnBurst(this.pos.x, isl.y + 0.04, this.pos.z, 5, "#ffe9c9", 0.8, 0.28, -1.0);
      if (impact > 5.5) {
        this.spawnRing(this.pos.x, isl.y + 0.05, this.pos.z, "#fff1d6", 0.9 + impact * 0.06, 0.46);
        this.spawnBurst(this.pos.x, isl.y + 0.05, this.pos.z, Math.round(impact * 1.4), "#ffe4bb", 1.1 + impact * 0.05, 0.36, -1.4);
      }
    }
  }

  private trySpring(island: Island | undefined): void {
    if (!island?.spring) return;
    const pad = springPoint(island);
    if (Math.hypot(this.pos.x - pad.x, this.pos.z - pad.z) > 0.93) return;
    this.vel.y = 12.2;
    this.grounded = false;
    this.supportIsland = -1;
    this.jumpsUsed = 1;
    this.coyote = 0;
    this.landTimer = 0;
    this.sfx.spring();
    this.spawnRing(pad.x, pad.y + 0.2, pad.z, "#7ff0da", 2.8, 0.6);
    this.spawnBurst(pad.x, pad.y + 0.18, pad.z, 16, "#7ff0da", 2.4, 0.55, -1.6);
  }

  private notifyCourse(notice: CourseNotice): void {
    this.courseNotice = notice;
    this.courseNoticeUntil = this.elapsed + 3.1;
    this.pushHud(true);
  }

  private collectRelic(): void {
    const relic = this.world?.course?.relic;
    if (!relic || this.relicFound || this.supportIsland !== relic.island) return;
    if (Math.hypot(this.pos.x - relic.x, this.pos.z - relic.z) > 1.14) return;
    this.relicFound = true;
    this.score += 250;
    this.sfx.relic();
    this.spawnRing(relic.x, relic.y - 0.4, relic.z, "#e2a0ff", 3.4, 0.9);
    this.spawnBurst(relic.x, relic.y, relic.z, 30, "#ebadff", 3.25, 0.95, -2.2);
    this.notifyCourse("relic");
  }

  private placeAtIsland(index: number, invuln = 0): void {
    const isl = this.world?.islands[index];
    if (!isl) return;
    this.pos.set(isl.x, isl.y, isl.z);
    this.vel.set(0, 0, 0);
    this.grounded = true;
    this.supportIsland = isl.index;
    this.currentIsland = isl.index;
    this.safeIsland = isl.index;
    this.jumpsUsed = 0;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.jumpQueued = false;
    this.dashQueued = false;
    this.dashTime = 0;
    this.landTimer = 0;
    this.invuln = invuln;
  }

  private loseHeart(reason: "fall" | "enemy", dirX = 0, dirZ = 0): void {
    if (this.state !== "playing") return;

    this.hearts = Math.max(0, this.hearts - 1);
    this.heartsLost += 1;
    this.combo = 0;
    this.comboTimer = 0;
    this.invuln = 1.4;
    this.camShake = Math.max(this.camShake, 0.42);
    this.sfx.hurt();
    this.spawnRing(this.pos.x, this.pos.y + 0.4, this.pos.z, "#ff8b9b", 1.9, 0.45);
    this.spawnBurst(this.pos.x, this.pos.y + 0.8, this.pos.z, 18, "#ff8b9b", 2.5, 0.55, -2.9);
    // Hard red wash so a hit can never go unnoticed.
    this.flash("#ff4f66", 0.5);

    if (this.hearts <= 0) {
      if (reason === "fall") this.placeAtIsland(this.safeIsland, 0);
      this.finishRun(false);
      return;
    }

    if (reason === "fall") {
      this.sfx.fall();
      this.placeAtIsland(this.safeIsland, 1.7);
      this.camSnap = true;
      this.sfx.respawn();
    } else {
      const len = Math.hypot(dirX, dirZ) || 1;
      this.vel.x = (dirX / len) * 3.0;
      this.vel.z = (dirZ / len) * 3.0;
      this.vel.y = 4.2;
      this.grounded = false;
      this.supportIsland = -1;
      this.coyote = 0;
      this.jumpsUsed = 1;
      this.landTimer = 0;
      this.dashTime = 0;
    }

    this.pushHud(true);
  }

  private finishRun(win: boolean): void {
    if (this.state !== "playing") return;

    this.state = win ? "won" : "dead";
    this.paused = false;
    this.jumpQueued = false;
    this.dashQueued = false;
    this.invuln = 0;
    this.dashTime = 0;
    this.jumpBuffer = 0;
    this.keys.clear();
    this.virtualX = 0;
    this.virtualZ = 0;
    this.rig.visual.visible = true;

    if (win) {
      if (!this.endless) {
        this.score += this.hearts * 80 + Math.max(0, Math.round((this.parTime - this.elapsed) * 4));
      }
      this.sfx.win();
      this.flash("#fff6e8", 0.42);
      // Snapshot the goal position: scheduled shells read it later, when the
      // beacon (or the hero) may already have moved.
      const source = this.beacon ? this.beacon.group.position : this.pos;
      const originX = source.x;
      const originY = source.y;
      const originZ = source.z;
      if (this.beacon) {
        this.spawnRing(originX, originY + 0.2, originZ, this.theme.beaconBeam, 6.5, 1.2);
        this.spawnRing(originX, originY + 0.25, originZ, this.theme.beaconCore, 3.8, 0.8);
      }
      this.spawnBurst(this.pos.x, this.pos.y + 0.9, this.pos.z, 22, "#8ff1dd", 2.8, 0.9, -1.5);

      // Staggered fireworks ring the beacon: alternating theme colours with a
      // white core burst and a soft frame flash on every third shell.
      const palette = [
        this.theme.beaconBeam,
        this.theme.beaconCore,
        "#ffd98a",
        "#a6fff1",
        "#e2a0ff",
        "#ffffff",
      ];
      for (let i = 0; i < 8; i += 1) {
        const angle = i * 2.399963; // golden-angle spread around the goal
        const radius = 2.3 + (i % 3) * 1.7;
        const fx = originX + Math.cos(angle) * radius;
        const fz = originZ + Math.sin(angle) * radius;
        const fy = originY + 2.4 + (i % 4) * 1.15;
        const color = palette[i % palette.length] ?? "#ffffff";
        this.schedule(0.16 + i * 0.19, () => {
          this.spawnRing(fx, fy, fz, color, 2.1 + (i % 3) * 0.7, 0.7);
          this.spawnBurst(fx, fy, fz, 30, color, 3.4, 1.15, -0.9);
          this.spawnBurst(fx, fy, fz, 10, "#ffffff", 1.7, 0.7, -0.6);
          if (i % 3 === 0) this.flash(color, 0.14);
        });
      }
      // Victory drumbeat: one last wide ring over everything.
      this.schedule(1.75, () => {
        this.spawnRing(originX, originY + 0.4, originZ, "#ffffff", 8.5, 1.1);
        this.flash("#ffffff", 0.3);
      });
    } else {
      this.sfx.fail();
    }

    this.score = Math.max(0, Math.round(this.score));
    this.pushHud(true);

    const result: RunResult = {
      mode: this.mode,
      chapterId: this.chapterId,
      seed: this.seed,
      themeIndex: this.themeIndex,
      dayKey: this.dayKey,
      win,
      sparks: this.sparksCollected,
      totalSparks: this.world?.totalSparks ?? 0,
      time: this.elapsed,
      score: this.score,
      distance: Math.round(Math.max(0, this.bestForwardZ)),
      heartsLeft: this.hearts,
      heartsLost: this.heartsLost,
      canRevive: !win && this.canContinue(),
      relicFound: this.relicFound,
    };

    if (win) this.callbacks.onFinish?.(result);
    else this.callbacks.onFail?.(result);
  }

  private collectNearbySparks(dt: number): void {
    const world = this.world;
    if (!world) return;

    const centerX = this.pos.x;
    const centerY = this.pos.y + 0.78;
    const centerZ = this.pos.z;

    // Magnetism: nearby sparks drift toward Lumi so collecting feels generous.
    const magnetRadius = 2.55;
    for (const spark of world.sparks) {
      if (spark.taken) continue;
      const mx = centerX - spark.x;
      const my = centerY - spark.y;
      const mz = centerZ - spark.z;
      const md2 = mx * mx + my * my + mz * mz;
      if (md2 > magnetRadius * magnetRadius || md2 < 0.02) continue;
      const md = Math.sqrt(md2);
      const pull = ((1 - md / magnetRadius) * 15 + 2.2) * dt;
      spark.x += (mx / md) * pull;
      spark.y += (my / md) * pull;
      spark.z += (mz / md) * pull;
    }

    for (const spark of world.sparks) {
      if (spark.taken) continue;
      const dx = spark.x - centerX;
      const dz = spark.z - centerZ;
      if (dx * dx + dz * dz > 0.95 * 0.95) continue;
      const dy = spark.y - centerY;
      if (dy > 1.2 || dy < -1.28) continue;

      spark.taken = true;
      const slot = spark.slot ?? spark.id;
      if (world.course) {
        for (const other of world.sparks) {
          if (other.taken || (other.slot ?? other.id) !== slot) continue;
          other.taken = true;
          this.hideSpark(other.id);
        }
      }
      this.sparksCollected += 1;
      this.combo = this.comboTimer > 0 ? Math.min(9, this.combo + 1) : 1;
      this.comboTimer = 4;
      this.score += 20 * Math.min(5, this.combo);
      this.sfx.collect(this.combo);
      const color = spark.slot === undefined ? this.theme.sparkColor : "#e3adff";
      this.spawnRing(spark.x, spark.y - 0.12, spark.z, color, 1.15, 0.36);
      this.spawnBurst(spark.x, spark.y, spark.z, 12, color, 2.2, 0.6, -2.2);
      this.spawnBurst(spark.x, spark.y, spark.z, 4, "#ffffff", 1.2, 0.4, -0.8);
      // Combos tint the whole frame — the hotter the streak, the brighter.
      this.flash(color, Math.min(0.24, 0.09 + this.combo * 0.022));
      this.hideSpark(spark.id);
    }
  }

  private resolveEnemies(): void {
    const world = this.world;
    if (!world) return;

    for (const view of this.enemyViews) {
      const enemy = view.data;
      if (!enemy.alive) continue;
      const isl = world.islands[enemy.island];
      if (!isl) continue;

      const angle = enemy.phase + this.elapsed * enemy.speed;
      const ex = enemy.cx + Math.cos(angle) * enemy.radius;
      const ez = enemy.cz + Math.sin(angle) * enemy.radius * 0.72;
      const dx = this.pos.x - ex;
      const dz = this.pos.z - ez;
      const h2 = dx * dx + dz * dz;
      const rel = this.pos.y - isl.y;

      // Dash tears through shadows.
      if (this.dashTime > 0 && h2 < 1.05 * 1.05 && rel > -0.35 && rel < 1.3) {
        this.defeatEnemy(view, false);
        continue;
      }

      const canStomp = this.vel.y < -1.0 && rel > 0.2 && rel < 1.25 && h2 < 0.98 * 0.98;
      const landingStomp =
        this.grounded && this.landTimer > 0.06 && Math.abs(rel) < 0.22 && h2 < 0.98 * 0.98;
      if (canStomp || landingStomp) {
        this.defeatEnemy(view, true);
        continue;
      }

      if (this.invuln <= 0 && rel > -0.3 && rel < 1.0 && h2 < 0.74 * 0.74) {
        const len = Math.sqrt(h2) || 0.0001;
        this.loseHeart("enemy", dx / len, dz / len);
        if (this.state !== "playing") return;
      }
    }
  }

  private defeatEnemy(view: EnemyView, bounce: boolean): void {
    const enemy = view.data;
    if (!enemy.alive) return;
    enemy.alive = false;
    view.group.visible = false;

    const isl = this.world?.islands[enemy.island];
    const islandY = isl ? isl.y : this.pos.y;
    const angle = enemy.phase + this.elapsed * enemy.speed;
    const ex = enemy.cx + Math.cos(angle) * enemy.radius;
    const ez = enemy.cz + Math.sin(angle) * enemy.radius * 0.72;

    this.combo = this.comboTimer > 0 ? Math.min(9, this.combo + 1) : 1;
    this.comboTimer = 4;
    this.score += 55 * Math.min(5, this.combo);
    this.sfx.stomp();
    this.spawnRing(ex, islandY + 0.08, ez, "#c38bff", 2.2, 0.5);
    this.spawnRing(ex, islandY + 0.5, ez, "#f0deff", 1.4, 0.4);
    this.spawnBurst(ex, islandY + 0.75, ez, 18, "#c38bff", 2.6, 0.55, -1.8);
    this.spawnBurst(ex, islandY + 0.75, ez, 7, this.theme.sparkColor, 1.7, 0.45, -1.5);
    this.flash("#e0c3ff", 0.15);
    this.camShake = Math.max(this.camShake, 0.14);

    if (bounce) {
      this.vel.y = BOUNCE_VELOCITY;
      this.grounded = false;
      this.supportIsland = -1;
      this.coyote = 0;
      this.jumpsUsed = 1;
      this.landTimer = 0;
      this.dashTime = 0;
    }

    this.pushHud(true);
  }

  private maybeExtendDailyWorld(): void {
    const world = this.world;
    if (!this.endless || !world) return;
    if (this.currentIsland < world.islands.length - 10) return;

    const taken = new Set<number>();
    for (const spark of world.sparks) if (spark.taken) taken.add(spark.id);
    const dead = new Set<number>();
    for (const enemy of world.enemies) if (!enemy.alive) dead.add(enemy.id);

    const next = generateWorldData({
      seed: this.seed,
      count: world.islands.length + 24,
      difficulty: this.difficulty,
      endless: true,
      withEnemies: true,
    });

    for (const spark of next.sparks) if (taken.has(spark.id)) spark.taken = true;
    for (const enemy of next.enemies) if (dead.has(enemy.id)) enemy.alive = false;

    this.world = next;
    this.rebuildWorldObjects();
  }

  private pushHud(force = false, dt = 0): void {
    const world = this.world;
    if (!world) return;

    this.hudClock += dt;
    if (!force && this.hudClock < 0.09) return;
    this.hudClock = 0;

    const hud: HudState = {
      hearts: this.hearts,
      sparks: this.sparksCollected,
      totalSparks: world.totalSparks,
      time: this.elapsed,
      score: Math.round(this.score),
      combo: this.combo,
      distance: Math.max(0, this.bestForwardZ),
      progress: this.endless ? 0 : clamp(this.bestForwardZ / Math.max(1, world.pathLength), 0, 1),
      dashReady: this.dashCooldown <= 0,
      course: world.course ? {
        section: this.checkpoint,
        sections: world.course.sections,
        hint: world.course.hints[this.currentIsland] ?? null,
        notice: this.elapsed < this.courseNoticeUntil ? this.courseNotice : null,
        relicFound: this.relicFound,
      } : null,
    };
    this.callbacks.onHud?.(hud);
  }

  // ------------------------------------------------------------------- sky

  private buildSky(theme: Theme): void {
    this.clearSky();

    const group = new THREE.Group();
    this.scene.add(group);
    const sky: SkyView = { uniforms: null, group, clouds: [] };
    this.sky = sky;

    const domeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: new THREE.Color(theme.skyTop) },
        uMid: { value: new THREE.Color(theme.skyMid) },
        uBottom: { value: new THREE.Color(theme.skyBottom) },
        uSunDir: {
          value: new THREE.Vector3(theme.sunDir[0], theme.sunDir[1], theme.sunDir[2]).normalize(),
        },
        uSunGlow: { value: new THREE.Color(theme.sunColor) },
        uTime: { value: 0 },
        uAurora: { value: theme.aurora ?? 0 },
        uAuroraA: { value: new THREE.Color(theme.auroraA ?? "#4dffc3") },
        uAuroraB: { value: new THREE.Color(theme.auroraB ?? "#8a6bff") },
        uClouds: { value: theme.skyClouds },
        uCloudA: { value: new THREE.Color(theme.skyCloudA) },
        uCloudB: { value: new THREE.Color(theme.skyCloudB) },
        uCloudMap: { value: getSkyCloudTexture() },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uBottom;
        uniform vec3 uSunDir;
        uniform vec3 uSunGlow;
        uniform float uTime;
        uniform float uAurora;
        uniform vec3 uAuroraA;
        uniform vec3 uAuroraB;
        uniform float uClouds;
        uniform vec3 uCloudA;
        uniform vec3 uCloudB;
        uniform sampler2D uCloudMap;
        varying vec3 vDir;

        float hash12(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }

        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, -0.35, 1.0);

          vec3 col = mix(uBottom, uMid, smoothstep(-0.06, 0.24, h));
          col = mix(col, uTop, smoothstep(0.18, 0.8, h));

          // HDR sun: a hot core that blooms, a soft corona and a wide warm wash.
          float sd = max(dot(d, normalize(uSunDir)), 0.0);
          col += uSunGlow * (pow(sd, 900.0) * 6.0 + pow(sd, 60.0) * 0.55 + pow(sd, 6.0) * 0.16);

          // Luminous haze hugging the horizon.
          col += mix(uBottom, uSunGlow, 0.35) * exp(-abs(h - 0.015) * 16.0) * 0.22;

          if (uAurora > 0.0) {
            float az = atan(d.z, d.x);
            float sway = sin(az * 2.6 + uTime * 0.05 + sin(az * 6.0 - uTime * 0.09) * 0.7);
            float curtain = smoothstep(0.1, 0.28, h + sway * 0.04) * (1.0 - smoothstep(0.4, 0.82, h));
            float rays = 0.5 + 0.5 * sin(az * 26.0 + sway * 2.6 + uTime * 0.3);
            float streak = pow(rays, 2.5) * (0.5 + 0.5 * sway);
            vec3 ac = mix(uAuroraA, uAuroraB, smoothstep(0.12, 0.62, h + sway * 0.08));
            col += ac * curtain * streak * uAurora * 0.62;
          }

          // Painted cloud deck: one mip-mapped lookup, tinted by the sun below it.
          if (uClouds > 0.001) {
            vec2 cuv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5 + uTime * 0.0022, clamp(d.y, 0.0, 1.0));
            float cd = texture2D(uCloudMap, cuv).r * smoothstep(0.0, 0.08, d.y);
            float sunNear = pow(max(dot(d, normalize(uSunDir)), 0.0), 3.0);
            vec3 ccol = mix(uCloudA, uCloudB, clamp(cd * 0.85 + sunNear * 0.42, 0.0, 1.0));
            col = mix(col, ccol, cd * uClouds);
          }

          // Ordered noise breaks up 8-bit banding in the long gradients.
          col += (hash12(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * (1.6 / 255.0);
          gl_FragColor = vec4(max(col, 0.0), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
    });
    sky.uniforms = domeMat.uniforms;

    const dome = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 18), domeMat);
    dome.renderOrder = -100;
    dome.frustumCulled = false;
    group.add(dome);

    if (theme.starCount > 0) {
      const starGeo = new THREE.BufferGeometry();
      const starPositions = new Float32Array(theme.starCount * 3);
      const starRng = mulberry32(91337);
      for (let i = 0; i < theme.starCount; i += 1) {
        const azimuth = starRng() * TAU;
        const elevation = 0.07 + Math.pow(starRng(), 0.7) * 1.24;
        const radius = 145;
        const y = Math.sin(elevation);
        const horizontal = Math.cos(elevation);
        starPositions[i * 3] = Math.cos(azimuth) * horizontal * radius;
        starPositions[i * 3 + 1] = y * radius;
        starPositions[i * 3 + 2] = Math.sin(azimuth) * horizontal * radius;
      }
      starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
      const starMat = new THREE.PointsMaterial({
        color: 0xfff2d8,
        size: 1.0,
        map: this.sparkTexture,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      });
      starMat.toneMapped = false;
      starMat.fog = false;
      const stars = new THREE.Points(starGeo, starMat);
      stars.renderOrder = -95;
      stars.frustumCulled = false;
      group.add(stars);
    }

    const sunVec = new THREE.Vector3(theme.sunDir[0], theme.sunDir[1], theme.sunDir[2]).normalize();
    const sunMat = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: new THREE.Color(theme.sunColor),
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    sunMat.toneMapped = false;
    sunMat.fog = false;
    const sun = new THREE.Sprite(sunMat);
    sun.position.copy(sunVec).multiplyScalar(150);
    sun.scale.setScalar(theme.sunSize);
    sun.renderOrder = -90;
    group.add(sun);

    const cloudCount = this.isMobile ? 7 : 11;
    const cloudRng = mulberry32(77031);
    for (let i = 0; i < cloudCount; i += 1) {
      const cloudMat = new THREE.SpriteMaterial({
        map: this.cloudTexture,
        color: new THREE.Color(theme.cloudColor),
        transparent: true,
        opacity: theme.cloudOpacity * (0.55 + cloudRng() * 0.65),
        depthWrite: false,
      });
      cloudMat.fog = false;
      cloudMat.toneMapped = false;
      const sprite = new THREE.Sprite(cloudMat);
      const angle = cloudRng() * TAU;
      const distance = 46 + cloudRng() * 46;
      const baseX = Math.cos(angle) * distance;
      const baseZ = Math.sin(angle) * distance;
      const baseY = 2.5 + cloudRng() * 22;
      sprite.position.set(baseX, baseY, baseZ);
      const cloudScale = 13 + cloudRng() * 17;
      sprite.scale.set(cloudScale * 2.1, cloudScale, 1);
      sprite.renderOrder = -80;
      group.add(sprite);
      sky.clouds.push({
        sprite,
        baseX,
        baseY,
        baseZ,
        phase: cloudRng() * TAU,
        drift: (cloudRng() - 0.5) * 2.4,
      });
    }

    this.buildMotes(theme);
  }

  private clearSky(): void {
    if (this.sky) {
      this.scene.remove(this.sky.group);
      disposeObject3D(this.sky.group);
      this.sky = null;
    }
    this.clearMotes();
  }

  private buildMotes(theme: Theme): void {
    this.clearMotes();
    if (theme.moteCount <= 0) return;

    const count = Math.max(1, Math.floor(theme.moteCount * (this.isMobile ? 0.65 : 1)));
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const baseX = new Float32Array(count);
    const baseZ = new Float32Array(count);
    const baseY = new Float32Array(count);
    const phase = new Float32Array(count);
    const driftX = new Float32Array(count);
    const driftZ = new Float32Array(count);
    const rng = mulberry32(44821);
    for (let i = 0; i < count; i += 1) {
      baseX[i] = rng() * 34;
      baseZ[i] = rng() * 40;
      baseY[i] = rng() * 9;
      phase[i] = rng() * TAU;
      driftX[i] = (rng() - 0.5) * 0.35;
      driftZ[i] = (rng() - 0.5) * 0.35;
    }

    const geometry = new THREE.BufferGeometry();
    const positionAttribute = new THREE.BufferAttribute(positions, 3);
    positionAttribute.setUsage(THREE.DynamicDrawUsage);
    const colorAttribute = new THREE.BufferAttribute(colors, 3);
    colorAttribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", positionAttribute);
    geometry.setAttribute("color", colorAttribute);

      const material = new THREE.PointsMaterial({
      size: theme.moteSize,
      map: this.sparkTexture,
      transparent: true,
      opacity: 0.92,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    material.toneMapped = false;
    material.fog = false;

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 4;
    this.scene.add(points);

    const c = new THREE.Color(theme.moteColor);
    this.motes = {
      points,
      geometry,
      positionAttribute,
      colorAttribute,
      positions,
      colors,
      baseX,
      baseZ,
      baseY,
      phase,
      driftX,
      driftZ,
      count,
      baseColor: c,
    };
  }

  private clearMotes(): void {
    if (!this.motes) return;
    this.scene.remove(this.motes.points);
    this.motes.geometry.dispose();
    (this.motes.points.material as THREE.Material).dispose();
    this.motes = null;
  }

  private updateSkyAndMotes(t: number): void {
    const sky = this.sky;
    if (sky) {
      if (sky.uniforms?.uTime) sky.uniforms.uTime.value = t;
      sky.group.position.copy(this.camera.position);
      for (const cloud of sky.clouds) {
        cloud.sprite.position.set(
          cloud.baseX + Math.sin(t * 0.025 + cloud.phase) * 7 + cloud.drift * 3,
          cloud.baseY + Math.sin(t * 0.05 + cloud.phase) * 1.3,
          cloud.baseZ + Math.cos(t * 0.02 + cloud.phase) * 5,
        );
      }
    }

    const motes = this.motes;
    if (!motes) return;

    const px = this.pos.x;
    const py = this.pos.y;
    const pz = this.pos.z;
    const base = motes.baseColor;
    for (let i = 0; i < motes.count; i += 1) {
      const ph = motes.phase[i] as number;
      const bx = motes.baseX[i] as number;
      const bz = motes.baseZ[i] as number;
      const by = motes.baseY[i] as number;
      const dx = motes.driftX[i] as number;
      const dz = motes.driftZ[i] as number;

      const x = px - 17 + wrap(bx + Math.sin(t * 0.12 + ph) * 1.8 + t * dx - px * 0.32, 34);
      const z = pz + 5 - 19.2 + wrap(bz + Math.cos(t * 0.1 + ph) * 1.7 + t * dz - pz * 0.22, 40);
      const y = py - 2.8 + wrap(by + Math.sin(t * 0.5 + ph * 2.3) * 0.5 + t * 0.06, 9);

      motes.positions[i * 3] = x;
      motes.positions[i * 3 + 1] = y;
      motes.positions[i * 3 + 2] = z;

      const twinkle = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 1.7 + ph * 3.1));
      motes.colors[i * 3] = base.r * twinkle;
      motes.colors[i * 3 + 1] = base.g * twinkle;
      motes.colors[i * 3 + 2] = base.b * twinkle;
    }
    motes.positionAttribute.needsUpdate = true;
    motes.colorAttribute.needsUpdate = true;
  }

  // ------------------------------------------------------------ world meshes

  private rebuildWorldObjects(): void {
    this.clearWorldObjects();
    const world = this.world;
    if (!world) return;

    const theme = this.theme;
    const group = new THREE.Group();
    group.name = "lumi-world";
    this.scene.add(group);
    this.worldGroup = group;

    const topSpecs: InstanceSpec[] = [];
    const rimSpecs: InstanceSpec[] = [];
    const rockSpecs: InstanceSpec[] = [];
    const trunkSpecs: InstanceSpec[] = [];
    const blobSpecs: InstanceSpec[] = [];
    const coneSpecs: InstanceSpec[] = [];
    const crystalSpecs: InstanceSpec[] = [];
    const decoRockSpecs: InstanceSpec[] = [];
    const tuftSpecs: InstanceSpec[] = [];
    const postSpecs: InstanceSpec[] = [];
    const springSpecs: InstanceSpec[] = [];
    const springTopSpecs: InstanceSpec[] = [];
    const dripSpecs: InstanceSpec[] = [];
    const stalactiteSpecs: InstanceSpec[] = [];
    const vineSpecs: InstanceSpec[] = [];
    const shardSpecs: InstanceSpec[] = [];
    const bulbSpecs: InstanceSpec[] = [];

    for (const isl of world.islands) {
      if (isl.motion || isl.crumble || isl.recovery) continue;
      const rng = mulberry32(hashSeed(this.seed, isl.index * 7919 + 127));
      const r = isl.r;
      const w = isl.width ?? r;

      addSpec(
        topSpecs,
        isl.x,
        isl.y - 0.15,
        isl.z,
        w,
        0.3,
        r,
        pick(theme.topColors, rng),
        isl.width ? 0 : isl.index * 0.73 + rng() * TAU,
      );
      addSpec(
        rimSpecs,
        isl.x,
        isl.y - 0.51,
        isl.z,
        w,
        0.42,
        r,
        pick(theme.soilColors, rng),
        isl.width ? 0 : isl.index * 0.31 + rng() * TAU,
      );
      addSpec(
        rockSpecs,
        isl.x,
        isl.y - 0.72 - isl.depth * 0.5,
        isl.z,
        w * 0.98,
        isl.depth,
        r * 0.98,
        pick(theme.rockColors, rng),
        isl.width ? 0 : isl.index * 0.91 + rng() * TAU,
      );

      if (isl.spring) {
        const pad = springPoint(isl);
        addSpec(springSpecs, pad.x, pad.y + 0.08, pad.z, 1.12, 1, 1.12, "#43cbb2", rng() * TAU);
        addSpec(springTopSpecs, pad.x, pad.y + 0.19, pad.z, 1.12, 1, 1.12, "#c8fff0", rng() * TAU);
      }

      // Grass overhang drips around the rim — the soft "toy island" silhouette.
      const topColor = topSpecs[topSpecs.length - 1]?.color ?? theme.topColors[0] ?? "#6fdd8f";
      const drips = this.isMobile ? 10 : 15;
      for (let i = 0; i < drips; i += 1) {
        const ang = (i / drips) * TAU + rng() * 0.32;
        const len = 0.26 + rng() * 0.48;
        const dripWidth = 0.24 + rng() * 0.2;
        addSpec(
          dripSpecs,
          isl.x + Math.cos(ang) * w * 0.98,
          isl.y - 0.25 - len * 0.5,
          isl.z + Math.sin(ang) * r * 0.99,
          dripWidth,
          len,
          dripWidth,
          topColor,
          rng() * TAU,
          Math.PI,
        );
      }

      // Hanging rock teeth under the island.
      const bottomY = isl.y - 0.72 - isl.depth;
      const hangs = 2 + Math.floor(rng() * 3);
      for (let i = 0; i < hangs; i += 1) {
        const ang = rng() * TAU;
        const rad = r * 0.3 * rng();
        const len = 0.55 + rng() * 1.35;
        const w = 0.16 + rng() * 0.24;
        addSpec(
          stalactiteSpecs,
          isl.x + Math.cos(ang) * rad,
          bottomY + 0.32 - len * 0.5,
          isl.z + Math.sin(ang) * rad,
          w,
          len,
          w,
          pick(theme.rockColors, rng),
          rng() * TAU,
          Math.PI,
        );
      }

      // Glowing shards drifting beneath.
      if (rng() < 0.6) {
        const shards = 1 + Math.floor(rng() * 3);
        for (let i = 0; i < shards; i += 1) {
          const ang = rng() * TAU;
          const rad = r * (0.25 + 0.5 * rng());
          const sz = 0.1 + rng() * 0.15;
          addSpec(
            shardSpecs,
            isl.x + Math.cos(ang) * rad,
            bottomY - 0.3 - rng() * 1.6,
            isl.z + Math.sin(ang) * rad,
            sz,
            sz * 1.5,
            sz,
            pick(theme.crystalColors, rng),
            rng() * TAU,
            rng() * 0.5,
          );
        }
      }

      // Vines with luminous berries.
      const vines = isl.final ? 0 : 1 + Math.floor(rng() * 2.4);
      for (let i = 0; i < vines; i += 1) {
        const ang = rng() * TAU;
        const len = 0.8 + rng() * 1.6;
        const vx = isl.x + Math.cos(ang) * w * 0.97;
        const vz = isl.z + Math.sin(ang) * r * 0.97;
        addSpec(vineSpecs, vx, isl.y - 0.38 - len * 0.5, vz, 1, len, 1, pick(theme.foliageColors, rng));
        addSpec(
          bulbSpecs,
          vx,
          isl.y - 0.38 - len - 0.05,
          vz,
          0.62,
          0.62,
          0.62,
          pick(theme.crystalColors, rng),
        );
      }

      const tufts = this.isMobile ? 5 : 8;
      for (let i = 0; i < tufts; i += 1) {
        const ang = rng() * TAU;
        const rad = r * (0.24 + 0.62 * Math.sqrt(rng()));
        const s = 0.7 + rng() * 0.8;
        addSpec(
          tuftSpecs,
          isl.x + Math.cos(ang) * rad * w / r,
          isl.y + 0.25 * s - 0.02,
          isl.z + Math.sin(ang) * rad,
          s,
          s,
          s,
          pick(theme.tuftColors, rng),
          rng() * TAU,
        );
      }

      const pebbles = 1 + Math.floor(rng() * 2.4);
      for (let i = 0; i < pebbles; i += 1) {
        const ang = rng() * TAU;
        const rad = r * (0.5 + 0.34 * rng());
        const s = 0.55 + rng() * 1.0;
        addSpec(
          decoRockSpecs,
          isl.x + Math.cos(ang) * rad * w / r,
          isl.y + 0.18 * s,
          isl.z + Math.sin(ang) * rad,
          s,
          s * 0.85,
          s,
          pick(theme.rockDecoColors, rng),
          rng() * TAU,
          (rng() - 0.5) * 0.5,
          (rng() - 0.5) * 0.5,
        );
      }

      if (!isl.spring && !isl.landmark && rng() < theme.crystalChance) {
        const ang = rng() * TAU;
        const rad = r * (0.58 + 0.18 * rng());
        const cx = isl.x + Math.cos(ang) * rad;
        const cz = isl.z + Math.sin(ang) * rad;
        const crystals = 2 + Math.floor(rng() * 3);
        for (let i = 0; i < crystals; i += 1) {
          const s = 0.55 + rng() * 0.8;
          addSpec(
            crystalSpecs,
            cx + (rng() - 0.5) * 0.55,
            isl.y + 0.575 * s - 0.05,
            cz + (rng() - 0.5) * 0.45,
            s,
            s,
            s,
            pick(theme.crystalColors, rng),
            rng() * TAU,
            (rng() - 0.5) * 0.42,
            (rng() - 0.5) * 0.42,
          );
        }
      }

      if (rng() < theme.lanternChance) {
        const ang = rng() * TAU;
        const rad = r * (0.62 + 0.14 * rng());
        const h = 1.25 + rng() * 0.5;
        const lx = isl.x + Math.cos(ang) * rad;
        const lz = isl.z + Math.sin(ang) * rad;
        addSpec(postSpecs, lx, isl.y + h * 0.5, lz, 1, h, 1, pick(theme.trunkColors, rng));
        addSpec(
          bulbSpecs,
          lx,
          isl.y + h + 0.08,
          lz,
          1,
          1,
          1,
          pick(["#fff1b0", "#ffe2a4", "#ffedcc"], rng),
        );
      }

      if (isl.index > 0 && !isl.final && !isl.landmark && !isl.spring && (!world.course || (r >= 3.1 && theme.key === "forest"))) {
        const trees = 1 + (rng() < 0.4 ? 1 : 0);
        for (let t = 0; t < trees; t += 1) {
          const side = rng() < 0.5 ? -1 : 1;
          const lateral = w * (0.66 + 0.15 * rng());
          const localZ = (rng() - 0.35) * r * 0.45;
          const tx = isl.x + side * lateral;
          const tz = isl.z + localZ;
          const th = 1.25 + rng() * 1.0;
          const ts = 0.85 + rng() * 0.35;
          addSpec(trunkSpecs, tx, isl.y + th * 0.5, tz, ts, th, ts, pick(theme.trunkColors, rng), rng() * TAU);
          const rad = 0.52 + rng() * 0.3;
          if (rng() < 0.34) {
            const ch = rad * 3.1;
            const col = pick(theme.foliageColors, rng);
            addSpec(
              coneSpecs,
              tx,
              isl.y + th + ch * 0.42,
              tz,
              rad * 1.05,
              ch,
              rad * 1.05,
              col,
              rng() * TAU,
            );
            addSpec(
              coneSpecs,
              tx + (rng() - 0.5) * 0.15,
              isl.y + th + ch * 0.84,
              tz + (rng() - 0.5) * 0.15,
              rad * 0.72,
              ch * 0.62,
              rad * 0.72,
              col,
              rng() * TAU,
            );
          } else {
            const col = pick(theme.foliageColors, rng);
            addSpec(
              blobSpecs,
              tx,
              isl.y + th + rad * 0.42,
              tz,
              rad * 1.05,
              rad * 0.95,
              rad * 1.05,
              col,
              rng() * TAU,
            );
            addSpec(
              blobSpecs,
              tx + (rng() - 0.5) * rad * 0.9,
              isl.y + th + rad * 0.82,
              tz + (rng() - 0.5) * rad * 0.8,
              rad * 0.68,
              rad * 0.62,
              rad * 0.68,
              pick(theme.foliageColors, rng),
              rng() * TAU,
            );
            if (rng() < 0.42) {
              addSpec(
                blobSpecs,
                tx - rad * 0.5 * rng(),
                isl.y + th + rad * 0.35,
                tz + rad * 0.35,
                rad * 0.5,
                rad * 0.48,
                rad * 0.5,
                col,
                rng() * TAU,
              );
            }
          }
        }
      }
    }

    // Far islands that dissolve into the fog.
    const farRng = mulberry32(hashSeed(this.seed, 0x51ed));
    const farCount = Math.min(18, Math.max(8, Math.round(world.islands.length * 0.8)));
    for (let i = 0; i < farCount; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const farX = side * ((world.course ? 24 : 15) + farRng() * 20);
      const farZ = 8 - ((world.pathLength + 55) * i) / farCount + (farRng() - 0.5) * 5;
      const farY = world.course ? -9 + farRng() * 8 + i * 0.24 : -2.5 + farRng() * 13;
      const fr = 4 + farRng() * 5;
      const fd = 5 + farRng() * 7;
      const ry = farRng() * TAU;
      addSpec(
        topSpecs,
        farX,
        farY - 0.26,
        farZ,
        fr,
        0.52,
        fr,
        hexMix(pick(theme.topColors, farRng), theme.fog, 0.42),
        ry,
      );
      addSpec(
        rimSpecs,
        farX,
        farY - 0.72,
        farZ,
        fr,
        0.46,
        fr,
        hexMix(pick(theme.soilColors, farRng), theme.fog, 0.5),
        ry + 0.2,
      );
      addSpec(
        rockSpecs,
        farX,
        farY - 0.93 - fd * 0.5,
        farZ,
        fr * 0.98,
        fd,
        fr * 0.98,
        hexMix(pick(theme.rockColors, farRng), theme.fog, 0.55),
        ry + 0.4,
      );
      if (farRng() < 0.6) {
        addSpec(
          coneSpecs,
          farX + (farRng() - 0.5) * fr,
          farY + 1.6,
          farZ,
          0.9,
          4.2,
          0.9,
          hexMix(pick(theme.foliageColors, farRng), theme.fog, 0.4),
        );
      }
    }

    type LayerOptions = {
      repeat: [number, number];
      flat?: boolean;
      normal?: number;
      roughness?: number;
      wind?: WindKind;
      double?: boolean;
    };
    const topKind: SurfaceKind =
      theme.key === "dunes" ? "sand" : theme.key === "night" ? "moss" : "grass";
    // Textured PBR layers: neutral albedo detail maps are tinted by instance colours.
    const layer = (kind: SurfaceKind, options: LayerOptions): THREE.Material => {
      const surface = getSurface(kind);
      const material = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: repeatTexture(surface.map, options.repeat[0], options.repeat[1]),
        normalMap: repeatTexture(surface.normalMap, options.repeat[0], options.repeat[1]),
        normalScale: new THREE.Vector2(options.normal ?? 0.85, options.normal ?? 0.85),
        roughness: options.roughness ?? 0.92,
        metalness: 0,
        flatShading: options.flat ?? false,
        side: options.double ? THREE.DoubleSide : THREE.FrontSide,
      });
      if (options.wind) return applyWind(material, options.wind, this.windUniform);
      return material;
    };
    const solid: InstanceOptions = { cast: true, receive: true };

    // Sculpted replacements for the primitive stand-ins: rounded island caps
    // with a soil lip, craggy rock undersides, lobed foliage, blade tufts and
    // faceted crystals (see models.ts). Instance scales are unchanged.
    const sides = world.course ? 20 : 12;
    addInstanced(group, islandCapGeometry(sides), layer(topKind, { repeat: [3, 3], normal: 0.8 }), topSpecs, solid);
    addInstanced(group, islandRimGeometry(sides), layer("soil", { repeat: [3, 1.2], normal: 0.9 }), rimSpecs, solid);
    addInstanced(group, rockUndersideGeometry(world.course ? 14 : 10), layer("rock", { repeat: [3, 2], normal: 1.0, flat: true }), rockSpecs, {
      cast: true,
    });
    addInstanced(group, grassDripGeometry(), layer(topKind, { repeat: [1, 1], normal: 0.6, roughness: 1 }), dripSpecs, { receive: true });
    addInstanced(group, stalactiteGeometry(), layer("rock", { repeat: [2, 1.4], normal: 0.9 }), stalactiteSpecs);
    addInstanced(group, new THREE.CylinderGeometry(0.035, 0.018, 1, 4, 1), layer("bark", { repeat: [1, 2], normal: 0.7 }), vineSpecs);
    addInstanced(group, trunkGeometry(), layer("bark", { repeat: [2, 2], normal: 1.1, roughness: 0.95 }), trunkSpecs, solid);
    addInstanced(
      group,
      foliageBlobGeometry(),
      layer("foliage", { repeat: [2, 2], flat: true, normal: 0.8, wind: "blob" }),
      blobSpecs,
      solid,
    );
    addInstanced(
      group,
      new THREE.ConeGeometry(1, 1, 7, 1),
      layer("foliage", { repeat: [2, 2], flat: true, normal: 0.8, wind: "cone" }),
      coneSpecs,
      solid,
    );
    addInstanced(
      group,
      crystalGeometry(),
      applySelfGlow(
        new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.3, metalness: 0.08 }),
        theme.key === "night" ? 0.95 : 0.62,
      ),
      crystalSpecs,
      { cast: true },
    );
    addInstanced(group, decoRockGeometry(), layer("rock", { repeat: [1.2, 1.2], flat: true, normal: 1.0 }), decoRockSpecs, solid);
    addInstanced(
      group,
      grassTuftGeometry(),
      layer(topKind, { repeat: [1, 1], normal: 0.5, roughness: 1, wind: "tuft", double: true }),
      tuftSpecs,
      { receive: true },
    );
    addInstanced(group, new THREE.CylinderGeometry(0.05, 0.075, 1, 5, 1), layer("bark", { repeat: [1, 2], normal: 0.7 }), postSpecs, {
      cast: true,
    });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    bulbMat.color.setScalar(1.6); // HDR so lanterns and berries bloom
    addInstanced(group, new THREE.SphereGeometry(0.13, 8, 6), bulbMat, bulbSpecs);
    const shardMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    shardMat.color.setScalar(1.35);
    addInstanced(group, new THREE.OctahedronGeometry(1, 0), shardMat, shardSpecs);

    // ---- low cloud sea: the void reads as sky, not as a hole ----
    const cloudSeaRng = mulberry32(hashSeed(this.seed, 0xc10d5));
    const cloudSeaCount = this.isMobile ? 10 : 16;
    for (let i = 0; i < cloudSeaCount; i += 1) {
      const cloudMat = new THREE.SpriteMaterial({
        map: this.cloudTexture,
        color: new THREE.Color(this.theme.cloudColor),
        transparent: true,
        opacity: 0.2 + cloudSeaRng() * 0.16,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(cloudMat);
      const t = i / Math.max(1, cloudSeaCount - 1);
      sprite.position.set(
        (cloudSeaRng() - 0.5) * 52,
        world.minIslandY - 4.2 - cloudSeaRng() * 5.5,
        14 - t * (world.pathLength + 46),
      );
      const cloudScale = 26 + cloudSeaRng() * 22;
      sprite.scale.set(cloudScale * 2.15, cloudScale, 1);
      sprite.renderOrder = -10;
      group.add(sprite);
    }

    // ---- bounce pads ----
    addInstanced(
      group,
      springPadGeometry(),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x1c8f7c,
        emissiveIntensity: 0.9,
        roughness: 0.4,
        flatShading: true,
      }),
      springSpecs,
      { receive: true },
    );
    addInstanced(
      group,
      new THREE.CylinderGeometry(0.5, 0.58, 0.11, 10, 1),
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x9ff4e2,
        emissiveIntensity: 1.15,
        roughness: 0.35,
        flatShading: true,
      }),
      springTopSpecs,
      { receive: true },
    );

    // ---- collectibles ----
    const aliveSparks = world.sparks.filter((s) => !s.taken);
    if (aliveSparks.length > 0) {
      const mesh = new THREE.InstancedMesh(
        new THREE.OctahedronGeometry(1, 0),
        applySelfGlow(new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.25,
          metalness: 0.05,
          flatShading: true,
        }), 1.32),
        aliveSparks.length,
      );
      const instances: SparkInstance[] = [];
      const haloPositions = new Float32Array(aliveSparks.length * 3);
      const haloColors = new Float32Array(aliveSparks.length * 3);
      const haloIndexById = new Map<number, number>();
      const dummy = new THREE.Object3D();
      const gold = new THREE.Color(theme.sparkColor);
      const violet = new THREE.Color("#df9bff");
      for (let i = 0; i < aliveSparks.length; i += 1) {
        const s = aliveSparks[i] as SparkData;
        const color = s.slot === undefined ? gold : violet;
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0.2, s.phase, 0);
        dummy.scale.setScalar(0.27);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, color);
        instances.push({ data: s, index: i });
        haloPositions[i * 3] = s.x;
        haloPositions[i * 3 + 1] = s.y + 0.03;
        haloPositions[i * 3 + 2] = s.z;
        color.toArray(haloColors, i * 3);
        haloIndexById.set(s.id, i);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      group.add(mesh);

      const haloGeo = new THREE.BufferGeometry();
      const haloAttribute = new THREE.BufferAttribute(haloPositions, 3);
      haloGeo.setAttribute("position", haloAttribute);
      haloGeo.setAttribute("color", new THREE.BufferAttribute(haloColors, 3));
      const haloMat = new THREE.PointsMaterial({
        vertexColors: true,
        size: 1.0,
        map: this.glowTexture,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      });
      haloMat.toneMapped = false;
      haloMat.fog = false;
      const halo = new THREE.Points(haloGeo, haloMat);
      halo.frustumCulled = false;
      halo.renderOrder = 3;
      group.add(halo);

      // Soft four-point sparkles above the diamonds: the "treasure" read.
      const twinkleCount = Math.min(aliveSparks.length * 2, 220);
      const twinklePositions = new Float32Array(twinkleCount * 3);
      const twinkleSizes = new Float32Array(twinkleCount);
      const twinkleIndexById = new Map<number, number>();
      for (let i = 0; i < twinkleCount; i += 1) {
        const s = aliveSparks[i % aliveSparks.length] as SparkData;
        twinkleIndexById.set(s.id, i);
        twinklePositions[i * 3] = s.x;
        twinklePositions[i * 3 + 1] = s.y + 0.2;
        twinklePositions[i * 3 + 2] = s.z;
        twinkleSizes[i] = 0.75;
      }
      const twinkleGeo = new THREE.BufferGeometry();
      const twinkleAttribute = new THREE.BufferAttribute(twinklePositions, 3);
      twinkleAttribute.setUsage(THREE.DynamicDrawUsage);
      twinkleGeo.setAttribute("position", twinkleAttribute);
      const twinkleSizeAttribute = new THREE.BufferAttribute(twinkleSizes, 1);
      twinkleSizeAttribute.setUsage(THREE.DynamicDrawUsage);
      twinkleGeo.setAttribute("aTwinkleSize", twinkleSizeAttribute);
      const twinkleMat = new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: this.sparkTexture },
          uPixelRatio: this.pixelRatioUniform,
          uColor: { value: new THREE.Color("#fff3d0").multiplyScalar(1.9) },
        },
        vertexShader: `
          attribute float aTwinkleSize;
          uniform float uPixelRatio;
          varying float vFade;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp(aTwinkleSize * uPixelRatio * 34.0 / max(1.0, -mv.z), 1.5, 46.0);
            vFade = clamp(1.5 - aTwinkleSize * 1.1, 0.0, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D uMap;
          uniform vec3 uColor;
          varying float vFade;
          void main() {
            float mask = texture2D(uMap, gl_PointCoord).a;
            float a = mask * vFade;
            if (a < 0.01) discard;
            gl_FragColor = vec4(uColor * a, a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const twinkles = new THREE.Points(twinkleGeo, twinkleMat);
      twinkles.frustumCulled = false;
      twinkles.renderOrder = 4;
      group.add(twinkles);

      this.sparkView = {
        mesh,
        halo,
        haloAttribute,
        haloPositions,
        haloIndexById,
        instances,
        twinklePositions,
        twinkleIndexById,
        twinkleSizes,
        twinkleAttribute,
        twinkleSizeAttribute,
      };
    } else {
      this.sparkView = null;
    }

    // ---- shadow creatures ----
    const minEnemyIsland = this.endless ? Math.max(0, this.currentIsland - 8) : 0;
    for (const enemy of world.enemies) {
      if (!enemy.alive || enemy.island < minEnemyIsland) continue;
      const viewGroup = new THREE.Group();
      viewGroup.add(new THREE.Mesh(this.enemyKit.bodyGeo, this.enemyKit.bodyMat));

      const hornL = new THREE.Mesh(this.enemyKit.hornGeo, this.enemyKit.hornMat);
      hornL.position.set(-0.22, 0.42, 0);
      hornL.rotation.z = 0.3;
      viewGroup.add(hornL);

      const hornR = new THREE.Mesh(this.enemyKit.hornGeo, this.enemyKit.hornMat);
      hornR.position.set(0.22, 0.42, 0);
      hornR.rotation.z = -0.3;
      viewGroup.add(hornR);

      // Eyes and pupils are pre-merged pairs baked at their final offsets.
      viewGroup.add(new THREE.Mesh(this.enemyKit.eyeGeo, this.enemyKit.eyeMat));
      viewGroup.add(new THREE.Mesh(this.enemyKit.pupilGeo, this.enemyKit.pupilMat));

      viewGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.castShadow = true;
      });
      this.enemyGroup.add(viewGroup);
      this.enemyViews.push({ data: enemy, group: viewGroup });
    }

    if (!this.endless) {
      const last = world.islands[world.islands.length - 1];
      if (last) this.createBeacon(last);
    }

    this.courseView = buildCourseScenery(world, theme, this.glowTexture, this.coursePlatforms);
    if (this.courseView) group.add(this.courseView.group);
    this.updateSparkVisuals(this.animTime);
    this.updateEnemyVisuals(this.elapsed);
  }

  private clearWorldObjects(): void {
    if (this.worldGroup) {
      this.scene.remove(this.worldGroup);
      disposeObject3D(this.worldGroup);
      this.worldGroup = null;
    }
    this.sparkView = null;
    this.courseView = null;

    for (const child of [...this.enemyGroup.children]) {
      this.enemyGroup.remove(child);
    }
    this.enemyViews = [];

    if (this.beacon) {
      this.scene.remove(this.beacon.group);
      disposeObject3D(this.beacon.group);
      this.beacon = null;
    }
  }

  private createBeacon(isl: Island): void {
    const theme = this.theme;
    const group = new THREE.Group();
    group.position.set(isl.x, isl.y, isl.z);

    const beaconStone = getSurface("rock");
    const baseMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(theme.beaconBase),
      map: repeatTexture(beaconStone.map, 2, 2),
      normalMap: repeatTexture(beaconStone.normalMap, 2, 2),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.58,
      metalness: 0.18,
      flatShading: true,
    });
    const base = new THREE.Mesh(beaconPlinthGeometry(), baseMat);
    base.position.y = 0.16;
    group.add(base);

    const ringMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(theme.beaconBase),
      emissive: new THREE.Color(theme.beaconBeam),
      emissiveIntensity: 0.9,
      roughness: 0.35,
      metalness: 0.2,
      flatShading: true,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.07, 8, 24), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.37;
    group.add(ring);

    const coreMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(theme.beaconCore),
      emissive: new THREE.Color(theme.beaconBeam),
      emissiveIntensity: 1.8,
      roughness: 0.18,
      metalness: 0.1,
      flatShading: true,
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), coreMat);
    core.scale.set(0.8, 1.25, 0.8);
    core.position.y = 1.9;
    group.add(core);

    const beamMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(theme.beaconBeam),
      transparent: true,
      opacity: 0.15,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    beamMat.toneMapped = false;
    beamMat.fog = false;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 1.0, 18, 12, 1, true), beamMat);
    beam.position.set(0, isl.landmark === "lighthouse" ? 14.7 : 9.2, isl.landmark === "lighthouse" ? -3.42 : 0);
    beam.renderOrder = 1;
    group.add(beam);

    const haloMat = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: new THREE.Color(theme.beaconBeam),
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    haloMat.toneMapped = false;
    haloMat.fog = false;
    const halo = new THREE.Sprite(haloMat);
    halo.position.y = 1.9;
    halo.scale.setScalar(5.5);
    halo.renderOrder = 2;
    group.add(halo);

    // Three gem shards circle the core so the goal marker reads from any angle.
    const orbit = new THREE.Group();
    orbit.position.y = 1.9;
    const shardGeo = new THREE.OctahedronGeometry(0.1, 0);
    const shardMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(theme.beaconCore),
      emissive: new THREE.Color(theme.beaconBeam),
      emissiveIntensity: 1.5,
      roughness: 0.25,
      metalness: 0.1,
      flatShading: true,
    });
    for (let i = 0; i < 3; i += 1) {
      const shard = new THREE.Mesh(shardGeo, shardMat);
      const angle = (i / 3) * TAU;
      shard.position.set(Math.cos(angle) * 0.95, Math.sin(angle * 2) * 0.2, Math.sin(angle) * 0.95);
      shard.scale.set(0.7, 1.5, 0.7);
      shard.rotation.y = angle;
      shard.castShadow = true;
      orbit.add(shard);
    }
    group.add(orbit);

    const beaconLight = new THREE.PointLight(new THREE.Color(theme.beaconBeam), 26, 15, 2);
    beaconLight.position.y = 2.2;
    group.add(beaconLight);
    base.castShadow = true;
    base.receiveShadow = true;
    core.castShadow = true;

    this.scene.add(group);
    this.beacon = { group, core, ring, beamMat, halo, orbit };
  }

  private hideSpark(id: number): void {
    const sv = this.sparkView;
    if (!sv) return;

    const inst = sv.instances.find((it) => it.data.id === id);
    if (inst) {
      sv.mesh.setMatrixAt(inst.index, this.zeroMatrix);
      sv.mesh.instanceMatrix.needsUpdate = true;
    }

    const haloIndex = sv.haloIndexById.get(id);
    if (haloIndex !== undefined) {
      sv.haloPositions[haloIndex * 3] = 0;
      sv.haloPositions[haloIndex * 3 + 1] = -1000;
      sv.haloPositions[haloIndex * 3 + 2] = 0;
      sv.haloAttribute.needsUpdate = true;
    }
    if (sv.twinklePositions && sv.twinkleIndexById) {
      const ti = sv.twinkleIndexById.get(id);
      if (ti !== undefined) {
        sv.twinklePositions[ti * 3 + 1] = -1000;
        if (sv.twinkleAttribute) sv.twinkleAttribute.needsUpdate = true;
      }
    }
  }

  private updateSparkVisuals(t: number): void {
    const sv = this.sparkView;
    if (!sv) return;

    const dummy = this.tempObject;
    for (const inst of sv.instances) {
      const s = inst.data;
      if (s.taken) continue;
      const floatY = s.y + Math.sin(t * 2 + s.phase) * 0.085;
      dummy.position.set(s.x, floatY, s.z);
      dummy.rotation.set(0.2, t * 1.8 + s.phase, 0);
      dummy.scale.setScalar(0.27 * (0.94 + 0.07 * Math.sin(t * 3.1 + s.phase)));
      dummy.updateMatrix();
      sv.mesh.setMatrixAt(inst.index, dummy.matrix);

      // The halo shares the instance index, so the glow tracks magnetised sparks.
      const hi = inst.index;
      sv.haloPositions[hi * 3] = s.x;
      sv.haloPositions[hi * 3 + 1] = floatY + 0.03;
      sv.haloPositions[hi * 3 + 2] = s.z;

      // Cross-shaped twinkles ride just above each spark, flickering out of phase.
      if (sv.twinklePositions && sv.twinkleIndexById) {
        const ti = sv.twinkleIndexById.get(s.id);
        if (ti !== undefined) {
          const flicker = 0.5 + 0.5 * Math.sin(t * 4.6 + s.phase * 2.3);
          sv.twinklePositions[ti * 3] = s.x + Math.sin(s.phase * 3.1) * 0.11;
          sv.twinklePositions[ti * 3 + 1] = floatY + 0.16 + flicker * 0.06;
          sv.twinklePositions[ti * 3 + 2] = s.z + Math.cos(s.phase * 1.7) * 0.09;
          if (sv.twinkleSizes) sv.twinkleSizes[ti] = 0.5 + flicker * 0.75;
        }
      }
    }
    sv.mesh.instanceMatrix.needsUpdate = true;
    sv.haloAttribute.needsUpdate = true;
    if (sv.twinkleAttribute) sv.twinkleAttribute.needsUpdate = true;
    if (sv.twinkleSizeAttribute) sv.twinkleSizeAttribute.needsUpdate = true;
  }

  private updateEnemyVisuals(t: number): void {
    const world = this.world;
    if (!world) return;

    for (const view of this.enemyViews) {
      const enemy = view.data;
      const isl = world.islands[enemy.island];
      if (!enemy.alive || !isl) {
        view.group.visible = false;
        continue;
      }
      const angle = enemy.phase + t * enemy.speed;
      const ex = enemy.cx + Math.cos(angle) * enemy.radius;
      const ez = enemy.cz + Math.sin(angle) * enemy.radius * 0.72;
      view.group.visible = true;
      view.group.position.set(
        ex,
        isl.y + 0.58 + Math.sin(t * 3.1 + enemy.phase) * 0.055,
        ez,
      );
      view.group.rotation.y = Math.atan2(-(this.pos.x - ex), -(this.pos.z - ez));
      const squash = 1 + Math.sin(t * 4 + enemy.phase) * 0.045;
      view.group.scale.set(1 / squash, squash, 1 / squash);
    }
  }

  private updateBeacon(dt: number): void {
    const beacon = this.beacon;
    if (!beacon) return;
    const t = this.animTime;
    beacon.core.rotation.y += dt * 1.4;
    beacon.core.rotation.x = Math.sin(t * 0.7) * 0.12;
    beacon.core.position.y = 1.9 + Math.sin(t * 1.7) * 0.13;
    beacon.ring.rotation.z += dt * 0.6;
    beacon.ring.scale.setScalar(1 + Math.sin(t * 2.2) * 0.045);
    beacon.orbit.rotation.y -= dt * 0.75;
    beacon.orbit.rotation.x = Math.sin(t * 0.6) * 0.14;
    beacon.orbit.position.y = 1.9 + Math.sin(t * 1.7) * 0.13;
    beacon.halo.scale.setScalar(5.5 + Math.sin(t * 2.4) * 0.55);
    const haloMat = beacon.halo.material as THREE.SpriteMaterial;
    haloMat.opacity = 0.74 + 0.16 * Math.sin(t * 2.7);
    beacon.beamMat.opacity = 0.13 + 0.05 * Math.sin(t * 1.9);
  }

  // ------------------------------------------------------- rendering pipeline

  private initPostProcessing(): void {
    try {
      const target = new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.HalfFloatType,
        samples: this.isMobile ? 0 : 4,
      });
      const composer = new EffectComposer(this.renderer, target);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.64, 0.55, 0.78);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      // Grade runs in display space, so it follows tone mapping and sRGB encoding.
      const grade = new ShaderPass(GRADE_SHADER);
      grade.material.depthTest = false;
      grade.material.depthWrite = false;
      composer.addPass(grade);
      this.composer = composer;
      this.bloomPass = bloom;
      this.gradePass = grade;
    } catch (error) {
      console.warn("[Lumi] Post-processing unavailable, using direct rendering.", error);
      this.composer = null;
      this.bloomPass = null;
      this.gradePass = null;
    }
  }

  private setQuality(level: number): void {
    this.quality = Math.max(0, Math.min(2, Math.floor(level)));
    const shadows = this.quality > 0;
    if (this.dirLight.castShadow !== shadows) this.dirLight.castShadow = shadows;

    const size = this.quality === 2 ? 2048 : 1024;
    if (this.dirLight.shadow.mapSize.x !== size) {
      this.dirLight.shadow.mapSize.set(size, size);
      this.dirLight.shadow.map?.dispose();
      this.dirLight.shadow.map = null;
    }
  }

  /** The sun's shadow frustum and Lumi's personal light follow the hero. */
  private updateLightRig(): void {
    const size = this.dirLight.shadow.mapSize.x || 1024;
    const texel = 30 / size;
    const tx = Math.round(this.pos.x / texel) * texel;
    const ty = Math.round(this.pos.y / texel) * texel;
    const tz = Math.round((this.pos.z - 2.5) / texel) * texel;
    const d = this.lightDirVec;
    this.dirLight.target.position.set(tx, ty, tz);
    this.dirLight.position.set(tx + d.x * 36, ty + d.y * 36, tz + d.z * 36);
    this.dirLight.target.updateMatrixWorld();
    this.playerLight.position.set(this.pos.x, this.pos.y + 1.05, this.pos.z + 0.2);
  }

  /** Theme-coloured PMREM environment for PBR reflections on crystals, metal and the beacon. */
  private getEnvironment(theme: Theme): THREE.Texture | null {
    const cached = this.envMaps.get(theme.key);
    if (cached) return cached;
    try {
      if (!this.pmrem) this.pmrem = new THREE.PMREMGenerator(this.renderer);
      const canvas = document.createElement("canvas");
      // 512×256 keeps the sun disc and horizon bounce crisp on close metal
      // (lighthouse bands, beacon ring) after PMREM prefiltering.
      canvas.width = 512;
      canvas.height = 256;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      const gradient = ctx.createLinearGradient(0, 0, 0, 256);
      gradient.addColorStop(0, theme.skyTop);
      gradient.addColorStop(0.5, theme.skyMid);
      gradient.addColorStop(0.82, theme.skyBottom);
      gradient.addColorStop(1, theme.fog);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 512, 256);
      // Warm glow where the key light lives.
      const glow = ctx.createRadialGradient(356, 80, 0, 356, 80, 116);
      glow.addColorStop(0, "rgba(255,242,214,0.95)");
      glow.addColorStop(0.35, "rgba(255,214,160,0.45)");
      glow.addColorStop(1, "rgba(255,214,160,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 512, 256);
      // Cool bounce along the horizon keeps shaded sides alive.
      const bounce = ctx.createLinearGradient(0, 148, 0, 256);
      bounce.addColorStop(0, "rgba(255,255,255,0)");
      bounce.addColorStop(0.55, `rgba(${theme.key === "night" ? "120,150,255" : "255,196,150"},0.28)`);
      bounce.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = bounce;
      ctx.fillRect(0, 0, 512, 256);
      const equirect = new THREE.CanvasTexture(canvas);
      equirect.mapping = THREE.EquirectangularReflectionMapping;
      equirect.colorSpace = THREE.SRGBColorSpace;
      const target = this.pmrem.fromEquirectangular(equirect);
      equirect.dispose();
      this.envMaps.set(theme.key, target.texture);
      return target.texture;
    } catch (error) {
      console.warn("[Lumi] Environment map unavailable.", error);
      return null;
    }
  }

  private initRings(): void {
    const geo = new THREE.RingGeometry(0.8, 1, 48, 1);
    geo.rotateX(-Math.PI / 2);
    this.ringGeo = geo;
    for (let i = 0; i < RING_COUNT; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      mat.toneMapped = false;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 5;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.rings.push({ mesh, mat, life: 0, max: 1, size: 1 });
    }
  }

  private spawnRing(x: number, y: number, z: number, color: string, size: number, life: number): void {
    if (this.rings.length === 0) return;
    const ring = this.rings[this.ringCursor % this.rings.length] as RingFx;
    this.ringCursor += 1;
    ring.mesh.position.set(x, y, z);
    ring.mesh.scale.setScalar(0.1);
    ring.mat.color.set(color).multiplyScalar(1.5);
    ring.mat.opacity = 0.95;
    ring.life = life;
    ring.max = life;
    ring.size = size;
    ring.mesh.visible = true;
  }

  private updateRings(dt: number): void {
    for (const ring of this.rings) {
      if (ring.life <= 0) continue;
      ring.life -= dt;
      if (ring.life <= 0) {
        ring.mesh.visible = false;
        continue;
      }
      const k = 1 - ring.life / ring.max;
      const ease = 1 - Math.pow(1 - k, 3);
      ring.mesh.scale.setScalar(0.12 + ring.size * ease);
      ring.mat.opacity = Math.pow(1 - k, 1.6) * 0.95;
    }
  }

  // ------------------------------------------------------------- player rig

  private createPlayerRig(): PlayerRig {
    const root = new THREE.Group();
    const visual = new THREE.Group();
    root.add(visual);

    const orange = new THREE.MeshStandardMaterial({
      color: 0xff8f45,
      roughness: 0.56,
      metalness: 0,
      emissive: 0x2b1207,
      emissiveIntensity: 0.32,
      flatShading: true,
    });
    const cream = new THREE.MeshStandardMaterial({
      color: 0xffe3c1,
      roughness: 0.62,
      metalness: 0,
      emissive: 0x2a1a0a,
      emissiveIntensity: 0.18,
      flatShading: true,
    });
    const paw = new THREE.MeshStandardMaterial({
      color: 0x7c3c3a,
      roughness: 0.6,
      flatShading: true,
    });
    const scarf = new THREE.MeshStandardMaterial({
      color: 0x59e2ca,
      roughness: 0.36,
      metalness: 0.05,
      emissive: 0x0b4a44,
      emissiveIntensity: 0.75,
      flatShading: true,
    });
    const gold = new THREE.MeshStandardMaterial({
      color: 0xffe27a,
      emissive: 0xffab1f,
      emissiveIntensity: 1.4,
      roughness: 0.25,
      flatShading: true,
    });
    const eyeDark = new THREE.MeshStandardMaterial({
      color: 0x27152f,
      roughness: 0.25,
      flatShading: false,
    });
    const white = new THREE.MeshBasicMaterial({ color: 0xfffaf0 });
    const pink = new THREE.MeshBasicMaterial({
      color: 0xff86a8,
      transparent: true,
      opacity: 0.62,
    });
    const innerEar = new THREE.MeshBasicMaterial({
      color: 0xff9ab4,
      transparent: true,
      opacity: 0.8,
    });

    // Rebuilt from scratch: a denser sphere for every mass that meets the eye,
    // capsule limbs instead of stacked balls, sculpted brows and a cream toe cap
    // per foot. Shared geometries keep the rig to a handful of buffers.
    const sphere = new THREE.SphereGeometry(1, 20, 14);
    const detail = new THREE.SphereGeometry(1, 12, 9);
    const cone = new THREE.ConeGeometry(1, 1, 8, 2);
    const torus = new THREE.TorusGeometry(1, 0.24, 10, 24);
    const octa = new THREE.OctahedronGeometry(1, 0);
    const box = new THREE.BoxGeometry(1, 1, 1);
    const limb = new THREE.CapsuleGeometry(1, 1, 4, 10);

    const part = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
      rx = 0,
      ry = 0,
      rz = 0,
    ): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.rotation.set(rx, ry, rz);
      return m;
    };

    // Torso: a rounder chest with the cream belly tucked slightly forward.
    visual.add(part(sphere, orange, 0, 0.62, 0, 0.37, 0.4, 0.34));
    visual.add(part(sphere, cream, 0, 0.58, -0.17, 0.22, 0.26, 0.13));

    // Arms: one capsule per arm reads as a real limb through the run cycle.
    const armL = new THREE.Group();
    armL.position.set(-0.33, 0.78, 0);
    visual.add(armL);
    armL.add(part(limb, orange, -0.075, -0.13, -0.02, 0.085, 0.1, 0.085, 0, 0, -0.12));
    armL.add(part(detail, cream, -0.1, -0.23, -0.07, 0.082, 0.085, 0.082));

    const armR = new THREE.Group();
    armR.position.set(0.33, 0.78, 0);
    visual.add(armR);
    armR.add(part(limb, orange, 0.075, -0.13, -0.02, 0.085, 0.1, 0.085, 0, 0, 0.12));
    armR.add(part(detail, cream, 0.1, -0.23, -0.07, 0.082, 0.085, 0.082));

    // Paws with a cream toe cap so the feet read against dark soil.
    const footL = new THREE.Group();
    footL.position.set(-0.17, 0.13, 0.02);
    visual.add(footL);
    footL.add(part(detail, paw, 0, -0.03, -0.08, 0.13, 0.085, 0.2));
    footL.add(part(detail, cream, 0, -0.045, -0.185, 0.1, 0.06, 0.08));

    const footR = new THREE.Group();
    footR.position.set(0.17, 0.13, 0.02);
    visual.add(footR);
    footR.add(part(detail, paw, 0, -0.03, -0.08, 0.13, 0.085, 0.2));
    footR.add(part(detail, cream, 0, -0.045, -0.185, 0.1, 0.06, 0.08));

    // Head: denser sphere, proud muzzle, brows for expression, jewel forehead.
    const head = new THREE.Group();
    head.position.set(0, 1.06, -0.02);
    visual.add(head);
    head.add(part(sphere, orange, 0, 0, 0, 0.39, 0.36, 0.36));
    head.add(part(sphere, cream, 0, -0.1, -0.29, 0.17, 0.135, 0.14));
    head.add(part(detail, eyeDark, 0, -0.07, -0.43, 0.05, 0.04, 0.042));

    for (const side of [-1, 1]) {
      head.add(part(detail, eyeDark, side * 0.155, 0.055, -0.335, 0.06, 0.075, 0.035));
      head.add(part(detail, white, side * 0.155 + 0.018, 0.083, -0.366, 0.018, 0.018, 0.012));
      head.add(part(detail, pink, side * 0.255, -0.1, -0.235, 0.075, 0.042, 0.03));
      // Slanted brows sit just above the eyes for a determined look.
      head.add(part(box, eyeDark, side * 0.155, 0.16, -0.315, 0.11, 0.024, 0.03, 0.12, 0, -side * 0.3));
    }

    const ears: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      const ear = part(cone, orange, side * 0.21, 0.45, 0.02, 0.145, 0.4, 0.13);
      head.add(ear);
      ears.push(ear);
      // Inner ear rides inside the outer ear so it follows the ear animation.
      // Offsets are in the ear's local (non-uniformly scaled) space: the patch
      // lands 0.065 toward the face and keeps the original 0.075 × 0.24 size.
      ear.add(part(cone, innerEar, 0, 0.0125, -0.5, 0.52, 0.6, 0.35, -0.1, 0, 0));
    }

    head.add(part(octa, gold, 0, 0.2, -0.34, 0.05, 0.07, 0.035));

    // Scarf: a thicker knit ring plus the two flowing tails.
    visual.add(part(torus, scarf, 0, 0.84, 0, 0.26, 0.26, 0.26, Math.PI / 2, 0, 0));

    const scarfTail = new THREE.Group();
    scarfTail.position.set(0.2, 0.84, 0.14);
    visual.add(scarfTail);
    scarfTail.add(part(box, scarf, 0.05, -0.18, 0.07, 0.13, 0.36, 0.045, 0.1, 0, 0.2));
    scarfTail.add(part(box, scarf, 0.11, -0.38, 0.14, 0.09, 0.24, 0.04, 0.25, 0, 0.35));

    // Tail: three swelling segments that taper into the guarded flame.
    const tail = new THREE.Group();
    tail.position.set(0, 0.68, 0.25);
    visual.add(tail);
    tail.add(part(sphere, orange, 0, 0.04, 0.16, 0.17, 0.19, 0.2));
    tail.add(part(sphere, orange, 0, 0.27, 0.33, 0.19, 0.22, 0.2));
    tail.add(part(sphere, gold, 0, 0.5, 0.44, 0.13, 0.16, 0.14));

    // The spark Lumi guards: a living flame on the tip of his tail.
    const flameMat = new THREE.SpriteMaterial({
      map: this.glowTexture,
      color: 0xffc46b,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flame = new THREE.Sprite(flameMat);
    flame.position.set(0, 0.56, 0.47);
    flame.scale.setScalar(0.6);
    tail.add(flame);

    return {
      flame,
      root,
      visual,
      head,
      tail,
      scarfTail,
      earL: ears[0] as THREE.Mesh,
      earR: ears[1] as THREE.Mesh,
      armL,
      armR,
      footL,
      footR,
    };
  }

  private createEnemyKit(): EnemyKit {
    return {
      // Rebuilt: lumpy back + merged back spikes for one draw call, and both
      // eyes / both pupils merged into a single geometry each (models.ts).
      bodyGeo: enemyBodyGeometry(),
      hornGeo: new THREE.ConeGeometry(0.11, 0.32, 6, 1),
      eyeGeo: enemyEyeGeometry(),
      pupilGeo: enemyPupilGeometry(),
      bodyMat: new THREE.MeshStandardMaterial({
        color: 0x2a1440,
        emissive: 0x6a2bb0,
        emissiveIntensity: 0.6,
        roughness: 0.48,
        metalness: 0.05,
        flatShading: true,
      }),
      hornMat: new THREE.MeshStandardMaterial({
        color: 0x3a2156,
        emissive: 0x8f52e0,
        emissiveIntensity: 0.45,
        roughness: 0.5,
        flatShading: true,
      }),
      eyeMat: new THREE.MeshBasicMaterial({ color: 0xfff6d5 }),
      pupilMat: new THREE.MeshBasicMaterial({ color: 0x1c0e2a }),
    };
  }

  // ---------------------------------------------------------------- particles

  private initParticles(): void {
    this.particles = [];
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      this.particles.push({
        active: false,
        x: 0,
        y: -1000,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        gravity: 0,
        r: 0,
        g: 0,
        b: 0,
      });
    }

    this.particlePositions = new Float32Array(MAX_PARTICLES * 3);
    this.particleColors = new Float32Array(MAX_PARTICLES * 3);
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      this.particlePositions[i * 3 + 1] = -1000;
    }

    const geometry = new THREE.BufferGeometry();
    const positionAttribute = new THREE.BufferAttribute(this.particlePositions, 3);
    positionAttribute.setUsage(THREE.DynamicDrawUsage);
    const colorAttribute = new THREE.BufferAttribute(this.particleColors, 3);
    colorAttribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", positionAttribute);
    geometry.setAttribute("color", colorAttribute);

    const material = new THREE.PointsMaterial({
      size: 0.3,
      map: this.sparkTexture,
      transparent: true,
      opacity: 0.95,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    material.toneMapped = false;
    material.fog = false;

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 6;

    this.particleGeometry = geometry;
    this.particlePoints = points;
    this.scene.add(points);
  }

  private resetTransientEffects(): void {
    for (const ring of this.rings) {
      ring.life = 0;
      ring.mesh.visible = false;
    }
    for (let i = 0; i < this.particles.length; i += 1) {
      this.particles[i].active = false;
      this.particlePositions[i * 3 + 1] = -1000;
    }
    this.particleGeometry.getAttribute("position").needsUpdate = true;
    for (const ghost of this.ghosts) {
      ghost.mat.opacity = 0;
      ghost.group.visible = false;
    }
    this.scheduled.length = 0;
    this.fxFlash = 0;
    this.fxRadial = 0;
  }

  /** Screen flash for events: keeps the strongest pending tint and amount. */
  private flash(color: string, amount: number): void {
    this.fxFlashColor.set(color);
    this.fxFlash = Math.max(this.fxFlash, amount);
  }

  /** Queue a closure against the animation clock (used by the win fireworks). */
  private schedule(delay: number, run: () => void): void {
    this.scheduled.push({ at: this.animTime + delay, run });
  }

  /** Fade the dash afterimage pool; called once per frame from the loop. */
  private updateGhosts(dt: number): void {
    for (const ghost of this.ghosts) {
      if (ghost.mat.opacity <= 0) {
        if (ghost.group.visible) ghost.group.visible = false;
        continue;
      }
      ghost.mat.opacity = Math.max(0, ghost.mat.opacity - dt * 3.4);
    }
  }

  /** Drop a fresh afterimage at Lumi's current pose (dash only). */
  private dropGhost(): void {
    const ghost = this.ghosts[this.ghostCursor % GHOST_COUNT];
    if (!ghost) return;
    this.ghostCursor += 1;
    ghost.group.position.set(this.pos.x, this.pos.y, this.pos.z);
    ghost.group.rotation.y = this.facing;
    ghost.group.visible = true;
    ghost.mat.opacity = 0.55;
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    color: string,
    speed: number,
    life: number,
    gravity: number,
  ): void {
    const c = new THREE.Color(color);
    const n = Math.max(1, Math.floor(count));

    for (let i = 0; i < n; i += 1) {
      const p = this.particles[this.particleCursor % MAX_PARTICLES];
      this.particleCursor += 1;
      if (!p) continue;

      const theta = Math.random() * TAU;
      const phi = Math.acos(2 * Math.random() - 1);
      const strength = speed * (0.42 + Math.random() * 0.85);
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.16;
      p.y = y + (Math.random() - 0.5) * 0.12;
      p.z = z + (Math.random() - 0.5) * 0.16;
      p.vx = Math.cos(theta) * Math.sin(phi) * strength;
      p.vz = Math.sin(theta) * Math.sin(phi) * strength;
      p.vy = Math.cos(phi) * strength * 0.8 + 0.35;
      p.life = life * (0.62 + Math.random() * 0.55);
      p.maxLife = p.life;
      p.gravity = gravity;
      p.r = c.r;
      p.g = c.g;
      p.b = c.b;
    }
  }

  private updateParticles(dt: number): void {
    const positionAttribute = this.particleGeometry.getAttribute("position") as THREE.BufferAttribute;
    const colorAttribute = this.particleGeometry.getAttribute("color") as THREE.BufferAttribute;

    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const p = this.particles[i];
      if (!p || !p.active) continue;

      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.particlePositions[i * 3 + 1] = -1000;
        this.particleColors[i * 3] = 0;
        this.particleColors[i * 3 + 1] = 0;
        this.particleColors[i * 3 + 2] = 0;
        continue;
      }

      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const k = p.life / p.maxLife;
      const fade = k * k;
      this.particlePositions[i * 3] = p.x;
      this.particlePositions[i * 3 + 1] = p.y;
      this.particlePositions[i * 3 + 2] = p.z;
      this.particleColors[i * 3] = p.r * fade;
      this.particleColors[i * 3 + 1] = p.g * fade;
      this.particleColors[i * 3 + 2] = p.b * fade;
    }

    positionAttribute.needsUpdate = true;
    colorAttribute.needsUpdate = true;
  }

  // ------------------------------------------------------------ player visuals

  private updatePlayerVisual(dt: number): void {
    const rig = this.rig;
    const t = this.animTime;
    const attract = this.state === "attract";

    this.playerRoot.position.set(this.pos.x, this.pos.y, this.pos.z);
    if (attract) this.facing = Math.PI + Math.sin(t * 0.6) * 0.18 + this.attractAngle;
    this.playerRoot.rotation.y = this.facing;

    const speed = Math.hypot(this.vel.x, this.vel.z);
    const running = this.grounded && speed > 0.6 && !attract;
    if (running) this.runPhase += speed * dt * 2.2;
    else this.runPhase = 0;

    // Kick-up: a soft cream sparkle every few strides keeps the ground alive
    // while running without flooding the particle pool.
    if (running && this.state === "playing") {
      this.runDustTimer -= dt;
      if (this.runDustTimer <= 0) {
        this.runDustTimer = 0.13;
        this.spawnBurst(this.pos.x, this.pos.y + 0.04, this.pos.z, 1, "#ffe9c0", 0.55, 0.3, -1.6);
      }
    } else {
      this.runDustTimer = 0;
    }

    const swing = running ? Math.sin(this.runPhase) : 0;
    const air = !this.grounded && this.state === "playing";

    let sx = 1;
    let sy = 1;
    let sz = 1;

    const landK = this.landTimer > 0 ? clamp(this.landTimer / 0.2, 0, 1) : 0;
    if (landK > 0) {
      const squash = landK * landK * 0.2;
      sy -= squash;
      sx += squash * 0.65;
      sz += squash * 0.65;
    }
    if (air) {
      const stretch = clamp(Math.abs(this.vel.y) * 0.012, 0, 0.1);
      sy += stretch;
      sx -= stretch * 0.45;
      sz -= stretch * 0.45;
    }
    if (this.dashTime > 0) {
      sy *= 0.9;
      sz *= 1.12;
      sx *= 0.95;
    }
    if (this.state === "won") sy += Math.max(0, Math.sin(t * 5.6)) * 0.045;

    rig.visual.scale.set(sx, sy, sz);
    rig.visual.position.y = running
      ? Math.abs(Math.sin(this.runPhase)) * 0.035
      : Math.sin(t * 2.1) * 0.018;

    rig.footL.position.set(
      -0.17,
      0.13 + (running ? Math.max(0, Math.sin(this.runPhase + Math.PI / 2)) * 0.055 : 0) + (air ? 0.04 : 0),
      0.02 + (running ? swing * 0.16 : 0) + (air ? 0.05 : 0),
    );
    rig.footR.position.set(
      0.17,
      0.13 + (running ? Math.max(0, Math.sin(this.runPhase + Math.PI * 1.5)) * 0.055 : 0) + (air ? 0.04 : 0),
      0.02 + (running ? -swing * 0.16 : 0) + (air ? 0.05 : 0),
    );
    rig.footL.rotation.x = running ? -swing * 0.5 : air ? -0.35 : 0;
    rig.footR.rotation.x = running ? swing * 0.5 : air ? -0.35 : 0;

    rig.armL.rotation.set(running ? swing * 0.95 : air ? -0.9 : Math.sin(t * 2.1) * 0.05, 0, 0.18 + (air ? 0.35 : 0));
    rig.armR.rotation.set(running ? -swing * 0.95 : air ? -0.9 : -Math.sin(t * 2.1) * 0.05, 0, -0.18 - (air ? 0.35 : 0));

    rig.head.rotation.y = attract
      ? Math.sin(t * 0.55) * 0.24
      : running
        ? Math.sin(this.runPhase * 0.5) * 0.05
        : Math.sin(t * 1.3) * 0.08;
    rig.head.rotation.x = clamp(-this.vel.y * 0.012, -0.1, 0.12);
    rig.head.position.y = 1.06 + (running ? Math.abs(Math.sin(this.runPhase * 2)) * 0.015 : 0) + Math.sin(t * 2.1) * 0.008;

    rig.tail.rotation.y = Math.sin(t * 2.6 + this.runPhase * 0.4) * 0.32;
    rig.tail.rotation.x = 0.06 + Math.sin(t * 2.0) * 0.06 + clamp(this.vel.y * 0.02, -0.12, 0.12);

    rig.earL.rotation.z = 0.28 + Math.sin(t * 3.1 + 0.4) * 0.035;
    rig.earR.rotation.z = -0.28 - Math.sin(t * 3.1) * 0.035;

    rig.scarfTail.rotation.x =
      0.42 +
      Math.sin(t * 4.6 + this.runPhase * 0.8) * 0.1 +
      (running ? 0.26 : 0) +
      clamp(-this.vel.y * 0.025, -0.12, 0.2);
    rig.scarfTail.rotation.z = Math.sin(t * 3.8) * 0.12;

    const flicker = 0.56 + Math.sin(t * 13.1) * 0.05 + Math.sin(t * 7.3 + 1.2) * 0.04;
    rig.flame.scale.setScalar(this.dashTime > 0 ? flicker * 1.5 : flicker);
    this.playerLight.intensity =
      (this.theme.key === "night" ? 7.5 : 5.5) * (0.9 + Math.sin(t * 9.7) * 0.06 + Math.sin(t * 5.1) * 0.04);

    const blinking = this.state === "playing" && this.invuln > 0;
    rig.visual.visible = !blinking || Math.floor(t * 24) % 2 === 0;
  }

  private updateShadow(): void {
    const world = this.world;
    if (!world) {
      this.shadow.visible = false;
      return;
    }

    let best: Island | null = null;
    for (const isl of world.islands) {
      if (isl.y > this.pos.y + 0.3) continue;
      if (this.coursePlatforms.get(isl.index)?.solid === false) continue;
      if (isOnIsland(isl, this.pos.x, this.pos.z, 0.12) && (!best || isl.y > best.y)) best = isl;
    }

    if (!best) {
      this.shadow.visible = false;
      return;
    }

    const height = Math.max(0, this.pos.y - best.y);
    const scale = clamp(1 - height * 0.09, 0.3, 1);
    this.shadow.visible = true;
    this.shadow.position.set(this.pos.x, best.y + 0.03, this.pos.z);
    this.shadow.scale.set(scale, scale, scale);
    // With the radial glow map the core needs a little more density than the
    // old flat disc to read at the same strength as height grows.
    this.shadowMat.opacity = clamp(0.34 - height * 0.04, 0.05, 0.34);
  }

  // ------------------------------------------------------------------- camera

  private updateCamera(dt: number): void {
    if (this.cameraMode === "attract") {
      this.attractAngle = 0.32 + Math.sin(this.animTime * 0.26) * 0.16;
      const wide = this.camera.aspect > 1.12;
      const tx = this.pos.x - (wide ? 1.85 : 0.1);
      const ty = this.pos.y + (wide ? 1.36 : 1.75);
      const tz = this.pos.z - 1.25;
      const radius = wide ? 8.4 : 9.65;
      const dx = this.pos.x + Math.sin(this.attractAngle) * radius;
      const dy = ty + 3.15;
      const dz = tz + Math.cos(this.attractAngle) * radius;
      const k = this.camSnap ? 1 : 1 - Math.exp(-2.6 * dt);
      this.camSnap = false;
      this.camera.position.x += (dx - this.camera.position.x) * k;
      this.camera.position.y += (dy - this.camera.position.y) * k;
      this.camera.position.z += (dz - this.camera.position.z) * k;
      this.camLook.x += (tx - this.camLook.x) * k;
      this.camLook.y += (ty - this.camLook.y) * k;
      this.camLook.z += (tz - this.camLook.z) * k;
      this.camera.lookAt(this.camLook);
      const fov = damp(this.camera.fov, 48, 3, dt);
      if (Math.abs(fov - this.camera.fov) > 0.01) {
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    const world = this.world;
    const portrait = this.camera.aspect < 0.88;
    const ahead = world?.course?.edges.find((edge) => edge.from === this.currentIsland);
    const to = ahead ? world?.islands[ahead.to] : null;
    const fork = ahead && !ahead.side ? world?.course?.edges.find((edge) => edge.from === ahead.from && edge.side) : null;
    const alternate = fork ? world?.islands[fork.to] : null;
    const framingX = to && alternate ? (to.x + alternate.x) * 0.5 : to?.x;
    const leadX = framingX === undefined ? 0 : clamp((framingX - this.pos.x) * (fork ? 0.52 : 0.25), -2, 2);
    const leadY = to ? clamp((to.y - this.pos.y) * 0.19, -0.45, 0.75) : 0;
    const lookX = this.pos.x + leadX;
    const lookY = this.pos.y + 1.0 + leadY;
    const lookZ = this.pos.z - (world?.course ? 3.1 : 2.1);
    const targetX = this.pos.x + this.vel.x * 0.12 + leadX * 0.29;
    const targetY = this.pos.y + (portrait ? 6.5 : 5.35) + (portrait && fork ? 0.6 : 0);
    const targetZ = this.pos.z + (portrait ? 10.3 : 8.9) + (portrait && fork ? 2 : 0);

    if (this.camSnap) {
      this.camera.position.set(targetX, targetY, targetZ);
      this.camLook.set(lookX, lookY, lookZ);
      this.camSnap = false;
    } else {
      this.camera.position.x = damp(this.camera.position.x, targetX, 6.5, dt);
      this.camera.position.y = damp(this.camera.position.y, targetY, 4.6, dt);
      this.camera.position.z = damp(this.camera.position.z, targetZ, 7.5, dt);
      this.camLook.x = damp(this.camLook.x, lookX, 8, dt);
      this.camLook.y = damp(this.camLook.y, lookY, 7.5, dt);
      this.camLook.z = damp(this.camLook.z, lookZ, 9, dt);
    }

    if (this.camShake > 0.001) {
      const s = this.camShake;
      this.camera.position.x += (Math.random() * 2 - 1) * s * 0.5;
      this.camera.position.y += (Math.random() * 2 - 1) * s * 0.42;
      this.camera.position.z += (Math.random() * 2 - 1) * s * 0.3;
      this.camLook.x += (Math.random() * 2 - 1) * s * 0.18;
      this.camLook.y += (Math.random() * 2 - 1) * s * 0.16;
      this.camShake = Math.max(0, this.camShake - dt * 1.9);
    }

    this.camera.lookAt(this.camLook);
    this.camTilt = damp(this.camTilt, clamp(-this.vel.x * 0.0072, -0.045, 0.045), 4.5, dt);
    this.camera.rotateZ(this.camTilt);

    const wantedFov = (portrait ? (fork ? 64 : 61) : 55) + (this.dashTime > 0 ? 7 : 0);
    const fov = damp(this.camera.fov, wantedFov, 6, dt);
    if (Math.abs(fov - this.camera.fov) > 0.02) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

}

function turnTowards(current: number, target: number, factor: number): number {
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + diff * factor;
}
