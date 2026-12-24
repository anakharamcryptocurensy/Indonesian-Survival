import type {
  EnemyEntity,
  InteractableZone,
  MissionStage,
  PlayerState,
  VehicleEntity,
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
    chapter: 'BABAK 1 · MULAI DARI NOL',
    title: 'Cari Nafkah di Pasar Gede',
    desc: 'Pergi ke penanda emas di Pasar Gede (timur) lalu tekan E untuk kerja angkut karung (+Rp 15.000).',
  },
  eat_angkringan: {
    chapter: 'BABAK 1 · SURVIVAL SOLO',
    title: 'Isi Tenaga di Angkringan',
    desc: 'Kunjungi Angkringan Pak Karjo di tenggara (penanda biru) dan beli makan pakai E agar kuat bertarung.',
  },
  clear_pungli: {
    chapter: 'BABAK 1 · REBUT HATI WARGA',
    title: 'Berantas Preman Pungli Pasar',
    desc: 'Kalahkan 3 Preman Pemalak di sekitar Pasar Gede. Gunakan Klik/J (Pukul), K (Tendang), Spasi (Hindar).',
  },
  steal_dossier: {
    chapter: 'BABAK 2 · MEMBONGKAR KORUPSI',
    title: 'Ambil Bukti di Gudang Kartel',
    desc: 'Naik Motor Bebek (F) ke Gudang Kartel di timur laut dan ambil Dokumen Bukti Suap (E).',
  },
  deliver_posronda: {
    chapter: 'BABAK 2 · DIBURU OKNUM',
    title: 'Kabur ke Pos Ronda RW 04',
    desc: 'Waspada kejaran Oknum Aparat! Bawa dokumen bukti ke Pos Ronda di barat (penanda emas) untuk disebarkan.',
  },
  boss_solo: {
    chapter: 'BABAK 3 · REVOLUSI SOLO',
    title: 'Tumbangkan Juragan Kartono',
    desc: 'Serbu halaman Pendopo Balai Kota di utara dan kalahkan Penguasa Bayangan Solo beserta pengawalnya!',
  },
  solo_liberated: {
    chapter: 'SOLO MERDEKA · MENUJU JAKARTA',
    title: 'Buka Gerbang Rute Barat',
    desc: 'Bos Solo tumbang! Menuju Gerbang Barat (barat laut) atau jelajahi Solo dengan bebas.',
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
  private bossHpFill = document.getElementById('boss-hp-fill')!;
  private bossPhaseEl = document.getElementById('boss-phase')!;
  private interactPrompt = document.getElementById('interact-prompt')!;
  private interactText = document.getElementById('interact-text')!;
  private touchInteractBtn = document.getElementById('touch-interact')!;
  private touchControlsEl = document.getElementById('touch-controls')!;
  private desktopHintsEl = document.getElementById('desktop-hints')!;
  private minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
  private minimapCtx = this.minimapCanvas.getContext('2d')!;
  private toastRegion = document.getElementById('toast-region')!;
  private toolbarEl = document.querySelector('.toolbar-actions') as HTMLElement | null;
  private timeBtn = document.getElementById('btn-time') as HTMLButtonElement;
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

  constructor(handlers: {
    onStartNew: () => void;
    onContinue: () => void;
    onBuyItem: (item: ShopItem) => void;
    onSaveNow: () => void;
    onResetGame: () => void;
    onToggleMute: () => boolean;
    onCycleTimeOfDay: () => void;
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

    this.timeBtn.addEventListener('click', () => {
      handlers.onCycleTimeOfDay();
    });

    this.touchToggleBtn.addEventListener('click', () => {
      this.setTouchMode(!this.touchMode);
    });

    this.fullscreenBtn.addEventListener('click', () => {
      void this.toggleFullscreenLandscape();
    });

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
      this.openMapDialog();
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
    });

    document.getElementById('btn-save-now')!.addEventListener('click', () => {
      handlers.onSaveNow();
      this.pauseDialog.close();
    });

    document.getElementById('btn-reset-game')!.addEventListener('click', () => {
      this.pauseDialog.close();
      handlers.onResetGame();
    });

    // Track modal open/close cleanly and reset dialog.returnValue per Modern Web Guidance
    for (const dlg of [this.shopDialog, this.mapDialog, this.pauseDialog, this.outcomeDialog]) {
      dlg.addEventListener('close', () => {
        dlg.returnValue = '';
        handlers.onModalChange(this.isAnyModalOpen());
      });
    }

    this.initToolbarRovingTabindex();
    this.renderShopItems(handlers.onBuyItem);
  }

  public setTimeOfDayLabel(shortLabel: string, fullLabel: string): void {
    this.timeBtn.textContent = shortLabel;
    this.timeBtn.setAttribute('aria-label', `Ubah waktu suasana (Saat ini: ${fullLabel})`);
    this.announceStatus(`Suasana diubah ke ${fullLabel}.`);
  }

  private announceStatus(text: string): void {
    if (this.liveStatusEl) {
      this.liveStatusEl.textContent = text;
    }
  }

  private initToolbarRovingTabindex(): void {
    const toolbar = this.toolbarEl;
    if (!toolbar || 'focusGroup' in HTMLElement.prototype) return;

    const getItems = (): HTMLButtonElement[] =>
      Array.from(toolbar.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));

    const items = getItems();
    items.forEach((btn, idx) => {
      btn.setAttribute('tabindex', idx === 0 ? '0' : '-1');
    });

    toolbar.addEventListener('focusin', (e) => {
      const target = (e.target as HTMLElement | null)?.closest('button');
      if (!target || !toolbar.contains(target)) return;
      for (const btn of getItems()) {
        btn.setAttribute('tabindex', btn === target ? '0' : '-1');
      }
    });

    toolbar.addEventListener('keydown', (e) => {
      const current = document.activeElement as HTMLElement | null;
      const list = getItems();
      const idx = current ? list.indexOf(current as HTMLButtonElement) : -1;
      if (idx === -1) return;

      let nextIdx = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        nextIdx = (idx + 1) % list.length;
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        nextIdx = (idx - 1 + list.length) % list.length;
      } else if (e.key === 'Home') {
        nextIdx = 0;
      } else if (e.key === 'End') {
        nextIdx = list.length - 1;
      }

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
      // Ignore if fullscreen is blocked by embed/browser policy
    }
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (o: 'landscape' | 'landscape-primary') => Promise<void>;
      };
      if (orientation?.lock) {
        await orientation.lock('landscape');
      }
    } catch {
      // Ignore on desktop or browsers without orientation.lock support
    }
  }

  public async toggleFullscreenLandscape(): Promise<void> {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // ignore
      }
    } else {
      await this.enterLandscapeFullscreen();
    }
  }

  public isAnyModalOpen(): boolean {
    return (
      this.shopDialog.open ||
      this.mapDialog.open ||
      this.pauseDialog.open ||
      this.outcomeDialog.open
    );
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

  public openMapDialog(): void {
    if (!this.mapDialog.open) this.mapDialog.showModal();
  }

  public openPauseDialog(): void {
    if (!this.pauseDialog.open) this.pauseDialog.showModal();
  }

  public updateRouteMapStatus(soloLiberated: boolean): void {
    const soloNode = document.getElementById('route-solo')!;
    const soloStatus = document.getElementById('route-solo-status')!;
    const panturaNode = document.getElementById('route-pantura')!;
    if (soloLiberated) {
      soloNode.classList.add('cleared');
      soloStatus.textContent = 'Bos Juragan Kartono Kalah — Solo Merdeka!';
      panturaNode.classList.remove('locked');
    } else {
      soloNode.classList.remove('cleared');
      soloStatus.textContent = 'Bos: Juragan Kartono (Belum Kalah)';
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

  public showToast(message: string, durationMs = 4800): void {
    const toast = document.createElement('div');
    toast.className = 'game-toast';

    const text = document.createElement('span');
    text.textContent = message;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', 'Tutup notifikasi');
    closeBtn.textContent = '✕';

    const syncRegionState = () => {
      const hasItems = this.toastRegion.children.length > 0;
      if (this.supportsNativePopover) {
        try {
          if (hasItems && !this.toastRegion.matches(':popover-open')) {
            this.toastRegion.showPopover();
          } else if (!hasItems && this.toastRegion.matches(':popover-open')) {
            this.toastRegion.hidePopover();
          }
        } catch {
          this.toastRegion.classList.toggle(':popover-open', hasItems);
        }
      } else {
        this.toastRegion.classList.toggle(':popover-open', hasItems);
      }
    };

    const removeToast = () => {
      toast.remove();
      syncRegionState();
    };

    closeBtn.addEventListener('click', removeToast);
    toast.append(text, closeBtn);
    this.toastRegion.appendChild(toast);

    while (this.toastRegion.children.length > 3) {
      this.toastRegion.firstElementChild?.remove();
    }
    syncRegionState();

    window.setTimeout(removeToast, durationMs);
  }

  public update(
    player: PlayerState,
    missionStage: MissionStage,
    pungliCleared: number,
    nearbyInteractable: InteractableZone | null,
    nearbyVehicle: VehicleEntity | null,
    boss: EnemyEntity | null,
    enemies: EnemyEntity[],
    vehicles: VehicleEntity[],
    targetPos: { x: number; z: number },
  ): void {
    // Location banner
    this.locationEl.textContent = this.resolveLocationName(player.x, player.z);

    // Bars
    const hpPct = Math.max(0, Math.min(100, Math.round(player.hp)));
    const hungerPct = Math.max(0, Math.min(100, Math.round(player.hunger)));
    const stamPct = Math.max(0, Math.min(100, Math.round(player.stamina)));
    this.barHp.style.width = `${hpPct}%`;
    this.barHunger.style.width = `${hungerPct}%`;
    this.barStamina.style.width = `${stamPct}%`;
    this.valHp.textContent = String(hpPct);
    this.valHunger.textContent = String(hungerPct);
    this.valStamina.textContent = String(stamPct);
    this.hpTrack.setAttribute('aria-valuenow', String(hpPct));
    this.hungerTrack.setAttribute('aria-valuenow', String(hungerPct));
    this.staminaTrack.setAttribute('aria-valuenow', String(stamPct));

    this.moneyEl.textContent = `Rp ${player.money.toLocaleString('id-ID')}`;
    this.supportEl.textContent = `Dukungan Warga: ${Math.round(player.support)}%`;

    const stars = '★'.repeat(player.wanted) + '☆'.repeat(3 - player.wanted);
    this.wantedStarsEl.textContent = stars;
    this.wantedStarsEl.classList.toggle('active', player.wanted > 0);

    // Mission text
    const mInfo = MISSION_TEXT[missionStage];
    this.missionChapterEl.textContent = mInfo.chapter;
    this.missionTitleEl.textContent =
      missionStage === 'clear_pungli' ? `${mInfo.title} (${pungliCleared}/3)` : mInfo.title;
    this.missionDescEl.textContent = mInfo.desc;

    // Boss bar
    if (boss && boss.alive && (missionStage === 'boss_solo' || boss.aggro)) {
      this.bossHud.classList.remove('hidden');
      const ratio = Math.max(0, (boss.hp / boss.maxHp) * 100);
      this.bossHpFill.style.width = `${ratio}%`;
      this.bossPhaseEl.textContent = boss.hp < boss.maxHp * 0.5 ? 'FASE 2 · AMUK!' : 'FASE 1';
    } else {
      this.bossHud.classList.add('hidden');
    }

    // Contextual interact prompt
    const interactKeyEl = document.getElementById('interact-key');
    if (nearbyInteractable && !player.inVehicleId) {
      this.interactPrompt.classList.remove('hidden');
      if (interactKeyEl) interactKeyEl.textContent = 'E';
      this.interactText.textContent = nearbyInteractable.label;
      this.touchInteractBtn.classList.remove('is-inactive');
    } else if (nearbyVehicle && !player.inVehicleId) {
      this.interactPrompt.classList.remove('hidden');
      if (interactKeyEl) interactKeyEl.textContent = 'F';
      this.interactText.textContent = 'Naik Motor Bebek';
      this.touchInteractBtn.classList.add('is-inactive');
    } else if (player.inVehicleId) {
      this.interactPrompt.classList.remove('hidden');
      if (interactKeyEl) interactKeyEl.textContent = 'F';
      this.interactText.textContent = 'Turun dari Motor';
      this.touchInteractBtn.classList.add('is-inactive');
    } else {
      this.interactPrompt.classList.add('hidden');
      this.touchInteractBtn.classList.add('is-inactive');
    }

    this.drawMinimap(player, enemies, vehicles, targetPos);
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

  private resolveLocationName(x: number, z: number): string {
    if (z < -30 && Math.abs(x) < 22) return 'Pendopo Balai Kota — Solo';
    if (x < -22 && z < -30) return 'Gerbang Barat — Arah Jakarta';
    if (x > 16 && z < -14) return 'Gudang Kartel — Timur Laut';
    if (x < -14 && z > 2 && z < 28) return 'Pos Ronda RW 04 — Kampung';
    if (x > 13 && z > -2 && z < 22) return 'Kawasan Pasar Gede — Solo';
    if (x > 10 && z >= 22 && z < 36) return 'Angkringan Hik Pak Karjo';
    if (z > 48 && Math.abs(x) < 16) return 'Gapura Keraton — Solo';
    return 'Jl. Slamet Riyadi — Kota Solo';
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
    const scale = 1.25;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#1d2219';
    ctx.fillRect(0, 0, w, h);

    const toMap = (wx: number, wz: number): [number, number] => [
      cx + (wx - player.x) * scale,
      cy + (wz - player.z) * scale,
    ];

    // Roads: Slamet Riyadi (x=0), Cross road (z=0), West road (x=-38)
    ctx.fillStyle = '#474a50';
    const [rx0, rz0] = toMap(-7, -75);
    ctx.fillRect(rx0, rz0, 14 * scale, 150 * scale);
    const [cx0, cz0] = toMap(-75, -6);
    ctx.fillRect(cx0, cz0, 150 * scale, 12 * scale);
    const [gx0, gz0] = toMap(-43, -55);
    ctx.fillRect(gx0, gz0, 10 * scale, 56 * scale);

    // Railbus track
    ctx.strokeStyle = '#9aa0a8';
    ctx.lineWidth = 1.5;
    const [tx] = toMap(5.3, 0);
    ctx.beginPath();
    ctx.moveTo(tx, 0);
    ctx.lineTo(tx, h);
    ctx.stroke();

    // Landmarks
    const drawDot = (wx: number, wz: number, color: string, r: number) => {
      const [mx, my] = toMap(wx, wz);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fill();
    };

    drawDot(16, 28, '#4aa3ff', 4.5); // Angkringan
    drawDot(0, -48, '#ff2e93', 5.2); // Balai Kota Boss

    for (const v of vehicles) {
      if (!v.occupied) drawDot(v.x, v.z, '#ececec', 3.2);
    }
    for (const e of enemies) {
      if (e.alive) drawDot(e.x, e.z, e.kind === 'boss' ? '#ff2e93' : '#e8584d', e.kind === 'boss' ? 5 : 3.2);
    }

    // Active Mission target (clamped to radar edge so player always knows direction)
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
    ctx.arc(txm, tym, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#171510';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Player direction arrow at center
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-player.rotY + Math.PI);
    ctx.fillStyle = '#34a867';
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
