// background.ts — MV3 service worker (Chrome) / event page (Firefox).
import { api } from './platform.js';
import { handlers } from './actions/handlers.js';
import { togglePaletteOnTab } from './palette/toggle.js';
import type { MessageOf, ResponseOf, RuntimeMessage, RuntimeMessageType } from './messaging.js';

type MessageHandler<K extends RuntimeMessageType> = (
  msg: MessageOf<K>,
  sender: chrome.runtime.MessageSender,
) => Promise<ResponseOf<K>>;

const MESSAGE_HANDLERS: { [K in RuntimeMessageType]: MessageHandler<K> } = {
  SNAPSHOT: async () => {
    const [tabs, recentHistory, bookmarks, recentlyClosed] = await Promise.all([
      api.tabs.query({}),
      api.history.search({ text: '', maxResults: 8, startTime: Date.now() - 30 * 864e5 }),
      queryBookmarks(''),
      api.sessions.getRecentlyClosed({ maxResults: 5 }).catch(() => [] as chrome.sessions.Session[]),
    ]);
    return { tabs, recentHistory, bookmarks, recentlyClosed };
  },
  SEARCH_HISTORY: async (msg) => {
    const results = await api.history.search({ text: String(msg.query || '').slice(0, 100), maxResults: 12 });
    return { results };
  },
  EXEC: async (msg, sender) => {
    const handler = handlers[msg.action];
    if (typeof handler !== 'function') throw new Error(`unknown action: ${msg.action}`);
    await handler(msg.payload ?? {}, sender);
    return { ok: true };
  },
  NEW_TAB: async (msg) => {
    if (!msg.url || typeof msg.url !== 'string') throw new Error('invalid url');
    await api.tabs.create({ url: msg.url, active: true });
    return { ok: true };
  },
  OPEN_URL: async (msg, sender) => {
    if (!msg.url || typeof msg.url !== 'string') throw new Error('invalid url');
    const targetId = msg.tabId ?? sender.tab?.id;
    if (targetId) await api.tabs.update(targetId, { url: msg.url });
    else await api.tabs.create({ url: msg.url });
    return { ok: true };
  },
};

api.commands?.onCommand.addListener(async (command: string) => {
  if (command !== 'open-palette') return;
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  try {
    await togglePaletteOnTab(tab.id);
  } catch {
    console.warn('[CommandK] cannot reach tab:', tab.url);
  }
});

api.runtime.onMessage.addListener(
  (msg: unknown, sender: chrome.runtime.MessageSender, sendResponse: (response: unknown) => void) => {
    if (!msg || typeof msg !== 'object' || !('type' in msg)) {
      sendResponse({ ok: false, error: 'malformed message' });
      return false;
    }
    const type = (msg as { type: string }).type;
    if (!Object.hasOwn(MESSAGE_HANDLERS, type)) {
      sendResponse({ ok: false, error: `unknown message: ${type}` });
      return false;
    }
    const handler = MESSAGE_HANDLERS[type as RuntimeMessageType] as (
      m: RuntimeMessage,
      s: chrome.runtime.MessageSender,
    ) => Promise<unknown>;
    void (async () => {
      try {
        sendResponse(await handler(msg as RuntimeMessage, sender));
      } catch (err) {
        sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
      }
    })();
    return true;
  },
);

async function queryBookmarks(q: string): Promise<chrome.bookmarks.BookmarkTreeNode[]> {
  try {
    if (!q) {
      const tree = await api.bookmarks.getTree();
      return flattenBookmarks(tree).slice(0, 30);
    }
    return await api.bookmarks.search(String(q).slice(0, 50));
  } catch {
    return [];
  }
}

function flattenBookmarks(
  nodes: chrome.bookmarks.BookmarkTreeNode[],
  out: chrome.bookmarks.BookmarkTreeNode[] = [],
): chrome.bookmarks.BookmarkTreeNode[] {
  for (const n of nodes) {
    if (n.url) out.push(n);
    if (n.children) flattenBookmarks(n.children, out);
    if (out.length > 60) break;
  }
  return out;
}
