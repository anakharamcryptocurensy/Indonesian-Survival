import './style.css';
import { GameEngine } from './game/GameEngine.ts';

async function bootstrap(): Promise<void> {
  // Conditional polyfill only when native Popover API is unavailable
  if (!Object.hasOwn(HTMLElement.prototype, 'popover')) {
    try {
      const url = 'https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js';
      await import(/* @vite-ignore */ url);
    } catch {
      // Fallback CSS :popover-open/.:popover-open handles styling gracefully offline
    }
  }

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('Canvas #game-canvas tidak ditemukan.');
  }

  const engine = new GameEngine(canvas);
  await engine.init();
}

bootstrap().catch((err) => {
  console.error('Gagal menjalankan Indonesian Survival:', err);
});
