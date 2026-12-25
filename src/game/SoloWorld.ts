import * as THREE from 'three';
import type { AssetLoader } from './AssetLoader.ts';
import { createSkyDome, type AtmosphereRefs, type LocalLightAnchor } from './Atmosphere.ts';
import {
  KALI_PEPE_HALF_W,
  KALI_PEPE_Z,
  SOLO_BRIDGES_X,
  SOLO_LANDMARKS,
  SOLO_ROADS,
  isPointOnRoadOrCanal,
} from './SoloMapData.ts';
import {
  createAsphaltTextures,
  createCourtyardTextures,
  createGroundTextures,
  createRiverWaterTextures,
  createSidewalkTextures,
  createSignTexture,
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
  addBoxCollider(SOLO_LANDMARKS.bundaranGladag.x, SOLO_LANDMARKS.bundaranGladag.z, 5.4, 5.4, 8.6, 'Monumen Slamet Riyadi');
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
  addBoxCollider(-4, -24, 13.6, 13.6, 8.6, 'Pendopo Balai Kota Surakarta');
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
  addBoxCollider(36, -64, 15.6, 10.8, 9.2, 'Pasar Gede Hardjonagoro');
  addSignBoard(scene, 'PASAR GEDE HARDJONAGORO', 'Jl. Urip Sumohardjo · Sudiroprajan', 36, 5.65, -58.8, 5.8, 1.3, '#2b1e16', '#f4d35e', 0);
  registerFootprint(36, -64, 14, 12);

  const pasarGedeFruit = assets.spawnProp('pasar_gede');
  pasarGedeFruit.position.set(-2, 0, -64);
  pasarGedeFruit.scale.set(0.75, 0.85, 0.78);
  scene.add(pasarGedeFruit);
  addBoxCollider(-2, -64, 11.8, 8.6, 7.8, 'Pasar Buah Barat');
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
  addBoxCollider(-48, -14, 17, 17, 9.8, 'Pura Mangkunegaran');
  addSignBoard(scene, 'PURA MANGKUNEGARAN', 'Jl. Ronggowarsito · Keprabon', -48, 4.6, -4.8, 5.8, 1.35, '#193b2d', '#f4d35e', 0);
  registerFootprint(-48, -14, 14, 14);

  // I. Taman Sriwedari & Museum Radya Pustaka (x=-64, z=48)
  const sriwedari = assets.spawnProp('pendopo_solo');
  sriwedari.position.set(SOLO_LANDMARKS.tamanSriwedari.x, 0, SOLO_LANDMARKS.tamanSriwedari.z);
  scene.add(sriwedari);
  addBoxCollider(-64, 48, 13.6, 13.6, 8.6, 'Museum Radya Pustaka & Taman Sriwedari');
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
  addBoxCollider(18, 112, 32, 18, 18, 'Keraton Kasunanan Surakarta');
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
  addBoxCollider(-8, 92, 16, 10.5, 8.6, 'Pasar Klewer Solo');
  addSignBoard(scene, 'PASAR KLEWER', 'Sentra Batik Terbesar Solo', -8, 5.2, 86.4, 5.2, 1.25, '#5e1924', '#f4d35e', Math.PI);
  registerFootprint(-8, 92, 13, 10);

  // Masjid Agung Surakarta (-6, 62)
  const masjidAgung = assets.spawnProp('pendopo_solo', { roof: '#2d573a', walls: '#f0ece2' });
  masjidAgung.position.set(-6, 0, 62);
  masjidAgung.rotation.y = Math.PI / 2;
  scene.add(masjidAgung);
  addBoxCollider(-6, 62, 13.5, 13.5, 8.6, 'Masjid Agung Surakarta');
  addSignBoard(scene, 'MASJID AGUNG SURAKARTA', 'Kauman · Alun-Alun Utara', 1.2, 4.1, 62, 4.8, 1.15, '#194a31', '#f4d35e', Math.PI / 2);
  registerFootprint(-6, 62, 11, 11);

  // L. Solo Utara: Stadion Manahan (-112, -114), Stasiun Solo Balapan (18, -116), Masjid Raya Sheikh Zayed (62, -114)
  buildStadionManahanFacade(scene, colliders, SOLO_LANDMARKS.stadionManahan.x, SOLO_LANDMARKS.stadionManahan.z);
  registerFootprint(-112, -114, 24, 18);

  const stasiun = assets.spawnProp('pasar_gede', { clay: '#943a24', cream_wall: '#f0eae0' });
  stasiun.position.set(18, 0, -116);
  stasiun.scale.set(1.5, 1.05, 1.0);
  scene.add(stasiun);
  addBoxCollider(18, -116, 23, 11, 9.5, 'Stasiun Solo Balapan');
  addSignBoard(scene, 'STASIUN SOLO BALAPAN', 'KAI · KRL Jogja–Solo · Bandara BIAS', 18, 5.8, -110.2, 7.2, 1.45, '#1a3966', '#f4d35e', 0);
  registerFootprint(18, -116, 18, 11);

  const zayed = assets.spawnProp('masjid_zayed');
  zayed.position.set(SOLO_LANDMARKS.masjidZayed.x, 0, SOLO_LANDMARKS.masjidZayed.z);
  zayed.scale.set(1.1, 1.1, 1.1);
  scene.add(zayed);
  addBoxCollider(62, -114, 24, 22, 19, 'Masjid Raya Sheikh Zayed Solo');
  addSignBoard(scene, 'MASJID RAYA SHEIKH ZAYED', 'Jl. A. Yani · Gilingan, Solo', 62, 4.4, -101.8, 6.4, 1.35, '#194a31', '#f4d35e', 0);
  registerFootprint(62, -114, 18, 17);

  // === LOKASI MISI PASCA-BOS 1 ===

  // 1. Dapur SPPG MBG Kota Solo (Penumping Selatan, x=-66, z=96)
  const mbgPos = SOLO_LANDMARKS.dapurMbg;
  const dapurMbg = assets.spawnProp('dapur_mbg');
  dapurMbg.position.set(mbgPos.x, 0, mbgPos.z);
  dapurMbg.rotation.y = Math.PI;
  scene.add(dapurMbg);
  addBoxCollider(mbgPos.x, mbgPos.z, 15.6, 11.4, 6.2, 'Dapur SPPG MBG Penumping');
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
  addBoxCollider(kopPos.x, kopPos.z, 12.6, 18.2, 7.2, 'Gedung Koperasi Merah Putih');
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
  addBoxCollider(pkmPos.x, pkmPos.z, 10.6, 14.2, 6.4, 'Puskesmas Penumping Solo');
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

  // Pohon Trembesi & Lampu PJU InstancedMesh seluruh ruas jalan utama Kota Solo
  const { streetBulbMat, lampPositionsZ } = addSoloStreetLampsAndTrees(scene, assets, colliders, occupiedFootprints);
  addParkedCityVehicles(scene, assets, colliders);
  addSoloStreetClutter(scene, colliders);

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

  // 4 Jembatan Aspal & Trotoar Penyeberangan Kali Pepe
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x383b42, roughness: 0.85 });
  const sideMat = new THREE.MeshStandardMaterial({ color: 0xd8cfc0, roughness: 0.78 });
  for (const bx of SOLO_BRIDGES_X) {
    const bw = bx === 18 ? 14.5 : 12.0;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.26, KALI_PEPE_HALF_W * 2 + 1.8), deckMat);
    deck.position.set(bx, -0.02, KALI_PEPE_Z);
    deck.receiveShadow = true;
    scene.add(deck);
    for (const sx of [bx - bw * 0.5 - 0.3, bx + bw * 0.5 + 0.3]) {
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.85, KALI_PEPE_HALF_W * 2 + 1.8), sideMat);
      parapet.position.set(sx, 0.42, KALI_PEPE_Z);
      parapet.castShadow = true;
      scene.add(parapet);
      colliders.push({ minX: sx - 0.3, maxX: sx + 0.3, minZ: KALI_PEPE_Z - 5.4, maxZ: KALI_PEPE_Z + 5.4, height: 0.95, label: 'Pagar Jembatan Kali Pepe' });
    }
  }

  return riverPair.map;
}

function addSoloRoadNetwork(scene: THREE.Scene): void {
  const nsTex = createAsphaltTextures(1, 24);
  const nsMat = new THREE.MeshStandardMaterial({
    map: nsTex.map,
    bumpMap: nsTex.bumpMap,
    bumpScale: 0.025,
    roughnessMap: nsTex.roughnessMap,
    roughness: 1.0,
    envMapIntensity: 1.15,
  });

  const ewTex = createAsphaltTextures(1, 26);
  const ewMat = new THREE.MeshStandardMaterial({
    map: ewTex.map,
    bumpMap: ewTex.bumpMap,
    bumpScale: 0.025,
    roughnessMap: ewTex.roughnessMap,
    roughness: 1.0,
    envMapIntensity: 1.15,
  });

  for (const r of SOLO_ROADS) {
    const len = r.max - r.min;
    const mid = (r.min + r.max) * 0.5;
    if (r.axis === 'z') {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(r.width, len), nsMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(r.coord, 0.02, mid);
      mesh.receiveShadow = true;
      scene.add(mesh);
    } else {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(r.width, len), ewMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = Math.PI / 2;
      mesh.position.set(mid, 0.03, r.coord);
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }

  // Bundaran Gladag Asphalt Ring
  const gladagRing = new THREE.Mesh(
    new THREE.CircleGeometry(12.2, 28),
    new THREE.MeshStandardMaterial({ color: 0x31343a, roughness: 0.88 }),
  );
  gladagRing.rotation.x = -Math.PI / 2;
  gladagRing.position.set(18, 0.035, 26);
  gladagRing.receiveShadow = true;
  scene.add(gladagRing);
}

function addBataraKresnaAndCitywalk(scene: THREE.Scene, colliders: ColliderBox[]): void {
  // Rel Batara Kresna di tepi selatan Jl. Slamet Riyadi (z = 32.8)
  const railMat = new THREE.MeshStandardMaterial({ color: 0x7a8088, metalness: 0.85, roughness: 0.34 });
  for (const rz of [32.3, 33.3]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(276, 0.1, 0.08), railMat);
    rail.position.set(-3, 0.06, rz);
    scene.add(rail);
  }
  const sleeperGeo = new THREE.BoxGeometry(0.24, 0.06, 1.55);
  const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x4f3a27, roughness: 0.92 });
  const count = 230;
  const sleepers = new THREE.InstancedMesh(sleeperGeo, sleeperMat, count);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    dummy.position.set(-140 + i * 1.2, 0.03, 32.8);
    dummy.updateMatrix();
    sleepers.setMatrixAt(i, dummy.matrix);
  }
  scene.add(sleepers);

  // Solo Citywalk Pedestrian Path (4.2m lebar terakota-krem khas Slamet Riyadi z = 34.4 .. 38.6)
  const walkTex = createSidewalkTextures();
  walkTex.map.repeat.set(64, 2);
  walkTex.bumpMap.repeat.set(64, 2);
  const citywalk = new THREE.Mesh(
    new THREE.BoxGeometry(274, 0.12, 4.2),
    new THREE.MeshStandardMaterial({
      map: walkTex.map,
      bumpMap: walkTex.bumpMap,
      bumpScale: 0.024,
      roughnessMap: walkTex.roughnessMap,
      roughness: 0.96,
    }),
  );
  citywalk.position.set(-3, 0.06, 36.4);
  citywalk.receiveShadow = true;
  scene.add(citywalk);

  // Trotoar utara Jl. Slamet Riyadi & Jl. Jend. Sudirman tengah
  const northWalk = new THREE.Mesh(
    new THREE.BoxGeometry(274, 0.1, 3.0),
    new THREE.MeshStandardMaterial({ map: walkTex.map, roughness: 0.92 }),
  );
  northWalk.position.set(-3, 0.05, 18.2);
  northWalk.receiveShadow = true;
  scene.add(northWalk);

  // Kanstin / pembatas pendek Citywalk di beberapa segmen (bisa dilompati!)
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0x26292e, metalness: 0.55, roughness: 0.45 });
  const bolGeo = new THREE.CylinderGeometry(0.12, 0.14, 0.72, 8);
  const bxList: number[] = [];
  for (let bx = -128; bx <= 122; bx += 14) {
    if (Math.abs(bx - -92) < 9 || Math.abs(bx - -34) < 9 || Math.abs(bx - 18) < 15 || Math.abs(bx - 92) < 9) continue;
    bxList.push(bx);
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
    minX: x - 18,
    maxX: x + 18,
    minZ: z - 18,
    maxZ: z + 18,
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

    colliders.push({
      minX: hx - 3.9,
      maxX: hx + 3.9,
      minZ: hz - 3.8,
      maxZ: hz + 3.8,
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
  scene.add(ruko);

  const fwdX = Math.sin(rotY);
  const fwdZ = Math.cos(rotY);
  const halfExtentX = Math.abs(Math.cos(rotY)) > 0.7 ? d * 0.5 : w * 0.5;
  const halfExtentZ = Math.abs(Math.cos(rotY)) > 0.7 ? w * 0.5 : d * 0.5;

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
    minX: x - halfExtentX,
    maxX: x + halfExtentX,
    minZ: z - halfExtentZ,
    maxZ: z + halfExtentZ,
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
  });
  scene.add(polesInst, armsInst, bulbsInst);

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
