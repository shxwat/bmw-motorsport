/** Local bench instrumentation only; normal gameplay allocates no profiling records. */
export class FrameProfiler {
  readonly enabled: boolean;
  readonly slow: { time: number; total: number; costs: Record<string, number> }[] = [];
  private started = 0;
  private previous = 0;
  private costs: Record<string, number> = {};
  constructor(enabled: boolean) {
    this.enabled = enabled;
  }
  begin() {
    if (!this.enabled) return;
    this.started = this.previous = performance.now();
    this.costs = {};
  }
  mark(stage: string) {
    if (!this.enabled) return;
    const now = performance.now();
    this.costs[stage] = (this.costs[stage] || 0) + now - this.previous;
    this.previous = now;
  }
  end(time: number) {
    if (!this.enabled) return;
    const total = performance.now() - this.started;
    if (total > 25) {
      this.slow.push({ time, total, costs: this.costs });
      if (this.slow.length > 64) this.slow.shift();
    }
  }
}
