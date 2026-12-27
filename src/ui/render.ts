/* ui/render.ts — rendering helpers (favicon, items, empty states). */
import { faviconChain } from '../platform.js';
import { modeById, type Scope } from '../modes.js';
import type { LoadState } from '../palette/state.js';
import type { ResultItem } from '../types.js';

const attrEsc = (s: string): string => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

export const escHtml = (s: unknown): string =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const favSpan = (it: ResultItem, PH: Record<string, string>): string => {
  const chain = faviconChain(it.url ?? '', it.directIcon);
  if (!chain.length) return `<span class="fav fav-ic">${(PH && PH[it.icon ?? '']) || (PH && PH.globe) || ''}</span>`;
  const [first, ...rest] = chain;
  const fb = rest.length ? ` data-fb="${rest.map(encodeURIComponent).join('|')}"` : '';
  return `<span class="fav"><img data-fav src="${attrEsc(first)}"${fb} alt=""/></span>`;
};

export const advanceFav = (img: HTMLImageElement, PH: Record<string, string>): void => {
  const next = (img.getAttribute('data-fb') || '').split('|').filter(Boolean);
  if (next.length) {
    const first = decodeURIComponent(next.shift() || '');
    img.setAttribute('data-fb', next.join('|'));
    img.src = first;
  } else if (img.parentNode) {
    (img.parentNode as Element).innerHTML = (PH && PH.globe) || '';
  }
};

export function itemsHtml(items: ResultItem[], selected: number, PH: Record<string, string> = {}): string {
  let html = '';
  let lastGroup: string | null = null;
  items.forEach((it, i) => {
    if (it.group !== lastGroup) {
      html += `<div class="cmdk-group">${it.group}</div>`;
      lastGroup = it.group;
    }
    html +=
      `<div class="cmdk-item${i === selected ? ' selected' : ''}" data-i="${i}">${favSpan(it, PH)}` +
      `<div class="t"><b>${escHtml(it.title)}</b><span>${escHtml(it.subtitle || '')}</span></div>` +
      `<span class="k">${it.kind === 'tab' && it.active ? 'current' : it.kind}</span></div>`;
  });
  return html;
}

export function emptyHtml(scope: Scope, query: string, engine: string, load: LoadState = 'ready'): string {
  if (load === 'loading') return '<div class="cmdk-empty">Loading…</div>';
  if (load === 'error')
    return `<div class="cmdk-empty">Couldn't load browser data.${scope === 'all' && query.trim() ? ' Press Enter to search the web.' : ' The extension may have been reloaded.'}</div>`;
  if (scope === 'all')
    return `<div class="cmdk-empty">No results — press Enter to search “${escHtml(query)}” on ${escHtml(engine)}</div>`;
  return `<div class="cmdk-empty">No matching ${escHtml(modeById(scope).label.toLowerCase())} — press Esc then / to search everywhere</div>`;
}
