'use strict';
// Car brand logos: one logo per car brand (the marque field), kept in the collection settings and shown on
// every car of that brand: a small grey mark on the Garage cards and a brand card on the car page.
// The window takes SVG, PNG, WebP or JPEG. Everything is drawn into a canvas and saved as PNG, so an SVG is
// never stored or shown as code: it is only ever drawn as an image (scripts and links in it never run).
                                                              
                                                         
/** The logo being prepared in the window. */
                     
                 
               
                  
                                                            
                           
                
                 
                                      
                  
               
                                                                                                               
                            
                                                                                                        
                          
 
const LOGO_TYPES = /\.(svg|png|jpe?g|webp)$/i,
  LOGO_MAX_BYTES = 25 * 1024 * 1024,
  LOGO_SIZE = 512;
let logoDraft                   = null,
  /** The brand the open logo window is for. */
  logoMarque = '';

const brandKey = (value         ) => String(value ?? '').trim().toLowerCase();
function brandLogo(marque         )                         {
  const key = brandKey(marque);
  return (key && ((db?.settings?.brandLogos                                 ) || []).find(l => brandKey(l.value) === key)) || null;
}
/** The logo as an image, or '' when the brand has none. `mark` is the small grey version on the Garage cards. */
function brandLogoHtml(marque         , cls = '') {
  const logo = brandLogo(marque);
  if (!logo) return '';
  const dark = logo.dark?.picture;
  return `<span class="brand-logo bl-${esc(logo.background)} ${dark ? 'has-dark' : ''} ${cls}" title="${esc(logo.value)}"><img class="bl-img" src="${esc(logo.picture)}" alt="${esc(logo.value)} logo">${dark ? `<img class="bl-img-dark" src="${esc(dark)}" alt="">` : ''}</span>`;
}

// ---------- image work ----------
function readLogoFile(file      , text         ) {
  return new Promise        ((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(Error(file.name + ' could not be read.'));
    if (text) reader.readAsText(file);
    else reader.readAsDataURL(file);
  });
}
/** An SVG as an image the canvas can draw: its scripts, event attributes and outside links removed, with a size. */
function svgImageUrl(svg        ) {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml'),
    root = doc.documentElement;
  if (root.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) throw Error('This SVG file could not be read.');
  for (const el of [...doc.querySelectorAll('script,foreignObject')]) el.remove();
  for (const el of [root, ...doc.querySelectorAll('*')])
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on')) el.removeAttribute(attr.name);
      else if ((name === 'href' || name === 'xlink:href') && !attr.value.trim().startsWith('#')) el.removeAttribute(attr.name);
    }
  const box = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number),
    w = box.length === 4 && box[2] > 0 ? box[2] : parseFloat(root.getAttribute('width') || '') || 512,
    h = box.length === 4 && box[3] > 0 ? box[3] : parseFloat(root.getAttribute('height') || '') || 512;
  if (!root.getAttribute('viewBox')) root.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const scale = 1024 / Math.max(w, h);
  root.setAttribute('width', String(Math.round(w * scale)));
  root.setAttribute('height', String(Math.round(h * scale)));
  const xml = new XMLSerializer().serializeToString(doc),
    bytes = new TextEncoder().encode(xml);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return 'data:image/svg+xml;base64,' + btoa(binary);
}
function loadLogoImage(url        ) {
  return new Promise                  ((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(Error('This picture could not be drawn. Try a PNG or another SVG.'));
    img.src = url;
  });
}
function logoCanvas(w        , h        ) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
/** Removes a plain background touching the edges (a flood from the border, softened at the logo's edge). */
function removeLogoBackground(src           )                                                                           {
  const { width: w, height: h, data } = src,
    out = new ImageData(new Uint8ClampedArray(data), w, h),
    o = out.data,
    border           = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) border.push(y * w, y * w + w - 1);
  const opaque = border.filter(i => data[i * 4 + 3] > 200);
  if (opaque.length < border.length * 0.6) return { image: out, holes: null, found: 'clear' };
  // The background colour: the middle value of the opaque border, per channel.
  const mid = (k        ) => opaque.map(i => data[i * 4 + k]).sort((a, b) => a - b)[opaque.length >> 1],
    bg = [mid(0), mid(1), mid(2)],
    dist = (i        ) => Math.max(Math.abs(data[i] - bg[0]), Math.abs(data[i + 1] - bg[1]), Math.abs(data[i + 2] - bg[2])),
    near = opaque.filter(i => dist(i * 4) < 30).length;
  if (near < border.length * 0.6) return { image: out, holes: null, found: 'none' };
  const HARD = 28,
    SOFT = 72,
    seen = new Uint8Array(w * h),
    stack           = [];
  for (const i of border) if (!seen[i] && dist(i * 4) < SOFT) (seen[i] = 1), stack.push(i);
  let cleared = 0;
  while (stack.length) {
    const i = stack.pop() ,
      d = dist(i * 4);
    o[i * 4 + 3] = d <= HARD ? 0 : Math.round((o[i * 4 + 3] * (d - HARD)) / (SOFT - HARD));
    cleared++;
    if (d > HARD) continue; // an edge pixel: softened, the flood stops here
    const x = i % w,
      next = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w];
    for (const n of next) if (n >= 0 && n < w * h && !seen[n] && dist(n * 4) < SOFT) (seen[n] = 1), stack.push(n);
  }
  // Holes: the background colour anywhere else too, softened the same way.
  const holes = new ImageData(new Uint8ClampedArray(o), w, h),
    hd = holes.data;
  for (let i = 0; i < w * h; i++) {
    if (seen[i]) continue;
    const d = dist(i * 4);
    if (d < SOFT) hd[i * 4 + 3] = d <= HARD ? 0 : Math.round((hd[i * 4 + 3] * (d - HARD)) / (SOFT - HARD));
  }
  return { image: out, holes, found: cleared > w * h * 0.02 ? 'removed' : 'none' };
}
/** The logo cut to its visible part, centred in a square of LOGO_SIZE with a little room around it. */
function squareLogo(image           ) {
  const { width: w, height: h, data } = image;
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 10) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) throw Error('This logo is empty once its background is removed. Choose “Keep the file as it is”.');
  const cw = x1 - x0 + 1,
    ch = y1 - y0 + 1,
    crop = logoCanvas(cw, ch);
  crop.getContext('2d') .putImageData(image, -x0, -y0);
  const out = logoCanvas(LOGO_SIZE, LOGO_SIZE),
    room = LOGO_SIZE * 0.92,
    scale = Math.min(room / cw, room / ch),
    ctx = out.getContext('2d') ;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(crop, (LOGO_SIZE - cw * scale) / 2, (LOGO_SIZE - ch * scale) / 2, cw * scale, ch * scale);
  return out;
}
/** The logo for dark themes: its black and dark grey parts drawn off-white; colours stay. '' when it has none. */
function darkLogo(canvas                   ) {
  const ctx = canvas.getContext('2d') ,
    image = ctx.getImageData(0, 0, canvas.width, canvas.height),
    d = image.data;
  let visible = 0,
    changed = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 24) continue;
    visible++;
    const max = Math.max(d[i], d[i + 1], d[i + 2]),
      min = Math.min(d[i], d[i + 1], d[i + 2]),
      lum = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    if (max - min > 56 || lum > 0.42) continue;
    const v = 0.91 - lum * 0.45;
    d[i] = Math.round(v * 255);
    d[i + 1] = Math.round(v * 253);
    d[i + 2] = Math.round(v * 247);
    changed++;
  }
  if (!visible || changed < visible * 0.04) return '';
  const out = logoCanvas(canvas.width, canvas.height);
  out.getContext('2d') .putImageData(image, 0, 0);
  return out.toDataURL('image/png');
}
async function loadLogoDraft(file      , marque        )                     {
  if (!LOGO_TYPES.test(file.name)) throw Error(file.name + ' is not an SVG, PNG, WebP or JPG file.');
  if (file.size > LOGO_MAX_BYTES) throw Error('Choose a logo file smaller than 25 MB.');
  const vector = /\.svg$/i.test(file.name),
    url = vector ? svgImageUrl(await readLogoFile(file, true)) : await readLogoFile(file, false),
    img = await loadLogoImage(url),
    w = img.naturalWidth || img.width,
    h = img.naturalHeight || img.height;
  if (!w || !h) throw Error('This picture has no size.');
  const scale = Math.min(1, 1024 / Math.max(w, h)),
    canvas = logoCanvas(w * scale, h * scale),
    ctx = canvas.getContext('2d', { willReadFrequently: true }) ;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const source = ctx.getImageData(0, 0, canvas.width, canvas.height),
    removed = removeLogoBackground(source);
  return { marque, name: file.name, vector, source, width: w, height: h, found: removed.found, removed: removed.image, holes: removed.holes, picture: '', dark: '' };
}
/** Draws the saved pictures for the chosen options. */
function prepareLogo(draft           , background                     , darkMode        , holes         ) {
  const square = squareLogo(background === 'asis' ? draft.source  : holes && draft.holes ? draft.holes : draft.removed );
  draft.picture = square.toDataURL('image/png');
  draft.dark = background !== 'plate' && darkMode === 'light' ? darkLogo(square) : '';
}

// ---------- the window ----------
function logoPreviewHtml(picture        , dark        , background        , tone                  ) {
  if (!picture) return `<span class="bl-empty">${icon('car')}</span>`;
  const src = tone === 'dark' && dark ? dark : picture;
  return `<span class="brand-logo bl-${esc(background)} bl-preview"><img class="bl-img" src="${esc(src)}" alt=""></span>`;
}
function brandLogoWindowBody(marque        , existing                        ) {
  const draft = logoDraft,
    background = (document.querySelector                  ('#modal-form input[name="background"]:checked')?.value ||
      existing?.background ||
      'clear')                       ,
    darkMode = document.querySelector                  ('#modal-form input[name="darkMode"]:checked')?.value || (existing && !existing.dark ? 'same' : 'light'),
    picture = draft?.picture || existing?.picture || '',
    dark = draft ? draft.dark : existing?.dark?.picture || '',
    radio = (name        , value        , on         , title        , note        ) =>
      `<label class="bl-radio"><input type="radio" name="${name}" value="${value}" ${on ? 'checked' : ''} ${draft ? '' : 'disabled'}><span><b>${esc(title)}</b>${note ? `<small>${esc(note)}</small>` : ''}</span></label>`,
    found = draft
      ? draft.found === 'removed'
        ? `<p class="bl-found ok">${icon('check')} Background removed. The plain background around the logo is left out, so it is see-through.</p>`
        : draft.found === 'clear'
          ? `<p class="bl-found ok">${icon('check')} This logo is already see-through.</p>`
          : `<p class="bl-found">No plain background found around the logo, so it is kept as it is. A photo-style picture works best on the white plate.</p>`
      : '';
  const file = draft
    ? `<div class="bl-file"><span class="bl-type">${draft.vector ? 'SVG' : esc(draft.name.split('.').pop() .toUpperCase())}</span><span class="grow"><b>${esc(draft.name)}</b><small>${draft.vector ? 'Vector, drawn sharp at full size' : esc(draft.width + ' × ' + draft.height + ' px')}</small></span><label class="btn small">Choose another…<input type="file" class="bl-file-input" accept=".svg,.png,.jpg,.jpeg,.webp,image/svg+xml,image/png,image/jpeg,image/webp" hidden></label></div>`
    : `<label class="bl-drop" data-logo-drop>${existing ? logoPreviewHtml(existing.picture, existing.dark?.picture || '', existing.background, 'light') : `<span class="bl-drop-icon">${icon('plus')}</span>`}<b>${existing ? 'Replace the logo' : 'Choose a logo file'}</b><small>Or drop or paste it here. SVG, PNG, WebP or JPG; SVG stays sharp.</small><input type="file" class="bl-file-input" accept=".svg,.png,.jpg,.jpeg,.webp,image/svg+xml,image/png,image/jpeg,image/webp" hidden></label>`;
  return `<div class="bl-window" data-logo-drop><div class="bl-left">${file}${found}<p class="bl-scope">Used by <b>every car with the car brand ${esc(marque)}</b>, now and later. Change the spelling of a brand in Names & lists.</p>${existing && !draft ? `<button type="button" class="btn small danger" data-action="brand-logo-remove" data-id="${esc(marque)}">${icon('trash')}Remove logo</button>` : ''}</div>
  <div class="bl-right"><span class="label">How it looks</span><div class="bl-swatches"><div class="bl-sw is-dark">${logoPreviewHtml(picture, dark, background, 'dark')}<span>Dark theme</span></div><div class="bl-sw is-light">${logoPreviewHtml(picture, dark, background, 'light')}<span>Light theme</span></div></div>
  <span class="label">Background</span>${radio('background', 'clear', background === 'clear', 'See-through', 'The plain background around the logo is removed.')}${radio('background', 'asis', background === 'asis', 'Keep the file as it is', 'Shown exactly as uploaded, background and all.')}${radio('background', 'plate', background === 'plate', 'White plate', 'See-through, on a small white disc. Always readable.')}
  ${draft?.found === 'removed' && background !== 'asis' ? `<label class="bl-radio bl-holes"><input type="checkbox" name="holes" value="1" ${document.querySelector                  ('#modal-form input[name="holes"]:checked') ? 'checked' : ''}><span><b>Also clear the background colour inside the logo</b><small>For the holes in letters and rings. Leave it off when the logo has parts in that colour.</small></span></label>` : ''}
  <span class="label">On the dark theme</span>${radio('darkMode', 'light', darkMode === 'light', 'Draw dark parts light', 'A black logo would vanish on dark grey, so its black and dark grey parts turn off-white. Colours stay.')}${radio('darkMode', 'same', darkMode !== 'light', 'Same as the light theme', '')}
  ${draft ? '' : `<p class="tiny muted">${existing ? 'Choose the file again to change these.' : 'Choose a file first.'}</p>`}</div></div>`;
}
function redrawBrandLogoWindow(marque        ) {
  const body = document.querySelector             ('#modal-form .bl-window');
  if (!body) return;
  const draft = logoDraft;
  if (draft) {
    const background = (body.querySelector                  ('input[name="background"]:checked')?.value || 'clear')                       ,
      darkMode = body.querySelector                  ('input[name="darkMode"]:checked')?.value || 'light',
      holes = !!body.querySelector                  ('input[name="holes"]:checked');
    try {
      prepareLogo(draft, background, darkMode, holes);
    } catch (e) {
      draft.picture = draft.dark = '';
      showLogoError((e         ).message);
    }
  }
  body.outerHTML = brandLogoWindowBody(marque, brandLogo(marque));
  wireBrandLogoWindow(marque);
}
function showLogoError(message        ) {
  const error = document.querySelector             ('#form-error');
  if (!error) return toast(message, true);
  error.textContent = message;
  error.hidden = !message;
}
async function takeLogoFile(file                         , marque        ) {
  if (!file) return;
  showLogoError('');
  try {
    logoDraft = await loadLogoDraft(file, marque);
    if (logoDraft.found === 'none') {
      const asis = document.querySelector                  ('#modal-form input[name="background"][value="asis"]');
      if (asis) asis.checked = true;
    }
    // Radios were disabled before a file; enable them so the redraw reads the choices.
    for (const r of document.querySelectorAll                  ('#modal-form .bl-window input[type="radio"]')) r.disabled = false;
    redrawBrandLogoWindow(marque);
  } catch (e) {
    showLogoError((e         ).message);
  }
}
function wireBrandLogoWindow(marque        ) {
  const body = document.querySelector             ('#modal-form .bl-window');
  if (!body) return;
  for (const input of body.querySelectorAll                  ('.bl-file-input'))
    input.addEventListener('change', () => takeLogoFile(input.files?.[0], marque));
  for (const r of body.querySelectorAll                  ('input[type="radio"],input[name="holes"]'))
    r.addEventListener('change', () => redrawBrandLogoWindow(marque));
  // A dropped file stays in this window (photo-drop.ts would otherwise look for a photo button).
  body.addEventListener('dragover', e => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    body.classList.add('is-dropping');
  });
  body.addEventListener('dragleave', () => body.classList.remove('is-dropping'));
  body.addEventListener('drop', e => {
    if (!e.dataTransfer?.files.length) return;
    e.preventDefault();
    e.stopPropagation();
    body.classList.remove('is-dropping');
    takeLogoFile(e.dataTransfer.files[0], marque);
  });
}
function openBrandLogo(marque        ) {
  marque = marque.trim();
  if (!marque) return toast('Give the car a car brand first (Edit details › Brand / marque).', true);
  logoDraft = null;
  logoMarque = marque;
  const existing = brandLogo(marque);
  modal(
    (existing ? 'Logo for ' : 'Add a logo for ') + marque,
    brandLogoWindowBody(marque, existing),
    async () => {
      const draft = logoDraft;
      if (!draft) {
        if (existing) return;
        throw Error('Choose a logo file first.');
      }
      if (!draft.picture) throw Error('This logo could not be prepared. Choose another option or file.');
      const background = document.querySelector                  ('#modal-form input[name="background"]:checked')?.value || 'clear';
      await change('settings.save', {
        revision: db.revision,
        brandLogo: { value: marque, picture: draft.picture, background, ...(draft.dark ? { dark: { picture: draft.dark } } : {}) }
      });
      logoDraft = null;
      toast('Logo saved for every ' + marque + ' car.');
    },
    'Save logo'
  );
  $('#dialog').classList.add('bl-dialog');
  wireBrandLogoWindow(marque);
}
// Paste an image while the logo window is open.
document.addEventListener('paste', e => {
  const body = document.querySelector             ('#dialog[open] #modal-form .bl-window');
  if (!body) return;
  const file = [...(e.clipboardData?.files || [])][0];
  if (!file || !logoMarque) return;
  e.preventDefault();
  takeLogoFile(file, logoMarque);
});
document.getElementById('dialog')?.addEventListener('close', e => {
  (e.currentTarget               ).classList.remove('bl-dialog');
  logoDraft = null;
  logoMarque = '';
});

/** The brand card under the name on the car page. */
function carBrandCard(c                     ) {
  const marque = (c.marque || '').trim();
  if (!marque) return '';
  const logo = brandLogo(marque);
  return `<div class="car-brand-card">${logo ? brandLogoHtml(marque, 'car-brand-logo') : `<span class="car-brand-empty">${icon('plus')}</span>`}<span class="grow"><b>${esc(marque)}</b><small>Car brand</small></span><span class="car-brand-actions">${btn(logo ? 'Change logo' : 'Add logo', 'brand-logo', 'small ghost', marque)}${btn(`${esc('All ' + marque)} ${icon('next')}`, 'brand-cars', 'small ghost', marque)}</span></div>`;
}

async function brandLogoAction(action        , id                    ) {
  if (action === 'brand-logo') {
    openBrandLogo(id || '');
    return true;
  }
  if (action === 'brand-logo-remove') {
    const marque = id || '';
    modal(
      'Remove the ' + marque + ' logo?',
      `<p>Every ${esc(marque)} car stops showing this logo. You can add a logo again at any time.</p>`,
      async () => {
        await change('settings.save', { revision: db.revision, brandLogo: { value: marque, remove: true } });
        toast('Logo removed.');
      },
      'Remove logo'
    );
    return true;
  }
  return false;
}
