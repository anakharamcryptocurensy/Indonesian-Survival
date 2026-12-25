import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { AssetLoader, type PropModelKey } from './AssetLoader.ts';
import {
  AtmosphereController,
  TIME_MODES,
  TIME_MODE_LABELS,
  type TimeOfDayMode,
} from './Atmosphere.ts';
import { AudioSynth } from './AudioSynth.ts';
import { CameraRig } from './CameraRig.ts';
import { InputController } from './InputController.ts';
import {
  SOLO_LANDMARKS,
  WEAPONS,
  WEAPON_ORDER,
  WORLD_BOUNDS,
} from './SoloMapData.ts';
import { buildSoloWorld, type SoloWorldRefs } from './SoloWorld.ts';
import type {
  AnimatedActor,
  CharacterAnimState,
  CitizenEntity,
  ColliderBox,
  EnemyEntity,
  FasumProgress,
  InteractableZone,
  MissionStage,
  PlayerState,
  SaveData,
  VehicleEntity,
  VehicleKind,
  WeaponId,
} from './types.ts';
import { GameHUD, type ShopItem } from '../ui/HUD.ts';

const SAVE_KEY = 'indonesian_survival_solo_v2';

const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.07 },
    uSaturation: { value: 1.08 },
    uVignette: { value: 0.24 },
    uShadowTint: { value: new THREE.Vector3(0.95, 0.98, 1.06) },
    uHighlightTint: { value: new THREE.Vector3(1.06, 1.01, 0.93) },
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
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignette;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col = (col - 0.5) * uContrast + 0.5;
      vec3 tint = mix(uShadowTint, uHighlightTint, smoothstep(0.18, 0.82, luma));
      col *= tint;
      vec2 d = vUv - 0.5;
      float vig = 1.0 - smoothstep(0.45, 1.25, length(d) * 1.42) * uVignette;
      gl_FragColor = vec4(clamp(col * vig, 0.0, 1.0), tex.a);
    }
  `,
};

interface TrafficVehicle {
  mesh: THREE.Object3D;
  axis: 'x' | 'z';
  x: number;
  z: number;
  rotY: number;
  baseSpeed: number;
  curSpeed: number;
  dir: number;
  minCoord: number;
  maxCoord: number;
  length: number;
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
}

interface ProjectileEntity {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  life: number;
}

const WEAPON_PROP_KEY: Record<Exclude<WeaponId, 'fists'>, PropModelKey> = {
  pentungan: 'senjata_pentungan',
  bambu_runcing: 'senjata_bambu',
  linggis: 'senjata_linggis',
  ketapel: 'senjata_ketapel',
};

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private gradePass: ShaderPass;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private atmosphere: AtmosphereController;
  private timeIndex = 0;
  private timer: THREE.Timer;
  private assets = new AssetLoader();
  private audio = new AudioSynth();
  private cameraRig = new CameraRig();
  private input: InputController;
  private hud: GameHUD;

  private world!: SoloWorldRefs;
  private playerActor!: AnimatedActor;
  private player: PlayerState = this.createInitialPlayer();
  private missionStage: MissionStage = 'work_pasar';
  private pungliCleared = 0;
  private fasum: FasumProgress = { puskesmas: false, tanggul: false, pju: false };
  private soloLiberated = false;

  private enemies: EnemyEntity[] = [];
  private citizens: CitizenEntity[] = [];
  private vehicles: VehicleEntity[] = [];
  private trafficVehicles: TrafficVehicle[] = [];
  private projectiles: ProjectileEntity[] = [];
  private impactFlashes: Array<{ mesh: THREE.Mesh; timer: number; maxTime: number }> = [];
  private motoHeadlight!: THREE.SpotLight;
  private motoHeadlightTarget = new THREE.Object3D();
  private motoBeamCone!: THREE.Mesh;
  private dustParticles: Array<{ mesh: THREE.Mesh; life: number; maxLife: number; vx: number; vz: number }> = [];
  private dustSpawnTimer = 0;
  private attachedWeaponObj: THREE.Object3D | null = null;

  private bataraX = -45;
  private bataraDir = 1;

  private paused = true;
  private hitStopTimer = 0;
  private oknumSpawnTimer = 0;
  private elapsedTime = 0;
  private frameCount = 0;
  private comboStep = 0;
  private activeAttackClip: CharacterAnimState = 'punch1';

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xd29778);
    this.scene.fog = new THREE.FogExp2(0xc88d73, 0.0038);

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.15, 360);

    this.hemiLight = new THREE.HemisphereLight(0xffcca3, 0x4d3a30, 1.18);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffb163, 2.65);
    this.sunLight.position.set(36, 16, 14);

    this.atmosphere = new AtmosphereController(this.renderer, this.scene);

    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(
        Math.max(128, Math.round(window.innerWidth * 0.25)),
        Math.max(128, Math.round(window.innerHeight * 0.25)),
      ),
      0.26,
      0.55,
      0.9,
    );
    const origBloomSetSize = this.bloomPass.setSize.bind(this.bloomPass);
    this.bloomPass.setSize = (w: number, h: number) => {
      origBloomSetSize(Math.max(128, Math.round(w * 0.25)), Math.max(128, Math.round(h * 0.25)));
    };
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.gradePass = new ShaderPass(CinematicGradeShader);
    this.composer.addPass(this.gradePass);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(768, 768);
    const sc = this.sunLight.shadow.camera;
    sc.near = 2;
    sc.far = 88;
    sc.left = -22;
    sc.right = 22;
    sc.top = 22;
    sc.bottom = -22;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.timer = new THREE.Timer();
    this.timer.connect(document);

    this.input = new InputController(canvas);

    this.hud = new GameHUD({
      hasSave: this.hasSaveData(),
      onStartNew: () => this.startNewGame(),
      onContinue: () => this.continueGame(),
      onBuyItem: (item) => this.handleBuyAngkringan(item),
      onSelectWeapon: (id) => this.equipWeapon(id, true),
      onSaveNow: () => {
        this.saveGame();
        this.hud.showToast('Progres tersimpan di browser!');
      },
      onResetGame: () => this.startNewGame(),
      onToggleMute: () => this.audio.toggleMute(),
      onCycleTimeOfDay: () => this.cycleTimeOfDay(),
      onModalChange: (open) => {
        this.paused = open;
        this.input.setBlocked(open);
        if (open) this.audio.updateMotorSound(false, 0);
      },
    });

    this.setupGlobalListeners();
  }

  public async init(): Promise<void> {
    await this.assets.preloadAll();
    this.world = buildSoloWorld(this.scene, this.assets);
    this.atmosphere.initEffects();
    this.setupMotoHeadlight();

    this.playerActor = this.assets.spawnCharacter('char_hero');
    this.scene.add(this.playerActor.root);
    this.equipWeapon(this.player.equippedWeapon, false);

    this.spawnVehicles();
    this.spawnTrafficVehicles();
    this.spawnCitizens();
    this.spawnInitialEnemies();
    this.applyTimeOfDay('sore');

    this.syncPlayerMesh();
    this.cameraRig.snapTo(this.player.x, this.player.y, this.player.z);

    if (import.meta.env.DEV) {
      const self = this;
      Object.assign(window, {
        __GAME_DEBUG__: {
          renderer: this.renderer,
          scene: this.scene,
          camera: this.camera,
          get player() {
            return self.player;
          },
          get paused() {
            return self.paused;
          },
          getMission: () => self.missionStage,
          getFasum: () => ({ ...self.fasum }),
          getEnemies: () => self.enemies,
          getVehicles: () => self.vehicles,
          getInteractables: () => self.world.interactables,
          setTimeOfDay: (mode: TimeOfDayMode) => self.applyTimeOfDay(mode),
          getTimeOfDay: () => self.atmosphere.mode,
          equipWeapon: (w: WeaponId) => {
            if (!self.player.unlockedWeapons.includes(w)) self.player.unlockedWeapons.push(w);
            self.equipWeapon(w, false);
          },
          teleport: (x: number, z: number) => {
            self.player.x = x;
            self.player.z = z;
            self.player.y = 0;
            self.player.vy = 0;
            self.syncPlayerMesh();
            self.cameraRig.snapTo(x, 0, z);
          },
          get frameCount() {
            return self.frameCount;
          },
        },
      });
    }

    this.renderer.setAnimationLoop(() => this.tick());
  }

  public cycleTimeOfDay(): void {
    this.timeIndex = (this.timeIndex + 1) % TIME_MODES.length;
    const mode = TIME_MODES[this.timeIndex];
    this.applyTimeOfDay(mode);
    this.hud.showToast(`Suasana: ${TIME_MODE_LABELS[mode]}`);
  }

  public applyTimeOfDay(mode: TimeOfDayMode): void {
    this.timeIndex = Math.max(0, TIME_MODES.indexOf(mode));
    if (this.world?.atmosphereRefs) {
      this.atmosphere.applyMode(mode, this.hemiLight, this.sunLight, this.world.atmosphereRefs);
    }

    const shortLabels: Record<TimeOfDayMode, string> = {
      sore: 'Sore',
      malam: 'Malam',
      siang: 'Siang',
    };
    this.hud.setTimeOfDayLabel(shortLabels[mode], TIME_MODE_LABELS[mode]);

    if (mode === 'malam') {
      this.bloomPass.strength = 0.38;
      this.bloomPass.threshold = 0.82;
      this.gradePass.uniforms.uContrast.value = 1.1;
      this.gradePass.uniforms.uSaturation.value = 1.1;
      this.gradePass.uniforms.uVignette.value = 0.32;
      (this.gradePass.uniforms.uShadowTint.value as THREE.Vector3).set(0.9, 0.96, 1.1);
      (this.gradePass.uniforms.uHighlightTint.value as THREE.Vector3).set(1.08, 1.0, 0.9);
    } else if (mode === 'sore') {
      this.bloomPass.strength = 0.28;
      this.bloomPass.threshold = 0.9;
      this.gradePass.uniforms.uContrast.value = 1.07;
      this.gradePass.uniforms.uSaturation.value = 1.08;
      this.gradePass.uniforms.uVignette.value = 0.24;
      (this.gradePass.uniforms.uShadowTint.value as THREE.Vector3).set(0.95, 0.97, 1.06);
      (this.gradePass.uniforms.uHighlightTint.value as THREE.Vector3).set(1.08, 1.01, 0.91);
    } else {
      this.bloomPass.strength = 0.2;
      this.bloomPass.threshold = 0.94;
      this.gradePass.uniforms.uContrast.value = 1.04;
      this.gradePass.uniforms.uSaturation.value = 1.05;
      this.gradePass.uniforms.uVignette.value = 0.16;
      (this.gradePass.uniforms.uShadowTint.value as THREE.Vector3).set(0.97, 0.99, 1.03);
      (this.gradePass.uniforms.uHighlightTint.value as THREE.Vector3).set(1.03, 1.01, 0.97);
    }

    const headIntensity = mode === 'malam' ? 3.8 : mode === 'sore' ? 2.1 : 0.4;
    const tailIntensity = mode === 'malam' ? 2.6 : mode === 'sore' ? 1.5 : 0.6;
    for (const tv of this.trafficVehicles) {
      tv.headlightMat.emissiveIntensity = headIntensity;
      tv.taillightMat.emissiveIntensity = tailIntensity;
    }

    this.sunLight.position.set(
      this.player.x + this.atmosphere.sunOffset.x,
      this.atmosphere.sunOffset.y,
      this.player.z + this.atmosphere.sunOffset.z,
    );
    this.sunLight.target.position.set(this.player.x, 0, this.player.z);
  }

  private createInitialPlayer(): PlayerState {
    return {
      x: SOLO_LANDMARKS.playerStart.x,
      y: 0,
      z: SOLO_LANDMARKS.playerStart.z,
      vx: 0,
      vy: 0,
      vz: 0,
      rotY: Math.PI, // Hadap Utara (-Z) lurus Jl. Jend. Sudirman ke Balai Kota & Pasar Gede
      hp: 100,
      maxHp: 100,
      hunger: 74,
      stamina: 100,
      money: 2000,
      support: 5,
      wanted: 0,
      wantedDecay: 0,
      koCount: 0,
      attackTimer: 0,
      attackKind: 'none',
      attackHitApplied: false,
      dodgeTimer: 0,
      invulnTimer: 0,
      coyoteTimer: 0,
      inVehicleId: null,
      onGround: true,
      equippedWeapon: 'fists',
      unlockedWeapons: ['fists'],
    };
  }

  private setupGlobalListeners(): void {
    window.addEventListener('resize', () => {
      const pr = Math.min(window.devicePixelRatio, 1.25);
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(pr);
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.composer.setPixelRatio(pr);
      this.composer.setSize(window.innerWidth, window.innerHeight);
      this.bloomPass.resolution.set(
        Math.max(128, Math.round(window.innerWidth * 0.25)),
        Math.max(128, Math.round(window.innerHeight * 0.25)),
      );
    });

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'KeyM' && !this.hud.isAnyModalOpen() && !this.paused) {
        this.paused = true;
        this.input.setBlocked(true);
        this.hud.openMapDialog(this.player, this.getMissionTargetPos(), this.missionStage, this.fasum);
      } else if (e.code === 'KeyT' && !this.hud.isAnyModalOpen() && !this.paused) {
        this.cycleTimeOfDay();
      } else if (e.code === 'Escape' && !this.hud.isAnyModalOpen() && !this.paused) {
        this.paused = true;
        this.input.setBlocked(true);
        this.hud.openPauseDialog();
      }
    });

    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.paused = true;
      this.audio.updateMotorSound(false, 0);
    });

    this.canvas.addEventListener('webglcontextrestored', () => {
      this.atmosphere.recreatePmremOnRestore();
      const pr = Math.min(window.devicePixelRatio, 1.25);
      this.composer.setPixelRatio(pr);
      this.composer.setSize(window.innerWidth, window.innerHeight);
      this.bloomPass.resolution.set(
        Math.max(128, Math.round(window.innerWidth * 0.25)),
        Math.max(128, Math.round(window.innerHeight * 0.25)),
      );
      if (!this.hud.isAnyModalOpen()) {
        this.paused = false;
      }
    });
  }

  private spawnVehicles(): void {
    const specs: Array<{
      id: string;
      kind: VehicleKind;
      name: string;
      asset: PropModelKey;
      paint?: string;
      x: number;
      z: number;
      rotY: number;
      maxSpeed: number;
      steerRate: number;
      radius: number;
      seatOffsetY: number;
    }> = [
      { id: 'motor_1', kind: 'motor', name: 'Motor Bebek Nusantara', asset: 'motor_bebek', x: 22.8, z: 9.0, rotY: Math.PI, maxSpeed: 18.5, steerRate: 2.8, radius: 0.62, seatOffsetY: 0 },
      { id: 'bike_1', kind: 'bike', name: 'Sepeda Onthel Solo', asset: 'sepeda_solo', x: 12.6, z: 18.5, rotY: Math.PI, maxSpeed: 11.8, steerRate: 3.6, radius: 0.48, seatOffsetY: 0.08 },
      { id: 'car_1', kind: 'car', name: 'Mobil MPV Solo', asset: 'mobil_indo', paint: '#1f4f82', x: 22.8, z: -4.5, rotY: Math.PI, maxSpeed: 23.5, steerRate: 2.15, radius: 1.05, seatOffsetY: -0.35 },
      { id: 'motor_2', kind: 'motor', name: 'Motor Pasar Gede', asset: 'motor_bebek', x: 23.2, z: -42.5, rotY: Math.PI, maxSpeed: 18.5, steerRate: 2.8, radius: 0.62, seatOffsetY: 0 },
      { id: 'bike_2', kind: 'bike', name: 'Sepeda Citywalk Ngarsopuro', asset: 'sepeda_solo', x: -34.0, z: 36.2, rotY: Math.PI / 2, maxSpeed: 11.8, steerRate: 3.6, radius: 0.48, seatOffsetY: 0.08 },
      { id: 'car_2', kind: 'car', name: 'Mobil Dinas Sriwedari', asset: 'mobil_indo', paint: '#b8322a', x: -78.0, z: 22.5, rotY: Math.PI / 2, maxSpeed: 23.5, steerRate: 2.15, radius: 1.05, seatOffsetY: -0.35 },
      { id: 'bike_3', kind: 'bike', name: 'Sepeda Alun-Alun Keraton', asset: 'sepeda_solo', x: 13.5, z: 54.0, rotY: 0, maxSpeed: 11.8, steerRate: 3.6, radius: 0.48, seatOffsetY: 0.08 },
      { id: 'car_3', kind: 'car', name: 'Mobil Pickup Solo Timur', asset: 'mobil_indo', paint: '#2e6b4e', x: 88.0, z: 18.0, rotY: 0, maxSpeed: 23.5, steerRate: 2.15, radius: 1.05, seatOffsetY: -0.35 },
    ];

    for (const s of specs) {
      const mesh = s.paint ? this.assets.spawnProp(s.asset, { car_paint: s.paint }) : this.assets.spawnProp(s.asset);
      mesh.position.set(s.x, 0, s.z);
      mesh.rotation.y = s.rotY;
      this.scene.add(mesh);
      this.vehicles.push({
        id: s.id,
        kind: s.kind,
        name: s.name,
        mesh,
        x: s.x,
        z: s.z,
        rotY: s.rotY,
        spawnX: s.x,
        spawnZ: s.z,
        spawnRotY: s.rotY,
        speed: 0,
        maxSpeed: s.maxSpeed,
        steerRate: s.steerRate,
        radius: s.radius,
        seatOffsetY: s.seatOffsetY,
        occupied: false,
      });
    }
  }

  private setupMotoHeadlight(): void {
    this.motoHeadlight = new THREE.SpotLight(0xffe7b3, 0, 38, Math.PI / 4.6, 0.58, 1.35);
    this.motoHeadlight.castShadow = false;
    this.scene.add(this.motoHeadlight);
    this.scene.add(this.motoHeadlightTarget);
    this.motoHeadlight.target = this.motoHeadlightTarget;

    const coneGeo = new THREE.CylinderGeometry(1.05, 0.07, 5.6, 14, 1, true);
    coneGeo.rotateX(Math.PI / 2);
    coneGeo.translate(0, 0, 2.8);

    const posAttr = coneGeo.getAttribute('position') as THREE.BufferAttribute;
    const colors = new Float32Array(posAttr.count * 3);
    for (let i = 0; i < posAttr.count; i++) {
      const z = posAttr.getZ(i);
      const t = THREE.MathUtils.clamp(1 - z / 5.6, 0, 1);
      const fade = t * t;
      colors[i * 3] = fade;
      colors[i * 3 + 1] = fade * 0.92;
      colors[i * 3 + 2] = fade * 0.72;
    }
    coneGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.motoBeamCone = new THREE.Mesh(coneGeo, coneMat);
    this.motoBeamCone.rotation.order = 'YXZ';
    this.motoBeamCone.visible = false;
    this.scene.add(this.motoBeamCone);
  }

  private spawnTrafficVehicles(): void {
    const specs: Array<{
      asset: 'mobil_indo' | 'motor_bebek' | 'sepeda_solo';
      paint?: string;
      axis: 'x' | 'z';
      x: number;
      z: number;
      dir: number;
      speed: number;
      minCoord: number;
      maxCoord: number;
      length: number;
    }> = [
      // Jl. Jenderal Sudirman (x = 14.5 southbound, x = 21.5 northbound)
      { asset: 'mobil_indo', paint: '#6e7d8f', axis: 'z', x: 21.5, z: 6, dir: -1, speed: 6.4, minCoord: -102, maxCoord: 88, length: 4.1 },
      { asset: 'mobil_indo', paint: '#7c2329', axis: 'z', x: 14.5, z: -60, dir: 1, speed: 5.8, minCoord: -102, maxCoord: 88, length: 4.1 },
      { asset: 'motor_bebek', axis: 'z', x: 20.4, z: -82, dir: -1, speed: 7.5, minCoord: -102, maxCoord: 88, length: 2.0 },
      // Jl. Brigjen Slamet Riyadi (z = 22.8 westbound, z = 29.2 eastbound)
      { asset: 'mobil_indo', paint: '#2d5a46', axis: 'x', x: -30, z: 29.2, dir: 1, speed: 6.6, minCoord: -126, maxCoord: 122, length: 4.1 },
      { asset: 'mobil_indo', paint: '#a8997c', axis: 'x', x: 64, z: 22.8, dir: -1, speed: 6.1, minCoord: -126, maxCoord: 122, length: 4.1 },
      { asset: 'sepeda_solo', axis: 'x', x: -50, z: 35.8, dir: 1, speed: 3.4, minCoord: -126, maxCoord: 122, length: 1.8 },
    ];

    for (const spec of specs) {
      const mesh = spec.paint
        ? this.assets.spawnProp(spec.asset, { car_paint: spec.paint })
        : this.assets.spawnProp(spec.asset);
      const rotY =
        spec.axis === 'z'
          ? spec.dir < 0
            ? Math.PI
            : 0
          : spec.dir > 0
            ? Math.PI / 2
            : -Math.PI / 2;
      mesh.position.set(spec.x, 0, spec.z);
      mesh.rotation.y = rotY;

      const bounds = new THREE.Box3().setFromObject(mesh);
      const size = new THREE.Vector3();
      bounds.getSize(size);

      const headlightMat = new THREE.MeshStandardMaterial({
        color: 0xfff8de,
        emissive: 0xffe49c,
        emissiveIntensity: 2.1,
        roughness: 0.2,
      });
      const taillightMat = new THREE.MeshStandardMaterial({
        color: 0xff5a5a,
        emissive: 0xff2222,
        emissiveIntensity: 1.5,
        roughness: 0.25,
      });

      this.scene.add(mesh);
      this.trafficVehicles.push({
        mesh,
        axis: spec.axis,
        x: spec.x,
        z: spec.z,
        rotY,
        baseSpeed: spec.speed,
        curSpeed: spec.speed,
        dir: spec.dir,
        minCoord: spec.minCoord,
        maxCoord: spec.maxCoord,
        length: spec.length,
        headlightMat,
        taillightMat,
      });
    }
  }

  private spawnCitizens(): void {
    const lanes: Array<{ axis: 'x' | 'z'; x: number; z: number; dir: number; minR: number; maxR: number }> = [
      { axis: 'z', x: 10.5, z: -10, dir: -1, minR: -44, maxR: 20 },
      { axis: 'z', x: 25.5, z: -18, dir: 1, minR: -44, maxR: 20 },
      { axis: 'x', x: -24, z: 36.8, dir: 1, minR: -104, maxR: 72 },
      { axis: 'x', x: 40, z: 35.6, dir: -1, minR: -104, maxR: 72 },
      { axis: 'z', x: -28.5, z: 54, dir: 1, minR: 38, maxR: 74 },
      { axis: 'z', x: 11.0, z: 72, dir: -1, minR: 48, maxR: 96 },
    ];
    for (const lane of lanes) {
      const actor = this.assets.spawnCharacter('char_warga');
      actor.root.position.set(lane.x, 0, lane.z);
      this.assets.setActorAnimation(actor, 'walk');
      this.scene.add(actor.root);
      this.citizens.push({
        actor,
        axis: lane.axis,
        x: lane.x,
        z: lane.z,
        rotY: lane.axis === 'z' ? (lane.dir > 0 ? 0 : Math.PI) : lane.dir > 0 ? Math.PI / 2 : -Math.PI / 2,
        speed: 1.55,
        dir: lane.dir,
        laneCoord: lane.axis === 'z' ? lane.x : lane.z,
        minRange: lane.minR,
        maxRange: lane.maxR,
      });
    }
  }

  private spawnInitialEnemies(): void {
    for (const e of this.enemies) {
      this.scene.remove(e.actor.root);
      if (e.telegraphMesh) this.scene.remove(e.telegraphMesh);
    }
    this.enemies = [];

    // 1. 3 Preman Pungli Pasar Gede
    const pungliSpots: Array<[string, number, number]> = [
      ['Preman Udin', 25.5, -48.0],
      ['Preman Tono', 32.0, -45.5],
      ['Preman Gembong', 20.5, -45.0],
    ];
    pungliSpots.forEach(([name, x, z], i) => {
      this.createEnemy({ id: `pungli_${i}`, kind: 'preman', name, x, z, hp: 65, speed: 3.8, damage: 9, tag: 'pungli' });
    });

    // 2. Pengawal Gudang Kartel Sudiroprajan
    this.createEnemy({ id: 'gudang_1', kind: 'preman', name: 'Centeng Gudang', x: 54, z: -57, hp: 75, speed: 4.1, damage: 11, tag: 'patrol' });
    this.createEnemy({ id: 'gudang_2', kind: 'oknum', name: 'Oknum Penjaga Gudang', x: 58, z: -60, hp: 85, speed: 4.4, damage: 13, tag: 'patrol' });

    // 3. Bos 1: Juragan Kartono & 2 Pengawal di Balai Kota Surakarta
    this.createEnemy({ id: 'guard_1', kind: 'oknum', name: 'Pengawal Elit Balai Kota', x: -1, z: -16, hp: 90, speed: 4.5, damage: 12, tag: 'boss_guard' });
    this.createEnemy({ id: 'guard_2', kind: 'oknum', name: 'Komandan Oknum', x: 8, z: -16, hp: 90, speed: 4.5, damage: 12, tag: 'boss_guard' });
    const boss1 = this.createEnemy({ id: 'boss_kartono', kind: 'boss', name: 'Juragan Kartono', x: 4, z: -18, hp: 320, speed: 4.3, damage: 20, tag: 'boss' });
    this.attachBossTelegraph(boss1);

    // 4. Penjaga Dapur SPPG MBG Penumping (Babak 4)
    this.createEnemy({ id: 'mbg_g1', kind: 'preman', name: 'Centeng Suplai MBG', x: -69, z: 85, hp: 85, speed: 4.1, damage: 12, tag: 'mbg_guard' });
    this.createEnemy({ id: 'mbg_g2', kind: 'oknum', name: 'Oknum Pengawas Dapur', x: -63, z: 86, hp: 95, speed: 4.4, damage: 13, tag: 'mbg_guard' });
    const bossMbg = this.createEnemy({ id: 'boss_mbg', kind: 'boss', name: 'Bandar Darmo (Korupsi MBG)', x: -66, z: 84, hp: 230, speed: 4.2, damage: 18, tag: 'mbg_boss' });
    this.attachBossTelegraph(bossMbg);

    // 5. Penjaga Gedung Koperasi Desa Merah Putih (Babak 5)
    this.createEnemy({ id: 'kop_g1', kind: 'preman', name: 'Preman Proyek KDKMP', x: 100, z: 50, hp: 95, speed: 4.2, damage: 13, tag: 'kopdes_guard' });
    this.createEnemy({ id: 'kop_g2', kind: 'oknum', name: 'Oknum Proyek Koperasi', x: 101, z: 58, hp: 105, speed: 4.4, damage: 14, tag: 'kopdes_guard' });
    const bossKop = this.createEnemy({ id: 'boss_kopdes', kind: 'boss', name: 'H. Subroto (Pemborong KDKMP)', x: 99, z: 54, hp: 250, speed: 4.2, damage: 19, tag: 'kopdes_boss' });
    this.attachBossTelegraph(bossKop);

    // 6. Penjaga 3 Fasilitas Umum (Puskesmas, Tanggul Kali Pepe, Taman PJU Manahan) + Bos Akhir Kartel di Benteng Vastenburg
    this.createEnemy({ id: 'fas_pkm_1', kind: 'preman', name: 'Calo Alat Medis Puskesmas', x: -101, z: 64, hp: 85, speed: 4.1, damage: 12, tag: 'fasum_guard' });
    this.createEnemy({ id: 'fas_pkm_2', kind: 'oknum', name: 'Oknum Gudang Obat', x: -101, z: 69, hp: 95, speed: 4.3, damage: 13, tag: 'fasum_guard' });

    this.createEnemy({ id: 'fas_tng_1', kind: 'preman', name: 'Preman Proyek Tanggul', x: -37, z: -24, hp: 90, speed: 4.2, damage: 13, tag: 'fasum_guard' });
    this.createEnemy({ id: 'fas_tng_2', kind: 'oknum', name: 'Oknum Pengawas Jembatan', x: -31, z: -24, hp: 95, speed: 4.3, damage: 14, tag: 'fasum_guard' });

    this.createEnemy({ id: 'fas_pju_1', kind: 'preman', name: 'Pencuri Kabel PJU', x: -66, z: -66, hp: 90, speed: 4.2, damage: 13, tag: 'fasum_guard' });
    this.createEnemy({ id: 'fas_pju_2', kind: 'oknum', name: 'Oknum Penerangan Kota', x: -62, z: -66, hp: 100, speed: 4.4, damage: 14, tag: 'fasum_guard' });

    this.createEnemy({ id: 'fboss_g1', kind: 'oknum', name: 'Pengawal Vastenburg Barat', x: 39, z: 3, hp: 110, speed: 4.6, damage: 15, tag: 'fasum_guard' });
    this.createEnemy({ id: 'fboss_g2', kind: 'oknum', name: 'Pengawal Vastenburg Timur', x: 47, z: 7, hp: 110, speed: 4.6, damage: 15, tag: 'fasum_guard' });
    const bossFinal = this.createEnemy({ id: 'boss_vastenburg', kind: 'boss', name: 'Broto Kartel — Cukong Infrastruktur Solo', x: 43, z: 5, hp: 360, speed: 4.5, damage: 22, tag: 'fasum_boss' });
    this.attachBossTelegraph(bossFinal);
  }

  private attachBossTelegraph(boss: EnemyEntity): void {
    const teleMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 4.4, 32),
      new THREE.MeshBasicMaterial({
        color: 0xff2e2e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.55,
      }),
    );
    teleMesh.rotation.x = -Math.PI / 2;
    teleMesh.visible = false;
    this.scene.add(teleMesh);
    boss.telegraphMesh = teleMesh;
  }

  private createEnemy(cfg: {
    id: string;
    kind: EnemyEntity['kind'];
    name: string;
    x: number;
    z: number;
    hp: number;
    speed: number;
    damage: number;
    tag: EnemyEntity['tag'];
  }): EnemyEntity {
    const modelKey = cfg.kind === 'boss' ? 'char_boss' : cfg.kind === 'oknum' ? 'char_oknum' : 'char_preman';
    const actor = this.assets.spawnCharacter(modelKey);
    actor.root.position.set(cfg.x, 0, cfg.z);
    this.scene.add(actor.root);

    const enemy: EnemyEntity = {
      id: cfg.id,
      kind: cfg.kind,
      name: cfg.name,
      actor,
      x: cfg.x,
      z: cfg.z,
      vx: 0,
      vz: 0,
      rotY: 0,
      hp: cfg.hp,
      maxHp: cfg.hp,
      speed: cfg.speed,
      damage: cfg.damage,
      attackRange: cfg.kind === 'boss' ? 2.6 : 1.9,
      attackCooldown: 0.8,
      telegraphTimer: 0,
      telegraphRadius: 4.4,
      hitFlashTimer: 0,
      homeX: cfg.x,
      homeZ: cfg.z,
      patrolAngle: Math.random() * Math.PI * 2,
      aggro: false,
      alive: true,
      respawnTimer: 0,
      tag: cfg.tag,
    };
    this.enemies.push(enemy);
    return enemy;
  }

  private equipWeapon(weaponId: WeaponId, announce = true): void {
    if (!this.player.unlockedWeapons.includes(weaponId)) {
      if (announce) this.hud.showToast(`Senjata ${WEAPONS[weaponId].shortName} belum ditemukan di Solo!`);
      return;
    }
    this.player.equippedWeapon = weaponId;

    if (this.attachedWeaponObj) {
      this.attachedWeaponObj.parent?.remove(this.attachedWeaponObj);
      this.attachedWeaponObj = null;
    }

    if (weaponId !== 'fists' && this.playerActor) {
      const propKey = WEAPON_PROP_KEY[weaponId];
      const model = this.assets.spawnProp(propKey);
      model.scale.setScalar(weaponId === 'ketapel' ? 1.1 : 1.0);
      if (weaponId === 'ketapel') {
        model.rotation.set(Math.PI / 2, 0, 0);
      } else {
        model.rotation.set(0.18, 0, 0);
      }
      if (this.playerActor.weaponSocket) {
        this.playerActor.weaponSocket.add(model);
      } else {
        model.position.set(-0.26, 0.9, 0.25);
        this.playerActor.root.add(model);
      }
      this.attachedWeaponObj = model;
    }

    this.hud.updateWeapons(this.player.equippedWeapon, this.player.unlockedWeapons);
    if (announce) {
      this.hud.showToast(`Menggunakan ${WEAPONS[weaponId].name}`);
    }
  }

  private startNewGame(): void {
    this.audio.unlock();
    this.player = this.createInitialPlayer();
    this.missionStage = 'work_pasar';
    this.pungliCleared = 0;
    this.fasum = { puskesmas: false, tanggul: false, pju: false };
    this.soloLiberated = false;

    this.resetWorldObjects();
    this.spawnInitialEnemies();
    this.equipWeapon('fists', false);
    this.hud.updateRouteMapStatus(false, this.missionStage);
    this.hud.showGameHUD();
    this.paused = false;
    this.input.setBlocked(false);
    this.cameraRig.yaw = 0;
    this.cameraRig.snapTo(this.player.x, this.player.y, this.player.z);
    this.saveGame();
    this.hud.showToast('Selamat datang di Solo nyata! Cari nafkah di Pasar Gede utara.');
  }

  private continueGame(): void {
    this.audio.unlock();
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) {
      this.startNewGame();
      return;
    }
    try {
      const save = JSON.parse(raw) as SaveData;
      this.player = this.createInitialPlayer();
      this.player.x = THREE.MathUtils.clamp(save.playerX ?? SOLO_LANDMARKS.playerStart.x, WORLD_BOUNDS.minX + 6, WORLD_BOUNDS.maxX - 6);
      this.player.z = THREE.MathUtils.clamp(save.playerZ ?? SOLO_LANDMARKS.playerStart.z, WORLD_BOUNDS.minZ + 6, WORLD_BOUNDS.maxZ - 6);
      this.player.money = save.money ?? 2000;
      this.player.support = save.support ?? 5;
      this.player.hp = Math.max(30, save.hp ?? 100);
      this.player.hunger = Math.max(25, save.hunger ?? 70);
      this.player.koCount = save.koCount ?? 0;
      this.player.unlockedWeapons = Array.isArray(save.unlockedWeapons) && save.unlockedWeapons.length ? save.unlockedWeapons : ['fists'];
      this.player.equippedWeapon = this.player.unlockedWeapons.includes(save.equippedWeapon) ? save.equippedWeapon : 'fists';
      this.missionStage = save.missionStage ?? 'work_pasar';
      this.pungliCleared = save.pungliCleared ?? 0;
      this.fasum = save.fasum ?? { puskesmas: false, tanggul: false, pju: false };
      this.soloLiberated = Boolean(save.soloLiberated);

      this.resetWorldObjects();
      this.spawnInitialEnemies();
      this.equipWeapon(this.player.equippedWeapon, false);

      // Sinkronkan pickup senjata yang sudah dibuka
      for (const wp of this.world.weaponPickups) {
        if (this.player.unlockedWeapons.includes(wp.weaponId)) {
          wp.collected = true;
          wp.mesh.visible = false;
          wp.ring.visible = false;
        }
      }

      // Sinkronkan visual fasilitas umum & bos
      this.applyFasumVisuals();
      if (this.pungliCleared > 0) {
        let removed = 0;
        for (const e of this.enemies) {
          if (e.tag === 'pungli' && removed < this.pungliCleared) {
            e.alive = false;
            e.actor.root.visible = false;
            removed++;
          }
        }
      }
      if (['mbg_inspect', 'mbg_confront', 'kopdes_inspect', 'kopdes_boss', 'fasum_audit', 'fasum_boss', 'solo_liberated'].includes(this.missionStage)) {
        for (const e of this.enemies) {
          if (e.tag === 'boss' || e.tag === 'boss_guard') {
            e.alive = false;
            e.actor.root.visible = false;
          }
        }
      }
      if (['kopdes_inspect', 'kopdes_boss', 'fasum_audit', 'fasum_boss', 'solo_liberated'].includes(this.missionStage)) {
        for (const e of this.enemies) {
          if (e.tag === 'mbg_boss' || e.tag === 'mbg_guard') {
            e.alive = false;
            e.actor.root.visible = false;
          }
        }
      }
      if (['fasum_audit', 'fasum_boss', 'solo_liberated'].includes(this.missionStage)) {
        for (const e of this.enemies) {
          if (e.tag === 'kopdes_boss' || e.tag === 'kopdes_guard') {
            e.alive = false;
            e.actor.root.visible = false;
          }
        }
      }
      if (this.soloLiberated) {
        this.unlockJakartaGateVisuals();
        for (const e of this.enemies) {
          if (e.tag === 'fasum_boss' || e.tag === 'fasum_guard') {
            e.alive = false;
            e.actor.root.visible = false;
          }
        }
      }

      this.hud.updateRouteMapStatus(this.soloLiberated, this.missionStage);
      this.hud.showGameHUD();
      this.paused = false;
      this.input.setBlocked(false);
      this.cameraRig.snapTo(this.player.x, this.player.y, this.player.z);
      this.hud.showToast('Permainan dilanjutkan!');
    } catch {
      this.startNewGame();
    }
  }

  private resetWorldObjects(): void {
    for (const v of this.vehicles) {
      v.x = v.spawnX;
      v.z = v.spawnZ;
      v.rotY = v.spawnRotY;
      v.speed = 0;
      v.occupied = false;
      v.mesh.position.set(v.spawnX, 0, v.spawnZ);
      v.mesh.rotation.set(0, v.spawnRotY, 0);
    }
    for (const wp of this.world.weaponPickups) {
      wp.collected = false;
      wp.mesh.visible = true;
      wp.ring.visible = true;
    }
    this.world.jakartaBarrierBar.position.set(-134, 1.15, 26);
    this.world.jakartaBarrierBar.rotation.z = 0;
    this.world.jakartaGateCollider.minX = -134.6;
    this.world.jakartaGateCollider.maxX = -133.4;
    const dossierProp = this.scene.getObjectByName('dossier_prop');
    if (dossierProp) dossierProp.visible = true;

    this.world.fasumTanggulPatch.material = new THREE.MeshStandardMaterial({ color: 0xb83929, roughness: 0.72 });
    this.world.pjuFixBulbMat.emissiveIntensity = 0.15;
  }

  private applyFasumVisuals(): void {
    if (this.fasum.tanggul) {
      (this.world.fasumTanggulPatch.material as THREE.MeshStandardMaterial).color.setHex(0x6e7780);
    }
    if (this.fasum.pju) {
      this.world.pjuFixBulbMat.emissiveIntensity = 3.0;
    }
  }

  private hasSaveData(): boolean {
    try {
      return Boolean(localStorage.getItem(SAVE_KEY));
    } catch {
      return false;
    }
  }

  private saveGame(): void {
    try {
      const data: SaveData = {
        version: 2,
        missionStage: this.missionStage,
        pungliCleared: this.pungliCleared,
        fasum: this.fasum,
        money: this.player.money,
        support: this.player.support,
        hp: this.player.hp,
        hunger: this.player.hunger,
        koCount: this.player.koCount,
        soloLiberated: this.soloLiberated,
        playerX: this.player.x,
        playerZ: this.player.z,
        equippedWeapon: this.player.equippedWeapon,
        unlockedWeapons: this.player.unlockedWeapons,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage errors
    }
  }

  private tick(): void {
    this.timer.update();
    const rawDt = Math.min(Math.max(this.timer.getDelta(), 0), 0.1);
    this.elapsedTime += rawDt;

    if (!this.paused) {
      let simDt = rawDt;
      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
        simDt = rawDt * 0.08;
      }
      this.updateStep(simDt, rawDt);
    }

    if (this.world?.atmosphereRefs) {
      this.atmosphere.update(this.paused ? rawDt * 0.4 : rawDt, this.elapsedTime, this.player.x, this.player.z, this.world.atmosphereRefs);
    }

    this.composer.render();
    this.frameCount += 1;
  }

  private updateStep(dt: number, realDt: number): void {
    const snap = this.input.consumeSnapshot();
    this.cameraRig.applyOrbitDelta(snap.camDeltaYaw, snap.camDeltaPitch);

    if (snap.weaponSlotPressed !== null && snap.weaponSlotPressed < WEAPON_ORDER.length) {
      this.equipWeapon(WEAPON_ORDER[snap.weaponSlotPressed], true);
    }

    this.updateSurvival(dt, snap.sprint);

    // Toggle kendaraan (F): Mobil, Motor Bebek, atau Sepeda Onthel
    const activeVehicle = this.player.inVehicleId
      ? this.vehicles.find((v) => v.id === this.player.inVehicleId) ?? null
      : null;
    const nearbyVehicle = !activeVehicle ? this.findNearbyVehicle() : null;

    if (snap.vehiclePressed) {
      if (activeVehicle) {
        activeVehicle.occupied = false;
        const stepOut = activeVehicle.kind === 'car' ? 1.65 : 1.15;
        this.player.x = activeVehicle.x - Math.cos(activeVehicle.rotY) * stepOut;
        this.player.z = activeVehicle.z + Math.sin(activeVehicle.rotY) * stepOut;
        this.player.y = 0;
        this.player.vy = 0;
        this.player.onGround = true;
        this.resolveCircleColliders(this.player, 0.42, 0);
        this.player.inVehicleId = null;
        this.playerActor.root.visible = true;
        this.audio.updateMotorSound(false, 0);
        this.hud.showToast(`Turun dari ${activeVehicle.name}.`);
      } else if (nearbyVehicle) {
        nearbyVehicle.occupied = true;
        this.player.inVehicleId = nearbyVehicle.id;
        this.player.x = nearbyVehicle.x;
        this.player.z = nearbyVehicle.z;
        this.player.y = nearbyVehicle.seatOffsetY;
        this.player.vy = 0;
        this.player.onGround = true;
        this.player.rotY = nearbyVehicle.rotY;
        this.playerActor.root.visible = nearbyVehicle.kind !== 'car';
        if (nearbyVehicle.kind === 'bike') this.audio.playBikeBell();
        this.hud.showToast(`Mengendarai ${nearbyVehicle.name}!`);
      } else {
        this.hud.showToast('Dekati Mobil, Motor, atau Sepeda lalu tekan F.');
      }
    }

    const drivingVehicle = this.player.inVehicleId
      ? this.vehicles.find((v) => v.id === this.player.inVehicleId) ?? null
      : null;

    if (drivingVehicle) {
      this.updateVehicleDrive(drivingVehicle, snap, dt);
    } else {
      this.audio.updateMotorSound(false, 0);
      this.updateFootMovement(snap, dt);
    }

    // Cek pickup senjata otomatis saat berjalan kaki/sepeda di dekatnya
    for (const wp of this.world.weaponPickups) {
      if (wp.collected) continue;
      wp.mesh.rotation.y += dt * 1.9;
      wp.mesh.position.y = 0.95 + Math.sin(this.elapsedTime * 2.8) * 0.14;
      wp.ring.scale.setScalar(1 + Math.sin(this.elapsedTime * 4) * 0.08);
      if (Math.hypot(this.player.x - wp.x, this.player.z - wp.z) < 1.55) {
        this.collectWeaponPickup(wp.weaponId, wp.id);
      }
    }

    // Interaksi (E)
    const nearbyZone = this.findNearbyInteractable();
    if (snap.interactPressed && nearbyZone) {
      this.handleInteract(nearbyZone);
    }

    // Animasi Batara Kresna Railbus & Sungai Kali Pepe
    this.bataraX += this.bataraDir * 5.2 * dt;
    if (this.bataraX > 124) {
      this.bataraX = 124;
      this.bataraDir = -1;
    } else if (this.bataraX < -128) {
      this.bataraX = -128;
      this.bataraDir = 1;
    }
    this.world.bataraKresnaMesh.position.x = this.bataraX;
    this.world.riverWaterTex.offset.x += dt * 0.08;

    this.updateProjectiles(dt);
    this.updateCitizens(dt);
    this.updateTrafficVehicles(dt);
    this.updateEnemies(dt);
    this.updateWantedSystem(dt);
    this.updateImpactFlashes(dt);
    this.updateDustParticles(dt);

    if (this.playerActor.mixer) {
      this.playerActor.mixer.update(realDt);
    }

    const activeKind = drivingVehicle ? drivingVehicle.kind : null;
    this.updateMotoHeadlight(drivingVehicle);
    this.syncPlayerMesh();
    this.cameraRig.update(this.camera, realDt, this.player.x, Math.max(0, this.player.y), this.player.z, activeKind, this.world.colliders);

    this.sunLight.position.set(
      this.player.x + this.atmosphere.sunOffset.x,
      this.atmosphere.sunOffset.y,
      this.player.z + this.atmosphere.sunOffset.z,
    );
    this.sunLight.target.position.set(this.player.x, 0, this.player.z);

    const targetPos = this.getMissionTargetPos();
    this.world.beaconRing.position.set(targetPos.x, 0.16, targetPos.z);
    this.world.beaconBeam.position.set(targetPos.x, 7.0, targetPos.z);
    this.world.beaconRing.scale.setScalar(1 + Math.sin(this.elapsedTime * 4) * 0.1);

    const activeBoss = this.enemies.find(
      (e) =>
        e.alive &&
        ((e.tag === 'boss' && this.missionStage === 'boss_solo') ||
          (e.tag === 'mbg_boss' && this.missionStage === 'mbg_confront') ||
          (e.tag === 'kopdes_boss' && this.missionStage === 'kopdes_boss') ||
          (e.tag === 'fasum_boss' && this.missionStage === 'fasum_boss')) &&
        (e.aggro || Math.hypot(this.player.x - e.x, this.player.z - e.z) < 24),
    ) ?? null;

    this.hud.update({
      player: this.player,
      missionStage: this.missionStage,
      fasum: this.fasum,
      interactZone: nearbyZone,
      nearbyVehicle,
      inVehicleKind: drivingVehicle ? drivingVehicle.kind : null,
      activeBoss,
      enemies: this.enemies,
      vehicles: this.vehicles,
      targetPos,
    });
  }

  private collectWeaponPickup(weaponId: WeaponId, pickupId: string): void {
    const wp = this.world.weaponPickups.find((p) => p.id === pickupId);
    if (wp && !wp.collected) {
      wp.collected = true;
      wp.mesh.visible = false;
      wp.ring.visible = false;
    }
    if (!this.player.unlockedWeapons.includes(weaponId)) {
      this.player.unlockedWeapons.push(weaponId);
    }
    this.audio.playCoin();
    this.equipWeapon(weaponId, false);
    this.hud.showToast(`Mendapatkan senjata ${WEAPONS[weaponId].name}! Tekan 1–5 untuk ganti.`);
    this.saveGame();
  }

  private updateSurvival(dt: number, sprinting: boolean): void {
    const hungerDrain = sprinting ? 0.55 : 0.25;
    this.player.hunger = Math.max(0, this.player.hunger - hungerDrain * dt);

    if (this.player.hunger <= 0) {
      this.player.hp = Math.max(0, this.player.hp - 3.2 * dt);
    } else if (this.player.hunger > 70 && this.player.hp < this.player.maxHp) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 1.4 * dt);
    }

    if (sprinting && !this.player.inVehicleId && this.player.onGround) {
      this.player.stamina = Math.max(0, this.player.stamina - 16 * dt);
    } else {
      this.player.stamina = Math.min(100, this.player.stamina + 22 * dt);
    }

    if (this.player.invulnTimer > 0) this.player.invulnTimer = Math.max(0, this.player.invulnTimer - dt);

    if (this.player.hp <= 0) {
      this.handlePlayerDefeat();
    }
  }

  private updateFootMovement(snap: ReturnType<InputController['consumeSnapshot']>, dt: number): void {
    if (this.player.attackTimer > 0) this.player.attackTimer = Math.max(0, this.player.attackTimer - dt);
    if (this.player.dodgeTimer > 0) this.player.dodgeTimer = Math.max(0, this.player.dodgeTimer - dt);
    if (this.player.onGround) this.player.coyoteTimer = 0.12;
    else this.player.coyoteTimer = Math.max(0, this.player.coyoteTimer - dt);

    const wDef = WEAPONS[this.player.equippedWeapon];

    // Melompat (Space / Touch LOMPAT)
    if (snap.jumpPressed && (this.player.onGround || this.player.coyoteTimer > 0) && this.player.stamina >= 6) {
      this.player.vy = 9.6;
      this.player.onGround = false;
      this.player.coyoteTimer = 0;
      this.player.stamina = Math.max(0, this.player.stamina - 6);
      this.assets.setActorAnimation(this.playerActor, 'jump', 1.25, true);
      this.audio.playJump();
      this.spawnDustPuff(this.player.x, Math.max(0.1, this.player.y + 0.08), this.player.z, 0, 0);
    }

    // Serangan / Senjata (Klik / J / K)
    if ((snap.attackPressed || snap.heavyPressed) && this.player.attackTimer <= 0 && this.player.dodgeTimer <= 0) {
      const isHeavy = snap.heavyPressed;
      this.player.attackTimer = isHeavy ? wDef.cooldown + 0.16 : wDef.cooldown;
      this.player.attackKind = isHeavy ? 'heavy' : 'light';
      this.player.attackHitApplied = false;

      if (wDef.ranged) {
        this.activeAttackClip = 'punch2';
        this.assets.setActorAnimation(this.playerActor, 'punch2', 1.25, true);
        this.fireKetapelProjectiles(isHeavy);
        this.player.attackHitApplied = true;
      } else if (isHeavy) {
        this.activeAttackClip = 'kick';
        this.assets.setActorAnimation(this.playerActor, 'kick', 1.15, true);
        this.audio.playPunch(true);
      } else {
        // Jika memakai senjata di tangan kanan, ayunkan punch2 (tangan kanan!)
        this.comboStep = (this.comboStep + 1) % 2;
        this.activeAttackClip = this.player.equippedWeapon !== 'fists' || this.comboStep === 1 ? 'punch2' : 'punch1';
        this.assets.setActorAnimation(this.playerActor, this.activeAttackClip, 1.15, true);
        this.audio.playPunch(false);
      }
    }

    if (this.player.attackTimer > 0 && !this.player.attackHitApplied && this.player.attackTimer < (this.player.attackKind === 'heavy' ? 0.34 : 0.24)) {
      this.performPlayerHit(this.player.attackKind === 'heavy');
      this.player.attackHitApplied = true;
    }

    // Menghindar / Dash (C / Q / Touch HINDAR)
    if (snap.dodgePressed && this.player.dodgeTimer <= 0 && this.player.stamina >= 14) {
      this.player.dodgeTimer = 0.28;
      this.player.invulnTimer = 0.34;
      this.player.stamina -= 14;
      this.player.vx = Math.sin(this.player.rotY) * 11.2;
      this.player.vz = Math.cos(this.player.rotY) * 11.2;
      this.assets.setActorAnimation(this.playerActor, 'jump', 1.5, true);
    }

    const inputLen = Math.hypot(snap.moveX, snap.moveY);
    if (this.player.dodgeTimer > 0) {
      this.player.x += this.player.vx * dt;
      this.player.z += this.player.vz * dt;
    } else if (inputLen > 0.05 && this.player.attackTimer <= 0.14) {
      const fwdX = -Math.sin(this.cameraRig.yaw);
      const fwdZ = -Math.cos(this.cameraRig.yaw);
      const rightX = Math.cos(this.cameraRig.yaw);
      const rightZ = -Math.sin(this.cameraRig.yaw);

      const dirX = rightX * snap.moveX + fwdX * -snap.moveY;
      const dirZ = rightZ * snap.moveX + fwdZ * -snap.moveY;
      const norm = Math.hypot(dirX, dirZ) || 1;
      const nx = dirX / norm;
      const nz = dirZ / norm;

      const sprinting = snap.sprint && this.player.stamina > 3;
      const speed = (sprinting ? 8.2 : 5.2) * (this.player.attackTimer > 0 ? 0.35 : 1);

      this.player.vx = nx * speed * Math.min(1, inputLen);
      this.player.vz = nz * speed * Math.min(1, inputLen);
      this.player.x += this.player.vx * dt;
      this.player.z += this.player.vz * dt;

      const targetYaw = Math.atan2(nx, nz);
      this.player.rotY = lerpAngle(this.player.rotY, targetYaw, 1 - Math.exp(-14 * dt));

      if (this.player.attackTimer <= 0 && this.player.onGround) {
        this.assets.setActorAnimation(this.playerActor, sprinting ? 'run' : 'walk', sprinting ? 1.15 : 1.0);
        if (sprinting) {
          this.dustSpawnTimer -= dt;
          if (this.dustSpawnTimer <= 0) {
            this.dustSpawnTimer = 0.14;
            this.spawnDustPuff(this.player.x, this.player.y + 0.06, this.player.z, -nx * 0.8, -nz * 0.8);
          }
        }
      }
    } else if (this.player.attackTimer <= 0 && this.player.onGround) {
      this.assets.setActorAnimation(this.playerActor, 'idle');
    }

    // Fisika vertikal Lompat + Platform mendarat di atas objek
    const prevY = this.player.y;
    const prevVy = this.player.vy;
    this.player.vy -= 26 * dt;
    this.player.y += this.player.vy * dt;

    this.resolveCircleColliders(this.player, 0.42, this.player.y);

    const supportY = this.getGroundSupportY(this.player.x, this.player.z, prevY);
    if (this.player.y <= supportY) {
      if (!this.player.onGround && prevVy < -5.5) {
        this.audio.playLand();
        this.spawnDustPuff(this.player.x, supportY + 0.06, this.player.z, 0, 0);
      }
      this.player.y = supportY;
      this.player.vy = 0;
      this.player.onGround = true;
    } else {
      this.player.onGround = false;
    }

    this.player.x = THREE.MathUtils.clamp(this.player.x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
    this.player.z = THREE.MathUtils.clamp(this.player.z, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
  }

  private getGroundSupportY(x: number, z: number, prevY: number): number {
    let groundY = 0;
    const r = 0.34;
    for (const box of this.world.colliders) {
      if (box.height <= 0.1 || box.height > 2.2) continue; // Objek rendah/atap kendaraan yg dapat dinaiki dengan melompat
      if (x > box.minX - r && x < box.maxX + r && z > box.minZ - r && z < box.maxZ + r) {
        if (prevY >= box.height - 0.32) {
          groundY = Math.max(groundY, box.height);
        }
      }
    }
    return groundY;
  }

  private updateVehicleDrive(vehicle: VehicleEntity, snap: ReturnType<InputController['consumeSnapshot']>, dt: number): void {
    const accelInput = -snap.moveY;
    const steerInput = -snap.moveX;
    const accel = vehicle.kind === 'bike' ? 14.5 : vehicle.kind === 'car' ? 22 : 24;
    const brake = 28;
    const topMax = snap.sprint ? vehicle.maxSpeed * 1.15 : vehicle.maxSpeed;

    if (snap.jumpPressed || snap.dodgePressed) {
      vehicle.speed = THREE.MathUtils.lerp(vehicle.speed, 0, 1 - Math.exp(-9 * dt));
    } else if (accelInput > 0.08) {
      vehicle.speed = Math.min(topMax, vehicle.speed + accel * accelInput * dt);
    } else if (accelInput < -0.08) {
      vehicle.speed = Math.max(-5.8, vehicle.speed + brake * accelInput * dt);
    } else {
      vehicle.speed = THREE.MathUtils.lerp(vehicle.speed, 0, 1 - Math.exp(-3.2 * dt));
    }

    if (vehicle.kind === 'bike' && snap.attackPressed) {
      this.audio.playBikeBell();
      this.hud.showToast('Kring-kring! Bel Sepeda Onthel Solo');
    }

    const turnFactor = vehicle.kind === 'bike'
      ? Math.max(0.55, Math.min(1, Math.abs(vehicle.speed) / 4))
      : Math.min(1, Math.abs(vehicle.speed) / 3.2);
    const dirSign = vehicle.speed >= -0.2 ? 1 : -1;
    vehicle.rotY += steerInput * vehicle.steerRate * turnFactor * dirSign * dt;

    vehicle.x += Math.sin(vehicle.rotY) * vehicle.speed * dt;
    vehicle.z += Math.cos(vehicle.rotY) * vehicle.speed * dt;

    this.resolveCircleColliders(vehicle, vehicle.radius, 0);
    vehicle.x = THREE.MathUtils.clamp(vehicle.x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
    vehicle.z = THREE.MathUtils.clamp(vehicle.z, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);

    // Tabrak musuh jika kecepatan tinggi
    if (Math.abs(vehicle.speed) > 6.5) {
      const hitDmg = vehicle.kind === 'car' ? 44 : vehicle.kind === 'motor' ? 28 : 16;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (Math.hypot(e.x - vehicle.x, e.z - vehicle.z) < (vehicle.kind === 'car' ? 1.8 : 1.35)) {
          this.damageEnemy(e, hitDmg, Math.sin(vehicle.rotY), Math.cos(vehicle.rotY), true);
          vehicle.speed *= 0.6;
        }
      }
    }

    const maxTilt = vehicle.kind === 'car' ? 0.05 : 0.22;
    const tilt = THREE.MathUtils.clamp(-steerInput * (Math.abs(vehicle.speed) / vehicle.maxSpeed) * maxTilt, -maxTilt, maxTilt);
    vehicle.mesh.position.set(vehicle.x, 0, vehicle.z);
    vehicle.mesh.rotation.y = vehicle.rotY;
    vehicle.mesh.rotation.z = THREE.MathUtils.lerp(vehicle.mesh.rotation.z, tilt, 1 - Math.exp(-8 * dt));

    this.player.x = vehicle.x;
    this.player.y = vehicle.seatOffsetY;
    this.player.z = vehicle.z;
    this.player.rotY = vehicle.rotY;

    if (vehicle.kind !== 'car') {
      this.assets.setActorAnimation(this.playerActor, 'ride');
    }
    this.audio.updateMotorSound(true, Math.abs(vehicle.speed) / topMax, vehicle.kind);
  }

  private fireKetapelProjectiles(heavySpread: boolean): void {
    this.audio.playSlingshot();
    const angles = heavySpread ? [-0.14, 0, 0.14] : [0];
    const dmg = heavySpread ? 22 : WEAPONS.ketapel.lightDamage;
    for (const offsetAngle of angles) {
      const ang = this.player.rotY + offsetAngle;
      const vx = Math.sin(ang) * 32;
      const vz = Math.cos(ang) * 32;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0x9bd8ff, emissive: 0x4aa3ff, emissiveIntensity: 1.5, metalness: 0.7 }),
      );
      const sx = this.player.x + Math.sin(ang) * 0.6;
      const sy = this.player.y + 1.25;
      const sz = this.player.z + Math.cos(ang) * 0.6;
      mesh.position.set(sx, sy, sz);
      this.scene.add(mesh);
      this.projectiles.push({ mesh, x: sx, y: sy, z: sz, vx, vy: 1.2, vz, damage: dmg, life: 0.85 });
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.vy -= 6.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);

      let remove = p.life <= 0 || p.y <= 0.05;
      if (!remove) {
        for (const e of this.enemies) {
          if (!e.alive) continue;
          if (Math.hypot(e.x - p.x, e.z - p.z) < 0.85 && p.y < 1.95) {
            const len = Math.hypot(p.vx, p.vz) || 1;
            this.damageEnemy(e, p.damage, p.vx / len, p.vz / len, p.damage >= 28);
            remove = true;
            break;
          }
        }
      }
      if (!remove) {
        for (const box of this.world.colliders) {
          if (p.y < box.height && p.x > box.minX && p.x < box.maxX && p.z > box.minZ && p.z < box.maxZ) {
            this.spawnImpactFlash(p.x, p.y, p.z, false);
            remove = true;
            break;
          }
        }
      }
      if (remove) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  private performPlayerHit(heavy: boolean): void {
    const wDef = WEAPONS[this.player.equippedWeapon];
    const reach = heavy ? wDef.reach + 0.35 : wDef.reach;
    const airBonus = !this.player.onGround && this.player.y > 0.25 ? 1.35 : 1.0;
    const baseDmg = Math.round((heavy ? wDef.heavyDamage : wDef.lightDamage) * airBonus);
    const fwdX = Math.sin(this.player.rotY);
    const fwdZ = Math.cos(this.player.rotY);

    let hitAny = false;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.x - this.player.x;
      const dz = e.z - this.player.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= reach) {
        const dot = (dx * fwdX + dz * fwdZ) / (dist || 1);
        if (dot > -0.15 || dist < 1.1) {
          this.damageEnemy(e, baseDmg, dx / (dist || 1), dz / (dist || 1), heavy || airBonus > 1);
          hitAny = true;
        }
      }
    }

    if (hitAny) {
      this.hitStopTimer = heavy ? 0.06 : 0.035;
      this.cameraRig.addTrauma(heavy ? 0.28 : 0.14);
    }
  }

  private damageEnemy(e: EnemyEntity, dmg: number, dirX: number, dirZ: number, heavy: boolean): void {
    e.hp = Math.max(0, e.hp - dmg);
    e.aggro = true;
    e.hitFlashTimer = 0.16;
    e.x += dirX * (heavy ? 1.1 : 0.55);
    e.z += dirZ * (heavy ? 1.1 : 0.55);
    this.resolveCircleColliders(e, 0.42, 0);
    this.spawnImpactFlash(e.x, 1.05, e.z, heavy);
    this.audio.playPunch(heavy);

    if (e.kind === 'oknum') this.raiseWanted(1);

    if (e.hp <= 0) {
      e.alive = false;
      e.actor.root.visible = false;
      if (e.telegraphMesh) e.telegraphMesh.visible = false;
      this.player.koCount += 1;
      const reward = e.kind === 'boss' ? 40000 : e.kind === 'oknum' ? 4500 : 3000;
      this.player.money += reward;
      this.player.support = Math.min(100, this.player.support + (e.kind === 'boss' ? 12 : 4));

      if (e.tag === 'pungli') {
        this.pungliCleared += 1;
        this.hud.showToast(`${e.name} tumbang! (${this.pungliCleared}/3 Preman Pasar Gede)`);
        if (this.missionStage === 'clear_pungli' && this.pungliCleared >= 3) {
          this.missionStage = 'steal_dossier';
          this.hud.showToast('Pasar Gede aman! Naik kendaraan ke Gudang Kartel Jl. Urip Sumohardjo (timur laut).');
          this.saveGame();
        }
      } else if (e.tag === 'boss') {
        this.handleBoss1Defeated();
      } else if (e.tag === 'mbg_boss' || e.tag === 'mbg_guard') {
        this.checkMbgConfrontComplete();
      } else if (e.tag === 'kopdes_boss' || e.tag === 'kopdes_guard') {
        this.checkKopdesBossComplete();
      } else if (e.tag === 'fasum_boss' || e.tag === 'fasum_guard') {
        this.checkFasumBossComplete(e);
      } else {
        this.hud.showToast(`${e.name} K.O! (+Rp ${reward.toLocaleString('id-ID')})`);
      }

      if (e.tag === 'oknum_wave') e.respawnTimer = 25;
    }
  }

  private handleBoss1Defeated(): void {
    this.audio.playVictory();
    this.cameraRig.addTrauma(0.5);
    this.player.support = Math.max(this.player.support, 58);
    this.player.money += 50000;
    this.missionStage = 'mbg_inspect';
    for (const e of this.enemies) {
      if (e.tag === 'boss_guard' && e.alive) {
        e.alive = false;
        e.actor.root.visible = false;
      }
    }
    this.hud.updateRouteMapStatus(false, this.missionStage);
    this.hud.showToast('JURAGAN KARTONO TUMBANG! Bongkar skandal Dana MBG di Dapur SPPG Penumping (barat daya)!');
    this.saveGame();
  }

  private checkMbgConfrontComplete(): void {
    if (this.missionStage !== 'mbg_confront') return;
    const remaining = this.enemies.some((e) => e.alive && (e.tag === 'mbg_boss' || e.tag === 'mbg_guard'));
    if (!remaining) {
      this.audio.playVictory();
      this.player.support = Math.min(100, Math.max(this.player.support, 72));
      this.player.money += 35000;
      if (!this.player.unlockedWeapons.includes('ketapel')) {
        this.player.unlockedWeapons.push('ketapel');
        this.equipWeapon('ketapel', false);
      }
      this.missionStage = 'kopdes_inspect';
      this.hud.updateRouteMapStatus(false, this.missionStage);
      this.hud.showToast('Dana MBG Kota Solo diamankan! Lanjut cek korupsi Gedung Koperasi Merah Putih (Timur).');
      this.saveGame();
    }
  }

  private checkKopdesBossComplete(): void {
    if (this.missionStage !== 'kopdes_boss') return;
    const remaining = this.enemies.some((e) => e.alive && (e.tag === 'kopdes_boss' || e.tag === 'kopdes_guard'));
    if (!remaining) {
      this.audio.playVictory();
      this.player.support = Math.min(100, Math.max(this.player.support, 82));
      this.player.money += 40000;
      if (!this.player.unlockedWeapons.includes('linggis')) {
        this.player.unlockedWeapons.push('linggis');
        this.equipWeapon('linggis', false);
      }
      this.missionStage = 'fasum_audit';
      this.hud.updateRouteMapStatus(false, this.missionStage);
      this.hud.showToast('Korupsi Gedung KDKMP dibongkar! Sekarang audit 3 Fasilitas Umum Kota Solo!');
      this.saveGame();
    }
  }

  private checkFasumBossComplete(defeated: EnemyEntity): void {
    if (this.missionStage !== 'fasum_boss') {
      if (defeated.tag === 'fasum_guard') {
        this.hud.showToast(`${defeated.name} kalah! Sekarang tekan E di titik fasilitas umum tersebut.`);
      }
      return;
    }
    const bossAlive = this.enemies.some((e) => e.alive && e.tag === 'fasum_boss');
    if (!bossAlive) {
      this.handleFinalSoloLiberation();
    }
  }

  private handleFinalSoloLiberation(): void {
    if (this.soloLiberated) return;
    this.soloLiberated = true;
    this.missionStage = 'solo_liberated';
    this.player.support = 100;
    this.player.wanted = 0;
    this.audio.playVictory();
    this.cameraRig.addTrauma(0.55);

    this.unlockJakartaGateVisuals();
    for (const e of this.enemies) {
      if (e.tag === 'fasum_guard' && e.alive) {
        e.alive = false;
        e.actor.root.visible = false;
      }
    }

    this.hud.updateRouteMapStatus(true, this.missionStage);
    this.saveGame();

    this.paused = true;
    this.input.setBlocked(true);
    this.hud.openOutcomeDialog({
      title: 'KOTA SOLO MERDEKA SEUTUHNYA!',
      message:
        'Juragan Kartono dan Broto Kartel telah tumbang! Skandal dana MBG Kota Solo, proyek fiktif Koperasi Merah Putih, dan korupsi Fasilitas Umum resmi terbongkar. Gerbang Barat Solo → Jakarta terbuka!',
      stats: [
        { label: 'Dukungan Warga Solo', value: `${Math.round(this.player.support)}%` },
        { label: 'Bekal Kas Perjuangan', value: `Rp ${this.player.money.toLocaleString('id-ID')}` },
        { label: 'Lawan Dirobohkan', value: `${this.player.koCount} Oknum` },
        { label: 'Wilayah Berikutnya', value: 'Pantura → Jakarta' },
      ],
      primaryLabel: 'Jelajahi Kota Solo / Menuju Gerbang Barat',
      onPrimary: () => {
        this.paused = false;
        this.input.setBlocked(false);
        this.hud.showToast('Solo merdeka! Pergi ke Gerbang Barat Purwosari (barat) atau jelajahi Solo.');
      },
      onRestart: () => this.startNewGame(),
    });
  }

  private unlockJakartaGateVisuals(): void {
    this.world.jakartaBarrierBar.position.set(-134, 4.2, 26);
    this.world.jakartaBarrierBar.rotation.z = Math.PI / 4;
    this.world.jakartaGateCollider.minX = 9999;
    this.world.jakartaGateCollider.maxX = 9999;
  }

  private updateCitizens(dt: number): void {
    for (const c of this.citizens) {
      if (c.axis === 'z') {
        c.z += c.speed * c.dir * dt;
        if (c.z > c.maxRange) {
          c.z = c.maxRange;
          c.dir = -1;
        } else if (c.z < c.minRange) {
          c.z = c.minRange;
          c.dir = 1;
        }
        c.rotY = c.dir > 0 ? 0 : Math.PI;
      } else {
        c.x += c.speed * c.dir * dt;
        if (c.x > c.maxRange) {
          c.x = c.maxRange;
          c.dir = -1;
        } else if (c.x < c.minRange) {
          c.x = c.minRange;
          c.dir = 1;
        }
        c.rotY = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
      const dx = this.player.x - c.x;
      const dz = this.player.z - c.z;
      const near = dx * dx + dz * dz < 88 * 88;
      c.actor.root.visible = near;
      if (!near) continue;
      c.actor.root.position.set(c.x, 0, c.z);
      c.actor.root.rotation.y = c.rotY;
      if (c.actor.mixer) c.actor.mixer.update(dt);
    }
  }

  private updateEnemies(dt: number): void {
    for (const e of this.enemies) {
      if (!e.alive) {
        if (e.respawnTimer > 0) {
          e.respawnTimer -= dt;
          if (e.respawnTimer <= 0) {
            e.alive = true;
            e.hp = e.maxHp;
            e.x = e.homeX;
            e.z = e.homeZ;
            e.actor.root.visible = true;
          }
        }
        continue;
      }

      if (e.hitFlashTimer > 0) e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
      if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);

      const dx = this.player.x - e.x;
      const dz = this.player.z - e.z;
      const dist = Math.hypot(dx, dz);

      const canEngage =
        (e.tag === 'pungli' && this.missionStage === 'clear_pungli') ||
        (e.tag === 'patrol' && ['steal_dossier', 'deliver_posronda', 'boss_solo'].includes(this.missionStage)) ||
        ((e.tag === 'boss' || e.tag === 'boss_guard') && this.missionStage === 'boss_solo') ||
        ((e.tag === 'mbg_boss' || e.tag === 'mbg_guard') && this.missionStage === 'mbg_confront') ||
        ((e.tag === 'kopdes_boss' || e.tag === 'kopdes_guard') && this.missionStage === 'kopdes_boss') ||
        (e.tag === 'fasum_guard' && (this.missionStage === 'fasum_audit' || this.missionStage === 'fasum_boss')) ||
        (e.tag === 'fasum_boss' && this.missionStage === 'fasum_boss') ||
        e.tag === 'oknum_wave';

      if (dist < (e.kind === 'boss' ? 16 : 12) && canEngage) e.aggro = true;
      else if (dist > 28 && e.tag !== 'oknum_wave') e.aggro = false;

      if (e.telegraphTimer > 0) {
        e.telegraphTimer -= dt;
        if (e.telegraphMesh) {
          e.telegraphMesh.visible = true;
          e.telegraphMesh.position.set(e.x, 0.14, e.z);
          e.telegraphMesh.scale.setScalar(0.85 + Math.sin(this.elapsedTime * 18) * 0.15);
        }
        if (e.telegraphTimer <= 0) {
          if (e.telegraphMesh) e.telegraphMesh.visible = false;
          this.spawnImpactFlash(e.x, 0.8, e.z, true);
          this.cameraRig.addTrauma(0.35);
          if (Math.hypot(this.player.x - e.x, this.player.z - e.z) <= e.telegraphRadius) {
            this.damagePlayer(e.damage * 1.45, e.name);
          }
        }
        if (e.actor.mixer) e.actor.mixer.update(dt);
        continue;
      }

      if (dist > 92 && !e.aggro) {
        e.actor.root.visible = false;
        continue;
      }
      e.actor.root.visible = true;

      if (e.aggro) {
        const stopDist = e.attackRange * 0.85;
        if (dist > stopDist) {
          const nx = dx / (dist || 1);
          const nz = dz / (dist || 1);
          e.x += nx * e.speed * dt;
          e.z += nz * e.speed * dt;
          e.rotY = Math.atan2(nx, nz);
          this.resolveCircleColliders(e, 0.44, 0);
          this.assets.setActorAnimation(e.actor, 'run');
        } else {
          e.rotY = Math.atan2(dx, dz);
          if (e.attackCooldown <= 0) {
            if (e.kind === 'boss' && e.hp < e.maxHp * 0.55 && Math.random() < 0.45) {
              e.telegraphTimer = 1.05;
              e.attackCooldown = 2.6;
              this.hud.showToast(`${e.name} bersiap Hantaman Proyek! Hindari lingkaran merah!`);
            } else {
              e.attackCooldown = e.kind === 'boss' ? 1.15 : 1.35;
              this.assets.setActorAnimation(e.actor, 'attack', 1.1, true);
              this.damagePlayer(e.damage, e.name);
            }
          } else {
            this.assets.setActorAnimation(e.actor, 'idle');
          }
        }
      } else {
        e.patrolAngle += dt * 0.6;
        const tx = e.homeX + Math.cos(e.patrolAngle) * 1.8;
        const tz = e.homeZ + Math.sin(e.patrolAngle) * 1.8;
        const pdx = tx - e.x;
        const pdz = tz - e.z;
        const pdist = Math.hypot(pdx, pdz);
        if (pdist > 0.1) {
          e.x += (pdx / pdist) * 1.3 * dt;
          e.z += (pdz / pdist) * 1.3 * dt;
          e.rotY = Math.atan2(pdx, pdz);
          this.assets.setActorAnimation(e.actor, 'walk');
        } else {
          this.assets.setActorAnimation(e.actor, 'idle');
        }
      }

      e.actor.root.position.set(e.x, 0, e.z);
      e.actor.root.rotation.y = e.rotY;
      if (e.actor.mixer && dist < 68) e.actor.mixer.update(dt);
    }
  }

  private damagePlayer(dmg: number, sourceName: string): void {
    if (this.player.invulnTimer > 0 || this.paused) return;
    const actual = this.player.inVehicleId ? Math.round(dmg * 0.45) : Math.round(dmg);
    this.player.hp = Math.max(0, this.player.hp - actual);
    this.player.invulnTimer = 0.45;
    this.audio.playHurt();
    this.cameraRig.addTrauma(0.28);
    if (actual >= 15) {
      this.hud.showToast(`Terkena serangan ${sourceName} (-${actual} Darah)!`);
    }
  }

  private handlePlayerDefeat(): void {
    this.paused = true;
    this.input.setBlocked(true);
    this.audio.updateMotorSound(false, 0);
    this.hud.openOutcomeDialog({
      title: 'SATRIA TUMBANG!',
      message: 'Kamu kehabisan darah atau kelaparan. Warga Pos Ronda menolongmu agar bisa bangkit lagi.',
      stats: [
        { label: 'Dukungan Warga', value: `${Math.round(this.player.support)}%` },
        { label: 'Uang Tunai', value: `Rp ${this.player.money.toLocaleString('id-ID')}` },
        { label: 'Lawan Tumbang', value: `${this.player.koCount}` },
        { label: 'Status Kota', value: this.soloLiberated ? 'Solo Merdeka' : 'Belum Merdeka' },
      ],
      primaryLabel: 'Bangkit di Pos Ronda RW 04',
      onPrimary: () => {
        this.player.hp = 85;
        this.player.hunger = Math.max(60, this.player.hunger);
        this.player.stamina = 100;
        this.player.wanted = 0;
        this.player.inVehicleId = null;
        this.playerActor.root.visible = true;
        this.player.x = SOLO_LANDMARKS.posRonda.x + 3;
        this.player.y = 0;
        this.player.vy = 0;
        this.player.z = SOLO_LANDMARKS.posRonda.z;
        for (const e of this.enemies) {
          if (e.tag === 'oknum_wave') e.aggro = false;
        }
        this.cameraRig.snapTo(this.player.x, 0, this.player.z);
        this.paused = false;
        this.input.setBlocked(false);
        this.hud.showToast('Kamu pulih di Pos Ronda RW 04! Makan dulu bila lapar.');
      },
      onRestart: () => this.startNewGame(),
    });
  }

  private raiseWanted(amount: number): void {
    const prev = this.player.wanted;
    this.player.wanted = Math.min(3, this.player.wanted + amount);
    this.player.wantedDecay = 18;
    if (this.player.wanted > prev) {
      this.audio.playWantedPing();
      this.hud.showToast(`DPO OKNUM NAIK (${this.player.wanted} Bintang)!`);
    }
  }

  private updateWantedSystem(dt: number): void {
    if (this.player.wanted <= 0) return;

    if (Math.hypot(this.player.x - SOLO_LANDMARKS.posRonda.x, this.player.z - SOLO_LANDMARKS.posRonda.z) < 6) {
      this.player.wantedDecay -= dt * 4.5;
    } else {
      this.player.wantedDecay -= dt;
    }
    if (this.player.wantedDecay <= 0) {
      this.player.wanted = Math.max(0, this.player.wanted - 1);
      this.player.wantedDecay = 14;
      if (this.player.wanted === 0) {
        this.hud.showToast('Status DPO Oknum mereda!');
      }
    }

    const activeOknums = this.enemies.filter((e) => e.alive && e.tag === 'oknum_wave').length;
    this.oknumSpawnTimer -= dt;
    if (activeOknums < this.player.wanted && this.oknumSpawnTimer <= 0) {
      this.oknumSpawnTimer = 6.5;
      const angle = Math.random() * Math.PI * 2;
      const sx = THREE.MathUtils.clamp(this.player.x + Math.cos(angle) * 16, WORLD_BOUNDS.minX + 6, WORLD_BOUNDS.maxX - 6);
      const sz = THREE.MathUtils.clamp(this.player.z + Math.sin(angle) * 16, WORLD_BOUNDS.minZ + 6, WORLD_BOUNDS.maxZ - 6);
      const chaser = this.createEnemy({
        id: `oknum_${Date.now()}_${Math.floor(Math.random() * 999)}`,
        kind: 'oknum',
        name: 'Oknum Patroli Kartel',
        x: sx,
        z: sz,
        hp: 75,
        speed: 4.9,
        damage: 11,
        tag: 'oknum_wave',
      });
      chaser.aggro = true;
    }
  }

  private handleInteract(zone: InteractableZone): void {
    if (zone.kind === 'weapon_pickup' && zone.weaponId) {
      this.collectWeaponPickup(zone.weaponId, zone.id);
      return;
    }

    if (zone.kind === 'work') {
      if (this.player.stamina < 15) {
        this.hud.showToast('Tenaga hampir habis! Istirahat atau minum Wedang di Angkringan.');
        return;
      }
      this.player.stamina = Math.max(0, this.player.stamina - 15);
      this.player.money += 15000;
      this.player.support = Math.min(100, this.player.support + 5);
      this.audio.playCoin();
      this.hud.showToast('Upah kerja di Pasar Gede diterima (+Rp 15.000)!');
      if (this.missionStage === 'work_pasar') {
        this.missionStage = 'eat_angkringan';
        this.hud.showToast('Misi selesai! Sekarang beli makan di Angkringan Pak Karjo (Jl. Sudirman).');
      }
      this.saveGame();
    } else if (zone.kind === 'angkringan') {
      this.paused = true;
      this.input.setBlocked(true);
      this.hud.openShopDialog(this.player);
    } else if (zone.kind === 'dossier') {
      if (this.missionStage !== 'steal_dossier') {
        this.hud.showToast('Dokumen Gudang Kartel dijaga ketat! Selesaikan misi Pasar Gede dulu.');
        return;
      }
      const dossierProp = this.scene.getObjectByName('dossier_prop');
      if (dossierProp) dossierProp.visible = false;
      this.missionStage = 'deliver_posronda';
      this.player.money += 10000;
      this.raiseWanted(2);
      this.audio.playCoin();
      this.hud.showToast('Bukti Suap didapat! Kabur bawa ke Pos Ronda RW 04 (Kauman)!');
      this.saveGame();
    } else if (zone.kind === 'posronda') {
      if (this.missionStage === 'deliver_posronda') {
        this.missionStage = 'boss_solo';
        this.player.support = Math.min(100, Math.max(this.player.support + 25, 50));
        this.player.wanted = 0;
        this.player.hp = 100;
        this.audio.playVictory();
        this.hud.showToast('Skandal terbongkar! Warga bersatu — serbu Balai Kota lawan Juragan Kartono!');
        this.saveGame();
      } else {
        this.player.wanted = 0;
        this.player.hp = Math.min(100, this.player.hp + 15);
        this.hud.showToast('Beristirahat di Pos Ronda RW 04 (+15 Darah, DPO bersih).');
      }
    } else if (zone.kind === 'boss_gate') {
      if (this.missionStage !== 'boss_solo') {
        this.hud.showToast(
          this.soloLiberated ||
            [
              'mbg_inspect',
              'mbg_confront',
              'kopdes_inspect',
              'kopdes_boss',
              'fasum_audit',
              'fasum_boss',
            ].includes(this.missionStage)
            ? 'Juragan Kartono sudah ditumbangkan dari Balai Kota!'
            : 'Kumpulkan dukungan warga dulu sebelum melawan Juragan Kartono!',
        );
      } else {
        const boss = this.enemies.find((e) => e.tag === 'boss');
        if (boss) boss.aggro = true;
        this.hud.showToast('Juragan Kartono muncul di Pendopo Balai Kota!');
      }
    } else if (zone.kind === 'mbg_inspect') {
      if (this.missionStage !== 'mbg_inspect') {
        this.hud.showToast(
          this.missionStage === 'mbg_confront'
            ? 'Kalahkan Bandar Darmo & Oknum Pengawal SPPG MBG terlebih dahulu!'
            : 'Selesaikan dulu misi sebelum menuju Dapur SPPG MBG Penumping.',
        );
        return;
      }
      this.missionStage = 'mbg_confront';
      this.raiseWanted(1);
      for (const e of this.enemies) {
        if (e.tag === 'mbg_boss' || e.tag === 'mbg_guard') e.aggro = true;
      }
      this.hud.showToast('Terungkap! Porsi MBG dipotong 60%! Kalahkan Bandar Darmo & pengawalnya!');
      this.saveGame();
    } else if (zone.kind === 'kopdes_inspect') {
      if (this.missionStage !== 'kopdes_inspect') {
        this.hud.showToast(
          this.missionStage === 'kopdes_boss'
            ? 'Tumbangkan H. Subroto & Preman Proyek Gedung KDKMP!'
            : 'Audit Dapur MBG Penumping dulu sebelum mengusut Koperasi Merah Putih.',
        );
        return;
      }
      this.missionStage = 'kopdes_boss';
      this.raiseWanted(1);
      for (const e of this.enemies) {
        if (e.tag === 'kopdes_boss' || e.tag === 'kopdes_guard') e.aggro = true;
      }
      this.hud.showToast('RAB Gedung KDKMP di-markup 3x & besi tulangan dicuri! Lawan Pemborong Korup!');
      this.saveGame();
    } else if (zone.kind === 'fasum_puskesmas' || zone.kind === 'fasum_tanggul' || zone.kind === 'fasum_pju') {
      if (this.missionStage !== 'fasum_audit') {
        this.hud.showToast('Usut tuntas dulu kasus MBG & Koperasi Merah Putih sebelum audit Fasilitas Umum!');
        return;
      }
      // Pastikan preman lokal (dalam radius 16m dari zona) sudah kalah
      const blocker = this.enemies.find(
        (e) => e.alive && e.tag === 'fasum_guard' && Math.hypot(e.x - zone.x, e.z - zone.z) < 16,
      );
      if (blocker) {
        blocker.aggro = true;
        this.hud.showToast(`Kalahkan ${blocker.name} yang menghalangi audit fasilitas umum ini!`);
        return;
      }
      const key = zone.kind === 'fasum_puskesmas' ? 'puskesmas' : zone.kind === 'fasum_tanggul' ? 'tanggul' : 'pju';
      if (this.fasum[key]) {
        this.hud.showToast('Fasilitas umum ini sudah selesai diaudit dan dipulihkan!');
        return;
      }
      this.fasum[key] = true;
      this.player.money += 18000;
      this.player.support = Math.min(100, this.player.support + 4);
      this.audio.playCoin();
      this.applyFasumVisuals();

      const doneCount = Number(this.fasum.puskesmas) + Number(this.fasum.tanggul) + Number(this.fasum.pju);
      if (doneCount >= 3) {
        this.missionStage = 'fasum_boss';
        this.hud.updateRouteMapStatus(false, this.missionStage);
        this.hud.showToast('Semua 3 Fasilitas Umum bersih! Serbu Benteng Vastenburg hadapi Broto Kartel!');
      } else {
        this.hud.showToast(`Bukti korupsi fasilitas umum diamankan (${doneCount}/3 selesai)!`);
      }
      this.saveGame();
    } else if (zone.kind === 'fasum_boss_gate') {
      if (this.soloLiberated) {
        this.hud.showToast('Benteng Vastenburg bersih dari kartel proyek!');
      } else if (this.missionStage !== 'fasum_boss') {
        this.hud.showToast('Audit semua 3 Fasilitas Umum dulu sebelum duel di Benteng Vastenburg!');
      } else {
        for (const e of this.enemies) {
          if (e.tag === 'fasum_boss' || e.tag === 'fasum_guard') e.aggro = true;
        }
        this.hud.showToast('Broto Kartel muncul di pelataran Benteng Vastenburg!');
      }
    } else if (zone.kind === 'jakarta_gate') {
      if (!this.soloLiberated) {
        this.hud.showToast('Gerbang Menuju Jakarta masih diblokade! Selesaikan semua misi pembebasan Solo.');
      } else {
        this.paused = true;
        this.input.setBlocked(true);
        this.hud.openMapDialog(this.player, this.getMissionTargetPos(), this.missionStage, this.fasum);
      }
    }
  }

  private handleBuyAngkringan(item: ShopItem): void {
    if (this.player.money < item.price) {
      this.hud.showToast(`Uang belum cukup! Butuh Rp ${item.price.toLocaleString('id-ID')}. Kerja lagi di Pasar Gede.`);
      return;
    }
    this.player.money -= item.price;
    this.player.hunger = Math.min(100, this.player.hunger + item.hungerGain);
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + item.hpGain);
    this.player.stamina = Math.min(100, this.player.stamina + item.staminaGain);
    this.audio.playCoin();
    this.hud.refreshShopHeader(this.player);
    this.hud.showToast(`Menyantap ${item.name} — Tenaga pulih!`);

    if (this.missionStage === 'eat_angkringan') {
      this.missionStage = 'clear_pungli';
      this.hud.showToast('Perut kenyang! Sekarang berantas 3 Preman Pungli di Pasar Gede!');
      this.saveGame();
    }
  }

  private findNearbyInteractable(): InteractableZone | null {
    let best: InteractableZone | null = null;
    let bestDist = Infinity;
    for (const z of this.world.interactables) {
      if (z.kind === 'weapon_pickup') {
        const wp = this.world.weaponPickups.find((p) => p.id === z.id);
        if (wp?.collected) continue;
      }
      const d = Math.hypot(this.player.x - z.x, this.player.z - z.z);
      if (d <= z.radius && d < bestDist) {
        bestDist = d;
        best = z;
      }
    }
    return best;
  }

  private findNearbyVehicle(): VehicleEntity | null {
    let best: VehicleEntity | null = null;
    let bestD = Infinity;
    for (const v of this.vehicles) {
      if (v.occupied) continue;
      const d = Math.hypot(this.player.x - v.x, this.player.z - v.z);
      const maxD = v.kind === 'car' ? 3.2 : 2.6;
      if (d <= maxD && d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  private getMissionTargetPos(): { x: number; z: number } {
    switch (this.missionStage) {
      case 'work_pasar':
        return { x: SOLO_LANDMARKS.pasarGedeWork.x, z: SOLO_LANDMARKS.pasarGedeWork.z };
      case 'eat_angkringan':
        return { x: 10.2, z: -22 };
      case 'clear_pungli': {
        const alivePungli = this.enemies.find((e) => e.alive && e.tag === 'pungli');
        return alivePungli ? { x: alivePungli.x, z: alivePungli.z } : { x: 25, z: -47 };
      }
      case 'steal_dossier':
        return { x: this.world.dossierPos.x, z: this.world.dossierPos.z };
      case 'deliver_posronda':
        return { x: -11.5, z: 44 };
      case 'boss_solo':
        return { x: 4, z: -16 };
      case 'mbg_inspect':
        return { x: SOLO_LANDMARKS.dapurMbg.x, z: SOLO_LANDMARKS.dapurMbg.z - 9.2 };
      case 'mbg_confront': {
        const mb = this.enemies.find((e) => e.alive && (e.tag === 'mbg_boss' || e.tag === 'mbg_guard'));
        return mb ? { x: mb.x, z: mb.z } : { x: SOLO_LANDMARKS.dapurMbg.x, z: SOLO_LANDMARKS.dapurMbg.z - 10 };
      }
      case 'kopdes_inspect':
        return { x: SOLO_LANDMARKS.koperasiMerahPutih.x - 9.5, z: SOLO_LANDMARKS.koperasiMerahPutih.z };
      case 'kopdes_boss': {
        const kb = this.enemies.find((e) => e.alive && (e.tag === 'kopdes_boss' || e.tag === 'kopdes_guard'));
        return kb ? { x: kb.x, z: kb.z } : { x: SOLO_LANDMARKS.koperasiMerahPutih.x - 10, z: SOLO_LANDMARKS.koperasiMerahPutih.z };
      }
      case 'fasum_audit': {
        if (!this.fasum.puskesmas) return { x: SOLO_LANDMARKS.puskesmasPenumping.x + 8.5, z: SOLO_LANDMARKS.puskesmasPenumping.z };
        if (!this.fasum.tanggul) return { x: SOLO_LANDMARKS.tanggulKaliPepe.x, z: SOLO_LANDMARKS.tanggulKaliPepe.z };
        return { x: SOLO_LANDMARKS.tamanPjuManahan.x, z: SOLO_LANDMARKS.tamanPjuManahan.z + 4 };
      }
      case 'fasum_boss':
        return { x: SOLO_LANDMARKS.bentengVastenburg.x, z: SOLO_LANDMARKS.bentengVastenburg.z };
      case 'solo_liberated':
        return { x: this.world.jakartaGatePos.x + 3.5, z: this.world.jakartaGatePos.z };
    }
  }

  private resolveCircleColliders(entity: { x: number; z: number }, radius: number, entityY: number): void {
    const colliders: ColliderBox[] = this.world.colliders;
    for (const box of colliders) {
      if (entityY >= box.height - 0.25) continue; // Bisa melompat melewati halangan rendah
      const closestX = Math.max(box.minX, Math.min(entity.x, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(entity.z, box.maxZ));
      const dx = entity.x - closestX;
      const dz = entity.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          entity.x += (dx / dist) * push;
          entity.z += (dz / dist) * push;
        } else {
          const dl = Math.abs(entity.x - box.minX);
          const dr = Math.abs(box.maxX - entity.x);
          const dt = Math.abs(entity.z - box.minZ);
          const db = Math.abs(box.maxZ - entity.z);
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) entity.x = box.minX - radius;
          else if (m === dr) entity.x = box.maxX + radius;
          else if (m === dt) entity.z = box.minZ - radius;
          else entity.z = box.maxZ + radius;
        }
      }
    }
  }

  private syncPlayerMesh(): void {
    this.playerActor.root.position.set(this.player.x, this.player.y, this.player.z);
    this.playerActor.root.rotation.y = this.player.rotY;
    if (this.player.inVehicleId) {
      const veh = this.vehicles.find((v) => v.id === this.player.inVehicleId);
      this.playerActor.root.rotation.z = veh ? veh.mesh.rotation.z : 0;
    } else {
      this.playerActor.root.rotation.z = 0;
    }
  }

  private spawnImpactFlash(x: number, y: number, z: number, heavy: boolean): void {
    const geo = new THREE.RingGeometry(0.18, heavy ? 0.45 : 0.32, 16);
    const mat = new THREE.MeshBasicMaterial({
      color: heavy ? 0xff7b2f : 0xffd560,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.lookAt(this.camera.position);
    this.scene.add(mesh);
    this.impactFlashes.push({ mesh, timer: 0, maxTime: heavy ? 0.24 : 0.18 });
  }

  private updateImpactFlashes(dt: number): void {
    for (let i = this.impactFlashes.length - 1; i >= 0; i--) {
      const fx = this.impactFlashes[i];
      fx.timer += dt;
      const p = fx.timer / fx.maxTime;
      if (p >= 1) {
        this.scene.remove(fx.mesh);
        fx.mesh.geometry.dispose();
        (fx.mesh.material as THREE.Material).dispose();
        this.impactFlashes.splice(i, 1);
      } else {
        const s = 1 + p * 2.4;
        fx.mesh.scale.setScalar(s);
        fx.mesh.lookAt(this.camera.position);
        (fx.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.92;
      }
    }
  }

  private updateTrafficVehicles(dt: number): void {
    for (const tv of this.trafficVehicles) {
      let targetSpeed = tv.baseSpeed;
      const pFwd = tv.axis === 'z' ? (this.player.z - tv.z) * tv.dir : (this.player.x - tv.x) * tv.dir;
      const pLat = tv.axis === 'z' ? Math.abs(this.player.x - tv.x) : Math.abs(this.player.z - tv.z);
      if (pLat < 2.4 && pFwd > -0.6 && pFwd < tv.length * 0.5 + 5.5) {
        targetSpeed = 0;
      }

      for (const pv of this.vehicles) {
        if (pv.occupied) continue;
        const fwd = tv.axis === 'z' ? (pv.z - tv.z) * tv.dir : (pv.x - tv.x) * tv.dir;
        const lat = tv.axis === 'z' ? Math.abs(pv.x - tv.x) : Math.abs(pv.z - tv.z);
        if (lat < 2.0 && fwd > 0 && fwd < tv.length * 0.5 + 4.4) {
          targetSpeed = 0;
          break;
        }
      }

      for (const other of this.trafficVehicles) {
        if (other === tv || other.axis !== tv.axis) continue;
        const lat = tv.axis === 'z' ? Math.abs(other.x - tv.x) : Math.abs(other.z - tv.z);
        const fwd = tv.axis === 'z' ? (other.z - tv.z) * tv.dir : (other.x - tv.x) * tv.dir;
        if (lat < 1.8 && fwd > 0 && fwd < tv.length * 0.5 + 5.8) {
          targetSpeed = Math.min(targetSpeed, other.curSpeed);
        }
      }

      tv.curSpeed = THREE.MathUtils.lerp(tv.curSpeed, targetSpeed, 1 - Math.exp(-5.5 * dt));
      if (tv.axis === 'z') {
        tv.z += tv.curSpeed * tv.dir * dt;
        if (tv.dir < 0 && tv.z < tv.minCoord) tv.z = tv.maxCoord;
        else if (tv.dir > 0 && tv.z > tv.maxCoord) tv.z = tv.minCoord;
      } else {
        tv.x += tv.curSpeed * tv.dir * dt;
        if (tv.dir < 0 && tv.x < tv.minCoord) tv.x = tv.maxCoord;
        else if (tv.dir > 0 && tv.x > tv.maxCoord) tv.x = tv.minCoord;
      }

      // Belok halus memutari Monumen Bundaran Gladag (18, 26)
      let renderX = tv.x;
      let renderZ = tv.z;
      let renderRotY = tv.rotY;
      if (tv.axis === 'x') {
        const dx = tv.x - 18;
        if (Math.abs(dx) < 10.5 && Math.abs(tv.z - 26) < 8.4) {
          const arc = 0.5 + 0.5 * Math.cos((dx / 10.5) * Math.PI);
          const side = tv.z >= 26 ? 1 : -1;
          const targetZ = 26 + side * 8.4;
          renderZ = THREE.MathUtils.lerp(tv.z, targetZ, arc);
          const slope = -0.5 * (Math.PI / 10.5) * Math.sin((dx / 10.5) * Math.PI) * (targetZ - tv.z);
          renderRotY = tv.rotY - tv.dir * Math.atan(slope);
        }
      } else {
        const dz = tv.z - 26;
        if (Math.abs(dz) < 10.5 && Math.abs(tv.x - 18) < 8.4) {
          const arc = 0.5 + 0.5 * Math.cos((dz / 10.5) * Math.PI);
          const side = tv.x >= 18 ? 1 : -1;
          const targetX = 18 + side * 8.4;
          renderX = THREE.MathUtils.lerp(tv.x, targetX, arc);
          const slope = -0.5 * (Math.PI / 10.5) * Math.sin((dz / 10.5) * Math.PI) * (targetX - tv.x);
          renderRotY = tv.rotY + tv.dir * Math.atan(slope);
        }
      }
      tv.mesh.position.set(renderX, 0, renderZ);
      tv.mesh.rotation.y = renderRotY;
    }
  }

  private updateMotoHeadlight(vehicle: VehicleEntity | null): void {
    const mode = this.atmosphere.mode;
    if (!vehicle || (vehicle.kind === 'bike' && mode !== 'malam')) {
      this.motoHeadlight.intensity = 0;
      this.motoBeamCone.visible = false;
      return;
    }

    const fwdX = Math.sin(vehicle.rotY);
    const fwdZ = Math.cos(vehicle.rotY);
    const offset = vehicle.kind === 'car' ? 1.85 : 0.65;

    this.motoHeadlight.position.set(vehicle.x + fwdX * offset, 0.9, vehicle.z + fwdZ * offset);
    this.motoHeadlightTarget.position.set(vehicle.x + fwdX * 14, 0.12, vehicle.z + fwdZ * 14);
    this.motoHeadlight.intensity = vehicle.kind === 'bike' ? 9 : mode === 'malam' ? 22 : mode === 'sore' ? 11 : 2.5;

    const coneMat = this.motoBeamCone.material as THREE.MeshBasicMaterial;
    if (mode === 'siang' || vehicle.kind === 'bike') {
      this.motoBeamCone.visible = false;
    } else {
      this.motoBeamCone.visible = true;
      coneMat.opacity = mode === 'malam' ? 0.24 : 0.11;
      this.motoBeamCone.position.set(vehicle.x + fwdX * offset, 0.86, vehicle.z + fwdZ * offset);
      this.motoBeamCone.rotation.y = vehicle.rotY;
      this.motoBeamCone.rotation.x = 0.09;
      this.motoBeamCone.rotation.z = vehicle.mesh.rotation.z * 0.5;
    }
  }

  private spawnDustPuff(x: number, y: number, z: number, vx: number, vz: number): void {
    if (this.dustParticles.length >= 16) return;
    const mat = new THREE.MeshBasicMaterial({
      color: this.atmosphere.mode === 'malam' ? 0x7b889c : 0xc4b59b,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), mat);
    mesh.position.set(x + (Math.random() - 0.5) * 0.18, y, z + (Math.random() - 0.5) * 0.18);
    this.scene.add(mesh);
    this.dustParticles.push({
      mesh,
      life: 0,
      maxLife: 0.38,
      vx: vx + (Math.random() - 0.5) * 0.6,
      vz: vz + (Math.random() - 0.5) * 0.6,
    });
  }

  private updateDustParticles(dt: number): void {
    for (let i = this.dustParticles.length - 1; i >= 0; i--) {
      const p = this.dustParticles[i];
      p.life += dt;
      const t = p.life / p.maxLife;
      if (t >= 1) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.dustParticles.splice(i, 1);
      } else {
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += dt * 0.65;
        p.mesh.position.z += p.vz * dt;
        p.mesh.scale.setScalar(1 + t * 2.1);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.36;
      }
    }
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}
