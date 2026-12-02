import * as THREE from "three";
import { CARD_DEFS } from "../cards";
import type { CardDef, CardId, GameView, HeroId, UiMode, VisualEvent } from "../types";

export interface ProjectedSeat {
  seatIndex: number;
  x: number;
  y: number;
  slotX: number;
  slotY: number;
  visible: boolean;
}

interface SeatRig {
  visualIndex: number; // 0 = front (human), 1..5 clockwise
  angle: number;
  root: THREE.Group;
  koalaGroup: THREE.Group;
  headGroup: THREE.Group;
  defaultAccessoryGroup: THREE.Group;
  heroHeadGroup: THREE.Group;
  heroBodyGroup: THREE.Group;
  currentHeroId: HeroId | null;
  leftPaw: THREE.Group;
  rightPaw: THREE.Group;
  miniHandGroup: THREE.Group;
  eyelids: THREE.Mesh[];
  ears: THREE.Group[];
  blinkTimer: number;
  slotGroup: THREE.Group;
  slotCardMesh: THREE.Mesh;
  slotFrameMat: THREE.MeshStandardMaterial;
  slotGlowMat: THREE.MeshBasicMaterial;
  turnRing: THREE.Mesh;
  turnRingMat: THREE.MeshBasicMaterial;
  selectRing: THREE.Mesh;
  selectRingMat: THREE.MeshBasicMaterial;
  thinkGroup: THREE.Group;
  thinkDots: THREE.Mesh[];
  muteRing: THREE.Mesh;
  baseY: number;
  hitTimer: number;
  healTimer: number;
  celebrateTimer: number;
  flipTimer: number;
  destroyFlashTimer: number;
  currentSlotCardKey: string;
  currentHandCount: number;
}

interface FlyingCard {
  mesh: THREE.Mesh;
  start: THREE.Vector3;
  control: THREE.Vector3;
  end: THREE.Vector3;
  startRot: THREE.Euler;
  endRot: THREE.Euler;
  spinY: number;
  spinZ: number;
  elapsed: number;
  duration: number;
}

interface ConfettiPiece {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
}

const KOALA_ACCENTS = [
  0xff8a7a, // coral
  0x6dd5b0, // mint
  0xf7cf6d, // buttercup
  0xc0a6f0, // lavender
  0x7ac7ee, // sky
  0xffb085, // peach
];

const TABLE_RADIUS = 3.25;
const SEAT_RADIUS = 4.25;
const SLOT_RADIUS = 2.02;

export class CozyTableScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private rafId = 0;

  private hemiLight!: THREE.HemisphereLight;
  private dirLight!: THREE.DirectionalLight;
  private lampLight!: THREE.PointLight;
  private fillLight!: THREE.PointLight;
  private skyMat!: THREE.ShaderMaterial;
  private bambooStalks: { group: THREE.Group; phase: number; sway: number }[] = [];
  private lanternLights: THREE.PointLight[] = [];
  private lanternMats: THREE.MeshStandardMaterial[] = [];
  private bgDark = false;

  private seats: SeatRig[] = [];
  private deckGroup!: THREE.Group;
  private deckStackMesh!: THREE.Mesh;
  private discardMesh!: THREE.Mesh;
  private discardMat!: THREE.MeshStandardMaterial;
  private ambientParticles!: THREE.Points;
  private flyingCards: FlyingCard[] = [];
  private confetti: ConfettiPiece[] = [];

  private cardTextures = new Map<string, THREE.CanvasTexture>();
  private cardBackTexture: THREE.CanvasTexture;
  private furBumpTexture: THREE.CanvasTexture;
  private noseBumpTexture: THREE.CanvasTexture;
  private fabricBumpTexture: THREE.CanvasTexture;
  private irisTexture: THREE.CanvasTexture;

  private flyingCardGeo!: THREE.BoxGeometry;
  private flyingCardSideMat!: THREE.MeshStandardMaterial;
  private flyingCardBackMat!: THREE.MeshStandardMaterial;
  private miniCardGeo!: THREE.BoxGeometry;
  private miniCardMat!: THREE.MeshStandardMaterial;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private targetCamOffset = new THREE.Vector2(0, 0);
  private currentCamOffset = new THREE.Vector2(0, 0);

  private currentGame: GameView | null = null;
  private currentUiMode: UiMode = null;
  private thinkingSeat: number | null = null;
  private seatMapToVisual = new Map<number, number>();
  private visualToSeat = new Map<number, number>();

  private onSeatClickCb: (seatIndex: number) => void;
  private onProjectionsCb: (projections: ProjectedSeat[]) => void;

  constructor(
    container: HTMLElement,
    onSeatClick: (seatIndex: number) => void,
    onProjections: (projections: ProjectedSeat[]) => void
  ) {
    this.container = container;
    this.onSeatClickCb = onSeatClick;
    this.onProjectionsCb = onProjections;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf4efe1);
    this.scene.fog = new THREE.FogExp2(0xe9f0df, 0.017);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 80);
    // Close, clear view of the 3D table with breathing room at top for opposite player's badge
    this.camera.position.set(0, 7.1, 8.6);
    this.camera.lookAt(0, -0.35, 0.65);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.cardBackTexture = this.createCardBackTexture();
    this.furBumpTexture = this.createFurBumpTexture();
    this.noseBumpTexture = this.createNoseBumpTexture();
    this.fabricBumpTexture = this.createFabricBumpTexture();
    this.irisTexture = this.createIrisTexture();

    this.flyingCardGeo = new THREE.BoxGeometry(0.82, 0.032, 1.14);
    this.flyingCardSideMat = new THREE.MeshStandardMaterial({ color: 0xfff8ec, roughness: 0.7 });
    this.flyingCardBackMat = new THREE.MeshStandardMaterial({
      map: this.cardBackTexture,
      roughness: 0.5,
    });
    this.miniCardGeo = new THREE.BoxGeometry(0.24, 0.34, 0.012);
    this.miniCardMat = new THREE.MeshStandardMaterial({
      map: this.cardBackTexture,
      roughness: 0.6,
    });

    this.preloadCardTextures();

    this.setupLights();
    this.buildRoomAndTable();
    this.buildCenterPiles();
    this.buildSixSeats();
    this.buildAmbientParticles();

    window.addEventListener("resize", this.handleResize);
    this.renderer.domElement.addEventListener("pointermove", this.handlePointerMove);
    this.renderer.domElement.addEventListener("click", this.handleClick);
    this.renderer.domElement.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
    });

    this.animate();
  }

  private createCardBackTexture(): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 356;
    const ctx = canvas.getContext("2d")!;

    // Cozy eucalyptus sage card back
    ctx.fillStyle = "#fff9ef";
    ctx.fillRect(0, 0, 256, 356);

    ctx.fillStyle = "#5b8e73";
    this.roundRect(ctx, 14, 14, 228, 328, 22);
    ctx.fill();

    ctx.strokeStyle = "#a8d8bc";
    ctx.lineWidth = 4;
    this.roundRect(ctx, 26, 26, 204, 304, 16);
    ctx.stroke();

    // Subtle polka pattern
    ctx.fillStyle = "rgba(255, 250, 240, 0.14)";
    for (let y = 52; y < 310; y += 34) {
      for (let x = 52; x < 210; x += 34) {
        ctx.beginPath();
        ctx.arc(x + ((y / 34) % 2) * 14, y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Center badge
    ctx.fillStyle = "#fff8eb";
    ctx.beginPath();
    ctx.arc(128, 178, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#3f6a54";
    ctx.lineWidth = 5;
    ctx.stroke();

    // Cute minimal koala emblem
    ctx.fillStyle = "#8a9490";
    ctx.beginPath();
    ctx.arc(96, 158, 16, 0, Math.PI * 2);
    ctx.arc(160, 158, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f4b8be";
    ctx.beginPath();
    ctx.arc(96, 158, 8, 0, Math.PI * 2);
    ctx.arc(160, 158, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#9da7a3";
    ctx.beginPath();
    ctx.arc(128, 180, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2b322e";
    ctx.beginPath();
    ctx.ellipse(128, 183, 7, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(114, 174, 3.5, 0, Math.PI * 2);
    ctx.arc(142, 174, 3.5, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createFurBumpTexture(): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const len = 5 + Math.random() * 9;
      const v = 90 + Math.floor(Math.random() * 115);
      ctx.strokeStyle = `rgb(${v},${v},${v})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (Math.random() - 0.5) * 3.5, y + len);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    return tex;
  }

  private createNoseBumpTexture(): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#7a7a7a";
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 900; i++) {
      const x = Math.random() * 128;
      const y = Math.random() * 128;
      const r = 1 + Math.random() * 2.2;
      const v = 60 + Math.floor(Math.random() * 130);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    return tex;
  }

  private createFabricBumpTexture(): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#888";
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 4) {
      for (let x = 0; x < 128; x += 4) {
        const alt = ((x + y) / 4) % 2 === 0 ? 155 : 105;
        ctx.fillStyle = `rgb(${alt},${alt},${alt})`;
        ctx.fillRect(x, y, 3, 3);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    return tex;
  }

  private createIrisTexture(): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#faf7f0";
    ctx.fillRect(0, 0, 128, 128);

    // Warm hazel-amber realistic iris
    const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 46);
    grad.addColorStop(0, "#12100e");
    grad.addColorStop(0.42, "#12100e");
    grad.addColorStop(0.46, "#8c5b2b");
    grad.addColorStop(0.75, "#593718");
    grad.addColorStop(0.92, "#24170c");
    grad.addColorStop(1, "#faf7f0");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(64, 64, 46, 0, Math.PI * 2);
    ctx.fill();

    // Subtle iris fibers
    ctx.strokeStyle = "rgba(225, 175, 105, 0.28)";
    ctx.lineWidth = 1.4;
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 18) {
      ctx.beginPath();
      ctx.moveTo(64 + Math.cos(a) * 20, 64 + Math.sin(a) * 20);
      ctx.lineTo(64 + Math.cos(a) * 40, 64 + Math.sin(a) * 40);
      ctx.stroke();
    }

    // Dual realistic glossy eye catchlights
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.beginPath();
    ctx.arc(52, 50, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.beginPath();
    ctx.arc(76, 74, 3.5, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  private createPlaceholderCardTexture(def: CardDef): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 356;
    const ctx = canvas.getContext("2d")!;

    // Cream outer card frame
    ctx.fillStyle = "#fffdf6";
    ctx.fillRect(0, 0, 256, 356);

    // Comic dark border
    ctx.strokeStyle = "#1b201d";
    ctx.lineWidth = 10;
    this.roundRect(ctx, 10, 10, 236, 336, 22);
    ctx.stroke();

    // Inner clipped art area
    ctx.save();
    this.roundRect(ctx, 18, 18, 220, 320, 16);
    ctx.clip();

    // Radial gradient base
    const grad = ctx.createRadialGradient(128, 188, 14, 128, 188, 180);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.32, def.color);
    grad.addColorStop(1, def.color);
    ctx.fillStyle = grad;
    ctx.fillRect(18, 18, 220, 320);

    // Sunburst rays
    ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
    const cx = 128;
    const cy = 192;
    for (let i = 0; i < 12; i++) {
      const a0 = (i * Math.PI * 2) / 12;
      const a1 = a0 + Math.PI / 12;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a0) * 260, cy + Math.sin(a0) * 260);
      ctx.lineTo(cx + Math.cos(a1) * 260, cy + Math.sin(a1) * 260);
      ctx.closePath();
      ctx.fill();
    }

    // Top title banner
    ctx.fillStyle = "#fffdf6";
    this.roundRect(ctx, 28, 30, 200, 44, 10);
    ctx.fill();
    ctx.strokeStyle = "#1b201d";
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = "#1b201d";
    ctx.font = "900 22px Rubik, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(def.name, 128, 53, 186);

    // Center white emblem circle behind icon
    ctx.fillStyle = "rgba(255, 253, 246, 0.72)";
    ctx.beginPath();
    ctx.arc(128, 186, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#1b201d";
    ctx.lineWidth = 4;
    ctx.stroke();

    // Big crisp icon
    ctx.font = "72px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(def.icon, 128, 190);

    // "YENİ KART" pill
    ctx.fillStyle = "#fffdf5";
    this.roundRect(ctx, 64, 276, 128, 32, 16);
    ctx.fill();
    ctx.strokeStyle = "#1b201d";
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.fillStyle = "#1b201d";
    ctx.font = "900 15px Rubik, sans-serif";
    ctx.fillText("YENİ KART", 128, 293);

    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private preloadCardTextures() {
    for (const cid of Object.keys(CARD_DEFS) as CardId[]) {
      this.getCardTexture(cid);
    }
  }

  private getCardTexture(cid: CardId): THREE.Texture {
    const def = CARD_DEFS[cid];
    if (!def) return this.cardBackTexture;
    let tex = this.cardTextures.get(cid);
    if (!tex) {
      // Always start with a crisp, immediately valid CanvasTexture so 3D cards NEVER render black while loading
      tex = this.createPlaceholderCardTexture(def);
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      this.cardTextures.set(cid, tex);

      if (def.img) {
        const canvas = tex.image as HTMLCanvasElement;
        const ctx = canvas.getContext("2d");
        const img = new Image();
        img.decoding = "async";
        img.onload = () => {
          if (ctx && img.naturalWidth > 0 && img.naturalHeight > 0) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            tex!.needsUpdate = true;
          }
        };
        img.src = def.img;
      }
    }
    return tex;
  }

  private setupLights() {
    this.hemiLight = new THREE.HemisphereLight(0xfff7e8, 0xd8c3aa, 1.15);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff2dc, 1.35);
    this.dirLight.position.set(5.5, 11, 6.5);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(2048, 2048);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 28;
    const d = 7.5;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0005;
    this.dirLight.shadow.radius = 4;
    this.scene.add(this.dirLight);

    this.lampLight = new THREE.PointLight(0xffd296, 1.4, 18, 1.6);
    this.lampLight.position.set(0, 4.6, 0);
    this.scene.add(this.lampLight);

    this.fillLight = new THREE.PointLight(0xcbe8db, 0.55, 20, 1.5);
    this.fillLight.position.set(-6, 4, -5);
    this.scene.add(this.fillLight);
  }

  setTheme(dark: boolean) {
    this.bgDark = dark;
    const bgHex = dark ? 0x15221e : 0xe9f0df;
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.FogExp2(bgHex, dark ? 0.022 : 0.016);

    if (this.skyMat) {
      if (dark) {
        this.skyMat.uniforms.topColor.value.setHex(0x132229);
        this.skyMat.uniforms.midColor.value.setHex(0x1e352e);
        this.skyMat.uniforms.bottomColor.value.setHex(0x182620);
      } else {
        this.skyMat.uniforms.topColor.value.setHex(0xbfe8e2);
        this.skyMat.uniforms.midColor.value.setHex(0xf9f1dc);
        this.skyMat.uniforms.bottomColor.value.setHex(0xdfeccf);
      }
    }

    this.lanternLights.forEach((l) => {
      l.intensity = dark ? 1.85 : 0.55;
    });
    this.lanternMats.forEach((m) => {
      m.emissiveIntensity = dark ? 1.25 : 0.45;
    });

    if (dark) {
      this.hemiLight.color.setHex(0x9ab8aa);
      this.hemiLight.groundColor.setHex(0x2b221a);
      this.hemiLight.intensity = 0.65;
      this.dirLight.color.setHex(0xffd7a8);
      this.dirLight.intensity = 0.9;
      this.lampLight.color.setHex(0xffbc6e);
      this.lampLight.intensity = 2.6;
      this.fillLight.intensity = 0.4;
    } else {
      this.hemiLight.color.setHex(0xfff7e8);
      this.hemiLight.groundColor.setHex(0xcfe0be);
      this.hemiLight.intensity = 1.2;
      this.dirLight.color.setHex(0xfff3dd);
      this.dirLight.intensity = 1.35;
      this.lampLight.color.setHex(0xffd296);
      this.lampLight.intensity = 1.25;
      this.fillLight.intensity = 0.55;
    }
  }

  private buildRoomAndTable() {
    // Cozy gradient sky dome
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0xbfe8e2) },
        midColor: { value: new THREE.Color(0xf9f1dc) },
        bottomColor: { value: new THREE.Color(0xdfeccf) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 bottomColor;
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos).y;
          vec3 col = h > 0.0
            ? mix(midColor, topColor, pow(clamp(h, 0.0, 1.0), 0.7))
            : mix(midColor, bottomColor, clamp(-h * 2.5, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(42, 32, 24), this.skyMat);
    this.scene.add(skyDome);

    // Soft pastel mossy meadow ground
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(28, 28, 0.25, 48),
      new THREE.MeshStandardMaterial({ color: 0xc2ddb0, roughness: 0.94 })
    );
    floor.position.y = -2.25;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Warm wooden garden deck platform under the rug
    const deck = new THREE.Mesh(
      new THREE.CylinderGeometry(6.9, 7.1, 0.14, 48),
      new THREE.MeshStandardMaterial({ color: 0xd9b990, roughness: 0.82 })
    );
    deck.position.y = -2.18;
    deck.receiveShadow = true;
    this.scene.add(deck);

    // Cozy pastel woven rug under the table
    const rug = new THREE.Mesh(
      new THREE.CylinderGeometry(5.8, 5.85, 0.06, 48),
      new THREE.MeshStandardMaterial({ color: 0xf7ebd6, roughness: 0.95 })
    );
    rug.position.y = -2.09;
    rug.receiveShadow = true;
    this.scene.add(rug);

    const rugRing = new THREE.Mesh(
      new THREE.RingGeometry(4.85, 5.2, 48),
      new THREE.MeshStandardMaterial({ color: 0x8cc3a3, roughness: 0.95, side: THREE.DoubleSide })
    );
    rugRing.rotation.x = -Math.PI / 2;
    rugRing.position.y = -2.055;
    rugRing.receiveShadow = true;
    this.scene.add(rugRing);

    // Build lush stylized Bamboo & Eucalyptus grove around the clearing
    this.buildBambooGrove();

    // Table pedestal & warm oak legs
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0xc48f5a,
      roughness: 0.55,
      metalness: 0.04,
    });
    const darkWoodMat = new THREE.MeshStandardMaterial({
      color: 0x9f6e40,
      roughness: 0.62,
      metalness: 0.04,
    });

    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 2.0, 24), darkWoodMat);
    pedestal.position.y = -1.15;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    this.scene.add(pedestal);

    const baseFoot = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 0.16, 32), darkWoodMat);
    baseFoot.position.y = -2.02;
    baseFoot.receiveShadow = true;
    this.scene.add(baseFoot);

    // Table outer wooden rim
    const tableBody = new THREE.Mesh(
      new THREE.CylinderGeometry(TABLE_RADIUS + 0.24, TABLE_RADIUS + 0.18, 0.26, 64),
      woodMat
    );
    tableBody.position.y = -0.14;
    tableBody.castShadow = true;
    tableBody.receiveShadow = true;
    this.scene.add(tableBody);

    // Rounded bevel rim
    const rimTorus = new THREE.Mesh(
      new THREE.TorusGeometry(TABLE_RADIUS + 0.14, 0.12, 16, 64),
      woodMat
    );
    rimTorus.rotation.x = Math.PI / 2;
    rimTorus.position.y = -0.02;
    rimTorus.castShadow = true;
    rimTorus.receiveShadow = true;
    this.scene.add(rimTorus);

    // Soft sage felt tabletop
    const felt = new THREE.Mesh(
      new THREE.CylinderGeometry(TABLE_RADIUS, TABLE_RADIUS, 0.06, 64),
      new THREE.MeshStandardMaterial({
        color: 0x76a888,
        roughness: 0.92,
        metalness: 0.0,
      })
    );
    felt.position.y = -0.01;
    felt.receiveShadow = true;
    this.scene.add(felt);

    // Subtle decorative cream stitched ring on the felt
    const stitchRing = new THREE.Mesh(
      new THREE.RingGeometry(TABLE_RADIUS - 0.18, TABLE_RADIUS - 0.13, 64),
      new THREE.MeshBasicMaterial({
        color: 0xf7efe0,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
      })
    );
    stitchRing.rotation.x = -Math.PI / 2;
    stitchRing.position.y = 0.024;
    this.scene.add(stitchRing);

    // Inner center ring
    const centerRing = new THREE.Mesh(
      new THREE.RingGeometry(1.08, 1.12, 48),
      new THREE.MeshBasicMaterial({
        color: 0xf7efe0,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
      })
    );
    centerRing.rotation.x = -Math.PI / 2;
    centerRing.position.y = 0.024;
    this.scene.add(centerRing);

    // Cute cozy teacup prop resting on edge of table (away from slots)
    const mugGroup = new THREE.Group();
    const coaster = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.02, 20),
      new THREE.MeshStandardMaterial({ color: 0xe6c39c, roughness: 0.9 })
    );
    coaster.position.y = 0.03;
    mugGroup.add(coaster);

    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.13, 0.24, 20),
      new THREE.MeshStandardMaterial({ color: 0xfff3e2, roughness: 0.35 })
    );
    cup.position.y = 0.16;
    cup.castShadow = true;
    mugGroup.add(cup);

    const tea = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 0.02, 18),
      new THREE.MeshStandardMaterial({ color: 0x8db886, roughness: 0.25 })
    );
    tea.position.y = 0.265;
    mugGroup.add(tea);

    const handle = new THREE.Mesh(
      new THREE.TorusGeometry(0.065, 0.018, 8, 16, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0xfff3e2, roughness: 0.35 })
    );
    handle.position.set(0.15, 0.16, 0);
    handle.rotation.z = -Math.PI / 2;
    mugGroup.add(handle);

    mugGroup.position.set(2.55, 0, -1.35);
    this.scene.add(mugGroup);

    // Small decorative eucalyptus vase on opposite side
    const leafGroup = new THREE.Group();
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x5c9a76, roughness: 0.7 });
    for (let i = 0; i < 3; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), leafMat);
      leaf.scale.set(1.3, 0.22, 0.75);
      leaf.position.set(Math.cos(i * 2.1) * 0.13, 0.05, Math.sin(i * 2.1) * 0.13);
      leaf.rotation.y = i * 2.1;
      leafGroup.add(leaf);
    }
    leafGroup.position.set(-2.55, 0, -1.4);
    this.scene.add(leafGroup);
  }

  private buildBambooGrove() {
    const bambooColors = [0x7eb87a, 0x6ea96f, 0x8dc586, 0x5f9968];
    const nodeMat = new THREE.MeshStandardMaterial({ color: 0xdbe9be, roughness: 0.65 });
    const leafMat1 = new THREE.MeshStandardMaterial({ color: 0x6cb478, roughness: 0.72 });
    const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x8fd092, roughness: 0.72 });
    const bushMat = new THREE.MeshStandardMaterial({ color: 0x89be82, roughness: 0.88 });
    const blossomColors = [0xffb7c5, 0xffe484, 0xffffff];

    // Soft pastel hill mounds in the background
    const hillMat = new THREE.MeshStandardMaterial({ color: 0xaad09c, roughness: 0.92 });
    const hillPositions = [
      [-11, -2.5, -13, 6.5, 2.2],
      [0, -2.5, -15, 8.2, 2.7],
      [11.5, -2.5, -12.5, 6.8, 2.3],
      [-14, -2.5, -3, 5.5, 1.9],
      [14, -2.5, -3, 5.5, 1.9],
    ];
    for (const [x, y, z, r, h] of hillPositions) {
      const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), hillMat);
      hill.scale.set(1.2, h / r, 1.0);
      hill.position.set(x, y, z);
      hill.receiveShadow = true;
      this.scene.add(hill);
    }

    // Ring of stylized Bamboo clusters framing the cozy table (open on camera front)
    const clusterAngles = [
      -2.75, -2.42, -2.08, -1.78, -1.42, -1.12, -0.78, -0.45, -0.15, 0.15,
    ];
    clusterAngles.forEach((baseAngle, ci) => {
      const stalksInCluster = 3 + (ci % 2);
      const baseRadius = 8.4 + (ci % 3) * 1.15;

      // Little soft bush at base of bamboo cluster
      const bx = Math.cos(baseAngle) * (baseRadius - 0.5);
      const bz = Math.sin(baseAngle) * (baseRadius - 0.5);
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.95 + (ci % 2) * 0.25, 14, 12), bushMat);
      bush.scale.set(1.3, 0.72, 1.1);
      bush.position.set(bx, -1.85, bz);
      this.scene.add(bush);

      // Tiny pastel flowers on bush
      for (let f = 0; f < 3; f++) {
        const fl = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 8, 8),
          new THREE.MeshBasicMaterial({ color: blossomColors[(ci + f) % blossomColors.length] })
        );
        fl.position.set(bx + (f - 1) * 0.42, -1.35 + (f % 2) * 0.14, bz + 0.55);
        this.scene.add(fl);
      }

      for (let s = 0; s < stalksInCluster; s++) {
        const group = new THREE.Group();
        const a = baseAngle + (s - 1) * 0.11;
        const r = baseRadius + (s % 2) * 0.65;
        group.position.set(Math.cos(a) * r, -2.2, Math.sin(a) * r);

        const stalkMat = new THREE.MeshStandardMaterial({
          color: bambooColors[(ci + s) % bambooColors.length],
          roughness: 0.58,
        });

        const segments = 5 + ((ci + s) % 3);
        const radius = 0.15 + ((ci + s) % 2) * 0.035;
        const segH = 1.25;
        for (let k = 0; k < segments; k++) {
          const seg = new THREE.Mesh(
            new THREE.CylinderGeometry(radius * 0.92, radius, segH, 10),
            stalkMat
          );
          seg.position.y = k * segH + segH * 0.5;
          seg.castShadow = false;
          group.add(seg);

          // Bamboo node ring
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(radius * 1.04, 0.025, 6, 12),
            nodeMat
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.y = (k + 1) * segH;
          group.add(ring);

          // Cute bamboo leaf tufts on upper segments
          if (k >= 2) {
            for (let l = 0; l < 3; l++) {
              const leaf = new THREE.Mesh(
                new THREE.SphereGeometry(0.28, 8, 6),
                (k + l) % 2 === 0 ? leafMat1 : leafMat2
              );
              leaf.scale.set(2.1, 0.14, 0.58);
              const la = l * 2.1 + k * 0.9 + s;
              leaf.position.set(
                Math.cos(la) * 0.42,
                (k + 0.85) * segH,
                Math.sin(la) * 0.42
              );
              leaf.rotation.y = -la;
              leaf.rotation.z = -0.25;
              group.add(leaf);
            }
          }
        }

        group.rotation.z = (Math.sin(ci * 2.3 + s) * 0.06);
        group.rotation.x = (Math.cos(ci * 1.7 + s) * 0.05);
        this.scene.add(group);
        this.bambooStalks.push({
          group,
          phase: ci * 0.8 + s * 1.3,
          sway: 0.018 + (s % 2) * 0.01,
        });
      }
    });

    // Warm cozy hanging paper lanterns nestled near the bamboo
    const lanternPositions: [number, number, number][] = [
      [-6.2, 3.2, -5.2],
      [0, 3.9, -7.2],
      [6.2, 3.2, -5.2],
    ];
    for (const [lx, ly, lz] of lanternPositions) {
      const lGroup = new THREE.Group();
      lGroup.position.set(lx, ly, lz);

      const lanternMat = new THREE.MeshStandardMaterial({
        color: 0xffe4ad,
        emissive: 0xffb347,
        emissiveIntensity: 0.45,
        roughness: 0.4,
      });
      this.lanternMats.push(lanternMat);

      const body = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 14), lanternMat);
      body.scale.set(1, 1.15, 1);
      lGroup.add(body);

      const capMat = new THREE.MeshStandardMaterial({ color: 0x6f4a2e, roughness: 0.7 });
      const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.08, 12), capMat);
      topCap.position.y = 0.4;
      lGroup.add(topCap);
      const botCap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.08, 12), capMat);
      botCap.position.y = -0.4;
      lGroup.add(botCap);

      const light = new THREE.PointLight(0xffcb78, 0.55, 11, 1.8);
      lGroup.add(light);
      this.lanternLights.push(light);
      this.scene.add(lGroup);
    }
  }

  private buildCenterPiles() {
    this.deckGroup = new THREE.Group();
    this.deckGroup.position.set(-0.56, 0.02, 0);

    const deckSideMat = new THREE.MeshStandardMaterial({ color: 0xf7efe0, roughness: 0.72 });
    const deckTopMat = new THREE.MeshStandardMaterial({
      map: this.cardBackTexture,
      roughness: 0.42,
      emissive: 0x222222,
      emissiveIntensity: 0.12,
    });
    this.deckStackMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.34, 1.16),
      [deckSideMat, deckSideMat, deckTopMat, deckSideMat, deckSideMat, deckSideMat]
    );
    this.deckStackMesh.position.y = 0.17;
    this.deckStackMesh.castShadow = true;
    this.deckStackMesh.receiveShadow = true;
    this.deckGroup.add(this.deckStackMesh);
    this.scene.add(this.deckGroup);

    // Discard pile (larger and clearer)
    this.discardMat = new THREE.MeshStandardMaterial({
      map: this.cardBackTexture,
      roughness: 0.4,
      emissive: 0x262626,
      emissiveIntensity: 0.15,
    });
    this.discardMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.055, 1.16),
      [deckSideMat, deckSideMat, this.discardMat, deckSideMat, deckSideMat, deckSideMat]
    );
    this.discardMesh.position.set(0.56, 0.055, 0);
    this.discardMesh.rotation.y = 0.07;
    this.discardMesh.castShadow = true;
    this.discardMesh.receiveShadow = true;
    this.discardMesh.visible = false;
    this.scene.add(this.discardMesh);
  }

  private buildKoalaCharacter(
    accentHex: number,
    isFrontSeat: boolean,
    seatStyleIndex: number
  ): {
    koalaGroup: THREE.Group;
    headGroup: THREE.Group;
    defaultAccessoryGroup: THREE.Group;
    heroHeadGroup: THREE.Group;
    heroBodyGroup: THREE.Group;
    leftPaw: THREE.Group;
    rightPaw: THREE.Group;
    miniHandGroup: THREE.Group;
    eyelids: THREE.Mesh[];
    ears: THREE.Group[];
  } {
    const koalaGroup = new THREE.Group();
    const eyelids: THREE.Mesh[] = [];
    const ears: THREE.Group[] = [];

    // Realistic soft koala fur materials with procedural fur bump texture
    const furPalette = [0x828b88, 0x909893, 0x7a8480, 0x8c9491, 0x868f8b, 0x939a94];
    const furMat = new THREE.MeshStandardMaterial({
      color: furPalette[seatStyleIndex % furPalette.length],
      roughness: 0.92,
      bumpMap: this.furBumpTexture,
      bumpScale: 0.032,
    });
    const furLightMat = new THREE.MeshStandardMaterial({
      color: 0xe6e1d7,
      roughness: 0.95,
      bumpMap: this.furBumpTexture,
      bumpScale: 0.028,
    });
    const furDarkMat = new THREE.MeshStandardMaterial({
      color: 0x5c6461,
      roughness: 0.9,
      bumpMap: this.furBumpTexture,
      bumpScale: 0.025,
    });
    const earInnerMat = new THREE.MeshStandardMaterial({
      color: 0xdca5ac,
      roughness: 0.88,
      bumpMap: this.furBumpTexture,
      bumpScale: 0.015,
    });
    const noseMat = new THREE.MeshPhysicalMaterial({
      color: 0x1f2322,
      roughness: 0.36,
      clearcoat: 0.45,
      clearcoatRoughness: 0.32,
      bumpMap: this.noseBumpTexture,
      bumpScale: 0.022,
    });
    const eyeMat = new THREE.MeshPhysicalMaterial({
      map: this.irisTexture,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    });
    const browMat = new THREE.MeshStandardMaterial({
      color: 0x353b39,
      roughness: 0.88,
      bumpMap: this.furBumpTexture,
      bumpScale: 0.02,
    });
    const blushMat = new THREE.MeshBasicMaterial({
      color: 0xee858f,
      transparent: true,
      opacity: 0.32,
    });
    const clothMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      roughness: 0.84,
      bumpMap: this.fabricBumpTexture,
      bumpScale: 0.018,
    });
    const darkClothMat = new THREE.MeshStandardMaterial({
      color: 0x2c3330,
      roughness: 0.82,
      bumpMap: this.fabricBumpTexture,
      bumpScale: 0.016,
    });
    const pawPadMat = new THREE.MeshStandardMaterial({ color: 0x383d3b, roughness: 0.65 });

    // === REALISTIC CURVED WOODEN CAFE CHAIR ===
    const chairWood = new THREE.MeshStandardMaterial({ color: 0x9c6b3f, roughness: 0.52 });
    const chairSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.58, 0.12, 28), chairWood);
    chairSeat.position.y = -0.84;
    chairSeat.castShadow = true;
    chairSeat.receiveShadow = true;
    koalaGroup.add(chairSeat);

    const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.57, 0.11, 24), clothMat);
    cushion.position.y = -0.74;
    cushion.castShadow = true;
    koalaGroup.add(cushion);

    // Curved wooden backrest posts + curved top rail
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 1.05, 10), chairWood);
      post.position.set(side * 0.44, -0.34, -0.46);
      post.rotation.x = -0.14;
      post.castShadow = true;
      koalaGroup.add(post);
    }
    const backRail = new THREE.Mesh(
      new THREE.TorusGeometry(0.49, 0.055, 10, 22, Math.PI * 0.85),
      chairWood
    );
    backRail.rotation.x = Math.PI / 2;
    backRail.rotation.z = Math.PI * 1.075;
    backRail.position.set(0, 0.12, -0.1);
    backRail.castShadow = true;
    koalaGroup.add(backRail);

    for (let i = 0; i < 4; i++) {
      const la = (i * Math.PI) / 2 + Math.PI / 4;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.04, 1.3, 10), chairWood);
      leg.position.set(Math.cos(la) * 0.39, -1.48, Math.sin(la) * 0.39);
      leg.rotation.z = -Math.cos(la) * 0.08;
      leg.rotation.x = Math.sin(la) * 0.08;
      leg.castShadow = true;
      koalaGroup.add(leg);
    }

    // === NATURAL SEATED KOALA TORSO, THIGHS & COZY JACKET ===
    // Seated thighs resting on cushion
    for (const side of [-1, 1]) {
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.3, 8, 12), furMat);
      thigh.rotation.x = Math.PI / 2.15;
      thigh.rotation.z = side * 0.18;
      thigh.position.set(side * 0.25, -0.58, 0.24);
      thigh.castShadow = true;
      koalaGroup.add(thigh);
    }

    // Organic torso wearing a cozy unbuttoned jacket/vest over fluffy white chest
    const jacketBody = new THREE.Mesh(new THREE.SphereGeometry(0.53, 24, 20), clothMat);
    jacketBody.scale.set(1.06, 1.12, 0.9);
    jacketBody.position.set(0, -0.16, -0.02);
    jacketBody.castShadow = true;
    jacketBody.receiveShadow = true;
    koalaGroup.add(jacketBody);

    // Fluffy cream chest fur peeking out of jacket V-neck
    const chestFur = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 16), furLightMat);
    chestFur.scale.set(0.82, 1.12, 0.56);
    chestFur.position.set(0, -0.06, 0.32);
    koalaGroup.add(chestFur);

    // Jacket collar lapels
    for (const side of [-1, 1]) {
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.36, 0.08), darkClothMat);
      lapel.position.set(side * 0.2, 0.12, 0.39);
      lapel.rotation.z = side * 0.22;
      lapel.rotation.y = side * 0.25;
      koalaGroup.add(lapel);
    }

    // Smooth furry neck connecting shoulders to head
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.28, 16), furMat);
    neck.position.set(0, 0.39, 0.02);
    koalaGroup.add(neck);

    // === SCULPTED REALISTIC CHEEKY ("TATLI-PİÇ") HEAD ===
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.82, 0.06);
    koalaGroup.add(headGroup);

    // Main cranium
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.44, 26, 22), furMat);
    cranium.scale.set(1.05, 0.98, 0.98);
    cranium.castShadow = true;
    headGroup.add(cranium);

    // Sculpted muzzle & nose bridge
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 16), furMat);
    muzzle.scale.set(1.05, 0.82, 0.92);
    muzzle.position.set(0, -0.08, 0.28);
    headGroup.add(muzzle);

    // Full organic cheeks & cream chin
    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 14), furMat);
      cheek.scale.set(1.04, 0.84, 0.88);
      cheek.position.set(side * 0.27, -0.14, 0.21);
      headGroup.add(cheek);
    }
    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), furLightMat);
    chin.scale.set(1.12, 0.72, 0.82);
    chin.position.set(0, -0.25, 0.29);
    headGroup.add(chin);

    // Messy layered fur tufts on head crown
    for (let t = 0; t < 3; t++) {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.18, 8), furMat);
      tuft.position.set((t - 1) * 0.075, 0.44, 0.06 + (t === 1 ? 0.03 : 0));
      tuft.rotation.z = (1 - t) * 0.28;
      tuft.rotation.x = 0.14;
      headGroup.add(tuft);
    }

    // === REALISTIC FLUFFY KOALA EARS (cupped + multi-layered white fur fringe!) ===
    for (const side of [-1, 1]) {
      const earGroup = new THREE.Group();
      earGroup.position.set(side * 0.44, 0.16, -0.02);
      earGroup.rotation.z = -side * 0.14;
      earGroup.rotation.y = side * 0.18;

      const earShell = new THREE.Mesh(new THREE.SphereGeometry(0.25, 18, 16), furMat);
      earShell.scale.set(1.04, 1.1, 0.42);
      earShell.castShadow = true;
      earGroup.add(earShell);

      const earInner = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), earInnerMat);
      earInner.scale.set(0.9, 1.0, 0.3);
      earInner.position.set(side * 0.02, -0.01, 0.07);
      earGroup.add(earInner);

      // 4 radiating fluffy white ear-hair tufts (iconic realistic koala look!)
      for (let f = 0; f < 4; f++) {
        const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), furLightMat);
        const fa = -0.6 + f * 0.42;
        tuft.scale.set(1.15, 0.75, 0.45);
        tuft.position.set(-side * 0.08 + Math.cos(fa) * side * 0.07, Math.sin(fa) * 0.14, 0.09);
        earGroup.add(tuft);
      }

      headGroup.add(earGroup);
      ears.push(earGroup);
    }

    // === SCULPTED LEATHERY KOALA NOSE + NOSTRILS ===
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 16), noseMat);
    nose.scale.set(0.86, 1.34, 0.82);
    nose.position.set(0, -0.01, 0.455);
    headGroup.add(nose);

    for (const side of [-1, 1]) {
      const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), darkClothMat);
      nostril.scale.set(0.8, 1.25, 0.5);
      nostril.position.set(side * 0.048, -0.075, 0.545);
      headGroup.add(nostril);
    }

    // === LIFELIKE GLOSSY EYES (clear sclera + hazel iris + glossy pupil + sparkles) ===
    const scleraMat = new THREE.MeshPhysicalMaterial({
      color: 0xfffdf8,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    });
    const irisMat = new THREE.MeshPhysicalMaterial({
      color: 0x6e431c,
      roughness: 0.1,
      clearcoat: 1.0,
    });
    const pupilMat = new THREE.MeshPhysicalMaterial({
      color: 0x111312,
      roughness: 0.06,
      clearcoat: 1.0,
    });
    const sparkleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    for (const side of [-1, 1]) {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(side * 0.185, 0.105, 0.405);
      headGroup.add(eyeGroup);

      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.092, 18, 16), scleraMat);
      sclera.scale.set(1.0, 1.04, 0.72);
      eyeGroup.add(sclera);

      const glance = seatStyleIndex % 2 === 0 ? 0.015 : -0.015;
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 14), irisMat);
      iris.scale.set(1, 1, 0.45);
      iris.position.set(glance, 0, 0.048);
      eyeGroup.add(iris);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 12), pupilMat);
      pupil.scale.set(1, 1, 0.45);
      pupil.position.set(glance, 0, 0.06);
      eyeGroup.add(pupil);

      const glint1 = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), sparkleMat);
      glint1.position.set(glance - 0.018, 0.022, 0.078);
      eyeGroup.add(glint1);
      const glint2 = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 8), sparkleMat);
      glint2.position.set(glance + 0.018, -0.014, 0.078);
      eyeGroup.add(glint2);

      // Sleek animated upper eyelid (starts nicely open with a subtle cheeky slant)
      const eyelid = new THREE.Mesh(
        new THREE.SphereGeometry(0.098, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.48),
        furDarkMat
      );
      eyelid.scale.set(1.02, 1.04, 0.76);
      eyelid.position.set(side * 0.185, 0.11, 0.405);
      eyelid.rotation.x = -0.62;
      eyelid.rotation.z = side === -1 ? -0.14 : 0.08;
      headGroup.add(eyelid);
      eyelids.push(eyelid);

      // Refined, sleek mischievous eyebrow (cleanly above eye, not bulky!)
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.09, 6, 10), browMat);
      const raised = side === 1;
      brow.position.set(side * 0.19, raised ? 0.235 : 0.21, 0.415);
      brow.rotation.z = Math.PI / 2 + (raised ? 0.16 : -0.18);
      headGroup.add(brow);

      // Soft warm blush
      const blush = new THREE.Mesh(new THREE.CircleGeometry(0.072, 14), blushMat);
      blush.position.set(side * 0.275, -0.055, 0.4);
      blush.rotation.y = side * 0.42;
      headGroup.add(blush);
    }

    // Cheeky crooked smirk + tiny cute dimple
    const smirk = new THREE.Mesh(
      new THREE.TorusGeometry(0.115, 0.016, 8, 20, Math.PI * 0.74),
      browMat
    );
    smirk.position.set(0.032, -0.145, 0.43);
    smirk.rotation.z = Math.PI + 0.48;
    headGroup.add(smirk);

    // === DISTINCT REALISTIC ACCESSORY PER SEAT (shown when no Hero costume is active) ===
    const defaultAccessoryGroup = new THREE.Group();
    headGroup.add(defaultAccessoryGroup);

    const heroHeadGroup = new THREE.Group();
    headGroup.add(heroHeadGroup);

    const heroBodyGroup = new THREE.Group();
    koalaGroup.add(heroBodyGroup);

    if (seatStyleIndex === 0) {
      const capDome = new THREE.Mesh(
        new THREE.SphereGeometry(0.43, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.48),
        clothMat
      );
      capDome.position.set(0, 0.14, -0.01);
      defaultAccessoryGroup.add(capDome);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.045, 0.3), darkClothMat);
      brim.position.set(0, 0.21, -0.43);
      brim.rotation.x = 0.12;
      defaultAccessoryGroup.add(brim);
    } else if (seatStyleIndex === 1) {
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: 0x101418,
        roughness: 0.08,
        metalness: 0.5,
        clearcoat: 1.0,
      });
      for (const side of [-1, 1]) {
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.1, 0.025), glassMat);
        lens.position.set(side * 0.175, 0.03, 0.48);
        lens.rotation.z = -side * 0.05;
        defaultAccessoryGroup.add(lens);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.024, 0.025), clothMat);
      bridge.position.set(0, 0.045, 0.485);
      defaultAccessoryGroup.add(bridge);
    } else if (seatStyleIndex === 2) {
      const hatGroup = new THREE.Group();
      hatGroup.position.set(0.06, 0.42, 0.02);
      hatGroup.rotation.z = -0.18;
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 22), darkClothMat);
      hatGroup.add(brim);
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 14), darkClothMat);
      crown.scale.set(1, 0.9, 1);
      crown.position.y = 0.14;
      hatGroup.add(crown);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.275, 0.28, 0.07, 18), clothMat);
      band.position.y = 0.05;
      hatGroup.add(band);
      defaultAccessoryGroup.add(hatGroup);
    } else if (seatStyleIndex === 3) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.425, 0.06, 10, 24), clothMat);
      band.rotation.x = Math.PI / 2 + 0.12;
      band.position.set(0, 0.24, 0.01);
      defaultAccessoryGroup.add(band);
      for (const side of [-1, 1]) {
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.28, 0.03), clothMat);
        tail.position.set(0.36, 0.17, -0.26 + side * 0.05);
        tail.rotation.z = -0.55 - side * 0.18;
        defaultAccessoryGroup.add(tail);
      }
    } else if (seatStyleIndex === 4) {
      const rimMat = new THREE.MeshStandardMaterial({
        color: 0x3b2d22,
        metalness: 0.45,
        roughness: 0.28,
      });
      for (const side of [-1, 1]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.016, 8, 22), rimMat);
        ring.position.set(side * 0.185, 0.088, 0.48);
        defaultAccessoryGroup.add(ring);
      }
      const bdg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.018, 0.018), rimMat);
      bdg.position.set(0, 0.095, 0.48);
      defaultAccessoryGroup.add(bdg);
    } else {
      const beret = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 12), clothMat);
      beret.scale.set(1.15, 0.36, 1.1);
      beret.position.set(-0.08, 0.43, 0.02);
      beret.rotation.z = 0.24;
      defaultAccessoryGroup.add(beret);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.1, 8), clothMat);
      stem.position.set(-0.11, 0.55, 0.02);
      stem.rotation.z = 0.24;
      defaultAccessoryGroup.add(stem);
    }

    // === NATURAL ARTICULATED ARMS + SLEEVES + SCULPTED PAWS WITH FINGERS ===
    const buildArm = (side: -1 | 1) => {
      const armGroup = new THREE.Group();
      armGroup.position.set(side * 0.46, 0.18, 0.16);

      // Jacket sleeve upper arm (slopes gently forward from shoulder to elbow, clear of table rim)
      const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.22, 8, 12), clothMat);
      upperArm.position.set(side * 0.03, -0.01, 0.11);
      upperArm.rotation.x = Math.PI * 0.62;
      upperArm.rotation.z = -side * 0.22;
      upperArm.castShadow = true;
      armGroup.add(upperArm);

      // Furry forearm & wrist (raised cleanly above the table edge, angling toward mini cards)
      const foreArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.18, 8, 12), furMat);
      foreArm.position.set(-side * 0.03, 0.02, 0.31);
      foreArm.rotation.x = Math.PI / 3.1;
      foreArm.rotation.z = side * 0.28;
      foreArm.castShadow = true;
      armGroup.add(foreArm);

      // Smooth, plump rounded koala paw (no spiky fingers, cleanly above wooden rim)
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.116, 16, 14), furMat);
      paw.scale.set(0.96, 0.84, 1.16);
      paw.position.set(-side * 0.095, 0.088, 0.425);
      paw.castShadow = true;
      armGroup.add(paw);

      return armGroup;
    };

    const leftPaw = buildArm(-1);
    const rightPaw = buildArm(1);
    koalaGroup.add(leftPaw);
    koalaGroup.add(rightPaw);

    // Mini 3D hand of cards held naturally between raised paws above the table rim
    const miniHandGroup = new THREE.Group();
    miniHandGroup.position.set(0, 0.32, 0.67);
    koalaGroup.add(miniHandGroup);

    if (isFrontSeat) {
      koalaGroup.scale.setScalar(0.84);
      koalaGroup.position.y = -0.22;
    }

    return {
      koalaGroup,
      headGroup,
      defaultAccessoryGroup,
      heroHeadGroup,
      heroBodyGroup,
      leftPaw,
      rightPaw,
      miniHandGroup,
      eyelids,
      ears,
    };
  }

  private buildSixSeats() {
    // 6 seats around the round table: visualIndex 0 = front (PI/2), going clockwise
    // Clockwise from top-down (+Z is bottom, -Z is top, +X is right, -X is left):
    // 0: 90° (bottom), 1: 150° (bottom-left), 2: 210° (top-left), 3: 270° (top), 4: 330° (top-right), 5: 30° (bottom-right)
    const angles = [
      Math.PI / 2,
      (5 * Math.PI) / 6,
      (7 * Math.PI) / 6,
      (3 * Math.PI) / 2,
      (11 * Math.PI) / 6,
      Math.PI / 6,
    ];

    for (let v = 0; v < 6; v++) {
      const angle = angles[v];
      const root = new THREE.Group();
      this.scene.add(root);

      const seatX = Math.cos(angle) * SEAT_RADIUS;
      const seatZ = Math.sin(angle) * SEAT_RADIUS;

      const {
        koalaGroup,
        headGroup,
        defaultAccessoryGroup,
        heroHeadGroup,
        heroBodyGroup,
        leftPaw,
        rightPaw,
        miniHandGroup,
        eyelids,
        ears,
      } = this.buildKoalaCharacter(KOALA_ACCENTS[v], v === 0, v);

      koalaGroup.position.x = seatX;
      koalaGroup.position.z = seatZ;
      koalaGroup.lookAt(0, koalaGroup.position.y, 0);
      koalaGroup.userData.visualIndex = v;
      koalaGroup.traverse((obj) => {
        obj.userData.visualIndex = v;
      });
      root.add(koalaGroup);

      // Turn glow ring under the seat / edge of table
      const turnRingMat = new THREE.MeshBasicMaterial({
        color: 0xff9b6a,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      });
      const turnRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 32), turnRingMat);
      turnRing.rotation.x = -Math.PI / 2;
      turnRing.position.set(Math.cos(angle) * SLOT_RADIUS, 0.026, Math.sin(angle) * SLOT_RADIUS);
      root.add(turnRing);

      // Selectable target highlight ring
      const selectRingMat = new THREE.MeshBasicMaterial({
        color: 0x9b72f2,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      });
      const selectRing = new THREE.Mesh(new THREE.RingGeometry(0.66, 0.82, 32), selectRingMat);
      selectRing.rotation.x = -Math.PI / 2;
      selectRing.position.set(Math.cos(angle) * SLOT_RADIUS, 0.028, Math.sin(angle) * SLOT_RADIUS);
      root.add(selectRing);

      // 3D Status Slot on the table felt (larger & brighter for clear card visibility)
      const slotGroup = new THREE.Group();
      slotGroup.position.set(Math.cos(angle) * SLOT_RADIUS, 0.03, Math.sin(angle) * SLOT_RADIUS);
      slotGroup.lookAt(0, 0.03, 0);
      slotGroup.userData.visualIndex = v;

      const slotFrameMat = new THREE.MeshStandardMaterial({
        color: 0x56896b,
        roughness: 0.88,
      });
      const slotPad = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.016, 1.24), slotFrameMat);
      slotPad.receiveShadow = true;
      slotPad.userData.visualIndex = v;
      slotGroup.add(slotPad);

      const slotGlowMat = new THREE.MeshBasicMaterial({
        color: 0xfff5d6,
        transparent: true,
        opacity: 0.36,
      });
      const slotBorder = new THREE.Mesh(new THREE.BoxGeometry(0.97, 0.012, 1.29), slotGlowMat);
      slotBorder.position.y = -0.004;
      slotGroup.add(slotBorder);

      const sideMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.6 });
      const topMat = new THREE.MeshStandardMaterial({
        map: this.cardBackTexture,
        roughness: 0.38,
        emissive: 0x262626,
        emissiveIntensity: 0.16,
      });
      const bottomMat = new THREE.MeshStandardMaterial({
        map: this.cardBackTexture,
        roughness: 0.45,
      });
      const slotCardMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.84, 0.045, 1.14),
        [sideMat, sideMat, topMat, bottomMat, sideMat, sideMat]
      );
      slotCardMesh.position.y = 0.042;
      slotCardMesh.castShadow = true;
      slotCardMesh.receiveShadow = true;
      slotCardMesh.visible = false;
      slotCardMesh.userData.visualIndex = v;
      slotGroup.add(slotCardMesh);

      // Mute halo ring
      const muteRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.56, 0.036, 10, 28),
        new THREE.MeshBasicMaterial({ color: 0xb79ced, transparent: true, opacity: 0.85 })
      );
      muteRing.rotation.x = Math.PI / 2;
      muteRing.position.y = 0.16;
      muteRing.visible = false;
      slotGroup.add(muteRing);

      root.add(slotGroup);

      // Thinking dots above koala's head
      const thinkGroup = new THREE.Group();
      thinkGroup.position.set(seatX, 1.55, seatZ);
      thinkGroup.visible = false;
      const thinkDots: THREE.Mesh[] = [];
      const dotMat = new THREE.MeshBasicMaterial({ color: 0xfff8e7 });
      for (let d = 0; d < 3; d++) {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), dotMat);
        dot.position.set((d - 1) * 0.2, 0, 0);
        thinkGroup.add(dot);
        thinkDots.push(dot);
      }
      root.add(thinkGroup);

      this.seats.push({
        visualIndex: v,
        angle,
        root,
        koalaGroup,
        headGroup,
        defaultAccessoryGroup,
        heroHeadGroup,
        heroBodyGroup,
        currentHeroId: null,
        leftPaw,
        rightPaw,
        miniHandGroup,
        eyelids,
        ears,
        blinkTimer: 2 + v * 0.75,
        slotGroup,
        slotCardMesh,
        slotFrameMat,
        slotGlowMat,
        turnRing,
        turnRingMat,
        selectRing,
        selectRingMat,
        thinkGroup,
        thinkDots,
        muteRing,
        baseY: koalaGroup.position.y,
        hitTimer: 0,
        healTimer: 0,
        celebrateTimer: 0,
        flipTimer: 0,
        destroyFlashTimer: 0,
        currentSlotCardKey: "",
        currentHandCount: -1,
      });
    }
  }

  private buildAmbientParticles() {
    const count = 42;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 11;
      positions[i * 3 + 1] = Math.random() * 4.5 + 0.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 11;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffe9b8,
      size: 0.08,
      transparent: true,
      opacity: 0.55,
    });
    this.ambientParticles = new THREE.Points(geo, mat);
    this.scene.add(this.ambientParticles);
  }

  private clearGroup(g: THREE.Group) {
    while (g.children.length > 0) {
      g.remove(g.children[0]);
    }
  }

  private setSeatHeroCostume(rig: SeatRig, heroId: HeroId | null) {
    if (rig.currentHeroId === heroId) return;
    rig.currentHeroId = heroId;
    this.clearGroup(rig.heroHeadGroup);
    this.clearGroup(rig.heroBodyGroup);

    if (!heroId) {
      rig.defaultAccessoryGroup.visible = true;
      return;
    }

    rig.defaultAccessoryGroup.visible = false;
    const head = rig.heroHeadGroup;
    const body = rig.heroBodyGroup;

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd24c,
      roughness: 0.28,
      metalness: 0.65,
    });

    if (heroId === "koruyucu") {
      // Pastel sky-blue knight helmet with golden plume + tiny shield emblem on chest
      const helmMat = new THREE.MeshStandardMaterial({
        color: 0x6ec3f0,
        roughness: 0.34,
        metalness: 0.38,
      });
      const visorMat = new THREE.MeshStandardMaterial({
        color: 0x263238,
        roughness: 0.45,
        metalness: 0.5,
      });
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.455, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
        helmMat
      );
      dome.position.set(0, 0.12, 0);
      dome.castShadow = true;
      head.add(dome);

      // Brow visor rim
      const visorRim = new THREE.Mesh(
        new THREE.TorusGeometry(0.425, 0.036, 8, 24, Math.PI * 1.1),
        goldMat
      );
      visorRim.rotation.x = Math.PI / 2 + 0.14;
      visorRim.rotation.z = -Math.PI * 0.05;
      visorRim.position.set(0, 0.21, 0.04);
      head.add(visorRim);

      // Nose guard bar
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.18, 0.05), visorMat);
      guard.position.set(0, 0.16, 0.455);
      head.add(guard);

      // Golden plume crest sweeping back along the helmet top
      for (let i = 0; i < 4; i++) {
        const puff = new THREE.Mesh(
          new THREE.SphereGeometry(0.095 - i * 0.012, 12, 10),
          goldMat
        );
        puff.scale.set(0.68, 1.25, 1.35);
        puff.position.set(0, 0.58 - i * 0.035, 0.08 - i * 0.13);
        head.add(puff);
      }

      // Tiny shield emblem on chest
      const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.09, 0.04, 6), helmMat);
      shield.rotation.x = Math.PI / 2;
      shield.position.set(0, -0.02, 0.52);
      body.add(shield);

      const shieldRim = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.018, 6, 6), goldMat);
      shieldRim.position.set(0, -0.02, 0.542);
      body.add(shieldRim);
    } else if (heroId === "illuzyonist") {
      // Tall purple-violet magician top-hat with gold star band + small cape collar
      const hatMat = new THREE.MeshStandardMaterial({
        color: 0x6f42c1,
        roughness: 0.62,
        bumpMap: this.fabricBumpTexture,
        bumpScale: 0.015,
      });
      const hatGroup = new THREE.Group();
      hatGroup.position.set(0, 0.47, 0.02);
      hatGroup.rotation.z = -0.04;

      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.36, 0.036, 24), hatMat);
      brim.castShadow = true;
      hatGroup.add(brim);

      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.21, 0.44, 22), hatMat);
      crown.position.y = 0.23;
      crown.castShadow = true;
      hatGroup.add(crown);

      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.22, 0.075, 22), goldMat);
      band.position.y = 0.06;
      hatGroup.add(band);

      // Gold star emblem on front of hat band
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.058, 0), goldMat);
      star.scale.set(1, 1, 0.4);
      star.position.set(0, 0.08, 0.235);
      hatGroup.add(star);

      head.add(hatGroup);

      // Small purple cape collar around shoulders + gold clasp
      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(0.34, 0.075, 10, 22, Math.PI * 1.4),
        hatMat
      );
      collar.rotation.x = Math.PI / 2 - 0.12;
      collar.rotation.z = Math.PI * 0.8;
      collar.position.set(0, 0.31, -0.02);
      body.add(collar);

      const clasp = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), goldMat);
      clasp.position.set(0, 0.25, 0.36);
      body.add(clasp);
    } else if (heroId === "dilekci") {
      // Golden mystic turban with a glowing emerald jewel on the front
      const turbanMat1 = new THREE.MeshStandardMaterial({
        color: 0xf4c44e,
        roughness: 0.58,
        bumpMap: this.fabricBumpTexture,
        bumpScale: 0.02,
      });
      const turbanMat2 = new THREE.MeshStandardMaterial({
        color: 0xffe082,
        roughness: 0.55,
      });
      const emeraldMat = new THREE.MeshStandardMaterial({
        color: 0x2ecc71,
        emissive: 0x16a085,
        emissiveIntensity: 0.85,
        roughness: 0.14,
        metalness: 0.2,
      });

      const baseWrap = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.13, 12, 24), turbanMat1);
      baseWrap.rotation.x = Math.PI / 2 + 0.08;
      baseWrap.position.set(0, 0.36, 0.01);
      baseWrap.castShadow = true;
      head.add(baseWrap);

      const topDome = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 14), turbanMat2);
      topDome.scale.set(1.06, 0.72, 1.04);
      topDome.position.set(0, 0.44, 0);
      topDome.castShadow = true;
      head.add(topDome);

      const crossWrap = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.08, 10, 20), turbanMat1);
      crossWrap.rotation.x = Math.PI / 2 - 0.35;
      crossWrap.rotation.y = 0.28;
      crossWrap.position.set(0, 0.43, 0.02);
      head.add(crossWrap);

      // Gold bezel + glowing emerald jewel on front
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 8, 16), goldMat);
      bezel.position.set(0, 0.39, 0.44);
      head.add(bezel);

      const jewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), emeraldMat);
      jewel.scale.set(0.85, 1.15, 0.55);
      jewel.position.set(0, 0.39, 0.45);
      head.add(jewel);

      // Little cream feather rising behind jewel
      const feather = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.26, 8), turbanMat2);
      feather.position.set(0, 0.62, 0.37);
      feather.rotation.x = -0.22;
      head.add(feather);
    } else if (heroId === "istifci") {
      // Explorer safari hat + cozy green-gold satchel strap
      const safariMat = new THREE.MeshStandardMaterial({
        color: 0xd9b97e,
        roughness: 0.78,
        bumpMap: this.fabricBumpTexture,
        bumpScale: 0.018,
      });
      const oliveMat = new THREE.MeshStandardMaterial({
        color: 0x4f7d58,
        roughness: 0.74,
      });

      const hatGroup = new THREE.Group();
      hatGroup.position.set(0, 0.47, 0.03);
      hatGroup.rotation.x = -0.05;

      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.4, 0.036, 24), safariMat);
      brim.scale.set(0.92, 1, 1.14);
      brim.castShadow = true;
      hatGroup.add(brim);

      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.26, 18, 14), safariMat);
      crown.scale.set(0.98, 0.76, 1.06);
      crown.position.y = 0.12;
      crown.castShadow = true;
      hatGroup.add(crown);

      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.265, 0.068, 22), oliveMat);
      band.position.y = 0.045;
      hatGroup.add(band);

      head.add(hatGroup);

      // Cozy green-gold diagonal satchel strap across chest
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.048, 8, 28), oliveMat);
      strap.scale.set(1.06, 1.15, 0.94);
      strap.rotation.y = Math.PI / 2;
      strap.rotation.x = 0.58;
      strap.position.set(0, -0.08, 0.04);
      body.add(strap);

      // Gold satchel buckle on chest
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.04), goldMat);
      buckle.position.set(0.14, 0.02, 0.49);
      buckle.rotation.z = -0.5;
      body.add(buckle);
    } else if (heroId === "doktor") {
      // Crisp white nurse/doctor cap with coral-pink cross + pastel stethoscope around neck
      const whiteMat = new THREE.MeshStandardMaterial({
        color: 0xfffdf9,
        roughness: 0.45,
      });
      const coralMat = new THREE.MeshStandardMaterial({
        color: 0xff6b7a,
        roughness: 0.38,
      });
      const tubeMat = new THREE.MeshStandardMaterial({
        color: 0x7ac7ee,
        roughness: 0.42,
      });
      const silverMat = new THREE.MeshStandardMaterial({
        color: 0xdce4e8,
        roughness: 0.22,
        metalness: 0.75,
      });

      const capGroup = new THREE.Group();
      capGroup.position.set(0, 0.45, 0.06);
      capGroup.rotation.x = 0.16;

      const capBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.22, 0.24), whiteMat);
      capBody.castShadow = true;
      capGroup.add(capBody);

      // Coral-pink cross on cap front
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.03), coralMat);
      crossH.position.set(0, 0, 0.125);
      capGroup.add(crossH);
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.14, 0.03), coralMat);
      crossV.position.set(0, 0, 0.125);
      capGroup.add(crossV);

      head.add(capGroup);

      // Pastel stethoscope around neck + silver chestpiece
      const neckLoop = new THREE.Mesh(
        new THREE.TorusGeometry(0.28, 0.026, 8, 22, Math.PI * 1.45),
        tubeMat
      );
      neckLoop.rotation.x = Math.PI / 2 + 0.12;
      neckLoop.rotation.z = Math.PI * 0.78;
      neckLoop.position.set(0, 0.34, 0.03);
      body.add(neckLoop);

      const dropTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 8), tubeMat);
      dropTube.position.set(0.06, 0.14, 0.42);
      dropTube.rotation.z = 0.18;
      body.add(dropTube);

      const chestPiece = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 16), silverMat);
      chestPiece.rotation.x = Math.PI / 2;
      chestPiece.position.set(0.02, -0.02, 0.49);
      body.add(chestPiece);
    } else if (heroId === "copcu") {
      // Warm amber/brown scavenger cap + tiny goggles on brow + side leather satchel
      const capMat = new THREE.MeshStandardMaterial({
        color: 0xb87333,
        roughness: 0.78,
        bumpMap: this.fabricBumpTexture,
        bumpScale: 0.02,
      });
      const leatherMat = new THREE.MeshStandardMaterial({
        color: 0x6b4222,
        roughness: 0.68,
        bumpMap: this.fabricBumpTexture,
        bumpScale: 0.016,
      });
      const patchMat = new THREE.MeshStandardMaterial({
        color: 0xe6a852,
        roughness: 0.8,
      });
      const brassMat = new THREE.MeshStandardMaterial({
        color: 0xd99b38,
        roughness: 0.3,
        metalness: 0.68,
      });
      const lensMat = new THREE.MeshPhysicalMaterial({
        color: 0x76d6c8,
        roughness: 0.12,
        metalness: 0.15,
        clearcoat: 1.0,
      });

      // Scavenger cap dome + forward brim + stitched patch
      const capDome = new THREE.Mesh(
        new THREE.SphereGeometry(0.445, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
        capMat
      );
      capDome.position.set(0, 0.15, -0.01);
      capDome.castShadow = true;
      head.add(capDome);

      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.042, 0.28), leatherMat);
      brim.position.set(0, 0.21, 0.41);
      brim.rotation.x = 0.14;
      brim.castShadow = true;
      head.add(brim);

      const patch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.03), patchMat);
      patch.position.set(-0.22, 0.42, 0.2);
      patch.rotation.z = 0.42;
      patch.rotation.y = -0.5;
      head.add(patch);

      // Tiny scavenger goggles resting on cap brow
      const goggleStrap = new THREE.Mesh(new THREE.TorusGeometry(0.435, 0.026, 8, 24), leatherMat);
      goggleStrap.rotation.x = Math.PI / 2 + 0.12;
      goggleStrap.position.set(0, 0.27, 0.02);
      head.add(goggleStrap);

      for (const side of [-1, 1]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.02, 8, 18), brassMat);
        rim.position.set(side * 0.14, 0.305, 0.415);
        rim.rotation.y = side * 0.24;
        rim.rotation.x = -0.18;
        head.add(rim);

        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.022, 14), lensMat);
        lens.rotation.x = Math.PI / 2 - 0.18;
        lens.rotation.z = -side * 0.24;
        lens.position.set(side * 0.14, 0.305, 0.412);
        head.add(lens);
      }

      const goggleBridge = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.024, 0.024), leatherMat);
      goggleBridge.position.set(0, 0.31, 0.435);
      head.add(goggleBridge);

      // Crossbody strap + small side satchel pouch
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.04, 8, 26), leatherMat);
      strap.scale.set(1.04, 1.14, 0.94);
      strap.rotation.y = Math.PI / 2;
      strap.rotation.x = -0.55;
      strap.position.set(0, -0.08, 0.03);
      body.add(strap);

      const satchel = new THREE.Group();
      satchel.position.set(0.5, -0.22, -0.06);
      satchel.rotation.y = 0.22;
      satchel.rotation.z = -0.1;

      const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.3), capMat);
      pouch.castShadow = true;
      satchel.add(pouch);

      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.31), leatherMat);
      flap.position.set(0.01, 0.09, 0);
      satchel.add(flap);

      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.07), brassMat);
      clasp.position.set(0.125, 0.03, 0);
      satchel.add(clasp);

      body.add(satchel);
    } else if (heroId === "diplomat") {
      // Sleek navy & gold mini top hat + golden monocle + diplomat bow-tie & lapel pin
      const navyMat = new THREE.MeshStandardMaterial({
        color: 0x1e3557,
        roughness: 0.46,
        bumpMap: this.fabricBumpTexture,
        bumpScale: 0.012,
      });
      const bowMat = new THREE.MeshStandardMaterial({
        color: 0x264470,
        roughness: 0.42,
      });
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: 0xdff4ff,
        transparent: true,
        opacity: 0.38,
        roughness: 0.06,
        clearcoat: 1.0,
      });

      // Jaunty navy & gold mini top hat
      const hatGroup = new THREE.Group();
      hatGroup.position.set(0.05, 0.45, 0.03);
      hatGroup.rotation.z = -0.12;

      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.33, 0.032, 24), navyMat);
      brim.castShadow = true;
      hatGroup.add(brim);

      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.19, 0.33, 22), navyMat);
      crown.position.y = 0.17;
      crown.castShadow = true;
      hatGroup.add(crown);

      const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.204, 0.198, 0.062, 22), goldMat);
      hatBand.position.y = 0.048;
      hatGroup.add(hatBand);

      head.add(hatGroup);

      // Golden monocle over right eye with delicate chain accents
      const monocleRim = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.015, 8, 22), goldMat);
      monocleRim.position.set(0.185, 0.105, 0.485);
      head.add(monocleRim);

      const monocleLens = new THREE.Mesh(new THREE.CircleGeometry(0.088, 18), glassMat);
      monocleLens.position.set(0.185, 0.105, 0.484);
      head.add(monocleLens);

      for (let i = 0; i < 3; i++) {
        const bead = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), goldMat);
        bead.position.set(0.28 + i * 0.016, 0.04 - i * 0.065, 0.46 - i * 0.025);
        head.add(bead);
      }

      // Sleek diplomat bow-tie at collar
      const bowGroup = new THREE.Group();
      bowGroup.position.set(0, 0.25, 0.44);
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.15, 4), bowMat);
        wing.scale.set(0.55, 1, 1);
        wing.rotation.z = side * (Math.PI / 2);
        wing.position.set(side * 0.08, 0, 0);
        bowGroup.add(wing);
      }
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), goldMat);
      knot.scale.set(0.95, 1.05, 0.75);
      bowGroup.add(knot);
      body.add(bowGroup);

      // Golden diplomat lapel pin on chest
      const lapelPin = new THREE.Mesh(new THREE.OctahedronGeometry(0.048, 0), goldMat);
      lapelPin.scale.set(1, 1, 0.45);
      lapelPin.position.set(-0.2, 0.14, 0.455);
      body.add(lapelPin);
    }

    // Tag all costume meshes with visualIndex so raycasting hits still select this seat
    head.traverse((obj) => {
      obj.userData.visualIndex = rig.visualIndex;
    });
    body.traverse((obj) => {
      obj.userData.visualIndex = rig.visualIndex;
    });
  }

  private rebuildMiniHand(rig: SeatRig, count: number) {
    if (rig.currentHandCount === count) return;
    rig.currentHandCount = count;
    while (rig.miniHandGroup.children.length > 0) {
      rig.miniHandGroup.remove(rig.miniHandGroup.children[0]);
    }
    const clamped = Math.min(Math.max(0, count), 7);
    if (clamped === 0) return;

    const spread = Math.min(0.65, clamped * 0.13);
    for (let i = 0; i < clamped; i++) {
      const t = clamped === 1 ? 0 : i / (clamped - 1) - 0.5;
      const m = new THREE.Mesh(this.miniCardGeo, this.miniCardMat);
      m.position.set(t * 0.42, -Math.abs(t) * 0.05, i * 0.012);
      m.rotation.z = -t * spread;
      m.rotation.x = -0.22;
      m.castShadow = true;
      rig.miniHandGroup.add(m);
    }
  }

  private computeVisualSlotOrder(n: number): number[] {
    // Spread n players evenly among the 6 seats, always putting seat 0 (mySeat) at visualIndex 0
    if (n === 6) return [0, 1, 2, 3, 4, 5];
    if (n === 5) return [0, 1, 2, 4, 5];
    if (n === 4) return [0, 1, 3, 5];
    return [0, 2, 4]; // 3 players
  }

  updateGameState(game: GameView | null, uiMode: UiMode) {
    this.currentGame = game;
    this.currentUiMode = uiMode;
    this.seatMapToVisual.clear();
    this.visualToSeat.clear();

    if (!game) {
      // Landing / Lobby preview: show all 6 koalas sitting happily around the cozy table!
      this.seats.forEach((rig) => {
        rig.koalaGroup.visible = true;
        rig.slotGroup.visible = true;
        rig.slotCardMesh.visible = false;
        rig.turnRingMat.opacity = 0;
        rig.selectRingMat.opacity = 0;
        rig.thinkGroup.visible = false;
        rig.muteRing.visible = false;
        this.setSeatHeroCostume(rig, null);
        this.rebuildMiniHand(rig, 4);
      });
      this.deckStackMesh.visible = true;
      this.discardMesh.visible = false;
      return;
    }

    const order = this.computeVisualSlotOrder(game.n);
    const mySeat = game.mySeat >= 0 ? game.mySeat : 0;
    for (let offset = 0; offset < game.n; offset++) {
      const seatIdx = (mySeat + offset) % game.n;
      const visIdx = order[offset];
      this.seatMapToVisual.set(seatIdx, visIdx);
      this.visualToSeat.set(visIdx, seatIdx);
    }

    // Update deck height & discard pile
    const deckScaleY = Math.max(0.15, Math.min(1.4, game.deckCount / 40));
    this.deckStackMesh.scale.y = deckScaleY;
    this.deckStackMesh.position.y = 0.14 * deckScaleY;
    this.deckStackMesh.visible = game.deckCount > 0;

    if (game.discardCount > 0) {
      this.discardMesh.visible = true;
      const topTex = game.topDiscard ? this.getCardTexture(game.topDiscard) : this.cardBackTexture;
      if (this.discardMat.map !== topTex) {
        this.discardMat.map = topTex;
        this.discardMat.needsUpdate = true;
      }
    } else {
      this.discardMesh.visible = false;
    }

    // Update each of the 6 visual seats
    for (const rig of this.seats) {
      const seatIdx = this.visualToSeat.get(rig.visualIndex);
      if (seatIdx === undefined) {
        rig.koalaGroup.visible = false;
        rig.slotGroup.visible = false;
        rig.turnRingMat.opacity = 0;
        rig.selectRingMat.opacity = 0;
        rig.thinkGroup.visible = false;
        continue;
      }

      const seat = game.seats[seatIdx];
      rig.koalaGroup.visible = true;
      rig.slotGroup.visible = true;

      // Update 3D Hero Costume dynamically whenever heroId changes
      this.setSeatHeroCostume(rig, seat.heroId ?? null);

      // Hide mini hand for front seat (since player sees their big fanned hand on screen), show for all others
      this.rebuildMiniHand(rig, rig.visualIndex === 0 ? 0 : seat.handCount);

      // Status slot 3D card
      if (seat.slot) {
        rig.slotCardMesh.visible = true;
        const showFace = seat.slot.known && seat.slot.id !== null;
        const key = showFace ? `face_${seat.slot.id}` : "back";
        if (rig.currentSlotCardKey !== key) {
          rig.currentSlotCardKey = key;
          const mats = rig.slotCardMesh.material as THREE.MeshStandardMaterial[];
          mats[2].map = showFace ? this.getCardTexture(seat.slot.id!) : this.cardBackTexture;
          mats[2].needsUpdate = true;
        }
        rig.muteRing.visible = seat.slot.muted;
      } else {
        rig.slotCardMesh.visible = false;
        rig.muteRing.visible = false;
        rig.currentSlotCardKey = "";
      }

      // Selectable & swap highlight
      const isSelectable = Boolean(
        uiMode && "valid" in uiMode && uiMode.valid.includes(seatIdx)
      );
      const isPicked = Boolean(
        uiMode &&
          (uiMode.type === "action_target" || uiMode.type === "hero_diplomat_swap") &&
          uiMode.picked.includes(seatIdx)
      );
      if (isPicked) {
        rig.selectRingMat.color.setHex(0xf2b93b);
        rig.selectRingMat.opacity = 0.85;
      } else if (isSelectable) {
        rig.selectRingMat.color.setHex(0x9b72f2);
        rig.selectRingMat.opacity = 0.75;
      } else {
        rig.selectRingMat.opacity = 0;
      }
    }
  }

  triggerEvent(ev: VisualEvent) {
    if (ev.type === "thinking") {
      this.thinkingSeat = ev.seat;
      return;
    }

    if (ev.type === "draw") {
      const visIdx = this.seatMapToVisual.get(ev.seat);
      if (visIdx === undefined) return;
      const rig = this.seats[visIdx];
      const count = Math.min(ev.count, 3);
      for (let i = 0; i < count; i++) {
        window.setTimeout(() => {
          const start = this.deckGroup.position.clone().add(new THREE.Vector3(0, 0.25, 0));
          const end =
            visIdx === 0
              ? new THREE.Vector3(0, 1.3, 5.2)
              : rig.koalaGroup.position.clone().add(new THREE.Vector3(0, 0.45, 0));
          this.spawnFlyingCard(start, end, this.cardBackTexture, 0.42);
        }, i * 110);
      }
      return;
    }

    if (ev.type === "play_action" || ev.type === "discard") {
      const visIdx = this.seatMapToVisual.get(ev.seat);
      if (visIdx === undefined) return;
      const rig = this.seats[visIdx];
      const start =
        visIdx === 0
          ? new THREE.Vector3(0, 1.1, 4.4)
          : rig.koalaGroup.position.clone().add(new THREE.Vector3(0, 0.55, 0));
      const end = this.discardMesh.position.clone().add(new THREE.Vector3(0, 0.14, 0));
      const tex = ev.cid ? this.getCardTexture(ev.cid) : this.cardBackTexture;
      this.spawnFlyingCard(start, end, tex, 0.58, 1.75, 0.9, 0);
      return;
    }

    if (ev.type === "play_status") {
      const fromVis = this.seatMapToVisual.get(ev.seat);
      const toVis = this.seatMapToVisual.get(ev.ownerSeat);
      if (fromVis === undefined || toVis === undefined) return;
      const fromRig = this.seats[fromVis];
      const toRig = this.seats[toVis];
      const start =
        fromVis === 0
          ? new THREE.Vector3(0, 1.1, 4.4)
          : fromRig.koalaGroup.position.clone().add(new THREE.Vector3(0, 0.55, 0));
      const end = toRig.slotGroup.position.clone().add(new THREE.Vector3(0, 0.08, 0));
      const tex = ev.visible ? this.getCardTexture(ev.cid) : this.cardBackTexture;
      this.spawnFlyingCard(start, end, tex, 0.54, 1.55, 0.6, 0);
      return;
    }

    if (ev.type === "reveal_slot") {
      const visIdx = this.seatMapToVisual.get(ev.seat);
      if (visIdx === undefined) return;
      const rig = this.seats[visIdx];
      rig.flipTimer = 0.68;
      if (ev.cid) {
        const mats = rig.slotCardMesh.material as THREE.MeshStandardMaterial[];
        mats[2].map = this.getCardTexture(ev.cid);
        mats[2].needsUpdate = true;
        rig.currentSlotCardKey = `face_${ev.cid}`;
      }
      return;
    }

    if (ev.type === "destroy_slot") {
      const visIdx = this.seatMapToVisual.get(ev.seat);
      if (visIdx === undefined) return;
      const rig = this.seats[visIdx];
      rig.destroyFlashTimer = 0.65;
      const start = rig.slotGroup.position.clone().add(new THREE.Vector3(0, 0.12, 0));
      const end = this.discardMesh.position.clone().add(new THREE.Vector3(0, 0.16, 0));
      const tex = ev.visible && ev.cid ? this.getCardTexture(ev.cid) : this.cardBackTexture;
      this.spawnFlyingCard(start, end, tex, 0.66, 2.05, Math.PI * 2.2, Math.PI * 0.6);
      return;
    }

    if (ev.type === "swap") {
      const visA = this.seatMapToVisual.get(ev.seatA);
      const visB = this.seatMapToVisual.get(ev.seatB);
      if (visA === undefined || visB === undefined) return;
      const posA = this.seats[visA].slotGroup.position.clone().add(new THREE.Vector3(0, 0.12, 0));
      const posB = this.seats[visB].slotGroup.position.clone().add(new THREE.Vector3(0, 0.12, 0));
      this.spawnFlyingCard(posA, posB, this.cardBackTexture, 0.56, 1.45, Math.PI, 0);
      this.spawnFlyingCard(posB, posA, this.cardBackTexture, 0.56, 1.85, -Math.PI, 0);
      return;
    }

    if (ev.type === "shift") {
      if (!this.currentGame) return;
      for (const s of this.currentGame.seats) {
        if (!s.slot) continue;
        const fromVis = this.seatMapToVisual.get(s.seat);
        const toVis = this.seatMapToVisual.get((s.seat + 1) % this.currentGame.n);
        if (fromVis === undefined || toVis === undefined) continue;
        const pFrom = this.seats[fromVis].slotGroup.position.clone().add(new THREE.Vector3(0, 0.1, 0));
        const pTo = this.seats[toVis].slotGroup.position.clone().add(new THREE.Vector3(0, 0.1, 0));
        this.spawnFlyingCard(pFrom, pTo, this.cardBackTexture, 0.52, 1.15, 0.6, 0);
      }
      return;
    }

    if (ev.type === "hit") {
      const visIdx = this.seatMapToVisual.get(ev.seat);
      if (visIdx !== undefined) this.seats[visIdx].hitTimer = 0.55;
      return;
    }

    if (ev.type === "heal") {
      const visIdx = this.seatMapToVisual.get(ev.seat);
      if (visIdx !== undefined) this.seats[visIdx].healTimer = 0.6;
      return;
    }

    if (ev.type === "win") {
      const visIdx = this.seatMapToVisual.get(ev.seat);
      if (visIdx !== undefined) {
        this.seats[visIdx].celebrateTimer = 2.2;
        this.spawnConfetti(this.seats[visIdx].koalaGroup.position);
      }
      return;
    }
  }

  private spawnFlyingCard(
    start: THREE.Vector3,
    end: THREE.Vector3,
    tex: THREE.Texture,
    duration: number,
    peakHeight = 1.45,
    spinY = 0.6,
    spinZ = 0
  ) {
    const topMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.38,
      emissive: 0x262626,
      emissiveIntensity: 0.18,
    });
    const mesh = new THREE.Mesh(this.flyingCardGeo, [
      this.flyingCardSideMat,
      this.flyingCardSideMat,
      topMat,
      this.flyingCardBackMat,
      this.flyingCardSideMat,
      this.flyingCardSideMat,
    ]);
    mesh.castShadow = true;
    mesh.position.copy(start);
    this.scene.add(mesh);

    const control = start.clone().lerp(end, 0.5);
    control.y += peakHeight;

    this.flyingCards.push({
      mesh,
      start,
      control,
      end,
      startRot: new THREE.Euler(0.38, Math.random() * 0.4 - 0.2, 0),
      endRot: new THREE.Euler(0, Math.random() * 0.2 - 0.1, 0),
      spinY,
      spinZ,
      elapsed: 0,
      duration,
    });
  }

  private spawnConfetti(origin: THREE.Vector3) {
    const colors = [0xff8a7a, 0x6dd5b0, 0xffd56b, 0xc0a6f0, 0x7ac7ee, 0xffb3c6];
    const geo = new THREE.PlaneGeometry(0.14, 0.09);
    for (let i = 0; i < 48; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[i % colors.length],
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(
        origin.x + (Math.random() - 0.5) * 1.2,
        origin.y + 1.2 + Math.random() * 0.8,
        origin.z + (Math.random() - 0.5) * 1.2
      );
      this.scene.add(mesh);
      this.confetti.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 3.2,
          2.2 + Math.random() * 2.4,
          (Math.random() - 0.5) * 3.2
        ),
        rotVel: new THREE.Vector3(
          Math.random() * 7,
          Math.random() * 7,
          Math.random() * 7
        ),
        life: 2.0 + Math.random() * 0.8,
      });
    }
  }

  private handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handlePointerMove = (e: PointerEvent) => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.targetCamOffset.set(nx * 0.35, ny * 0.18);
  };

  private handleClick = (e: MouseEvent) => {
    if (!this.currentGame || !this.currentUiMode || !("valid" in this.currentUiMode)) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const targets: THREE.Object3D[] = [];
    for (const rig of this.seats) {
      if (rig.koalaGroup.visible) {
        targets.push(rig.koalaGroup, rig.slotGroup);
      }
    }
    const hits = this.raycaster.intersectObjects(targets, true);
    if (hits.length > 0) {
      const visIdx = hits[0].object.userData.visualIndex as number | undefined;
      if (visIdx !== undefined) {
        const seatIdx = this.visualToSeat.get(visIdx);
        if (seatIdx !== undefined && this.currentUiMode.valid.includes(seatIdx)) {
          this.onSeatClickCb(seatIdx);
        }
      }
    }
  };

  private animate = () => {
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;

    // Gentle camera parallax (closer & larger view of the cozy 3D table)
    this.currentCamOffset.lerp(this.targetCamOffset, dt * 3.5);
    this.camera.position.set(
      this.currentCamOffset.x,
      7.1 + this.currentCamOffset.y * 0.35,
      8.6
    );
    this.camera.lookAt(0, -0.35, 0.65);

    // Gentle bamboo breeze sway
    for (const b of this.bambooStalks) {
      b.group.rotation.z = Math.sin(t * 0.85 + b.phase) * b.sway;
    }

    // Subtle floating dust motes
    if (this.ambientParticles) {
      this.ambientParticles.rotation.y = t * 0.025;
      this.ambientParticles.position.y = Math.sin(t * 0.5) * 0.12;
    }

    // Animate 6 seats
    for (const rig of this.seats) {
      if (!rig.koalaGroup.visible) continue;
      const seatIdx = this.visualToSeat.get(rig.visualIndex);
      const isTurn =
        this.currentGame !== null &&
        seatIdx !== undefined &&
        this.currentGame.cur === seatIdx &&
        this.currentGame.winner === null;
      const isThinking =
        seatIdx !== undefined && this.thinkingSeat === seatIdx && this.currentGame?.winner === null;

      // Gentle breathing bob
      const phase = rig.visualIndex * 1.1;
      let yOff = Math.sin(t * 2.1 + phase) * 0.032;
      let headTiltZ = Math.sin(t * 1.3 + phase) * 0.045;
      let headTiltX = 0;

      if (isTurn) {
        yOff += Math.abs(Math.sin(t * 3.8)) * 0.075;
        headTiltX = 0.08;
        rig.turnRingMat.opacity = 0.45 + Math.sin(t * 4.5) * 0.2;
      } else {
        rig.turnRingMat.opacity = Math.max(0, rig.turnRingMat.opacity - dt * 3);
      }

      if (isThinking) {
        headTiltZ = Math.sin(t * 3.4) * 0.18;
        rig.thinkGroup.visible = true;
        rig.thinkGroup.lookAt(this.camera.position);
        rig.thinkDots.forEach((dot, i) => {
          dot.position.y = Math.sin(t * 5.2 - i * 0.7) * 0.08;
        });
      } else {
        rig.thinkGroup.visible = false;
      }

      // Hit recoil
      if (rig.hitTimer > 0) {
        rig.hitTimer = Math.max(0, rig.hitTimer - dt);
        const wobble = Math.sin(rig.hitTimer * 36) * rig.hitTimer * 0.4;
        headTiltZ += wobble;
        yOff -= rig.hitTimer * 0.12;
      }

      // Heal happy hop
      if (rig.healTimer > 0) {
        rig.healTimer = Math.max(0, rig.healTimer - dt);
        yOff += Math.sin((rig.healTimer / 0.6) * Math.PI) * 0.24;
      }

      // Winner celebration jump (energetic bounce that tapers smoothly as it ends)
      if (rig.celebrateTimer > 0) {
        rig.celebrateTimer = Math.max(0, rig.celebrateTimer - dt);
        const damp = Math.min(1, rig.celebrateTimer / 0.45);
        yOff += Math.abs(Math.sin(t * 6.5)) * 0.34 * damp;
        headTiltZ = Math.sin(t * 6.5) * 0.18 * damp;
      }

      rig.koalaGroup.position.y = rig.baseY + yOff;
      rig.headGroup.rotation.z = headTiltZ;
      rig.headGroup.rotation.x = headTiltX;

      // Lifelike periodic eye blinking & subtle ear twitch
      rig.blinkTimer -= dt;
      let blinkClosed = 0;
      if (rig.blinkTimer <= 0) {
        const bp = -rig.blinkTimer / 0.16;
        if (bp < 1) {
          blinkClosed = Math.sin(bp * Math.PI);
        } else {
          rig.blinkTimer = 2.6 + Math.random() * 2.8;
        }
      }
      rig.eyelids.forEach((lid) => {
        lid.rotation.x = -0.62 + blinkClosed * 1.05;
      });
      if (rig.ears.length === 2) {
        const earWiggle = Math.sin(t * 2.4 + phase) * 0.03;
        rig.ears[0].rotation.z = 0.14 + earWiggle;
        rig.ears[1].rotation.z = -0.14 - earWiggle;
      }

      // Pulse selectable ring
      if (rig.selectRingMat.opacity > 0.01) {
        const s = 1 + Math.sin(t * 5.5) * 0.06;
        rig.selectRing.scale.set(s, s, 1);
      }

      // 3D Card Reveal Flip animation (face-down -> lifts -> flips 180° -> lands face-up!)
      if (rig.flipTimer > 0) {
        rig.flipTimer = Math.max(0, rig.flipTimer - dt);
        const p = 1 - rig.flipTimer / 0.68; // 0 -> 1
        const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        rig.slotCardMesh.position.y = 0.042 + Math.sin(p * Math.PI) * 0.78;
        rig.slotCardMesh.rotation.z = THREE.MathUtils.lerp(Math.PI, 0, ease);
        rig.slotGlowMat.color.setHex(0xffd65a);
        rig.slotGlowMat.opacity = 0.36 + Math.sin(p * Math.PI) * 0.58;
      } else {
        rig.slotCardMesh.position.y = 0.042;
        rig.slotCardMesh.rotation.z = 0;
        if (rig.destroyFlashTimer > 0) {
          rig.destroyFlashTimer = Math.max(0, rig.destroyFlashTimer - dt);
          const fp = rig.destroyFlashTimer / 0.65;
          rig.slotGlowMat.color.setHex(0xff6b5b);
          rig.slotGlowMat.opacity = 0.36 + Math.sin(fp * Math.PI) * 0.55;
        } else {
          rig.slotGlowMat.color.setHex(0xfff5d6);
          rig.slotGlowMat.opacity = 0.36;
        }
      }

      // Rotate mute halo gently
      if (rig.muteRing.visible) {
        rig.muteRing.position.y = 0.14 + Math.sin(t * 3) * 0.03;
      }
    }

    // Animate flying 3D cards
    for (let i = this.flyingCards.length - 1; i >= 0; i--) {
      const fc = this.flyingCards[i];
      fc.elapsed += dt;
      const p = Math.min(1, fc.elapsed / fc.duration);
      const ease = 1 - Math.pow(1 - p, 3);
      const inv = 1 - ease;
      // Quadratic Bezier
      fc.mesh.position
        .set(0, 0, 0)
        .addScaledVector(fc.start, inv * inv)
        .addScaledVector(fc.control, 2 * inv * ease)
        .addScaledVector(fc.end, ease * ease);

      fc.mesh.rotation.set(
        THREE.MathUtils.lerp(fc.startRot.x, fc.endRot.x, ease),
        THREE.MathUtils.lerp(fc.startRot.y, fc.endRot.y, ease) + Math.sin(ease * Math.PI) * fc.spinY,
        THREE.MathUtils.lerp(fc.startRot.z, fc.endRot.z, ease) + Math.sin(ease * Math.PI) * fc.spinZ
      );

      if (p >= 1) {
        this.scene.remove(fc.mesh);
        const mats = fc.mesh.material as THREE.Material[];
        if (mats[2]) mats[2].dispose();
        this.flyingCards.splice(i, 1);
      }
    }

    // Animate winner confetti
    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      c.life -= dt;
      c.vel.y -= 4.2 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.rotVel.x * dt;
      c.mesh.rotation.y += c.rotVel.y * dt;
      c.mesh.rotation.z += c.rotVel.z * dt;
      if (c.life <= 0 || c.mesh.position.y < -2.1) {
        this.scene.remove(c.mesh);
        (c.mesh.material as THREE.Material).dispose();
        this.confetti.splice(i, 1);
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.emitProjections();
  };

  private emitProjections() {
    if (!this.currentGame) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const out: ProjectedSeat[] = [];

    for (const rig of this.seats) {
      const seatIdx = this.visualToSeat.get(rig.visualIndex);
      if (seatIdx === undefined || !rig.koalaGroup.visible) continue;

      const yAnchor = rig.visualIndex === 0 ? 1.25 : rig.visualIndex === 3 ? 1.66 : 1.54;
      const headPos = rig.koalaGroup.position
        .clone()
        .add(new THREE.Vector3(0, yAnchor, 0));
      headPos.project(this.camera);

      const slotPos = rig.slotGroup.position.clone().add(new THREE.Vector3(0, 0.15, 0));
      slotPos.project(this.camera);

      out.push({
        seatIndex: seatIdx,
        x: (headPos.x * 0.5 + 0.5) * w,
        y: (-headPos.y * 0.5 + 0.5) * h,
        slotX: (slotPos.x * 0.5 + 0.5) * w,
        slotY: (-slotPos.y * 0.5 + 0.5) * h,
        visible: headPos.z < 1,
      });
    }
    this.onProjectionsCb(out);
  }

  dispose() {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.handleResize);
    this.renderer.domElement.removeEventListener("pointermove", this.handlePointerMove);
    this.renderer.domElement.removeEventListener("click", this.handleClick);
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
