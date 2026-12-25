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
  GLADAG_CENTER,
  SOLO_JUNCTIONS,
  SOLO_LANDMARKS,
  SOLO_ROADS,
  SOLO_SIDEWALK_SEGMENTS,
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
  kind: VehicleKind;
  mesh: THREE.Object3D;
  rider: AnimatedActor | null;
  axis: 'x' | 'z';
  roadCoord: number;
  x: number;
  z: number;
  rotY: number;
  baseSpeed: number;
  curSpeed: number;
  dir: number;
  laneOffset: number;
  minCoord: number;
  maxCoord: number;
  length: number;
  turnCooldown: number;
  inRoundabout: boolean;
  roundaboutAngle: number;
  roundaboutExitDir: { axis: 'x' | 'z'; dir: number; roadCoord: number } | null;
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
      onCycleCameraZoom: () => this.cycleCameraZoom(),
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
          getTraffic: () => self.trafficVehicles,
          getCitizens: () => self.citizens,
          getColliders: () => self.world.colliders,
          getCameraRig: () => self.cameraRig,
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

  public cycleCameraZoom(): void {
    const label = this.cameraRig.cycleZoomPreset();
    this.hud.setCameraLabel(label);
    this.hud.showToast(`Jarak Kamera: ${label} (Bisa juga scroll mouse)`);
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
      knockdownTimer: 0,
      knockdownMax: 1.35,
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
      } else if (e.code === 'KeyV' && !this.hud.isAnyModalOpen() && !this.paused) {
        this.cycleCameraZoom();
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
      { id: 'bike_1', kind: 'bike', name: 'Sepeda Onthel Solo', asset: 'sepeda_solo', x: 11.8, z: 8.5, rotY: Math.PI, maxSpeed: 11.8, steerRate: 3.6, radius: 0.48, seatOffsetY: 0.08 },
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

  private createCarDriverSilhouette(): THREE.Group {
    const group = new THREE.Group();
    const jacketMat = new THREE.MeshStandardMaterial({ color: 0x263244, roughness: 0.78 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xc98b63, roughness: 0.72 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.85 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.24), jacketMat);
    torso.position.y = 0.05;
    group.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8), skinMat);
    head.position.y = 0.36;
    group.add(head);

    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
    hair.position.y = 0.38;
    group.add(hair);

    // Posisi setir kanan Indonesia di kabin mobil_indo
    group.position.set(-0.34, 0.94, 0.14);
    return group;
  }

  private spawnTrafficVehicles(): void {
    const slamet = SOLO_ROADS.find((r) => r.axis === 'x' && Math.abs(r.coord - GLADAG_CENTER.z) < 1) ?? SOLO_ROADS[0];
    const sudirman = SOLO_ROADS.find((r) => r.axis === 'z' && Math.abs(r.coord - GLADAG_CENTER.x) < 1) ?? SOLO_ROADS[0];
    const otherEw = SOLO_ROADS.filter((r) => r.axis === 'x' && r !== slamet);
    const otherNs = SOLO_ROADS.filter((r) => r.axis === 'z' && r !== sudirman);

    const plan: Array<{
      asset: 'mobil_indo' | 'motor_bebek' | 'sepeda_solo';
      kind: VehicleKind;
      paint?: string;
      road: (typeof SOLO_ROADS)[number];
      along: number;
      dir: number;
      speed: number;
      length: number;
    }> = [
      // Jl. Brigjen Slamet Riyadi (LHT: Eastbound dir=+1 di sisi Utara z < 26, Westbound dir=-1 di sisi Selatan z > 26)
      { asset: 'mobil_indo', kind: 'car', paint: '#6e7d8f', road: slamet, along: -62, dir: 1, speed: 6.4, length: 4.1 },
      { asset: 'mobil_indo', kind: 'car', paint: '#7c2329', road: slamet, along: 58, dir: -1, speed: 6.0, length: 4.1 },
      { asset: 'motor_bebek', kind: 'motor', road: slamet, along: -12, dir: 1, speed: 7.4, length: 2.0 },
      { asset: 'sepeda_solo', kind: 'bike', road: slamet, along: 46, dir: -1, speed: 3.5, length: 1.8 },
      // Jl. Jenderal Sudirman (LHT: Northbound dir=-1 di sisi Barat x < 18, Southbound dir=+1 di sisi Timur x > 18)
      { asset: 'mobil_indo', kind: 'car', paint: '#2d5a46', road: sudirman, along: -70, dir: -1, speed: 6.2, length: 4.1 },
      { asset: 'mobil_indo', kind: 'car', paint: '#a8997c', road: sudirman, along: 56, dir: 1, speed: 5.9, length: 4.1 },
      { asset: 'motor_bebek', kind: 'motor', road: sudirman, along: 64, dir: -1, speed: 7.6, length: 2.0 },
    ];

    if (otherEw[0]) {
      plan.push({
        asset: 'mobil_indo',
        kind: 'car',
        paint: '#3b4e6b',
        road: otherEw[0],
        along: (otherEw[0].min + otherEw[0].max) * 0.5 - 18,
        dir: 1,
        speed: 6.1,
        length: 4.1,
      });
    }
    if (otherEw[otherEw.length - 1] && otherEw[otherEw.length - 1] !== otherEw[0]) {
      const r = otherEw[otherEw.length - 1];
      plan.push({
        asset: 'motor_bebek',
        kind: 'motor',
        road: r,
        along: (r.min + r.max) * 0.5 + 16,
        dir: -1,
        speed: 7.2,
        length: 2.0,
      });
    }
    if (otherNs[0]) {
      const r = otherNs[0];
      plan.push({
        asset: 'sepeda_solo',
        kind: 'bike',
        road: r,
        along: Math.min(r.max - 18, Math.max(r.min + 18, 44)),
        dir: 1,
        speed: 3.3,
        length: 1.8,
      });
    }
    if (otherNs[otherNs.length - 1] && otherNs[otherNs.length - 1] !== otherNs[0]) {
      const r = otherNs[otherNs.length - 1];
      plan.push({
        asset: 'motor_bebek',
        kind: 'motor',
        road: r,
        along: Math.min(r.max - 18, Math.max(r.min + 18, 12)),
        dir: -1,
        speed: 7.1,
        length: 2.0,
      });
    }

    plan.forEach((spec, idx) => {
      const mesh = spec.paint
        ? this.assets.spawnProp(spec.asset, { car_paint: spec.paint })
        : this.assets.spawnProp(spec.asset);

      const laneOffset =
        spec.kind === 'car' ? Math.min(2.9, spec.road.width * 0.24) : Math.min(4.2, spec.road.width * 0.36);
      const fx = spec.road.axis === 'x' ? spec.dir : 0;
      const fz = spec.road.axis === 'z' ? spec.dir : 0;
      const leftX = fz;
      const leftZ = -fx;
      const x = spec.road.axis === 'z' ? spec.road.coord + leftX * laneOffset : spec.along;
      const z = spec.road.axis === 'x' ? spec.road.coord + leftZ * laneOffset : spec.along;
      const rotY = Math.atan2(fx, fz);

      mesh.position.set(x, 0, z);
      mesh.rotation.y = rotY;

      let rider: AnimatedActor | null = null;
      if (spec.kind === 'motor' || spec.kind === 'bike') {
        rider = this.assets.spawnCharacter('char_warga');
        rider.root.position.set(0, spec.kind === 'bike' ? 0.02 : -0.06, -0.14);
        rider.root.rotation.set(0, 0, 0);
        mesh.add(rider.root);
        this.assets.setActorAnimation(rider, 'ride', 1.0);
        rider.mixer?.update(idx * 0.27);
      } else {
        mesh.add(this.createCarDriverSilhouette());
      }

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
        kind: spec.kind,
        mesh,
        rider,
        axis: spec.road.axis,
        roadCoord: spec.road.coord,
        x,
        z,
        rotY,
        baseSpeed: spec.speed,
        curSpeed: spec.speed,
        dir: spec.dir,
        laneOffset,
        minCoord: spec.road.min + 6,
        maxCoord: spec.road.max - 6,
        length: spec.length,
        turnCooldown: 1.2 + (idx % 3) * 0.4,
        inRoundabout: false,
        roundaboutAngle: 0,
        roundaboutExitDir: null,
        headlightMat,
        taillightMat,
      });
    });
  }

  private spawnCitizens(): void {
    const priorityIds = [
      'citywalk_ngarsopuro_kauman',
      'citywalk_laweyan_sriwedari',
      'citywalk_gladag_pasarkliwon',
      'northwalk_ngarsopuro_kauman',
      'northwalk_laweyan_sriwedari',
      'northwalk_gladag_pasarkliwon',
      'sudirman_w_kalipepe_balaikota',
      'sudirman_e_kalipepe_balaikota',
      'sudirman_w_balaikota_gladag',
      'sudirman_e_balaikota_gladag',
      'sudirman_w_alun_utara',
      'citywalk_barat_manahan',
    ];
    const selected = priorityIds
      .map((id) => SOLO_SIDEWALK_SEGMENTS.find((s) => s.id === id))
      .filter((s): s is (typeof SOLO_SIDEWALK_SEGMENTS)[number] => Boolean(s));

    for (const seg of SOLO_SIDEWALK_SEGMENTS) {
      if (selected.length >= 12) break;
      if (seg.length >= 8 && !selected.includes(seg)) selected.push(seg);
    }

    selected.forEach((seg, idx) => {
      const minX = seg.axis === 'x' ? seg.x - seg.length * 0.5 : seg.x - seg.width * 0.5;
      const maxX = seg.axis === 'x' ? seg.x + seg.length * 0.5 : seg.x + seg.width * 0.5;
      const minZ = seg.axis === 'z' ? seg.z - seg.length * 0.5 : seg.z - seg.width * 0.5;
      const maxZ = seg.axis === 'z' ? seg.z + seg.length * 0.5 : seg.z + seg.width * 0.5;

      const marginMain = Math.min(1.6, seg.length * 0.14);
      const minRange = (seg.axis === 'x' ? minX : minZ) + marginMain;
      const maxRange = (seg.axis === 'x' ? maxX : maxZ) - marginMain;
      const laneCoord = seg.axis === 'x' ? seg.z : seg.x;
      const midAlong = (minRange + maxRange) * 0.5;
      const startAlong = THREE.MathUtils.clamp(
        midAlong + ((idx % 3) - 1) * Math.min(5, (maxRange - minRange) * 0.25),
        minRange,
        maxRange,
      );

      const entity = {
        x: seg.axis === 'x' ? startAlong : laneCoord,
        z: seg.axis === 'z' ? startAlong : laneCoord,
      };
      this.resolveCircleColliders(entity, 0.4, 0);
      entity.x = THREE.MathUtils.clamp(entity.x, minX + 0.38, maxX - 0.38);
      entity.z = THREE.MathUtils.clamp(entity.z, minZ + 0.38, maxZ - 0.38);

      const dir = idx % 2 === 0 ? 1 : -1;
      const rotY = seg.axis === 'z' ? (dir > 0 ? 0 : Math.PI) : dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      const actor = this.assets.spawnCharacter('char_warga');
      actor.root.position.set(entity.x, 0, entity.z);
      actor.root.rotation.y = rotY;
      this.assets.setActorAnimation(actor, idx % 4 === 0 ? 'idle' : 'walk');
      actor.mixer?.update(idx * 0.19);
      this.scene.add(actor.root);

      this.citizens.push({
        actor,
        axis: seg.axis,
        x: entity.x,
        z: entity.z,
        rotY,
        speed: 1.28 + (idx % 4) * 0.1,
        dir,
        laneCoord,
        minRange,
        maxRange,
        minX,
        maxX,
        minZ,
        maxZ,
        pauseTimer: idx % 4 === 0 ? 1.1 + (idx % 3) * 0.4 : 0,
        knockdownTimer: 0,
      });
    });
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
    this.playerActor.root.visible = true;
    this.resolveCircleColliders(this.player, 0.42, 0);
    this.resolveEntityAgainstVehicles(this.player, 0.42, 0);
    this.syncPlayerMesh();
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
      this.resolveCircleColliders(this.player, 0.42, 0);
      this.resolveEntityAgainstVehicles(this.player, 0.42, 0);
      this.syncPlayerMesh();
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
    this.cameraRig.applyZoomDelta(snap.camDeltaZoom);

    if (snap.weaponSlotPressed !== null && snap.weaponSlotPressed < WEAPON_ORDER.length) {
      this.equipWeapon(WEAPON_ORDER[snap.weaponSlotPressed], true);
    }

    this.updateSurvival(dt, snap.sprint);

    // Toggle kendaraan (F): Mobil, Motor Bebek, atau Sepeda Onthel
    const activeVehicle = this.player.inVehicleId
      ? this.vehicles.find((v) => v.id === this.player.inVehicleId) ?? null
      : null;
    const nearbyVehicle = !activeVehicle ? this.findNearbyVehicle() : null;

    if (snap.vehiclePressed && this.player.knockdownTimer <= 0) {
      if (activeVehicle) {
        activeVehicle.occupied = false;
        const stepOut = activeVehicle.kind === 'car' ? 1.65 : 1.15;
        this.player.x = activeVehicle.x - Math.cos(activeVehicle.rotY) * stepOut;
        this.player.z = activeVehicle.z + Math.sin(activeVehicle.rotY) * stepOut;
        this.player.y = 0;
        this.player.vy = 0;
        this.player.onGround = true;
        this.resolveCircleColliders(this.player, 0.42, 0);
        this.resolveEntityAgainstVehicles(this.player, 0.42, 0);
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

    // Animasi Batara Kresna Railbus & Sungai Kali Pepe + tumbukan kereta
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

    if (!this.player.inVehicleId && this.player.y < 3.0) {
      const cx = Math.max(this.bataraX - 7.8, Math.min(this.player.x, this.bataraX + 7.8));
      const cz = Math.max(31.5, Math.min(this.player.z, 34.1));
      const bdx = this.player.x - cx;
      const bdz = this.player.z - cz;
      const bDistSq = bdx * bdx + bdz * bdz;
      if (bDistSq < 0.42 * 0.42) {
        const bDist = Math.sqrt(bDistSq);
        const push = 0.48 - bDist;
        const nx = bDist > 0.001 ? bdx / bDist : this.bataraDir;
        const nz = bDist > 0.001 ? bdz / bDist : (this.player.z >= 32.8 ? 1 : -1);
        this.player.x += nx * push;
        this.player.z += nz * push;
        if (this.player.knockdownTimer <= 0) {
          this.triggerPlayerKnockdown(this.bataraDir, nz * 0.35, 16, 'Railbus Batara Kresna');
        }
      }
    }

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
    if (this.player.knockdownTimer > 0) {
      this.player.knockdownTimer = Math.max(0, this.player.knockdownTimer - dt);
      const decay = Math.exp(-4.8 * dt);
      this.player.vx *= decay;
      this.player.vz *= decay;
      this.player.x += this.player.vx * dt;
      this.player.z += this.player.vz * dt;

      const prevY = this.player.y;
      this.player.vy -= 26 * dt;
      this.player.y += this.player.vy * dt;

      this.resolveCircleColliders(this.player, 0.42, this.player.y);
      this.resolveEntityAgainstVehicles(this.player, 0.42, this.player.y);

      const supportY = this.getGroundSupportY(this.player.x, this.player.z, prevY);
      if (this.player.y <= supportY) {
        this.player.y = supportY;
        this.player.vy = 0;
        this.player.onGround = true;
      } else {
        this.player.onGround = false;
      }
      this.player.x = THREE.MathUtils.clamp(this.player.x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
      this.player.z = THREE.MathUtils.clamp(this.player.z, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
      if (this.player.knockdownTimer === 0) {
        this.assets.setActorAnimation(this.playerActor, 'idle');
      }
      return;
    }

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

    // Fisika vertikal Lompat + Platform mendarat di atas objek & atap mobil
    const prevY = this.player.y;
    const prevVy = this.player.vy;
    this.player.vy -= 26 * dt;
    this.player.y += this.player.vy * dt;

    this.resolveCircleColliders(this.player, 0.42, this.player.y);
    this.resolveEntityAgainstVehicles(this.player, 0.42, this.player.y);
    if (this.player.y < 1.35) {
      for (const c of this.citizens) {
        if (c.knockdownTimer > 0 || !c.actor.root.visible) continue;
        this.pushOutOfCircle(this.player, 0.42, c.x, c.z, 0.34);
      }
    }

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
      if (box.height <= 0.1 || box.height > 2.2) continue; // Objek rendah yg dapat dinaiki dengan melompat
      if (x > box.minX - r && x < box.maxX + r && z > box.minZ - r && z < box.maxZ + r) {
        if (prevY >= box.height - 0.32) {
          groundY = Math.max(groundY, box.height);
        }
      }
    }
    for (const v of this.vehicles) {
      if (v.id === this.player.inVehicleId) continue;
      const dx = x - v.x;
      const dz = z - v.z;
      const sin = Math.sin(v.rotY);
      const cos = Math.cos(v.rotY);
      const localFwd = dx * sin + dz * cos;
      const localSide = dx * cos - dz * sin;
      const halfW = v.kind === 'car' ? 0.94 : 0.42;
      const halfL = v.kind === 'car' ? 1.98 : 0.88;
      const roofH = v.kind === 'car' ? 1.54 : v.kind === 'motor' ? 0.98 : 0.9;
      if (Math.abs(localSide) < halfW + r && Math.abs(localFwd) < halfL + r && prevY >= roofH - 0.35) {
        groundY = Math.max(groundY, roofH);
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

    this.resolveVehicleWorldAndTraffic(vehicle);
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
    for (let i = 0; i < this.citizens.length; i++) {
      const c = this.citizens[i];
      const dxp = this.player.x - c.x;
      const dzp = this.player.z - c.z;
      const near = dxp * dxp + dzp * dzp < 88 * 88;
      c.actor.root.visible = near;
      if (!near && c.knockdownTimer <= 0) continue;

      if (c.knockdownTimer > 0) {
        c.knockdownTimer = Math.max(0, c.knockdownTimer - dt);
        this.resolveCircleColliders(c, 0.36, 0);
        this.resolveEntityAgainstVehicles(c, 0.36, 0);
        const p = 1 - c.knockdownTimer / 1.35;
        let lie = 1;
        if (p < 0.2) lie = p / 0.2;
        else if (p > 0.65) lie = Math.max(0, (1 - p) / 0.35);
        c.actor.root.rotation.x = -lie * Math.PI * 0.45;
        c.actor.root.position.set(c.x, lie * 0.22, c.z);
        c.actor.root.rotation.y = c.rotY;
        if (c.knockdownTimer === 0) {
          c.actor.root.rotation.x = 0;
          c.x = THREE.MathUtils.clamp(c.x, c.minX + 0.38, c.maxX - 0.38);
          c.z = THREE.MathUtils.clamp(c.z, c.minZ + 0.38, c.maxZ - 0.38);
        }
        if (c.actor.mixer) c.actor.mixer.update(dt);
        continue;
      }

      c.actor.root.rotation.x = 0;

      if (c.pauseTimer > 0) {
        c.pauseTimer = Math.max(0, c.pauseTimer - dt);
        this.assets.setActorAnimation(c.actor, 'idle');
      } else {
        if (c.axis === 'z') {
          c.z += c.speed * c.dir * dt;
          c.x = THREE.MathUtils.lerp(c.x, c.laneCoord, Math.min(1, dt * 1.6));
          if (c.z >= c.maxRange) {
            c.z = c.maxRange;
            c.dir = -1;
            c.pauseTimer = 1.2 + Math.random() * 1.4;
          } else if (c.z <= c.minRange) {
            c.z = c.minRange;
            c.dir = 1;
            c.pauseTimer = 1.2 + Math.random() * 1.4;
          }
        } else {
          c.x += c.speed * c.dir * dt;
          c.z = THREE.MathUtils.lerp(c.z, c.laneCoord, Math.min(1, dt * 1.6));
          if (c.x >= c.maxRange) {
            c.x = c.maxRange;
            c.dir = -1;
            c.pauseTimer = 1.2 + Math.random() * 1.4;
          } else if (c.x <= c.minRange) {
            c.x = c.minRange;
            c.dir = 1;
            c.pauseTimer = 1.2 + Math.random() * 1.4;
          }
        }

        if (c.pauseTimer <= 0 && Math.random() < 0.055 * dt) {
          c.pauseTimer = 1.2 + Math.random() * 1.5;
        }

        this.resolveCircleColliders(c, 0.36, 0);
        this.resolveEntityAgainstVehicles(c, 0.36, 0);

        // Jaga jarak antar warga di trotoar
        for (let j = i + 1; j < this.citizens.length; j++) {
          const other = this.citizens[j];
          const sdx = c.x - other.x;
          const sdz = c.z - other.z;
          const sDistSq = sdx * sdx + sdz * sdz;
          if (sDistSq < 0.85 * 0.85 && sDistSq > 0.0001) {
            const sDist = Math.sqrt(sDistSq);
            const push = (0.85 - sDist) * 0.5;
            c.x += (sdx / sDist) * push;
            c.z += (sdz / sDist) * push;
            other.x -= (sdx / sDist) * push;
            other.z -= (sdz / sDist) * push;
          }
        }

        c.x = THREE.MathUtils.clamp(c.x, c.minX + 0.35, c.maxX - 0.35);
        c.z = THREE.MathUtils.clamp(c.z, c.minZ + 0.35, c.maxZ - 0.35);

        const targetRot =
          c.axis === 'z'
            ? c.dir > 0
              ? 0
              : Math.PI
            : c.dir > 0
              ? Math.PI / 2
              : -Math.PI / 2;
        c.rotY = lerpAngle(c.rotY, targetRot, 1 - Math.exp(-8 * dt));
        this.assets.setActorAnimation(c.actor, c.pauseTimer > 0 ? 'idle' : 'walk');
      }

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
          this.resolveEntityAgainstVehicles(e, 0.44, 0);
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
        const hdx = e.homeX - e.x;
        const hdz = e.homeZ - e.z;
        const hdist = Math.hypot(hdx, hdz);
        if (hdist > 0.6) {
          e.x += (hdx / hdist) * 1.5 * dt;
          e.z += (hdz / hdist) * 1.5 * dt;
          this.resolveCircleColliders(e, 0.44, 0);
          this.resolveEntityAgainstVehicles(e, 0.44, 0);
          e.rotY = lerpAngle(e.rotY, Math.atan2(hdx, hdz), 1 - Math.exp(-8 * dt));
          this.assets.setActorAnimation(e.actor, 'walk');
        } else {
          const baseLook = Math.atan2(18 - e.homeX, 26 - e.homeZ);
          const sway = Math.sin(this.elapsedTime * 0.55 + e.homeX * 0.3 + e.homeZ * 0.2) * 0.32;
          e.rotY = lerpAngle(e.rotY, baseLook + sway, 1 - Math.exp(-3 * dt));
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

  private triggerPlayerKnockdown(dirX: number, dirZ: number, dmg: number, sourceName: string): void {
    if (this.player.knockdownTimer > 0 || this.player.invulnTimer > 0 || this.player.inVehicleId || this.paused) return;
    const norm = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / norm;
    const nz = dirZ / norm;
    this.player.knockdownMax = 1.35;
    this.player.knockdownTimer = 1.35;
    this.player.invulnTimer = 1.55;
    this.player.attackTimer = 0;
    this.player.dodgeTimer = 0;
    this.player.vx = nx * 6.4;
    this.player.vz = nz * 6.4;
    this.player.vy = 2.6;
    this.player.onGround = false;
    this.player.rotY = Math.atan2(-nx, -nz);
    this.player.hp = Math.max(0, this.player.hp - Math.round(dmg));
    this.audio.playHurt();
    this.cameraRig.addTrauma(0.45);
    this.spawnImpactFlash(this.player.x, 0.85, this.player.z, true);
    this.spawnDustPuff(this.player.x, 0.12, this.player.z, nx * 1.4, nz * 1.4);
    this.assets.setActorAnimation(this.playerActor, 'idle');
    this.hud.showToast(`Tertabrak ${sourceName}! (-${Math.round(dmg)} Darah)`);
    if (this.player.hp <= 0) {
      this.handlePlayerDefeat();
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
        this.player.knockdownTimer = 0;
        this.player.inVehicleId = null;
        this.playerActor.root.visible = true;
        this.player.x = SOLO_LANDMARKS.posRonda.x + 3;
        this.player.y = 0;
        this.player.vy = 0;
        this.player.z = SOLO_LANDMARKS.posRonda.z;
        for (const e of this.enemies) {
          if (e.tag === 'oknum_wave') e.aggro = false;
        }
        this.syncPlayerMesh();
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

  private resolveCircleColliders(entity: { x: number; z: number }, radius: number, entityY: number): boolean {
    const colliders: ColliderBox[] = this.world.colliders;
    let collided = false;
    for (const box of colliders) {
      if (entityY >= box.height - 0.25) continue; // Bisa melompat melewati halangan rendah
      const closestX = Math.max(box.minX, Math.min(entity.x, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(entity.z, box.maxZ));
      const dx = entity.x - closestX;
      const dz = entity.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        collided = true;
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
    return collided;
  }

  private getVehicleHitCircles(
    x: number,
    z: number,
    rotY: number,
    kind: VehicleKind,
  ): Array<{ x: number; z: number; r: number }> {
    const fx = Math.sin(rotY);
    const fz = Math.cos(rotY);
    if (kind === 'car') {
      return [
        { x: x - fx * 1.25, z: z - fz * 1.25, r: 0.94 },
        { x, z, r: 0.96 },
        { x: x + fx * 1.25, z: z + fz * 1.25, r: 0.94 },
      ];
    }
    if (kind === 'motor') {
      return [
        { x: x - fx * 0.45, z: z - fz * 0.45, r: 0.44 },
        { x: x + fx * 0.45, z: z + fz * 0.45, r: 0.44 },
      ];
    }
    return [
      { x: x - fx * 0.42, z: z - fz * 0.42, r: 0.38 },
      { x: x + fx * 0.42, z: z + fz * 0.42, r: 0.38 },
    ];
  }

  private pushOutOfCircle(
    entity: { x: number; z: number },
    entityRadius: number,
    cx: number,
    cz: number,
    circleRadius: number,
  ): void {
    const dx = entity.x - cx;
    const dz = entity.z - cz;
    const minDist = entityRadius + circleRadius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      const push = minDist - dist;
      const nx = dist > 0.0001 ? dx / dist : 1;
      const nz = dist > 0.0001 ? dz / dist : 0;
      entity.x += nx * push;
      entity.z += nz * push;
    }
  }

  private resolveEntityAgainstVehicles(
    entity: { x: number; z: number },
    radius: number,
    entityY: number,
    ignoreVehicleId?: string | null,
  ): void {
    for (const v of this.vehicles) {
      if (ignoreVehicleId && v.id === ignoreVehicleId) continue;
      const roofH = v.kind === 'car' ? 1.54 : v.kind === 'motor' ? 0.98 : 0.9;
      if (entityY >= roofH - 0.22) continue;
      for (const vc of this.getVehicleHitCircles(v.x, v.z, v.rotY, v.kind)) {
        this.pushOutOfCircle(entity, radius, vc.x, vc.z, vc.r);
      }
    }
    for (const tv of this.trafficVehicles) {
      const roofH = tv.kind === 'car' ? 1.54 : tv.kind === 'motor' ? 0.98 : 0.9;
      if (entityY >= roofH - 0.22) continue;
      for (const vc of this.getVehicleHitCircles(tv.x, tv.z, tv.rotY, tv.kind)) {
        this.pushOutOfCircle(entity, radius, vc.x, vc.z, vc.r);
      }
    }
  }

  private resolveVehicleWorldAndTraffic(vehicle: VehicleEntity): void {
    let maxWallPush = 0;

    // 1. Multi-lingkaran terhadap bangunan, tiang PJU, pagar & Stadion Manahan
    for (let pass = 0; pass < 2; pass++) {
      const circles = this.getVehicleHitCircles(vehicle.x, vehicle.z, vehicle.rotY, vehicle.kind);
      for (const hc of circles) {
        const probe = { x: hc.x, z: hc.z };
        this.resolveCircleColliders(probe, hc.r, 0);
        const px = probe.x - hc.x;
        const pz = probe.z - hc.z;
        const pLen = Math.hypot(px, pz);
        if (pLen > 0.0001) {
          vehicle.x += px;
          vehicle.z += pz;
          maxWallPush = Math.max(maxWallPush, pLen);
        }
      }
    }
    if (maxWallPush > 0.008) {
      if (Math.abs(vehicle.speed) > 8.5) {
        this.cameraRig.addTrauma(0.14);
        this.audio.playHurt();
      }
      vehicle.speed *= Math.max(0.25, 1 - Math.min(0.65, maxWallPush * 4.5));
    }

    // 2. Kendaraan parkir lain (dorong ringan jika tersenggol)
    for (const other of this.vehicles) {
      if (other === vehicle) continue;
      const myCircles = this.getVehicleHitCircles(vehicle.x, vehicle.z, vehicle.rotY, vehicle.kind);
      const otherCircles = this.getVehicleHitCircles(other.x, other.z, other.rotY, other.kind);
      for (const mc of myCircles) {
        for (const oc of otherCircles) {
          const dx = mc.x - oc.x;
          const dz = mc.z - oc.z;
          const minD = mc.r + oc.r;
          const dSq = dx * dx + dz * dz;
          if (dSq < minD * minD) {
            const d = Math.sqrt(dSq);
            const push = minD - d;
            const nx = d > 0.001 ? dx / d : 1;
            const nz = d > 0.001 ? dz / d : 0;
            vehicle.x += nx * push * 0.65;
            vehicle.z += nz * push * 0.65;
            other.x -= nx * push * 0.35;
            other.z -= nz * push * 0.35;
            this.resolveCircleColliders(other, other.radius, 0);
            other.mesh.position.set(other.x, 0, other.z);
            vehicle.speed *= 0.72;
          }
        }
      }
    }

    // 3. Kendaraan lalu lintas AI
    for (const tv of this.trafficVehicles) {
      const myCircles = this.getVehicleHitCircles(vehicle.x, vehicle.z, vehicle.rotY, vehicle.kind);
      const tvCircles = this.getVehicleHitCircles(tv.x, tv.z, tv.rotY, tv.kind);
      for (const mc of myCircles) {
        for (const tc of tvCircles) {
          const dx = mc.x - tc.x;
          const dz = mc.z - tc.z;
          const minD = mc.r + tc.r;
          const dSq = dx * dx + dz * dz;
          if (dSq < minD * minD) {
            const d = Math.sqrt(dSq);
            const push = minD - d;
            const nx = d > 0.001 ? dx / d : 1;
            const nz = d > 0.001 ? dz / d : 0;
            vehicle.x += nx * push;
            vehicle.z += nz * push;
            vehicle.speed *= 0.45;
            tv.curSpeed = 0;
          }
        }
      }
    }

    // 4. Railbus Batara Kresna (z = 32.8)
    const trainMinX = this.bataraX - 7.8;
    const trainMaxX = this.bataraX + 7.8;
    const trainMinZ = 31.5;
    const trainMaxZ = 34.1;
    for (const mc of this.getVehicleHitCircles(vehicle.x, vehicle.z, vehicle.rotY, vehicle.kind)) {
      const cx = Math.max(trainMinX, Math.min(mc.x, trainMaxX));
      const cz = Math.max(trainMinZ, Math.min(mc.z, trainMaxZ));
      const dx = mc.x - cx;
      const dz = mc.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < mc.r * mc.r) {
        const d = Math.sqrt(dSq);
        const push = mc.r - d;
        const nx = d > 0.001 ? dx / d : 0;
        const nz = d > 0.001 ? dz / d : vehicle.z >= 32.8 ? 1 : -1;
        vehicle.x += nx * push;
        vehicle.z += nz * push;
        vehicle.speed = -vehicle.speed * 0.35;
        this.damagePlayer(12, 'Railbus Batara Kresna');
      }
    }

    // 5. Warga pejalan kaki tersenggol kendaraan pemain -> jatuh & bangun kembali
    if (Math.abs(vehicle.speed) > 2.8) {
      const myCircles = this.getVehicleHitCircles(vehicle.x, vehicle.z, vehicle.rotY, vehicle.kind);
      for (const c of this.citizens) {
        if (c.knockdownTimer > 0) continue;
        for (const mc of myCircles) {
          const dx = c.x - mc.x;
          const dz = c.z - mc.z;
          const minD = mc.r + 0.42;
          const dSq = dx * dx + dz * dz;
          if (dSq < minD * minD) {
            const d = Math.sqrt(dSq);
            const push = minD + 0.25 - d;
            const nx = d > 0.001 ? dx / d : 1;
            const nz = d > 0.001 ? dz / d : 0;
            c.x += nx * push;
            c.z += nz * push;
            c.knockdownTimer = 1.35;
            this.assets.setActorAnimation(c.actor, 'idle');
            vehicle.speed *= 0.85;
            break;
          }
        }
      }
    }
  }

  private syncPlayerMesh(): void {
    let visualY = this.player.y;
    let rotX = 0;
    let rotZ = 0;
    if (this.player.inVehicleId) {
      const veh = this.vehicles.find((v) => v.id === this.player.inVehicleId);
      rotZ = veh ? veh.mesh.rotation.z : 0;
    } else if (this.player.knockdownTimer > 0) {
      const elapsed = 1 - this.player.knockdownTimer / Math.max(0.1, this.player.knockdownMax);
      let lieFactor = 1;
      if (elapsed < 0.2) lieFactor = elapsed / 0.2;
      else if (elapsed > 0.65) lieFactor = Math.max(0, (1 - elapsed) / 0.35);
      rotX = -lieFactor * Math.PI * 0.46;
      visualY = Math.max(0, this.player.y) + lieFactor * 0.24;
    }
    this.playerActor.root.position.set(this.player.x, visualY, this.player.z);
    this.playerActor.root.rotation.x = rotX;
    this.playerActor.root.rotation.y = this.player.rotY;
    this.playerActor.root.rotation.z = rotZ;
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

  private isTrafficGreen(axis: 'x' | 'z'): boolean {
    const cycle = this.elapsedTime % 20;
    if (axis === 'x') return cycle < 8.5;
    return cycle >= 10.0 && cycle < 18.5;
  }

  private updateTrafficVehicles(dt: number): void {
    const nowGreenX = this.isTrafficGreen('x');
    const nowGreenZ = this.isTrafficGreen('z');

    for (const tv of this.trafficVehicles) {
      if (tv.turnCooldown > 0) tv.turnCooldown = Math.max(0, tv.turnCooldown - dt);

      const fx = Math.sin(tv.rotY);
      const fz = Math.cos(tv.rotY);
      let targetSpeed = tv.baseSpeed;

      // 1. Hentikan jika pemain baru tertabrak atau terlalu dekat di jalur depan
      if (!this.player.inVehicleId && this.player.y < 1.35) {
        const pdx = this.player.x - tv.x;
        const pdz = this.player.z - tv.z;
        const pFwd = pdx * fx + pdz * fz;
        const pLat = Math.abs(pdx * -fz + pdz * fx);
        if (this.player.knockdownTimer > 0) {
          if (pLat < 2.2 && pFwd > -0.5 && pFwd < tv.length * 0.5 + 5.0) {
            targetSpeed = 0;
          }
        } else if (pLat < 1.35 && pFwd > 0.4 && pFwd < tv.length * 0.5 + 3.2) {
          // Rem perlahan saat pejalan kaki di depan, namun kecepatan masih bisa menabrak jika mendadak menyeberang
          targetSpeed = Math.min(targetSpeed, pFwd < tv.length * 0.5 + 1.4 ? 1.0 : 3.2);
        }
      }

      // 2. Hormati kendaraan pemain/parkir di depan
      for (const pv of this.vehicles) {
        const dx = pv.x - tv.x;
        const dz = pv.z - tv.z;
        const fwd = dx * fx + dz * fz;
        const lat = Math.abs(dx * -fz + dz * fx);
        const otherHalf = pv.kind === 'car' ? 2.1 : 1.0;
        const corridorW = tv.kind === 'car' ? 1.85 : 1.35;
        if (lat < corridorW && fwd > 0 && fwd < tv.length * 0.5 + otherHalf + 3.6) {
          targetSpeed = Math.min(targetSpeed, fwd < tv.length * 0.5 + otherHalf + 1.4 ? 0 : 2.2);
        }
      }

      // 3. Jaga jarak aman dengan semua traffic (termasuk yang sedang belok atau di bundaran)
      for (const other of this.trafficVehicles) {
        if (other === tv) continue;
        const dx = other.x - tv.x;
        const dz = other.z - tv.z;
        const fwd = dx * fx + dz * fz;
        const lat = Math.abs(dx * -fz + dz * fx);
        const otherHalf = other.length * 0.5;
        const corridorW = tv.kind === 'car' || other.kind === 'car' ? 1.8 : 1.2;
        if (lat < corridorW && fwd > 0 && fwd < tv.length * 0.5 + otherHalf + 4.4) {
          if (fwd < tv.length * 0.5 + otherHalf + 1.7) {
            targetSpeed = 0;
          } else {
            targetSpeed = Math.min(targetSpeed, Math.max(0, other.curSpeed * 0.9));
          }
        }
      }

      // 4. Batara Kresna Railbus di Jl. Slamet Riyadi (z = 32.8): patuhi lintasan kereta
      if (tv.axis === 'z' && !tv.inRoundabout) {
        const distRail = (32.8 - tv.z) * tv.dir;
        const nearTrain = Math.abs(tv.x - this.bataraX) < 16.5;
        if (nearTrain && distRail > 2.2 && distRail < tv.length * 0.5 + 8.5) {
          targetSpeed = 0;
        }
      }

      // 5. Lampu lalu lintas & antrean persimpangan
      if (!tv.inRoundabout) {
        const axisGreen = tv.axis === 'x' ? nowGreenX : nowGreenZ;
        for (const j of SOLO_JUNCTIONS) {
          if (j.isRoundabout) continue;
          const onRoad = tv.axis === 'x' ? Math.abs(tv.roadCoord - j.z) < 1.5 : Math.abs(tv.roadCoord - j.x) < 1.5;
          if (!onRoad) continue;
          const crossHalf = (tv.axis === 'x' ? j.nsWidth : j.ewWidth) * 0.5;
          const distCenter = tv.axis === 'x' ? (j.x - tv.x) * tv.dir : (j.z - tv.z) * tv.dir;
          const stopDist = distCenter - tv.length * 0.5 - crossHalf - 0.9;

          if (!axisGreen && stopDist > -0.6 && stopDist < 9.5) {
            targetSpeed = stopDist < 0.5 ? 0 : Math.min(targetSpeed, Math.max(0.8, stopDist * 1.1));
          } else if (stopDist > -0.4 && stopDist < 7.0) {
            // Tunggu bila masih ada kendaraan melintang di dalam kotak persimpangan
            const blockedBox = this.trafficVehicles.some(
              (other) =>
                other !== tv &&
                other.axis !== tv.axis &&
                Math.abs(other.x - j.x) < j.nsWidth * 0.65 &&
                Math.abs(other.z - j.z) < j.ewWidth * 0.65,
            );
            if (blockedBox) targetSpeed = 0;
          }
        }
      }

      const accelRate = targetSpeed < tv.curSpeed ? 6.8 : 4.2;
      tv.curSpeed = THREE.MathUtils.lerp(tv.curSpeed, targetSpeed, 1 - Math.exp(-accelRate * dt));

      // 6. Navigasi Bundaran Gladag (LHT searah jarum jam: East -> South -> West -> North)
      if (!tv.inRoundabout && tv.turnCooldown <= 0) {
        const gdx = tv.x - GLADAG_CENTER.x;
        const gdz = tv.z - GLADAG_CENTER.z;
        const gDist = Math.hypot(gdx, gdz);
        const approachDot = (-gdx * fx - gdz * fz) / (gDist || 1);
        if (gDist <= 10.6 && gDist >= 5.2 && approachDot > 0.35) {
          const candidates: Array<{ axis: 'x' | 'z'; dir: number; roadCoord: number; weight: number }> = [
            { axis: 'x' as const, dir: 1, roadCoord: GLADAG_CENTER.z, weight: 0 },
            { axis: 'x' as const, dir: -1, roadCoord: GLADAG_CENTER.z, weight: 0 },
            { axis: 'z' as const, dir: 1, roadCoord: GLADAG_CENTER.x, weight: 0 },
            { axis: 'z' as const, dir: -1, roadCoord: GLADAG_CENTER.x, weight: 0 },
          ].filter((c) => !(c.axis === tv.axis && c.dir === -tv.dir));

          const straight = candidates.find((c) => c.axis === tv.axis && c.dir === tv.dir);
          const turns = candidates.filter((c) => c !== straight);
          const roll = Math.random();
          const chosen = roll < 0.58 && straight ? straight : turns[Math.floor(Math.random() * turns.length)] ?? candidates[0];

          tv.inRoundabout = true;
          tv.roundaboutAngle = Math.atan2(gdz, gdx);
          tv.roundaboutExitDir = { axis: chosen.axis, dir: chosen.dir, roadCoord: chosen.roadCoord };
        }
      }

      if (tv.inRoundabout && tv.roundaboutExitDir) {
        const ringR = 8.4;
        tv.roundaboutAngle += (tv.curSpeed / ringR) * dt;
        const curR = Math.hypot(tv.x - GLADAG_CENTER.x, tv.z - GLADAG_CENTER.z);
        const nextR = THREE.MathUtils.lerp(Math.max(6.2, curR), ringR, 1 - Math.exp(-6.0 * dt));

        tv.x = GLADAG_CENTER.x + Math.cos(tv.roundaboutAngle) * nextR;
        tv.z = GLADAG_CENTER.z + Math.sin(tv.roundaboutAngle) * nextR;
        const tangentRot = Math.atan2(-Math.sin(tv.roundaboutAngle), Math.cos(tv.roundaboutAngle));
        tv.rotY = lerpAngle(tv.rotY, tangentRot, 1 - Math.exp(-10 * dt));

        const ex = tv.roundaboutExitDir;
        const exFx = ex.axis === 'x' ? ex.dir : 0;
        const exFz = ex.axis === 'z' ? ex.dir : 0;
        const exLeftX = exFz;
        const exLeftZ = -exFx;
        const exitTheta = Math.atan2(
          exFz * ringR + exLeftZ * tv.laneOffset,
          exFx * ringR + exLeftX * tv.laneOffset,
        );
        const normAngleDiff = ((exitTheta - tv.roundaboutAngle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
        if (normAngleDiff < 0.16 || normAngleDiff > Math.PI * 2 - 0.1) {
          const exitRoad = SOLO_ROADS.find((r) => r.axis === ex.axis && Math.abs(r.coord - ex.roadCoord) < 1);
          tv.inRoundabout = false;
          tv.roundaboutExitDir = null;
          tv.axis = ex.axis;
          tv.dir = ex.dir;
          tv.roadCoord = ex.roadCoord;
          if (exitRoad) {
            tv.minCoord = exitRoad.min + 6;
            tv.maxCoord = exitRoad.max - 6;
            tv.laneOffset = tv.kind === 'car' ? Math.min(2.9, exitRoad.width * 0.24) : Math.min(4.2, exitRoad.width * 0.36);
          }
          tv.turnCooldown = 2.6;
        }
      } else {
        // Pergerakan di jalur LHT (kiri jalan) & belokan mulus di persimpangan
        const hFx = tv.axis === 'x' ? tv.dir : 0;
        const hFz = tv.axis === 'z' ? tv.dir : 0;
        const targetRot = Math.atan2(hFx, hFz);
        tv.rotY = lerpAngle(tv.rotY, targetRot, 1 - Math.exp(-8.5 * dt));

        if (tv.axis === 'x') {
          tv.x += tv.curSpeed * tv.dir * dt;
          const targetZ = tv.roadCoord - tv.dir * tv.laneOffset;
          tv.z = THREE.MathUtils.lerp(tv.z, targetZ, 1 - Math.exp(-7.0 * dt));
          if (tv.dir > 0 && tv.x >= tv.maxCoord) {
            tv.x = tv.maxCoord;
            tv.dir = -1;
            tv.turnCooldown = 1.5;
          } else if (tv.dir < 0 && tv.x <= tv.minCoord) {
            tv.x = tv.minCoord;
            tv.dir = 1;
            tv.turnCooldown = 1.5;
          }
        } else {
          tv.z += tv.curSpeed * tv.dir * dt;
          const targetX = tv.roadCoord + tv.dir * tv.laneOffset;
          tv.x = THREE.MathUtils.lerp(tv.x, targetX, 1 - Math.exp(-7.0 * dt));
          if (tv.dir > 0 && tv.z >= tv.maxCoord) {
            tv.z = tv.maxCoord;
            tv.dir = -1;
            tv.turnCooldown = 1.5;
          } else if (tv.dir < 0 && tv.z <= tv.minCoord) {
            tv.z = tv.minCoord;
            tv.dir = 1;
            tv.turnCooldown = 1.5;
          }
        }

        // Kesempatan berbelok 90° di persimpangan reguler
        if (tv.turnCooldown <= 0 && tv.curSpeed > 1.2) {
          for (const j of SOLO_JUNCTIONS) {
            if (j.isRoundabout) continue;
            const onThis = tv.axis === 'x' ? Math.abs(tv.roadCoord - j.z) < 1.5 : Math.abs(tv.roadCoord - j.x) < 1.5;
            if (!onThis) continue;
            const alignCoord = tv.axis === 'x' ? tv.x - j.x : tv.z - j.z;
            if (Math.abs(alignCoord) < 0.75) {
              if (Math.random() < 0.34) {
                const newAxis: 'x' | 'z' = tv.axis === 'x' ? 'z' : 'x';
                const newCoord = newAxis === 'x' ? j.z : j.x;
                const nextRoad = SOLO_ROADS.find((r) => r.axis === newAxis && Math.abs(r.coord - newCoord) < 1.2);
                if (nextRoad) {
                  const canNeg = (newAxis === 'z' ? tv.z : tv.x) - nextRoad.min > 18;
                  const canPos = nextRoad.max - (newAxis === 'z' ? tv.z : tv.x) > 18;
                  if (canNeg || canPos) {
                    tv.axis = newAxis;
                    tv.roadCoord = nextRoad.coord;
                    tv.minCoord = nextRoad.min + 6;
                    tv.maxCoord = nextRoad.max - 6;
                    tv.dir = canNeg && canPos ? (Math.random() < 0.5 ? 1 : -1) : canPos ? 1 : -1;
                    tv.laneOffset = tv.kind === 'car' ? Math.min(2.9, nextRoad.width * 0.24) : Math.min(4.2, nextRoad.width * 0.36);
                    tv.turnCooldown = 3.2;
                    break;
                  }
                }
              }
              tv.turnCooldown = 1.6;
              break;
            }
          }
        }
      }

      tv.mesh.position.set(tv.x, 0, tv.z);
      tv.mesh.rotation.y = tv.rotY;

      if (tv.rider?.mixer && tv.curSpeed > 0.35) {
        tv.rider.mixer.update(dt * Math.min(1.45, Math.max(0.5, tv.curSpeed / 5.4)));
      }

      // 7. Deteksi tabrakan langsung ke pemain yang berjalan kaki -> jatuh & bangun kembali
      if (!this.player.inVehicleId && this.player.knockdownTimer <= 0 && this.player.y < 1.35 && tv.curSpeed > 2.2) {
        const hitCircles = this.getVehicleHitCircles(tv.x, tv.z, tv.rotY, tv.kind);
        for (const hc of hitCircles) {
          const hdx = this.player.x - hc.x;
          const hdz = this.player.z - hc.z;
          const hDist = Math.hypot(hdx, hdz);
          if (hDist < hc.r + 0.42) {
            const pPush = hc.r + 0.52 - hDist;
            const nx = hDist > 0.001 ? hdx / hDist : Math.sin(tv.rotY);
            const nz = hDist > 0.001 ? hdz / hDist : Math.cos(tv.rotY);
            this.player.x += nx * pPush;
            this.player.z += nz * pPush;
            const vehTitle =
              tv.kind === 'car' ? 'Mobil Lalu Lintas' : tv.kind === 'motor' ? 'Pengendara Motor' : 'Pesepeda Solo';
            this.triggerPlayerKnockdown(
              Math.sin(tv.rotY) + nx * 0.45,
              Math.cos(tv.rotY) + nz * 0.45,
              tv.kind === 'car' ? 14 : tv.kind === 'motor' ? 9 : 5,
              vehTitle,
            );
            tv.curSpeed *= 0.35;
            break;
          }
        }
      }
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
