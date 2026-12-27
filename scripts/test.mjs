#!/usr/bin/env node
// Capability matrix: asserts the platform adapter and action gating for both
// engine profiles, plus the bundled-entry wiring. Run in CI so a change aimed
// at one browser can't silently regress the other.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

let failures = 0;
function check(name, cond) {
  console.log(`${cond ? '  ok  ' : ' FAIL '} ${name}`);
  if (!cond) failures++;
}

const CHROME_MANIFEST = { permissions: ['tabs', 'favicon'] };
const FIREFOX_MANIFEST = { permissions: ['tabs'], browser_specific_settings: { gecko: {} } };

// platform.js reads globalThis.chrome at import, so stub it first.
globalThis.chrome = {
  runtime: { getManifest: () => CHROME_MANIFEST, getURL: (p) => 'ext://' + p },
  downloads: {},
  tabs: {},
};

const { detectCaps, pagesFor, createPlatform, isInternalUrl } = await import('../src/platform.js');
const { buildItems } = await import('../src/search/ranking.js');
const { actionById } = await import('../src/actions/registry.js');
const { runAction } = await import('../src/actions/execute.js');

const empty = { tabs: [], bookmarks: [], history: [], closed: [] };
const visible = (caps, id) => buildItems('', 'all', empty, { caps }).some((i) => i.actionId === id);

console.log('Chrome profile');
const chromeCaps = detectCaps(CHROME_MANIFEST);
check('favicon cache available', chromeCaps.faviconCache);
check('accepts data: downloads', chromeCaps.dataUrlDownloads);
check('capture needs repaint', chromeCaps.captureNeedsRepaint);
check('discard + group exposed', visible(chromeCaps, 'discard') && visible(chromeCaps, 'group'));
check('settings -> chrome://', pagesFor(CHROME_MANIFEST).settings === 'chrome://settings');
check('new tab -> chrome://newtab', pagesFor(CHROME_MANIFEST).newtab === 'chrome://newtab');

console.log('Firefox profile');
const ffCaps = detectCaps(FIREFOX_MANIFEST);
check('no favicon cache', !ffCaps.faviconCache);
check('blob: downloads required', !ffCaps.dataUrlDownloads);
check('no capture repaint needed', !ffCaps.captureNeedsRepaint);
check('discard + group hidden', !visible(ffCaps, 'discard') && !visible(ffCaps, 'group'));
check('settings -> about:preferences', pagesFor(FIREFOX_MANIFEST).settings === 'about:preferences');
check('new tab -> about:newtab', pagesFor(FIREFOX_MANIFEST).newtab === 'about:newtab');

console.log('Registry');
const screenshot = actionById('screenshot').run;
check('screenshot declares a capture hook', screenshot.type === 'exec' && screenshot.before === 'capture');
check('discard requires a capability', actionById('discard').requires === 'canDiscard');
check(
  'local actions stay declarative',
  actionById('print').run.type === 'local' && actionById('print').run.action === 'print',
);

console.log('Action execution');
const calls = [];
const host = {
  exec: async (action, payload) => {
    calls.push(['exec', action, payload]);
  },
  clipboard: async (text) => {
    calls.push(['clipboard', text]);
  },
  pageInfo: () => ({ url: 'https://example.com', title: 'Example' }),
  local: (action) => {
    calls.push(['local', action]);
  },
  beforeCapture: async () => {
    calls.push(['before']);
  },
};
await runAction(actionById('copy-url'), host);
check('clipboard run uses page info', calls.at(-1)[0] === 'clipboard' && calls.at(-1)[1] === 'https://example.com');
await runAction(actionById('screenshot'), host);
check(
  'capture action runs before hook before exec',
  JSON.stringify(calls.at(-2)) === '["before"]' && calls.at(-1)[0] === 'exec' && calls.at(-1)[1] === 'screenshot',
);
await runAction(actionById('print'), host);
check('local action delegates to host', calls.at(-1)[0] === 'local' && calls.at(-1)[1] === 'print');

console.log('Platform factory');
const chromePlatform = createPlatform(globalThis.chrome, CHROME_MANIFEST);
const ffPlatform = createPlatform(globalThis.chrome, FIREFOX_MANIFEST);
check('factory derives Chrome caps', chromePlatform.caps.canGroup && chromePlatform.caps.faviconCache);
check('factory derives Firefox caps + pages', !ffPlatform.caps.canGroup && ffPlatform.newTab === 'about:newtab');
check('internal url helper covers browser schemes', isInternalUrl('chrome://settings') && isInternalUrl('about:blank'));

console.log('Data fetching');
const sent = [];
let snapshotCalls = 0;
globalThis.chrome.runtime.sendMessage = async (msg) => {
  sent.push(msg.type);
  if (msg.type === 'SNAPSHOT') {
    snapshotCalls++;
    return {
      tabs: [{ id: 1, title: 'A', url: 'https://a.example' }],
      recentHistory: [],
      bookmarks: [],
      recentlyClosed: [],
    };
  }
  if (msg.type === 'SEARCH_HISTORY') {
    return { results: [{ id: 'h', title: 'Match', url: 'https://match.example' }] };
  }
  return { ok: true };
};
const { fetchData } = await import('../src/data/fetch.js');
const emptyData = await fetchData('');
check('empty query loads snapshot', snapshotCalls === 1 && emptyData.tabs.length === 1);
sent.length = 0;
const queried = await fetchData('match');
check(
  'typing reuses snapshot and only searches history',
  snapshotCalls === 1 && JSON.stringify(sent) === '["SEARCH_HISTORY"]',
);
check('history query merges into cached snapshot', queried.history[0].url === 'https://match.example');

console.log('Palette state machine');
const { createState, transition } = await import('../src/palette/state.js');
const state = createState();
const effects = (event) => transition(state, event);
let fx = effects({ type: 'scope', scope: 'tabs' });
check(
  'scope enters search and refreshes',
  state.phase === 'search' && state.scope === 'tabs' && fx.includes('refresh'),
);
fx = effects({ type: 'escape' });
check(
  'escape leaves search for normal, keeping scope',
  state.phase === 'normal' && state.scope === 'tabs' && fx.includes('blur'),
);
fx = effects({ type: 'escape' });
check('escape in scoped normal resets to all', state.scope === 'all' && fx.includes('refresh'));
fx = effects({ type: 'escape' });
check('escape in normal/all closes', fx.includes('close'));
fx = effects({ type: 'help' });
check('help remembers it came from normal', state.phase === 'help' && state.resume === 'normal');
fx = effects({ type: 'dismiss-help' });
check('dismissing help resumes normal', state.phase === 'normal' && fx.includes('blur'));
effects({ type: 'search' });
effects({ type: 'help' });
effects({ type: 'dismiss-help' });
check('dismissing help resumes search', state.phase === 'search');
effects({ type: 'enter' });
check('enter resets scope and phase', state.phase === 'search' && state.scope === 'all');

console.log('Popup reachability');
const { classifyRestriction, restrictionFor } = await import('../src/popup/reachability.js');
check('browser pages are restricted', classifyRestriction('chrome://settings') === 'settings');
check('about: pages are restricted', classifyRestriction('about:blank') === 'settings');
check('extension pages are restricted', classifyRestriction('chrome-extension://abc/x') === 'extension');
check('web store is restricted', classifyRestriction('https://chromewebstore.google.com/detail/x') === 'store');
check('normal pages are usable', classifyRestriction('https://example.com') === null);
check('denied file access is restricted', (await restrictionFor('file:///tmp/a', async () => false)) === 'file');
check('allowed file access is usable', (await restrictionFor('file:///tmp/a', async () => true)) === null);

console.log('Wiring');
const chromeManifest = JSON.parse(read('manifest.json'));
const ffManifest = JSON.parse(read('manifest.firefox.json'));
check('chrome loads one content bundle', JSON.stringify(chromeManifest.content_scripts[0].js) === '["content.js"]');
check('firefox loads one background bundle', JSON.stringify(ffManifest.background.scripts) === '["background.js"]');
check('popup loads one bundle', /<script src="popup\.js"><\/script>/.test(read('src/popup.html')));
check('build copies the bundles', read('scripts/build.mjs').includes("'content.js'"));
check(
  'content favicons are web accessible',
  chromeManifest.web_accessible_resources[0].resources.includes('_favicon/*'),
);
for (const f of [
  'src/background.ts',
  'src/content.ts',
  'src/popup.ts',
  'src/types.ts',
  'src/messaging.ts',
  'src/actions/registry.ts',
  'src/actions/execute.ts',
]) {
  check(`${f} has no engine branch`, !/\bIS_FIREFOX\b/.test(read(f)));
  check(`${f} has no runtime global contract`, !/globalThis\.CMDK_PLATFORM|window\.PHOSPHOR/.test(read(f)));
}
check(
  'action registry has no runtime platform import',
  !/^import (?!type\b).*from '\.\.\/platform\.js'/m.test(read('src/actions/registry.ts')),
);

console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
