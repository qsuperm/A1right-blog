import { clamp01, expressGull, poseGull, smooth } from './gull';
type Point = { x: number; y: number };
type Bird = { el: HTMLElement; svg: SVGElement; index: number; landed: boolean; size: number; delay: number; duration: number; phase: number; };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const cubic = (a: Point, b: Point, c: Point, d: Point, t: number): Point => {
  const u = 1 - t;
  return { x: u*u*u*a.x + 3*u*u*t*b.x + 3*u*t*t*c.x + t*t*t*d.x, y: u*u*u*a.y + 3*u*u*t*b.y + 3*u*t*t*c.y + t*t*t*d.y };
};

export function initBannerGulls() {
  const banner = document.querySelector<HTMLElement>('.fo-banner');
  const text = banner?.querySelector<HTMLElement>('.fo-banner__text');
  const title = text?.querySelector<HTMLHeadingElement>('h1');
  const dock = text?.querySelector<HTMLElement>('.fo-gull-dock');
  if (!banner || !text || !title || !dock || banner.dataset.gullsReady === 'true') return;
  banner.dataset.gullsReady = 'true';
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = () => window.innerWidth < 640;
  const flyers: Bird[] = [...banner.querySelectorAll<HTMLElement>('.fo-gull-flock__bird')].map((el, index) => ({
    el, svg: el.querySelector<SVGElement>('svg')!, index, landed: false, size: 39 + (index * 17 % 42), delay: index * .24, duration: 4.1 + (index % 4) * .48, phase: index * 1.83,
  }));
  const perches: Bird[] = [...dock.querySelectorAll<HTMLElement>('.fo-gull-dock__bird')].map((el, index) => ({
    el, svg: el.querySelector<SVGElement>('svg')!, index, landed: true, size: [98, 86, 75][index], delay: [1.1, 1.8, 2.4][index], duration: [5.1, 5.3, 5.4][index], phase: index * 1.47,
  }));
  let anchors: Point[] = []; let width = 0; let height = 0; let raf = 0; let timer = 0; let epoch = 0; let disposed = false; let running = false; let lastPaint = -1;
  const replay = banner.querySelector<HTMLButtonElement>('[data-gull-replay]');
  const feed = banner.querySelector<HTMLButtonElement>('[data-gull-feed]');
  const feedCount = banner.querySelector<HTMLElement>('[data-gull-count]');
  const status = banner.querySelector<HTMLElement>('[data-gull-status]');
  const touchButtons = [...banner.querySelectorAll<HTMLButtonElement>('[data-gull-touch]')];
  const effects = banner.querySelector<HTMLElement>('.fo-gull-effects');
  const shadow = banner.querySelector<HTMLElement>('.fo-gull-perch-shadow');
  let interactionRaf = 0; let interactionBird: Bird | null = null; let interactionEpoch = 0; let feedTotal = 0;
  let mode: 'idle' | 'startle' | 'feeding' = 'idle';
  let pointerRaf = 0; let pointer: Point | null = null; let idleTimer = 0; let blinkTimer = 0; let visible = true;
  let loaderObserver: MutationObserver | undefined;
  const timers = new Set<number>();
  const later = (callback: () => void, delay: number) => {
    const id = window.setTimeout(() => { timers.delete(id); if (!disposed) callback(); }, delay);
    timers.add(id); return id;
  };
  const cancelInteractions = () => {
    cancelAnimationFrame(interactionRaf); cancelAnimationFrame(pointerRaf);
    clearTimeout(idleTimer); clearTimeout(blinkTimer);
    timers.forEach((id) => clearTimeout(id)); timers.clear(); effects?.replaceChildren();
    interactionRaf = 0; pointerRaf = 0; interactionBird = null; mode = 'idle'; pointer = null;
    perches.forEach((bird) => delete bird.el.dataset.gullAction);
  };
  const setInteractive = (enabled: boolean) => {
    touchButtons.forEach((button, index) => { button.disabled = !enabled || (mobile() && index === 2); });
    if (feed) feed.disabled = !enabled;
  };

  const measure = () => {
    const box = banner.getBoundingClientRect(); const textBox = text.getBoundingClientRect(); const rect = title.getBoundingClientRect();
    width = box.width; height = box.height;
    dock.style.left = `${box.left - textBox.left}px`; dock.style.top = `${box.top - textBox.top}px`;
    const label = title.textContent || 'A1right';
    const indices = [1, Math.max(0, label.length - 2), label.length - 1];
    const font = getComputedStyle(title); const fontSize = parseFloat(font.fontSize);
    const context = document.createElement('canvas').getContext('2d');
    if (context) context.font = `${font.fontWeight} ${fontSize}px ${font.fontFamily}`;
    const node = title.firstChild;
    anchors = indices.map((index) => {
      let glyph = rect;
      if (node?.nodeType === Node.TEXT_NODE && node.textContent && index < node.textContent.length) {
        const range = document.createRange(); range.setStart(node, index); range.setEnd(node, index + 1); glyph = range.getBoundingClientRect();
      }
      const metric = context?.measureText(label[index] || 'A');
      const topOffset = metric && Number.isFinite(metric.fontBoundingBoxAscent) ? metric.fontBoundingBoxAscent - metric.actualBoundingBoxAscent : fontSize * .12;
      return { x: glyph.left + glyph.width * .55 - box.left, y: glyph.top + topOffset - box.top + 1.5 };
    });
    for (const bird of perches) {
      bird.size = (mobile() ? [.76, .78, .78][bird.index] : 1) * [98, 86, 75][bird.index];
      bird.el.style.width = `${bird.size}px`;
      bird.el.style.display = mobile() && bird.index === 2 ? 'none' : 'block';
    }
    flyers.forEach((bird) => {
      bird.el.style.width = `${bird.size * (mobile() ? .78 : 1)}px`;
      bird.el.style.display = mobile() && bird.index >= 5 ? 'none' : 'block';
    });
    const a = anchors[1];
    if (shadow && a) { shadow.style.left = `${a.x + box.left - textBox.left - 10}px`; shadow.style.top = `${a.y + box.top - textBox.top - 1}px`; }
  };
  const place = (bird: Bird, p: Point, scale: number, rotation: number, opacity: number, flip = false) => {
    bird.el.style.opacity = String(opacity);
    // The local anchor is at the feet, not the transparent edges of the SVG.
    bird.el.style.transform = `translate3d(${p.x}px,${p.y}px,0) rotate(${rotation}deg) scale(${scale * (flip ? -1 : 1)},${scale}) translate(${-bird.size * 108 / 210}px,${-bird.size * 145 / 210}px)`;
  };
  const park = () => {
    cancelAnimationFrame(raf); cancelInteractions();
    measure();
    flyers.forEach((bird) => { bird.el.style.opacity = '0'; });
    for (const bird of perches) {
      place(bird, anchors[bird.index], 1, 0, 1, bird.index === 0);
      poseGull(bird.svg, { lift: .5, fold: 1, feet: 1, gaze: 0 });
    }
    setInteractive(true);
    if (status) status.textContent = banner.dataset.gullLocale === 'en' ? 'Click a gull, or offer it a fry.' : '点海鸥逗逗它，或者投喂一根薯条。';
    if (shadow) shadow.style.opacity = '0.22';
    banner.dataset.gullsState = 'perched'; running = false;
    scheduleBlink();
  };
  const showStatus = (zh: string, en: string) => { if (status) status.textContent = banner.dataset.gullLocale === 'en' ? en : zh; };
  const puff = (x: number, y: number, value = '✦') => {
    if (!effects) return;
    const node = document.createElement('span'); node.className = 'fo-gull-pop'; node.textContent = value; node.style.left = x + 'px'; node.style.top = y + 'px'; effects.append(node); later(() => node.remove(), 900);
  };
  const scheduleBlink = () => {
    clearTimeout(idleTimer); clearTimeout(blinkTimer);
    if (disposed || !visible || document.hidden || running || mode !== 'idle' || media.matches || banner.dataset.gullsState !== 'perched') return;
    idleTimer = window.setTimeout(() => {
      const bird = perches[Math.floor(Math.random() * (mobile() ? 2 : perches.length))];
      expressGull(bird.svg, { blink: .06 });
      blinkTimer = window.setTimeout(() => { expressGull(bird.svg); scheduleBlink(); }, 140);
    }, 2800 + Math.random() * 2600);
  };
  const startle = (index: number) => {
    if (disposed || running || mode !== 'idle' || banner.dataset.gullsState !== 'perched' || !anchors[index] || (mobile() && index === 2)) return;
    const bird = perches[index];
    cancelInteractions(); mode = 'startle'; interactionBird = bird; interactionEpoch = performance.now();
    bird.el.dataset.gullAction = 'startle'; setInteractive(false);
    showStatus('咕！别戳我啦～', 'Eep! That tickles!');
    if (media.matches) {
      expressGull(bird.svg, { headTilt: -14, happy: .6 });
      later(() => { expressGull(bird.svg); delete bird.el.dataset.gullAction; mode = 'idle'; interactionBird = null; setInteractive(true); }, 650);
      return;
    }
    const tick = (now: number) => {
      if (disposed || document.hidden || mode !== 'startle' || !interactionBird) return;
      const t = clamp01((now - interactionEpoch) / 1550); const arc = Math.sin(Math.PI * t); const dir = index === 0 ? -1 : 1; const anchor = anchors[index];
      const p = { x: anchor.x + dir * (mobile() ? 54 : 104) * arc, y: anchor.y - (mobile() ? 54 : 85) * arc };
      const fold = 1 - smooth(t / .14) + smooth((t - .76) / .24);
      poseGull(bird.svg, { lift: .52 + Math.sin((now - interactionEpoch) / 66) * .48, fold, feet: 1 - arc * .9, headTilt: dir * -9 * arc, gaze: dir * .8 });
      place(bird, p, 1 + .06 * arc, dir * -12 * Math.sin(Math.PI * 2 * t), 1, index === 0);
      if (t < 1) interactionRaf = requestAnimationFrame(tick);
      else { park(); showStatus('好啦，继续看你的～', 'Okay, I am watching you.'); }
    };
    interactionRaf = requestAnimationFrame(tick);
  };
  const feedBirds = () => {
    if (disposed || running || mode !== 'idle' || banner.dataset.gullsState !== 'perched') return;
    cancelInteractions(); mode = 'feeding'; setInteractive(false); measure();
    feedTotal += 1; if (feedCount) feedCount.textContent = String(feedTotal);
    const index = (feedTotal - 1) % (mobile() ? 2 : perches.length); const bird = perches[index]; const anchor = anchors[index]; const direction = index === 0 ? 1 : -1;
    bird.el.dataset.gullAction = 'feeding';
    showStatus(feedTotal % 5 === 0 ? '海鸥认证：你是薯条大户！' : '海鸥们：薯条！薯条！', feedTotal % 5 === 0 ? 'Certified fry bestie!' : 'Gulls: fries! fries!');
    const fry = document.createElement('span'); fry.className = 'fo-gull-fry'; effects?.append(fry);
    const target = { x: anchor.x + direction * bird.size * 57 / 210, y: anchor.y - bird.size * 47 / 210 };
    const box = banner.getBoundingClientRect(); const from = feed?.getBoundingClientRect();
    const origin = { x: from ? from.left + from.width * .2 - box.left : target.x, y: from ? from.top + from.height / 2 - box.top : target.y };
    const positionFry = (x: number, y: number) => { fry.style.left = x + 'px'; fry.style.top = y + 'px'; };
    if (media.matches) {
      positionFry(target.x, target.y); expressGull(bird.svg, { happy: 1, headTilt: -8 });
      later(() => { park(); showStatus('还要再来一根吗？', 'Another fry?'); }, 800); return;
    }
    const epoch = performance.now();
    const tick = (now: number) => {
      if (disposed || document.hidden || mode !== 'feeding') return;
      const elapsed = now - epoch; const t = clamp01(elapsed / 1600); const travel = smooth(elapsed / 560);
      positionFry(mix(origin.x, target.x, travel), mix(origin.y, target.y, travel) - Math.sin(travel * Math.PI) * 44);
      fry.style.transform = 'translate(-50%,-50%) rotate(' + (travel * 340 - 20) + 'deg) scale(' + (elapsed < 900 ? 1 : 1 - smooth((elapsed - 900) / 300)) + ')';
      const peck = elapsed > 560 && elapsed < 1150 ? Math.max(0, Math.sin((elapsed - 560) / 90)) : 0;
      const hop = elapsed > 200 && elapsed < 530 ? Math.sin((elapsed - 200) / 330 * Math.PI) * 7 : 0;
      place(bird, { x: anchor.x, y: anchor.y - hop }, 1, 0, 1, index === 0);
      expressGull(bird.svg, { happy: smooth((elapsed - 550) / 180), headTilt: -peck * 20, blink: peck > .7 ? .12 : 1 });
      if (elapsed > 1170 && !fry.dataset.eaten) { fry.dataset.eaten = 'true'; puff(target.x, target.y - 7, '♡'); }
      if (t < 1) interactionRaf = requestAnimationFrame(tick);
      else { park(); showStatus('还要再来一根吗？', 'Another fry?'); }
    };
    interactionRaf = requestAnimationFrame(tick);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'touch' || media.matches || running || mode !== 'idle' || banner.dataset.gullsState !== 'perched') return;
    pointer = { x: event.clientX, y: event.clientY };
    if (!pointerRaf) pointerRaf = requestAnimationFrame(() => {
      pointerRaf = 0; if (!pointer || mode !== 'idle' || running) return;
      const box = banner.getBoundingClientRect();
      perches.forEach((bird, index) => {
        if (mobile() && index === 2) return;
        const anchor = anchors[index]; const direction = index === 0 ? 1 : -1;
        const dx = pointer!.x - (box.left + anchor.x + direction * bird.size * 38 / 210); const dy = pointer!.y - (box.top + anchor.y - bird.size * 55 / 210);
        const near = Math.hypot(dx, dy) < 200;
        expressGull(bird.svg, { gaze: near ? Math.max(-1, Math.min(1, dx / 60)) * -direction : 0, headTilt: near ? Math.max(-17, Math.min(17, dy / 7)) * -direction : 0 });
      });
    });
  };
  const onPointerLeave = () => { pointer = null; cancelAnimationFrame(pointerRaf); pointerRaf = 0; if (!running && mode === 'idle') perches.forEach((bird) => expressGull(bird.svg)); };
  const render = (now: number) => {
    if (disposed || document.hidden || !running) return;
    // A small 30fps vector animation, only during the intro; no permanent render loop.
    if (now - lastPaint < 30) { raf = requestAnimationFrame(render); return; }
    lastPaint = now;
    const time = Math.max(0, (now - epoch) / 1000);
    for (const bird of flyers) {
      if (mobile() && bird.index >= 5) continue;
      const t = clamp01((time - bird.delay) / bird.duration); const i = bird.index;
      const fromRight = i % 3 !== 1;
      const start = { x: fromRight ? width + 140 + i * 18 : -130 - i * 22, y: height * (.08 + (i % 5) * .058) };
      const end = { x: fromRight ? -180 : width + 180, y: height * (.08 + (i % 4) * .065) };
      const p = cubic(start, { x: width * (fromRight ? .81 : .17), y: height * (.12 + (i%3)*.035) }, { x: width * (fromRight ? .36 : .64), y: height * (.34 - (i%4)*.06) }, end, t);
      p.y += Math.sin(t * Math.PI * 3 + bird.phase) * (mobile() ? 4 : 7);
      const scale = .42 + Math.sin(t * Math.PI) * .64;
      const wave = time * (8.5 + i * .17) + bird.phase;
      const glide = t > .38 && t < .63;
      poseGull(bird.svg, { lift: glide ? .73 : .5 + Math.sin(wave) * .49, fold: 0, feet: .04 });
      place(bird, p, scale, Math.cos(t*Math.PI*2 + bird.phase)*8, smooth(t / .12) * smooth((1-t)/.16) * (.66 + (i%3)*.11), !fromRight);
    }
    for (const bird of perches) {
      if (mobile() && bird.index === 2) continue;
      const elapsed = time - bird.delay; const t = clamp01(elapsed / bird.duration); const anchor = anchors[bird.index];
      const reverse = bird.index === 0; const sign = reverse ? -1 : 1;
      const start = { x: reverse ? -140 : width + 140, y: height * (.10 + bird.index * .035) };
      const brake = .78; let p: Point;
      if (t <= brake) {
        const q = smooth(t / brake);
        p = cubic(start, { x: width * (reverse ? .2 : .86), y: height * .02 }, { x: anchor.x + sign*170, y: Math.max(50, anchor.y - 100) }, { x: anchor.x + sign*52, y: anchor.y - 48 }, q);
      } else {
        const q = smooth((t-brake)/(1-brake));
        p = cubic({ x: anchor.x + sign*52, y: anchor.y - 48 }, { x: anchor.x + sign*24, y: anchor.y - 64 }, { x: anchor.x - sign*7, y: anchor.y - 12 }, anchor, q);
      }
      const flare = smooth((t-.8)/.13); const fold = smooth((t-.91)/.09);
      const lift = .5 + Math.sin(elapsed * (t > .8 ? 18 : 10) + bird.phase) * .49;
      const settle = t >= 1 ? Math.exp(-Math.max(0, elapsed-bird.duration)*10)*Math.sin(Math.max(0, elapsed-bird.duration)*20)*1.6 : 0;
      p.y += settle;
      const scale = mix(.38, 1, smooth(t/.88));
      const rotation = (reverse ? 1 : -1) * (8*Math.sin(t*Math.PI) - flare*8*(1-fold));
      poseGull(bird.svg, { lift, fold, feet: smooth((t-.79)/.13) });
      place(bird, p, scale, rotation, elapsed < 0 ? 0 : smooth(t/.08), reverse);
    }
    if (shadow) shadow.style.opacity = String(.22 * smooth((time-5.8)/1.8));
    if (time < 9.5) raf = requestAnimationFrame(render); else park();
  };
  const start = () => {
    if (disposed) return;
    cancelAnimationFrame(raf); clearTimeout(timer); loaderObserver?.disconnect(); cancelInteractions(); measure();
    if (media.matches || document.hidden || !visible) { park(); return; }
    setInteractive(false);
    showStatus('正在找落脚点，稍等一下…', 'Landing… one moment!');
    epoch = performance.now(); lastPaint = -1; running = true; banner.dataset.gullsState = 'flying';
    raf = requestAnimationFrame(render);
  };
  const ready = async () => {
    await Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 2200))]);
    if (disposed) return; measure();
    const loader = document.querySelector('.a1-page-loader:not(.is-hidden)');
    if (loader) {
      loaderObserver = new MutationObserver(() => { if (!loader.isConnected || loader.classList.contains('is-hidden')) { loaderObserver?.disconnect(); clearTimeout(timer); timer = window.setTimeout(start, 320); } });
      loaderObserver.observe(loader, { attributes: true, attributeFilter: ['class'] });
      timer = window.setTimeout(() => { loaderObserver?.disconnect(); start(); }, 3300);
    } else timer = window.setTimeout(start, 320);
  };
  const onResize = () => { if (banner.dataset.gullsState === 'perched') park(); else measure(); };
  const onVisibility = () => { if (document.hidden) { clearTimeout(timer); park(); } else scheduleBlink(); };
  replay?.addEventListener('click', start); feed?.addEventListener('click', feedBirds); touchButtons.forEach((button, index) => button.addEventListener('click', () => startle(index)));
  banner.addEventListener('pointermove', onPointerMove, { passive: true });
  banner.addEventListener('pointerleave', onPointerLeave);
  window.addEventListener('resize', onResize, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);
  const resizeObserver = new ResizeObserver(onResize); resizeObserver.observe(title);
  const intersectionObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible && banner.dataset.gullsState) { clearTimeout(timer); park(); }
    else if (visible) scheduleBlink();
  }); intersectionObserver.observe(banner);
  media.addEventListener('change', park);
  const dispose = () => {
    disposed = true; running = false; cancelAnimationFrame(raf); cancelInteractions(); clearTimeout(timer); loaderObserver?.disconnect(); resizeObserver.disconnect(); intersectionObserver.disconnect();
    window.removeEventListener('resize', onResize); document.removeEventListener('visibilitychange', onVisibility); media.removeEventListener('change', park); banner.removeEventListener('pointermove', onPointerMove); banner.removeEventListener('pointerleave', onPointerLeave);
  };
  window.addEventListener('pagehide', (event) => { if (event.persisted) { clearTimeout(timer); park(); } else dispose(); });
  window.addEventListener('pageshow', (event) => { if (event.persisted && !disposed) park(); });
  document.addEventListener('astro:before-swap', dispose, { once: true });
  void ready();
}
