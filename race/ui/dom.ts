/** Required elements belong to the static shell in index.html. */
export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing game element #${id}`);
  return node as T;
}

export function markOption(button: HTMLButtonElement, active: boolean) {
  button.classList.toggle('active', active);
  button.setAttribute('aria-pressed', String(active));
}
