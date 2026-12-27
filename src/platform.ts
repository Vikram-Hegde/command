/* platform.ts — the only module that knows about browser differences.
   It exposes capability flags plus adapters; every other module depends on
   those, never on the browser. */

export interface Caps {
  faviconCache: boolean;
  canDiscard: boolean;
  canGroup: boolean;
  dataUrlDownloads: boolean;
  captureNeedsRepaint: boolean;
}

export interface Manifest {
  permissions?: string[];
  browser_specific_settings?: unknown;
}

export function detectCaps(manifest: Manifest): Caps {
  const isFirefox = !!manifest.browser_specific_settings;
  return {
    faviconCache: (manifest.permissions || []).includes('favicon'),
    canDiscard: !isFirefox,
    canGroup: !isFirefox,
    dataUrlDownloads: !isFirefox,
    captureNeedsRepaint: !isFirefox,
  };
}

/** Firefox exposes promise-based `browser`; Chrome only `chrome`. */
export function getApi(): typeof chrome {
  const g = globalThis as unknown as { browser?: typeof chrome; chrome?: typeof chrome };
  return (g.browser ?? g.chrome) as typeof chrome;
}

export function createPlatform(
  browserApi: typeof chrome = getApi(),
  manifest: Manifest = readManifest(browserApi),
): Platform {
  const caps = detectCaps(manifest);
  const pages = pagesFor(manifest);

  const page = (id: string): string => pages[id] || pages.newtab;
  const beforeCapture = async (): Promise<void> => {
    if (!caps.captureNeedsRepaint || typeof requestAnimationFrame !== 'function') return;
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  };
  const saveImage = async (dataUrl: string, filename: string): Promise<number | undefined> => {
    if (caps.dataUrlDownloads) {
      return browserApi.downloads.download({ url: dataUrl, filename, saveAs: false });
    }
    const blob = await (await fetch(dataUrl)).blob();
    const url = URL.createObjectURL(blob);
    const dlApi = browserApi.downloads;
    const id = (await dlApi.download({ url, filename, saveAs: false })) as unknown as number;
    const onChanged = (delta: chrome.downloads.DownloadDelta): void => {
      const state = delta.state?.current;
      if (delta.id === id && (state === 'complete' || state === 'interrupted')) {
        URL.revokeObjectURL(url);
        dlApi.onChanged.removeListener(onChanged);
      }
    };
    dlApi.onChanged.addListener(onChanged);
    return id;
  };

  return { api: browserApi, caps, page, newTab: page('newtab'), beforeCapture, saveImage };
}

export interface Platform {
  api: typeof chrome;
  caps: Caps;
  page(id: string): string;
  newTab: string;
  beforeCapture(): Promise<void>;
  saveImage(dataUrl: string, filename: string): Promise<number | undefined>;
}

function readManifest(browserApi: typeof chrome | undefined): Manifest {
  try {
    return (browserApi?.runtime?.getManifest?.() as Manifest) || {};
  } catch {
    return {};
  }
}

const CHROME_PAGES: Record<string, string> = {
  settings: 'chrome://settings',
  extensions: 'chrome://extensions',
  history: 'chrome://history',
  downloads: 'chrome://downloads',
  bookmarks: 'chrome://bookmarks',
  newtab: 'chrome://newtab',
  passwords: 'chrome://password-manager/passwords',
  clearData: 'chrome://settings/clearBrowserData',
  appearance: 'chrome://settings/appearance',
};
const FIREFOX_PAGES: Record<string, string> = {
  settings: 'about:preferences',
  extensions: 'about:addons',
  history: 'about:history',
  downloads: 'about:downloads',
  bookmarks: 'about:bookmarks',
  newtab: 'about:newtab',
  passwords: 'about:logins',
  clearData: 'about:preferences#privacy',
  appearance: 'about:preferences#appearance',
};

export function pagesFor(manifest: Manifest): Record<string, string> {
  return manifest.browser_specific_settings ? FIREFOX_PAGES : CHROME_PAGES;
}

const platform = createPlatform();

export const api = platform.api;
export const caps = platform.caps;
export const page = platform.page;
export const newTab = platform.newTab;
export const beforeCapture = platform.beforeCapture;
export const saveImage = platform.saveImage;

export function isInternalUrl(url: string): boolean {
  return /^(chrome|chrome-error|chrome-extension|about|edge|brave|opera|vivaldi|moz-extension|safari-web-extension):/i.test(
    url,
  );
}

export async function fileAccessAllowed(): Promise<boolean> {
  try {
    const ext = api.extension as unknown as { isAllowedFileSchemeAccess?: () => Promise<boolean> } | undefined;
    if (!ext || typeof ext.isAllowedFileSchemeAccess !== 'function') return true;
    return await ext.isAllowedFileSchemeAccess();
  } catch {
    return false;
  }
}

const googleFavicon = (url: string): string | null => {
  try {
    const host = new URL(url).hostname;
    return `https://www.google.com/s2/favicons?domain=${host}&sz=32`;
  } catch {
    return null;
  }
};

const faviconEndpoint = (url: string): string | null => {
  if (!caps.faviconCache) return null;
  try {
    if (!url || !/^https?:/i.test(url)) return null;
    return api.runtime.getURL('/_favicon/') + '?pageUrl=' + encodeURIComponent(url) + '&size=32';
  } catch {
    return null;
  }
};

export function faviconChain(url: string, direct: string | undefined): string[] {
  const chain: string[] = [];
  if (direct) chain.push(direct);
  const ep = faviconEndpoint(url);
  if (ep && ep !== direct) chain.push(ep);
  if (url && /^https?:/i.test(url)) {
    const fallback = googleFavicon(url);
    if (fallback && !chain.includes(fallback)) chain.push(fallback);
  }
  return chain;
}
