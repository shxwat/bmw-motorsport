import type { PreparedCar } from '../garage/collection.ts';
import { paintOptions, paintKey } from '../garage/paint.ts';
import { saveSetting } from '../storage.ts';
import {
  coats,
  readBuild,
  saveBuild,
  wheels as wheelPalette,
  type Build,
} from '../vehicle/individual.ts';
import { LIVERIES } from '../vehicle/livery.ts';
import { element as $, markOption } from './dom.ts';

export function createCustomization(invalidate: () => void) {
  let current: PreparedCar | undefined;

  function updateBuild(change: Partial<Build>) {
    if (!current) return;
    Object.assign(current.build, change);
    saveBuild(current.model.id, current.build);
    render(current);
  }

  const paints = paintOptions.map((paint) => {
    const button = document.createElement('button');
    button.className = 'paint';
    button.style.background = paint.color;
    button.title = paint.name;
    button.setAttribute('aria-label', paint.name);
    button.onclick = () => {
      if (!current) return;
      current.paint = paint;
      saveSetting(paintKey(current.model.id), paint.id);
      updateBuild({ body: undefined });
    };
    $('paints').append(button);
    return button;
  });

  const liveries = LIVERIES.map(({ id, name }) => {
    const button = document.createElement('button');
    button.className = 'livery livery-' + id;
    button.title = name;
    button.dataset.livery = id;
    button.setAttribute('aria-label', name);
    button.onclick = () => {
      if (current?.model.id !== 'gtr') updateBuild({ livery: id });
    };
    $('liveries').append(button);
    return button;
  });

  const bodyColour = $<HTMLInputElement>('body-colour'),
    accentColour = $<HTMLInputElement>('accent-colour'),
    digits = $<HTMLInputElement>('race-digits');
  function choice(group: string, label: string, click: () => void) {
    const button = document.createElement('button');
    button.textContent = label;
    button.title = label;
    button.onclick = click;
    $(group).append(button);
    return button;
  }
  const coatButtons = coats.map((coat) => choice('coat-choice', coat, () => updateBuild({ coat })));
  const badgeButtons = (['auto', 'on', 'off'] as const).map((badge) =>
    choice('badge-choice', badge, () => updateBuild({ badge })),
  );
  const wheelButtons = wheelPalette.map(([name, color], wheel) => {
    const b = choice('rim-choice', name, () => updateBuild({ wheel }));
    b.style.setProperty('--metal', color || '#606770');
    return b;
  });
  bodyColour.oninput = () => updateBuild({ body: bodyColour.value });
  accentColour.oninput = () => updateBuild({ accent: accentColour.value });
  const tag = $<HTMLInputElement>('driver-tag');
  tag.onfocus = () => {
    tag.select();
    document.querySelector<HTMLButtonElement>('[data-angle=rear]')!.click();
  };
  tag.oninput = () => {
    tag.value = tag.value
      .toUpperCase()
      .replace(/[^A-Z0-9 -]/g, '')
      .slice(0, 8);
    if (!current) return;
    current.build.tag = tag.value.trim() || undefined;
    current.setTag(current.build.tag);
    saveBuild(current.model.id, current.build);
    invalidate();
  };
  tag.onblur = () => {
    tag.value = current?.build.tag ?? '';
  };
  digits.oninput = () => {
    digits.value = digits.value.replace(/[^0-9]/g, '');
    if (digits.value) updateBuild({ number: digits.value.padStart(2, '0'), badge: 'on' });
  };
  digits.onblur = () => {
    digits.value = current?.build.number ?? '01';
  };
  digits.onfocus = () => digits.select();
  $('customize').onclick = () => {
    const open = $('individual').hidden;
    $('quick-build').hidden = open;
    $('individual').hidden = !open;
    document.querySelector('.build')!.classList.toggle('editing', open);
    $('customize').setAttribute('aria-expanded', String(open));
    $('customize').querySelector('span')!.textContent = open ? 'Done' : 'Customize';
    $('customize').querySelector('b')!.textContent = open ? '✓' : '↗';
  };

  $('reset-individual').onclick = () =>
    updateBuild({ ...readBuild(null), tag: undefined, livery: current?.build.livery ?? 'clean' });

  function render(car: PreparedCar) {
    const { paint, build } = car;
    const { livery } = build;
    const body = build.body ?? paint.color;
    const accent = build.accent ?? paint.ink;
    if (document.activeElement !== tag) tag.value = build.tag ?? '';
    car.setTag(build.tag);
    car.rims(build.wheel);
    car.livery.set(livery, accent, paint.ink2, build.number, build.badge);
    car.applyPaint(paint, build);
    invalidate();

    // The GTR retains its factory #42 graphics.
    const locked = car.model.id === 'gtr';
    const label = locked ? 'Factory #42' : LIVERIES.find((item) => item.id === livery)!.name;
    $('liveries').classList.toggle('locked', locked);
    $('liveries').inert = locked;
    $('livery-name').textContent = label;
    $('plate-info').textContent = label;
    $('paint-name').textContent = build.body ? 'Custom ' + body.toUpperCase() : paint.name;
    paints.forEach((button, i) =>
      markOption(button, !build.body && paintOptions[i].id === paint.id),
    );
    liveries.forEach((button) => markOption(button, button.dataset.livery === livery));
    bodyColour.value = body;
    accentColour.value = accent;
    $('body-hex').textContent = body.toUpperCase();
    $('accent-control').hidden =
      locked || !['twin', 'sash', 'fade', 'side', 'art'].includes(livery);
    $('plate-row').hidden = locked;
    $('rim-name').textContent = wheelPalette[build.wheel][0];
    if (document.activeElement !== digits) digits.value = build.number;
    coatButtons.forEach((button, i) => markOption(button, build.coat === coats[i]));
    badgeButtons.forEach((button) => markOption(button, build.badge === button.title));
    wheelButtons.forEach((button, i) => markOption(button, build.wheel === i));
  }

  return {
    select(car: PreparedCar) {
      current = car;
      render(car);
    },
  };
}
