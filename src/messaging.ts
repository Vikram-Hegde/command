/* messaging.ts — typed message contract and helpers for every extension surface. */
import { api } from './platform.js';
import type { HandlerId } from './actions/handlers.js';

export interface SnapshotResponse {
  tabs: chrome.tabs.Tab[];
  recentHistory: chrome.history.HistoryItem[];
  bookmarks: chrome.bookmarks.BookmarkTreeNode[];
  recentlyClosed: chrome.sessions.Session[];
}

export interface SearchHistoryResponse {
  results: chrome.history.HistoryItem[];
}

export interface OkResponse {
  ok: true;
}

export interface ErrorResponse {
  ok: false;
  error: string;
}

export type RuntimeMessage =
  | { type: 'SNAPSHOT' }
  | { type: 'SEARCH_HISTORY'; query: string }
  | { type: 'EXEC'; action: HandlerId; payload?: Record<string, unknown> }
  | { type: 'NEW_TAB'; url: string }
  | { type: 'OPEN_URL'; url: string; tabId?: number };

export type RuntimeMessageType = RuntimeMessage['type'];
export type MessageOf<T extends RuntimeMessageType> = Extract<RuntimeMessage, { type: T }>;

export type RuntimeResponse = {
  SNAPSHOT: SnapshotResponse;
  SEARCH_HISTORY: SearchHistoryResponse;
  EXEC: OkResponse;
  NEW_TAB: OkResponse;
  OPEN_URL: OkResponse;
};

export type ResponseOf<T extends RuntimeMessageType> = RuntimeResponse[T];

export interface TabMessage {
  type: 'TOGGLE_PALETTE';
}

const isErrorResponse = (value: unknown): value is ErrorResponse =>
  !!value && typeof value === 'object' && 'ok' in value && (value as { ok: unknown }).ok === false;

export async function send<M extends RuntimeMessage>(msg: M): Promise<ResponseOf<M['type']>> {
  const res = (await api.runtime.sendMessage(msg)) as ResponseOf<M['type']> | ErrorResponse;
  if (isErrorResponse(res)) throw new Error(res.error);
  return res;
}

export const fetchSnapshot = (): Promise<SnapshotResponse> => send({ type: 'SNAPSHOT' });

export const searchHistory = (query: string): Promise<SearchHistoryResponse> => send({ type: 'SEARCH_HISTORY', query });

export const exec = (action: HandlerId, payload: Record<string, unknown> = {}): Promise<OkResponse> =>
  send({ type: 'EXEC', action, payload });

export const newTab = (url: string): Promise<OkResponse> => send({ type: 'NEW_TAB', url });

export const openUrl = (url: string, opts: { tabId?: number } = {}): Promise<OkResponse> =>
  send({ type: 'OPEN_URL', url, ...opts });

export function sendToTab<T = unknown>(tabId: number, msg: TabMessage): Promise<T> {
  return api.tabs.sendMessage(tabId, msg) as Promise<T>;
}
