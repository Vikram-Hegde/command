/* CommandK overlay — injected on every page, renders into a shadow root. */
import { api, beforeCapture } from './platform.js';
import { PHOSPHOR } from './phosphor-icons.js';
import { createPaletteController } from './palette/controller.js';
import { runAction, type ActionHost } from './actions/execute.js';
import type { LocalActionId } from './actions/registry.js';
import { exec as execMsg, newTab as newTabMsg, openUrl as openUrlMsg } from './messaging.js';

(() => {
  if ((window as unknown as { __cmdk_injected?: boolean }).__cmdk_injected) return;
  (window as unknown as { __cmdk_injected: boolean }).__cmdk_injected = true;

  let host: HTMLElement | null = null;
  let shadow: ShadowRoot | null = null;
  const els: Record<string, HTMLElement> = {};
  let isOpen = false;
  let opening = false;
  let palette: ReturnType<typeof createPaletteController> | null = null;
  let shadowSheet: CSSStyleSheet | null = null;
  let cssState: 'idle' | 'loading' | 'ready' = 'idle';
  let cssPromise: Promise<void> | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  const LOCAL_ACTIONS: Record<LocalActionId, () => unknown> = {
    print: () => window.print(),
    'view-source': () => window.open('view-source:' + location.href, '_blank'),
    'scroll-top': () => window.scrollTo({ top: 0, behavior: 'smooth' }),
    'scroll-bottom': () => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }),
    fullscreen: () =>
      document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(),
  };

  const actionHost: ActionHost = {
    exec: (action, payload) => execMsg(action, payload),
    clipboard: (text) => navigator.clipboard.writeText(text),
    pageInfo: () => ({ url: location.href, title: document.title }),
    local: (action) => LOCAL_ACTIONS[action](),
    beforeCapture,
  };

  function toast(msg: string): void {
    if (!els.inp) return;
    const inp = els.inp as HTMLInputElement;
    inp.value = '';
    inp.placeholder = msg;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastTimer = null;
      palette?.renderStatus();
    }, 1500);
  }

  function buildShell(): void {
    host = document.createElement('div');
    host.id = 'cmdk-host';
    shadow = host.attachShadow({ mode: 'open' });
    document.documentElement.appendChild(host);

    const mount = (): void => {
      if (!shadow) return;
      shadow.innerHTML = `
        <style id="cmdk-css"></style>
        <div class="cmdk-overlay" id="ov">
          <div class="cmdk-palette" id="pal" role="dialog" aria-label="Command palette">
            <div class="cmdk-input-row">
              <span class="cmdk-icon">${PHOSPHOR.command || '⌘'}</span>
              <input class="cmdk-input" id="inp" placeholder="Type a command, tab, bookmark…  (e.g. “mute”, “duplicate”, “github”)" autocomplete="off" spellcheck="false" />
              <span class="cmdk-chip" id="chip"></span>
              <span class="cmdk-esc">esc</span>
            </div>
            <div class="cmdk-list" id="list"></div>
            <div class="cmdk-footer" id="foot"></div>
          </div>
        </div>`;
      els.ov = shadow.getElementById('ov') as HTMLElement;
      els.css = shadow.getElementById('cmdk-css') as HTMLElement;
      els.inp = shadow.getElementById('inp') as HTMLElement;
      els.list = shadow.getElementById('list') as HTMLElement;
      els.chip = shadow.getElementById('chip') as HTMLElement;
      els.foot = shadow.getElementById('foot') as HTMLElement;
      els.ov.addEventListener('mousedown', (e) => {
        if ((e.target as HTMLElement).id === 'ov' || (e.target as HTMLElement).className === 'cmdk-overlay') close();
      });

      palette = createPaletteController({
        includePageOnly: true,
        input: els.inp as HTMLInputElement,
        list: els.list,
        chip: els.chip,
        hints: els.foot,
        PH: PHOSPHOR as unknown as Record<string, string>,
        onClose: close,
        onToast: toast,
        onOpenUrl: async (url, _e, openInNewTab, bg) => {
          close();
          if (openInNewTab || bg) await newTabMsg(url).catch(() => window.open(url, '_blank'));
          else await openUrlMsg(url).catch(() => (location.href = url));
        },
        onAction: async (def) => {
          close();
          await runAction(def, actionHost).catch(() => {});
        },
      });
      palette.bind();
      void loadShadowCss();
      palette.renderStatus();
    };
    mount();
  }

  function fontFaces(): string {
    return [400, 500, 600]
      .map(
        (w) =>
          `@font-face{font-family:'Inter';font-style:normal;font-weight:${w};font-display:swap;` +
          `src:url(${api.runtime.getURL(`fonts/inter-${w}.woff2`)}) format('woff2');}`,
      )
      .join('');
  }
  function loadShadowCss(): Promise<void> {
    if (!shadow || cssState === 'ready') return Promise.resolve();
    if (cssPromise) return cssPromise;
    cssState = 'loading';
    cssPromise = (async () => {
      try {
        const res = await fetch(api.runtime.getURL('palette.css'), { cache: 'no-store' });
        if (!res.ok) {
          cssState = 'idle';
          return;
        }
        const css = fontFaces() + (await res.text());
        try {
          if (!shadowSheet) {
            shadowSheet = new CSSStyleSheet();
            shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, shadowSheet];
          }
          shadowSheet.replaceSync(css);
          if (els.css) els.css.textContent = '';
        } catch {
          if (els.css) els.css.textContent = css;
        }
        cssState = 'ready';
      } catch (err) {
        cssState = 'idle';
        console.warn('[CommandK] palette.css could not load:', err);
      } finally {
        cssPromise = null;
      }
    })();
    return cssPromise;
  }

  function toggle(): void {
    if (isOpen) close();
    else if (opening) close();
    else void openPal();
  }
  async function openPal(): Promise<void> {
    if (!host) buildShell();
    if (opening || isOpen) return;
    opening = true;
    try {
      // The injected content script may receive TOGGLE_PALETTE before its
      // stylesheet fetch finishes; keep the host hidden until styles apply.
      await loadShadowCss();
      if (!opening) return;
      isOpen = true;
      if (els.inp) (els.inp as HTMLInputElement).value = '';
      host?.setAttribute('data-open', '');
      palette?.enter();
      void palette?.refresh('');
    } finally {
      opening = false;
    }
  }
  function close(): void {
    opening = false;
    isOpen = false;
    if (host) host.removeAttribute('data-open');
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    palette?.cancelPending();
  }

  const isPaletteEvent = (e: Event): boolean => {
    try {
      const p = (e as unknown as { composedPath?: () => EventTarget[] }).composedPath?.();
      if (p) return !!host && p.includes(host);
    } catch {}
    return !!(host && ((e.target as Node) === host || (host.contains && host.contains(e.target as Node))));
  };
  function containKeyboard(e: KeyboardEvent): void {
    if (e.type === 'keydown' && (e.metaKey || e.ctrlKey) && e.shiftKey && e.code === 'KeyK') {
      if (!e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        if (e.stopImmediatePropagation) e.stopImmediatePropagation();
        toggle();
      }
      return;
    }
    if (!isOpen) return;
    if (isPaletteEvent(e)) return;
    if (palette && palette.phase !== 'search') {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.type === 'keydown') palette.handleCmdKey(e);
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      if (!(e.key && /^F\d{1,2}$/.test(e.key))) e.preventDefault();
      return;
    }
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    if (!(e.key && /^F\d{1,2}$/.test(e.key))) e.preventDefault();
    if (e.type === 'keydown' && els.inp) {
      try {
        (els.inp as HTMLInputElement).focus({ preventScroll: true });
      } catch {}
    }
  }
  for (const type of ['keydown', 'keypress', 'keyup'] as const) {
    window.addEventListener(type, containKeyboard as EventListener, true);
  }

  api.runtime.onMessage.addListener((msg: { type?: string }) => {
    if (msg?.type === 'TOGGLE_PALETTE') toggle();
  });

  buildShell();
})();
