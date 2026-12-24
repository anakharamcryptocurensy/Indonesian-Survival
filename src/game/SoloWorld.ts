import * as THREE from 'three';
import type { AssetLoader } from './AssetLoader.ts';
import {
  createAsphaltTexture,
  createGroundTexture,
  createShopFacadeTexture,
  createSidewalkTexture,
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
}

export function buildSoloWorld(scene: THREE.Scene, assets: AssetLoader): SoloWorldRefs {
  const colliders: ColliderBox[] = [];
  const interactables: InteractableZone[] = [];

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

  // World bounds (-76..+76)
  const grassTex = createGroundTexture();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(170, 170),
    new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.95 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Main North-South Boulevard: Jl. Slamet Riyadi (x = -7..+7, z = -74..+74)
  const roadTex = createAsphaltTexture();
  const mainRoad = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 152),
    new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.88 }),
  );
  mainRoad.rotation.x = -Math.PI / 2;
  mainRoad.position.set(0, 0.02, 0);
  mainRoad.receiveShadow = true;
  scene.add(mainRoad);

  // Cross Avenue East-West (Pasar Gede <-> Pos Ronda Kampung)
  const crossTex = roadTex.clone();
  crossTex.needsUpdate = true;
  crossTex.repeat.set(1, 12);
  const crossRoad = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 148),
    new THREE.MeshStandardMaterial({ map: crossTex, roughness: 0.88 }),
  );
  crossRoad.rotation.x = -Math.PI / 2;
  crossRoad.rotation.z = Math.PI / 2;
  crossRoad.position.set(0, 0.018, 0);
  crossRoad.receiveShadow = true;
  scene.add(crossRoad);

  // Batara Kresna Railbus Track along east side of Jl. Slamet Riyadi (x = 5.4)
  const railMat = new THREE.MeshStandardMaterial({ color: 0x7b8088, metalness: 0.75, roughness: 0.35 });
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

  // Wide Solo Sidewalks along Slamet Riyadi
  const sidewalkTex = createSidewalkTexture();
  const sidewalkMat = new THREE.MeshStandardMaterial({ map: sidewalkTex, roughness: 0.9 });
  for (const sx of [-9.5, 9.5]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(5, 0.14, 150), sidewalkMat);
    walk.position.set(sx, 0.07, 0);
    walk.receiveShadow = true;
    scene.add(walk);
  }

  // Iconic Landmark 1: Gapura Keraton Solo (Grand Arch on Jl. Slamet Riyadi, z = 38)
  const gapura = assets.spawnProp('gapura_solo');
  gapura.position.set(0, 0, 38);
  scene.add(gapura);
  addBoxCollider(-4.9, 38, 1.8, 1.8, 7.6, 'Gapura Kiri');
  addBoxCollider(4.9, 38, 1.8, 1.8, 7.6, 'Gapura Kanan');
  addSignBoard(scene, 'SUGENG RAWUH', 'KOTA SURAKARTA (SOLO)', 0, 4.9, 38.6, 5.4, 1.5, '#1b5e96', '#f4d35e');

  // Iconic Landmark 2: Angkringan Hik Pak Karjo (x = 16, z = 28)
  const angkringanPos = new THREE.Vector3(16, 0, 28);
  const angkringan = assets.spawnProp('angkringan');
  angkringan.position.copy(angkringanPos);
  angkringan.rotation.y = -Math.PI / 2;
  scene.add(angkringan);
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

  // Iconic Landmark 3: Kawasan Pasar Gede Solo (East Side, x = 28, z = 12)
  const pasarWorkPos = new THREE.Vector3(21, 0, 12);
  const pasarCourtyard = new THREE.Mesh(
    new THREE.BoxGeometry(16, 0.06, 18),
    new THREE.MeshStandardMaterial({ color: 0xa49b8f, roughness: 0.92 }),
  );
  pasarCourtyard.position.set(20, 0.03, 12);
  pasarCourtyard.receiveShadow = true;
  scene.add(pasarCourtyard);
  buildIndonesianBuilding(scene, colliders, 32, 16, 16, 11, 7.2, '#e2d3b8', '#9c4228', 'PASAR GEDE SOLO', 'Pusat Perdagangan Rakyat');
  // Pasar canopy & work crates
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
  buildPosRonda(scene, colliders, -25, 15);
  interactables.push({
    id: 'posronda',
    label: 'Pos Ronda RW 04 (Aman / Serahkan Bukti)',
    x: -22.2,
    z: 15,
    radius: 4.0,
    kind: 'posronda',
  });

  // Iconic Landmark 5: Gudang Logistik Kartel (Northeast, x = 30, z = -28)
  const dossierPos = new THREE.Vector3(26.5, 0, -24);
  buildIndonesianBuilding(scene, colliders, 32, -32, 13, 10, 6.4, '#8d9299', '#384047', 'GUDANG KARTEL PROYEK', 'Dilarang Masuk Tanpa Izin');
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

  // Iconic Landmark 6: Pendopo Joglo Balai Kota Solo (North Center, x = 0, z = -50)
  const balaiKotaPos = new THREE.Vector3(0, 0, -48);
  const pendopo = assets.spawnProp('pendopo_solo');
  pendopo.position.set(0, 0, -52);
  scene.add(pendopo);
  addBoxCollider(0, -52, 15.6, 13.6, 8.8, 'Pendopo Balai Kota Solo');
  addSignBoard(scene, 'BALAI KOTA SURAKARTA', 'Markas Penguasa Wilayah Solo', 0, 4.7, -45.2, 6.2, 1.35, '#6b1a1a', '#f5d26b');

  // Plaza courtyard floor in front of Balai Kota
  const plaza = new THREE.Mesh(
    new THREE.BoxGeometry(30, 0.08, 22),
    new THREE.MeshStandardMaterial({ color: 0xb9aa96, roughness: 0.9 }),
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
  const gateRoad = new THREE.Mesh(
    new THREE.BoxGeometry(10, 0.03, 52),
    new THREE.MeshStandardMaterial({ color: 0x3b3d42, roughness: 0.9 }),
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

  // Surrounding Solo Shophouses (Ruko Slamet Riyadi) & Kampung Houses
  const rukoSpecs: Array<[number, number, number, number, number, string, string, string, string]> = [
    [-22, 40, 12, 10, 7.5, '#e8dcc4', '#a1442a', 'TOKO BATIK LAWEYAN', 'Batik Asli Solo'],
    [22, 44, 13, 10, 8.0, '#d7e2d5', '#2c5f58', 'WARUNG SOTO MBOK SRI', 'Kuliner Nusantara'],
    [-23, -18, 12, 12, 8.2, '#e6cfb2', '#873328', 'APOTEK & JAMU SEHAT', 'Sedia Jamu Tolak Capek'],
    [22, -11, 11, 9, 6.8, '#cfd6de', '#334663', 'KANTOR DINAS PROYEK', 'Perizinan Wilayah'],
    [-46, 20, 12, 14, 5.2, '#dfd3be', '#8f3f25', 'PERKAMPUNGAN WARGA', 'RW 04 Surakarta'],
    [-46, -15, 13, 14, 5.8, '#d8c9b0', '#7c3923', 'RUMAH RAKYAT', 'Solo Berseri'],
    [48, -14, 14, 16, 7.8, '#d3cec4', '#4e545c', 'PABRIK TEKSTIL LAMA', 'Kawasan Industri'],
  ];

  for (const [x, z, w, d, h, wall, roof, title, sub] of rukoSpecs) {
    buildIndonesianBuilding(scene, colliders, x, z, w, d, h, wall, roof, title, sub);
  }

  // Slamet Riyadi Street Lamps & Tropical Trembesi Trees
  addStreetDetails(scene, colliders);

  // World Perimeter Fence / Hedges
  addBoxCollider(0, -76, 154, 4, 5, 'Batas Utara');
  addBoxCollider(0, 76, 154, 4, 5, 'Batas Selatan');
  addBoxCollider(-76, 0, 4, 154, 5, 'Batas Barat');
  addBoxCollider(76, 0, 4, 154, 5, 'Batas Timur');

  // Glowing Mission Waypoint Beacon
  const beaconRing = new THREE.Mesh(
    new THREE.RingGeometry(1.4, 2.0, 28),
    new THREE.MeshBasicMaterial({ color: 0xf4cf58, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
  );
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.set(19.2, 0.08, 11.8);
  scene.add(beaconRing);

  const beaconBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 1.35, 11, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xf4cf58,
      transparent: true,
      opacity: 0.18,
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
  };
}

function buildIndonesianBuilding(
  scene: THREE.Scene,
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
  const facadeTex = createShopFacadeTexture(wallColor);
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.85 }),
  );
  body.position.set(x, h / 2, z);
  body.castShadow = true;
  body.receiveShadow = true;
  scene.add(body);

  // Limasan / pyramid terracotta roof
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.6, 4),
    new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.82 }),
  );
  roof.rotation.y = Math.PI / 4;
  roof.position.set(x, h + 1.3, z);
  roof.castShadow = true;
  scene.add(roof);

  // Face sign toward main road (x = 0)
  const facingWest = x > 0;
  const signX = facingWest ? x - w / 2 - 0.08 : x + w / 2 + 0.08;
  const signRot = facingWest ? -Math.PI / 2 : Math.PI / 2;
  addSignBoard(scene, signTitle, signSub, signX, Math.min(3.5, h * 0.55), z, Math.min(d * 0.8, 5.2), 1.3, '#1f2833', '#f4d35e', signRot);

  colliders.push({
    minX: x - w / 2,
    maxX: x + w / 2,
    minZ: z - d / 2,
    maxZ: z + d / 2,
    height: h + 2,
    label: signTitle,
  });
}

function buildPosRonda(scene: THREE.Scene, colliders: ColliderBox[], x: number, z: number): void {
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x694225, roughness: 0.85 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x9c4228, roughness: 0.85 });

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 0.35, 4.4),
    new THREE.MeshStandardMaterial({ color: 0x9e9589, roughness: 0.92 }),
  );
  base.position.set(x, 0.175, z);
  base.receiveShadow = true;
  scene.add(base);

  for (const px of [-1.8, 1.8]) {
    for (const pz of [-1.8, 1.8]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.7, 0.22), woodMat);
      post.position.set(x + px, 1.5, z + pz);
      post.castShadow = true;
      scene.add(post);
    }
  }

  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.5, 1.6, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.set(x, 3.6, z);
  roof.castShadow = true;
  scene.add(roof);

  // Bendera Merah Putih di sebelah Pos Ronda
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 5.4, 8), new THREE.MeshStandardMaterial({ color: 0xdddddd }));
  pole.position.set(x + 2.8, 2.7, z - 2.1);
  scene.add(pole);
  const redFlag = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 0.05), new THREE.MeshStandardMaterial({ color: 0xd92525 }));
  redFlag.position.set(x + 3.55, 5.1, z - 2.1);
  scene.add(redFlag);
  const whiteFlag = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 0.05), new THREE.MeshStandardMaterial({ color: 0xf7f5f0 }));
  whiteFlag.position.set(x + 3.55, 4.65, z - 2.1);
  scene.add(whiteFlag);

  addSignBoard(scene, 'POS RONDA RW 04', 'Zona Aman Warga Solo', x + 2.25, 2.6, z, 3.4, 0.9, '#8c1d18', '#ffffff', Math.PI / 2);

  colliders.push({
    minX: x - 2.2,
    maxX: x + 2.2,
    minZ: z - 2.2,
    maxZ: z + 2.2,
    height: 4.0,
    label: 'Pos Ronda RW 04',
  });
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

function addStreetDetails(scene: THREE.Scene, colliders: ColliderBox[]): void {
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b6e32, roughness: 0.85 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3e44, metalness: 0.5, roughness: 0.5 });
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffe6a3, emissive: 0xffc857, emissiveIntensity: 1.6 });

  const treeCoords: Array<[number, number]> = [
    [-11.2, 48], [-11.2, 26], [-11.2, -10], [-11.2, -32],
    [11.2, 48], [11.2, 20], [11.2, -14], [11.2, -38],
    [-32, -10], [34, 34], [-35, 36], [36, -44],
  ];

  for (const [tx, tz] of treeCoords) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 3.6, 6), trunkMat);
    trunk.position.set(tx, 1.8, tz);
    trunk.castShadow = true;
    scene.add(trunk);

    const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(2.3, 0), leafMat);
    canopy.scale.set(1.25, 0.82, 1.25);
    canopy.position.set(tx, 4.4, tz);
    canopy.castShadow = true;
    scene.add(canopy);

    colliders.push({
      minX: tx - 0.5,
      maxX: tx + 0.5,
      minZ: tz - 0.5,
      maxZ: tz + 0.5,
      height: 5,
      label: 'Pohon Trembesi',
    });
  }

  for (let lz = -56; lz <= 56; lz += 22) {
    if (Math.abs(lz) < 8) continue;
    for (const lx of [-8.2, 8.2]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 6.2, 8), poleMat);
      pole.position.set(lx, 3.1, lz);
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
}
