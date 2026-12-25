import * as THREE from 'three';
import {
  patchCharacterGtaShader,
  patchVehicleLacquerShader,
  patchWorldWeatherShader,
} from './Shaders';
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
              if (isChar) {
                this.assignCharacterAnatomicalUVs(mesh);
              } else if (key === 'mobil_indo' || key === 'motor_bebek') {
                this.assignVehicleDetailUVs(key, mesh);
              }

              if (mesh.material instanceof THREE.MeshStandardMaterial) {
                this.enhanceMaterial(mesh, key, mesh.name, mesh.material, pbr, buildingWindowKeys.has(key), isChar);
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

  private assignCharacterAnatomicalUVs(mesh: THREE.Mesh): void {
    const pName = mesh.name;
    const isCylindricalBody =
      pName === 'head' ||
      pName === 'shirt' ||
      pName === 'vest' ||
      pName === 'uniform' ||
      pName === 'suit' ||
      pName === 'pants';
    const isSleeve = pName === 'sleeve_l' || pName === 'sleeve_r';
    if (!isCylindricalBody && !isSleeve) return;

    if (isCylindricalBody && mesh.geometry.index) {
      mesh.geometry = mesh.geometry.toNonIndexed();
    }
    const geom = mesh.geometry;
    geom.computeBoundingBox();
    const bb = geom.boundingBox;
    const pos = geom.attributes.position as THREE.BufferAttribute | undefined;
    if (!bb || !pos) return;

    const minY = bb.min.y;
    const spanY = Math.max(1e-4, bb.max.y - minY);
    const minZ = bb.min.z;
    const spanZ = Math.max(1e-4, bb.max.z - minZ);
    const count = pos.count;
    const uvs = new Float32Array(count * 2);

    if (isSleeve) {
      const uMin = pName === 'sleeve_l' ? 0.78 : 0.08;
      const uSpan = 0.10;
      for (let i = 0; i < count; i++) {
        const y = pos.getY(i);
        const z = pos.getZ(i);
        uvs[i * 2] = uMin + ((z - minZ) / spanZ) * uSpan;
        uvs[i * 2 + 1] = 0.60 + THREE.MathUtils.clamp((y - minY) / spanY, 0, 1) * 0.22;
      }
      geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geom.attributes.uv.needsUpdate = true;
      return;
    }

    const triCount = geom.index ? 0 : Math.floor(count / 3);
    if (triCount > 0) {
      const uTri = [0, 0, 0];
      const vTri = [0, 0, 0];
      const hipCut = minY + spanY * 0.80;
      for (let i = 0; i < triCount * 3; i += 3) {
        const xMid = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
        const legSideX = xMid >= 0 ? 0.098 : -0.098;
        for (let k = 0; k < 3; k++) {
          const x = pos.getX(i + k);
          const y = pos.getY(i + k);
          const z = pos.getZ(i + k);
          let cx = 0;
          if (pName === 'pants') {
            const legBlend = THREE.MathUtils.smoothstep(hipCut - y, 0, spanY * 0.12);
            cx = legSideX * legBlend;
          }
          const theta = Math.atan2(x - cx, z);
          uTri[k] = 0.5 + theta / (Math.PI * 2);
          vTri[k] = THREE.MathUtils.clamp((y - minY) / spanY, 0.004, 0.996);
        }
        const uMax = Math.max(uTri[0], uTri[1], uTri[2]);
        const uMin = Math.min(uTri[0], uTri[1], uTri[2]);
        if (uMax - uMin > 0.5) {
          for (let k = 0; k < 3; k++) {
            if (uTri[k] < 0.5) uTri[k] += 1.0;
          }
        }
        for (let k = 0; k < 3; k++) {
          uvs[(i + k) * 2] = uTri[k];
          uvs[(i + k) * 2 + 1] = vTri[k];
        }
      }
    } else {
      for (let i = 0; i < count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const theta = Math.atan2(x, z);
        uvs[i * 2] = 0.5 + theta / (Math.PI * 2);
        uvs[i * 2 + 1] = THREE.MathUtils.clamp((y - minY) / spanY, 0.004, 0.996);
      }
    }

    geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geom.attributes.uv.needsUpdate = true;
  }

  private assignVehicleDetailUVs(modelKey: string, mesh: THREE.Mesh): void {
    const pName = mesh.name;
    if (pName !== 'plate' && pName !== 'grille' && pName !== 'rims') return;

    const geom = mesh.geometry;
    geom.computeBoundingBox();
    const bb = geom.boundingBox;
    const pos = geom.attributes.position as THREE.BufferAttribute | undefined;
    if (!bb || !pos) return;

    const count = pos.count;
    const uvs = new Float32Array(count * 2);

    if (pName === 'grille') {
      const spanX = Math.max(1e-4, bb.max.x - bb.min.x);
      const spanY = Math.max(1e-4, bb.max.y - bb.min.y);
      for (let i = 0; i < count; i++) {
        const u = 1.0 - (pos.getX(i) - bb.min.x) / spanX;
        const v = (pos.getY(i) - bb.min.y) / spanY;
        uvs[i * 2] = THREE.MathUtils.clamp(u, 0.01, 0.99);
        uvs[i * 2 + 1] = THREE.MathUtils.clamp(v, 0.01, 0.99);
      }
    } else if (pName === 'plate') {
      let fMinX = Infinity, fMaxX = -Infinity, fMinY = Infinity, fMaxY = -Infinity;
      let rMinX = Infinity, rMaxX = -Infinity, rMinY = Infinity, rMaxY = -Infinity;
      for (let i = 0; i < count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        if (z >= 0) {
          if (x < fMinX) fMinX = x;
          if (x > fMaxX) fMaxX = x;
          if (y < fMinY) fMinY = y;
          if (y > fMaxY) fMaxY = y;
        } else {
          if (x < rMinX) rMinX = x;
          if (x > rMaxX) rMaxX = x;
          if (y < rMinY) rMinY = y;
          if (y > rMaxY) rMaxY = y;
        }
      }
      const fSpanX = Math.max(1e-4, fMaxX - fMinX);
      const fSpanY = Math.max(1e-4, fMaxY - fMinY);
      const rSpanX = Math.max(1e-4, rMaxX - rMinX);
      const rSpanY = Math.max(1e-4, rMaxY - rMinY);
      for (let i = 0; i < count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        if (z >= 0) {
          uvs[i * 2] = THREE.MathUtils.clamp((x - fMinX) / fSpanX, 0.01, 0.99);
          uvs[i * 2 + 1] = THREE.MathUtils.clamp((y - fMinY) / fSpanY, 0.01, 0.99);
        } else {
          uvs[i * 2] = THREE.MathUtils.clamp(1.0 - (x - rMinX) / rSpanX, 0.01, 0.99);
          uvs[i * 2 + 1] = THREE.MathUtils.clamp((y - rMinY) / rSpanY, 0.01, 0.99);
        }
      }
    } else if (pName === 'rims') {
      const splitX = modelKey === 'mobil_indo' || bb.max.x - bb.min.x > 0.4;
      const bounds: Array<{ minY: number; maxY: number; minZ: number; maxZ: number }> = Array.from(
        { length: 4 },
        () => ({ minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity }),
      );
      for (let i = 0; i < count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const q = (splitX && x >= 0 ? 2 : 0) + (z >= 0 ? 1 : 0);
        const b = bounds[q];
        if (y < b.minY) b.minY = y;
        if (y > b.maxY) b.maxY = y;
        if (z < b.minZ) b.minZ = z;
        if (z > b.maxZ) b.maxZ = z;
      }
      for (let i = 0; i < count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const q = (splitX && x >= 0 ? 2 : 0) + (z >= 0 ? 1 : 0);
        const b = bounds[q];
        const cy = (b.minY + b.maxY) * 0.5;
        const cz = (b.minZ + b.maxZ) * 0.5;
        const rad = Math.max((b.maxY - b.minY) * 0.5, (b.maxZ - b.minZ) * 0.5, 0.04);
        uvs[i * 2] = THREE.MathUtils.clamp(0.5 + ((z - cz) / rad) * 0.48, 0.02, 0.98);
        uvs[i * 2 + 1] = THREE.MathUtils.clamp(0.5 + ((y - cy) / rad) * 0.48, 0.02, 0.98);
      }
    }

    geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geom.attributes.uv.needsUpdate = true;
  }

  private enhanceMaterial(
    mesh: THREE.Mesh,
    modelKey: string,
    partName: string,
    originalMat: THREE.MeshStandardMaterial,
    pbr: ReturnType<typeof getMaterialPbrBank>,
    trackBuildingWindows: boolean,
    isChar: boolean,
  ): void {
    const mName = originalMat.name;
    const pName = partName;

    if (pName === 'water' || mName === 'water') {
      originalMat.roughness = 0.1;
      originalMat.metalness = 0.25;
      originalMat.envMapIntensity = 1.6;
      return;
    }

    if (pName === 'glass' || mName === 'glass') {
      originalMat.envMapIntensity = 1.45;
      originalMat.roughness = 0.12;
      originalMat.metalness = 0.42;
      if (trackBuildingWindows && !this.windowMaterials.includes(originalMat)) {
        this.windowMaterials.push(originalMat);
      }
      return;
    }

    const mat = originalMat.clone();
    mesh.material = mat;

    if (isChar) {
      if (pName === 'head') {
        const facePair =
          modelKey === 'char_preman'
            ? pbr.premanFace
            : modelKey === 'char_oknum'
              ? pbr.oknumFace
              : modelKey === 'char_boss'
                ? pbr.bossFace
                : modelKey === 'char_warga'
                  ? pbr.wargaFace
                  : pbr.heroFace;
        facePair.map.wrapS = THREE.RepeatWrapping;
        mat.map = facePair.map;
        mat.bumpMap = facePair.bumpMap;
        mat.bumpScale = 0.014;
        if (facePair.roughnessMap) mat.roughnessMap = facePair.roughnessMap;
        mat.color.setHex(0xffffff);
        mat.roughness = 0.66;
        mat.metalness = 0.02;
        mat.envMapIntensity = 0.85;
        mat.needsUpdate = true;
        patchCharacterGtaShader(mat, true);
        return;
      }

      if (pName === 'arms' || pName === 'hands' || mName === 'skin' || mName === 'skin_lip') {
        mat.roughness = 0.62;
        mat.metalness = 0.02;
        mat.envMapIntensity = 0.82;
        patchCharacterGtaShader(mat, true);
        return;
      }

      if (
        pName === 'shirt' ||
        pName === 'sleeve_l' ||
        pName === 'sleeve_r' ||
        pName === 'vest' ||
        pName === 'uniform' ||
        pName === 'suit'
      ) {
        const topPair =
          modelKey === 'char_preman'
            ? pbr.premanVest
            : modelKey === 'char_oknum'
              ? pbr.oknumUniform
              : modelKey === 'char_boss'
                ? pbr.bossSuit
                : modelKey === 'char_warga'
                  ? pbr.wargaBatikShirt
                  : pbr.heroShirt;
        topPair.map.wrapS = THREE.RepeatWrapping;
        mat.map = topPair.map;
        mat.color.setHex(0xffffff);
        mat.bumpMap = topPair.bumpMap;
        mat.bumpScale = pName === 'vest' ? 0.024 : 0.008;
        if (topPair.roughnessMap && pName !== 'vest') mat.roughnessMap = topPair.roughnessMap;
        mat.roughness = pName === 'vest' ? 0.56 : 0.92;
        mat.envMapIntensity = pName === 'vest' ? 1.05 : 0.65;
        mat.needsUpdate = true;
        patchCharacterGtaShader(mat, false);
        return;
      }

      if (pName === 'pants') {
        pbr.denimPants.map.wrapS = THREE.RepeatWrapping;
        mat.map = pbr.denimPants.map;
        const pantsTint =
          modelKey === 'char_hero'
            ? 0xffffff
            : modelKey === 'char_oknum'
              ? 0x6c7990
              : modelKey === 'char_boss'
                ? 0x545966
                : modelKey === 'char_preman'
                  ? 0x6d707a
                  : 0x807e80;
        mat.color.setHex(pantsTint);
        mat.bumpMap = pbr.denimPants.bumpMap;
        mat.bumpScale = 0.01;
        if (pbr.denimPants.roughnessMap) mat.roughnessMap = pbr.denimPants.roughnessMap;
        mat.roughness = 0.9;
        mat.envMapIntensity = 0.68;
        mat.needsUpdate = true;
        patchCharacterGtaShader(mat, false);
        return;
      }

      if (pName === 'blangkon' || pName === 'bandana' || pName === 'tie' || pName === 'peci') {
        if (pName === 'bandana' && modelKey === 'char_hero') {
          mat.color.setHex(0x222733);
        }
        mat.bumpMap = pbr.clothWeave.bumpMap;
        mat.bumpScale = 0.012;
        mat.needsUpdate = true;
      }

      if (pName !== 'eyes' && pName !== 'sclera' && pName !== 'shades') {
        patchCharacterGtaShader(mat, false);
      }
      return;
    }

    const isVehicle =
      modelKey === 'mobil_indo' ||
      modelKey === 'motor_bebek' ||
      modelKey === 'sepeda_solo' ||
      modelKey === 'becak_solo' ||
      modelKey === 'batara_kresna';

    if (isVehicle) {
      if (pName === 'plate') {
        mat.map = pbr.carPlateTex;
        mat.color.setHex(0xffffff);
        mat.roughness = 0.36;
        mat.metalness = 0.18;
        mat.envMapIntensity = 1.25;
        mat.needsUpdate = true;
        return;
      }

      if (pName === 'grille') {
        mat.map = pbr.carGrille.map;
        mat.bumpMap = pbr.carGrille.bumpMap;
        mat.bumpScale = 0.028;
        if (pbr.carGrille.roughnessMap) mat.roughnessMap = pbr.carGrille.roughnessMap;
        mat.color.setHex(0xffffff);
        mat.roughness = 0.34;
        mat.metalness = 0.72;
        mat.envMapIntensity = 1.45;
        mat.needsUpdate = true;
        return;
      }

      if (pName === 'rims' && (modelKey === 'mobil_indo' || modelKey === 'motor_bebek')) {
        mat.map = pbr.alloyRim.map;
        mat.bumpMap = pbr.alloyRim.bumpMap;
        mat.bumpScale = 0.024;
        if (pbr.alloyRim.roughnessMap) mat.roughnessMap = pbr.alloyRim.roughnessMap;
        mat.color.setHex(0xffffff);
        mat.roughness = 0.28;
        mat.metalness = 0.82;
        mat.envMapIntensity = 1.5;
        mat.needsUpdate = true;
        return;
      }

      if (
        pName === 'body' ||
        pName === 'body_red' ||
        pName === 'body_green' ||
        pName === 'fairing' ||
        pName === 'frame' ||
        pName === 'stripe' ||
        pName === 'spion' ||
        mName === 'car_paint' ||
        mName === 'paint' ||
        mName === 'paint_green'
      ) {
        mat.envMapIntensity = 1.45;
        mat.roughness = Math.min(mat.roughness, 0.26);
        patchVehicleLacquerShader(mat);
        return;
      }

      if (
        pName === 'trim' ||
        pName === 'tyres' ||
        pName === 'tire' ||
        pName === 'seat' ||
        mName === 'rubber' ||
        mName === 'plastic'
      ) {
        mat.roughness = pName === 'tyres' || pName === 'tire' ? 0.88 : 0.45;
        mat.envMapIntensity = 1.05;
        return;
      }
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
      patchWorldWeatherShader(mat, 0.40);
      return;
    }

    if (modelKey === 'benteng_vastenburg' && pName === 'arch') {
      const archMap = pbr.brickWall.map.clone();
      archMap.repeat.set(3.2, 3.2);
      archMap.needsUpdate = true;
      const archBump = pbr.brickWall.bumpMap.clone();
      archBump.repeat.set(3.2, 3.2);
      archBump.needsUpdate = true;
      mat.map = archMap;
      mat.bumpMap = archBump;
      mat.bumpScale = 0.045;
      if (pbr.brickWall.roughnessMap) mat.roughnessMap = pbr.brickWall.roughnessMap;
      mat.color.setHex(0xffffff);
      mat.roughness = 0.92;
      mat.needsUpdate = true;
      patchWorldWeatherShader(mat, 0.54);
      return;
    }

    if (
      pName === 'walls' ||
      pName === 'trim' ||
      pName === 'plinth' ||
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
      const plasterMap = pbr.stucco.map.clone();
      plasterMap.repeat.set(2.2, 2.2);
      plasterMap.needsUpdate = true;
      const plasterBump = pbr.stucco.bumpMap.clone();
      plasterBump.repeat.set(2.2, 2.2);
      plasterBump.needsUpdate = true;
      mat.map = plasterMap;
      mat.bumpMap = plasterBump;
      mat.bumpScale = 0.014;
      if (pbr.stucco.roughnessMap) mat.roughnessMap = pbr.stucco.roughnessMap;
      mat.roughness = 0.90;
      mat.needsUpdate = true;
      const grime = modelKey === 'ruko_solo' || modelKey === 'pos_ronda' || modelKey === 'pasar_gede' || modelKey === 'benteng_vastenburg' ? 0.50 : 0.36;
      patchWorldWeatherShader(mat, grime);
      return;
    }

    if (pName === 'wood' || pName === 'bamboo' || pName === 'pillars' || pName === 'beams' || mName === 'wood') {
      mat.map = pbr.woodGrain.map;
      mat.bumpMap = pbr.woodGrain.bumpMap;
      mat.bumpScale = 0.03;
      if (pbr.woodGrain.roughnessMap) mat.roughnessMap = pbr.woodGrain.roughnessMap;
      mat.needsUpdate = true;
      patchWorldWeatherShader(mat, 0.30);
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
      'spion',
      'grille',
    ]);
    const isVehicle =
      key === 'mobil_indo' ||
      key === 'motor_bebek' ||
      key === 'sepeda_solo' ||
      key === 'becak_solo' ||
      key === 'batara_kresna';
    const clone = gltf.scene.clone(true);
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = castShadow && !shadowSkip.has(mesh.name);
        mesh.receiveShadow = !isVehicle;
        if (materialOverrides && mesh.material instanceof THREE.MeshStandardMaterial) {
          const overrideHex = materialOverrides[mesh.name] ?? materialOverrides[mesh.material.name];
          if (overrideHex) {
            const matCopy = mesh.material.clone();
            matCopy.onBeforeCompile = mesh.material.onBeforeCompile;
            matCopy.customProgramCacheKey = mesh.material.customProgramCacheKey;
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
