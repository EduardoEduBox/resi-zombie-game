import type { KillEvent } from './sim/host.ts';
import { TYPES } from './sim/types.ts';
import type { FireMode, KillerKind } from './sim/weapons.ts';

const KEEP = 6, LIFE = 5500; // lines, and ms each stays
/** A viewBox and a path. */
type Icon = [string, string];
// Side views of the weapons, pointing right. What the right button or X fires stands upright: a round, or as many as it takes.
export const ICONS: Record<KillerKind | FireMode, Icon> = {
  knife: ['0 0 36 16', 'M0 6h11V4h3v2h15l7 3-6 2H14v1h-3v-2H0z'],
  pistol: ['0 0 26 16', 'M1 2h22v5H12l-1 3H8l-2 6H1l2-8H1z'],
  shotgun: ['0 0 52 16', 'M0 6l12-3h38v3H34v3H20l-6-1-4 3-9 4z'],
  smg: ['0 0 40 16', 'M0 2h2v2h8V2h15V0h3v2h7v2h5v2h-5v2H24l3 7-4 1-3-8h-4l-2 6h-4l2-7H2v5H0z'],
  sniper: ['0 0 64 16', 'M0 6l12-1h5V4h2V3h-3V0h20v3h-3v1h2v1h27v2H40v2H26l-1 3h-5l1-3h-5l-2 4h-4l1-4-9 1-2 3H0z'],
  rifle: ['0 0 54 16', 'M0 3h10l3-1.5V0h1.5v1.5H39V.5h2V3h9v-.6h4V5h-4v-.6h-9v1H26V15l-4-1V7h-4l-3 6.5-3-1.5 3-5h-2L1 12H0z'],
  minigun: ['0 0 64 16', 'M43 4h15V3h6v8h-6v-1H43zM20 2h2V0h9v2h11v10H30v1a3 3 0 0 1-3 3h-6a3 3 0 0 1-3-3v-2h-6V9H7V7H2.5C1 7 .6 5.600 1.200 4.400L3.300.8C3.700.2 4.300 0 5 0h3v2H6.600L5.500 4.500H12V3h8z'],
  launcher: ['0 0 14 26', 'M7 0c3.3 2 4.8 5.2 4.8 9.4H2.2C2.2 5.2 3.7 2 7 0zM1.6 10.8h10.8v2.8H1.6zM1.6 15h10.8v7.4H1.6zM.6 23.6h12.8V26H.6z'],
  burst: ['0 0 26 22', 'M3.5 0C5.8 2 7 4.7 7 8.2V16H0V8.2C0 4.7 1.2 2 3.5 0zM0 17.8h7V22H0zM13 0c2.3 2 3.5 4.7 3.5 8.2V16h-7V8.2C9.5 4.7 10.7 2 13 0zM9.5 17.8h7V22h-7zM22.5 0C24.8 2 26 4.7 26 8.2V16h-7V8.2C19 4.7 20.2 2 22.5 0zM19 17.8h7V22h-7z'],
  double: ['0 0 22 24', 'M2 0h5.6a1.2 1.2 0 0 1 1.2 1.2V16.2H.8V1.2A1.2 1.2 0 0 1 2 0zM.8 18h8v3.4h.8V24H0v-2.6h.8zM14.4 0H20a1.2 1.2 0 0 1 1.2 1.2v15h-8v-15A1.2 1.2 0 0 1 14.4 0zM13.2 18h8v3.4h.8V24h-9.6v-2.6h.8z'],
  spin: ['0 0 24 24', 'M0.4 12a11.6 11.6 0 1 1 23.2 0 11.6 11.6 0 1 1 -23.2 0zM2.1 12a9.9 9.9 0 1 0 19.8 0 9.9 9.9 0 1 0 -19.8 0zM9.65 6.1a2.35 2.35 0 1 1 4.7 0 2.35 2.35 0 1 1 -4.7 0zM14.76 9.05a2.35 2.35 0 1 1 4.7 0 2.35 2.35 0 1 1 -4.7 0zM14.76 14.95a2.35 2.35 0 1 1 4.7 0 2.35 2.35 0 1 1 -4.7 0zM9.65 17.9a2.35 2.35 0 1 1 4.7 0 2.35 2.35 0 1 1 -4.7 0zM4.54 14.95a2.35 2.35 0 1 1 4.7 0 2.35 2.35 0 1 1 -4.7 0zM4.54 9.05a2.35 2.35 0 1 1 4.7 0 2.35 2.35 0 1 1 -4.7 0zM10.7 12a1.3 1.3 0 1 1 2.6 0 1.3 1.3 0 1 1 -2.6 0z'],
  grenade: ['0 0 14 16', 'M5 0h7v2l2 6-1 1-2-5H9v1a5.5 5.5 0 1 1-4 0z'],
};
const HEADSHOT: Icon = ['0 0 16 16', 'M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zm0 2.2a5.8 5.8 0 1 1 0 11.6A5.8 5.8 0 0 1 8 2.2zM8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'];
const SVG = 'http://www.w3.org/2000/svg';

export function icon([box, path]: Icon, label: string) {
  const svg = document.createElementNS(SVG, 'svg'), p = document.createElementNS(SVG, 'path');
  svg.setAttribute('viewBox', box);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  p.setAttribute('d', path);
  svg.append(p);
  return svg;
}
function span(text: string, cls = '') {
  const s = document.createElement('span');
  s.textContent = text; // nicknames come from other people: never as HTML
  s.className = cls;
  return s;
}

/** Who killed what, newest at the bottom. */
export class Feed {
  el: HTMLElement;

  constructor(el: HTMLElement) { this.el = el; }

  #add(li: HTMLLIElement) {
    this.el.append(li);
    while (this.el.children.length > KEEP) this.el.firstElementChild!.remove();
    setTimeout(() => li.classList.add('old'), LIFE - 500);
    setTimeout(() => li.remove(), LIFE);
  }

  kill({ name, w, h, k }: KillEvent, { color, mine }: { color: string; mine: boolean }) {
    const li = document.createElement('li');
    li.classList.toggle('mine', mine);
    const who = span(name, 'who');
    who.style.color = color;
    li.append(who, icon(ICONS[w], w));
    if (h) li.append(icon(HEADSHOT, 'tiro na cabeça'));
    li.append(span(TYPES[k].name, `prey ${k}`));
    this.#add(li);
  }

  note(text: string, cls = '') {
    const li = document.createElement('li');
    li.append(span(text, cls));
    this.#add(li);
  }

  clear() { this.el.replaceChildren(); }
}
