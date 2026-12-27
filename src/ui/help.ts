/* ui/help.ts — static keyboard cheatsheet markup; hosts inject it into their list container. */
import { MODES } from '../modes.js';

export function helpHtml(): string {
  const rows = (list: [string, string][]) =>
    list
      .map(
        ([k, d]) =>
          `<div class="cmdk-help-row"><span class="cmdk-help-k">${k}</span><span class="cmdk-help-d">${d}</span></div>`,
      )
      .join('');
  const modeRows: [string, string][] = MODES.map((m) => [m.key, m.help]);
  modeRows.push(['i', 'Search the current scope'], ['?', 'Toggle this help']);
  return `
    <div class="cmdk-help">
      <div class="cmdk-help-head">Keyboard reference</div>
      <div class="cmdk-help-sec">Modes <span>Esc from search, then…</span></div>
      ${rows(modeRows)}
      <div class="cmdk-help-sec">Navigate <span>in NORMAL mode</span></div>
      ${rows([
        ['↑ ↓ / j k', 'Move selection'],
        ['↵', 'Open'],
        ['⇧↵', 'Open in new tab'],
        ['⌃↵ / ⌘↵', 'Open in background'],
        ['esc', 'Back · close'],
        ['q', 'Close palette'],
      ])}
    </div>`;
}
