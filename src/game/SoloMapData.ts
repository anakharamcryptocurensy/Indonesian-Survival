import type { WeaponDef, WeaponId } from './types.ts';

/**
 * Skala dunia game Kota Surakarta (Solo):
 * - Sumbu X: Barat (-) ke Timur (+) [-150 .. +150]
 * - Sumbu Z: Utara (-) ke Selatan (+) [-145 .. +145]
 * Referensi geografi nyata Surakarta (WGS84 -> skala ~1:6.8 m pusat kota):
 * - Jl. Slamet Riyadi + Rel Batara Kresna + Solo Citywalk membentang Barat-Timur (z = 26)
 * - Jl. Jenderal Sudirman membentang Utara-Selatan (x = 18) membelah Balai Kota / Vastenburg / Pasar Gede / Keraton
 * - Sungai Kali Pepe mengalir Barat-Timur (z = -34) di antara Solo Balapan & Pasar Gede
 */

export const WORLD_BOUNDS = {
  minX: -144,
  maxX: 144,
  minZ: -138,
  maxZ: 138,
} as const;

export const KALI_PEPE_Z = -34;
export const KALI_PEPE_HALF_W = 4.6;

export interface SoloRoadDef {
  id: string;
  name: string;
  axis: 'x' | 'z';
  coord: number; // z if axis==='x', x if axis==='z'
  width: number;
  min: number;
  max: number;
}

export const SOLO_ROADS: SoloRoadDef[] = [
  // Jalan Timur-Barat (axis 'x', memanjang X pada Z tetap)
  { id: 'monginsidi', name: 'Jl. Wolter Monginsidi — A. Yani', axis: 'x', coord: -96, width: 11, min: -136, max: 136 },
  { id: 'urip', name: 'Jl. Urip Sumohardjo', axis: 'x', coord: -52, width: 12, min: -136, max: 136 },
  { id: 'ronggowarsito', name: 'Jl. Ronggowarsito — Mayor Kusmanto', axis: 'x', coord: -12, width: 10, min: -128, max: 128 },
  { id: 'slamet_riyadi', name: 'Jl. Brigjen Slamet Riyadi', axis: 'x', coord: 26, width: 12.6, min: -142, max: 136 },
  { id: 'radjiman', name: 'Jl. Dr. Radjiman — Jl. Veteran', axis: 'x', coord: 78, width: 11, min: -136, max: 136 },

  // Jalan Utara-Selatan (axis 'z', memanjang Z pada X tetap)
  { id: 'adisucipto', name: 'Jl. Adi Sucipto — Jl. Bhayangkara', axis: 'z', coord: -92, width: 11.5, min: -128, max: 126 },
  { id: 'diponegoro_gatsu', name: 'Jl. Diponegoro — Koridor Gatot Subroto', axis: 'z', coord: -34, width: 10.5, min: -122, max: 126 },
  { id: 'sudirman', name: 'Jl. Jenderal Sudirman', axis: 'z', coord: 18, width: 14, min: -128, max: 126 },
  { id: 'kapten_mulyadi', name: 'Jl. Kapten Mulyadi — Sudiroprajan', axis: 'z', coord: 92, width: 11.5, min: -128, max: 126 },
];

export const SOLO_BRIDGES_X = [-92, -34, 18, 92] as const;

export const SOLO_LANDMARKS = {
  playerStart: { x: 18, z: 14 },
  bundaranGladag: { x: 18, z: 26, name: 'Bundaran Gladag — Monumen Slamet Riyadi' },
  balaiKota: { x: -1, z: -12, name: 'Balai Kota Surakarta' },
  bentengVastenburg: { x: 43, z: 5, name: 'Benteng Vastenburg (1745)' },
  pasarGede: { x: 34, z: -56, name: 'Pasar Gede Hardjonagoro' },
  pasarGedeWork: { x: 24, z: -47 },
  angkringan: { x: 8, z: -22, name: 'Angkringan Hik Pak Karjo' },
  gudangKartel: { x: 64, z: -69, name: 'Gudang Kartel Sudiroprajan' },
  gudangDossier: { x: 56, z: -61 },
  posRonda: { x: -14, z: 44, name: 'Pos Ronda RW 04 Kauman' },
  puraMangkunegaran: { x: -48, z: -14, name: 'Pura Mangkunegaran' },
  tamanSriwedari: { x: -64, z: 48, name: 'Taman Sriwedari & Radya Pustaka' },
  lojiGandrung: { x: -114, z: 46, name: 'Loji Gandrung (Rumah Dinas)' },
  stadionManahan: { x: -112, z: -114, name: 'Kawasan Stadion Manahan' },
  soloBalapan: { x: 18, z: -116, name: 'Stasiun Solo Balapan' },
  masjidZayed: { x: 62, z: -114, name: 'Masjid Raya Sheikh Zayed Solo' },
  alunAlunUtara: { x: 18, z: 62, name: 'Alun-Alun Utara Keraton' },
  pasarKlewer: { x: -6, z: 86, name: 'Pasar Klewer Solo' },
  keratonSurakarta: { x: 18, z: 112, name: 'Keraton Kasunanan Surakarta' },
  dapurMbg: { x: -66, z: 96, name: 'Dapur SPPG MBG Penumping' },
  koperasiMerahPutih: { x: 112, z: 54, name: 'Gedung Koperasi Merah Putih (KDKMP)' },
  puskesmasPenumping: { x: -112, z: 66, name: 'Puskesmas Penumping Laweyan' },
  tanggulKaliPepe: { x: -34, z: -26, name: 'Jembatan & Tanggul Kali Pepe' },
  tamanPjuManahan: { x: -64, z: -72, name: 'Taman & PJU Jl. Adi Sucipto' },
  jakartaGate: { x: -134, z: 26, name: 'Gerbang Barat Purwosari (Arah Jakarta)' },
} as const;

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  fists: {
    id: 'fists',
    name: 'Tangan Kosong (Silat)',
    shortName: 'Silat',
    lightDamage: 18,
    heavyDamage: 34,
    reach: 2.25,
    cooldown: 0.36,
    ranged: false,
    desc: 'Pukulan cepat & tendangan silat Nusantara.',
  },
  pentungan: {
    id: 'pentungan',
    name: 'Pentungan Kayu Ronda',
    shortName: 'Pentung',
    lightDamage: 27,
    heavyDamage: 46,
    reach: 2.65,
    cooldown: 0.39,
    ranged: false,
    desc: 'Pentungan kayu jati Pos Ronda RW 04. Cepat dan mantap.',
  },
  bambu_runcing: {
    id: 'bambu_runcing',
    name: 'Bambu Runcing Rakyat',
    shortName: 'Bambu',
    lightDamage: 36,
    heavyDamage: 58,
    reach: 3.15,
    cooldown: 0.44,
    ranged: false,
    desc: 'Senjata juang berjangkauan jauh khas pejuang Solo.',
  },
  linggis: {
    id: 'linggis',
    name: 'Linggis Baja Proyek',
    shortName: 'Linggis',
    lightDamage: 44,
    heavyDamage: 72,
    reach: 2.8,
    cooldown: 0.5,
    ranged: false,
    desc: 'Baja berat pembongkar beton fiktif & tameng preman proyek.',
  },
  ketapel: {
    id: 'ketapel',
    name: 'Ketapel Kelereng Taktis',
    shortName: 'Ketapel',
    lightDamage: 28,
    heavyDamage: 50,
    reach: 22.0,
    cooldown: 0.42,
    ranged: true,
    desc: 'Tembakan kelereng jarak jauh; tekan K untuk tembakan tiga sebar.',
  },
};

export const WEAPON_ORDER: WeaponId[] = ['fists', 'pentungan', 'bambu_runcing', 'linggis', 'ketapel'];

export interface RoadJunction {
  x: number;
  z: number;
  ewId: string;
  nsId: string;
  ewWidth: number;
  nsWidth: number;
  isRoundabout: boolean;
}

export interface SidewalkSegment {
  id: string;
  axis: 'x' | 'z';
  x: number;
  z: number;
  length: number;
  width: number;
}

export const GLADAG_CENTER = { x: 18, z: 26, outerR: 13.0, innerR: 3.4 } as const;

export const SOLO_JUNCTIONS: RoadJunction[] = (() => {
  const ewRoads = SOLO_ROADS.filter((r) => r.axis === 'x');
  const nsRoads = SOLO_ROADS.filter((r) => r.axis === 'z');
  const list: RoadJunction[] = [];
  for (const ew of ewRoads) {
    for (const ns of nsRoads) {
      if (ns.coord >= ew.min && ns.coord <= ew.max && ew.coord >= ns.min && ew.coord <= ns.max) {
        list.push({
          x: ns.coord,
          z: ew.coord,
          ewId: ew.id,
          nsId: ns.id,
          ewWidth: ew.width,
          nsWidth: ns.width,
          isRoundabout: ns.coord === GLADAG_CENTER.x && ew.coord === GLADAG_CENTER.z,
        });
      }
    }
  }
  return list;
})();

export function getRoadSegments(road: SoloRoadDef): Array<{ start: number; end: number }> {
  const cuts: Array<[number, number]> = [];
  const crossRoads = SOLO_ROADS.filter((r) => r.axis !== road.axis);
  for (const c of crossRoads) {
    if (c.coord >= road.min && c.coord <= road.max && road.coord >= c.min && road.coord <= c.max) {
      const isGladag =
        (road.id === 'slamet_riyadi' && c.id === 'sudirman') ||
        (road.id === 'sudirman' && c.id === 'slamet_riyadi');
      const halfSpan = isGladag ? GLADAG_CENTER.outerR : c.width * 0.5;
      cuts.push([c.coord - halfSpan, c.coord + halfSpan]);
    }
  }
  if (road.axis === 'z') {
    cuts.push([KALI_PEPE_Z - (KALI_PEPE_HALF_W + 0.9), KALI_PEPE_Z + (KALI_PEPE_HALF_W + 0.9)]);
  }
  cuts.sort((a, b) => a[0] - b[0]);

  const segments: Array<{ start: number; end: number }> = [];
  let cursor = road.min;
  for (const [c0, c1] of cuts) {
    if (c0 > cursor + 0.5) {
      segments.push({ start: cursor, end: c0 });
    }
    cursor = Math.max(cursor, c1);
  }
  if (road.max > cursor + 0.5) {
    segments.push({ start: cursor, end: road.max });
  }
  return segments;
}

export const SOLO_SIDEWALK_SEGMENTS: SidewalkSegment[] = (() => {
  const list: SidewalkSegment[] = [];
  const slametSplits: Array<[number, number, string]> = [
    [-140, -98.4, 'barat_manahan'],
    [-85.6, -40.0, 'laweyan_sriwedari'],
    [-28.0, 4.4, 'ngarsopuro_kauman'],
    [31.6, 85.6, 'gladag_pasarkliwon'],
    [98.4, 134.0, 'sudiroprajan_timur'],
  ];
  for (const [x0, x1, tag] of slametSplits) {
    const len = x1 - x0;
    const cx = (x0 + x1) * 0.5;
    list.push({ id: `citywalk_${tag}`, axis: 'x', x: cx, z: 36.4, length: len, width: 4.2 });
    list.push({ id: `northwalk_${tag}`, axis: 'x', x: cx, z: 18.0, length: len, width: 3.0 });
  }

  // Trotoar Barat & Timur Jl. Jend. Sudirman (terpotong bersih di persimpangan & Kali Pepe)
  const sudirmanSplits: Array<[number, number, string]> = [
    [-108, -102.0, 'balapan_utara'],
    [-90.0, -58.4, 'balapan_urip'],
    [-45.6, -39.6, 'pasar_kali_utara'],
    [-28.4, -17.4, 'kalipepe_balaikota'],
    [-6.6, 12.6, 'balaikota_gladag'],
    [39.4, 72.0, 'alun_utara'],
    [84.0, 100.0, 'alun_keraton'],
  ];
  for (const [z0, z1, tag] of sudirmanSplits) {
    const len = z1 - z0;
    const cz = (z0 + z1) * 0.5;
    list.push({ id: `sudirman_w_${tag}`, axis: 'z', x: 9.8, z: cz, length: len, width: 2.0 });
    list.push({ id: `sudirman_e_${tag}`, axis: 'z', x: 26.2, z: cz, length: len, width: 2.0 });
  }

  return list;
})();

export function isPointOnRoadOrCanal(x: number, z: number, margin = 2.0): boolean {
  if (Math.abs(z - KALI_PEPE_Z) <= KALI_PEPE_HALF_W + margin) return true;
  if (Math.abs(x - 18) < 12 + margin && Math.abs(z - 26) < 12 + margin) return true; // Bundaran Gladag
  if (Math.abs(x - 18) < 18 + margin && z > 46 && z < 78) return true; // Alun-Alun Utara
  for (const r of SOLO_ROADS) {
    if (r.axis === 'x') {
      if (Math.abs(z - r.coord) <= r.width * 0.5 + margin && x >= r.min - margin && x <= r.max + margin) {
        return true;
      }
    } else if (Math.abs(x - r.coord) <= r.width * 0.5 + margin && z >= r.min - margin && z <= r.max + margin) {
      return true;
    }
  }
  return false;
}

export function resolveSoloLocationName(x: number, z: number): string {
  if (Math.hypot(x - 18, z - 26) < 16) return 'Bundaran Gladag — Monumen Slamet Riyadi';
  if (Math.hypot(x - -1, z - -12) < 18) return 'Balai Kota Surakarta — Jl. Jend. Sudirman';
  if (Math.hypot(x - 43, z - 5) < 20) return 'Benteng Vastenburg — Kedung Lumbu';
  if (Math.hypot(x - 32, z - -55) < 22) return 'Pasar Gede Hardjonagoro — Sudiroprajan';
  if (Math.hypot(x - 64, z - -69) < 18) return 'Gudang Kartel — Jl. Urip Sumohardjo';
  if (Math.hypot(x - 8, z - -22) < 12) return 'Angkringan Pak Karjo — Sudirman';
  if (Math.hypot(x - -48, z - -14) < 20) return 'Pura Mangkunegaran — Keprabon';
  if (Math.hypot(x - -64, z - 48) < 22) return 'Taman Sriwedari & Radya Pustaka';
  if (Math.hypot(x - -114, z - 46) < 18) return 'Loji Gandrung — Jl. Slamet Riyadi';
  if (Math.hypot(x - -112, z - -114) < 26) return 'Kawasan Stadion Manahan — Banjarsari';
  if (Math.hypot(x - 18, z - -116) < 22) return 'Stasiun Solo Balapan — Kestalan';
  if (Math.hypot(x - 62, z - -114) < 22) return 'Masjid Raya Sheikh Zayed — Gilingan';
  if (Math.hypot(x - 18, z - 62) < 20) return 'Alun-Alun Utara — Keraton Surakarta';
  if (Math.hypot(x - -6, z - 86) < 16) return 'Pasar Klewer — Gajahan';
  if (Math.hypot(x - 18, z - 112) < 22) return 'Keraton Kasunanan Surakarta Hadiningrat';
  if (Math.hypot(x - -66, z - 96) < 18) return 'Dapur SPPG MBG Penumping — Laweyan';
  if (Math.hypot(x - 112, z - 54) < 18) return 'Gedung Koperasi Merah Putih — Solo Timur';
  if (Math.hypot(x - -112, z - 66) < 16) return 'Puskesmas Penumping — Laweyan';
  if (Math.hypot(x - -34, z - -28) < 14) return 'Jembatan & Tanggul Kali Pepe';
  if (Math.hypot(x - -64, z - -72) < 16) return 'Taman Kota & PJU Manahan';
  if (x < -122 && Math.abs(z - 26) < 18) return 'Gerbang Barat Purwosari (Arah Jakarta)';

  // Dynamic road matching
  if (Math.abs(z - KALI_PEPE_Z) < 6.5) return 'Jembatan & Bantaran Kali Pepe — Solo';
  if (Math.abs(z - 26) < 11) return 'Jl. Brigjen Slamet Riyadi & Solo Citywalk';
  if (Math.abs(x - 18) < 9) return 'Jl. Jenderal Sudirman — Kota Solo';
  if (Math.abs(x - -34) < 8) return z > 26 ? 'Koridor Gatot Subroto (Gatsu) — Solo' : 'Jl. Diponegoro — Ngarsopuro';
  if (Math.abs(z - -52) < 8) return 'Jl. Urip Sumohardjo — Solo';
  if (Math.abs(z - -96) < 8) return 'Jl. Wolter Monginsidi — Jl. A. Yani';
  if (Math.abs(z - 78) < 8) return 'Jl. Dr. Radjiman — Jl. Veteran';
  if (Math.abs(x - -92) < 8) return 'Jl. Adi Sucipto — Bhayangkara';
  if (Math.abs(x - 92) < 8) return 'Jl. Kapten Mulyadi — Pasar Kliwon';
  return 'Permukiman Kampung Kota Surakarta';
}
