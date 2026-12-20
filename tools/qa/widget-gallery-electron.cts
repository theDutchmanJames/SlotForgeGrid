// The widget gallery: every widget in every widget theme, small and large, drawn by the app's own code (LiveCanvas, the fitters, the style sheets)
// with the app's sample races (WidgetPreview: a real engine with fuel, tyres, damage, a Control Unit, oXigen controllers, a ghost car...). It
// reports by itself what is wrong: text that runs out of its widget or is cut off, a widget that shows nothing, a widget that asks to be
// enlarged, text over text, and any error in the console. Output in .tmp-test/widget-gallery: all-widgets.html (one file, to open and scroll),
// report.json and the pictures.
// Off-screen only: NODE_OPTIONS="--require <repo>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron
// tools/qa/widget-gallery-electron.cts. SF_GALLERY_ONLY=fuel,leaderboard draws only these; SF_GALLERY_THEMES=classic,heritage only these themes;
// SF_QA_OUT another folder. Exit 1 when something is found that KNOWN does not name.
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/widget-gallery');
fs.mkdirSync(path.join(out, 'img'), { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/widget-gallery-app-' + process.pid));
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('force-device-scale-factor', '1');
const PAGE = { w: 1920, h: 1200 },
  UNIT = PAGE.w / 1000; // (a layout is 1000 units wide)
const THEMES: [string, string, string][] = (
  [
    ['classic', 'Classic', ''],
    ['colours', 'Classic, car colours', ''],
    ['endurance', 'Endurance', 'endurance'],
    ['nightrace', 'Night Race', 'nightrace'],
    ['heritage', 'Heritage', 'heritage'],
    ['grandprix', 'Grand Prix TV', 'grandprix']
  ] as [string, string, string][]
).filter(t => !process.env.SF_GALLERY_THEMES || process.env.SF_GALLERY_THEMES.split(',').includes(t[0]));
const only = (process.env.SF_GALLERY_ONLY || '').split(',').filter(Boolean);
// (what is meant to be so; type: the reason)
const KNOWN: Record<string, string> = {
  pluginlane: 'a plugin draws it',
  pluginrace: 'a plugin draws it',
  lanecolor: 'the old name of Car Identity'
};
type Widget = { type: string; label: string; group: string; perLane: boolean; hidden: boolean; w: number; h: number };
type Shot = {
  type: string;
  theme: string;
  size: string;
  units: [number, number];
  text: string;
  issues: string[];
  file: string;
  data?: string;
};
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
let done = false;
setTimeout(() => app.exit(2), 20 * 60000).unref();

// ---- in the page: draws widgets on a canvas of the app and looks them over ----
const PAGE_CODE = `
window.qaG = {
  // a picture for the widgets that show one
  pic(a, b, t) {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = 320; c.height = 200;
    g.fillStyle = a; g.fillRect(0, 0, 320, 200);
    g.fillStyle = b; g.beginPath(); g.arc(160, 100, 70, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.font = '700 36px sans-serif'; g.textAlign = 'center'; g.fillText(t, 160, 112);
    return c.toDataURL('image/png');
  },
  // the sample race of a widget: the app's own, with the Control Unit's data for its widgets
  state(w, layout) {
    const cu = ['cufuel', 'cubox', 'cujump', 'cuhold'].includes(w.type);
    const S = WidgetPreview.state(w, { layout, chartDesigns: [{ id: 'qa-chart', name: 'Positions', style: 'positions' }], ...(cu ? { scenario: 'ghost' } : {}) });
const pic = qaG.pic;
    if (['carpicture', 'teampicture'].includes(w.type)) {
      const eng = Object.assign(Object.create(Object.getPrototypeOf(S.eng)), S.eng);
      eng.cars = S.eng.cars.map(c => ({ ...c, carPicture: pic('#23405f', '#c0262d', 'CAR'), teamPicture: pic('#1d2a44', '#d8a21a', 'TEAM') }));
      return { ...S, eng, carByLane: l => eng.cars.find(c => c.lane === l) || null };
    }
    if (!cu) return S;
    const eng = Object.assign(Object.create(Object.getPrototypeOf(S.eng)), S.eng);
    eng.cars = S.eng.cars.slice(0, 6).map((c, i) => ({ ...c, dev: { kind: 'carrera', fuel: [11, 7, 3, 9, 0, 13][i], start: 14, drop: [0.62, 0.8, 0.95, 0.7, 1.1, 0.55][i],
      lapsLeft: [17, 8, 3, 12, 0, 23][i], box: ['', '', 'now', '', 'empty', ''][i], boxIn: i === 1 ? 5 : null, ...(i === 2 ? { held: 'penalty' } : i === 3 ? { limiter: true } : i === 5 ? { slow: 6 } : {}) } }));
    eng.events = [...S.eng.events, { type: 'cu-false-start', car: -1, at: 100 }, { type: 'cu-false-starter', car: 2, address: 3, at: 200, rule: 'penalty' }];
    return { ...S, eng, carByLane: l => eng.cars.find(c => c.lane === l) || null };
  },
  async draw(list, theme, colours) {
    document.getElementById('qa-gallery')?.remove();
    const host = document.createElement('div');
    host.id = 'qa-gallery';
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#0b0c0e;overflow:hidden';
    document.body.appendChild(host);
    const canvas = document.createElement('div');
    canvas.className = 'canvas live';
    host.appendChild(canvas);
    const widgets = list.map(x => {
      const d = Widgets.def(x.type), w = { ...Widgets.newWidget(x.type, d.perLane ? x.lane : undefined, x.x, x.y), w: x.w, h: x.h };
      if (x.opt) w.opt = { ...w.opt, ...x.opt };
      if (x.slant) w.slant = x.slant;
      if (x.type === 'racechart') w.opt = { ...w.opt, chartDesign: 'qa-chart' };
      if (['imagelane', 'imagerace', 'logo'].includes(x.type)) w.opt = { ...w.opt, image: qaG.pic('#14161c', '#2fb86a', 'CLUB') };
      return w;
    });
    const layout = { id: 'qa', name: 'Gallery', ratioW: ${PAGE.w}, ratioH: ${PAGE.h}, widgets, guides: { v: [], h: [] }, widgetTheme: theme,
      laneColors: colours ? Array.from({ length: 20 }, (_, i) => { const bg = Frame.laneColour({ lane: i }, {}); return { bg, text: Delta.onColor(bg) }; }) : [] };
    const nodes = LiveCanvas.build(canvas, layout, Widgets.LANES, { onButton: () => {}, maxH: 0 });
    canvas.style.width = '100%';
    const paint = () => nodes.forEach(n => { const one = [n]; LiveCanvas.paint(one, qaG.state(n.w, layout)); });
    const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    paint();
    await document.fonts.ready;
    await frame();
    paint();
    await document.fonts.ready;
    nodes.forEach(n => (n.last = null, n.inputKey = undefined));
    paint();
    await frame();
    qaG.nodes = nodes;
    return nodes.map((n, i) => ({ ...qaG.look(n), i }));
  },
  look(n) {
    const el = n.el, box = el.getBoundingClientRect(), issues = [], texts = [];
    const walk = document.createTreeWalker(el, 4);
    let t;
    while ((t = walk.nextNode())) {
      const p = t.parentElement;
      if (!t.textContent.trim() || !p || p.closest('script,style')) continue;
      const cs = getComputedStyle(p);
      if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0 || !p.getClientRects().length) continue;
      const r = document.createRange();
      r.selectNodeContents(t);
      for (const q of r.getClientRects()) {
        if (q.width < 0.5 || q.height < 0.5) continue;
        // (the line has room above and below its letters: what counts is the letters)
        const ink = p.closest('svg') ? 0 : Math.max(0, (q.height - parseFloat(cs.fontSize) * 0.74) / 2);
        texts.push({ s: t.textContent.trim().slice(0, 40), l: q.left, r: q.right, t: q.top + ink, b: q.bottom - ink, p, title: !!p.closest('.lw-title'), size: parseFloat(cs.fontSize) });
        const ell = cs.textOverflow === 'ellipsis' || (p.parentElement && getComputedStyle(p.parentElement).textOverflow === 'ellipsis');
        // out of the widget
        const o = Math.max(box.left - q.left, q.right - box.right, box.top - (q.top + ink), q.bottom - ink - box.bottom);
        if (o > 1.5 && !ell) issues.push('out of the widget by ' + Math.round(o) + ' px: "' + t.textContent.trim().slice(0, 30) + '"');
        // cut off by what holds it
        for (let a = p; a && a !== el.parentElement; a = a.parentElement) {
          const as = getComputedStyle(a);
          if (as.overflowX === 'visible' && as.overflowY === 'visible') continue;
          const c = a.getBoundingClientRect(), x = Math.max(c.left - q.left, q.right - c.right), y = Math.max(c.top - (q.top + ink), q.bottom - ink - c.bottom);
          if (as.textOverflow === 'ellipsis' || ell) {
            if (x > 1.5 && !p.closest('.lw-title')) issues.push('cut short (…): "' + t.textContent.trim().slice(0, 40) + '"');
          } else if (x > 1.5 || y > 1.5) issues.push('cut off by ' + Math.round(Math.max(x, y)) + ' px: "' + t.textContent.trim().slice(0, 30) + '"');
          break;
        }
      }
    }
    // text over text (the letters, a little apart)
    for (let a = 0; a < texts.length; a++)
      for (let b = a + 1; b < texts.length; b++) {
        const x = texts[a], y = texts[b];
        if (x.p === y.p) continue;
        const w = Math.min(x.r, y.r) - Math.max(x.l, y.l), h = Math.min(x.b, y.b) - Math.max(x.t, y.t);
        if (w > 2 && h > Math.max(1.5, Math.min(x.size, y.size) * 0.12)) issues.push((x.title || y.title ? 'the title over the value: "' : 'text over text: "') + x.s + '" and "' + y.s + '"');
      }
    const val = n.val, shows = texts.some(x => !x.title) || !!val.querySelector('svg,img,canvas,i,.car-roundel,.fi') || getComputedStyle(val).backgroundImage !== 'none';
    if (!shows) issues.push('empty');
    // content far smaller than its widget: what is drawn (text, pictures, bars) fills less than 40 % of it both ways
    const parts = [...texts.filter(x => !x.title).map(x => [x.l, x.t, x.r, x.b]), ...[...val.querySelectorAll('svg,img,i,.car-roundel,[class*=bar]')].map(e => e.getBoundingClientRect()).filter(r => r.width && r.height).map(r => [r.left, r.top, r.right, r.bottom])];
    if (parts.length && !val.querySelector('.aio-box')) {
      const fx = (Math.max(...parts.map(p => p[2])) - Math.min(...parts.map(p => p[0]))) / box.width, fy = (Math.max(...parts.map(p => p[3])) - Math.min(...parts.map(p => p[1]))) / box.height;
      if (fx < 0.4 && fy < 0.3) issues.push('the content fills only ' + Math.round(fx * 100) + ' by ' + Math.round(fy * 100) + ' % of the widget');
    }
    // a card: its largest text far too small for its size
    const largest = Math.max(0, ...texts.filter(x => !x.title).map(x => x.size));
    if (largest && texts.length <= 12 && !val.querySelector('[class*=row],.ccw-r,.thw-r,.aio-rx-line') && largest < Math.min(box.height * 0.075, box.width * 0.04)) issues.push('its largest text is only ' + Math.round(largest) + ' px');
    // a box cut off at the bottom though its text is whole (the last row of a list)
    for (const r of val.querySelectorAll('[class*=row],.ccw-r,.thw-r')) {
      const q = r.getBoundingClientRect();
      if (q.height && q.bottom > Math.min(val.getBoundingClientRect().bottom, val.querySelector('.aio-box') ? Infinity : box.bottom - Frame.frameDepth(getComputedStyle(el).boxShadow)) + 1.5) { issues.push('its last row is cut off'); break; }
    }
    // what cannot be read: the title, and the state colours of the timing hardware's widgets, on the background drawn behind them
    const surface = (() => { const l = []; for (let n = el; n; n = n.parentElement) { const s = getComputedStyle(n); l.push({ color: s.backgroundColor, image: s.backgroundImage }); if (/^rgb\\(/.test(s.backgroundColor)) break; } return Frame.surfaceOf(l); })();
    const toHex = c => Frame.surfaceOf([{ color: c, image: '' }, { color: surface ? 'rgb(' + [1, 3, 5].map(i => parseInt(surface.slice(i, i + 2), 16)).join(', ') + ')' : 'rgb(0, 0, 0)', image: '' }]);
    const title = el.querySelector(':scope>.lw-title');
    if (surface && title && title.getClientRects().length && !title.style.textShadow && !val.querySelector('img') && !val.querySelector('.ck,.fl3,.flb,.slsvg-scoreboard')) {
      const s = getComputedStyle(title), m = /^rgb\\((.*)\\)$/.exec(s.color), ink = toHex(m ? 'rgba(' + m[1] + ', ' + s.opacity + ')' : s.color), k = Frame.contrast(ink, surface);
      if (k < 2.9) issues.push('the title cannot be read: ' + k.toFixed(1) + ':1');
    }
    for (const e of val.querySelectorAll('.oxw-chip,.oxw-push,.yd-big,.ccw-big,.thw-big,.oxw-row b')) {
      const s = getComputedStyle(e), px = parseFloat(s.fontSize), k = Frame.contrast(toHex(s.color), toHex(s.backgroundColor)), need = px >= 24 ? 3 : 4.5;
      if (surface && k < need - 0.1) issues.push('"' + e.textContent.slice(0, 20) + '" has ' + k.toFixed(1) + ':1');
    }
    if (el.classList.contains('widget-error')) issues.push('widget error');
    // (the fit's own result: the live page does not show the warning, the editor hides the content with it)
    if (el.dataset.fitStatus === 'too-small' || el.classList.contains('wf-crowded')) issues.push('asks to be enlarged');
    return { type: n.w.type, rect: [box.left, box.top, box.width, box.height], text: val.textContent.trim().replace(/\\s+/g, ' ').slice(0, 160), issues: [...new Set(issues)] };
  }
};`;

// ---- the pages: the widgets in shelves ----
function pages(list: { type: string; lane: number; size: string; w: number; h: number }[]) {
  const H = (PAGE.h / PAGE.w) * 1000,
    GAP = 9,
    all: ((typeof list)[number] & { x: number; y: number })[][] = [];
  let page: (typeof all)[number] = [],
    x = GAP,
    y = GAP,
    row = 0;
  for (const it of [...list].sort((a, b) => b.h - a.h)) {
    if (x + it.w + GAP > 1000) {
      x = GAP;
      y += row + GAP;
      row = 0;
    }
    if (y + it.h + GAP > H) {
      all.push(page);
      page = [];
      x = GAP;
      y = GAP;
      row = 0;
    }
    page.push({ ...it, x, y });
    x += it.w + GAP;
    row = Math.max(row, it.h);
  }
  if (page.length) all.push(page);
  return all;
}
const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
function overview(widgets: Widget[], shots: Shot[], found: number) {
  const groups = [...new Set(widgets.map(w => w.group))],
    at = new Map(shots.map(s => [`${s.type}|${s.theme}|${s.size}`, s]));
  const cell = (w: Widget, theme: string, size: string) => {
    const s = at.get(`${w.type}|${theme}|${size}`);
    if (!s) return '<td></td>';
    const bad = s.issues.length && !KNOWN[w.type];
    return `<td class="${size}"><img loading="lazy" alt="${esc(w.label)}, ${esc(theme)}, ${size}" src="${s.data}" style="width:${Math.round(s.units[0] * UNIT)}px">${bad ? `<p class="bad">${s.issues.map(esc).join('<br>')}</p>` : ''}</td>`;
  };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SlotForge Grid · Widget gallery</title><style>
:root{--bg:#15171b;--panel:#1d2026;--line:#2c313a;--text:#e7e9ee;--dim:#9aa1ad;--accent:#f5b700;--stage:#0b0c0e}*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:14px/1.45 system-ui,"Segoe UI",sans-serif}
.top{position:sticky;top:0;z-index:5;background:#15171bf5;border-bottom:1px solid var(--line);padding:10px 20px;display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center}
h1{font-size:16px;margin:0}.top label{color:var(--dim);display:inline-flex;gap:5px;cursor:pointer}.top input[type=search]{background:var(--panel);border:1px solid var(--line);color:var(--text);border-radius:6px;padding:5px 9px}
.wrap{display:grid;grid-template-columns:200px minmax(0,1fr)}nav{position:sticky;top:52px;align-self:start;max-height:calc(100vh - 52px);overflow:auto;padding:14px 10px 40px 20px;border-right:1px solid var(--line)}
nav a{display:block;color:var(--dim);text-decoration:none;font-size:13px;padding:1px 0 1px 10px}nav a.g{color:var(--text);font-weight:600;margin-top:12px;padding-left:0}nav a:hover{color:var(--accent)}
main{padding:10px 20px 80px;min-width:0}h2{font-size:18px;margin:30px 0 10px;border-bottom:1px solid var(--line);padding-bottom:6px}
section{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin:0 0 16px;overflow-x:auto}h3{margin:0 0 8px;font-size:15px}h3 code{color:var(--accent);font-size:12px;font-weight:400;margin-left:8px}
table{border-collapse:separate;border-spacing:10px 6px}th{font-weight:600;color:var(--dim);font-size:12px;text-align:left}td{vertical-align:top}td img{display:block;max-width:none;background:var(--stage);border-radius:4px}
.large img{max-width:620px;height:auto}.bad{color:#ff9aa0;font-size:12px;margin:4px 0 0;max-width:420px}.hidden{display:none}
</style></head><body><div class="top"><h1>SlotForge Grid · Widget gallery</h1><input type="search" id="q" placeholder="Find a widget…" aria-label="Find a widget">
${THEMES.map(t => `<label><input type="checkbox" class="thm" value="${t[0]}" checked>${esc(t[1])}</label>`).join('')}<label><input type="checkbox" id="small" checked>Small</label><label><input type="checkbox" id="large" checked>Large</label><label><input type="checkbox" id="only">Only with a finding (${found})</label></div>
<div class="wrap"><nav>${groups
    .map(
      (g, i) =>
        `<a class="g" href="#g${i}">${esc(g)}</a>${widgets
          .filter(w => w.group === g)
          .map(w => `<a href="#w-${w.type}">${esc(w.label)}</a>`)
          .join('')}`
    )
    .join('')}</nav><main>
${groups
  .map(
    (g, i) =>
      `<h2 id="g${i}">${esc(g)}</h2>${widgets
        .filter(w => w.group === g)
        .map(w => {
          const bad = !KNOWN[w.type] && shots.some(s => s.type === w.type && s.issues.length);
          return `<section id="w-${w.type}" data-name="${esc((w.label + ' ' + w.type).toLowerCase())}"${bad ? ' data-bad="1"' : ''}><h3>${esc(w.label)}<code>${w.type}</code></h3><table><tr>${THEMES.map(t => `<th data-t="${t[0]}">${esc(t[1])}</th>`).join('')}</tr>${['small', 'large'].map(s => `<tr class="${s}">${THEMES.map(t => cell(w, t[0], s).replace('<td', `<td data-t="${t[0]}"`)).join('')}</tr>`).join('')}</table></section>`;
        })
        .join('')}`
  )
  .join('')}</main></div><script>
const $=s=>[...document.querySelectorAll(s)],show=()=>{const q=document.getElementById('q').value.toLowerCase(),on=document.getElementById('only').checked;
$('section').forEach(s=>s.classList.toggle('hidden',!s.dataset.name.includes(q)||(on&&!s.dataset.bad)));$('.thm').forEach(c=>$('[data-t="'+c.value+'"]').forEach(x=>x.classList.toggle('hidden',!c.checked)));
for(const k of ['small','large'])$('tr.'+k).forEach(x=>x.classList.toggle('hidden',!document.getElementById(k).checked));};
document.querySelector('.top').addEventListener('input',show);</script></body></html>`;
}

app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  const errors: string[] = [];
  win.webContents.on('console-message', (...a: unknown[]) => {
    const d = a[0] as { level?: unknown; message?: string },
      level = d && d.level !== undefined ? d.level : a[1],
      text = String((d && d.message) || a[2] || '');
    if (level === 'error' || level === 3) errors.push(text);
  });
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(PAGE.w, PAGE.h);
      await wait(1200);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message+' '+String(e.error&&e.error.stack).slice(0,300)));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason&&e.reason.stack||e.reason)));${PAGE_CODE}`
      );
      const widgets: Widget[] = (
        await run(
          `return Widgets.REGISTRY.map(d => ({ type: d.type, label: d.label, group: d.group, perLane: !!d.perLane, hidden: !!d.hidden, w: d.w, h: d.h }));`
        )
      ).filter((w: Widget) => (!only.length || only.includes(w.type)) && !w.type.startsWith('plugin'));
      const shots: Shot[] = [];
      for (const [theme, , key] of THEMES) {
        fs.mkdirSync(path.join(out, 'img', theme), { recursive: true });
        const list = widgets.flatMap((w, k) => [
          { type: w.type, lane: k % 6, size: 'small', w: Math.max(60, Math.round(w.w * 0.55)), h: Math.max(34, Math.round(w.h * 0.75)) },
          { type: w.type, lane: k % 6, size: 'large', w: Math.min(900, Math.round(w.w * 2)), h: Math.min(450, Math.round(w.h * 1.45)) }
        ]);
        for (const page of pages(list)) {
          const seen: { i: number; type: string; rect: number[]; text: string; issues: string[] }[] = await run(
            `return await qaG.draw(${JSON.stringify(page)}, ${JSON.stringify(key)}, ${theme === 'colours'});`
          );
          await wait(500); // (a theme's banner wipes in)
          const whole = await win.webContents.capturePage(),
            size = whole.getSize();
          if (size.width !== (await run('return innerWidth;'))) errors.push(`the picture is ${size.width} wide, not as the page`);
          for (const s of seen) {
            const it = page[s.i],
              m = 6,
              x = Math.max(0, Math.floor(s.rect[0] - m)),
              y = Math.max(0, Math.floor(s.rect[1] - m));
            const img = whole.crop({
                x,
                y,
                width: Math.min(size.width - x, Math.ceil(s.rect[2] + 2 * m)),
                height: Math.min(size.height - y, Math.ceil(s.rect[3] + 2 * m))
              }),
              file = `img/${theme}/${it.type}-${it.size}.png`;
            fs.writeFileSync(path.join(out, file), img.toPNG());
            const small = it.size === 'large' && img.getSize().width > 620 ? img.resize({ width: 620, quality: 'best' }) : img;
            shots.push({
              type: it.type,
              theme,
              size: it.size,
              units: [it.w, it.h],
              text: s.text,
              issues: s.issues,
              file,
              data: 'data:image/jpeg;base64,' + small.toJPEG(84).toString('base64')
            });
          }
        }
        console.log(`  ${theme}: ${shots.filter(s => s.theme === theme).length} pictures`);
      }
      // the Fuel Level with its value in every place, without and with slanted sides
      if (!only.length || only.includes('fuel'))
        for (const [theme, , key] of THEMES) {
          const list = ['none', 'left', 'right', 'both'].flatMap((slant, i) =>
            ['overlay', 'before', 'after', 'above'].map((valuePlacement, k) => ({
              type: 'fuel',
              lane: k,
              x: 10 + k * 240,
              y: 10 + i * 120,
              w: 225,
              h: 105,
              slant,
              opt: { valuePlacement }
            }))
          );
          const seen = await run(`return await qaG.draw(${JSON.stringify(list)}, ${JSON.stringify(key)}, ${theme === 'colours'});`);
          seen.forEach((n: { issues: string[] }, i: number) => {
            for (const x of n.issues) errors.push(`fuel ${list[i].opt.valuePlacement}, slant ${list[i].slant} [${theme}]: ${x}`);
          });
          fs.writeFileSync(path.join(out, `fuel-places-${theme}.png`), (await win.webContents.capturePage()).toPNG());
        }
      // more rows than there is room for, even in the smallest text: whole rows only, and how many more there are
      if (!only.length || only.includes('speedlimits')) {
        const seen = await run(
          `return (await qaG.draw([{ type: 'speedlimits', lane: 0, x: 10, y: 10, w: 160, h: 32 }], '', false)).concat({ more: document.querySelector('#qa-gallery .fit-more')?.textContent || '' });`
        );
        if (!/^\+\d+ more/.test(seen[1].more) || seen[0].issues.some((i: string) => /last row|out of|cut off/.test(i)))
          errors.push('too many rows: ' + JSON.stringify(seen));
        else console.log('  too many rows: ' + seen[1].more);
      }
      errors.push(...(await run('return qaErrors;')));
      const bad = shots.filter(s => s.issues.length && !KNOWN[s.type]);
      fs.writeFileSync(path.join(out, 'all-widgets.html'), overview(widgets, shots, new Set(bad.map(s => s.type)).size));
      fs.writeFileSync(
        path.join(out, 'report.json'),
        JSON.stringify({ widgets: widgets.length, pictures: shots.length, errors, found: bad.map(({ data: _d, ...s }) => s) }, null, 1)
      );
      const by = new Map<string, string[]>();
      for (const s of bad)
        for (const i of s.issues) by.set(`${s.type} ${s.size}: ${i}`, [...(by.get(`${s.type} ${s.size}: ${i}`) || []), s.theme]);
      [...by].forEach(([k, v]) => console.log(`FOUND ${k} [${v.join(' ')}]`));
      errors.forEach(e => console.log('CONSOLE ERROR ' + e));
      console.log(
        `WIDGET GALLERY: ${widgets.length} widgets, ${shots.length} pictures, ${bad.length} with a finding, ${errors.length} errors · ${path.join(out, 'all-widgets.html')}`
      );
      app.exit(bad.length || errors.length ? 1 : 0);
    } catch (e) {
      console.error(e);
      app.exit(1);
    }
  });
});
require('../../main');
