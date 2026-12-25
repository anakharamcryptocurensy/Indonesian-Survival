import type * as THREE from 'three';

export type CharacterAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'ride'
  | 'punch1'
  | 'punch2'
  | 'kick'
  | 'attack';

export type EnemyKind = 'preman' | 'oknum' | 'boss';

export type VehicleKind = 'motor' | 'car' | 'bike';

export type WeaponId = 'fists' | 'pentungan' | 'bambu_runcing' | 'linggis' | 'ketapel';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  lightDamage: number;
  heavyDamage: number;
  reach: number;
  cooldown: number;
  ranged: boolean;
  desc: string;
}

export type MissionStage =
  | 'work_pasar'
  | 'eat_angkringan'
  | 'clear_pungli'
  | 'steal_dossier'
  | 'deliver_posronda'
  | 'boss_solo'
  | 'mbg_inspect'
  | 'mbg_confront'
  | 'kopdes_inspect'
  | 'kopdes_boss'
  | 'fasum_audit'
  | 'fasum_boss'
  | 'solo_liberated';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  label?: string;
}

export type InteractKind =
  | 'work'
  | 'angkringan'
  | 'dossier'
  | 'posronda'
  | 'boss_gate'
  | 'mbg_inspect'
  | 'kopdes_inspect'
  | 'fasum_puskesmas'
  | 'fasum_tanggul'
  | 'fasum_pju'
  | 'fasum_boss_gate'
  | 'weapon_pickup'
  | 'jakarta_gate';

export interface InteractableZone {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
  kind: InteractKind;
  weaponId?: WeaponId;
}

export interface WeaponPickupEntity {
  id: string;
  weaponId: WeaponId;
  x: number;
  z: number;
  mesh: THREE.Object3D;
  ring: THREE.Mesh;
  collected: boolean;
}

export interface AnimatedActor {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  actions: Partial<Record<CharacterAnimState, THREE.AnimationAction>>;
  currentAnim: CharacterAnimState | null;
  weaponSocket?: THREE.Object3D | null;
}

export interface EnemyEntity {
  id: string;
  kind: EnemyKind;
  name: string;
  actor: AnimatedActor;
  x: number;
  z: number;
  vx: number;
  vz: number;
  rotY: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  attackRange: number;
  attackCooldown: number;
  telegraphTimer: number;
  telegraphRadius: number;
  hitFlashTimer: number;
  homeX: number;
  homeZ: number;
  patrolAngle: number;
  aggro: boolean;
  alive: boolean;
  respawnTimer: number;
  tag:
    | 'pungli'
    | 'patrol'
    | 'oknum_wave'
    | 'boss_guard'
    | 'boss'
    | 'mbg_guard'
    | 'mbg_boss'
    | 'kopdes_guard'
    | 'kopdes_boss'
    | 'fasum_guard'
    | 'fasum_boss';
  telegraphMesh?: THREE.Mesh;
}

export interface CitizenEntity {
  actor: AnimatedActor;
  axis: 'x' | 'z';
  x: number;
  z: number;
  rotY: number;
  speed: number;
  dir: number;
  laneCoord: number;
  minRange: number;
  maxRange: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  pauseTimer: number;
  knockdownTimer: number;
}

export interface VehicleEntity {
  id: string;
  kind: VehicleKind;
  name: string;
  mesh: THREE.Object3D;
  x: number;
  z: number;
  rotY: number;
  spawnX: number;
  spawnZ: number;
  spawnRotY: number;
  speed: number;
  maxSpeed: number;
  steerRate: number;
  radius: number;
  seatOffsetY: number;
  occupied: boolean;
}

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotY: number;
  hp: number;
  maxHp: number;
  hunger: number;
  stamina: number;
  money: number;
  support: number; // 0..100 %
  wanted: number; // 0..3 stars
  wantedDecay: number;
  koCount: number;
  attackTimer: number;
  attackKind: 'none' | 'light' | 'heavy';
  attackHitApplied: boolean;
  dodgeTimer: number;
  knockdownTimer: number;
  knockdownMax: number;
  invulnTimer: number;
  coyoteTimer: number;
  inVehicleId: string | null;
  onGround: boolean;
  equippedWeapon: WeaponId;
  unlockedWeapons: WeaponId[];
}

export interface FasumProgress {
  puskesmas: boolean;
  tanggul: boolean;
  pju: boolean;
}

export interface SaveData {
  version: number;
  missionStage: MissionStage;
  pungliCleared: number;
  fasum: FasumProgress;
  money: number;
  support: number;
  hp: number;
  hunger: number;
  koCount: number;
  soloLiberated: boolean;
  playerX: number;
  playerZ: number;
  equippedWeapon: WeaponId;
  unlockedWeapons: WeaponId[];
}

export interface InputSnapshot {
  moveX: number;
  moveY: number;
  sprint: boolean;
  attackPressed: boolean;
  heavyPressed: boolean;
  jumpPressed: boolean;
  dodgePressed: boolean;
  interactPressed: boolean;
  vehiclePressed: boolean;
  weaponSlotPressed: number | null;
  camDeltaYaw: number;
  camDeltaPitch: number;
  camDeltaZoom: number;
}
