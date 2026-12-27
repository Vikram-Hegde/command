/* modes.ts — vim-style scopes and keyboard intents. */

import { GROUPS, type GroupId, type ResultItem } from './types.js';

export const SCOPES = ['all', 'tabs', 'history', 'bookmarks', 'actions'] as const;
export type Scope = (typeof SCOPES)[number];

export interface Mode {
  id: Scope;
  key: string;
  label: string;
  placeholder: string;
  help: string;
  groups: GroupId[] | null;
}

export const MODES: Mode[] = [
  {
    id: 'all',
    key: '/',
    label: 'All',
    placeholder: 'Type a command, tab, bookmark…',
    help: 'Search everything',
    groups: null,
  },
  {
    id: 'tabs',
    key: 't',
    label: 'Tabs',
    placeholder: 'Search open tabs…',
    help: 'Open tabs only',
    groups: [GROUPS.currentTabs, GROUPS.openTabs],
  },
  {
    id: 'history',
    key: 'h',
    label: 'History',
    placeholder: 'Search history…',
    help: 'History and recently closed',
    groups: [GROUPS.history, GROUPS.recentlyClosed],
  },
  {
    id: 'bookmarks',
    key: 'b',
    label: 'Bookmarks',
    placeholder: 'Search bookmarks…',
    help: 'Bookmarks only',
    groups: [GROUPS.bookmarks],
  },
  {
    id: 'actions',
    key: 'a',
    label: 'Actions',
    placeholder: 'Search actions…',
    help: 'Browser actions only',
    groups: [GROUPS.actions],
  },
];

export const modeById = (id: string): Mode => MODES.find((m) => m.id === id) || MODES[0];

export const modeByKey = (key: string): Mode | undefined => MODES.find((m) => m.key === key);

export const scopedItems = (items: ResultItem[], modeId: string): ResultItem[] => {
  const m = modeById(modeId);
  const groups = m.groups;
  return groups ? items.filter((it) => groups.includes(it.group)) : items;
};

export type Intent =
  | { type: 'help' }
  | { type: 'mode'; mode: Scope }
  | { type: 'search' }
  | { type: 'move'; delta: number }
  | { type: 'choose' }
  | { type: 'escape' }
  | { type: 'close' };

export function commandIntent(key: string): Intent | null {
  if (key === '?') return { type: 'help' };
  const m = modeByKey(key);
  if (m) return { type: 'mode', mode: m.id };
  if (key === 'i') return { type: 'search' };
  if (key === 'j' || key === 'ArrowDown') return { type: 'move', delta: 1 };
  if (key === 'k' || key === 'ArrowUp') return { type: 'move', delta: -1 };
  if (key === 'Enter') return { type: 'choose' };
  if (key === 'Escape') return { type: 'escape' };
  if (key === 'q') return { type: 'close' };
  return null;
}
