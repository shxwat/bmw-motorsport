import { readSetting, saveSetting } from '../storage.ts';
import { element as $ } from './dom.ts';

export function driverPreferences() {
  function choice<T extends string>(id: string, choices: readonly T[], fallback: T) {
    const input = $<HTMLSelectElement>(id);
    const key = 'm-drive-' + id;
    const saved = readSetting(key);
    input.value = choices.find((choice) => choice === saved) ?? fallback;
    input.onchange = () => saveSetting(key, input.value);
    return () => input.value as T;
  }
  function toggle(id: string, defaultOn: boolean) {
    const input = $<HTMLInputElement>(id);
    const key = 'm-drive-' + id;
    const stored = readSetting(key);
    input.checked = stored === null ? defaultOn : stored === 'true';
    input.onchange = () => saveSetting(key, String(input.checked));
    return input;
  }
  return {
    steering: choice('steering', ['smooth', 'balanced', 'direct'] as const, 'balanced'),
    pace: choice('pace', ['club', 'sport', 'pro'] as const, 'sport'),
    line: toggle('driving-line', false),
    coach: toggle('coach', true),
    motion: toggle('camera-motion', !matchMedia('(prefers-reduced-motion: reduce)').matches),
  };
}
