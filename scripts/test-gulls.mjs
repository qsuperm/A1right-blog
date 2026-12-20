// Deterministic state-machine tests. No browser, network, or production services.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = (file) => ts.transpileModule(fs.readFileSync(new URL('../src/utils/' + file, import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const artwork = source('gull.ts');
const flight = source('gull-flight.ts');

function scene({ reduced = false, mobile = false, loader = false } = {}) {
  let now = 0; let next = 1; const timers = new Map(); const frames = new Map(); const observers = [];
  class Element {
    dataset = {}; style = {}; disabled = false; children = []; attributes = {}; textContent = ''; listeners = new Map(); isConnected = true;
    constructor(rect = { left: 0, top: 0, width: 98, height: 89 }) { this.rect = rect; }
    addEventListener(name, callback) { const list = this.listeners.get(name) || []; list.push(callback); this.listeners.set(name, list); }
    removeEventListener(name, callback) { this.listeners.set(name, (this.listeners.get(name) || []).filter((fn) => fn !== callback)); }
    emit(name, event = {}) { if (name === 'click' && this.disabled) return; for (const fn of [...(this.listeners.get(name) || [])]) fn(event); }
    getBoundingClientRect() { return this.rect; }
    querySelector(selector) { return this.selectors?.[selector] || null; }
    querySelectorAll(selector) { return this.lists?.[selector] || []; }
    setAttribute(name, value) { assert(!/NaN|Infinity/.test(value), name + ': ' + value); this.attributes[name] = value; }
    append(node) { this.children.push(node); node.parent = this; }
    replaceChildren() { this.children.length = 0; }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((node) => node !== this); }
  }
  const svg = () => { const el = new Element(); const parts = new Map(); el.querySelector = (s) => { if (!parts.has(s)) parts.set(s, new Element()); return parts.get(s); }; return el; };
  const bird = () => { const el = new Element(); el.selectors = { svg: svg() }; return el; };
  const flyers = Array.from({ length: 9 }, bird); const birds = Array.from({ length: 3 }, bird);
  const buttons = Array.from({ length: 3 }, () => new Element()); buttons.forEach((b) => b.disabled = true);
  const feed = new Element({ left: 1100, top: 104, width: 110, height: 36 }); feed.disabled = true;
  const count = new Element(); count.textContent = '0'; const replay = new Element(); const status = new Element(); const effects = new Element();
  const title = new Element({ left: 400, top: 230, width: 420, height: 70 }); title.textContent = 'A1right的小窝'; title.firstChild = { nodeType: 3, textContent: title.textContent };
  const dock = new Element(); dock.lists = { '.fo-gull-dock__bird': birds };
  const text = new Element({ left: 0, top: 0, width: 1280, height: 650 }); text.selectors = { h1: title, '.fo-gull-dock': dock };
  const banner = new Element({ left: 0, top: 0, width: mobile ? 390 : 1280, height: mobile ? 470 : 650 }); banner.dataset.gullLocale = 'zh';
  banner.selectors = { '.fo-banner__text': text, '[data-gull-replay]': replay, '[data-gull-feed]': feed, '[data-gull-count]': count, '[data-gull-status]': status, '.fo-gull-effects': effects, '.fo-gull-perch-shadow': new Element() };
  banner.lists = { '.fo-gull-flock__bird': flyers, '[data-gull-touch]': buttons };
  const pageLoader = new Element(); pageLoader.classList = { contains: () => false };
  const document = new Element(); document.hidden = false; document.fonts = { ready: Promise.resolve() };
  document.selectors = { '.fo-banner': banner, '.a1-page-loader:not(.is-hidden)': loader ? pageLoader : null };
  document.createElement = (name) => { const el = new Element(); if (name === 'canvas') el.getContext = () => ({ measureText: () => ({ fontBoundingBoxAscent: 60, actualBoundingBoxAscent: 52 }) }); return el; };
  document.createRange = () => { let start = 0; return { setStart(_node, n) { start = n; }, setEnd() {}, getBoundingClientRect() { return { left: 400 + start * 35, top: 230, width: 35, height: 70 }; } }; };
  const media = new Element(); media.matches = reduced;
  const window = new Element(); window.innerWidth = mobile ? 390 : 1280; window.matchMedia = () => media;
  const setTimeout = (callback, delay = 0) => { const id = next++; timers.set(id, { callback, at: now + delay }); return id; };
  const clearTimeout = (id) => timers.delete(id);
  window.setTimeout = setTimeout; window.clearTimeout = clearTimeout;
  const requestAnimationFrame = (callback) => { const id = next++; frames.set(id, callback); return id; };
  const cancelAnimationFrame = (id) => frames.delete(id);
  class Observer { constructor(callback) { this.callback = callback; observers.push(this); } observe() {} disconnect() { this.disconnected = true; } }
  const context = vm.createContext({ document, window, Node: { TEXT_NODE: 3 }, performance: { now: () => now }, setTimeout, clearTimeout, requestAnimationFrame, cancelAnimationFrame,
    getComputedStyle: () => ({ fontSize: '64px', fontWeight: '700', fontFamily: 'sans-serif' }), ResizeObserver: Observer, MutationObserver: Observer, IntersectionObserver: Observer, console, exports: {} });
  vm.runInContext('(function(exports){' + artwork + '})(exports);', context); const gull = context.exports; context.exports = {}; context.require = () => gull;
  vm.runInContext('(function(exports, require){' + flight + '})(exports, require);', context); context.exports.initBannerGulls();
  const advance = (ms) => { const until = now + ms; while (now < until) { now = Math.min(until, now + 16); for (const [id, timer] of [...timers]) if (timer.at <= now && timers.has(id)) { timers.delete(id); timer.callback(); } const batch = [...frames]; frames.clear(); for (const [, callback] of batch) callback(now); } };
  return { banner, document, window, media, buttons, birds, feed, replay, count, status, effects, frames, timers, observers, advance, gull };
}
const ready = async (s) => { await new Promise((resolve) => setImmediate(resolve)); s.advance(400); };
const settled = async (options) => { const s = scene(options); await ready(s); s.advance(10200); assert.equal(s.banner.dataset.gullsState, 'perched'); assert.equal(s.feed.disabled, false); assert.equal(s.frames.size, 0); return s; };

let tests = 0;
async function test(name, fn) { await fn(); console.log('PASS ' + name); tests++; }
await test('intro settles and enables actual bird buttons', async () => { const s = await settled(); assert(s.buttons.every((b) => !b.disabled)); assert(s.birds.every((b) => b.style.opacity === '1')); });
await test('click takes off, prevents overlap, and returns to the exact glyph anchor', async () => { const s = await settled(); const base = s.birds[0].style.transform; s.buttons[0].emit('click'); s.advance(500); assert.notEqual(s.birds[0].style.transform, base); s.feed.emit('click'); assert.equal(s.count.textContent, '0'); s.advance(1300); assert.equal(s.birds[0].style.transform, base); assert.equal(s.frames.size, 0); assert(!s.feed.disabled); });
await test('feeding throws one fry, eats it, increments once, then cleans up', async () => { const s = await settled(); s.feed.emit('click'); s.feed.emit('click'); assert.equal(s.count.textContent, '1'); assert.equal(s.effects.children.length, 1); s.advance(700); assert(s.birds[0].querySelector('svg').querySelector('[data-gull-cheek]').attributes.opacity > 0); s.advance(1200); assert.equal(s.effects.children.length, 0); assert.equal(s.frames.size, 0); s.feed.emit('click'); assert.equal(s.count.textContent, '2'); });
await test('pointer tracking is frame-coalesced and resets on leave', async () => { const s = await settled(); for (let i = 0; i < 20; i++) s.banner.emit('pointermove', { pointerType: 'mouse', clientX: 470, clientY: 180 }); assert.equal(s.frames.size, 1); s.advance(16); const head = s.birds[0].querySelector('svg').querySelector('[data-gull-head]'); assert.notEqual(head.attributes.transform, 'rotate(0 79 101)'); s.banner.emit('pointerleave'); assert.equal(head.attributes.transform, 'rotate(0 79 101)'); assert.equal(s.frames.size, 0); });
await test('replay interrupts feeding without stale callbacks or duplicated counts', async () => { const s = await settled(); s.feed.emit('click'); s.advance(300); s.replay.emit('click'); assert.equal(s.effects.children.length, 0); assert.equal(s.banner.dataset.gullsState, 'flying'); assert(s.feed.disabled); s.advance(10200); assert.equal(s.count.textContent, '1'); assert(!s.feed.disabled); assert.equal(s.frames.size, 0); });
await test('reduced motion keeps all interactions static and still gives feedback', async () => { const s = await settled({ reduced: true }); const base = s.birds[0].style.transform; s.buttons[0].emit('click'); assert.equal(s.frames.size, 0); s.advance(800); s.feed.emit('click'); assert.equal(s.count.textContent, '1'); assert.equal(s.frames.size, 0); assert.equal(s.birds[0].style.transform, base); s.advance(900); assert(!s.feed.disabled); });
await test('mobile has two accessible birds, five flyers, and works with tap', async () => { const s = await settled({ mobile: true }); assert.equal(s.birds[2].style.display, 'none'); assert(s.buttons[2].disabled); s.buttons[1].emit('click'); s.advance(1800); s.feed.emit('click'); s.advance(1800); assert.equal(s.count.textContent, '1'); assert.equal(s.frames.size, 0); });
await test('backgrounding cancels flight and returning restores idle state', async () => { const s = await settled(); s.buttons[0].emit('click'); s.advance(200); s.document.hidden = true; s.document.emit('visibilitychange'); assert.equal(s.frames.size, 0); assert.equal(s.effects.children.length, 0); s.document.hidden = false; s.document.emit('visibilitychange'); assert(!s.feed.disabled); });
await test('page disposal clears every scheduled task', async () => { const s = await settled(); s.feed.emit('click'); s.advance(1200); s.window.emit('pagehide', { persisted: false }); assert.equal(s.frames.size, 0); assert.equal(s.effects.children.length, 0); assert.equal(s.timers.size, 0); });
await test('loader fallback cannot replay after a manual restart', async () => { const s = scene({ loader: true }); await ready(s); s.replay.emit('click'); s.advance(10200); assert.equal(s.banner.dataset.gullsState, 'perched'); assert.equal(s.frames.size, 0); });
await test('wing interpolation stays finite throughout animation', () => { const s = scene(); for (const lift of [0, .2, .5, .8, 1]) for (const fold of [0, .3, .6, 1]) { const path = s.gull.wingPath(s.gull.gullWing(lift, fold)); assert(!/NaN|Infinity/.test(path)); } });
console.log(tests + ' interaction tests passed.');
