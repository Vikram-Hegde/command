/* types.ts — domain types shared across data, search, state, and UI modules. */
import type { Action } from './actions/registry.js';

export const GROUPS = {
  calculator: 'Calculator',
  goTo: 'Go To',
  search: 'Search',
  currentTabs: 'Current / Open Tabs',
  openTabs: 'Open Tabs',
  actions: 'Actions',
  bookmarks: 'Bookmarks',
  history: 'History',
  recentlyClosed: 'Recently Closed',
} as const;

export type GroupId = (typeof GROUPS)[keyof typeof GROUPS];

export type ResultKind = 'tab' | 'action' | 'bookmark' | 'history' | 'calc' | 'url' | 'search';

export interface ResultItem {
  kind: ResultKind;
  group: GroupId;
  title: string;
  subtitle?: string;
  icon?: string;
  url?: string;
  directIcon?: string;
  tabId?: number;
  windowId?: number;
  active?: boolean;
  actionId?: string;
  value?: string;
  def?: Action;
  score: number;
}

export interface DataCache {
  tabs: chrome.tabs.Tab[];
  bookmarks: chrome.bookmarks.BookmarkTreeNode[];
  history: chrome.history.HistoryItem[];
  closed: chrome.sessions.Session[];
}
