import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { renderScale, AutoQuality, QUALITY_SETTINGS, type QualityTier } from './quality.ts';
import { readSetting, saveSetting } from '../storage.ts';
import { element as $ } from '../ui/dom.ts';

interface DisplayOptions {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  touchDevice: boolean;
  invalidateGarage: () => void;
  setQuality: (tier: QualityTier) => void;
  inGarage: () => boolean;
  previewing: () => boolean;
  world: () => { sun: THREE.DirectionalLight } | undefined;
  diagnostics: () => string;
}

export function createDisplay(options: DisplayOptions) {
  const { renderer, camera, controls, touchDevice, invalidateGarage } = options;
  function resize() {
    scaleCanvas();
    invalidateGarage();
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    if (options.inGarage()) {
      const portrait = innerHeight >= innerWidth;
      const editing = !document.getElementById('workshop')!.hidden;
      const compact = innerHeight <= 560 && !portrait;
      const aspect = innerWidth / innerHeight;
      camera.fov = THREE.MathUtils.radToDeg(
        2 *
          Math.atan(
            (portrait
              ? Math.max(0.375, 0.566 * aspect)
              : Math.max(0.58, Math.min(0.87, aspect * (editing ? 0.306 : 0.315)))) / aspect,
          ),
      );
      camera.updateProjectionMatrix();
      controls.target.set(0, 0.73, 0);
      camera.setViewOffset(
        innerWidth,
        innerHeight,
        portrait ? 0 : -innerWidth * (editing ? 0.166 : 0.155),
        innerHeight *
          (portrait ? (editing ? 0.274 : 0.211) : compact ? 0.105 : editing ? 0.099 : 0.067),
        innerWidth,
        innerHeight,
      );
    } else camera.clearViewOffset();
  }
  window.addEventListener('resize', resize);
  const autoQuality = new AutoQuality();
  const qualityOptions = ['auto', 'sport', 'high', 'medium', 'low'] as const;
  function preferredQuality() {
    if (new URLSearchParams(location.search).get('fps') === '120') return 'sport';

    const saved = readSetting('m-drive-graphics');
    return qualityOptions.find((q) => q === saved) ?? 'auto';
  }
  let quality: 'auto' | QualityTier = preferredQuality(),
    activeTier: QualityTier = 'medium',
    pixelRatio = 1,
    frameAverage = 1 / 60,
    metricsTime = 0,
    metricsFrames = 0;
  function scaleCanvas() {
    pixelRatio = renderScale(
      activeTier,
      innerWidth,
      innerHeight,
      devicePixelRatio,
      options.previewing(),
    );
    if (renderer.getPixelRatio() !== pixelRatio) renderer.setPixelRatio(pixelRatio);
  }
  function applyQuality(tier: QualityTier) {
    invalidateGarage();
    activeTier = tier;
    scaleCanvas();
    const world = options.world();
    if (world && world.sun.shadow.mapSize.x !== QUALITY_SETTINGS[tier].shadow) {
      world.sun.shadow.mapSize.setScalar(QUALITY_SETTINGS[tier].shadow);
      world.sun.shadow.map?.dispose();
      world.sun.shadow.map = null;
    }
    options.setQuality(tier);
    $('quality').textContent =
      quality === 'sport'
        ? 'SPORT / 120 HZ'
        : quality === 'auto'
          ? `QUALITY AUTO / ${tier.toUpperCase()}`
          : `QUALITY ${tier.toUpperCase()}`;
  }
  $('quality').onclick = () => {
    quality = qualityOptions[(qualityOptions.indexOf(quality) + 1) % qualityOptions.length];
    const url = new URL(location.href);
    if (url.searchParams.has('fps')) {
      url.searchParams.delete('fps');
      history.replaceState(history.state, '', url);
    }

    saveSetting('m-drive-graphics', quality);
    applyQuality(quality === 'auto' ? autoQuality.tier : quality);
  };
  if (touchDevice) autoQuality.tier = 'low';
  applyQuality(quality === 'auto' ? autoQuality.tier : quality);
  resize();
  let bench: HTMLOutputElement | undefined;
  if (new URLSearchParams(location.search).has('bench')) {
    bench = document.createElement('output');
    bench.id = 'bench';
    bench.style.cssText =
      'position:fixed;top:68px;left:50%;transform:translateX(-50%);z-index:90;white-space:pre;background:#001b;color:#dfc;font:11px monospace;padding:8px;pointer-events:none';
    document.body.append(bench);
  }
  function samplePerformance(dt: number, racing: boolean) {
    if (dt <= 0 || dt > 0.5 || document.hidden) return;
    frameAverage += (dt - frameAverage) * 0.03;
    metricsTime += dt;
    metricsFrames++;
    if (quality === 'auto' && racing) {
      const next = autoQuality.sample(dt);
      if (next) applyQuality(next);
    }
    if (metricsTime > 1) {
      $('performance').textContent = `${Math.round(metricsFrames / metricsTime)} FPS`;
      if (bench)
        bench.textContent = `${Math.round(metricsFrames / metricsTime)} FPS · ${renderer.info.render.calls} draws · ${Math.round(renderer.info.render.triangles / 1000)}k triangles · DPR ${pixelRatio.toFixed(2)}\n${options.diagnostics()} · frame ${(frameAverage * 1000).toFixed(1)} ms`;
      metricsTime = 0;
      metricsFrames = 0;
    }
  }

  return {
    resize,
    scaleCanvas,
    samplePerformance,
    refresh: () => applyQuality(activeTier),
    get tier() {
      return activeTier;
    },
  };
}
