// The scene always uses the native QHD path. These flags retain the existing
// QHD and balanced asset optimisations in the rest of the renderer.
export const QHD_RENDERING = true;
export const BALANCED_RENDERING = true;
export const ADAPTIVE_RENDERING = false;
export const WORLD_ANISOTROPY = 4;
export const DRAWING_WIDTH = 2560;
export const DRAWING_HEIGHT = 1440;
export const PERFORMANCE_TARGET_FPS = 30;

// An explicit diagnostic request can pace playback; the default stays uncapped.
export function playbackFrameRateCap(search: string): number | null {
  return new URLSearchParams(search).get('cadence') === '30' ? 30 : null;
}

// Absolute deadlines keep 30 fps stable on 60/120 Hz displays. Late frames
// skip missed deadlines instead of rendering a burst to catch up.
export class FramePacer {
  private deadline: number | null = null;
  constructor(private readonly targetFps: number) {}
  reset(): void { this.deadline = null; }
  shouldRender(now: number): boolean {
    if (!Number.isFinite(now)) return false;
    if (this.targetFps <= 0) return true;
    const period = 1000 / this.targetFps;
    if (this.deadline === null) { this.deadline = now + period; return true; }
    // RAF timestamps have small rounding jitter even at exact refresh multiples.
    if (now < this.deadline - 0.5) return false;
    this.deadline += Math.max(1, Math.floor((now - this.deadline + 0.5) / period) + 1) * period;
    return true;
  }
}

