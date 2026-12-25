import {
  KALI_PEPE_Z,
  SOLO_LANDMARKS,
  SOLO_ROADS,
  WORLD_BOUNDS,
  resolveSoloLocationName,
} from '../game/SoloMapData.ts';
import type {
  EnemyEntity,
  FasumProgress,
  InteractableZone,
  MissionStage,
  PlayerState,
  VehicleEntity,
  VehicleKind,
  WeaponId,
} from '../game/types.ts';

export interface ShopItem {
  id: string;
  name: string;
  desc: string;
  price: number;
  hungerGain: number;
  hpGain: number;
  staminaGain: number;
}

export const ANGKRINGAN_MENU: ShopItem[] = [
  {
    id: 'nasi_kucing',
    name: 'Nasi Kucing + Gorengan (2x)',
    desc: '+38 Kenyang · +15 Darah',
    price: 4000,
    hungerGain: 38,
    hpGain: 15,
    staminaGain: 15,
  },
  {
    id: 'wedang_jahe',
    name: 'Wedang Jahe Hangat Khas Solo',
    desc: '+20 Darah · +50 Tenaga · +10 Kenyang',
    price: 3000,
    hungerGain: 10,
    hpGain: 20,
    staminaGain: 50,
  },
  {
    id: 'sate_usus',
    name: 'Sate Usus + Es Teh Manis',
    desc: '+45 Kenyang · +25 Darah',
    price: 6000,
    hungerGain: 45,
    hpGain: 25,
    staminaGain: 25,
  },
  {
    id: 'paket_komplit',
    name: 'Paket Hik Komplit Rakyat',
    desc: '+75 Kenyang · +55 Darah · Penuh Tenaga',
    price: 10000,
    hungerGain: 75,
    hpGain: 55,
    staminaGain: 100,
  },
];

export const MISSION_TEXT: Record<MissionStage, { chapter: string; title: string; desc: string }> = {
  work_pasar: {
    chapter: 'BABAK 1 · SURAKARTA',
    title: 'Cari Nafkah di Pasar Gede',
    desc: 'Pergi ke penanda emas di Pasar Gede Hardjonagoro (utara) lalu tekan E untuk kerja (+Rp 15.000).',
  },
  eat_angkringan: {
    chapter: 'BABAK 1 · SURVIVAL SOLO',
    title: 'Isi Tenaga di Angkringan',
    desc: 'Singgah ke Angkringan Pak Karjo di Jl. Jend. Sudirman dan beli makan pakai E agar kuat bertarung.',
  },
  clear_pungli: {
    chapter: 'BABAK 1 · REBUT HATI WARGA',
    title: 'Berantas Preman Pungli Pasar',
    desc: 'Kalahkan 3 Preman Pemalak Pasar Gede! Ambil Pentungan / Bambu Runcing & tekan Spasi untuk melompat.',
  },
  steal_dossier: {
    chapter: 'BABAK 2 · MEMBONGKAR KORUPSI',
    title: 'Ambil Bukti di Gudang Kartel',
    desc: 'Naik Mobil/Motor/Sepeda (F) ke Gudang Kartel Jl. Urip Sumohardjo (timur Pasar Gede) dan ambil Dokumen Suap (E).',
  },
  deliver_posronda: {
    chapter: 'BABAK 2 · DIBURU OKNUM',
    title: 'Kabur ke Pos Ronda RW 04',
    desc: 'Bawa dokumen suap ke Pos Ronda RW 04 Kauman (barat Bundaran Gladag) untuk menyebarkan skandal!',
  },
  boss_solo: {
    chapter: 'BABAK 3 · BOS PERTAMA SOLO',
    title: 'Tumbangkan Juragan Kartono',
    desc: 'Serbu halaman Pendopo Balai Kota Surakarta (Jl. Sudirman) dan kalahkan Juragan Kartono!',
  },
  mbg_inspect: {
    chapter: 'BABAK 4 · SKANDAL DANA MBG',
    title: 'Audit Dapur SPPG MBG Penumping',
    desc: 'Menuju Dapur SPPG MBG Penumping (barat daya, Jl. Dr. Radjiman) dan tekan E untuk memeriksa pemangkasan porsi gizi.',
  },
  mbg_confront: {
    chapter: 'BABAK 4 · KARTEL PANGAN SOLO',
    title: 'Tumbangkan Bandar Korupsi MBG',
    desc: 'Kalahkan Bandar Darmo & Oknum Pengawal SPPG agar jatah Makan Bergizi Gratis anak Solo kembali utuh!',
  },
  kopdes_inspect: {
    chapter: 'BABAK 5 · PROYEK FIKTIF KDKMP',
    title: 'Audit Gedung Koperasi Merah Putih',
    desc: 'Berkendara ke timur (Jl. Kapten Mulyadi) dan tekan E untuk mengaudit mark-up beton Gedung Koperasi Desa Merah Putih.',
  },
  kopdes_boss: {
    chapter: 'BABAK 5 · PEMBORONG KORUP',
    title: 'Kalahkan Pemborong KDKMP',
    desc: 'Tumbangkan H. Subroto dan Preman Proyek agar pembangunan Gedung Koperasi Merah Putih dilanjutkan jujur!',
  },
  fasum_audit: {
    chapter: 'BABAK 6 · FASILITAS UMUM SOLO',
    title: 'Bongkar Korupsi 3 Fasilitas Umum',
    desc: 'Berantas penjaga & tekan E di: Puskesmas Penumping, Tanggul Kali Pepe, serta Taman & PJU Jl. Adi Sucipto.',
  },
  fasum_boss: {
    chapter: 'BABAK 7 · BENTENG VASTENBURG',
    title: 'Tumbangkan Cukong Infrastruktur Solo',
    desc: 'Masuki halaman Benteng Vastenburg (timur Balai Kota) dan jatuhkan Broto Kartel penguasa proyek kota!',
  },
  solo_liberated: {
    chapter: 'SOLO MERDEKA · MENUJU JAKARTA',
    title: 'Buka Gerbang Barat Purwosari',
    desc: 'Semua korupsi Kota Solo terbongkar! Menuju Gerbang Barat Jl. Slamet Riyadi arah Jakarta atau jelajahi kota.',
  },
};

export class GameHUD {
  private hudEl = document.getElementById('hud')!;
  private titleEl = document.getElementById('title-screen')!;
  private locationEl = document.getElementById('hud-location')!;
  private barHp = document.getElementById('bar-hp')!;
  private barHunger = document.getElementById('bar-hunger')!;
  private barStamina = document.getElementById('bar-stamina')!;
  private valHp = document.getElementById('val-hp')!;
  private valHunger = document.getElementById('val-hunger')!;
  private valStamina = document.getElementById('val-stamina')!;
  private hpTrack = document.getElementById('bar-hp-track')!;
  private hungerTrack = document.getElementById('bar-hunger-track')!;
  private staminaTrack = document.getElementById('bar-stamina-track')!;
  private moneyEl = document.getElementById('hud-money')!;
  private supportEl = document.getElementById('hud-support')!;
  private wantedStarsEl = document.getElementById('wanted-stars')!;
  private missionChapterEl = document.getElementById('mission-chapter')!;
  private missionTitleEl = document.getElementById('mission-title')!;
  private missionDescEl = document.getElementById('mission-desc')!;
  private bossHud = document.getElementById('boss-hud')!;
  private bossNameEl = document.getElementById('boss-name')!;
  private bossHpFill = document.getElementById('boss-hp-fill')!;
  private bossPhaseEl = document.getElementById('boss-phase')!;
  private interactPrompt = document.getElementById('interact-prompt')!;
  private interactKey = document.getElementById('interact-key')!;
  private interactText = document.getElementById('interact-text')!;
  private touchInteractBtn = document.getElementById('touch-interact')!;
  private touchVehicleBtn = document.getElementById('touch-vehicle')!;
  private touchControlsEl = document.getElementById('touch-controls')!;
  private desktopHintsEl = document.getElementById('desktop-hints')!;
  private weaponSlots = Array.from(document.querySelectorAll<HTMLButtonElement>('#weapon-bar .weapon-slot'));
  private minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
  private minimapCtx = this.minimapCanvas.getContext('2d')!;
  private cityMapCanvas = document.getElementById('city-map-canvas') as HTMLCanvasElement;
  private cityMapCtx = this.cityMapCanvas.getContext('2d')!;
  private fasumStatusEl = document.getElementById('map-fasum-status')!;
  private toastRegion = document.getElementById('toast-region')!;
  private toolbarEl = document.querySelector('.toolbar-actions') as HTMLElement | null;
  private timeBtn = document.getElementById('btn-time') as HTMLButtonElement;
  private cameraBtn = document.getElementById('btn-camera') as HTMLButtonElement | null;
  private touchToggleBtn = document.getElementById('btn-touch-toggle') as HTMLButtonElement;
  private fullscreenBtn = document.getElementById('btn-fullscreen') as HTMLButtonElement;
  private liveStatusEl = document.getElementById('hud-live-status');

  private shopDialog = document.getElementById('shop-dialog') as HTMLDialogElement;
  private shopWalletInfo = document.getElementById('shop-wallet-info')!;
  private shopItemsEl = document.getElementById('shop-items')!;
  private mapDialog = document.getElementById('map-dialog') as HTMLDialogElement;
  private pauseDialog = document.getElementById('pause-dialog') as HTMLDialogElement;
  private outcomeDialog = document.getElementById('outcome-dialog') as HTMLDialogElement;
  private outcomeTitle = document.getElementById('outcome-dialog-title')!;
  private outcomeMsg = document.getElementById('outcome-message')!;
  private outcomeStats = document.getElementById('outcome-stats')!;
  private outcomePrimaryBtn = document.getElementById('btn-outcome-primary')!;
  private outcomeRestartBtn = document.getElementById('btn-outcome-restart')!;

  private touchMode = false;
  private supportsNativePopover = Object.hasOwn(HTMLElement.prototype, 'popover');
  private onOpenMapRequested?: () => void;

  constructor(handlers: {
    onStartNew: () => void;
    onContinue: () => void;
    onBuyItem: (item: ShopItem) => void;
    onSelectWeapon: (weaponId: WeaponId) => void;
    onSaveNow: () => void;
    onResetGame: () => void;
    onToggleMute: () => boolean;
    onCycleTimeOfDay: () => void;
    onCycleCameraZoom: () => void;
    onModalChange: (open: boolean) => void;
    hasSave: boolean;
  }) {
    const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const isCompactLandscape = window.innerWidth <= 940 && window.innerHeight <= 540;
    if (isCoarse || isCompactLandscape) {
      this.setTouchMode(true);
    }

    const continueBtn = document.getElementById('btn-continue')!;
    if (handlers.hasSave) {
      continueBtn.classList.remove('hidden');
    }

    document.getElementById('btn-start-new')!.addEventListener('click', () => {
      if (isCoarse) void this.enterLandscapeFullscreen();
      this.hideTitle();
      handlers.onStartNew();
    });
    continueBtn.addEventListener('click', () => {
      if (isCoarse) void this.enterLandscapeFullscreen();
      this.hideTitle();
      handlers.onContinue();
    });

    for (const btn of this.weaponSlots) {
      btn.addEventListener('click', () => {
        const wId = btn.dataset.weapon as WeaponId | undefined;
        if (wId) handlers.onSelectWeapon(wId);
      });
    }

    this.timeBtn.addEventListener('click', () => handlers.onCycleTimeOfDay());
    this.cameraBtn?.addEventListener('click', () => handlers.onCycleCameraZoom());
    this.touchToggleBtn.addEventListener('click', () => this.setTouchMode(!this.touchMode));
    this.fullscreenBtn.addEventListener('click', () => void this.toggleFullscreenLandscape());

    document.addEventListener('fullscreenchange', () => {
      this.fullscreenBtn.setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
    });

    const rotateOverlay = document.getElementById('rotate-overlay');
    document.getElementById('btn-force-landscape')?.addEventListener('click', () => {
      void this.enterLandscapeFullscreen();
      rotateOverlay?.classList.add('dismissed');
    });
    document.getElementById('btn-dismiss-rotate')?.addEventListener('click', () => {
      rotateOverlay?.classList.add('dismissed');
    });

    document.getElementById('btn-map')!.addEventListener('click', () => {
      this.onOpenMapRequested?.();
      if (!this.mapDialog.open) {
        this.mapDialog.showModal();
        handlers.onModalChange(true);
      }
    });

    const audioBtn = document.getElementById('btn-audio') as HTMLButtonElement;
    audioBtn.addEventListener('click', () => {
      const muted = handlers.onToggleMute();
      audioBtn.setAttribute('aria-pressed', String(muted));
      audioBtn.textContent = muted ? 'Bisu' : 'Suara';
      this.announceStatus(muted ? 'Suara permainan dimatikan.' : 'Suara permainan dinyalakan.');
    });

    document.getElementById('btn-pause')!.addEventListener('click', () => {
      this.openPauseDialog();
      handlers.onModalChange(true);
    });

    document.getElementById('btn-save-now')!.addEventListener('click', () => {
      handlers.onSaveNow();
      this.pauseDialog.close();
    });

    document.getElementById('btn-reset-game')!.addEventListener('click', () => {
      this.pauseDialog.close();
      handlers.onResetGame();
    });

    for (const dlg of [this.shopDialog, this.mapDialog, this.pauseDialog, this.outcomeDialog]) {
      dlg.addEventListener('close', () => {
        dlg.returnValue = '';
        handlers.onModalChange(this.isAnyModalOpen());
      });
    }

    this.initToolbarRovingTabindex();
    this.renderShopItems(handlers.onBuyItem);
  }

  public updateWeapons(equipped: WeaponId, unlocked: WeaponId[]): void {
    for (const btn of this.weaponSlots) {
      const wId = btn.dataset.weapon as WeaponId;
      const isUnlocked = unlocked.includes(wId);
      const isActive = equipped === wId;
      btn.setAttribute('aria-pressed', String(isActive));
      btn.classList.toggle('locked', !isUnlocked);
      if (isUnlocked) btn.removeAttribute('aria-disabled');
      else btn.setAttribute('aria-disabled', 'true');
    }
  }

  public setTimeOfDayLabel(shortLabel: string, fullLabel: string): void {
    this.timeBtn.textContent = shortLabel;
    this.timeBtn.setAttribute('aria-label', `Ubah waktu suasana (Saat ini: ${fullLabel})`);
    this.announceStatus(`Suasana diubah ke ${fullLabel}.`);
  }

  public setCameraLabel(label: string): void {
    if (!this.cameraBtn) return;
    const valEl = this.cameraBtn.querySelector('#cam-label');
    if (valEl) {
      valEl.textContent = label;
    } else {
      this.cameraBtn.textContent = `Kam: ${label}`;
    }
    this.cameraBtn.setAttribute('aria-label', `Jarak kamera (Saat ini: ${label})`);
  }

  private announceStatus(text: string): void {
    if (this.liveStatusEl) this.liveStatusEl.textContent = text;
  }

  private initToolbarRovingTabindex(): void {
    const toolbar = this.toolbarEl;
    if (!toolbar || 'focusGroup' in HTMLElement.prototype) return;

    const getItems = (): HTMLButtonElement[] =>
      Array.from(toolbar.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));

    const items = getItems();
    items.forEach((btn, idx) => btn.setAttribute('tabindex', idx === 0 ? '0' : '-1'));

    toolbar.addEventListener('focusin', (e) => {
      const target = (e.target as HTMLElement | null)?.closest('button');
      if (!target || !toolbar.contains(target)) return;
      for (const btn of getItems()) btn.setAttribute('tabindex', btn === target ? '0' : '-1');
    });

    toolbar.addEventListener('keydown', (e) => {
      const current = document.activeElement as HTMLElement | null;
      const list = getItems();
      const idx = current ? list.indexOf(current as HTMLButtonElement) : -1;
      if (idx === -1) return;

      let nextIdx = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % list.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (idx - 1 + list.length) % list.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = list.length - 1;

      if (nextIdx >= 0) {
        e.preventDefault();
        for (const btn of list) btn.setAttribute('tabindex', '-1');
        const nextBtn = list[nextIdx];
        nextBtn.setAttribute('tabindex', '0');
        nextBtn.focus();
      }
    });
  }

  public async enterLandscapeFullscreen(): Promise<void> {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      }
    } catch {
      // Ignore if fullscreen blocked
    }
    try {
      const orientation = screen.orientation as ScreenOrientation & { lock?: (o: 'landscape') => Promise<void> };
      if (orientation?.lock) await orientation.lock('landscape');
    } catch {
      // Ignore on unsupported browsers
    }
  }

  public async toggleFullscreenLandscape(): Promise<void> {
    if (document.fullscreenElement) {
      try { await document.exitFullscreen(); } catch { /* ignore */ }
    } else {
      await this.enterLandscapeFullscreen();
    }
  }

  public isAnyModalOpen(): boolean {
    return this.shopDialog.open || this.mapDialog.open || this.pauseDialog.open || this.outcomeDialog.open;
  }

  public setTouchMode(enabled: boolean): void {
    this.touchMode = enabled;
    this.touchControlsEl.classList.toggle('hidden', !enabled);
    this.desktopHintsEl.classList.toggle('hidden', enabled);
    this.touchToggleBtn.setAttribute('aria-pressed', String(enabled));
    this.announceStatus(enabled ? 'Mode kontrol sentuh HP aktif.' : 'Mode kontrol sentuh HP nonaktif.');
  }

  public showGameHUD(): void {
    this.titleEl.classList.add('hidden');
    this.hudEl.classList.remove('hidden');
  }

  public hideTitle(): void {
    this.titleEl.classList.add('hidden');
    this.hudEl.classList.remove('hidden');
  }

  public openShopDialog(player: PlayerState): void {
    this.refreshShopHeader(player);
    if (!this.shopDialog.open) this.shopDialog.showModal();
  }

  public refreshShopHeader(player: PlayerState): void {
    this.shopWalletInfo.textContent = `Uangmu: Rp ${player.money.toLocaleString('id-ID')} · Kenyang: ${Math.round(player.hunger)}% · Darah: ${Math.round(player.hp)}%`;
  }

  public openMapDialog(
    player?: PlayerState,
    targetPos?: { x: number; z: number },
    missionStage?: MissionStage,
    fasum?: FasumProgress,
  ): void {
    if (player && targetPos && missionStage) {
      this.drawFullCityMap(player, targetPos);
    }
    if (fasum) {
      const done = [
        `Puskesmas (${fasum.puskesmas ? 'Bersih' : 'Belum'})`,
        `Tanggul Kali Pepe (${fasum.tanggul ? 'Bersih' : 'Belum'})`,
        `PJU Manahan (${fasum.pju ? 'Bersih' : 'Belum'})`,
      ];
      this.fasumStatusEl.textContent = `Audit Fasilitas Umum: ${done.join(', ')}.`;
    }
    if (!this.mapDialog.open) this.mapDialog.showModal();
  }

  public openPauseDialog(): void {
    if (!this.pauseDialog.open) this.pauseDialog.showModal();
  }

  public updateRouteMapStatus(soloLiberated: boolean, stage?: MissionStage): void {
    const soloNode = document.getElementById('route-solo')!;
    const soloStatus = document.getElementById('route-solo-status')!;
    const panturaNode = document.getElementById('route-pantura')!;
    if (soloLiberated) {
      soloNode.classList.add('cleared');
      soloStatus.textContent = 'Juragan Kartono, MBG, KDKMP, Fasum & Broto Kartel Tuntas — Solo Merdeka!';
      panturaNode.classList.remove('locked');
    } else {
      soloNode.classList.remove('cleared');
      soloStatus.textContent = `Tahap aktif: ${stage ? MISSION_TEXT[stage].title : 'Kota Solo'}`;
      panturaNode.classList.add('locked');
    }
  }

  public openOutcomeDialog(options: {
    title: string;
    message: string;
    stats: Array<{ label: string; value: string }>;
    primaryLabel: string;
    onPrimary: () => void;
    onRestart: () => void;
  }): void {
    this.outcomeTitle.textContent = options.title;
    this.outcomeMsg.textContent = options.message;
    const boxes = options.stats.map((s) => {
      const box = document.createElement('div');
      box.className = 'outcome-stat-box';
      const sm = document.createElement('small');
      sm.textContent = s.label;
      const st = document.createElement('strong');
      st.textContent = s.value;
      box.append(sm, st);
      return box;
    });
    this.outcomeStats.replaceChildren(...boxes);
    this.outcomePrimaryBtn.textContent = options.primaryLabel;

    this.outcomePrimaryBtn.onclick = () => {
      this.outcomeDialog.close();
      options.onPrimary();
    };
    this.outcomeRestartBtn.onclick = () => {
      this.outcomeDialog.close();
      options.onRestart();
    };
    if (!this.outcomeDialog.open) this.outcomeDialog.showModal();
  }

  public showToast(msg: string): void {
    if (this.supportsNativePopover) {
      try { this.toastRegion.showPopover(); } catch { /* ignore */ }
    }
    while (this.toastRegion.childElementCount >= 3) {
      this.toastRegion.firstElementChild?.remove();
    }
    const toast = document.createElement('div');
    toast.className = 'game-toast';
    toast.textContent = msg;
    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.className = 'toast-close';
    dismissBtn.setAttribute('aria-label', 'Tutup notifikasi');
    dismissBtn.textContent = '✕';
    dismissBtn.addEventListener('click', () => {
      toast.remove();
      if (this.toastRegion.childElementCount === 0 && this.supportsNativePopover) {
        try { this.toastRegion.hidePopover(); } catch { /* ignore */ }
      }
    });
    toast.append(dismissBtn);
    this.toastRegion.append(toast);

    window.setTimeout(() => {
      toast.remove();
      if (this.toastRegion.childElementCount === 0 && this.supportsNativePopover) {
        try { this.toastRegion.hidePopover(); } catch { /* ignore */ }
      }
    }, 3400);
  }

  public update(state: {
    player: PlayerState;
    missionStage: MissionStage;
    fasum: FasumProgress;
    interactZone: InteractableZone | null;
    nearbyVehicle: VehicleEntity | null;
    inVehicleKind: VehicleKind | null;
    activeBoss: EnemyEntity | null;
    enemies: EnemyEntity[];
    vehicles: VehicleEntity[];
    targetPos: { x: number; z: number };
  }): void {
    const { player } = state;

    const hpPct = Math.max(0, Math.min(100, Math.round(player.hp)));
    const hungerPct = Math.max(0, Math.min(100, Math.round(player.hunger)));
    const stamPct = Math.max(0, Math.min(100, Math.round(player.stamina)));

    this.barHp.style.width = `${hpPct}%`;
    this.barHunger.style.width = `${hungerPct}%`;
    this.barStamina.style.width = `${stamPct}%`;
    this.valHp.textContent = `${hpPct}`;
    this.valHunger.textContent = `${hungerPct}`;
    this.valStamina.textContent = `${stamPct}`;

    this.hpTrack.setAttribute('aria-valuenow', String(hpPct));
    this.hungerTrack.setAttribute('aria-valuenow', String(hungerPct));
    this.staminaTrack.setAttribute('aria-valuenow', String(stamPct));

    this.moneyEl.textContent = `Rp ${player.money.toLocaleString('id-ID')}`;
    this.supportEl.textContent = `Dukungan Warga: ${Math.round(player.support)}%`;

    this.wantedStarsEl.textContent = '★'.repeat(player.wanted) + '☆'.repeat(3 - player.wanted);
    this.wantedStarsEl.classList.toggle('active', player.wanted > 0);

    this.locationEl.textContent = resolveSoloLocationName(player.x, player.z);

    const m = MISSION_TEXT[state.missionStage];
    this.missionChapterEl.textContent = m.chapter;
    if (state.missionStage === 'fasum_audit') {
      const done = Number(state.fasum.puskesmas) + Number(state.fasum.tanggul) + Number(state.fasum.pju);
      this.missionTitleEl.textContent = `${m.title} (${done}/3)`;
    } else {
      this.missionTitleEl.textContent = m.title;
    }
    this.missionDescEl.textContent = m.desc;

    // Update Touch Vehicle button label dynamically
    if (state.inVehicleKind) {
      this.touchVehicleBtn.textContent = 'TURUN';
    } else if (state.nearbyVehicle) {
      this.touchVehicleBtn.textContent =
        state.nearbyVehicle.kind === 'car' ? 'MOBIL' : state.nearbyVehicle.kind === 'bike' ? 'SEPEDA' : 'MOTOR';
    } else {
      this.touchVehicleBtn.textContent = 'NAIK';
    }

    if (state.activeBoss && state.activeBoss.alive) {
      this.bossHud.classList.remove('hidden');
      this.bossNameEl.textContent = state.activeBoss.name.toUpperCase();
      const bossPct = Math.max(0, (state.activeBoss.hp / state.activeBoss.maxHp) * 100);
      this.bossHpFill.style.width = `${bossPct}%`;
      this.bossPhaseEl.textContent = state.activeBoss.hp < state.activeBoss.maxHp * 0.55 ? 'FASE 2 · AGRESIF' : 'FASE 1';
    } else {
      this.bossHud.classList.add('hidden');
    }

    if (state.interactZone) {
      this.interactPrompt.classList.remove('hidden');
      this.interactKey.textContent = 'E';
      this.interactText.textContent = state.interactZone.label;
      this.touchInteractBtn.classList.remove('is-inactive');
    } else if (state.nearbyVehicle) {
      const tag =
        state.nearbyVehicle.kind === 'car'
          ? 'Naik Mobil'
          : state.nearbyVehicle.kind === 'bike'
            ? 'Naik Sepeda'
            : 'Naik Motor';
      this.interactPrompt.classList.remove('hidden');
      this.interactKey.textContent = 'F';
      this.interactText.textContent = `${tag}: ${state.nearbyVehicle.name}`;
      this.touchInteractBtn.classList.add('is-inactive');
    } else {
      this.interactPrompt.classList.add('hidden');
      this.touchInteractBtn.classList.add('is-inactive');
    }

    this.onOpenMapRequested = () => {
      this.drawFullCityMap(player, state.targetPos);
      const done = [
        `Puskesmas (${state.fasum.puskesmas ? 'Bersih' : 'Belum'})`,
        `Tanggul Kali Pepe (${state.fasum.tanggul ? 'Bersih' : 'Belum'})`,
        `PJU Manahan (${state.fasum.pju ? 'Bersih' : 'Belum'})`,
      ];
      this.fasumStatusEl.textContent = `Audit Fasilitas Umum: ${done.join(', ')}.`;
    };

    this.drawMinimap(player, state.enemies, state.vehicles, state.targetPos);
  }

  private renderShopItems(onBuy: (item: ShopItem) => void): void {
    const rows = ANGKRINGAN_MENU.map((item) => {
      const row = document.createElement('div');
      row.className = 'shop-item';
      const info = document.createElement('div');
      info.className = 'shop-item-info';
      const title = document.createElement('strong');
      title.textContent = item.name;
      const desc = document.createElement('span');
      desc.textContent = item.desc;
      info.append(title, desc);

      const buyBtn = document.createElement('button');
      buyBtn.type = 'button';
      buyBtn.className = 'btn-primary';
      buyBtn.textContent = `Rp ${item.price.toLocaleString('id-ID')}`;
      buyBtn.addEventListener('click', () => onBuy(item));
      row.append(info, buyBtn);
      return row;
    });
    this.shopItemsEl.replaceChildren(...rows);
  }

  private drawMinimap(
    player: PlayerState,
    enemies: EnemyEntity[],
    vehicles: VehicleEntity[],
    targetPos: { x: number; z: number },
  ): void {
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const scale = 0.78;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#1c2318';
    ctx.fillRect(0, 0, w, h);

    const toMap = (wx: number, wz: number): [number, number] => [cx + (wx - player.x) * scale, cy + (wz - player.z) * scale];

    // Sungai Kali Pepe
    const [rx0, rz0] = toMap(-150, KALI_PEPE_Z - 4.6);
    ctx.fillStyle = '#286c82';
    ctx.fillRect(rx0, rz0, 300 * scale, 9.2 * scale);

    // Jalan utama Solo
    ctx.fillStyle = '#484c54';
    for (const r of SOLO_ROADS) {
      if (r.axis === 'x') {
        const [x, y] = toMap(r.min, r.coord - r.width * 0.5);
        ctx.fillRect(x, y, (r.max - r.min) * scale, r.width * scale);
      } else {
        const [x, y] = toMap(r.coord - r.width * 0.5, r.min);
        ctx.fillRect(x, y, r.width * scale, (r.max - r.min) * scale);
      }
    }

    // Rel Batara Kresna di tepi selatan Slamet Riyadi
    ctx.strokeStyle = '#a4aab3';
    ctx.lineWidth = 1.3;
    const [, ty] = toMap(0, 32.8);
    ctx.beginPath();
    ctx.moveTo(0, ty);
    ctx.lineTo(w, ty);
    ctx.stroke();

    const drawDot = (wx: number, wz: number, color: string, r: number) => {
      const [mx, my] = toMap(wx, wz);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fill();
    };

    drawDot(SOLO_LANDMARKS.angkringan.x, SOLO_LANDMARKS.angkringan.z, '#4aa3ff', 3.8);
    drawDot(SOLO_LANDMARKS.balaiKota.x, SOLO_LANDMARKS.balaiKota.z, '#ff2e93', 4.5);
    drawDot(SOLO_LANDMARKS.bentengVastenburg.x, SOLO_LANDMARKS.bentengVastenburg.z, '#d9534f', 4.2);

    for (const v of vehicles) {
      if (!v.occupied) drawDot(v.x, v.z, v.kind === 'car' ? '#6cb8ff' : v.kind === 'bike' ? '#95ed8b' : '#ececec', 2.8);
    }
    for (const e of enemies) {
      if (e.alive) drawDot(e.x, e.z, e.kind === 'boss' ? '#ff2e93' : '#e8584d', e.kind === 'boss' ? 4.4 : 2.8);
    }

    // Target misi aktif (dijepit di tepi radar jika jauh)
    let [txm, tym] = toMap(targetPos.x, targetPos.z);
    const dx = txm - cx;
    const dy = tym - cy;
    const dist = Math.hypot(dx, dy);
    const maxR = cx - 9;
    if (dist > maxR) {
      txm = cx + (dx / dist) * maxR;
      tym = cy + (dy / dist) * maxR;
    }
    ctx.fillStyle = '#f2cf5b';
    ctx.beginPath();
    ctx.arc(txm, tym, 5.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#171510';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-player.rotY + Math.PI);
    ctx.fillStyle = '#34a867';
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(4.5, 4.5);
    ctx.lineTo(0, 2.2);
    ctx.lineTo(-4.5, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawFullCityMap(player: PlayerState, targetPos: { x: number; z: number }): void {
    const ctx = this.cityMapCtx;
    const w = this.cityMapCanvas.width;
    const h = this.cityMapCanvas.height;
    const pad = 16;
    const spanX = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX;
    const spanZ = WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ;
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const ox = (w - spanX * scale) * 0.5;
    const oy = (h - spanZ * scale) * 0.5;

    const toPx = (wx: number, wz: number): [number, number] => [
      ox + (wx - WORLD_BOUNDS.minX) * scale,
      oy + (wz - WORLD_BOUNDS.minZ) * scale,
    ];

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#1a2316';
    ctx.fillRect(0, 0, w, h);

    // Sungai Kali Pepe
    const [kx, ky] = toPx(WORLD_BOUNDS.minX, KALI_PEPE_Z - 4.6);
    ctx.fillStyle = '#256c85';
    ctx.fillRect(kx, ky, spanX * scale, 9.2 * scale);

    // Jalan Solo
    ctx.fillStyle = '#4a4e56';
    for (const r of SOLO_ROADS) {
      if (r.axis === 'x') {
        const [x, y] = toPx(r.min, r.coord - r.width * 0.5);
        ctx.fillRect(x, y, (r.max - r.min) * scale, r.width * scale);
      } else {
        const [x, y] = toPx(r.coord - r.width * 0.5, r.min);
        ctx.fillRect(x, y, r.width * scale, (r.max - r.min) * scale);
      }
    }

    // Rel Batara Kresna
    const [, ry] = toPx(0, 32.8);
    ctx.strokeStyle = '#d1b578';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(ox, ry);
    ctx.lineTo(w - ox, ry);
    ctx.stroke();
    ctx.setLineDash([]);

    const markers: Array<{ label: string; x: number; z: number; color: string; align?: CanvasTextAlign; dx?: number; dy?: number }> = [
      { label: 'Manahan', x: SOLO_LANDMARKS.stadionManahan.x, z: SOLO_LANDMARKS.stadionManahan.z, color: '#7bb5f0' },
      { label: 'Balapan', x: SOLO_LANDMARKS.soloBalapan.x, z: SOLO_LANDMARKS.soloBalapan.z, color: '#cfd8e3', align: 'right', dx: -6 },
      { label: 'Sheikh Zayed', x: SOLO_LANDMARKS.masjidZayed.x, z: SOLO_LANDMARKS.masjidZayed.z, color: '#f5f5f5' },
      { label: 'Pasar Gede', x: SOLO_LANDMARKS.pasarGede.x, z: SOLO_LANDMARKS.pasarGede.z, color: '#f0b65c' },
      { label: 'Balai Kota', x: SOLO_LANDMARKS.balaiKota.x, z: SOLO_LANDMARKS.balaiKota.z, color: '#ff2e93', dy: 12 },
      { label: 'Vastenburg', x: SOLO_LANDMARKS.bentengVastenburg.x, z: SOLO_LANDMARKS.bentengVastenburg.z, color: '#ff5c5c' },
      { label: 'Mangkunegaran', x: SOLO_LANDMARKS.puraMangkunegaran.x, z: SOLO_LANDMARKS.puraMangkunegaran.z, color: '#d8b46e', align: 'right', dx: -6, dy: -2 },
      { label: 'Sriwedari', x: SOLO_LANDMARKS.tamanSriwedari.x, z: SOLO_LANDMARKS.tamanSriwedari.z, color: '#8ad492' },
      { label: 'Keraton', x: SOLO_LANDMARKS.keratonSurakarta.x, z: SOLO_LANDMARKS.keratonSurakarta.z, color: '#61a5e8' },
      { label: 'MBG Penumping', x: SOLO_LANDMARKS.dapurMbg.x, z: SOLO_LANDMARKS.dapurMbg.z, color: '#4ab8f5' },
      { label: 'KDKMP', x: SOLO_LANDMARKS.koperasiMerahPutih.x, z: SOLO_LANDMARKS.koperasiMerahPutih.z, color: '#e6584d', align: 'right', dx: -6 },
      { label: 'Puskesmas', x: SOLO_LANDMARKS.puskesmasPenumping.x, z: SOLO_LANDMARKS.puskesmasPenumping.z, color: '#58d68d' },
      { label: 'Arah Jakarta', x: SOLO_LANDMARKS.jakartaGate.x, z: SOLO_LANDMARKS.jakartaGate.z, color: '#f2cf5b', dy: -8 },
    ];

    ctx.font = 'bold 10px "Trebuchet MS", sans-serif';
    for (const mk of markers) {
      const [mx, my] = toPx(mk.x, mk.z);
      ctx.fillStyle = mk.color;
      ctx.beginPath();
      ctx.arc(mx, my, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#efe7d6';
      ctx.textAlign = mk.align ?? 'left';
      ctx.fillText(mk.label, mx + (mk.dx ?? 6), my + (mk.dy ?? 3));
    }
    ctx.textAlign = 'left';

    // Target Misi & Posisi Satria
    const [tx, ty] = toPx(targetPos.x, targetPos.z);
    ctx.strokeStyle = '#f2cf5b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tx, ty, 8, 0, Math.PI * 2);
    ctx.stroke();

    const [px, py] = toPx(player.x, player.z);
    ctx.fillStyle = '#34a867';
    ctx.beginPath();
    ctx.arc(px, py, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}
