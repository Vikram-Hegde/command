/* palette/toggle.ts — open the overlay on a tab, injecting the content bundle on demand. */
import { api } from '../platform.js';
import { sendToTab } from '../messaging.js';

async function toggleWithRetry(tabId: number, attempts = 4): Promise<void> {
  for (let i = 0; i < attempts; i++) {
    try {
      await sendToTab(tabId, { type: 'TOGGLE_PALETTE' });
      return;
    } catch (err) {
      if (i === attempts - 1) throw err;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
}

export async function togglePaletteOnTab(tabId: number): Promise<void> {
  try {
    await sendToTab(tabId, { type: 'TOGGLE_PALETTE' });
  } catch {
    await api.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    await api.scripting.insertCSS({ target: { tabId }, files: ['host.css'] });
    await toggleWithRetry(tabId);
  }
}
