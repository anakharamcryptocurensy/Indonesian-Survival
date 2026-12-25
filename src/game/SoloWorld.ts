import * as THREE from 'three';
import type { AssetLoader } from './AssetLoader.ts';
import { createSkyDome, type AtmosphereRefs, type LocalLightAnchor } from './Atmosphere.ts';
import {
  GLADAG_CENTER,
  KALI_PEPE_HALF_W,
  KALI_PEPE_Z,
  SOLO_BRIDGES_X,
  SOLO_JUNCTIONS,
  SOLO_LANDMARKS,
  SOLO_ROADS,
  SOLO_SIDEWALK_SEGMENTS,
  getRoadSegments,
  isPointOnRoadOrCanal,
} from './SoloMapData.ts';
import { patchWorldWeatherShader } from './Shaders.ts';
import {
  createAsphaltTextures,
  createCourtyardTextures,
  createGraffitiMuralTexture,
  createGroundTextures,
  createRiverWaterTextures,
  createSidewalkTextures,
  createSignTexture,
  createWarungBannerTexture,
  createZebraCrossTexture,
  getMaterialPbrBank,
} from './Textures.ts';
import type { ColliderBox, InteractableZone, WeaponId, WeaponPickupEntity } from './types.ts';

export interface SoloWorldRefs {
  colliders: ColliderBox[];
  interactables: InteractableZone[];
  weaponPickups: WeaponPickupEntity[];
  jakartaBarrierBar: THREE.Mesh;
  jakartaGateCollider: ColliderBox;
  beaconRing: THREE.Mesh;
  beaconBeam: THREE.Mesh;
  bataraKresnaMesh: THREE.Object3D;
  riverWaterTex: THREE.CanvasTexture;
  pjuFixBulbMat: THREE.MeshStandardMaterial;
  fasumTanggulPatch: THREE.Mesh;
  angkringanPos: THREE.Vector3;
  pasarWorkPos: THREE.Vector3;
  dossierPos: THREE.Vector3;
  posRondaPos: THREE.Vector3;
  balaiKotaPos: THREE.Vector3;
  jakartaGatePos: THREE.Vector3;
  atmosphereRefs: AtmosphereRefs;
}

export function buildSoloWorld(scene: THREE.Scene, assets: AssetLoader): SoloWorldRefs {
  const colliders: ColliderBox[] = [];
  const interactables: InteractableZone[] = [];
  const weaponPickups: WeaponPickupEntity[] = [];
  const lanternAnchors: LocalLightAnchor[] = [];
  const occupiedFootprints: Array<{ x: number; z: number; rx: number; rz: number }> = [];

  const registerFootprint = (x: number, z: number, rx: number, rz: number): void => {
    occupiedFootprints.push({ x, z, rx, rz });
  };

  const addBoxCollider = (cx: number, cz: number, w: number, d: number, height: number, label?: string): ColliderBox => {
    const box: ColliderBox = {
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      height,
      label,
    };
    colliders.push(box);
    return box;
  };

  const addModelCollider = (obj: THREE.Object3D, height: number, label: string, shrinkXZ = 0.25): void => {
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    colliders.push({
      minX: box.min.x + shrinkXZ,
      maxX: box.max.x - shrinkXZ,
      minZ: box.min.z + shrinkXZ,
      maxZ: box.max.z - shrinkXZ,
      height,
      label,
    });
  };

  const sky = createSkyDome();
  scene.add(sky.mesh);

  // 1. Hamparan Tanah & Rumput Kota Surakarta (310m x 300m)
  const groundTex = createGroundTextures();
  groundTex.map.repeat.set(42, 42);
  groundTex.bumpMap.repeat.set(42, 42);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(316, 304),
    new THREE.MeshStandardMaterial({
      map: groundTex.map,
      bumpMap: groundTex.bumpMap,
      bumpScale: 0.03,
      roughness: 0.94,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  scene.add(ground);

  // 2. Sungai Kali Pepe + Talud + 4 Jembatan Kota Solo
  const riverWaterTex = addKaliPepeRiver(scene, colliders);

  // 3. Jaringan Jalan Raya Asli Kota Solo (East-West & North-South)
  addSoloRoadNetwork(scene);

  // 4. Rel Bus Rel Batara Kresna & Sepur Kluthuk + Solo Citywalk sepanjang Jl. Slamet Riyadi (z = 26)
  addBataraKresnaAndCitywalk(scene, colliders);

  // === IKON KOTA SOLO & LOKASI MISI ===

  // A. Bundaran Gladag & Monumen Slamet Riyadi (x=18, z=26)
  const monumen = assets.spawnProp('monumen_gladag');
  monumen.position.set(SOLO_LANDMARKS.bundaranGladag.x, 0, SOLO_LANDMARKS.bundaranGladag.z);
  scene.add(monumen);
  addBoxCollider(SOLO_LANDMARKS.bundaranGladag.x, SOLO_LANDMARKS.bundaranGladag.z, 6.8, 6.8, 8.6, 'Monumen Slamet Riyadi');
  registerFootprint(SOLO_LANDMARKS.bundaranGladag.x, SOLO_LANDMARKS.bundaranGladag.z, 10, 10);

  // Gapura Makutha Surakarta melintangi Jl. Slamet Riyadi di timur Ngarsopuro (x = -8, z = 26)
  const gapuraSlamet = assets.spawnProp('gapura_solo');
  gapuraSlamet.position.set(-8, 0, 26);
  gapuraSlamet.rotation.y = Math.PI / 2;
  scene.add(gapuraSlamet);
  addBoxCollider(-8, 21.1, 1.8, 1.8, 7.6, 'Gapura Slamet Riyadi Utara');
  addBoxCollider(-8, 30.9, 1.8, 1.8, 7.6, 'Gapura Slamet Riyadi Selatan');
  addSignBoard(scene, 'SUGENG RAWUH', 'JL. SLAMET RIYADI · SOLO', -7.2, 4.95, 26, 5.4, 1.4, '#1b5e96', '#f4d35e', Math.PI / 2);

  // B. Balai Kota Surakarta (x=-1, z=-12) — Bos 1 Juragan Kartono
  const balaiKotaPos = new THREE.Vector3(SOLO_LANDMARKS.balaiKota.x, 0, SOLO_LANDMARKS.balaiKota.z);
  const plazaTex = createCourtyardTextures(7, 7);
  const balaiPlaza = new THREE.Mesh(
    new THREE.BoxGeometry(24, 0.08, 22),
    new THREE.MeshStandardMaterial({
      map: plazaTex.map,
      bumpMap: plazaTex.bumpMap,
      bumpScale: 0.024,
      roughnessMap: plazaTex.roughnessMap,
      roughness: 1.0,
    }),
  );
  balaiPlaza.position.set(-1, 0.04, -12);
  balaiPlaza.receiveShadow = true;
  scene.add(balaiPlaza);

  const pendopoBalai = assets.spawnProp('pendopo_solo');
  pendopoBalai.position.set(-4, 0, -24);
  scene.add(pendopoBalai);
  addModelCollider(pendopoBalai, 8.6, 'Pendopo Balai Kota Surakarta', 0.55);
  addSignBoard(scene, 'BALAI KOTA SURAKARTA', 'Jl. Jend. Sudirman No. 2', 4.6, 4.2, -21, 5.6, 1.35, '#193b2d', '#f4d35e', Math.PI / 2);
  registerFootprint(-1, -15, 20, 20);
  interactables.push({
    id: 'boss_solo',
    label: 'Tantang Bos 1: Juragan Kartono (Balai Kota)',
    x: 4,
    z: -14,
    radius: 5.5,
    kind: 'boss_gate',
  });

  // C. Benteng Vastenburg 1745 (x=43, z=5) — Situs Cagar Budaya & Bos Akhir Kartel Solo
  const vastenburg = assets.spawnProp('benteng_vastenburg');
  vastenburg.position.set(SOLO_LANDMARKS.bentengVastenburg.x, 0, SOLO_LANDMARKS.bentengVastenburg.z);
  scene.add(vastenburg);
  const vx = SOLO_LANDMARKS.bentengVastenburg.x;
  const vz = SOLO_LANDMARKS.bentengVastenburg.z;
  // 4 sisi benteng dengan pintu masuk barat (-X) & timur (+X) agar bisa masuk ke lapangan dalam!
  addBoxCollider(vx, vz - 11.4, 24, 1.8, 5.2, 'Dinding Utara Vastenburg');
  addBoxCollider(vx, vz + 11.4, 24, 1.8, 5.2, 'Dinding Selatan Vastenburg');
  addBoxCollider(vx - 11.4, vz - 7.4, 2.0, 9.0, 5.2, 'Dinding Barat Vastenburg');
  addBoxCollider(vx - 11.4, vz + 7.4, 2.0, 9.0, 5.2, 'Dinding Barat Vastenburg');
  addBoxCollider(vx + 11.4, vz - 7.4, 2.0, 9.0, 5.2, 'Dinding Timur Vastenburg');
  addBoxCollider(vx + 11.4, vz + 7.4, 2.0, 9.0, 5.2, 'Dinding Timur Vastenburg');
  addSignBoard(scene, 'BENTENG VASTENBURG', 'Cagar Budaya 1745 · Kedung Lumbu', vx - 12.2, 4.3, vz, 5.2, 1.25, '#3b2416', '#f4d35e', -Math.PI / 2);
  registerFootprint(vx, vz, 19, 18);
  interactables.push({
    id: 'fasum_boss_gate',
    label: 'Hadapi Bos Kartel Infrastruktur di Benteng Vastenburg',
    x: vx,
    z: vz,
    radius: 6.5,
    kind: 'fasum_boss_gate',
  });

  // D. Angkringan Hik Pak Karjo (x=8, z=-22)
  const angkringanPos = new THREE.Vector3(SOLO_LANDMARKS.angkringan.x, 0, SOLO_LANDMARKS.angkringan.z);
  const angkringan = assets.spawnProp('angkringan');
  angkringan.position.copy(angkringanPos);
  angkringan.rotation.y = Math.PI / 2;
  scene.add(angkringan);
  lanternAnchors.push({ x: 8.8, y: 2.25, z: -22, distance: 15, soreIntensity: 5.8, malamIntensity: 8.8, siangIntensity: 2.0 });
  addBoxCollider(8, -22, 1.9, 2.3, 2.3, 'Angkringan Pak Karjo');
  addSignBoard(scene, 'ANGKRINGAN PAK KARJO', 'Nasi Kucing, Sate Usus & Wedang Jahe', 8, 2.75, -22, 3.2, 0.95, '#174c7d', '#ffd470', Math.PI / 2);
  registerFootprint(8, -22, 6, 6);
  interactables.push({
    id: 'angkringan',
    label: 'Makan & Pulihkan Tenaga di Angkringan Pak Karjo',
    x: 10.2,
    z: -22,
    radius: 3.8,
    kind: 'angkringan',
  });

  // E. Pasar Gede Hardjonagoro (x=34, z=-56) + Sayap Buah Barat (x=2, z=-58)
  const pasarWorkPos = new THREE.Vector3(SOLO_LANDMARKS.pasarGedeWork.x, 0, SOLO_LANDMARKS.pasarGedeWork.z);
  const pasarStoneTex = createCourtyardTextures(5, 5);
  const pasarCourtyard = new THREE.Mesh(
    new THREE.BoxGeometry(14, 0.08, 16),
    new THREE.MeshStandardMaterial({
      map: pasarStoneTex.map,
      bumpMap: pasarStoneTex.bumpMap,
      bumpScale: 0.025,
      roughnessMap: pasarStoneTex.roughnessMap,
      roughness: 1.0,
    }),
  );
  pasarCourtyard.position.set(27, 0.04, -50);
  pasarCourtyard.receiveShadow = true;
  scene.add(pasarCourtyard);

  const pasarGedeEast = assets.spawnProp('pasar_gede');
  pasarGedeEast.position.set(36, 0, -64);
  pasarGedeEast.rotation.y = 0;
  scene.add(pasarGedeEast);
  addModelCollider(pasarGedeEast, 9.2, 'Pasar Gede Hardjonagoro', 0.35);
  addSignBoard(scene, 'PASAR GEDE HARDJONAGORO', 'Jl. Urip Sumohardjo · Sudiroprajan', 36, 5.65, -58.8, 5.8, 1.3, '#2b1e16', '#f4d35e', 0);
  registerFootprint(36, -64, 14, 12);

  const pasarGedeFruit = assets.spawnProp('pasar_gede');
  pasarGedeFruit.position.set(-2, 0, -64);
  pasarGedeFruit.scale.set(0.75, 0.85, 0.78);
  scene.add(pasarGedeFruit);
  addModelCollider(pasarGedeFruit, 7.8, 'Pasar Buah Barat', 0.35);
  registerFootprint(-2, -64, 11, 10);

  const crateMat = new THREE.MeshStandardMaterial({ color: 0x9b6b3e, roughness: 0.85 });
  for (const [cx, cz] of [[28.5, -50], [29.6, -49.2], [28.9, -47.8]]) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.95), crateMat);
    crate.position.set(cx, 0.48, cz);
    crate.castShadow = true;
    crate.receiveShadow = true;
    scene.add(crate);
  }
  addBoxCollider(29, -49, 2.2, 2.8, 1.1, 'Tumpukan Karung Pasar Gede');
  interactables.push({
    id: 'work_pasar',
    label: 'Kerja Angkut Karung Pasar Gede (+Rp 15.000)',
    x: 24,
    z: -47,
    radius: 4.2,
    kind: 'work',
  });

  // Lampion Imlek Sudiroprajan khas kawasan Pasar Gede (InstancedMesh)
  addChinatownLanterns(scene, lanternAnchors);

  // F. Gudang Kartel Sudiroprajan (x=64, z=-69)
  const dossierPos = new THREE.Vector3(SOLO_LANDMARKS.gudangDossier.x, 0, SOLO_LANDMARKS.gudangDossier.z);
  buildSoloRuko(scene, assets, colliders, 64, -70, 12, 11, 7.6, '#9098a0', '#3d4652', 'GUDANG KARTEL PROYEK', 'Jl. Urip Sumohardjo Timur', 0);
  registerFootprint(64, -70, 10, 10);

  const dossierMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.22, 0.48),
    new THREE.MeshStandardMaterial({ color: 0xf4c430, emissive: 0x996600, emissiveIntensity: 0.8, roughness: 0.28 }),
  );
  dossierMesh.name = 'dossier_prop';
  dossierMesh.position.set(dossierPos.x, 1.06, dossierPos.z);
  dossierMesh.castShadow = true;
  scene.add(dossierMesh);
  const dossierStand = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.9, 0.9), crateMat);
  dossierStand.position.set(dossierPos.x, 0.45, dossierPos.z);
  dossierStand.castShadow = true;
  scene.add(dossierStand);
  addBoxCollider(dossierPos.x, dossierPos.z, 1.05, 1.05, 0.95, 'Meja Dokumen Kartel');
  interactables.push({
    id: 'dossier',
    label: 'Ambil Dokumen Bukti Suap Proyek',
    x: dossierPos.x,
    z: dossierPos.z,
    radius: 3.4,
    kind: 'dossier',
  });

  // G. Pos Ronda RW 04 Kauman (x=-14, z=44)
  const posRondaPos = new THREE.Vector3(SOLO_LANDMARKS.posRonda.x, 0, SOLO_LANDMARKS.posRonda.z);
  lanternAnchors.push(buildPosRonda(scene, assets, colliders, posRondaPos.x, posRondaPos.z));
  registerFootprint(posRondaPos.x, posRondaPos.z, 7, 7);
  interactables.push({
    id: 'posronda',
    label: 'Pos Ronda RW 04 (Aman / Serahkan Bukti)',
    x: -11.5,
    z: 44,
    radius: 4.2,
    kind: 'posronda',
  });

  // H. Pura Mangkunegaran (x=-48, z=-14) & Jl. Diponegoro
  const mangkunegaran = assets.spawnProp('pendopo_solo', { roof: '#853820' });
  mangkunegaran.position.set(SOLO_LANDMARKS.puraMangkunegaran.x, 0, SOLO_LANDMARKS.puraMangkunegaran.z);
  mangkunegaran.scale.set(1.25, 1.15, 1.25);
  scene.add(mangkunegaran);
  addModelCollider(mangkunegaran, 9.8, 'Pura Mangkunegaran', 0.55);
  addSignBoard(scene, 'PURA MANGKUNEGARAN', 'Jl. Ronggowarsito · Keprabon', -48, 4.6, -4.8, 5.8, 1.35, '#193b2d', '#f4d35e', 0);
  registerFootprint(-48, -14, 14, 14);

  // I. Taman Sriwedari & Museum Radya Pustaka (x=-64, z=48)
  const sriwedari = assets.spawnProp('pendopo_solo');
  sriwedari.position.set(SOLO_LANDMARKS.tamanSriwedari.x, 0, SOLO_LANDMARKS.tamanSriwedari.z);
  scene.add(sriwedari);
  addModelCollider(sriwedari, 8.6, 'Museum Radya Pustaka & Taman Sriwedari', 0.55);
  addSignBoard(scene, 'TAMAN SRIWEDARI', 'Museum Radya Pustaka No. 275', -64, 4.3, 40.6, 5.8, 1.35, '#2b2416', '#f4d35e', Math.PI);
  registerFootprint(-64, 48, 14, 14);

  // J. Loji Gandrung (Rumah Dinas Wali Kota, Jl. Slamet Riyadi No. 261, x=-114, z=46)
  buildSoloRuko(scene, assets, colliders, -114, 48, 14, 11, 8.4, '#f2eee4', '#8e3920', 'LOJI GANDRUNG SOLO', 'Jl. Slamet Riyadi No. 261', Math.PI);
  registerFootprint(-114, 48, 11, 10);

  // K. Keraton Kasunanan Surakarta (x=18, z=112), Alun-Alun Utara (18, 62), Masjid Agung (-2, 62), Pasar Klewer (-6, 86)
  const keraton = assets.spawnProp('keraton_solo');
  keraton.position.set(SOLO_LANDMARKS.keratonSurakarta.x, 0, SOLO_LANDMARKS.keratonSurakarta.z);
  keraton.scale.set(1.25, 1.25, 1.25);
  scene.add(keraton);
  addModelCollider(keraton, 18, 'Keraton Kasunanan Surakarta', 0.45);
  addSignBoard(scene, 'KERATON SURAKARTA HADININGRAT', 'Kori Kamandungan & Alun-Alun Utara', 18, 6.2, 101.2, 7.6, 1.5, '#1b4f85', '#ffffff', Math.PI);
  registerFootprint(18, 112, 22, 14);

  // Alun-Alun Utara rumput terbuka + Waringin Kembar (Twin Banyan Trees)
  const alunLawn = new THREE.Mesh(
    new THREE.BoxGeometry(30, 0.08, 24),
    new THREE.MeshStandardMaterial({ color: 0x3b6930, roughness: 0.92 }),
  );
  alunLawn.position.set(18, 0.04, 62);
  alunLawn.receiveShadow = true;
  scene.add(alunLawn);
  for (const bx of [11, 25]) {
    const banyan = assets.spawnProp('pohon_solo');
    banyan.position.set(bx, 0, 62);
    banyan.scale.setScalar(1.55);
    scene.add(banyan);
    addBoxCollider(bx, 62, 1.8, 1.8, 7.5, 'Pohon Beringin Alun-Alun');
  }
  registerFootprint(18, 62, 18, 14);

  // Pasar Klewer (x=-8, z=90)
  const klewer = assets.spawnProp('pasar_gede', { clay: '#a63826', cream_wall: '#dfd2bc' });
  klewer.position.set(-8, 0, 92);
  klewer.scale.set(1.05, 0.92, 0.95);
  klewer.rotation.y = Math.PI;
  scene.add(klewer);
  addModelCollider(klewer, 8.6, 'Pasar Klewer Solo', 0.35);
  addSignBoard(scene, 'PASAR KLEWER', 'Sentra Batik Terbesar Solo', -8, 5.2, 86.4, 5.2, 1.25, '#5e1924', '#f4d35e', Math.PI);
  registerFootprint(-8, 92, 13, 10);

  // Masjid Agung Surakarta (-6, 62)
  const masjidAgung = assets.spawnProp('pendopo_solo', { roof: '#2d573a', walls: '#f0ece2' });
  masjidAgung.position.set(-6, 0, 62);
  masjidAgung.rotation.y = Math.PI / 2;
  scene.add(masjidAgung);
  addModelCollider(masjidAgung, 8.6, 'Masjid Agung Surakarta', 0.55);
  addSignBoard(scene, 'MASJID AGUNG SURAKARTA', 'Kauman · Alun-Alun Utara', 1.2, 4.1, 62, 4.8, 1.15, '#194a31', '#f4d35e', Math.PI / 2);
  registerFootprint(-6, 62, 11, 11);

  // L. Solo Utara: Stadion Manahan (-112, -114), Stasiun Solo Balapan (18, -116), Masjid Raya Sheikh Zayed (62, -114)
  buildStadionManahanFacade(scene, colliders, SOLO_LANDMARKS.stadionManahan.x, SOLO_LANDMARKS.stadionManahan.z);
  registerFootprint(-112, -114, 24, 18);

  const stasiun = assets.spawnProp('pasar_gede', { clay: '#943a24', cream_wall: '#f0eae0' });
  stasiun.position.set(18, 0, -116);
  stasiun.scale.set(1.5, 1.05, 1.0);
  scene.add(stasiun);
  addModelCollider(stasiun, 9.5, 'Stasiun Solo Balapan', 0.35);
  addSignBoard(scene, 'STASIUN SOLO BALAPAN', 'KAI · KRL Jogja–Solo · Bandara BIAS', 18, 5.8, -110.2, 7.2, 1.45, '#1a3966', '#f4d35e', 0);
  registerFootprint(18, -116, 18, 11);

  const zayed = assets.spawnProp('masjid_zayed');
  zayed.position.set(SOLO_LANDMARKS.masjidZayed.x, 0, SOLO_LANDMARKS.masjidZayed.z);
  zayed.scale.set(1.1, 1.1, 1.1);
  scene.add(zayed);
  addModelCollider(zayed, 19, 'Masjid Raya Sheikh Zayed Solo', 0.45);
  addSignBoard(scene, 'MASJID RAYA SHEIKH ZAYED', 'Jl. A. Yani · Gilingan, Solo', 62, 4.4, -101.8, 6.4, 1.35, '#194a31', '#f4d35e', 0);
  registerFootprint(62, -114, 18, 17);

  // === LOKASI MISI PASCA-BOS 1 ===

  // 1. Dapur SPPG MBG Kota Solo (Penumping Selatan, x=-66, z=96)
  const mbgPos = SOLO_LANDMARKS.dapurMbg;
  const dapurMbg = assets.spawnProp('dapur_mbg');
  dapurMbg.position.set(mbgPos.x, 0, mbgPos.z);
  dapurMbg.rotation.y = Math.PI;
  scene.add(dapurMbg);
  addModelCollider(dapurMbg, 6.2, 'Dapur SPPG MBG Penumping', 0.15);
  addSignBoard(scene, 'DAPUR SPPG MBG SOLO', 'Makan Bergizi Gratis · Penumping', mbgPos.x, 5.2, mbgPos.z - 6.0, 5.8, 1.3, '#174878', '#ffd470', Math.PI);
  registerFootprint(mbgPos.x, mbgPos.z, 14, 12);
  interactables.push({
    id: 'mbg_inspect',
    label: 'Audit & Bongkar Manifes Dana MBG Kota Solo',
    x: mbgPos.x,
    z: mbgPos.z - 9.2,
    radius: 4.5,
    kind: 'mbg_inspect',
  });

  // 2. Gedung Koperasi Desa Merah Putih (KDKMP Timur, x=112, z=54)
  const kopPos = SOLO_LANDMARKS.koperasiMerahPutih;
  const koperasi = assets.spawnProp('koperasi_merah_putih');
  koperasi.position.set(kopPos.x, 0, kopPos.z);
  koperasi.rotation.y = -Math.PI / 2;
  scene.add(koperasi);
  addModelCollider(koperasi, 7.2, 'Gedung Koperasi Merah Putih', 0.15);
  addSignBoard(scene, 'KOPERASI MERAH PUTIH', 'Proyek KDKMP Kota Surakarta', kopPos.x - 6.4, 5.1, kopPos.z, 6.2, 1.35, '#9e1919', '#ffffff', -Math.PI / 2);
  registerFootprint(kopPos.x, kopPos.z, 12, 14);
  interactables.push({
    id: 'kopdes_inspect',
    label: 'Periksa RAB & Beton Gedung Koperasi Merah Putih',
    x: kopPos.x - 9.5,
    z: kopPos.z,
    radius: 4.6,
    kind: 'kopdes_inspect',
  });

  // 3a. Fasilitas Umum 1: Puskesmas Penumping (x=-112, z=66)
  const pkmPos = SOLO_LANDMARKS.puskesmasPenumping;
  const puskesmas = assets.spawnProp('puskesmas_solo');
  puskesmas.position.set(pkmPos.x, 0, pkmPos.z);
  puskesmas.rotation.y = Math.PI / 2;
  scene.add(puskesmas);
  addModelCollider(puskesmas, 6.4, 'Puskesmas Penumping Solo', 0.15);
  addSignBoard(scene, 'PUSKESMAS PENUMPING', 'Layanan Kesehatan Rakyat Laweyan', pkmPos.x + 5.6, 4.9, pkmPos.z, 5.6, 1.25, '#176644', '#ffffff', Math.PI / 2);
  registerFootprint(pkmPos.x, pkmPos.z, 11, 12);
  interactables.push({
    id: 'fasum_puskesmas',
    label: 'Audit Pengadaan Alat & Obat Puskesmas Penumping',
    x: pkmPos.x + 8.5,
    z: pkmPos.z,
    radius: 4.6,
    kind: 'fasum_puskesmas',
  });

  // 3b. Fasilitas Umum 2: Jembatan & Tanggul Kali Pepe (-34, -26)
  const tanggulPos = SOLO_LANDMARKS.tanggulKaliPepe;
  const fasumTanggulPatch = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 0.9, 1.1),
    new THREE.MeshStandardMaterial({ color: 0xb83929, roughness: 0.72 }),
  );
  fasumTanggulPatch.position.set(tanggulPos.x - 4.4, 0.45, -29.2);
  scene.add(fasumTanggulPatch);
  addSignBoard(scene, 'PROYEK TANGGUL KALI PEPE', 'Pagar Jembatan & Pintu Air Rusak', tanggulPos.x - 6.8, 3.0, -28.0, 4.6, 1.1, '#5e2318', '#ffd470', 0);
  interactables.push({
    id: 'fasum_tanggul',
    label: 'Periksa Besi Jembatan & Pintu Air Kali Pepe',
    x: tanggulPos.x,
    z: tanggulPos.z,
    radius: 4.6,
    kind: 'fasum_tanggul',
  });

  // 3c. Fasilitas Umum 3: Taman & PJU Jl. Adi Sucipto / Manahan (-64, -72)
  const pjuPos = SOLO_LANDMARKS.tamanPjuManahan;
  const pjuFixBulbMat = new THREE.MeshStandardMaterial({
    color: 0xffdf99,
    emissive: 0xffaa22,
    emissiveIntensity: 0.15,
    roughness: 0.25,
  });
  const pjuStand = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 1.2), new THREE.MeshStandardMaterial({ color: 0x3b424d, metalness: 0.55 }));
  pjuStand.position.set(pjuPos.x, 0.7, pjuPos.z);
  scene.add(pjuStand);
  const pjuPole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 5.5, 8), new THREE.MeshStandardMaterial({ color: 0x2e343d, metalness: 0.6 }));
  pjuPole.position.set(pjuPos.x, 2.75, pjuPos.z - 1.2);
  scene.add(pjuPole);
  const pjuBulb = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), pjuFixBulbMat);
  pjuBulb.position.set(pjuPos.x, 5.6, pjuPos.z - 1.2);
  scene.add(pjuBulb);
  addBoxCollider(pjuPos.x, pjuPos.z, 2.5, 2.4, 5.6, 'Gardu PJU & Taman Manahan');
  addSignBoard(scene, 'TAMAN & PJU MANAHAN', 'Tiang Lampu Jalan Tanpa Kabel', pjuPos.x, 3.0, pjuPos.z + 0.75, 4.6, 1.1, '#263447', '#ffd470', Math.PI);
  registerFootprint(pjuPos.x, pjuPos.z, 7, 7);
  interactables.push({
    id: 'fasum_pju',
    label: 'Bongkar Korupsi Tiang PJU & Taman Manahan',
    x: pjuPos.x,
    z: pjuPos.z + 4.0,
    radius: 4.5,
    kind: 'fasum_pju',
  });

  // Gerbang Barat Solo -> Jakarta (Jl. Slamet Riyadi Barat x = -134, z = 26)
  const jakartaGatePos = new THREE.Vector3(SOLO_LANDMARKS.jakartaGate.x, 0, SOLO_LANDMARKS.jakartaGate.z);
  const jakartaGate = assets.spawnProp('gapura_solo');
  jakartaGate.position.set(-134, 0, 26);
  jakartaGate.rotation.y = Math.PI / 2;
  scene.add(jakartaGate);
  addBoxCollider(-134, 21.1, 1.8, 1.8, 7.6, 'Gerbang Jakarta Utara');
  addBoxCollider(-134, 30.9, 1.8, 1.8, 7.6, 'Gerbang Jakarta Selatan');
  addSignBoard(scene, 'KELUAR KOTA SOLO', 'Tol Trans-Jawa Menuju Jakarta', -133.2, 5.1, 26, 5.8, 1.35, '#8c1d18', '#ffffff', Math.PI / 2);

  const jakartaBarrierBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.28, 10.6),
    new THREE.MeshStandardMaterial({ color: 0xd93025, roughness: 0.45 }),
  );
  jakartaBarrierBar.position.set(-134, 1.15, 26);
  jakartaBarrierBar.castShadow = true;
  scene.add(jakartaBarrierBar);
  const jakartaGateCollider = addBoxCollider(-134, 26, 1.2, 10.6, 2.2, 'Portal Blokade Rute Jakarta');
  interactables.push({
    id: 'jakarta_gate',
    label: 'Lanjutkan Perjalanan Menuju Jakarta',
    x: -130.5,
    z: 26,
    radius: 5.0,
    kind: 'jakarta_gate',
  });

  // === KORIDOR GATSU / NGARSOPURO RUKOS & RUMAH WARGA KAMPUNG SOLO ===
  const rukoSpecs: Array<[number, number, number, number, number, string, string, string, string, number]> = [
    // Koridor Gatot Subroto (Gatsu) Mural & UMKM (x = -46 & x = -22, z = 44..66)
    [-46, 50, 9.5, 11.5, 7.8, '#e36f4c', '#29486b', 'KORIDOR GATSU', 'Mural & Seni Jalanan Solo', Math.PI / 2],
    [-46, 63, 9.5, 11.5, 8.2, '#4ea381', '#8c3222', 'BATIK KAUMAN', 'UMKM & Galeri Tenun', Math.PI / 2],
    [-22, 56, 9.5, 11.5, 7.6, '#d9b54a', '#59331f', 'PASAR TRIWINDU', 'Barang Antik & Kerajinan', -Math.PI / 2],
    // Jl. Slamet Riyadi Tengah & Timur Ruko Komersial
    [-58, 12, 11, 10, 8.6, '#e5d8c2', '#8f3f25', 'RUKO SLAMET RIYADI', 'Pertokoan & Bank Daerah', 0],
    [40, -24, 11, 10, 8.4, '#d9cfb8', '#2f5e4d', 'PERKANTORAN SUDIRMAN', 'Kantor & Arsip Kota', Math.PI],
    [76, 12, 11, 12, 8.2, '#dfcca8', '#7a3320', 'PGS & BTC SOLO', 'Pusat Grosir Tekstil', Math.PI / 2],
    [76, -20, 11, 12, 7.6, '#cfd5dc', '#3c4a5e', 'GUDANG LOGISTIK TIMUR', 'Sudiroprajan Hilir', Math.PI / 2],
    [-76, -24, 11, 10, 7.4, '#e0d3bd', '#7f3b23', 'KAMPUNG KEPRABON', 'Kuliner & Homestay Solo', 0],
  ];

  for (const [x, z, w, d, h, wall, roof, title, sub, rotY] of rukoSpecs) {
    buildSoloRuko(scene, assets, colliders, x, z, w, d, h, wall, roof, title, sub, rotY);
    registerFootprint(x, z, Math.max(w, d) * 0.65, Math.max(w, d) * 0.65);
  }

  // Perumahan Warga Khas Kota Solo (Rumah Limasan / Kampung di setiap blok kelurahan)
  addSoloKampungHouses(scene, assets, colliders, occupiedFootprints);

  // Pickups Senjata Nusantara 3D di lokasi ikonik Solo
  const weaponPickupDefs: Array<{ id: string; weaponId: WeaponId; label: string; x: number; z: number; prop: 'senjata_pentungan' | 'senjata_bambu' | 'senjata_linggis' | 'senjata_ketapel' }> = [
    { id: 'wp_pentungan', weaponId: 'pentungan', label: 'Ambil Senjata: Pentungan Kayu Ronda', x: -9.5, z: 42.5, prop: 'senjata_pentungan' },
    { id: 'wp_bambu', weaponId: 'bambu_runcing', label: 'Ambil Senjata: Bambu Runcing Rakyat', x: 10, z: 36, prop: 'senjata_bambu' },
    { id: 'wp_ketapel', weaponId: 'ketapel', label: 'Ambil Senjata: Ketapel Kelereng Taktis', x: -55, z: 39.5, prop: 'senjata_ketapel' },
    { id: 'wp_linggis', weaponId: 'linggis', label: 'Ambil Senjata: Linggis Baja Proyek', x: 52, z: -59, prop: 'senjata_linggis' },
  ];
  for (const wp of weaponPickupDefs) {
    const mesh = assets.spawnProp(wp.prop);
    mesh.position.set(wp.x, 1.0, wp.z);
    mesh.scale.setScalar(1.35);
    scene.add(mesh);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 0.9, 20),
      new THREE.MeshBasicMaterial({ color: 0xffe066, side: THREE.DoubleSide, transparent: true, opacity: 0.78 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(wp.x, 0.08, wp.z);
    scene.add(ring);

    weaponPickups.push({ id: wp.id, weaponId: wp.weaponId, x: wp.x, z: wp.z, mesh, ring, collected: false });
    interactables.push({
      id: wp.id,
      label: wp.label,
      x: wp.x,
      z: wp.z,
      radius: 2.6,
      kind: 'weapon_pickup',
      weaponId: wp.weaponId,
    });
  }

  // Batara Kresna Railbus melaju di rel selatan Jl. Slamet Riyadi (z = 32.8)
  const bataraKresnaMesh = assets.spawnProp('batara_kresna');
  bataraKresnaMesh.position.set(-45, 0.04, 32.8);
  scene.add(bataraKresnaMesh);

  // Cadangkan footprint PKL, tambal ban, & tembok mural sebelum pohon Trembesi ditempatkan
  registerFootprint(31.5, 41.4, 4.5, 3.8);
  registerFootprint(28.8, -22.5, 4.0, 3.5);
  registerFootprint(-18.5, 14.2, 4.0, 3.5);
  registerFootprint(8.0, 8.2, 3.6, 4.2);

  // Pohon Trembesi & Lampu PJU InstancedMesh seluruh ruas jalan utama Kota Solo
  const { streetBulbMat, lampPositionsZ } = addSoloStreetLampsAndTrees(scene, assets, colliders, occupiedFootprints);
  addParkedCityVehicles(scene, assets, colliders);
  addSoloStreetClutter(scene, colliders);
  addSoloZebraCrossings(scene);
  addSoloBrickAndGraffiti(scene, colliders);
  addSoloWarungAndSpanduk(scene, colliders);

  // Pagar Batas Keliling Kota
  addBoxCollider(0, -142, 304, 4, 5, 'Batas Utara Solo');
  addBoxCollider(0, 142, 304, 4, 5, 'Batas Selatan Solo');
  addBoxCollider(-147, 0, 4, 290, 5, 'Batas Barat Solo');
  addBoxCollider(147, 0, 4, 290, 5, 'Batas Timur Solo');

  // Beacon Tujuan Misi Aktif
  const beaconRing = new THREE.Mesh(
    new THREE.RingGeometry(1.6, 2.3, 28),
    new THREE.MeshBasicMaterial({ color: 0xf4cf58, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }),
  );
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.set(pasarWorkPos.x, 0.16, pasarWorkPos.z);
  scene.add(beaconRing);

  const beaconBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 1.5, 14, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xf4cf58,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  beaconBeam.position.set(pasarWorkPos.x, 7.0, pasarWorkPos.z);
  scene.add(beaconBeam);

  return {
    colliders,
    interactables,
    weaponPickups,
    jakartaBarrierBar,
    jakartaGateCollider,
    beaconRing,
    beaconBeam,
    bataraKresnaMesh,
    riverWaterTex,
    pjuFixBulbMat,
    fasumTanggulPatch,
    angkringanPos,
    pasarWorkPos,
    dossierPos,
    posRondaPos,
    balaiKotaPos,
    jakartaGatePos,
    atmosphereRefs: {
      skyUniforms: sky.uniforms,
      streetBulbMat,
      windowMaterials: assets.getBuildingWindowMaterials(),
      lanternAnchors,
      lampPositionsZ,
    },
  };
}

function addKaliPepeRiver(scene: THREE.Scene, colliders: ColliderBox[]): THREE.CanvasTexture {
  const riverPair = createRiverWaterTextures();
  const waterMat = new THREE.MeshStandardMaterial({
    map: riverPair.map,
    bumpMap: riverPair.bumpMap,
    bumpScale: 0.04,
    roughness: 0.14,
    metalness: 0.35,
    envMapIntensity: 1.5,
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(312, KALI_PEPE_HALF_W * 2), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, -0.22, KALI_PEPE_Z);
  water.receiveShadow = true;
  scene.add(water);

  // Talud beton tepi sungai + pagar pengaman jembatan di sela 4 jembatan
  const taludMat = new THREE.MeshStandardMaterial({ color: 0x73777c, roughness: 0.9 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xc93b2e, roughness: 0.65 });
  const spans: Array<[number, number]> = [
    [-146, -98],
    [-86, -40],
    [-28, 11],
    [25, 86],
    [98, 146],
  ];
  for (const [x0, x1] of spans) {
    const w = x1 - x0;
    const cx = (x0 + x1) * 0.5;
    for (const zEdge of [KALI_PEPE_Z - KALI_PEPE_HALF_W - 0.35, KALI_PEPE_Z + KALI_PEPE_HALF_W + 0.35]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 0.72, 0.65), taludMat);
      wall.position.set(cx, 0.18, zEdge);
      wall.receiveShadow = true;
      scene.add(wall);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, 0.2), railMat);
      rail.position.set(cx, 0.62, zEdge);
      scene.add(rail);
    }
    // Collider agar tidak jatuh ke kanal di luar 4 jembatan
    colliders.push({
      minX: x0,
      maxX: x1,
      minZ: KALI_PEPE_Z - KALI_PEPE_HALF_W - 0.5,
      maxZ: KALI_PEPE_Z + KALI_PEPE_HALF_W + 0.5,
      height: 0.9,
      label: 'Tanggul & Aliran Kali Pepe',
    });
  }

  // 4 Jembatan Aspal & Trotoar Penyeberangan Kali Pepe (rata mulus dengan elevasi jalan y=0.028)
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x2e3138, roughness: 0.86 });
  const sideMat = new THREE.MeshStandardMaterial({ color: 0xd8cfc0, roughness: 0.78 });
  for (const bx of SOLO_BRIDGES_X) {
    const bw = bx === 18 ? 14.2 : 11.8;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.24, KALI_PEPE_HALF_W * 2 + 2.0), deckMat);
    deck.position.set(bx, -0.092, KALI_PEPE_Z);
    deck.receiveShadow = true;
    scene.add(deck);
    for (const sx of [bx - bw * 0.5 - 0.3, bx + bw * 0.5 + 0.3]) {
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.85, KALI_PEPE_HALF_W * 2 + 2.0), sideMat);
      parapet.position.set(sx, 0.42, KALI_PEPE_Z);
      parapet.castShadow = true;
      scene.add(parapet);
      colliders.push({ minX: sx - 0.3, maxX: sx + 0.3, minZ: KALI_PEPE_Z - 5.6, maxZ: KALI_PEPE_Z + 5.6, height: 0.95, label: 'Pagar Jembatan Kali Pepe' });
    }
  }

  return riverPair.map;
}

function createIntersectionAsphaltTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#2d3036';
  ctx.fillRect(0, 0, 256, 256);

  // Variasi tambalan & tekstur agregat aspal simpang tanpa garis kuning tengah
  let seed = 7331;
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(20, 22, 26, 0.32)' : 'rgba(58, 62, 70, 0.25)';
    ctx.fillRect(rand() * 190, rand() * 190, 28 + rand() * 52, 22 + rand() * 48);
  }
  for (let i = 0; i < 1600; i++) {
    const shade = 34 + Math.floor(rand() * 24);
    ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 5})`;
    ctx.fillRect(rand() * 255, rand() * 255, 2, 2);
  }
  ctx.strokeStyle = 'rgba(18, 20, 24, 0.45)';
  ctx.lineWidth = 1.4;
  for (let c = 0; c < 4; c++) {
    ctx.beginPath();
    let cx = rand() * 256;
    let cy = rand() * 256;
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (rand() - 0.5) * 44;
      cy += (rand() - 0.5) * 44;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addSoloRoadNetwork(scene: THREE.Scene): void {
  const baseAsphalt = createAsphaltTextures(1, 1);
  const roadMat = new THREE.MeshStandardMaterial({
    map: baseAsphalt.map,
    bumpMap: baseAsphalt.bumpMap,
    bumpScale: 0.025,
    roughnessMap: baseAsphalt.roughnessMap,
    roughness: 1.0,
    envMapIntensity: 1.15,
  });

  const plainAsphaltTex = createIntersectionAsphaltTexture();
  const intersectionMat = new THREE.MeshStandardMaterial({
    map: plainAsphaltTex,
    roughness: 0.9,
    envMapIntensity: 1.12,
  });

  // 1. Segmen jalan lurus (berhenti persis di batas setiap perempatan & Bundaran Gladag -> nol tabrakan aspal)
  for (const r of SOLO_ROADS) {
    const segments = getRoadSegments(r);
    for (const seg of segments) {
      const len = seg.end - seg.start;
      const mid = (seg.start + seg.end) * 0.5;
      const geo = new THREE.PlaneGeometry(r.width, len);
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      const repeatV = Math.max(0.5, len / 7.5);
      for (let i = 0; i < uv.count; i++) {
        uv.setY(i, uv.getY(i) * repeatV);
      }
      uv.needsUpdate = true;

      const mesh = new THREE.Mesh(geo, roadMat);
      mesh.rotation.x = -Math.PI / 2;
      if (r.axis === 'z') {
        mesh.position.set(r.coord, 0.028, mid);
      } else {
        mesh.rotation.z = Math.PI / 2;
        mesh.position.set(mid, 0.028, r.coord);
      }
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }

  // 2. Persimpangan rata aspal mulus + sudut trotoar/kanstin membulat
  const curbCornerMat = new THREE.MeshStandardMaterial({ color: 0xb9b2a5, roughness: 0.88 });
  const roadLaneMarkMat = new THREE.MeshBasicMaterial({ color: 0xe6e0d2 });
  for (const j of SOLO_JUNCTIONS) {
    if (j.isRoundabout) continue;
    const pad = new THREE.Mesh(
      new THREE.PlaneGeometry(j.nsWidth + 0.16, j.ewWidth + 0.16),
      intersectionMat,
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(j.x, 0.030, j.z);
    pad.receiveShadow = true;
    scene.add(pad);

    // 4 sudut kanstin tumpul di tiap pojok simpang
    const hx = j.nsWidth * 0.5 + 0.55;
    const hz = j.ewWidth * 0.5 + 0.55;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const curb = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.1, 8), curbCornerMat);
      curb.position.set(j.x + sx * hx, 0.05, j.z + sz * hz);
      curb.receiveShadow = true;
      scene.add(curb);
    }
  }

  // 3. Bundaran Gladag: cincin aspal mulus + marka bundaran + pulau batu Monumen Slamet Riyadi
  const gladagRing = new THREE.Mesh(
    new THREE.RingGeometry(GLADAG_CENTER.innerR - 0.1, GLADAG_CENTER.outerR + 0.15, 36),
    intersectionMat,
  );
  gladagRing.rotation.x = -Math.PI / 2;
  gladagRing.position.set(GLADAG_CENTER.x, 0.031, GLADAG_CENTER.z);
  gladagRing.receiveShadow = true;
  scene.add(gladagRing);

  const gladagLane = new THREE.Mesh(new THREE.RingGeometry(8.1, 8.28, 36), roadLaneMarkMat);
  gladagLane.rotation.x = -Math.PI / 2;
  gladagLane.position.set(GLADAG_CENTER.x, 0.033, GLADAG_CENTER.z);
  scene.add(gladagLane);

  const gladagIsland = new THREE.Mesh(
    new THREE.CylinderGeometry(GLADAG_CENTER.innerR, GLADAG_CENTER.innerR + 0.2, 0.22, 24),
    curbCornerMat,
  );
  gladagIsland.position.set(GLADAG_CENTER.x, 0.11, GLADAG_CENTER.z);
  gladagIsland.receiveShadow = true;
  scene.add(gladagIsland);
}

function addBataraKresnaAndCitywalk(scene: THREE.Scene, colliders: ColliderBox[]): void {
  // Rel Batara Kresna di tepi selatan Jl. Slamet Riyadi (z = 32.8): rata aspal saat melintasi jalan N-S!
  const railMat = new THREE.MeshStandardMaterial({ color: 0x7a8088, metalness: 0.85, roughness: 0.34 });
  for (const rz of [32.3, 33.3]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(276, 0.045, 0.08), railMat);
    rail.position.set(-3, 0.038, rz);
    scene.add(rail);
  }

  const nsCrossings = SOLO_ROADS.filter((r) => r.axis === 'z');
  const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x4f3a27, roughness: 0.92 });
  const sleeperGeo = new THREE.BoxGeometry(0.24, 0.04, 1.55);
  const sleeperXs: number[] = [];
  for (let x = -140; x <= 134; x += 1.2) {
    const inRoad = nsCrossings.some((r) => {
      const half = r.id === 'sudirman' ? GLADAG_CENTER.outerR : r.width * 0.5 + 0.5;
      return Math.abs(x - r.coord) < half;
    });
    if (!inRoad) sleeperXs.push(x);
  }
  const sleepers = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperXs.length);
  const dummy = new THREE.Object3D();
  sleeperXs.forEach((sx, idx) => {
    dummy.position.set(sx, 0.02, 32.8);
    dummy.updateMatrix();
    sleepers.setMatrixAt(idx, dummy.matrix);
  });
  scene.add(sleepers);

  // Pelat perlintasan sebidang rata aspal di perempatan rel
  const crossingPadMat = new THREE.MeshStandardMaterial({ color: 0x3b3f47, roughness: 0.88 });
  for (const r of nsCrossings) {
    if (r.id === 'sudirman') continue;
    const pad = new THREE.Mesh(new THREE.BoxGeometry(r.width + 0.1, 0.034, 2.0), crossingPadMat);
    pad.position.set(r.coord, 0.02, 32.8);
    pad.receiveShadow = true;
    scene.add(pad);
  }

  // Trotoar tersegmen bersih (Solo Citywalk + Trotoar Utara + Trotoar Jl. Jend. Sudirman)
  const walkTex = createSidewalkTextures();
  const walkMat = new THREE.MeshStandardMaterial({
    map: walkTex.map,
    bumpMap: walkTex.bumpMap,
    bumpScale: 0.022,
    roughnessMap: walkTex.roughnessMap,
    roughness: 0.94,
  });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xbcb5a8, roughness: 0.88 });

  for (const seg of SOLO_SIDEWALK_SEGMENTS) {
    const bw = seg.axis === 'x' ? seg.length : seg.width;
    const bd = seg.axis === 'x' ? seg.width : seg.length;

    const curbBase = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.14, 0.09, bd + 0.14), curbMat);
    curbBase.position.set(seg.x, 0.045, seg.z);
    curbBase.receiveShadow = true;
    scene.add(curbBase);

    const tileGeo = new THREE.BoxGeometry(bw, 0.1, bd);
    const uv = tileGeo.getAttribute('uv') as THREE.BufferAttribute;
    const norm = tileGeo.getAttribute('normal') as THREE.BufferAttribute;
    const pos = tileGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(norm.getY(i)) > 0.5) {
        uv.setXY(i, (pos.getX(i) + bw * 0.5) / 2.2, (pos.getZ(i) + bd * 0.5) / 2.2);
      }
    }
    uv.needsUpdate = true;

    const slab = new THREE.Mesh(tileGeo, walkMat);
    slab.position.set(seg.x, 0.055, seg.z);
    slab.receiveShadow = true;
    scene.add(slab);
  }

  // Patok pendek pembatas Citywalk di dalam segmen valid saja
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0x26292e, metalness: 0.55, roughness: 0.45 });
  const bolGeo = new THREE.CylinderGeometry(0.12, 0.14, 0.72, 8);
  const bxList: number[] = [];
  for (let bx = -128; bx <= 122; bx += 14) {
    const inSeg = SOLO_SIDEWALK_SEGMENTS.some(
      (s) => s.id.startsWith('citywalk_') && bx > s.x - s.length * 0.5 + 1.5 && bx < s.x + s.length * 0.5 - 1.5,
    );
    if (inSeg) bxList.push(bx);
  }
  const bolInst = new THREE.InstancedMesh(bolGeo, bollardMat, bxList.length);
  bxList.forEach((bx, idx) => {
    dummy.position.set(bx, 0.36, 34.4);
    dummy.updateMatrix();
    bolInst.setMatrixAt(idx, dummy.matrix);
    colliders.push({ minX: bx - 0.18, maxX: bx + 0.18, minZ: 34.22, maxZ: 34.58, height: 0.72, label: 'Patok Citywalk' });
  });
  scene.add(bolInst);
}

function addChinatownLanterns(scene: THREE.Scene, lanternAnchors: LocalLightAnchor[]): void {
  const redGeo = new THREE.SphereGeometry(0.32, 10, 8);
  const redMat = new THREE.MeshStandardMaterial({
    color: 0xff3b2f,
    emissive: 0xff2b1f,
    emissiveIntensity: 1.6,
    roughness: 0.35,
  });
  const coords: Array<[number, number]> = [
    [22, -40], [28, -40], [34, -40], [40, -40], [46, -40],
    [14, -46], [22, -46], [28, -56], [42, -56],
  ];
  const inst = new THREE.InstancedMesh(redGeo, redMat, coords.length);
  const dummy = new THREE.Object3D();
  coords.forEach(([lx, lz], idx) => {
    dummy.position.set(lx, 4.4, lz);
    dummy.scale.set(1, 1.25, 1);
    dummy.updateMatrix();
    inst.setMatrixAt(idx, dummy.matrix);
  });
  scene.add(inst);
  lanternAnchors.push({ x: 30, y: 4.5, z: -50, distance: 20, soreIntensity: 4.8, malamIntensity: 8.5, siangIntensity: 1.0 });
}

function buildStadionManahanFacade(
  scene: THREE.Scene,
  colliders: ColliderBox[],
  x: number,
  z: number,
): void {
  const bowlMat = new THREE.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.65 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x204b8c, roughness: 0.45, metalness: 0.25 });
  const turfMat = new THREE.MeshStandardMaterial({ color: 0x2f7d3a, roughness: 0.9 });

  const outer = new THREE.Mesh(new THREE.CylinderGeometry(20, 21.5, 7.2, 24, 1, true), bowlMat);
  outer.position.set(x, 3.6, z);
  outer.castShadow = true;
  outer.receiveShadow = true;
  scene.add(outer);

  const canopy = new THREE.Mesh(new THREE.RingGeometry(12.5, 22.0, 24), roofMat);
  canopy.rotation.x = -Math.PI / 2;
  canopy.position.set(x, 7.3, z);
  scene.add(canopy);

  const turf = new THREE.Mesh(new THREE.CircleGeometry(18.5, 24), turfMat);
  turf.rotation.x = -Math.PI / 2;
  turf.position.set(x, 0.06, z);
  scene.add(turf);

  colliders.push({
    minX: x - 21.3,
    maxX: x + 21.3,
    minZ: z - 21.3,
    maxZ: z + 21.3,
    height: 7.5,
    label: 'Stadion Manahan Surakarta',
  });
  addSignBoard(scene, 'STADION MANAHAN', 'Jl. Adi Sucipto · Banjarsari', x, 5.2, z + 21.8, 7.4, 1.5, '#193b66', '#f4d35e', Math.PI);
}

function addSoloKampungHouses(
  scene: THREE.Scene,
  assets: AssetLoader,
  colliders: ColliderBox[],
  occupied: Array<{ x: number; z: number; rx: number; rz: number }>,
): void {
  const houseColors = ['#e8decb', '#d9ceb8', '#dce3e0', '#ead8c5', '#d5c6ae'];
  const roofColors = ['#9f4024', '#85331d', '#75412b', '#a8492b'];

  const houseLots: Array<[number, number, number]> = [
    // Kampung Penumping & Laweyan Barat
    [-112, 12, 0], [-126, 12, 0], [-110, 96, Math.PI], [-126, 96, Math.PI], [-82, 96, Math.PI],
    [-124, -64, 0], [-108, -64, 0], [-74, -64, 0],
    // Kampung Keprabon & Timuran (Utara Slamet Riyadi)
    [-58, 0, Math.PI / 2], [-72, 0, Math.PI / 2], [-58, -68, 0], [-44, -68, 0],
    // Kampung Kauman & Baluwarti (Selatan Slamet Riyadi sekitar Alun-Alun)
    [-16, 62, -Math.PI / 2], [-18, 108, -Math.PI / 2], [44, 62, Math.PI / 2], [44, 88, Math.PI / 2], [44, 110, Math.PI / 2],
    // Kampung Kestalan & Gilingan Utara
    [4, -84, 0], [34, -84, 0], [48, -116, 0], [-16, -114, 0], [-46, -114, 0],
    // Sudiroprajan & Pasar Kliwon Timur
    [72, 96, Math.PI], [112, 96, Math.PI], [116, 12, -Math.PI / 2], [116, -12, -Math.PI / 2],
    [116, -68, 0], [116, -114, 0], [112, 34, -Math.PI / 2],
    [-76, 62, Math.PI], [-112, -16, 0],
  ];

  houseLots.forEach(([hx, hz, rotY], idx) => {
    if (isPointOnRoadOrCanal(hx, hz, 3.2)) return;
    if (occupied.some((o) => Math.abs(hx - o.x) < o.rx + 4.5 && Math.abs(hz - o.z) < o.rz + 4.5)) return;

    const house = assets.spawnProp(
      'rumah_jawa',
      {
        walls: houseColors[idx % houseColors.length],
        roof: roofColors[idx % roofColors.length],
      },
      false,
    );
    house.position.set(hx, 0, hz);
    house.rotation.y = rotY;
    house.updateMatrixWorld(true);
    house.traverse((obj) => { obj.matrixAutoUpdate = false; });
    scene.add(house);

    const hBox = new THREE.Box3().setFromObject(house);
    colliders.push({
      minX: hBox.min.x + 0.35,
      maxX: hBox.max.x - 0.35,
      minZ: hBox.min.z + 0.35,
      maxZ: hBox.max.z - 0.35,
      height: 5.3,
      label: 'Rumah Warga Solo',
    });
    occupied.push({ x: hx, z: hz, rx: 4.5, rz: 4.5 });
  });
}

function buildSoloRuko(
  scene: THREE.Scene,
  assets: AssetLoader,
  colliders: ColliderBox[],
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  wallColor: string,
  roofColor: string,
  signTitle: string,
  signSub: string,
  rotY = Math.PI / 2,
): void {
  const ruko = assets.spawnProp('ruko_solo', {
    stucco: wallColor,
    clay: roofColor,
    canvas: roofColor,
  });
  ruko.position.set(x, 0, z);
  ruko.rotation.y = rotY;
  ruko.scale.set(d / 11.2, h / 8.8, w / 9.6);
  ruko.updateMatrixWorld(true);
  scene.add(ruko);

  const fwdX = Math.sin(rotY);
  const fwdZ = Math.cos(rotY);
  const rBox = new THREE.Box3().setFromObject(ruko);
  const halfExtentX = (rBox.max.x - rBox.min.x) * 0.5;
  const halfExtentZ = (rBox.max.z - rBox.min.z) * 0.5;

  addSignBoard(
    scene,
    signTitle,
    signSub,
    x + fwdX * (halfExtentX + 0.18),
    Math.min(3.6, h * 0.45),
    z + fwdZ * (halfExtentZ + 0.18),
    Math.min(d * 0.72, 5.4),
    1.25,
    '#1f2833',
    '#f4d35e',
    rotY,
  );

  colliders.push({
    minX: rBox.min.x + 0.15,
    maxX: rBox.max.x - 0.15,
    minZ: rBox.min.z + 0.15,
    maxZ: rBox.max.z - 0.15,
    height: h,
    label: signTitle,
  });
}

function buildPosRonda(
  scene: THREE.Scene,
  assets: AssetLoader,
  colliders: ColliderBox[],
  x: number,
  z: number,
): LocalLightAnchor {
  const pos = assets.spawnProp('pos_ronda');
  pos.position.set(x, 0, z);
  pos.rotation.y = Math.PI / 2;
  scene.add(pos);

  const lanternBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xffe49e, emissive: 0xffb552, emissiveIntensity: 2.2 }),
  );
  lanternBulb.position.set(x + 1.4, 2.45, z);
  scene.add(lanternBulb);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, 5.4, 8),
    new THREE.MeshStandardMaterial({ color: 0xdddddd }),
  );
  pole.position.set(x + 2.8, 2.7, z - 2.3);
  scene.add(pole);
  const redFlag = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 0.05), new THREE.MeshStandardMaterial({ color: 0xd92525 }));
  redFlag.position.set(x + 3.55, 5.1, z - 2.3);
  scene.add(redFlag);
  const whiteFlag = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 0.05), new THREE.MeshStandardMaterial({ color: 0xf7f5f0 }));
  whiteFlag.position.set(x + 3.55, 4.65, z - 2.3);
  scene.add(whiteFlag);

  addSignBoard(scene, 'POS RONDA RW 04', 'Kauman · Zona Aman Warga', x + 2.08, 2.68, z, 3.4, 0.85, '#8c1d18', '#ffffff', Math.PI / 2);

  colliders.push({
    minX: x - 2.3,
    maxX: x + 2.3,
    minZ: z - 2.3,
    maxZ: z + 2.3,
    height: 4.3,
    label: 'Pos Ronda RW 04',
  });

  return { x: x + 1.4, y: 2.45, z, distance: 15, soreIntensity: 5.2, malamIntensity: 8.4, siangIntensity: 2.0 };
}

function addSignBoard(
  scene: THREE.Scene,
  title: string,
  subtitle: string,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  bgColor: string,
  accent: string,
  rotY = 0,
): void {
  const tex = createSignTexture(title, subtitle, bgColor, accent);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.14), mat);
  board.position.set(x, y, z);
  board.rotation.y = rotY;
  scene.add(board);
}

function addSoloStreetLampsAndTrees(
  scene: THREE.Scene,
  assets: AssetLoader,
  colliders: ColliderBox[],
  occupied: Array<{ x: number; z: number; rx: number; rz: number }>,
): { streetBulbMat: THREE.MeshStandardMaterial; lampPositionsZ: number[] } {
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3e44, metalness: 0.55, roughness: 0.42, envMapIntensity: 1.25 });
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffe6a3, emissive: 0xffc857, emissiveIntensity: 1.6, roughness: 0.25 });

  // Trembesi trees along Solo Citywalk & boulevards (avoiding roads/canals/footprints)
  const treeCandidates: Array<[number, number]> = [
    [-124, 39.2], [-100, 39.2], [-78, 39.2], [-52, 39.2], [-22, 39.2], [4, 39.2], [32, 39.2], [58, 39.2], [80, 39.2], [110, 39.2],
    [-108, 16], [-72, 16], [-48, 16], [4, 16], [56, 16], [76, 16],
    [9, -4], [27, -26], [27, -44], [9, -74], [27, -74], [-25, -4], [-25, -74], [-44, 39], [-80, 70], [44, 42],
  ];
  treeCandidates.forEach(([tx, tz], idx) => {
    if (isPointOnRoadOrCanal(tx, tz, 1.8)) return;
    if (occupied.some((o) => Math.abs(tx - o.x) < o.rx + 1.2 && Math.abs(tz - o.z) < o.rz + 1.2)) return;
    const tree = assets.spawnProp('pohon_solo');
    tree.position.set(tx, 0, tz);
    tree.rotation.y = (idx * 1.37) % (Math.PI * 2);
    tree.scale.setScalar(0.95 + (idx % 3) * 0.14);
    scene.add(tree);
    colliders.push({ minX: tx - 0.52, maxX: tx + 0.52, minZ: tz - 0.52, maxZ: tz + 0.52, height: 5.5, label: 'Pohon Trembesi' });
  });

  // Lampu PJU InstancedMesh sepanjang Jl. Sudirman & Jl. Slamet Riyadi
  const lampPts: Array<{ x: number; z: number; armX: number; armZ: number }> = [];
  for (let lz = -108; lz <= 96; lz += 22) {
    if (Math.abs(lz - 26) < 12 || Math.abs(lz - KALI_PEPE_Z) < 6) continue;
    lampPts.push({ x: 9.8, z: lz, armX: 0.7, armZ: 0 });
    lampPts.push({ x: 26.2, z: lz, armX: -0.7, armZ: 0 });
  }
  for (let lx = -126; lx <= 120; lx += 24) {
    if (Math.abs(lx - 18) < 12 || Math.abs(lx - -34) < 8 || Math.abs(lx - -92) < 8 || Math.abs(lx - 92) < 8) continue;
    lampPts.push({ x: lx, z: 18.8, armX: 0, armZ: 0.7 });
    lampPts.push({ x: lx, z: 39.2, armX: 0, armZ: -0.7 });
  }

  const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 6.2, 8);
  const armGeo = new THREE.BoxGeometry(1.5, 0.08, 0.1);
  const bulbGeo = new THREE.BoxGeometry(0.45, 0.14, 0.24);
  const polesInst = new THREE.InstancedMesh(poleGeo, poleMat, lampPts.length);
  const armsInst = new THREE.InstancedMesh(armGeo, poleMat, lampPts.length);
  const bulbsInst = new THREE.InstancedMesh(bulbGeo, bulbMat, lampPts.length);
  const dummy = new THREE.Object3D();

  lampPts.forEach((p, idx) => {
    dummy.position.set(p.x, 3.1, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    polesInst.setMatrixAt(idx, dummy.matrix);

    const rotY = p.armZ !== 0 ? Math.PI / 2 : 0;
    dummy.position.set(p.x + p.armX, 5.9, p.z + p.armZ);
    dummy.rotation.set(0, rotY, 0);
    dummy.updateMatrix();
    armsInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(p.x + p.armX * 1.9, 5.8, p.z + p.armZ * 1.9);
    dummy.rotation.set(0, rotY, 0);
    dummy.updateMatrix();
    bulbsInst.setMatrixAt(idx, dummy.matrix);

    colliders.push({
      minX: p.x - 0.16,
      maxX: p.x + 0.16,
      minZ: p.z - 0.16,
      maxZ: p.z + 0.16,
      height: 6.2,
      label: 'Tiang PJU PLN',
    });
  });
  scene.add(polesInst, armsInst, bulbsInst);
  addSoloPowerCables(scene, lampPts, poleMat);

  return {
    streetBulbMat: bulbMat,
    lampPositionsZ: [-86, -64, -42, -16, 4, 48, 72],
  };
}

function addParkedCityVehicles(scene: THREE.Scene, assets: AssetLoader, colliders: ColliderBox[]): void {
  const becakSpots: Array<[number, number, number]> = [
    [10.2, -18, 0.2],
    [30.5, -52, -Math.PI * 0.55],
    [-26.5, 42, Math.PI * 0.3],
    [6.5, 62, 0.15],
  ];
  for (const [bx, bz, rotY] of becakSpots) {
    const becak = assets.spawnProp('becak_solo');
    becak.position.set(bx, 0, bz);
    becak.rotation.y = rotY;
    scene.add(becak);
    colliders.push({ minX: bx - 0.85, maxX: bx + 0.85, minZ: bz - 0.85, maxZ: bz + 0.85, height: 1.55, label: 'Becak Solo' });
  }

  const staticCars: Array<[number, number, number, string]> = [
    [-76, -18, 0, '#7c8b9c'],
    [76, -44, Math.PI / 2, '#b8aa8f'],
    [-82, 82, 0, '#254b3d'],
    [48, -94, Math.PI / 2, '#78292d'],
  ];
  for (const [cx, cz, rotY, color] of staticCars) {
    const car = assets.spawnProp('mobil_indo', { car_paint: color });
    car.position.set(cx, 0, cz);
    car.rotation.y = rotY;
    scene.add(car);
    const alignedZ = Math.abs(Math.cos(rotY)) > 0.7;
    const hw = alignedZ ? 0.92 : 2.05;
    const hd = alignedZ ? 2.05 : 0.92;
    colliders.push({ minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd, height: 1.55, label: 'Mobil Parkir' });
  }
}

function addSoloStreetClutter(scene: THREE.Scene, colliders: ColliderBox[]): void {
  const teakMat = new THREE.MeshStandardMaterial({ color: 0x6b4326, roughness: 0.68 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x26292e, metalness: 0.65, roughness: 0.4 });
  const benchSpots: Array<[number, number, number]> = [
    [-98, 37.5, Math.PI],
    [-60, 37.5, Math.PI],
    [-22, 37.5, Math.PI],
    [32, 37.5, Math.PI],
    [10, -2, Math.PI / 2],
  ];
  for (const [bx, bz, rotY] of benchSpots) {
    const bench = new THREE.Group();
    bench.position.set(bx, 0, bz);
    bench.rotation.y = rotY;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 0.56), teakMat);
    seat.position.y = 0.46;
    bench.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.38, 0.07), teakMat);
    back.position.set(0, 0.74, -0.24);
    bench.add(back);
    for (const lx of [-0.72, 0.72]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.52), ironMat);
      leg.position.set(lx, 0.23, 0);
      bench.add(leg);
    }
    scene.add(bench);
    colliders.push({ minX: bx - 0.85, maxX: bx + 0.85, minZ: bz - 0.45, maxZ: bz + 0.45, height: 0.92, label: 'Bangku Citywalk' });
  }

  // Plang UMKM & Khas Kota Solo di titik strategis
  const bannerSpecs: Array<[string, string, number, number, string, string, number]> = [
    ['CITYWALK SLAMET RIYADI', 'Jalur Sepeda & Pejalan Kaki', -45, 38.8, '#174878', '#f2cf5b', Math.PI],
    ['BATIK KAMPUNG LAWEYAN', 'Pusat Batik Tradisional Solo', -85, 38.8, '#5e1924', '#f2cf5b', Math.PI],
    ['KULINER PASAR GEDE', 'Timlo, Dawet Telasih & Selat Solo', 26.5, -42, '#1d4430', '#ffd56b', -Math.PI / 2],
    ['GILINGAN · BALAPAN', 'Arah Masjid Raya Sheikh Zayed', 26.5, -88, '#1a3958', '#ffd56b', -Math.PI / 2],
  ];
  for (const [title, sub, x, z, bg, accent, rotY] of bannerSpecs) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 3.6, 8), ironMat);
    post.position.set(x, 1.8, z);
    scene.add(post);
    const tex = createSignTexture(title, sub, bg, accent);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.48,
      roughness: 0.35,
    });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.1, 0.14), mat);
    sign.position.set(x, 2.95, z);
    sign.rotation.y = rotY;
    scene.add(sign);
    colliders.push({ minX: x - 0.28, maxX: x + 0.28, minZ: z - 0.28, maxZ: z + 0.28, height: 3.6, label: title });
  }
}

interface PowerSpan {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  y0: number;
  sag: number;
}

function addSoloPowerCables(
  scene: THREE.Scene,
  lampPts: Array<{ x: number; z: number; armX: number; armZ: number }>,
  poleMat: THREE.MeshStandardMaterial,
): void {
  const crossArmGeo = new THREE.BoxGeometry(0.92, 0.08, 0.1);
  const insulatorGeo = new THREE.CylinderGeometry(0.045, 0.055, 0.14, 6);
  const crossArms = new THREE.InstancedMesh(crossArmGeo, poleMat, lampPts.length);
  const insulatorMat = new THREE.MeshStandardMaterial({ color: 0xccd4dc, roughness: 0.35 });
  const insulators = new THREE.InstancedMesh(insulatorGeo, insulatorMat, lampPts.length * 3);
  const dummy = new THREE.Object3D();

  const wireOffsets = [-0.36, 0, 0.36];
  lampPts.forEach((p, idx) => {
    const yaw = p.armZ !== 0 ? Math.PI / 2 : 0;
    dummy.position.set(p.x, 6.14, p.z);
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix();
    crossArms.setMatrixAt(idx, dummy.matrix);

    const perpX = Math.cos(yaw);
    const perpZ = -Math.sin(yaw);
    wireOffsets.forEach((off, wi) => {
      dummy.position.set(p.x + perpX * off, 6.23, p.z + perpZ * off);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      insulators.setMatrixAt(idx * 3 + wi, dummy.matrix);
    });
  });
  scene.add(crossArms, insulators);

  // Trafo tiang PLN di titik strategis Jl. Sudirman & Jl. Slamet Riyadi
  const trafoBoxGeo = new THREE.BoxGeometry(0.56, 0.92, 0.44);
  const trafoBoxMat = new THREE.MeshStandardMaterial({ color: 0x4b535e, roughness: 0.58, metalness: 0.45 });
  const hazardMat = new THREE.MeshStandardMaterial({ color: 0xf2c22e, roughness: 0.45 });
  const trafoSpots: Array<[number, number, number]> = [
    [9.45, 2, 0],
    [26.55, -20, Math.PI],
    [-54, 18.45, Math.PI / 2],
  ];
  for (const [tx, tz, ry] of trafoSpots) {
    const trafo = new THREE.Mesh(trafoBoxGeo, trafoBoxMat);
    trafo.position.set(tx, 4.55, tz);
    trafo.rotation.y = ry;
    scene.add(trafo);
    const sticker = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.46), hazardMat);
    sticker.position.set(tx, 4.58, tz);
    sticker.rotation.y = ry;
    scene.add(sticker);
  }

  // Kumpulkan bentangan kabel sejajar jalan & penyeberangan antar tiang
  const spans: PowerSpan[] = [];
  const pushRowSpans = (pts: Array<{ x: number; z: number }>, perpAlongX: boolean, maxGap: number): void => {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      if (dist > maxGap || dist < 4) continue;
      for (const off of wireOffsets) {
        spans.push({
          ax: a.x + (perpAlongX ? off : 0),
          az: a.z + (perpAlongX ? 0 : off),
          bx: b.x + (perpAlongX ? off : 0),
          bz: b.z + (perpAlongX ? 0 : off),
          y0: 6.26,
          sag: 0.36 + dist * 0.012,
        });
      }
    }
  };

  const sudirmanW = lampPts.filter((p) => Math.abs(p.x - 9.8) < 0.5).sort((a, b) => a.z - b.z);
  const sudirmanE = lampPts.filter((p) => Math.abs(p.x - 26.2) < 0.5).sort((a, b) => a.z - b.z);
  const slametN = lampPts.filter((p) => Math.abs(p.z - 18.8) < 0.5).sort((a, b) => a.x - b.x);
  const slametS = lampPts.filter((p) => Math.abs(p.z - 39.2) < 0.5).sort((a, b) => a.x - b.x);

  pushRowSpans(sudirmanW, true, 30);
  pushRowSpans(sudirmanE, true, 30);
  pushRowSpans(slametN, false, 30);
  pushRowSpans(slametS, false, 30);

  for (const cz of [-86, -42, 2, 46]) {
    spans.push({ ax: 9.8, az: cz, bx: 26.2, bz: cz, y0: 6.22, sag: 0.48 });
    spans.push({ ax: 9.8, az: cz + 0.36, bx: 26.2, bz: cz + 0.36, y0: 6.22, sag: 0.52 });
  }
  for (const cx of [-54, -30, 42]) {
    spans.push({ ax: cx, az: 18.8, bx: cx, bz: 39.2, y0: 6.22, sag: 0.52 });
    spans.push({ ax: cx + 0.36, az: 18.8, bx: cx + 0.36, bz: 39.2, y0: 6.22, sag: 0.56 });
  }

  // Bangun seluruh kabel dalam 1 BufferGeometry tunggal (ultra ringan 1 draw call)
  const segs = 6;
  const vertsPerSpan = (segs + 1) * 3;
  const idxPerSpan = segs * 18;
  const positions = new Float32Array(spans.length * vertsPerSpan * 3);
  const indices = new Uint32Array(spans.length * idxPerSpan);
  const radius = 0.022;

  let vOffset = 0;
  let iOffset = 0;
  for (const s of spans) {
    const dx = s.bx - s.ax;
    const dz = s.bz - s.az;
    const len = Math.max(1e-3, Math.hypot(dx, dz));
    const px = (-dz / len) * radius;
    const pz = (dx / len) * radius;
    const baseVertex = vOffset / 3;

    for (let j = 0; j <= segs; j++) {
      const t = j / segs;
      const x = s.ax + dx * t;
      const z = s.az + dz * t;
      const y = s.y0 - s.sag * 4 * t * (1 - t);

      positions[vOffset++] = x + px;
      positions[vOffset++] = y;
      positions[vOffset++] = z + pz;

      positions[vOffset++] = x - px;
      positions[vOffset++] = y;
      positions[vOffset++] = z - pz;

      positions[vOffset++] = x;
      positions[vOffset++] = y + radius * 1.4;
      positions[vOffset++] = z;
    }

    for (let j = 0; j < segs; j++) {
      const r0 = baseVertex + j * 3;
      const r1 = baseVertex + (j + 1) * 3;
      for (let side = 0; side < 3; side++) {
        const a0 = r0 + side;
        const a1 = r0 + ((side + 1) % 3);
        const b0 = r1 + side;
        const b1 = r1 + ((side + 1) % 3);
        indices[iOffset++] = a0;
        indices[iOffset++] = b0;
        indices[iOffset++] = a1;
        indices[iOffset++] = a1;
        indices[iOffset++] = b0;
        indices[iOffset++] = b1;
      }
    }
  }

  const cableGeo = new THREE.BufferGeometry();
  cableGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  cableGeo.setIndex(new THREE.BufferAttribute(indices, 1));
  cableGeo.computeVertexNormals();

  const cableMesh = new THREE.Mesh(
    cableGeo,
    new THREE.MeshBasicMaterial({ color: 0x16181e, side: THREE.DoubleSide }),
  );
  cableMesh.castShadow = false;
  cableMesh.receiveShadow = false;
  scene.add(cableMesh);
}

function addSoloZebraCrossings(scene: THREE.Scene): void {
  const zebraTex = createZebraCrossTexture();
  const zebraMat = new THREE.MeshStandardMaterial({
    map: zebraTex,
    transparent: true,
    roughness: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });

  // [x, z, widthAcrossRoad, depth, rotY]
  const crossings: Array<[number, number, number, number, number]> = [
    [18, 11.4, 13.4, 2.5, 0], // Utara Bundaran Gladag (Jl. Sudirman depan Start)
    [18, 40.6, 13.4, 2.5, 0], // Selatan Bundaran Gladag
    [3.4, 26, 11.8, 2.5, Math.PI / 2], // Barat Bundaran Gladag (Jl. Slamet Riyadi)
    [32.6, 26, 11.8, 2.5, Math.PI / 2], // Timur Bundaran Gladag
    [18, -5.6, 13.4, 2.5, 0], // Selatan simpang Balai Kota
    [9.4, -12, 9.4, 2.4, Math.PI / 2], // Mayor Kusmanto sebelah Balai Kota
    [18, -44.2, 13.4, 2.5, 0], // Simpang Pasar Gede
    [-12.5, 26, 11.8, 2.5, Math.PI / 2], // Barat Gapura Makutha
    [-34, 17.6, 10.0, 2.4, 0], // Jl. Diponegoro utara Slamet Riyadi
    [-34, 38.6, 10.0, 2.4, 0], // Koridor Gatsu selatan rel Slamet Riyadi
  ];

  for (const [x, z, w, d, rotY] of crossings) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), zebraMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rotY;
    mesh.position.set(x, 0.036, z);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    scene.add(mesh);
  }
}

function addSoloBrickAndGraffiti(scene: THREE.Scene, colliders: ColliderBox[]): void {
  const pbr = getMaterialPbrBank();
  const brickMap = pbr.brickWall.map.clone();
  brickMap.repeat.set(3, 1.15);
  brickMap.needsUpdate = true;
  const brickBump = pbr.brickWall.bumpMap.clone();
  brickBump.repeat.set(3, 1.15);
  brickBump.needsUpdate = true;
  const brickMat = new THREE.MeshStandardMaterial({
    map: brickMap,
    bumpMap: brickBump,
    bumpScale: 0.055,
    roughnessMap: pbr.brickWall.roughnessMap,
    roughness: 0.92,
  });
  patchWorldWeatherShader(brickMat, 0.56);

  const stuccoCapMat = new THREE.MeshStandardMaterial({ color: 0xcdc4b2, roughness: 0.9 });
  patchWorldWeatherShader(stuccoCapMat, 0.48);

  const murals = [0, 1, 2].map(
    (v) =>
      new THREE.MeshStandardMaterial({
        map: createGraffitiMuralTexture(v as 0 | 1 | 2),
        roughness: 0.88,
      }),
  );

  // Tembok bata ekspos + coretan jalanan di titik ikonik Solo (jelas terlihat & tidak menghalangi jalan)
  const wallSpecs: Array<[number, number, number, number, number, 0 | 1 | 2]> = [
    [8.0, 8.2, 5.2, 1.55, Math.PI / 2, 0], // Barat Jl. Sudirman dekat Bundaran Gladag (terlihat dari Start!)
    [-18.2, 42.5, 4.6, 1.65, 0, 1], // Sebelah Pos Ronda Kauman
    [55.2, -62.5, 5.2, 1.75, Math.PI / 2, 0], // Gang Gudang Kartel Sudiroprajan
    [-46.5, 17.5, 4.8, 1.55, Math.PI, 2], // Gang Ruko Slamet Riyadi Tengah
  ];

  for (const [wx, wz, len, h, rotY, variant] of wallSpecs) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(len, h, 0.34), brickMat);
    wall.position.set(wx, h * 0.5, wz);
    wall.rotation.y = rotY;
    wall.castShadow = false;
    wall.receiveShadow = true;
    scene.add(wall);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(len + 0.16, 0.12, 0.42), stuccoCapMat);
    cap.position.set(wx, h + 0.05, wz);
    cap.rotation.y = rotY;
    scene.add(cap);

    const rightX = Math.cos(rotY);
    const rightZ = -Math.sin(rotY);
    for (const endSide of [-1, 1]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.42, h + 0.18, 0.44), brickMat);
      pier.position.set(wx + rightX * (len * 0.47 * endSide), (h + 0.18) * 0.5, wz + rightZ * (len * 0.47 * endSide));
      pier.rotation.y = rotY;
      scene.add(pier);
    }

    const fwdX = Math.sin(rotY);
    const fwdZ = Math.cos(rotY);
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(len * 0.72, h * 0.70), murals[variant]);
    decal.position.set(wx + fwdX * 0.18, h * 0.52, wz + fwdZ * 0.18);
    decal.rotation.y = rotY;
    scene.add(decal);

    const alignedZ = Math.abs(Math.cos(rotY)) > 0.7;
    const hw = alignedZ ? len * 0.5 : 0.24;
    const hd = alignedZ ? 0.24 : len * 0.5;
    colliders.push({ minX: wx - hw, maxX: wx + hw, minZ: wz - hd, maxZ: wz + hd, height: h + 0.1, label: 'Tembok Bata Kota' });
  }

  // Panel coretan/poster jalanan langsung menempel di dinding ruko & gang Gatsu / MBG
  const rukoMurals: Array<[number, number, number, number, number, number, 0 | 1 | 2]> = [
    [-40.1, 2.2, 50.0, 4.4, 2.1, Math.PI / 2, 1], // Dinding Ruko Koridor Gatsu
    [-26.9, 2.2, 56.0, 4.2, 2.0, -Math.PI / 2, 0], // Dinding Pasar Triwindu
    [-66.0, 2.1, 90.1, 4.6, 2.0, Math.PI, 2], // Gang belakang Dapur SPPG MBG
  ];
  for (const [mx, my, mz, mw, mh, rotY, variant] of rukoMurals) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(mw, mh), murals[variant]);
    panel.position.set(mx, my, mz);
    panel.rotation.y = rotY;
    scene.add(panel);
  }
}

function addSoloWarungAndSpanduk(scene: THREE.Scene, colliders: ColliderBox[]): void {
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x242830, metalness: 0.6, roughness: 0.42 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x734928, roughness: 0.78 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.9 });
  const warmBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff0b3,
    emissive: 0xffc64b,
    emissiveIntensity: 2.2,
    roughness: 0.25,
  });
  const seng = getMaterialPbrBank().corrugatedSeng;
  const sengMap = seng.map.clone();
  sengMap.repeat.set(2, 1.5);
  sengMap.needsUpdate = true;
  const sengBump = seng.bumpMap.clone();
  sengBump.repeat.set(2, 1.5);
  sengBump.needsUpdate = true;
  const sengMat = new THREE.MeshStandardMaterial({
    map: sengMap,
    bumpMap: sengBump,
    bumpScale: 0.04,
    roughnessMap: seng.roughnessMap,
    metalness: 0.56,
    roughness: 0.52,
  });

  // 1. PKL Pecel Lele Mas Joko (Citywalk Timur Bundaran Gladag)
  {
    const g = new THREE.Group();
    g.position.set(31.5, 0, 41.4);
    g.rotation.y = Math.PI;
    const w = 3.8;
    const d = 2.6;
    const roofCloth = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.08, d),
      new THREE.MeshStandardMaterial({ color: 0x16529c, roughness: 0.85 }),
    );
    roofCloth.position.y = 2.45;
    g.add(roofCloth);
    for (const [px, pz] of [[-1.78, -1.18], [1.78, -1.18], [-1.78, 1.18], [1.78, 1.18]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.45, 6), ironMat);
      pole.position.set(px, 1.225, pz);
      g.add(pole);
    }
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), warmBulbMat);
    bulb.position.set(0, 2.24, 0.1);
    g.add(bulb);
    const bannerTex = createWarungBannerTexture(
      'PECEL LELE MAS JOKO',
      'Lamongan · Lele, Ayam Bakar & Sambal Korek',
      '#ea6a1f',
      '#12468a',
      'HALAL',
    );
    const spanduk = new THREE.Mesh(
      new THREE.BoxGeometry(3.65, 1.05, 0.04),
      new THREE.MeshStandardMaterial({
        map: bannerTex,
        emissiveMap: bannerTex,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.36,
        roughness: 0.72,
      }),
    );
    spanduk.position.set(0, 1.92, d * 0.5 + 0.01);
    g.add(spanduk);
    const table = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.78), woodMat);
    table.position.set(0, 0.76, -0.1);
    g.add(table);
    const stoolMat = new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.5 });
    for (const [sx, sz] of [[-0.65, -0.82], [0.65, -0.82], [-0.65, 0.62], [0.65, 0.62]]) {
      const stool = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.44, 0.32), stoolMat);
      stool.position.set(sx, 0.22, sz);
      g.add(stool);
    }
    scene.add(g);
    colliders.push({ minX: 29.5, maxX: 33.5, minZ: 40.0, maxZ: 42.8, height: 2.5, label: 'Warung Pecel Lele Mas Joko' });
  }

  // 2. Kios Tambal Ban & Pertamini 24 Jam (Timur Jl. Sudirman seberang Angkringan)
  {
    const g = new THREE.Group();
    g.position.set(28.8, 0, -22.5);
    g.rotation.y = -Math.PI / 2;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.06, 2.5), sengMat);
    roof.position.set(0, 2.42, 0);
    roof.rotation.x = 0.14;
    g.add(roof);
    for (const [px, pz] of [[-1.58, -1.12], [1.58, -1.12], [-1.58, 1.12], [1.58, 1.12]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.42, 6), ironMat);
      pole.position.set(px, 1.21, pz);
      g.add(pole);
    }
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), warmBulbMat);
    bulb.position.set(0, 2.22, 0.2);
    g.add(bulb);
    const tbTex = createWarungBannerTexture(
      'TAMBAL BAN 24 JAM',
      'Tubeless · Tambal Bakar · Pertamini',
      '#b81e1e',
      '#ffd54f',
      'BUKA',
    );
    const spanduk = new THREE.Mesh(
      new THREE.BoxGeometry(3.25, 0.92, 0.04),
      new THREE.MeshStandardMaterial({
        map: tbTex,
        emissiveMap: tbTex,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.40,
        roughness: 0.72,
      }),
    );
    spanduk.position.set(0, 1.98, 1.25);
    g.add(spanduk);
    const pump = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 1.38, 0.52),
      new THREE.MeshStandardMaterial({ color: 0xe6392f, roughness: 0.45 }),
    );
    pump.position.set(-0.88, 0.69, 0.15);
    g.add(pump);
    for (let i = 0; i < 3; i++) {
      const tire = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.10, 8, 14), rubberMat);
      tire.rotation.x = Math.PI / 2;
      tire.position.set(0.82, 0.12 + i * 0.2, 0.25);
      g.add(tire);
    }
    scene.add(g);
    colliders.push({ minX: 27.4, maxX: 30.2, minZ: -24.2, maxZ: -20.8, height: 2.5, label: 'Tambal Ban & Pertamini Solo' });
  }

  // 3. Warung Tenda Soto Seger & Kopi Bu Sri (Utara Jl. Slamet Riyadi barat Balai Kota)
  {
    const g = new THREE.Group();
    g.position.set(-18.5, 0, 14.2);
    g.rotation.y = 0;
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(3.5, 0.07, 2.3),
      new THREE.MeshStandardMaterial({ color: 0x1d5c38, roughness: 0.85 }),
    );
    canopy.position.y = 2.38;
    g.add(canopy);
    for (const [px, pz] of [[-1.62, -1.02], [1.62, -1.02], [-1.62, 1.02], [1.62, 1.02]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.38, 6), ironMat);
      pole.position.set(px, 1.19, pz);
      g.add(pole);
    }
    const sotoTex = createWarungBannerTexture(
      'SOTO SEGER BU SRI',
      'Kopi Tubruk · Gorengan · Es Teh Rp 3.000',
      '#1d5c38',
      '#ffe066',
      'SEGER',
    );
    const spanduk = new THREE.Mesh(
      new THREE.BoxGeometry(3.35, 0.96, 0.04),
      new THREE.MeshStandardMaterial({ map: sotoTex, roughness: 0.72 }),
    );
    spanduk.position.set(0, 1.88, 1.16);
    g.add(spanduk);
    const table = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 0.72), woodMat);
    table.position.set(0, 0.74, -0.05);
    g.add(table);
    scene.add(g);
    colliders.push({ minX: -20.3, maxX: -16.7, minZ: 13.0, maxZ: 15.4, height: 2.4, label: 'Warung Soto Seger Bu Sri' });
  }

  // 4. Spanduk Kain Promo & UMKM Terpasang di Fasad Ruko Kota Solo
  const rukoBanners: Array<[string, string, string, string, string | undefined, number, number, number, number]> = [
    ['ES TEH JUMBO & APOTEK SOLO', 'Buka Pagi–Malam · Promo Warga Jl. Slamet Riyadi', '#165a44', '#ffe066', 'PROMO', -58, 2.35, 17.25, 0],
    ['KONTER PULSA & SERVIS HP', 'Paket Data Murah · Top Up & Aksesoris', '#1a4a8c', '#ffd54f', 'MURAH', -40.05, 2.35, 63, Math.PI / 2],
    ['GROSIR BATIK LAWEYAN', 'Harga Pengrajin Solo · Eceran & Kodian', '#6e1b24', '#ffd54f', 'BATIK', 81.8, 2.4, 12, Math.PI / 2],
    ['POSKO ANTI PUNGLI SOLO', 'Laporkan Pemerasan & Proyek Fiktif Kota', '#22334d', '#f5c518', 'SUARA', 40, 2.4, -29.2, Math.PI],
  ];
  for (const [title, sub, bg, accent, badge, bx, by, bz, ry] of rukoBanners) {
    const tex = createWarungBannerTexture(title, sub, bg, accent, badge);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.18,
      roughness: 0.72,
    });
    const banner = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.08, 0.05), mat);
    banner.position.set(bx, by, bz);
    banner.rotation.y = ry;
    scene.add(banner);
  }
}

