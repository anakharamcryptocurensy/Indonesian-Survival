import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { AnimatedActor, CharacterAnimState } from './types.ts';

export type CharacterModelKey = 'char_hero' | 'char_preman' | 'char_oknum' | 'char_boss' | 'char_warga';
export type PropModelKey =
  | 'motor_bebek'
  | 'angkringan'
  | 'gapura_solo'
  | 'pendopo_solo'
  | 'ruko_solo'
  | 'pasar_gede'
  | 'pos_ronda'
  | 'pohon_solo'
  | 'becak_solo'
  | 'mobil_indo';

export class AssetLoader {
  private loader = new GLTFLoader();
  private cache = new Map<string, GLTF>();

  public async preloadAll(): Promise<void> {
    const keys: Array<CharacterModelKey | PropModelKey> = [
      'char_hero',
      'char_preman',
      'char_oknum',
      'char_boss',
      'char_warga',
      'motor_bebek',
      'angkringan',
      'gapura_solo',
      'pendopo_solo',
      'ruko_solo',
      'pasar_gede',
      'pos_ronda',
      'pohon_solo',
      'becak_solo',
      'mobil_indo',
    ];
    await Promise.all(
      keys.map(async (key) => {
        try {
          const gltf = await this.loader.loadAsync(`./models/${key}.glb`);
          gltf.scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              mesh.castShadow = true;
              mesh.receiveShadow = true;
            }
          });
          this.cache.set(key, gltf);
        } catch (err) {
          console.warn(`Gagal memuat model ${key}, memakai fallback:`, err);
        }
      }),
    );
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

    return {
      root: cloned,
      mixer,
      actions,
      currentAnim: 'idle',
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

  public spawnProp(key: PropModelKey, materialOverrides?: Record<string, string>): THREE.Object3D {
    const gltf = this.cache.get(key);
    if (!gltf) {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 1.5, 1.5),
        new THREE.MeshStandardMaterial({ color: 0xc97b4b }),
      );
      box.position.y = 0.75;
      box.castShadow = true;
      box.receiveShadow = true;
      return box;
    }
    const shadowSkip = new Set([
      'glass',
      'eyes',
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
    ]);
    const clone = gltf.scene.clone(true);
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = !shadowSkip.has(mesh.name);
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
    return { root: group, mixer: null, actions: {}, currentAnim: 'idle' };
  }
}
