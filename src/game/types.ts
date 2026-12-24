import type * as THREE from 'three';

export type CharacterAnimState = 'idle' | 'walk' | 'run' | 'jump' | 'ride' | 'punch1' | 'punch2' | 'kick' | 'attack';

export type EnemyKind = 'preman' | 'oknum' | 'boss';

export type MissionStage =
  | 'work_pasar'
  | 'eat_angkringan'
  | 'clear_pungli'
  | 'steal_dossier'
  | 'deliver_posronda'
  | 'boss_solo'
  | 'solo_liberated';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  label?: string;
}

export interface InteractableZone {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
  kind: 'work' | 'angkringan' | 'dossier' | 'posronda' | 'boss_gate' | 'jakarta_gate';
}

export interface AnimatedActor {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  actions: Partial<Record<CharacterAnimState, THREE.AnimationAction>>;
  currentAnim: CharacterAnimState | null;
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
  tag: 'pungli' | 'patrol' | 'oknum_wave' | 'boss_guard' | 'boss';
  telegraphMesh?: THREE.Mesh;
}

export interface CitizenEntity {
  actor: AnimatedActor;
  x: number;
  z: number;
  rotY: number;
  speed: number;
  dirZ: number;
  laneX: number;
  minZ: number;
  maxZ: number;
}

export interface VehicleEntity {
  id: string;
  name: string;
  mesh: THREE.Object3D;
  x: number;
  z: number;
  rotY: number;
  speed: number;
  maxSpeed: number;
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
  invulnTimer: number;
  inVehicleId: string | null;
  onGround: boolean;
}

export interface SaveData {
  missionStage: MissionStage;
  pungliCleared: number;
  money: number;
  support: number;
  hp: number;
  hunger: number;
  koCount: number;
  soloLiberated: boolean;
  playerX: number;
  playerZ: number;
}

export interface InputSnapshot {
  moveX: number;
  moveY: number;
  sprint: boolean;
  attackPressed: boolean;
  heavyPressed: boolean;
  dodgePressed: boolean;
  interactPressed: boolean;
  vehiclePressed: boolean;
  camDeltaYaw: number;
  camDeltaPitch: number;
}
