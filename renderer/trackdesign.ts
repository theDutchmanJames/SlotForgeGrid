// Track Builder adapter. Imported geometry is always regenerated from bounded templates.
(function (root: any) {
  // any: Node's globalThis or the page's, which the module hangs its global on
  'use strict';
  const I = typeof module !== 'undefined' ? require!('./trackbuilder/integration.js') : root.SlotForgeIntegration;
  const MAX_BYTES = 5 * 1024 * 1024;
  const esc = (v: string | null | undefined) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  // The shared exporter also reports receiver-development advice. This runtime
  // already supports those contracts; only show actionable import guidance.
  function importIssues(doc: any) {
    // any: imported file (a SlotForge Circuit document)
    return (doc?.compatibility?.issues || []).filter(
      (w: { code: string }) => !['freeform-runtime', 'routed-runtime', 'elevation-order-unavailable'].includes(w.code)
    );
  }
  function normalize(raw: unknown, withGeometry = false) {
    const json = typeof raw === 'string' ? raw : JSON.stringify(raw);
    if (typeof json !== 'string' || new TextEncoder().encode(json).length > MAX_BYTES)
      throw Error('Choose a SlotForge Circuit JSON file no larger than 5 MiB.');
    const doc = I.prepare(typeof raw === 'string' ? JSON.parse(raw) : raw, undefined, withGeometry);
    if (!doc.pieces.length) throw Error('The design contains no pieces.');
    // Check PNG dimensions before the browser allocates a decoder. Bad artwork is
    // replaced by the Builder reference placeholder; road geometry is unaffected.
    let referencePixels = 0,
      changed = false;
    for (const d of doc.definitions)
      if (d.referenceImage) {
        try {
          const b =
            typeof atob === 'function'
              ? atob(d.referenceImage.split(',')[1])
              : Buffer.from(d.referenceImage.split(',')[1], 'base64').toString('binary');
          const u = (n: number) =>
            b.charCodeAt(n) * 16777216 + (b.charCodeAt(n + 1) << 16) + (b.charCodeAt(n + 2) << 8) + b.charCodeAt(n + 3);
          const w = u(16),
            h = u(20);
          if (
            b.slice(12, 16) !== 'IHDR' ||
            !(w > 0 && h > 0 && w <= 4096 && h <= 4096 && w * h <= 8388608) ||
            referencePixels + w * h > 33554432
          ) {
            delete d.referenceImage;
            changed = true;
          } else referencePixels += w * h;
        } catch {
          delete d.referenceImage;
          changed = true;
        }
      }
    return changed ? I.prepare(doc, undefined, withGeometry) : doc;
  }
  function configure(document: unknown, laneRoutes: string[], confirmed = false) {
    return configured(normalize(document), laneRoutes, confirmed);
  }
  function configured(doc: any, laneRoutes: string[], confirmed: boolean): SF.TrackDesignSaved {
    // any: imported file (a SlotForge Circuit document)
    const ids = new Set(doc.track.lanes.map((l: { id: string }) => l.id));
    if (!Array.isArray(laneRoutes) || laneRoutes.length > 8 || laneRoutes.some(id => typeof id !== 'string' || (id && !ids.has(id))))
      throw Error('Choose a valid design route for each lane.');
    if (new Set(laneRoutes.filter(Boolean)).size !== laneRoutes.filter(Boolean).length)
      throw Error('Each timing lane must use a different design route.');
    if (
      confirmed &&
      (!doc.timing.startFinish ||
        laneRoutes.some(id => !id) ||
        !laneRoutes.length ||
        doc.compatibility.liveTracker !== 'through-routes' ||
        doc.timing.startFinishOffsets.length !== doc.track.lanes.length)
    )
      throw Error('Confirm a closed circuit, timing line and every lane mapping before enabling Live Tracker.');
    return {
      version: 1,
      document: doc,
      laneRoutes: laneRoutes.slice(),
      confirmedMappingRevision: confirmed ? doc.timing.routeMappingRevision : null
    };
  }
  function restoreMapping(doc: any, previous: any, count: number) {
    // any: imported file (a SlotForge Circuit document); any: a saved design (SF.TrackDesignSaved) or nothing, which `known` checks (the type does not follow it)
    const ids = doc.track.lanes.map((l: { id: string }) => l.id),
      known = previous?.document?.design?.id === doc.design.id && Array.isArray(previous.laneRoutes);
    const n = Math.min(8, Math.max(1, Math.floor(Number(count) || 1)));
    const laneRoutes = Array.from({ length: n }, (_, i) =>
      known ? (ids.includes(previous.laneRoutes[i]) ? previous.laneRoutes[i] : '') : ids[i] || ''
    );
    const confirmed = !!(
      known &&
      previous.confirmedMappingRevision &&
      previous.confirmedMappingRevision === doc.timing.routeMappingRevision &&
      JSON.stringify(previous.document.timing.startFinish) === JSON.stringify(doc.timing.startFinish) &&
      previous.document.timing.direction === doc.timing.direction &&
      laneRoutes.length === previous.laneRoutes.length &&
      laneRoutes.every(Boolean)
    );
    return { laneRoutes, confirmed };
  }
  function validateSaved(raw: SF.TrackDesignSaved | null | undefined, withGeometry = false) {
    if (raw == null) return null;
    if (raw.version !== 1) throw Error('Unsupported saved track design version.');
    const doc = normalize(raw.document, withGeometry);
    const confirmed = !!raw.confirmedMappingRevision && raw.confirmedMappingRevision === doc.timing.routeMappingRevision;
    return configured(doc, raw.laneRoutes || [], confirmed);
  }
  function patch(
    existing: SF.Track | null | undefined,
    saved: SF.TrackDesignSaved,
    options: { name?: boolean; lanes?: boolean; lengths?: boolean; picture?: boolean; png?: string } = {}
  ) {
    const design = validateSaved(saved),
      doc = design!.document,
      out: Partial<SF.Track> = { trackDesign: design };
    if (!existing || options.name) out.name = doc.title;
    if (!existing || options.lanes) out.lanes = design!.laneRoutes.length || doc.track.laneCount || doc.track.slotCountsInDrawing[0] || 1;
    const n = Number(out.lanes ?? existing?.lanes);
    if (n !== design!.laneRoutes.length) throw Error('The lane mapping must match the Track Database lane count.');
    if (options.lengths) {
      const lengths = design!.laneRoutes.map(
        id => doc.track.lanes.find((l: { id: string; lengthMm: number }) => l.id === id)?.lengthMm / 1000
      );
      if (lengths.length !== n || lengths.some(v => !Number.isFinite(v) || v <= 0))
        throw Error('Nominal lengths need a closed route mapped to every timing lane.');
      out.length = Number((lengths.reduce((a, b) => a + b, 0) / lengths.length).toFixed(6)); // (SlotForge Digital: a car changes lanes, so the track has one length: the mean of its routes)
      out.laneLengthSource = 'track-builder-nominal';
    }
    if (options.picture && /^data:image\/png;base64,/.test(options.png || '')) {
      out.picture = options.png;
      out.pictureFrame = null;
    }
    return out;
  }
  const cache = new WeakMap<object, SF.TrackRuntime | { error: string }>();
  function routeBounds(routes: any) {
    // any: imported file (the routes of the prepared geometry)
    let x = Infinity,
      y = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    const add = (p: number[]) => {
      x = Math.min(x, p[0]);
      y = Math.min(y, p[1]);
      right = Math.max(right, p[0]);
      bottom = Math.max(bottom, p[1]);
    };
    const mod = (n: number) => ((n % 360) + 360) % 360;
    for (const r of routes)
      for (const s of r.segments) {
        if (s.type === 'polyline') s.points.forEach(add);
        else if (s.type === 'line') {
          add(s.from);
          add(s.to);
        } else if (s.type === 'arc') {
          const angles = [s.startAngleDeg, s.startAngleDeg + s.sweepDeg];
          for (const a of [0, 90, 180, 270])
            if (mod((a - s.startAngleDeg) * Math.sign(s.sweepDeg)) <= Math.abs(s.sweepDeg) + 1e-8) angles.push(a);
          for (const a of angles)
            add([s.center[0] + s.radiusMm * Math.cos((a * Math.PI) / 180), s.center[1] + s.radiusMm * Math.sin((a * Math.PI) / 180)]);
        }
      }
    return [x, y, Math.max(1, right - x), Math.max(1, bottom - y)];
  }
  function runtime(saved: SF.TrackDesignSaved | null | undefined, laneCount?: number) {
    if (!saved || typeof saved !== 'object') return null;
    let value = cache.get(saved);
    if (value === undefined) {
      try {
        const c = validateSaved(saved, true),
          doc = c!.document,
          routes = doc.preparedGeometry.routes;
        if (!c!.confirmedMappingRevision) throw Error('Confirm lane mapping and timing line in Database → Tracks → Track design.');
        const plans = routes.map((r: any) => {
          // any: imported file (a route of the prepared geometry)
          const offset = doc.timing.startFinishOffsets.find((o: { routeId: string; offsetMm: number }) => o.routeId === r.id)?.offsetMm;
          if (!Number.isFinite(offset)) throw Error('Timing line unavailable.');
          const speed = I.travelPlan(r, doc.profile, offset, doc.timing.direction),
            count = Math.min(4096, Math.max(128, Math.ceil(r.lengthMm / 10))),
            step = r.lengthMm / count,
            times = [0];
          for (let n = 0; n < count; n++) times.push(times[n] + step / Math.max(1, speed((n + 0.5) * step)));
          // Cache a bounded route outline once; animation only moves the cars.
          const path =
            Array.from({ length: count + 1 }, (_, n) => {
              const q = I.atTravel(r, n * step, offset, doc.timing.direction);
              return (n ? 'L' : 'M') + q.x.toFixed(3) + ' ' + q.y.toFixed(3);
            }).join('') + 'Z';
          return { route: r, offset, times, step, total: times[count], path };
        });
        value = {
          config: c!,
          doc,
          plans,
          laneBounds: routeBounds(routes.filter((r: { id: string }) => c!.laneRoutes.includes(r.id))),
          picture: I.picture(doc, { maxDimension: 1600 })
        };
      } catch (e: unknown) {
        value = { error: (e as Error).message };
      }
      cache.set(saved, value);
    }
    if (!value.error && (value as SF.TrackRuntime).config.laneRoutes.length !== Number(laneCount))
      return { error: 'Track lane count changed. Confirm the lane mapping in Database → Tracks.' };
    return value;
  }
  function lapDuration(rt: any, lane: number) {
    // any: a track runtime (SF.TrackRuntime) or { error }, told apart by rt.error (an error text could be empty, so a type cannot narrow on it)
    if (!rt || rt.error) return null;
    const seconds = rt.plans.find((p: SF.TrackRoutePlan) => p.route.id === rt.config.laneRoutes[lane])?.total;
    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
  }
  function pose(rt: SF.TrackRuntime, lane: number, fraction: number) {
    const id = rt.config.laneRoutes[lane],
      p = rt.plans.find(p => p.route.id === id);
    if (!p) return null;
    const target = Math.min(1, Math.max(0, fraction)) * p.total,
      a = p.times;
    let lo = 0,
      hi = a.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (a[mid] <= target) lo = mid;
      else hi = mid;
    }
    const distance = (lo + (target - a[lo]) / (a[hi] - a[lo])) * p.step;
    const q = I.atTravel(p.route, distance, p.offset, rt.doc.timing.direction);
    return { ...q, angle: q.heading };
  }
  function fit(rt: SF.TrackRuntime, w: number, h: number, coloured = false) {
    // Only artwork needs table/scenery bounds. Invisible scenery must not shrink
    // the coloured lanes. Keep space for the fixed-pixel car bodies at the edges.
    const b = coloured
        ? rt.laneBounds
        : rt.picture.svg
            .match(/viewBox="([^"]+)"/)![1]
            .split(' ')
            .map(Number),
      margin = coloured ? 40 : 24,
      scale = Math.min((w - margin) / b[2], (h - margin) / b[3]);
    return { x: (w - b[2] * scale) / 2 - b[0] * scale, y: (h - b[3] * scale) / 2 - b[1] * scale, scale };
  }
  function point(rt: SF.TrackRuntime, lane: number, p: number, w: number, h: number, coloured = false) {
    const q = pose(rt, lane, p);
    if (!q) return null;
    const f = fit(rt, w, h, coloured);
    return { ...q, x: f.x + q.x * f.scale, y: f.y + q.y * f.scale };
  }
  function drawing(rt: SF.TrackRuntime, w: number, h: number, lanes: { lane: number; color: string }[] | null | undefined) {
    const f = fit(rt, w, h, !!lanes),
      body = lanes
        ? lanes
            .map(s => {
              const p = rt.plans.find(p => p.route.id === rt.config.laneRoutes[s.lane]);
              return p
                ? `<path data-track-lane="${s.lane}" d="${p.path}" fill="none" stroke="${esc(s.color)}" stroke-opacity=".65" stroke-width="2" vector-effect="non-scaling-stroke"/>`
                : '';
            })
            .join('')
        : rt.picture.svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
    const lines = rt.plans
      .map(p => {
        const q = I.atTravel(p.route, 0, p.offset, rt.doc.timing.direction);
        return `<g transform="translate(${q.x} ${q.y}) rotate(${q.heading})"><path d="M0 -18V18" stroke="#fff" stroke-width="6"/><path d="M0 -18V18" stroke="#15191d" stroke-width="6" stroke-dasharray="6 6"/></g>`;
      })
      .join('');
    return `<g transform="translate(${f.x} ${f.y}) scale(${f.scale})">${body}${lines}</g>`;
  }
  async function thumbnail(document: any) {
    // any: imported file (a SlotForge Circuit document)
    const doc = structuredClone(document);
    const load = (src: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(Error('Image cannot be decoded'));
        img.src = src;
      });
    for (const d of doc.definitions)
      if (d.referenceImage)
        try {
          await load(d.referenceImage);
        } catch {
          delete d.referenceImage;
        }
    const picture = I.picture(doc, { maxDimension: 1200 }),
      url = URL.createObjectURL(new Blob([picture.svg], { type: 'image/svg+xml' }));
    try {
      const img = await load(url),
        canvas = globalThis.document.createElement('canvas');
      canvas.width = picture.width;
      canvas.height = picture.height;
      canvas.getContext('2d')!.drawImage(img, 0, 0);
      return canvas.toDataURL('image/png');
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const api = {
    MAX_BYTES,
    normalize,
    configure,
    restoreMapping,
    validateSaved,
    patch,
    runtime,
    lapDuration,
    pose,
    point,
    drawing,
    thumbnail,
    importIssues,
    esc
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.TrackDesign = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
