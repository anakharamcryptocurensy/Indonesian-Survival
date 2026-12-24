import * as THREE from 'three';
import type { AssetLoader } from './AssetLoader.ts';
import { createSkyDome, type AtmosphereRefs, type LocalLightAnchor } from './Atmosphere.ts';
import {
  createAsphaltTextures,
  createCourtyardTextures,
  createGroundTextures,
  createSidewalkTextures,
  createSignTexture,
} from './Textures.ts';
import type { ColliderBox, InteractableZone } from './types.ts';

export interface SoloWorldRefs {
  colliders: ColliderBox[];
  interactables: InteractableZone[];
  jakartaBarrierBar: THREE.Mesh;
  jakartaGateCollider: ColliderBox;
  beaconRing: THREE.Mesh;
  beaconBeam: THREE.Mesh;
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
  const lanternAnchors: LocalLightAnchor[] = [];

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

  // Atmospheric Dynamic Sky Dome (Golden Hour / Malam Neon / Siang)
  const sky = createSkyDome();
  scene.add(sky.mesh);

  // World bounds (-76..+76) with bump-mapped tropical ground
  const groundTex = createGroundTextures();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(176, 176),
    new THREE.MeshStandardMaterial({
      map: groundTex.map,
      bumpMap: groundTex.bumpMap,
      bumpScale: 0.04,
      roughness: 0.94,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Main North-South Boulevard: Jl. Slamet Riyadi with wet rain puddles & specular sky reflections
  const mainAsphalt = createAsphaltTextures(1, 14);
  const mainRoad = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 152),
    new THREE.MeshStandardMaterial({
      map: mainAsphalt.map,
      bumpMap: mainAsphalt.bumpMap,
      bumpScale: 0.025,
      roughnessMap: mainAsphalt.roughnessMap,
      roughness: 1.0,
      envMapIntensity: 1.35,
    }),
  );
  mainRoad.rotation.x = -Math.PI / 2;
  mainRoad.position.set(0, 0.02, 0);
  mainRoad.receiveShadow = true;
  scene.add(mainRoad);

  // Cross Avenue East-West (Pasar Gede <-> Pos Ronda Kampung)
  const crossAsphalt = createAsphaltTextures(1, 12);
  const crossRoad = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 148),
    new THREE.MeshStandardMaterial({
      map: crossAsphalt.map,
      bumpMap: crossAsphalt.bumpMap,
      bumpScale: 0.025,
      roughnessMap: crossAsphalt.roughnessMap,
      roughness: 1.0,
      envMapIntensity: 1.35,
    }),
  );
  crossRoad.rotation.x = -Math.PI / 2;
  crossRoad.rotation.z = Math.PI / 2;
  crossRoad.position.set(0, 0.018, 0);
  crossRoad.receiveShadow = true;
  scene.add(crossRoad);

  // Zebra Crossings at Jl. Slamet Riyadi Intersection & Gate Approaches
  addZebraCrossings(scene);

  // Batara Kresna Railbus Track along east side of Jl. Slamet Riyadi (x = 5.4)
  const railMat = new THREE.MeshStandardMaterial({ color: 0x7b8088, metalness: 0.8, roughness: 0.3, envMapIntensity: 1.4 });
  const tieMat = new THREE.MeshStandardMaterial({ color: 0x4b382a, roughness: 0.9 });
  for (const rx of [4.8, 5.9]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 148), railMat);
    rail.position.set(rx, 0.04, 0);
    rail.receiveShadow = true;
    scene.add(rail);
  }
  const tieGeo = new THREE.BoxGeometry(1.6, 0.04, 0.24);
  const tieInst = new THREE.InstancedMesh(tieGeo, tieMat, 110);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 110; i++) {
    dummy.position.set(5.35, 0.025, -72 + i * 1.32);
    dummy.updateMatrix();
    tieInst.setMatrixAt(i, dummy.matrix);
  }
  tieInst.receiveShadow = true;
  scene.add(tieInst);

  // Wide Solo Sidewalks along Slamet Riyadi with bump + roughness paving tiles & striped curbs
  const sidewalkTex = createSidewalkTextures();
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: sidewalkTex.map,
    bumpMap: sidewalkTex.bumpMap,
    bumpScale: 0.032,
    roughnessMap: sidewalkTex.roughnessMap,
    roughness: 1.0,
    envMapIntensity: 1.05,
  });
  for (const sx of [-9.5, 9.5]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(5, 0.14, 150), sidewalkMat);
    walk.position.set(sx, 0.07, 0);
    walk.receiveShadow = true;
    scene.add(walk);
  }
  addStreetCurbs(scene);

  // Iconic Landmark 1: Gapura Keraton Solo (Grand Arch on Jl. Slamet Riyadi, z = 38)
  const gapura = assets.spawnProp('gapura_solo');
  gapura.position.set(0, 0, 38);
  scene.add(gapura);
  addBoxCollider(-4.9, 38, 1.8, 1.8, 7.6, 'Gapura Kiri');
  addBoxCollider(4.9, 38, 1.8, 1.8, 7.6, 'Gapura Kanan');
  addSignBoard(scene, 'SUGENG RAWUH', 'KOTA SURAKARTA (SOLO)', 0, 4.9, 38.6, 5.4, 1.5, '#1b5e96', '#f4d35e');

  // Iconic Landmark 2: Angkringan Hik Pak Karjo (x = 16, z = 28) + warm lantern anchor
  const angkringanPos = new THREE.Vector3(16, 0, 28);
  const angkringan = assets.spawnProp('angkringan');
  angkringan.position.copy(angkringanPos);
  angkringan.rotation.y = -Math.PI / 2;
  scene.add(angkringan);
  lanternAnchors.push({
    x: 15.2,
    y: 2.25,
    z: 28,
    distance: 14,
    soreIntensity: 5.5,
    malamIntensity: 8.5,
    siangIntensity: 2.0,
  });
  addBoxCollider(16, 28, 1.9, 2.3, 2.3, 'Angkringan');
  addSignBoard(scene, 'ANGKRINGAN PAK KARJO', 'Nasi Kucing & Wedang Jahe', 16, 2.75, 28, 3.0, 0.95, '#174c7d', '#ffd470', -Math.PI / 2);
  interactables.push({
    id: 'angkringan',
    label: 'Makan di Angkringan Pak Karjo',
    x: 14.3,
    z: 28,
    radius: 3.6,
    kind: 'angkringan',
  });

  // Iconic Landmark 3: Kawasan Pasar Gede Solo (East Side, x = 32, z = 16)
  const pasarWorkPos = new THREE.Vector3(21, 0, 12);
  const pasarStoneTex = createCourtyardTextures(5, 5);
  const pasarCourtyard = new THREE.Mesh(
    new THREE.BoxGeometry(16, 0.08, 18),
    new THREE.MeshStandardMaterial({
      map: pasarStoneTex.map,
      bumpMap: pasarStoneTex.bumpMap,
      bumpScale: 0.025,
      roughnessMap: pasarStoneTex.roughnessMap,
      roughness: 1.0,
      envMapIntensity: 1.05,
    }),
  );
  pasarCourtyard.position.set(20, 0.04, 12);
  pasarCourtyard.receiveShadow = true;
  scene.add(pasarCourtyard);

  const pasarGede = assets.spawnProp('pasar_gede');
  pasarGede.position.set(32, 0, 16);
  pasarGede.rotation.y = -Math.PI / 2;
  scene.add(pasarGede);
  addBoxCollider(32, 16, 11.4, 15.6, 9.2, 'Pasar Gede Solo');
  addSignBoard(scene, 'PASAR GEDE SOLO', 'Pusat Perdagangan Rakyat', 26.82, 5.65, 16, 5.4, 1.25, '#2b1e16', '#f4d35e', -Math.PI / 2);

  // Pasar work crates
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x9b6b3e, roughness: 0.85 });
  for (const [cx, cz] of [[21, 10.5], [22.1, 11.2], [21.3, 12.6]]) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.95), crateMat);
    crate.position.set(cx, 0.48, cz);
    crate.castShadow = true;
    crate.receiveShadow = true;
    scene.add(crate);
  }
  addBoxCollider(21.5, 11.5, 2.1, 2.6, 1.2, 'Tumpukan Karung Pasar');
  interactables.push({
    id: 'work_pasar',
    label: 'Kerja Angkut Karung (+Rp 15.000)',
    x: 19.2,
    z: 11.8,
    radius: 3.8,
    kind: 'work',
  });

  // Iconic Landmark 4: Gang Kampung & Pos Ronda RW 04 (West Side, x = -25, z = 15)
  const posRondaPos = new THREE.Vector3(-25, 0, 15);
  lanternAnchors.push(buildPosRonda(scene, assets, colliders, -25, 15));
  interactables.push({
    id: 'posronda',
    label: 'Pos Ronda RW 04 (Aman / Serahkan Bukti)',
    x: -22.2,
    z: 15,
    radius: 4.0,
    kind: 'posronda',
  });

  // Iconic Landmark 5: Gudang Logistik Kartel (Northeast, x = 32, z = -32)
  const dossierPos = new THREE.Vector3(26.5, 0, -24);
  buildSoloRuko(
    scene,
    assets,
    colliders,
    32,
    -32,
    10.4,
    13,
    7.2,
    '#949aa1',
    '#3d4652',
    'GUDANG KARTEL PROYEK',
    'Dilarang Masuk Tanpa Izin',
  );
  // Glowing dossier briefcase prop on crate outside warehouse
  const dossierMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 0.2, 0.45),
    new THREE.MeshStandardMaterial({ color: 0xf4c430, emissive: 0x996600, emissiveIntensity: 0.7, roughness: 0.3 }),
  );
  dossierMesh.name = 'dossier_prop';
  dossierMesh.position.set(26.5, 1.05, -24);
  dossierMesh.castShadow = true;
  scene.add(dossierMesh);
  const dossierStand = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.9, 0.9), crateMat);
  dossierStand.position.set(26.5, 0.45, -24);
  dossierStand.castShadow = true;
  scene.add(dossierStand);
  interactables.push({
    id: 'dossier',
    label: 'Ambil Dokumen Bukti Korupsi',
    x: 26.5,
    z: -24,
    radius: 3.4,
    kind: 'dossier',
  });

  // Iconic Landmark 6: Pendopo Joglo Balai Kota Solo (North Center, x = 0, z = -52)
  const balaiKotaPos = new THREE.Vector3(0, 0, -48);
  const pendopo = assets.spawnProp('pendopo_solo');
  pendopo.position.set(0, 0, -52);
  scene.add(pendopo);
  addBoxCollider(0, -52, 15.6, 13.6, 8.8, 'Pendopo Balai Kota Solo');
  addSignBoard(scene, 'BALAI KOTA SURAKARTA', 'Markas Penguasa Wilayah Solo', 0, 4.7, -45.2, 6.2, 1.35, '#6b1a1a', '#f5d26b');

  // Plaza courtyard floor in front of Balai Kota with stone cobblestone texture & bump
  const plazaTex = createCourtyardTextures(8, 6);
  const plaza = new THREE.Mesh(
    new THREE.BoxGeometry(30, 0.08, 22),
    new THREE.MeshStandardMaterial({
      map: plazaTex.map,
      bumpMap: plazaTex.bumpMap,
      bumpScale: 0.028,
      roughnessMap: plazaTex.roughnessMap,
      roughness: 1.0,
      envMapIntensity: 1.1,
    }),
  );
  plaza.position.set(0, 0.04, -36);
  plaza.receiveShadow = true;
  scene.add(plaza);

  interactables.push({
    id: 'boss_gate',
    label: 'Tantang Bos Solo: Juragan Kartono!',
    x: 0,
    z: -36,
    radius: 4.5,
    kind: 'boss_gate',
  });

  // Iconic Landmark 7: Gerbang Rute Barat "MENUJU JAKARTA 540 KM" (x = -38, z = -52)
  const jakartaGatePos = new THREE.Vector3(-38, 0, -50);
  const gateRoadTex = createAsphaltTextures(1, 5);
  const gateRoad = new THREE.Mesh(
    new THREE.BoxGeometry(10, 0.04, 52),
    new THREE.MeshStandardMaterial({
      map: gateRoadTex.map,
      bumpMap: gateRoadTex.bumpMap,
      bumpScale: 0.022,
      roughnessMap: gateRoadTex.roughnessMap,
      roughness: 1.0,
      envMapIntensity: 1.3,
    }),
  );
  gateRoad.position.set(-38, 0.02, -26);
  gateRoad.receiveShadow = true;
  scene.add(gateRoad);

  addSignBoard(scene, '← MENUJU JAKARTA 540 KM', 'Via Yogya / Semarang · Rute Revolusi', -38, 4.4, -52, 7.2, 1.6, '#145a32', '#f7dc6f');
  const postMat = new THREE.MeshStandardMaterial({ color: 0x30343a, metalness: 0.6 });
  for (const px of [-42.2, -33.8]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 4.8, 8), postMat);
    post.position.set(px, 2.4, -52);
    post.castShadow = true;
    scene.add(post);
  }
  const jakartaBarrierBar = new THREE.Mesh(
    new THREE.BoxGeometry(8.2, 0.25, 0.25),
    new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.5 }),
  );
  jakartaBarrierBar.position.set(-38, 1.15, -52);
  jakartaBarrierBar.castShadow = true;
  scene.add(jakartaBarrierBar);
  const jakartaGateCollider = addBoxCollider(-38, -52, 8.4, 1.2, 2.4, 'Gerbang Menuju Jakarta');

  interactables.push({
    id: 'jakarta_gate',
    label: 'Gerbang Barat Menuju Jakarta',
    x: -38,
    z: -48.5,
    radius: 4.5,
    kind: 'jakarta_gate',
  });

  // Surrounding Detailed 2-Story Solo Shophouses (Ruko Slamet Riyadi) & Kampung Houses
  const rukoSpecs: Array<[number, number, number, number, number, string, string, string, string]> = [
    [-22, 40, 10.5, 12, 8.2, '#e8dcc4', '#a1442a', 'TOKO BATIK LAWEYAN', 'Batik Asli Solo'],
    [22, 44, 10.5, 13, 8.4, '#d7e2d5', '#2c5f58', 'WARUNG SOTO MBOK SRI', 'Kuliner Nusantara'],
    [-23, -18, 11, 12, 8.2, '#e6cfb2', '#873328', 'APOTEK & JAMU SEHAT', 'Sedia Jamu Tolak Capek'],
    [22, -11, 10, 11, 7.6, '#cfd6de', '#334663', 'KANTOR DINAS PROYEK', 'Perizinan Wilayah'],
    [-46, 20, 11, 14, 6.2, '#dfd3be', '#8f3f25', 'PERKAMPUNGAN WARGA', 'RW 04 Surakarta'],
    [-46, -15, 11, 14, 6.4, '#d8c9b0', '#7c3923', 'RUMAH RAKYAT', 'Solo Berseri'],
    [48, -14, 12, 16, 8.2, '#d3cec4', '#4e545c', 'PABRIK TEKSTIL LAMA', 'Kawasan Industri'],
  ];

  for (const [x, z, w, d, h, wall, roof, title, sub] of rukoSpecs) {
    buildSoloRuko(scene, assets, colliders, x, z, w, d, h, wall, roof, title, sub);
  }

  // Slamet Riyadi Street Lamps, Organic Trembesi Trees, Overhead Cables, Parked Traffic & Clutter
  const { streetBulbMat, lampPositionsZ } = addStreetDetails(scene, assets, colliders);
  addParkedTraffic(scene, assets, colliders);
  addSoloStreetClutter(scene, colliders);

  // World Perimeter Fence / Hedges
  addBoxCollider(0, -76, 154, 4, 5, 'Batas Utara');
  addBoxCollider(0, 76, 154, 4, 5, 'Batas Selatan');
  addBoxCollider(-76, 0, 4, 154, 5, 'Batas Barat');
  addBoxCollider(76, 0, 4, 154, 5, 'Batas Timur');

  // Glowing Mission Waypoint Beacon
  const beaconRing = new THREE.Mesh(
    new THREE.RingGeometry(1.4, 2.0, 28),
    new THREE.MeshBasicMaterial({ color: 0xf4cf58, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }),
  );
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.set(19.2, 0.155, 11.8);
  scene.add(beaconRing);

  const beaconBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 1.35, 11, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xf4cf58,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  beaconBeam.position.set(19.2, 5.5, 11.8);
  scene.add(beaconBeam);

  return {
    colliders,
    interactables,
    jakartaBarrierBar,
    jakartaGateCollider,
    beaconRing,
    beaconBeam,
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

function addStreetCurbs(scene: THREE.Scene): void {
  const geo = new THREE.BoxGeometry(0.24, 0.16, 1.95);
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.9 });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xe6e2d8, roughness: 0.85 });

  const positions: Array<[number, number, boolean]> = [];
  for (let i = 0; i < 72; i++) {
    const z = -71 + i * 2.0;
    if (Math.abs(z) < 7.0) continue;
    positions.push([-7.05, z, i % 2 === 0], [7.05, z, i % 2 === 0]);
  }

  const darkCount = positions.filter((p) => p[2]).length;
  const lightCount = positions.length - darkCount;
  const darkInst = new THREE.InstancedMesh(geo, darkMat, darkCount);
  const lightInst = new THREE.InstancedMesh(geo, lightMat, lightCount);
  const dummy = new THREE.Object3D();
  let di = 0;
  let li = 0;
  for (const [cx, cz, isDark] of positions) {
    dummy.position.set(cx, 0.08, cz);
    dummy.updateMatrix();
    if (isDark) {
      darkInst.setMatrixAt(di++, dummy.matrix);
    } else {
      lightInst.setMatrixAt(li++, dummy.matrix);
    }
  }
  darkInst.receiveShadow = true;
  lightInst.receiveShadow = true;
  scene.add(darkInst, lightInst);
}

function addZebraCrossings(scene: THREE.Scene): void {
  const stripeGeo = new THREE.PlaneGeometry(0.65, 2.8);
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xeeebe2, roughness: 0.78 });
  const transforms: Array<{ x: number; z: number; rotZ: number }> = [];

  for (const zSign of [-1, 1]) {
    const z = zSign * 7.6;
    for (let sx = -4.2; sx <= 2.6; sx += 1.35) {
      transforms.push({ x: sx, z, rotZ: 0 });
    }
  }
  for (const xSign of [-1, 1]) {
    const x = xSign * 8.4;
    for (let sz = -4.0; sz <= 4.0; sz += 1.35) {
      transforms.push({ x, z: sz, rotZ: Math.PI / 2 });
    }
  }

  const inst = new THREE.InstancedMesh(stripeGeo, stripeMat, transforms.length);
  const dummy = new THREE.Object3D();
  transforms.forEach((t, idx) => {
    dummy.position.set(t.x, 0.032, t.z);
    dummy.rotation.set(-Math.PI / 2, 0, t.rotZ);
    dummy.updateMatrix();
    inst.setMatrixAt(idx, dummy.matrix);
  });
  inst.receiveShadow = true;
  scene.add(inst);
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
): void {
  const ruko = assets.spawnProp('ruko_solo', {
    stucco: wallColor,
    clay: roofColor,
    canvas: roofColor,
  });
  const facingWest = x > 0;
  ruko.position.set(x, 0, z);
  ruko.rotation.y = facingWest ? -Math.PI / 2 : Math.PI / 2;
  ruko.scale.set(d / 11.2, h / 8.8, w / 9.6);
  scene.add(ruko);

  const signX = facingWest ? x - w / 2 - 0.14 : x + w / 2 + 0.14;
  const signRot = facingWest ? -Math.PI / 2 : Math.PI / 2;
  addSignBoard(
    scene,
    signTitle,
    signSub,
    signX,
    Math.min(3.55, h * 0.44),
    z,
    Math.min(d * 0.72, 5.2),
    1.25,
    '#1f2833',
    '#f4d35e',
    signRot,
  );

  colliders.push({
    minX: x - w / 2,
    maxX: x + w / 2,
    minZ: z - d / 2,
    maxZ: z + d / 2,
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

  // Bendera Merah Putih di sebelah Pos Ronda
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

  addSignBoard(scene, 'POS RONDA RW 04', 'Zona Aman Warga Solo', x + 2.08, 2.68, z, 3.3, 0.85, '#8c1d18', '#ffffff', Math.PI / 2);

  colliders.push({
    minX: x - 2.3,
    maxX: x + 2.3,
    minZ: z - 2.3,
    maxZ: z + 2.3,
    height: 4.3,
    label: 'Pos Ronda RW 04',
  });

  return {
    x: x + 1.4,
    y: 2.45,
    z,
    distance: 14,
    soreIntensity: 5.0,
    malamIntensity: 8.2,
    siangIntensity: 2.0,
  };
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

function addStreetDetails(
  scene: THREE.Scene,
  assets: AssetLoader,
  colliders: ColliderBox[],
): { streetBulbMat: THREE.MeshStandardMaterial; lampPositionsZ: number[] } {
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x3a3e44,
    metalness: 0.55,
    roughness: 0.42,
    envMapIntensity: 1.25,
  });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffe6a3,
    emissive: 0xffc857,
    emissiveIntensity: 1.6,
    roughness: 0.25,
  });

  const treeCoords: Array<[number, number]> = [
    [-11.2, 48], [-11.2, 26], [-11.2, -10], [-11.2, -32],
    [11.2, 48], [11.2, 20], [11.2, -14], [11.2, -38],
    [-32, -10], [34, 34], [-35, 36], [36, -44],
  ];

  treeCoords.forEach(([tx, tz], idx) => {
    const tree = assets.spawnProp('pohon_solo');
    tree.position.set(tx, 0, tz);
    tree.rotation.y = (idx * 1.37) % (Math.PI * 2);
    const scale = 0.92 + (idx % 3) * 0.11;
    tree.scale.setScalar(scale);
    scene.add(tree);

    colliders.push({
      minX: tx - 0.52,
      maxX: tx + 0.52,
      minZ: tz - 0.52,
      maxZ: tz + 0.52,
      height: 5.5,
      label: 'Pohon Trembesi',
    });
  });

  // Street lights + overhead Indonesian neighborhood electrical utility wires
  const wireMat = new THREE.MeshBasicMaterial({ color: 0x1b1d22 });
  const lampZ: number[] = [];
  for (let lz = -56; lz <= 56; lz += 22) {
    if (Math.abs(lz) < 8) continue;
    lampZ.push(lz);
    for (const lx of [-8.2, 8.2]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 6.4, 8), poleMat);
      pole.position.set(lx, 3.2, lz);
      pole.castShadow = true;
      scene.add(pole);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.08, 0.1), poleMat);
      arm.position.set(lx + (lx < 0 ? 0.7 : -0.7), 6.0, lz);
      scene.add(arm);

      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.24), bulbMat);
      bulb.position.set(lx + (lx < 0 ? 1.35 : -1.35), 5.9, lz);
      scene.add(bulb);
    }
  }

  // Overhead sagging cables between consecutive lamp poles on each side of Slamet Riyadi
  for (let i = 0; i < lampZ.length - 1; i++) {
    const z0 = lampZ[i];
    const z1 = lampZ[i + 1];
    if (Math.abs(z1 - z0) > 26) continue;
    for (const lx of [-8.2, 8.2]) {
      for (const wireH of [6.15, 6.35]) {
        const midZ = (z0 + z1) * 0.5;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(lx, wireH, z0),
          new THREE.Vector3(lx, wireH - 0.55, midZ),
          new THREE.Vector3(lx, wireH, z1),
        ]);
        const wireGeo = new THREE.TubeGeometry(curve, 6, 0.018, 3, false);
        const wire = new THREE.Mesh(wireGeo, wireMat);
        scene.add(wire);
      }
    }
  }

  return { streetBulbMat: bulbMat, lampPositionsZ: lampZ };
}

function addParkedTraffic(scene: THREE.Scene, assets: AssetLoader, colliders: ColliderBox[]): void {
  // Authentic Solo Becaks parked near neighborhood & market spots
  const becakSpots: Array<[number, number, number]> = [
    [-7.8, 31, 0.18],
    [16.2, 16.5, -Math.PI * 0.6],
    [-21.2, 19.5, Math.PI * 0.45],
  ];
  for (const [bx, bz, rotY] of becakSpots) {
    const becak = assets.spawnProp('becak_solo');
    becak.position.set(bx, 0, bz);
    becak.rotation.y = rotY;
    scene.add(becak);
    colliders.push({
      minX: bx - 0.85,
      maxX: bx + 0.85,
      minZ: bz - 0.85,
      maxZ: bz + 0.85,
      height: 1.6,
      label: 'Becak Solo',
    });
  }

  // Parked Indonesian MPV cars (west curb & side bays, clear of Batara Kresna east railbus track x=4.8..5.9)
  const carSpecs: Array<[number, number, number, string]> = [
    [-5.3, 47, 0, '#7c8b9c'],
    [-5.3, -24, Math.PI, '#78292d'],
    [24.5, 21.5, -Math.PI / 2, '#b8aa8f'],
    [-33.5, -39, Math.PI, '#254b3d'],
  ];
  for (const [cx, cz, rotY, color] of carSpecs) {
    const car = assets.spawnProp('mobil_indo', { car_paint: color });
    car.position.set(cx, 0, cz);
    car.rotation.y = rotY;
    scene.add(car);

    const alignedZ = Math.abs(Math.cos(rotY)) > 0.7;
    const hw = alignedZ ? 0.92 : 2.05;
    const hd = alignedZ ? 2.05 : 0.92;
    colliders.push({
      minX: cx - hw,
      maxX: cx + hw,
      minZ: cz - hd,
      maxZ: cz + hd,
      height: 1.55,
      label: 'Mobil Parkir',
    });
  }
}

function addSoloStreetClutter(scene: THREE.Scene, colliders: ColliderBox[]): void {
  // 1. Terracotta sidewalk planters with lush tropical palms/shrubs
  const potMat = new THREE.MeshStandardMaterial({ color: 0x9b4d32, roughness: 0.82 });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x2c2119, roughness: 0.95 });
  const leafDarkMat = new THREE.MeshStandardMaterial({ color: 0x25592a, roughness: 0.72 });
  const leafBrightMat = new THREE.MeshStandardMaterial({ color: 0x3b7d39, roughness: 0.68 });

  const potGeo = new THREE.CylinderGeometry(0.42, 0.3, 0.56, 10);
  const soilGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.04, 10);
  const bushGeo = new THREE.DodecahedronGeometry(0.48, 1);

  const planterCoords: Array<[number, number]> = [
    [-10.1, 39], [-10.1, 16], [-10.1, -18], [-10.1, -36],
    [10.1, 39], [10.1, -18], [10.1, -34],
  ];
  planterCoords.forEach(([px, pz], idx) => {
    const group = new THREE.Group();
    group.position.set(px, 0, pz);

    const pot = new THREE.Mesh(potGeo, potMat);
    pot.position.y = 0.28;
    pot.receiveShadow = true;
    group.add(pot);

    const soil = new THREE.Mesh(soilGeo, soilMat);
    soil.position.y = 0.55;
    group.add(soil);

    const lower = new THREE.Mesh(bushGeo, leafDarkMat);
    lower.position.y = 0.9;
    lower.scale.set(1.05, 0.85, 1.05);
    group.add(lower);

    const upper = new THREE.Mesh(bushGeo, leafBrightMat);
    upper.position.set(0.05 * ((idx % 2) * 2 - 1), 1.32, 0.04);
    upper.scale.set(0.72, 0.88, 0.72);
    group.add(upper);

    scene.add(group);
    colliders.push({
      minX: px - 0.42,
      maxX: px + 0.42,
      minZ: pz - 0.42,
      maxZ: pz + 0.42,
      height: 1.7,
      label: 'Pot Taman Solo',
    });
  });

  // 2. Twin municipal waste bins along Slamet Riyadi curb
  const binStandMat = new THREE.MeshStandardMaterial({ color: 0x353941, metalness: 0.6, roughness: 0.42 });
  const binGreenMat = new THREE.MeshStandardMaterial({ color: 0x267847, roughness: 0.45, metalness: 0.15 });
  const binGoldMat = new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.45, metalness: 0.15 });
  const binGeo = new THREE.BoxGeometry(0.28, 0.52, 0.28);
  const standGeo = new THREE.CylinderGeometry(0.04, 0.05, 0.88, 6);

  const binSpots: Array<[number, number]> = [
    [-7.85, 36], [7.85, 41], [-7.85, -14], [7.85, -24],
  ];
  for (const [bx, bz] of binSpots) {
    const grp = new THREE.Group();
    grp.position.set(bx, 0, bz);

    const post = new THREE.Mesh(standGeo, binStandMat);
    post.position.y = 0.44;
    grp.add(post);

    const b1 = new THREE.Mesh(binGeo, binGreenMat);
    b1.position.set(0, 0.58, -0.2);
    grp.add(b1);

    const b2 = new THREE.Mesh(binGeo, binGoldMat);
    b2.position.set(0, 0.58, 0.2);
    grp.add(b2);

    scene.add(grp);
    colliders.push({
      minX: bx - 0.34,
      maxX: bx + 0.34,
      minZ: bz - 0.38,
      maxZ: bz + 0.38,
      height: 0.9,
      label: 'Tong Sampah',
    });
  }

  // 3. Javanese teak sidewalk benches
  const teakMat = new THREE.MeshStandardMaterial({ color: 0x6b4326, roughness: 0.68 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x26292e, metalness: 0.65, roughness: 0.4 });
  const benchSpots: Array<[number, number, number]> = [
    [-10.5, 43, Math.PI / 2],
    [-10.5, -24, Math.PI / 2],
    [10.5, -26, -Math.PI / 2],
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
    colliders.push({
      minX: bx - 0.45,
      maxX: bx + 0.45,
      minZ: bz - 0.95,
      maxZ: bz + 0.95,
      height: 0.95,
      label: 'Bangku Taman',
    });
  }

  // 4. Illuminated street-side Solo UMKM & warung blade banners
  const bannerSpecs: Array<[string, string, number, number, string, string]> = [
    ['BATIK SOLO', 'Asli Keraton & Khas Jawa', -12.1, 41, '#5e1924', '#f2cf5b'],
    ['KOPI JAWA', 'Wedang Uwuh & Susu Segar', 12.1, 39, '#1d4430', '#f7d06b'],
    ['SOTO KWALI', 'Khas Pasar Gede', -12.1, -22, '#1a3958', '#ffd56b'],
    ['ES DAWET AYU', 'Segar Murah Meriah', 12.1, -22, '#47254a', '#7be8b3'],
  ];
  for (const [title, sub, x, z, bg, accent] of bannerSpecs) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 3.6, 8), ironMat);
    post.position.set(x, 1.8, z);
    scene.add(post);

    const tex = createSignTexture(title, sub, bg, accent);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.55,
      roughness: 0.35,
    });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 2.25), mat);
    sign.position.set(x + (x < 0 ? 0.55 : -0.55), 2.85, z);
    scene.add(sign);

    colliders.push({
      minX: x - 0.25,
      maxX: x + 0.25,
      minZ: z - 0.25,
      maxZ: z + 0.25,
      height: 3.6,
      label: title,
    });
  }
}

