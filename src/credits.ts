import { $ } from './dom.ts';
import type { Store } from './main.ts';

const URL_ = 'https://api.github.com/repos/almeidiano/resi-zombie-game/contributors';
const PAGE = 100; // the most GitHub gives at once
const TOOLS = /bot|claude|copilot|cursor|aider|devin|sweep|renovate|dependabot/i; // some have an ordinary account

/** What is used of GitHub's answer. */
export interface Contributor { login: string; type: string; contributions: number }

/** Only people: no bots and no AI agents. */
export const people = (list: Contributor[]) => list.filter((c) => c.type === 'User' && !TOOLS.test(c.login));

async function ask() {
  const all: Contributor[] = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`${URL_}?per_page=${PAGE}&page=${page}`);
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const part: Contributor[] = await res.json();
    all.push(...part);
    if (part.length < PAGE) return people(all).map(({ login, type, contributions }) => ({ login, type, contributions }));
  }
}

let fresh = false; // asked since the page was opened

/** Fills the credits with whoever contributed on GitHub, most first. Until it answers, or if it does not, with the last list it gave. */
export async function showCredits(store: Store) {
  let list = store.get<Contributor[]>('credits', []);
  const draw = (note: string) => {
    $('people').replaceChildren(...list.map((c) => {
      const li = document.createElement('li'), count = document.createElement('small');
      count.textContent = `${c.contributions} ${c.contributions === 1 ? 'contribuição' : 'contribuições'}`;
      li.append(c.login, count);
      return li;
    }));
    $('creditsNote').textContent = list.length ? '' : note;
  };
  draw('Consultando o GitHub');
  if (fresh) return;
  try { store.set('credits', list = await ask()); fresh = true; draw(''); }
  catch { draw('O GitHub não respondeu. Tente mais tarde.'); } // it allows 60 questions an hour from one address
}
