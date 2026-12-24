import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { AssetLoader } from './AssetLoader.ts';
import {
  AtmosphereController,
  TIME_MODES,
  TIME_MODE_LABELS,
  type TimeOfDayMode,
} from './Atmosphere.ts';
import { AudioSynth } from './AudioSynth.ts';
import { CameraRig } from './CameraRig.ts';
import { InputController } from './InputController.ts';
import { buildSoloWorld, type SoloWorldRefs } from './SoloWorld.ts';
import type {
  AnimatedActor,
  CharacterAnimState,
  CitizenEntity,
  ColliderBox,
  EnemyEntity,
  InteractableZone,
  MissionStage,
  PlayerState,
  SaveData,
  VehicleEntity,
} from './types.ts';
import { GameHUD, type ShopItem } from '../ui/HUD.ts';

const SAVE_KEY = 'indonesian_survival_solo_v1';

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
  x: number;
  z: number;
  rotY: number;
  baseSpeed: number;
  curSpeed: number;
  dirZ: number;
  minZ: number;
  maxZ: number;
  length: number;
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
}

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
  private soloLiberated = false;

  private enemies: EnemyEntity[] = [];
  private citizens: CitizenEntity[] = [];
  private vehicles: VehicleEntity[] = [];
  private trafficVehicles: TrafficVehicle[] = [];
  private impactFlashes: Array<{ mesh: THREE.Mesh; timer: number; maxTime: number }> = [];
  private motoHeadlight!: THREE.SpotLight;
  private motoHeadlightTarget = new THREE.Object3D();
  private motoBeamCone!: THREE.Mesh;
  private dustParticles: Array<{ mesh: THREE.Mesh; life: number; maxLife: number; vx: number; vz: number }> = [];
  private dustSpawnTimer = 0;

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
    this.scene.fog = new THREE.FogExp2(0xc88d73, 0.005);

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.15, 380);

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
        Math.max(128, Math.round(window.innerWidth * 0.5)),
        Math.max(128, Math.round(window.innerHeight * 0.5)),
      ),
      0.28,
      0.55,
      0.9,
    );
    const origBloomSetSize = this.bloomPass.setSize.bind(this.bloomPass);
    this.bloomPass.setSize = (w: number, h: number) => {
      origBloomSetSize(Math.max(128, Math.round(w * 0.5)), Math.max(128, Math.round(h * 0.5)));
    };
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.gradePass = new ShaderPass(CinematicGradeShader);
    this.composer.addPass(this.gradePass);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    const sc = this.sunLight.shadow.camera;
    sc.near = 2;
    sc.far = 100;
    sc.left = -34;
    sc.right = 34;
    sc.top = 34;
    sc.bottom = -34;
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
          get player() {
            return self.player;
          },
          get paused() {
            return self.paused;
          },
          getMission: () => self.missionStage,
          getEnemies: () => self.enemies,
          setTimeOfDay: (mode: TimeOfDayMode) => self.applyTimeOfDay(mode),
          getTimeOfDay: () => self.atmosphere.mode,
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
      x: -2.2,
      y: 0,
      z: 48,
      vx: 0,
      vy: 0,
      vz: 0,
      rotY: Math.PI, // Facing North (-Z) through Gapura Solo toward Jl. Slamet Riyadi
      hp: 100,
      maxHp: 100,
      hunger: 72,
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
      inVehicleId: null,
      onGround: true,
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
        Math.max(128, Math.round(window.innerWidth * 0.5)),
        Math.max(128, Math.round(window.innerHeight * 0.5)),
      );
    });

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'KeyM' && !this.hud.isAnyModalOpen() && !this.paused) {
        this.paused = true;
        this.input.setBlocked(true);
        this.hud.openMapDialog();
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
        Math.max(128, Math.round(window.innerWidth * 0.5)),
        Math.max(128, Math.round(window.innerHeight * 0.5)),
      );
      if (!this.hud.isAnyModalOpen()) {
        this.paused = false;
      }
    });
  }

  private spawnVehicles(): void {
    const spots: Array<{ id: string; x: number; z: number; rotY: number }> = [
      { id: 'motor_1', x: 7.4, z: 30.5, rotY: Math.PI },
      { id: 'motor_2', x: 7.4, z: -4.0, rotY: Math.PI },
    ];
    for (const s of spots) {
      const mesh = this.assets.spawnProp('motor_bebek');
      mesh.position.set(s.x, 0, s.z);
      mesh.rotation.y = s.rotY;
      this.scene.add(mesh);
      this.vehicles.push({
        id: s.id,
        name: 'Motor Bebek Nusantara',
        mesh,
        x: s.x,
        z: s.z,
        rotY: s.rotY,
        speed: 0,
        maxSpeed: 16.5,
        occupied: false,
      });
    }
  }

  private setupMotoHeadlight(): void {
    this.motoHeadlight = new THREE.SpotLight(0xffe7b3, 0, 34, Math.PI / 4.8, 0.58, 1.35);
    this.motoHeadlight.castShadow = false;
    this.scene.add(this.motoHeadlight);
    this.scene.add(this.motoHeadlightTarget);
    this.motoHeadlight.target = this.motoHeadlightTarget;

    // radiusTop (wide mouth) sits at +Y -> rotates to +Z (forward); radiusBottom (tip) sits at z = 0
    const coneGeo = new THREE.CylinderGeometry(0.95, 0.06, 5.2, 14, 1, true);
    coneGeo.rotateX(Math.PI / 2);
    coneGeo.translate(0, 0, 2.6);

    const posAttr = coneGeo.getAttribute('position') as THREE.BufferAttribute;
    const colors = new Float32Array(posAttr.count * 3);
    for (let i = 0; i < posAttr.count; i++) {
      const z = posAttr.getZ(i);
      const t = THREE.MathUtils.clamp(1 - z / 5.2, 0, 1);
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
      asset: 'mobil_indo' | 'motor_bebek';
      paint?: string;
      x: number;
      z: number;
      dirZ: number;
      speed: number;
      minZ: number;
      maxZ: number;
      length: number;
    }> = [
      { asset: 'mobil_indo', paint: '#6e7d8f', x: 2.25, z: 18, dirZ: -1, speed: 6.2, minZ: -62, maxZ: 62, length: 4.1 },
      { asset: 'mobil_indo', paint: '#7c2329', x: -2.65, z: -24, dirZ: 1, speed: 5.5, minZ: -62, maxZ: 62, length: 4.1 },
      { asset: 'motor_bebek', x: 3.3, z: -12, dirZ: -1, speed: 7.4, minZ: -62, maxZ: 62, length: 2.0 },
    ];

    for (const spec of specs) {
      const mesh = spec.paint
        ? this.assets.spawnProp(spec.asset, { car_paint: spec.paint })
        : this.assets.spawnProp(spec.asset);
      const rotY = spec.dirZ < 0 ? Math.PI : 0;
      mesh.position.set(spec.x, 0, spec.z);
      mesh.rotation.y = rotY;

      // Measure unrotated local bounds to fit glowing headlights and taillights cleanly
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

      const localFrontZ = size.z * 0.5 - 0.02;
      const localRearZ = -size.z * 0.5 + 0.02;
      if (spec.asset === 'mobil_indo') {
        const lampGeo = new THREE.BoxGeometry(0.24, 0.12, 0.06);
        const lampX = size.x * 0.34;
        const headY = size.y * 0.38;
        const tailY = size.y * 0.44;
        for (const sx of [-lampX, lampX]) {
          const hl = new THREE.Mesh(lampGeo, headlightMat);
          hl.position.set(sx, headY, localFrontZ);
          mesh.add(hl);
          const tl = new THREE.Mesh(lampGeo, taillightMat);
          tl.position.set(sx, tailY, localRearZ);
          mesh.add(tl);
        }
      } else {
        const bikeHead = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.06), headlightMat);
        bikeHead.position.set(0, size.y * 0.62, localFrontZ);
        mesh.add(bikeHead);
        const bikeTail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.05), taillightMat);
        bikeTail.position.set(0, size.y * 0.56, localRearZ);
        mesh.add(bikeTail);
      }

      this.scene.add(mesh);
      this.trafficVehicles.push({
        mesh,
        x: spec.x,
        z: spec.z,
        rotY,
        baseSpeed: spec.speed,
        curSpeed: spec.speed,
        dirZ: spec.dirZ,
        minZ: spec.minZ,
        maxZ: spec.maxZ,
        length: spec.length,
        headlightMat,
        taillightMat,
      });
    }
  }

  private spawnCitizens(): void {
    const lanes: Array<{ x: number; z: number; dir: number; minZ: number; maxZ: number }> = [
      { x: -9.5, z: 22, dir: -1, minZ: -38, maxZ: 50 },
      { x: -9.5, z: -18, dir: 1, minZ: -38, maxZ: 50 },
      { x: 9.5, z: 14, dir: 1, minZ: -32, maxZ: 48 },
      { x: 9.5, z: -26, dir: -1, minZ: -36, maxZ: 48 },
      { x: -19, z: 10, dir: 1, minZ: -5, maxZ: 30 },
    ];
    for (const lane of lanes) {
      const actor = this.assets.spawnCharacter('char_warga');
      actor.root.position.set(lane.x, 0, lane.z);
      this.assets.setActorAnimation(actor, 'walk');
      this.scene.add(actor.root);
      this.citizens.push({
        actor,
        x: lane.x,
        z: lane.z,
        rotY: lane.dir > 0 ? 0 : Math.PI,
        speed: 1.55,
        dirZ: lane.dir,
        laneX: lane.x,
        minZ: lane.minZ,
        maxZ: lane.maxZ,
      });
    }
  }

  private spawnInitialEnemies(): void {
    // Remove old enemy meshes if restarting
    for (const e of this.enemies) {
      this.scene.remove(e.actor.root);
      if (e.telegraphMesh) this.scene.remove(e.telegraphMesh);
    }
    this.enemies = [];

    // 3 Preman Pemalak around Pasar Gede
    const premanSpots: Array<[string, number, number]> = [
      ['Preman Udin', 16.5, 5.5],
      ['Preman Tono', 21.5, 7.0],
      ['Preman Gembong', 18.0, 20.5],
    ];
    for (let i = 0; i < premanSpots.length; i++) {
      const [name, x, z] = premanSpots[i];
      this.createEnemy({
        id: `pungli_${i}`,
        kind: 'preman',
        name,
        x,
        z,
        hp: 65,
        speed: 3.8,
        damage: 9,
        tag: 'pungli',
      });
    }

    // 2 Gudang Kartel Guards
    this.createEnemy({
      id: 'gudang_1',
      kind: 'preman',
      name: 'Centeng Gudang',
      x: 23,
      z: -21,
      hp: 75,
      speed: 4.1,
      damage: 11,
      tag: 'patrol',
    });
    this.createEnemy({
      id: 'gudang_2',
      kind: 'oknum',
      name: 'Oknum Penjaga Gudang',
      x: 28,
      z: -19,
      hp: 85,
      speed: 4.4,
      damage: 13,
      tag: 'patrol',
    });

    // 2 Balai Kota Elite Guards + Boss Solo: Juragan Kartono
    this.createEnemy({
      id: 'guard_1',
      kind: 'oknum',
      name: 'Pengawal Elit Balai Kota',
      x: -5.5,
      z: -38,
      hp: 95,
      speed: 4.5,
      damage: 13,
      tag: 'boss_guard',
    });
    this.createEnemy({
      id: 'guard_2',
      kind: 'oknum',
      name: 'Komandan Oknum',
      x: 5.5,
      z: -38,
      hp: 95,
      speed: 4.5,
      damage: 13,
      tag: 'boss_guard',
    });

    const boss = this.createEnemy({
      id: 'boss_kartono',
      kind: 'boss',
      name: 'Juragan Kartono',
      x: 0,
      z: -41,
      hp: 340,
      speed: 4.3,
      damage: 22,
      tag: 'boss',
    });

    // Ground telegraph ring for Boss Phase 2 heavy smash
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

  private startNewGame(): void {
    this.audio.unlock();
    this.player = this.createInitialPlayer();
    this.missionStage = 'work_pasar';
    this.pungliCleared = 0;
    this.soloLiberated = false;

    this.resetWorldObjects();
    this.spawnInitialEnemies();
    this.hud.updateRouteMapStatus(false);
    this.hud.showGameHUD();
    this.paused = false;
    this.input.setBlocked(false);
    this.cameraRig.yaw = 0;
    this.cameraRig.snapTo(this.player.x, this.player.y, this.player.z);
    this.saveGame();
    this.hud.showToast('Selamat datang di Solo! Cari kerja di Pasar Gede untuk beli makan.');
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
      this.player.x = save.playerX ?? -3.2;
      this.player.z = save.playerZ ?? 46;
      this.player.money = save.money ?? 2000;
      this.player.support = save.support ?? 5;
      this.player.hp = Math.max(30, save.hp ?? 100);
      this.player.hunger = Math.max(25, save.hunger ?? 70);
      this.player.koCount = save.koCount ?? 0;
      this.missionStage = save.missionStage ?? 'work_pasar';
      this.pungliCleared = save.pungliCleared ?? 0;
      this.soloLiberated = Boolean(save.soloLiberated);

      this.resetWorldObjects();
      this.spawnInitialEnemies();

      // Adjust enemies according to saved progress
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
      if (this.soloLiberated) {
        this.unlockJakartaGateVisuals();
        for (const e of this.enemies) {
          if (e.tag === 'boss' || e.tag === 'boss_guard') {
            e.alive = false;
            e.actor.root.visible = false;
          }
        }
      }

      this.hud.updateRouteMapStatus(this.soloLiberated);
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
    // Reset motorbikes
    if (this.vehicles[0]) {
      this.vehicles[0].x = 7.4;
      this.vehicles[0].z = 30.5;
      this.vehicles[0].rotY = Math.PI;
      this.vehicles[0].speed = 0;
      this.vehicles[0].occupied = false;
      this.vehicles[0].mesh.position.set(7.4, 0, 30.5);
      this.vehicles[0].mesh.rotation.y = Math.PI;
    }
    if (this.vehicles[1]) {
      this.vehicles[1].x = 7.4;
      this.vehicles[1].z = -4.0;
      this.vehicles[1].rotY = Math.PI;
      this.vehicles[1].speed = 0;
      this.vehicles[1].occupied = false;
      this.vehicles[1].mesh.position.set(7.4, 0, -4.0);
      this.vehicles[1].mesh.rotation.y = Math.PI;
    }
    // Reset Jakarta barrier & dossier prop
    this.world.jakartaBarrierBar.position.set(-38, 1.15, -52);
    this.world.jakartaBarrierBar.rotation.z = 0;
    this.world.jakartaGateCollider.minZ = -52.6;
    this.world.jakartaGateCollider.maxZ = -51.4;
    const dossierProp = this.scene.getObjectByName('dossier_prop');
    if (dossierProp) dossierProp.visible = true;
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
        missionStage: this.missionStage,
        pungliCleared: this.pungliCleared,
        money: this.player.money,
        support: this.player.support,
        hp: this.player.hp,
        hunger: this.player.hunger,
        koCount: this.player.koCount,
        soloLiberated: this.soloLiberated,
        playerX: this.player.x,
        playerZ: this.player.z,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota errors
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

    // Update Survival Meters
    this.updateSurvival(dt, snap.sprint);

    // Vehicle toggle (F)
    const activeVehicle = this.player.inVehicleId
      ? this.vehicles.find((v) => v.id === this.player.inVehicleId) ?? null
      : null;
    const nearbyVehicle = !activeVehicle ? this.findNearbyVehicle() : null;

    if (snap.vehiclePressed) {
      if (activeVehicle) {
        activeVehicle.occupied = false;
        activeVehicle.speed = 0;
        this.player.inVehicleId = null;
        this.player.x = activeVehicle.x - Math.cos(activeVehicle.rotY) * 1.15;
        this.player.z = activeVehicle.z + Math.sin(activeVehicle.rotY) * 1.15;
        this.player.y = 0;
        this.audio.updateMotorSound(false, 0);
        this.hud.showToast('Turun dari Motor Bebek.');
      } else if (nearbyVehicle) {
        nearbyVehicle.occupied = true;
        this.player.inVehicleId = nearbyVehicle.id;
        this.player.x = nearbyVehicle.x;
        this.player.z = nearbyVehicle.z;
        this.player.rotY = nearbyVehicle.rotY;
        this.hud.showToast('Mengendarai Motor Bebek! W/S Gas & Rem, A/D Belok.');
      }
    }

    const ridingMoto = this.player.inVehicleId
      ? this.vehicles.find((v) => v.id === this.player.inVehicleId) ?? null
      : null;

    if (ridingMoto) {
      this.updateVehicleDrive(ridingMoto, snap.moveX, snap.moveY, snap.dodgePressed, dt);
      this.audio.updateMotorSound(true, ridingMoto.speed / ridingMoto.maxSpeed);
    } else {
      this.audio.updateMotorSound(false, 0);
      this.updateFootMovement(snap, dt);
    }

    // Check Interactable zone (E)
    const nearbyInteract = !this.player.inVehicleId ? this.findNearbyInteractable() : null;
    if (snap.interactPressed && nearbyInteract) {
      this.handleInteract(nearbyInteract);
    }

    // Update Citizens, City Traffic, Enemies, Dust & Impact Rings
    this.updateCitizens(dt);
    this.updateTrafficVehicles(dt);
    this.updateEnemies(dt);
    this.updateWantedSystem(dt);
    this.updateImpactFlashes(realDt);
    this.updateDustParticles(realDt);

    // Sync visuals, headlight, shadow frustum & beacon
    this.syncPlayerMesh();
    this.updateMotoHeadlight(ridingMoto);
    this.playerActor.mixer?.update(dt);

    this.sunLight.position.set(
      this.player.x + this.atmosphere.sunOffset.x,
      this.atmosphere.sunOffset.y,
      this.player.z + this.atmosphere.sunOffset.z,
    );
    this.sunLight.target.position.set(this.player.x, 0, this.player.z);

    const targetPos = this.getMissionTargetPos();
    this.world.beaconRing.position.set(targetPos.x, 0.155, targetPos.z);
    this.world.beaconBeam.position.set(targetPos.x, 5.5, targetPos.z);
    const pulse = 1 + Math.sin(this.elapsedTime * 4) * 0.14;
    this.world.beaconRing.scale.set(pulse, pulse, 1);

    this.cameraRig.update(
      this.camera,
      realDt,
      this.player.x,
      this.player.y,
      this.player.z,
      Boolean(this.player.inVehicleId),
      this.world.colliders,
    );

    const boss = this.enemies.find((e) => e.kind === 'boss') ?? null;
    this.hud.update(
      this.player,
      this.missionStage,
      this.pungliCleared,
      nearbyInteract,
      nearbyVehicle,
      boss,
      this.enemies,
      this.vehicles,
      targetPos,
    );
  }

  private updateSurvival(dt: number, isSprinting: boolean): void {
    const moving = Math.hypot(this.player.vx, this.player.vz) > 0.4;
    const hungerDrain = isSprinting && moving ? 0.65 : moving ? 0.35 : 0.15;
    this.player.hunger = Math.max(0, this.player.hunger - hungerDrain * dt);

    if (this.player.hunger <= 0) {
      this.player.hp = Math.max(0, this.player.hp - 1.5 * dt);
      if (this.player.hp <= 0) {
        this.handlePlayerDefeat('Kamu tumbang karena kelaparan dan kelelahan di jalanan Solo.');
      }
    }

    const staminaRegenRate = this.player.hunger > 25 ? 18 : 8;
    if (!(isSprinting && moving && !this.player.inVehicleId)) {
      this.player.stamina = Math.min(100, this.player.stamina + staminaRegenRate * dt);
    }

    if (this.player.invulnTimer > 0) this.player.invulnTimer = Math.max(0, this.player.invulnTimer - dt);
  }

  private updateFootMovement(snap: ReturnType<InputController['consumeSnapshot']>, dt: number): void {
    // Dodge input
    if (snap.dodgePressed && this.player.dodgeTimer <= 0 && this.player.stamina >= 14) {
      this.player.stamina -= 14;
      this.player.dodgeTimer = 0.25;
      this.player.invulnTimer = 0.32;
      this.player.attackTimer = 0;
    }

    // Combat inputs: alternating punch1/punch2 combo + heavy kick
    if (this.player.dodgeTimer <= 0 && this.player.attackTimer <= 0) {
      const fwdX = Math.sin(this.player.rotY);
      const fwdZ = Math.cos(this.player.rotY);
      if (snap.heavyPressed && this.player.stamina >= 16) {
        this.player.stamina -= 16;
        this.player.attackKind = 'heavy';
        this.activeAttackClip = 'kick';
        this.player.attackTimer = 0.5;
        this.player.attackHitApplied = false;
        this.player.vx += fwdX * 4.0;
        this.player.vz += fwdZ * 4.0;
        this.assets.setActorAnimation(this.playerActor, 'kick', 1.15, true);
        this.audio.playPunch(true);
      } else if (snap.attackPressed) {
        this.player.attackKind = 'light';
        this.activeAttackClip = this.comboStep % 2 === 0 ? 'punch1' : 'punch2';
        this.comboStep = (this.comboStep + 1) % 2;
        this.player.attackTimer = 0.34;
        this.player.attackHitApplied = false;
        this.player.vx += fwdX * 2.6;
        this.player.vz += fwdZ * 2.6;
        this.assets.setActorAnimation(this.playerActor, this.activeAttackClip, 1.28, true);
        this.audio.playPunch(false);
      }
    }

    if (this.player.attackTimer > 0) {
      this.player.attackTimer -= dt;
      if (!this.player.attackHitApplied && this.player.attackTimer < (this.player.attackKind === 'heavy' ? 0.28 : 0.19)) {
        this.player.attackHitApplied = true;
        this.performPlayerHit(this.player.attackKind === 'heavy');
      }
      if (this.player.attackTimer <= 0) {
        this.player.attackKind = 'none';
      }
    }

    // Compute camera-relative movement vector
    const inputMag = Math.hypot(snap.moveX, snap.moveY);
    let worldMoveX = 0;
    let worldMoveZ = 0;
    if (inputMag > 0.05) {
      const sinY = Math.sin(this.cameraRig.yaw);
      const cosY = Math.cos(this.cameraRig.yaw);
      // Forward on screen (moveY < 0) goes along (-sinY, -cosY)
      worldMoveX = snap.moveX * cosY + snap.moveY * sinY;
      worldMoveZ = -snap.moveX * sinY + snap.moveY * cosY;
      const norm = Math.hypot(worldMoveX, worldMoveZ) || 1;
      worldMoveX /= norm;
      worldMoveZ /= norm;
    }

    if (this.player.dodgeTimer > 0) {
      this.player.dodgeTimer -= dt;
      const dirX = inputMag > 0.05 ? worldMoveX : Math.sin(this.player.rotY);
      const dirZ = inputMag > 0.05 ? worldMoveZ : Math.cos(this.player.rotY);
      this.player.vx = dirX * 12.2;
      this.player.vz = dirZ * 12.2;
      this.assets.setActorAnimation(this.playerActor, 'jump', 1.4);
    } else if (this.player.attackTimer > 0) {
      this.player.vx *= Math.exp(-10 * dt);
      this.player.vz *= Math.exp(-10 * dt);
      this.assets.setActorAnimation(this.playerActor, this.activeAttackClip, this.player.attackKind === 'heavy' ? 1.15 : 1.28);
    } else if (inputMag > 0.05) {
      const canSprint = snap.sprint && this.player.stamina > 4;
      if (canSprint) {
        this.player.stamina = Math.max(0, this.player.stamina - 13 * dt);
      }
      const speed = canSprint ? 7.6 : 4.8;
      this.player.vx = worldMoveX * speed;
      this.player.vz = worldMoveZ * speed;
      const targetRot = Math.atan2(worldMoveX, worldMoveZ);
      this.player.rotY = lerpAngle(this.player.rotY, targetRot, 1 - Math.exp(-14 * dt));
      this.assets.setActorAnimation(this.playerActor, canSprint ? 'run' : 'walk', canSprint ? 1.3 : 1.1);
    } else {
      this.player.vx *= Math.exp(-14 * dt);
      this.player.vz *= Math.exp(-14 * dt);
      this.assets.setActorAnimation(this.playerActor, 'idle');
    }

    this.player.x += this.player.vx * dt;
    this.player.z += this.player.vz * dt;
    this.resolveCircleColliders(this.player, 0.42);
  }

  private updateVehicleDrive(moto: VehicleEntity, steerInput: number, throttleInput: number, brake: boolean, dt: number): void {
    // throttleInput < 0 is W (forward), > 0 is S (reverse)
    const accel = -throttleInput * 19;
    if (brake) {
      moto.speed *= Math.exp(-8 * dt);
    } else if (Math.abs(throttleInput) > 0.05) {
      moto.speed = THREE.MathUtils.clamp(moto.speed + accel * dt, -5.5, moto.maxSpeed);
    } else {
      moto.speed *= Math.exp(-2.8 * dt);
    }

    if (Math.abs(moto.speed) > 0.35) {
      const steerDir = moto.speed >= 0 ? 1 : -1;
      moto.rotY -= steerInput * 2.35 * steerDir * dt;
    }

    const vx = Math.sin(moto.rotY) * moto.speed;
    const vz = Math.cos(moto.rotY) * moto.speed;
    moto.x += vx * dt;
    moto.z += vz * dt;

    const beforeX = moto.x;
    const beforeZ = moto.z;
    this.resolveCircleColliders(moto, 0.8);
    if (Math.hypot(moto.x - beforeX, moto.z - beforeZ) > 0.08 && Math.abs(moto.speed) > 6) {
      this.cameraRig.addTrauma(0.32);
      moto.speed *= 0.45;
    }

    // Vehicle impact against enemies!
    if (Math.abs(moto.speed) > 6.5) {
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(e.x - moto.x, e.z - moto.z);
        if (d < 1.35) {
          this.damageEnemy(e, 28, Math.sin(moto.rotY) * 7, Math.cos(moto.rotY) * 7);
          moto.speed *= 0.65;
          if (e.kind === 'oknum') this.raiseWanted(1);
        }
      }
    }

    moto.mesh.position.set(moto.x, 0, moto.z);
    moto.mesh.rotation.y = moto.rotY;
    moto.mesh.rotation.z = -steerInput * Math.min(1, Math.abs(moto.speed) / 10) * 0.18;

    this.dustSpawnTimer -= dt;
    if (Math.abs(moto.speed) > 6.5 && this.dustSpawnTimer <= 0) {
      this.dustSpawnTimer = 0.09;
      this.spawnDustPuff(
        moto.x - Math.sin(moto.rotY) * 0.9,
        0.16,
        moto.z - Math.cos(moto.rotY) * 0.9,
        -vx * 0.12,
        -vz * 0.12,
      );
    }

    this.player.x = moto.x;
    this.player.y = 0;
    this.player.z = moto.z;
    this.player.rotY = moto.rotY;
    this.player.vx = vx;
    this.player.vz = vz;
    this.assets.setActorAnimation(this.playerActor, 'ride', 0.85 + Math.min(1.15, Math.abs(moto.speed) / 14));
  }

  private performPlayerHit(heavy: boolean): void {
    const reach = heavy ? 2.5 : 2.15;
    const dmg = heavy ? 34 : 18;
    const fwdX = Math.sin(this.player.rotY);
    const fwdZ = Math.cos(this.player.rotY);
    let landed = false;

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.x - this.player.x;
      const dz = e.z - this.player.z;
      const dist = Math.hypot(dx, dz);
      if (dist > reach) continue;

      const dot = dist > 0.01 ? (dx * fwdX + dz * fwdZ) / dist : 1;
      if (dot > 0.15 || dist < 1.1) {
        const kb = heavy ? 7.5 : 4.2;
        const nx = dist > 0.01 ? dx / dist : fwdX;
        const nz = dist > 0.01 ? dz / dist : fwdZ;
        this.damageEnemy(e, dmg, nx * kb, nz * kb);
        this.spawnImpactFlash(e.x, 1.15, e.z, heavy);
        landed = true;
      }
    }

    if (landed) {
      this.hitStopTimer = heavy ? 0.065 : 0.035;
      this.cameraRig.addTrauma(heavy ? 0.48 : 0.24);
    }
  }

  private damageEnemy(enemy: EnemyEntity, amount: number, kbX: number, kbZ: number): void {
    enemy.hp -= amount;
    enemy.aggro = true;
    enemy.hitFlashTimer = 0.18;
    enemy.vx += kbX;
    enemy.vz += kbZ;

    if (enemy.kind === 'oknum' && this.player.wanted === 0) {
      this.raiseWanted(1);
    }

    if (enemy.hp <= 0) {
      enemy.hp = 0;
      enemy.alive = false;
      enemy.actor.root.visible = false;
      if (enemy.telegraphMesh) enemy.telegraphMesh.visible = false;
      this.audio.playCoin();

      if (enemy.tag === 'pungli') {
        this.pungliCleared += 1;
        this.player.money += 8000;
        this.player.support = Math.min(100, this.player.support + 15);
        this.hud.showToast(`${enemy.name} tumbang! +Rp 8.000 & +15% Dukungan Warga.`);
        if (this.missionStage === 'clear_pungli' && this.pungliCleared >= 3) {
          this.missionStage = 'steal_dossier';
          this.hud.showToast('Pasar Gede bersih dari pungli! Lanjut ambil Dokumen Bukti di Gudang Kartel!');
          this.saveGame();
        }
      } else if (enemy.tag === 'boss') {
        this.handleSoloBossDefeated();
      } else {
        this.player.money += 4000;
        this.hud.showToast(`${enemy.name} dikalahkan! +Rp 4.000.`);
        if (enemy.tag === 'oknum_wave') {
          enemy.respawnTimer = 18;
        }
      }
    }
  }

  private handleSoloBossDefeated(): void {
    this.soloLiberated = true;
    this.missionStage = 'solo_liberated';
    this.player.wanted = 0;
    this.player.support = 100;
    this.player.money += 50000;
    this.audio.playVictory();
    this.unlockJakartaGateVisuals();
    this.hud.updateRouteMapStatus(true);
    this.saveGame();

    this.paused = true;
    this.input.setBlocked(true);
    this.hud.openOutcomeDialog({
      title: 'KOTA SOLO BERHASIL DIBEBASKAN!',
      message:
        'Juragan Kartono berhasil ditumbangkan di halaman Balai Kota! Rakyat Surakarta bersorak menyambut kemerdekaan dari pungli. Gerbang Barat menuju rute Semarang – Jakarta kini terbuka!',
      stats: [
        { label: 'Wilayah Dikuasai', value: 'Kota Solo (1/3)' },
        { label: 'Dukungan Rakyat', value: '100%' },
        { label: 'Hadiah Revolusi', value: '+Rp 50.000' },
        { label: 'Tujuan Berikutnya', value: 'Jakarta (540 KM)' },
      ],
      primaryLabel: 'Jelajahi & Cek Gerbang Jakarta',
      onPrimary: () => {
        this.paused = false;
        this.input.setBlocked(false);
        this.hud.showToast('Gerbang Barat menuju Jakarta sekarang terbuka! Pergi ke barat laut untuk melihatnya.');
      },
      onRestart: () => this.startNewGame(),
    });
  }

  private unlockJakartaGateVisuals(): void {
    this.world.jakartaBarrierBar.position.set(-41.5, 4.2, -52);
    this.world.jakartaBarrierBar.rotation.z = Math.PI / 2.4;
    // Remove barrier collision so player can ride through
    this.world.jakartaGateCollider.minZ = -999;
    this.world.jakartaGateCollider.maxZ = -999;
  }

  private updateCitizens(dt: number): void {
    for (const c of this.citizens) {
      c.z += c.dirZ * c.speed * dt;
      if (c.z > c.maxZ) {
        c.z = c.maxZ;
        c.dirZ = -1;
      } else if (c.z < c.minZ) {
        c.z = c.minZ;
        c.dirZ = 1;
      }
      c.rotY = c.dirZ > 0 ? 0 : Math.PI;
      c.actor.root.position.set(c.x, 0, c.z);
      c.actor.root.rotation.y = c.rotY;
      c.actor.mixer?.update(dt);
    }
  }

  private updateEnemies(dt: number): void {
    for (const e of this.enemies) {
      if (!e.alive) {
        if (e.tag === 'oknum_wave' && this.player.wanted > 0 && e.respawnTimer > 0) {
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

      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer -= dt;
        const scalePulse = 1 + Math.sin(e.hitFlashTimer * 40) * 0.08;
        e.actor.root.scale.set(scalePulse, 1, scalePulse);
      } else {
        e.actor.root.scale.set(1, 1, 1);
      }

      // Apply knockback velocity decay
      e.x += e.vx * dt;
      e.z += e.vz * dt;
      e.vx *= Math.exp(-9 * dt);
      e.vz *= Math.exp(-9 * dt);

      const dx = this.player.x - e.x;
      const dz = this.player.z - e.z;
      const dist = Math.hypot(dx, dz);

      // Determine aggro
      if (e.kind === 'oknum' && this.player.wanted > 0 && dist < 34) {
        e.aggro = true;
      } else if (
        e.kind === 'preman' &&
        dist < 9.5 &&
        this.missionStage !== 'work_pasar' &&
        this.missionStage !== 'eat_angkringan'
      ) {
        e.aggro = true;
      } else if (e.kind === 'boss' && dist < 15 && this.missionStage === 'boss_solo') {
        e.aggro = true;
      } else if (e.tag === 'boss_guard' && dist < 14 && this.missionStage === 'boss_solo') {
        e.aggro = true;
      }

      if (e.attackCooldown > 0) e.attackCooldown -= dt;

      // Boss Phase 2 telegraph slam
      if (e.kind === 'boss' && e.telegraphTimer > 0) {
        e.telegraphTimer -= dt;
        if (e.telegraphMesh) {
          e.telegraphMesh.visible = true;
          e.telegraphMesh.position.set(e.x, 0.1, e.z);
          const s = 0.5 + (1 - e.telegraphTimer / 0.85) * 0.6;
          e.telegraphMesh.scale.set(s, s, 1);
        }
        this.assets.setActorAnimation(e.actor, 'kick', 0.85);
        if (e.telegraphTimer <= 0) {
          if (e.telegraphMesh) e.telegraphMesh.visible = false;
          this.cameraRig.addTrauma(0.55);
          if (dist <= e.telegraphRadius) {
            this.damagePlayer(e.damage + 8, dx, dz);
          }
          e.attackCooldown = 1.6;
        }
      } else if (e.aggro) {
        const targetRot = Math.atan2(dx, dz);
        e.rotY = lerpAngle(e.rotY, targetRot, 1 - Math.exp(-10 * dt));

        if (dist > e.attackRange * 0.92) {
          const nx = dx / (dist || 1);
          const nz = dz / (dist || 1);
          const spd = e.kind === 'boss' && e.hp < e.maxHp * 0.5 ? e.speed * 1.18 : e.speed;
          e.x += nx * spd * dt;
          e.z += nz * spd * dt;
          this.assets.setActorAnimation(e.actor, 'run', 1.15);
        } else {
          const strikeWindow = e.kind === 'boss' ? 0.65 : 0.8;
          if (e.attackCooldown <= 0) {
            if (e.kind === 'boss' && e.hp < e.maxHp * 0.5 && Math.random() < 0.55) {
              e.telegraphTimer = 0.85;
              this.assets.setActorAnimation(e.actor, 'kick', 0.85, true);
              this.hud.showToast('Juragan Kartono bersiap menghantam tanah! Menjauh / Hindar (Spasi)!');
            } else {
              e.attackCooldown = e.kind === 'boss' ? 1.15 : 1.3;
              const strikeClips: CharacterAnimState[] = ['punch1', 'punch2', 'kick'];
              const chosen = strikeClips[Math.floor(Math.random() * strikeClips.length)];
              this.assets.setActorAnimation(e.actor, chosen, 1.18, true);
              this.damagePlayer(e.damage, dx, dz);
            }
          } else if (e.attackCooldown < strikeWindow) {
            this.assets.setActorAnimation(e.actor, 'idle');
          }
        }
      } else {
        // Gentle idle/patrol near home
        e.patrolAngle += dt * 0.55;
        const px = e.homeX + Math.cos(e.patrolAngle) * 1.8;
        const pz = e.homeZ + Math.sin(e.patrolAngle) * 1.8;
        const pdx = px - e.x;
        const pdz = pz - e.z;
        if (Math.hypot(pdx, pdz) > 0.25) {
          e.x += pdx * 0.8 * dt;
          e.z += pdz * 0.8 * dt;
          e.rotY = lerpAngle(e.rotY, Math.atan2(pdx, pdz), 1 - Math.exp(-6 * dt));
          this.assets.setActorAnimation(e.actor, 'walk', 0.85);
        } else {
          this.assets.setActorAnimation(e.actor, 'idle');
        }
      }

      this.resolveCircleColliders(e, 0.45);
      e.actor.root.position.set(e.x, 0, e.z);
      e.actor.root.rotation.y = e.rotY;
      e.actor.mixer?.update(dt);
    }
  }

  private damagePlayer(amount: number, fromDx: number, fromDz: number): void {
    if (this.player.invulnTimer > 0) return;
    const actual = this.player.inVehicleId ? Math.round(amount * 0.55) : amount;
    this.player.hp = Math.max(0, this.player.hp - actual);
    this.player.invulnTimer = 0.45;
    this.cameraRig.addTrauma(0.38);
    this.audio.playHurt();

    if (!this.player.inVehicleId) {
      const d = Math.hypot(fromDx, fromDz) || 1;
      this.player.x += (fromDx / d) * 0.45;
      this.player.z += (fromDz / d) * 0.45;
    }

    if (this.player.hp <= 0) {
      this.handlePlayerDefeat('Kamu kehabisan darah dalam bentrokan di Solo.');
    }
  }

  private handlePlayerDefeat(reason: string): void {
    this.player.koCount += 1;
    this.paused = true;
    this.input.setBlocked(true);
    this.audio.updateMotorSound(false, 0);

    this.hud.openOutcomeDialog({
      title: 'TUMBANG DI JALANAN SOLO',
      message: `${reason} Warga RW 04 membawamu ke Pos Ronda untuk memulihkan diri (biaya perawatan Rp 2.000).`,
      stats: [
        { label: 'Sisa Uang', value: `Rp ${Math.max(0, this.player.money - 2000).toLocaleString('id-ID')}` },
        { label: 'Dukungan Warga', value: `${Math.round(this.player.support)}%` },
      ],
      primaryLabel: 'Bangkit di Pos Ronda',
      onPrimary: () => {
        this.player.hp = 85;
        this.player.hunger = Math.max(50, this.player.hunger);
        this.player.stamina = 100;
        this.player.wanted = 0;
        this.player.money = Math.max(0, this.player.money - 2000);
        if (this.player.inVehicleId) {
          const moto = this.vehicles.find((v) => v.id === this.player.inVehicleId);
          if (moto) moto.occupied = false;
          this.player.inVehicleId = null;
        }
        this.player.x = -20;
        this.player.z = 15;
        for (const e of this.enemies) {
          if (e.alive) {
            e.aggro = false;
            if (e.kind === 'boss') e.hp = e.maxHp;
          }
        }
        this.paused = false;
        this.input.setBlocked(false);
        this.cameraRig.snapTo(this.player.x, 0, this.player.z);
        this.hud.showToast('Kamu pulih di Pos Ronda RW 04. Jangan menyerah!');
      },
      onRestart: () => this.startNewGame(),
    });
  }

  private raiseWanted(stars: number): void {
    const prev = this.player.wanted;
    this.player.wanted = Math.min(3, Math.max(this.player.wanted, stars));
    this.player.wantedDecay = 16;
    if (this.player.wanted > prev) {
      this.audio.playWantedPing();
      this.hud.showToast(`DPO Bintang ${this.player.wanted}! Oknum aparat memburumu—kabur ke Pos Ronda RW 04!`);
    }
  }

  private updateWantedSystem(dt: number): void {
    if (this.player.wanted <= 0) return;

    // Near Pos Ronda RW 04 cools down wanted status 3x faster
    const distPosRonda = Math.hypot(this.player.x - this.world.posRondaPos.x, this.player.z - this.world.posRondaPos.z);
    const rate = distPosRonda < 9 ? 3.2 : 0.7;
    this.player.wantedDecay -= rate * dt;

    if (this.player.wantedDecay <= 0) {
      this.player.wanted -= 1;
      this.player.wantedDecay = 14;
      if (this.player.wanted === 0) {
        this.hud.showToast('Status DPO Oknum hilang. Kamu aman kembali.');
        for (const e of this.enemies) {
          if (e.kind === 'oknum') e.aggro = false;
        }
      }
    }

    // Spawn pursuing Oknum wave if needed
    this.oknumSpawnTimer -= dt;
    const activePursuers = this.enemies.filter((e) => e.alive && e.kind === 'oknum' && e.aggro).length;
    if (this.oknumSpawnTimer <= 0 && activePursuers < this.player.wanted) {
      this.oknumSpawnTimer = 9;
      this.createEnemy({
        id: `oknum_wave_${Date.now()}`,
        kind: 'oknum',
        name: 'Patroli Oknum Bayaran',
        x: this.player.x > 0 ? -10 : 10,
        z: Math.max(-30, Math.min(38, this.player.z - 16)),
        hp: 75,
        speed: 4.9,
        damage: 12,
        tag: 'oknum_wave',
      }).aggro = true;
    }
  }

  private handleInteract(zone: InteractableZone): void {
    if (zone.kind === 'work') {
      if (this.player.hunger < 12) {
        this.hud.showToast('Perutmu terlalu lapar untuk angkut karung! Makan dulu di Angkringan.');
        return;
      }
      this.player.money += 15000;
      this.player.hunger = Math.max(0, this.player.hunger - 10);
      this.player.stamina = Math.max(0, this.player.stamina - 15);
      this.player.support = Math.min(100, this.player.support + 5);
      this.audio.playCoin();
      this.hud.showToast('Upah angkut karung Pasar Gede: +Rp 15.000!');
      if (this.missionStage === 'work_pasar') {
        this.missionStage = 'eat_angkringan';
        this.hud.showToast('Sekarang pergi ke Angkringan Pak Karjo (tenggara) untuk makan & pulihkan tenaga.');
        this.saveGame();
      }
    } else if (zone.kind === 'angkringan') {
      this.paused = true;
      this.input.setBlocked(true);
      this.hud.openShopDialog(this.player);
    } else if (zone.kind === 'dossier') {
      if (this.missionStage === 'work_pasar' || this.missionStage === 'eat_angkringan' || this.missionStage === 'clear_pungli') {
        this.hud.showToast('Bersihkan preman Pasar Gede dulu sebelum membongkar Gudang Kartel!');
        return;
      }
      if (this.missionStage === 'steal_dossier') {
        const dossierProp = this.scene.getObjectByName('dossier_prop');
        if (dossierProp) dossierProp.visible = false;
        this.missionStage = 'deliver_posronda';
        this.raiseWanted(2);
        this.audio.playCoin();
        this.hud.showToast('Dokumen Korupsi didapat! Cepat bawa ke Pos Ronda RW 04 di barat!');
        this.saveGame();
      } else {
        this.hud.showToast('Dokumen bukti sudah diamankan.');
      }
    } else if (zone.kind === 'posronda') {
      if (this.missionStage === 'deliver_posronda') {
        this.missionStage = 'boss_solo';
        this.player.wanted = 0;
        this.player.support = Math.min(100, Math.max(85, this.player.support + 35));
        this.player.hp = Math.min(100, this.player.hp + 30);
        this.audio.playVictory();
        this.hud.showToast('Bukti korupsi tersebar ke warga Solo! Warga siap mendukungmu menyerbu Balai Kota!');
        this.saveGame();
      } else if (this.player.wanted > 0) {
        this.player.wanted = 0;
        this.hud.showToast('Warga RW 04 menyembunyikanmu—status DPO Oknum bersih!');
      } else {
        this.player.hp = Math.min(100, this.player.hp + 10);
        this.hud.showToast('Beristirahat sebentar di Pos Ronda RW 04 (+10 Darah).');
      }
    } else if (zone.kind === 'boss_gate') {
      if (this.soloLiberated) {
        this.hud.showToast('Balai Kota Solo sudah dikuasai rakyat!');
      } else if (this.missionStage !== 'boss_solo') {
        this.hud.showToast('Kumpulkan dukungan warga dulu (selesaikan misi Pasar & Pos Ronda) sebelum melawan Juragan Kartono!');
      } else {
        const boss = this.enemies.find((e) => e.kind === 'boss');
        if (boss) boss.aggro = true;
        this.hud.showToast('Juragan Kartono muncul! Tumbangkan penguasa korup Solo!');
      }
    } else if (zone.kind === 'jakarta_gate') {
      if (!this.soloLiberated) {
        this.hud.showToast('Gerbang Menuju Jakarta masih diblokade pasukan Juragan Kartono!');
      } else {
        this.paused = true;
        this.input.setBlocked(true);
        this.hud.openMapDialog();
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
      const d = Math.hypot(this.player.x - z.x, this.player.z - z.z);
      if (d <= z.radius && d < bestDist) {
        bestDist = d;
        best = z;
      }
    }
    return best;
  }

  private findNearbyVehicle(): VehicleEntity | null {
    for (const v of this.vehicles) {
      if (v.occupied) continue;
      if (Math.hypot(this.player.x - v.x, this.player.z - v.z) <= 2.7) {
        return v;
      }
    }
    return null;
  }

  private getMissionTargetPos(): { x: number; z: number } {
    switch (this.missionStage) {
      case 'work_pasar':
        return { x: 19.2, z: 11.8 };
      case 'eat_angkringan':
        return { x: 14.3, z: 28 };
      case 'clear_pungli': {
        const alivePungli = this.enemies.find((e) => e.alive && e.tag === 'pungli');
        return alivePungli ? { x: alivePungli.x, z: alivePungli.z } : { x: 18, z: 10 };
      }
      case 'steal_dossier':
        return { x: this.world.dossierPos.x, z: this.world.dossierPos.z };
      case 'deliver_posronda':
        return { x: -22.2, z: 15 };
      case 'boss_solo':
        return { x: 0, z: -39 };
      case 'solo_liberated':
        return { x: this.world.jakartaGatePos.x, z: this.world.jakartaGatePos.z };
    }
  }

  private resolveCircleColliders(entity: { x: number; z: number }, radius: number): void {
    const colliders: ColliderBox[] = this.world.colliders;
    for (const box of colliders) {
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
          // Inside box: push out along shallowest axis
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
      const moto = this.vehicles.find((v) => v.id === this.player.inVehicleId);
      this.playerActor.root.rotation.z = moto ? moto.mesh.rotation.z : 0;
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

      // Politely brake if player is on or near this traffic lane ahead
      const playerDz = (this.player.z - tv.z) * tv.dirZ;
      if (Math.abs(this.player.x - tv.x) < 2.25 && playerDz > -0.6 && playerDz < tv.length * 0.5 + 5.2) {
        targetSpeed = 0;
      }

      // Yield to any idle parked vehicle ahead
      for (const pv of this.vehicles) {
        if (pv.occupied) continue;
        const pvDz = (pv.z - tv.z) * tv.dirZ;
        if (Math.abs(pv.x - tv.x) < 1.9 && pvDz > 0 && pvDz < tv.length * 0.5 + 4.2) {
          targetSpeed = 0;
          break;
        }
      }

      // Maintain safe following gap behind other moving traffic
      for (const other of this.trafficVehicles) {
        if (other === tv || Math.abs(other.x - tv.x) > 1.8) continue;
        const otherDz = (other.z - tv.z) * tv.dirZ;
        if (otherDz > 0 && otherDz < tv.length * 0.5 + 5.8) {
          targetSpeed = Math.min(targetSpeed, other.curSpeed);
        }
      }

      tv.curSpeed = THREE.MathUtils.lerp(tv.curSpeed, targetSpeed, 1 - Math.exp(-5.5 * dt));
      tv.z += tv.curSpeed * tv.dirZ * dt;

      if (tv.dirZ < 0 && tv.z < tv.minZ) {
        tv.z = tv.maxZ;
      } else if (tv.dirZ > 0 && tv.z > tv.maxZ) {
        tv.z = tv.minZ;
      }

      tv.mesh.position.set(tv.x, 0, tv.z);
    }
  }

  private updateMotoHeadlight(moto: VehicleEntity | null): void {
    if (!moto) {
      this.motoHeadlight.intensity = 0;
      this.motoBeamCone.visible = false;
      return;
    }

    const fwdX = Math.sin(moto.rotY);
    const fwdZ = Math.cos(moto.rotY);
    const mode = this.atmosphere.mode;

    this.motoHeadlight.position.set(moto.x + fwdX * 0.62, 0.9, moto.z + fwdZ * 0.62);
    this.motoHeadlightTarget.position.set(moto.x + fwdX * 11, 0.12, moto.z + fwdZ * 11);
    this.motoHeadlight.intensity = mode === 'malam' ? 20 : mode === 'sore' ? 10 : 2.4;

    const coneMat = this.motoBeamCone.material as THREE.MeshBasicMaterial;
    if (mode === 'siang') {
      this.motoBeamCone.visible = false;
    } else {
      this.motoBeamCone.visible = true;
      coneMat.opacity = mode === 'malam' ? 0.24 : 0.11;
      this.motoBeamCone.position.set(moto.x + fwdX * 0.62, 0.86, moto.z + fwdZ * 0.62);
      this.motoBeamCone.rotation.y = moto.rotY;
      this.motoBeamCone.rotation.x = 0.09;
      this.motoBeamCone.rotation.z = moto.mesh.rotation.z * 0.5;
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
