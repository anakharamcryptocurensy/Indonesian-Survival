import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { getMaterialPbrBank } from './Textures.ts';
import type { AnimatedActor, CharacterAnimState } from './types.ts';

export type CharacterModelKey = 'char_hero' | 'char_preman' | 'char_oknum' | 'char_boss' | 'char_warga';
export type PropModelKey =
  | 'motor_bebek'
  | 'sepeda_solo'
  | 'mobil_indo'
  | 'becak_solo'
  | 'batara_kresna'
  | 'angkringan'
  | 'gapura_solo'
  | 'pendopo_solo'
  | 'ruko_solo'
  | 'pasar_gede'
  | 'pos_ronda'
  | 'pohon_solo'
  | 'benteng_vastenburg'
  | 'keraton_solo'
  | 'masjid_zayed'
  | 'koperasi_merah_putih'
  | 'dapur_mbg'
  | 'puskesmas_solo'
  | 'rumah_jawa'
  | 'monumen_gladag'
  | 'senjata_pentungan'
  | 'senjata_bambu'
  | 'senjata_linggis'
  | 'senjata_ketapel';

function ensureTriplanarUVs(geom: THREE.BufferGeometry, uvScale: number): void {
  if (geom.getAttribute('uv')) return;
  const pos = geom.getAttribute('position');
  if (!pos) return;
  const norm = geom.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = norm ? Math.abs(norm.getX(i)) : 0;
    const ny = norm ? Math.abs(norm.getY(i)) : 1;
    const nz = norm ? Math.abs(norm.getZ(i)) : 0;

    if (ny >= nx && ny >= nz) {
      uv[i * 2] = x * uvScale;
      uv[i * 2 + 1] = z * uvScale;
    } else if (nx >= nz) {
      uv[i * 2] = z * uvScale;
      uv[i * 2 + 1] = y * uvScale;
    } else {
      uv[i * 2] = x * uvScale;
      uv[i * 2 + 1] = y * uvScale;
    }
  }
  geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export class AssetLoader {
  private loader = new GLTFLoader();
  private cache = new Map<string, GLTF>();
  private windowMaterials: THREE.MeshStandardMaterial[] = [];

  public getBuildingWindowMaterials(): THREE.MeshStandardMaterial[] {
    return this.windowMaterials;
  }

  public async preloadAll(): Promise<void> {
    this.windowMaterials = [];
    const pbr = getMaterialPbrBank();
    const charKeys = new Set<string>(['char_hero', 'char_preman', 'char_oknum', 'char_boss', 'char_warga']);
    const buildingWindowKeys = new Set<string>([
      'ruko_solo',
      'pasar_gede',
      'rumah_jawa',
      'koperasi_merah_putih',
      'dapur_mbg',
      'puskesmas_solo',
    ]);

    const keys: Array<CharacterModelKey | PropModelKey> = [
      'char_hero',
      'char_preman',
      'char_oknum',
      'char_boss',
      'char_warga',
      'motor_bebek',
      'sepeda_solo',
      'mobil_indo',
      'becak_solo',
      'batara_kresna',
      'angkringan',
      'gapura_solo',
      'pendopo_solo',
      'ruko_solo',
      'pasar_gede',
      'pos_ronda',
      'pohon_solo',
      'benteng_vastenburg',
      'keraton_solo',
      'masjid_zayed',
      'koperasi_merah_putih',
      'dapur_mbg',
      'puskesmas_solo',
      'rumah_jawa',
      'monumen_gladag',
      'senjata_pentungan',
      'senjata_bambu',
      'senjata_linggis',
      'senjata_ketapel',
    ];

    await Promise.all(
      keys.map(async (key) => {
        try {
          const gltf = await this.loader.loadAsync(`./models/${key}.glb`);
          const isChar = charKeys.has(key);

          gltf.scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              mesh.castShadow = true;
              mesh.receiveShadow = true;

              ensureTriplanarUVs(mesh.geometry, isChar ? 1.55 : 0.28);

              if (mesh.material instanceof THREE.MeshStandardMaterial) {
                this.enhanceMaterial(key, mesh.name, mesh.material, pbr, buildingWindowKeys.has(key));
              }
            }
          });
          this.cache.set(key, gltf);
        } catch (err) {
          console.warn(`Gagal memuat model ${key}, memakai fallback:`, err);
        }
      }),
    );
  }

  private enhanceMaterial(
    modelKey: string,
    partName: string,
    mat: THREE.MeshStandardMaterial,
    pbr: ReturnType<typeof getMaterialPbrBank>,
    trackBuildingWindows: boolean,
  ): void {
    const mName = mat.name;
    const pName = partName;

    if (pName === 'water' || mName === 'water') {
      mat.roughness = 0.1;
      mat.metalness = 0.25;
      mat.envMapIntensity = 1.6;
      return;
    }

    if (pName === 'glass' || mName === 'glass') {
      mat.envMapIntensity = 1.45;
      mat.roughness = 0.12;
      mat.metalness = 0.42;
      if (trackBuildingWindows && !this.windowMaterials.includes(mat)) {
        this.windowMaterials.push(mat);
      }
      return;
    }

    if (
      pName === 'body' ||
      pName === 'body_red' ||
      pName === 'body_green' ||
      pName === 'fairing' ||
      pName === 'frame' ||
      pName === 'stripe' ||
      mName === 'car_paint' ||
      mName === 'paint' ||
      mName === 'paint_green'
    ) {
      mat.envMapIntensity = 1.38;
      return;
    }

    if (
      pName === 'rims' ||
      pName === 'metal' ||
      pName === 'wheels' ||
      pName === 'badge' ||
      pName === 'cane' ||
      pName === 'crown' ||
      pName === 'bronze' ||
      pName === 'pellet' ||
      pName === 'domes' ||
      mName === 'aluminum' ||
      mName === 'gold' ||
      mName === 'steel' ||
      mName === 'brass' ||
      mName === 'chrome' ||
      mName === 'marble'
    ) {
      mat.envMapIntensity = 1.42;
      return;
    }

    if (pName === 'roof' || mName === 'clay') {
      mat.map = pbr.roofTile.map;
      mat.bumpMap = pbr.roofTile.bumpMap;
      mat.bumpScale = 0.045;
      if (pbr.roofTile.roughnessMap) mat.roughnessMap = pbr.roofTile.roughnessMap;
      mat.roughness = 0.9;
      mat.needsUpdate = true;
      return;
    }

    if (
      pName === 'walls' ||
      pName === 'trim' ||
      pName === 'floor_stone' ||
      pName === 'stone' ||
      pName === 'base' ||
      pName === 'blue_trim' ||
      pName === 'red_band' ||
      pName === 'green_band' ||
      pName === 'accent' ||
      mName === 'stucco' ||
      mName === 'cream_wall' ||
      mName === 'concrete'
    ) {
      mat.map = pbr.stucco.map;
      mat.bumpMap = pbr.stucco.bumpMap;
      mat.bumpScale = 0.032;
      if (pbr.stucco.roughnessMap) mat.roughnessMap = pbr.stucco.roughnessMap;
      mat.roughness = 0.88;
      mat.needsUpdate = true;
      return;
    }

    if (pName === 'wood' || pName === 'bamboo' || pName === 'pillars' || pName === 'beams' || mName === 'wood') {
      mat.map = pbr.woodGrain.map;
      mat.bumpMap = pbr.woodGrain.bumpMap;
      mat.bumpScale = 0.03;
      if (pbr.woodGrain.roughnessMap) mat.roughnessMap = pbr.woodGrain.roughnessMap;
      mat.needsUpdate = true;
      return;
    }

    if (modelKey === 'char_warga' && (pName === 'shirt' || pName === 'sleeve_l' || pName === 'sleeve_r')) {
      mat.map = pbr.batikMap;
      mat.bumpMap = pbr.clothWeave.bumpMap;
      mat.bumpScale = 0.022;
      mat.roughness = 0.84;
      mat.needsUpdate = true;
      return;
    }

    if (
      pName === 'shirt' ||
      pName === 'sleeve_l' ||
      pName === 'sleeve_r' ||
      pName === 'pants' ||
      pName === 'suit' ||
      pName === 'uniform' ||
      pName === 'blangkon'
    ) {
      mat.map = pbr.clothWeave.map;
      mat.bumpMap = pbr.clothWeave.bumpMap;
      mat.bumpScale = 0.022;
      if (pbr.clothWeave.roughnessMap) mat.roughnessMap = pbr.clothWeave.roughnessMap;
      mat.needsUpdate = true;
    }
  }

  public spawnCharacter(key: CharacterModelKey): AnimatedActor {
    const gltf = this.cache.get(key);
    if (!gltf) {
      return this.createFallbackActor(key);
    }

    const shadowParts = new Set([
      'shirt',
      'sleeve_l',
      'sleeve_r',
      'pants',
      'vest',
      'uniform',
      'suit',
      'head',
      'arms',
      'shoes',
      'boots',
    ]);
    const cloned = SkeletonUtils.clone(gltf.scene);
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = shadowParts.has(obj.name);
        obj.receiveShadow = false;
      }
    });

    const mixer = new THREE.AnimationMixer(cloned);
    const actions: Partial<Record<CharacterAnimState, THREE.AnimationAction>> = {};
    const names: CharacterAnimState[] = ['idle', 'walk', 'run', 'jump', 'ride', 'punch1', 'punch2', 'kick', 'attack'];
    const onceClips = new Set<CharacterAnimState>(['jump', 'punch1', 'punch2', 'kick', 'attack']);

    for (const clipName of names) {
      const clip = THREE.AnimationClip.findByName(gltf.animations, clipName);
      if (clip) {
        const action = mixer.clipAction(clip);
        if (onceClips.has(clipName)) {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
        }
        actions[clipName] = action;
      }
    }

    if (actions.idle) {
      actions.idle.play();
    } else if (gltf.animations[0]) {
      const fallback = mixer.clipAction(gltf.animations[0]);
      actions.idle = fallback;
      fallback.play();
    }

    const weaponSocket = cloned.getObjectByName('weapon') ?? cloned.getObjectByName('hand_r') ?? null;

    return {
      root: cloned,
      mixer,
      actions,
      currentAnim: 'idle',
      weaponSocket,
    };
  }

  public setActorAnimation(
    actor: AnimatedActor,
    state: CharacterAnimState,
    speedScale = 1,
    forceRestart = false,
  ): void {
    const resolvedState: CharacterAnimState = actor.actions[state]
      ? state
      : (state === 'punch1' || state === 'punch2' || state === 'kick') && actor.actions.attack
        ? 'attack'
        : 'idle';
    const target = actor.actions[resolvedState] ?? actor.actions.idle;
    if (!target) return;
    target.timeScale = speedScale;
    if (actor.currentAnim === resolvedState && !forceRestart) return;

    const prev = actor.currentAnim ? actor.actions[actor.currentAnim] : null;
    target.reset().play();
    if (prev && prev !== target) {
      prev.crossFadeTo(target, 0.14, false);
    }
    actor.currentAnim = resolvedState;
  }

  public spawnProp(
    key: PropModelKey,
    materialOverrides?: Record<string, string>,
    castShadow = true,
  ): THREE.Object3D {
    const gltf = this.cache.get(key);
    if (!gltf) {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 1.5, 1.5),
        new THREE.MeshStandardMaterial({ color: 0xc97b4b }),
      );
      box.position.y = 0.75;
      box.castShadow = castShadow;
      box.receiveShadow = true;
      return box;
    }
    const shadowSkip = new Set([
      'glass',
      'water',
      'eyes',
      'sclera',
      'headlight',
      'taillight',
      'lantern',
      'glow',
      'glow_white',
      'glow_red',
      'rims',
      'metal',
      'trim',
      'bamboo',
      'cushion',
      'plate',
      'window',
      'pane',
      'door',
      'shutter',
      'roof_trim',
      'spokes',
      'seat',
      'pedal',
      'chain',
      'handlebar',
      'tire',
      'sign',
      'arch',
      'plinth',
      'base',
      'accent',
      'strip',
      'stripe',
      'porch',
      'stairs',
      'fence',
      'blue_trim',
      'red_band',
      'green_band',
    ]);
    const clone = gltf.scene.clone(true);
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = castShadow && !shadowSkip.has(mesh.name);
        mesh.receiveShadow = true;
        if (materialOverrides && mesh.material instanceof THREE.MeshStandardMaterial) {
          const overrideHex = materialOverrides[mesh.name] ?? materialOverrides[mesh.material.name];
          if (overrideHex) {
            const matCopy = mesh.material.clone();
            matCopy.color.set(overrideHex);
            mesh.material = matCopy;
          }
        }
      }
    });
    return clone;
  }

  private createFallbackActor(key: CharacterModelKey): AnimatedActor {
    const group = new THREE.Group();
    const colorMap: Record<CharacterModelKey, number> = {
      char_hero: 0xb8292b,
      char_preman: 0x242428,
      char_oknum: 0x2d394b,
      char_boss: 0x1a1e28,
      char_warga: 0x8c542b,
    };
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.28, 0.9, 6, 12),
      new THREE.MeshStandardMaterial({ color: colorMap[key] }),
    );
    body.position.y = 0.9;
    body.castShadow = true;
    group.add(body);
    return { root: group, mixer: null, actions: {}, currentAnim: 'idle', weaponSocket: null };
  }
}
