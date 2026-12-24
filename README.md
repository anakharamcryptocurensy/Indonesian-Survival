# Indonesian Survival

Game petualangan *survival action-adventure* 3D bergaya *GTA San Andreas* berlatar Indonesia — memulai perjalanan dari rakyat jelata di **Kota Solo** hingga revolusi menggulingkan penguasa korup menuju **Jakarta**.

## Fitur Prototipe Wilayah 1 (Kota Solo — Web Playable)

- **Dunia 3D Kota Solo:** Koridor **Jl. Slamet Riyadi** beserta rel kereta *Batara Kresna*, **Gapura Keraton**, **Pasar Gede**, **Angkringan Hik Pak Karjo**, **Pos Ronda RW 04**, **Gudang Kartel**, **Pendopo Balai Kota Solo**, dan **Gerbang Barat Menuju Jakarta (540 KM)**.
- **Aset 3D `.glb` Khusus:** Karakter beranimasi (*Satria*, *Warga Solo*, *Preman Pasar*, *Oknum Aparat*, *Bos Juragan Kartono*), *Motor Bebek Nusantara*, *Gerobak Angkringan*, *Gapura Keraton*, dan *Pendopo Joglo* dibuat melalui skrip parametrik [`bob`](assets-src/).
- **Mekanik Survival & Ekonomi:** Bar Darah, Kenyang, Tenaga, dompet Rupiah (`Rp`), kerja serabutan angkut karung di Pasar Gede, serta beli Nasi Kucing / Wedang Jahe di Angkringan.
- **Pertarungan Fisik & Sistem DPO:** Pukulan cepat, tendangan berat (*knockback* + *hit-stop*), menghindar (*dodge*), naik/turun Motor Bebek, sistem kejaran **DPO Oknum (Bintang 1–3)**, dan pertarungan bos 2 fase melawan **Juragan Kartono**.
- **Kontrol Ganda:** Mendukung **Keyboard & Mouse** di browser sekaligus mode **Virtual Joystick & Tombol Sentuh** untuk persiapan porting ke **Android APK**.

## Kontrol Permainan

| Aksi | Keyboard / Mouse | Layar Sentuh (HP Touch) |
| :--- | :--- | :--- |
| Gerak / Kemudi Motor | `W A S D` / Panah | Joystick Kiri |
| Lari Cepat | `Shift` | Tombol `LARI` |
| Pukul Cepat | `Klik Kiri` / `J` | Tombol `PUKUL` |
| Tendang Kuat | `K` | Tombol `TENDANG` |
| Menghindar / Rem Motor | `Spasi` | Tombol `HINDAR` |
| Naik / Turun Motor | `F` | Tombol `MOTOR` |
| Kerja / Makan / Interaksi | `E` | Tombol `AKSI` |
| Putar Kamera | Seret Mouse | Seret Layar |
| Peta Solo → Jakarta | `M` | Tombol `Peta (M)` |

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

## Build Produksi

```bash
npm run build
```

## Rencana Pengembangan Selanjutnya

1. **Tahap 2 — Ekspansi Rute Jawa:** Penambahan wilayah Pantura/Semarang dan misi pengumpulan dukungan rakyat lintas daerah.
2. **Tahap 3 — Puncak Jakarta & Istana:** Arena Sudirman–Thamrin, Parlemen, dan pertarungan akhir menuju kursi Presiden.
3. **Tahap 4 — Packaging Android `.apk`:** Membungkus proyek web dengan Capacitor / Android SDK + Gradle.
