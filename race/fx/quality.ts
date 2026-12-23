export type QualityTier = 'high' | 'medium' | 'low' | 'sport';
export const QUALITY_SETTINGS = {
  sport: { dpr: 1, shadow: 1280 },
  high: { dpr: 1.35, shadow: 2048 },
  medium: { dpr: 1, shadow: 1536 },
  low: { dpr: 0.75, shadow: 1024 },
};
/** Keep the high-refresh scene near one megapixel on Retina and FHD screens.
 * The stationary garage can use the full High preview resolution. */
export function renderScale(
  tier: QualityTier,
  width: number,
  height: number,
  dpr: number,
  garage: boolean,
) {
  if (tier !== 'sport') return Math.min(dpr, QUALITY_SETTINGS[tier].dpr);
  return garage
    ? Math.min(dpr, QUALITY_SETTINGS.high.dpr)
    : Math.min(dpr, QUALITY_SETTINGS.sport.dpr, Math.sqrt(925000 / Math.max(1, width * height)));
}
/** Sustained frame time drives tier changes; failed tiers use an increasing retry backoff. */
export class AutoQuality {
  tier: QualityTier = 'medium';
  ceiling = 2;
  elapsed = 0;
  sum = 0;
  frames = 0;
  slow = 0;
  stable = 0;
  recoveryTime = 0;
  failures = 0;
  sample(seconds: number): QualityTier | undefined {
    if (seconds <= 0 || !Number.isFinite(seconds)) return;
    this.recoveryTime = Math.max(0, this.recoveryTime - seconds);
    this.elapsed += seconds;
    this.sum += seconds;
    this.frames++;
    if (seconds > 0.022) this.slow++;
    if (this.elapsed < 3) return;
    const mean = this.sum / this.frames,
      bad = this.slow / this.frames;
    this.elapsed = this.sum = this.frames = this.slow = 0;
    const levels: QualityTier[] = ['low', 'medium', 'high'];
    let index = levels.indexOf(this.tier),
      next = index;
    if (mean > 0.02 || bad > 0.12) {
      next = Math.max(0, index - 1);
      this.ceiling = next;
      this.recoveryTime = 45 * Math.min(4, 2 ** this.failures++);
      this.stable = 0;
    } else if (mean < 0.0173 && bad < 0.01) {
      this.stable += 3;
      if (this.stable >= 12) {
        if (this.recoveryTime === 0) this.ceiling = 2;
        next = Math.min(this.ceiling, index + 1);
        this.stable = 0;
      }
    } else this.stable = 0;
    if (next !== index) {
      this.tier = levels[next];
      return this.tier;
    }
  }
}
