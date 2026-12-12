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
  // carRoute (SlotForge Digital, docs/previews/circuit-artwork-cars.html A): the route every car is drawn on, 'centre' (the line between the
  // lanes) or a route of the design. A digital car changes lanes and neither device says which lane it is on, so there is one reference route.
  function configure(document: unknown, laneRoutes: string[], confirmed = false, carRoute?: string) {
    return configured(normalize(document), laneRoutes, confirmed, carRoute);
  }
  function configured(doc: any, laneRoutes: string[], confirmed: boolean, carRoute?: unknown): SF.TrackDesignSaved {
    // any: imported file (a SlotForge Circuit document)
    const ids = new Set(doc.track.lanes.map((l: { id: string }) => l.id));
    const route = carRoute === 'centre' || (typeof carRoute === 'string' && ids.has(carRoute)) ? (carRoute as string) : '';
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
      confirmedMappingRevision: confirmed ? doc.timing.routeMappingRevision : null,
      ...(route ? { carRoute: route } : {})
    };
  }
  // the route the cars are drawn on: the saved one; a design saved before the choice existed: its first lane's route (as it was drawn)
  const carRouteOf = (config: SF.TrackDesignSaved) => config.carRoute || config.laneRoutes.find(Boolean) || 'centre';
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
    // (the cars' route: kept for the same design, the centre line for a new one)
    const carRoute = known
      ? previous.carRoute === 'centre' || ids.includes(previous.carRoute)
        ? previous.carRoute
        : ids.includes(previous.laneRoutes[0])
          ? previous.laneRoutes[0]
          : 'centre'
      : 'centre';
    return { laneRoutes, confirmed, carRoute };
  }
  function validateSaved(raw: SF.TrackDesignSaved | null | undefined, withGeometry = false) {
    if (raw == null) return null;
    if (raw.version !== 1) throw Error('Unsupported saved track design version.');
    const doc = normalize(raw.document, withGeometry);
    const confirmed = !!raw.confirmedMappingRevision && raw.confirmedMappingRevision === doc.timing.routeMappingRevision;
    return configured(doc, raw.laneRoutes || [], confirmed, raw.carRoute);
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
          const pts = Array.from({ length: count + 1 }, (_, n) => {
            const q = I.atTravel(r, n * step, offset, doc.timing.direction);
            return [q.x, q.y];
          });
          const path = pts.map((q, n) => (n ? 'L' : 'M') + q[0].toFixed(3) + ' ' + q[1].toFixed(3)).join('') + 'Z';
          return { route: r, offset, times, step, total: times[count], path, pts };
        });
        value = {
          config: c!,
          doc,
          plans,
          car: carPlan(c!, plans),
          laneBounds: routeBounds(routes.filter((r: { id: string }) => c!.laneRoutes.includes(r.id))),
          picture: I.picture(doc, { maxDimension: 1600 })
        };
      } catch (e: unknown) {
        value = { error: (e as Error).message };
      }
      cache.set(saved, value);
    }
    void laneCount; // (SlotForge Digital: every car is drawn on the cars' route, so a race with more cars than lanes draws them all)
    return value;
  }
  // the points of a closed line at the fraction f of its length (pts: evenly spaced, the last is the first)
  const along = (pts: number[][], f: number) => {
    const k = Math.min(1, Math.max(0, f)) * (pts.length - 1),
      i = Math.min(pts.length - 2, Math.floor(k)),
      t = k - i;
    return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t];
  };
  // the centre line between the lanes: the lane routes at the same fraction of the circuit (each from the timing line, in the travel
  // direction), averaged; n + 1 points, closed. A crossover keeps it between the lanes: both lanes cross at the same fraction
  function centreLine(lanes: number[][][], n: number) {
    const use = lanes.filter(p => Array.isArray(p) && p.length > 1);
    if (!use.length) return [];
    return Array.from({ length: n + 1 }, (_, j) => {
      const q = use.map(p => along(p, j / n));
      return [q.reduce((s, v) => s + v[0], 0) / q.length, q.reduce((s, v) => s + v[1], 0) / q.length];
    });
  }
  // the time along a plan at the fraction f of its length
  const timeAt = (p: { times: number[] }, f: number) => {
    const k = Math.min(1, Math.max(0, f)) * (p.times.length - 1),
      i = Math.min(p.times.length - 2, Math.floor(k));
    return p.times[i] + (p.times[i + 1] - p.times[i]) * (k - i);
  };
  // the plan the cars are drawn on: a lane's route, or the centre line (its timing: the mean of the lanes at the same fraction)
  function carPlan(config: SF.TrackDesignSaved, plans: SF.TrackRoutePlan[]): SF.TrackCarPlan {
    const want = carRouteOf(config),
      lanes = config.laneRoutes.map(id => plans.find(p => p.route.id === id)).filter(Boolean) as SF.TrackRoutePlan[];
    const own = plans.find(p => p.route.id === want);
    if (want !== 'centre' && own) return { ...own, id: want };
    if (!lanes.length) return { ...plans[0], id: plans[0] ? plans[0].route.id : '' };
    if (lanes.length === 1) return { ...lanes[0], id: 'centre' };
    const n = Math.max(...lanes.map(p => p.pts.length - 1)),
      pts = centreLine(
        lanes.map(p => p.pts),
        n
      ),
      times = pts.map((_, j) => lanes.reduce((s, p) => s + timeAt(p, j / n), 0) / lanes.length);
    const path = pts.map((q, j) => (j ? 'L' : 'M') + q[0].toFixed(3) + ' ' + q[1].toFixed(3)).join('') + 'Z';
    return { id: 'centre', route: null, offset: 0, times, step: 1, total: times[n], path, pts };
  }
  function lapDuration(rt: any, _lane?: number) {
    // any: a track runtime (SF.TrackRuntime) or { error }, told apart by rt.error (an error text could be empty, so a type cannot narrow on it)
    if (!rt || rt.error) return null;
    const seconds = rt.car ? rt.car.total : null; // (SlotForge Digital: the cars' route, whatever the car's slot)
    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
  }
  // where a car is at the fraction of its lap: on the cars' route (SlotForge Digital: a car's slot is not a lane)
  function pose(rt: SF.TrackRuntime, _lane: number, fraction: number) {
    return planPose(rt, rt.car, fraction);
  }
  // where a lane's route is at the fraction of its lap (the lane numbers of the Circuit design window)
  function lanePose(rt: SF.TrackRuntime, lane: number, fraction: number) {
    const id = rt.config.laneRoutes[lane];
    return planPose(
      rt,
      rt.plans.find(p => p.route.id === id),
      fraction
    );
  }
  function planPose(rt: SF.TrackRuntime, p: SF.TrackCarPlan | SF.TrackRoutePlan | undefined, fraction: number) {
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
    const k = lo + (target - a[lo]) / (a[hi] - a[lo] || 1);
    if (!p.route) {
      // (the centre line: its own points; the heading from the points around)
      const q = along(p.pts, k / (p.pts.length - 1)),
        b = along(p.pts, Math.max(0, k - 0.5) / (p.pts.length - 1)),
        c = along(p.pts, Math.min(p.pts.length - 1, k + 0.5) / (p.pts.length - 1)),
        heading = (Math.atan2(c[1] - b[1], c[0] - b[0]) * 180) / Math.PI;
      return { x: q[0], y: q[1], heading, curvature: 0, angle: heading };
    }
    const q = I.atTravel(p.route, k * p.step, p.offset, rt.doc.timing.direction);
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
    return placed(rt, pose(rt, lane, p), w, h, coloured);
  }
  function lanePoint(rt: SF.TrackRuntime, lane: number, p: number, w: number, h: number, coloured = false) {
    return placed(rt, lanePose(rt, lane, p), w, h, coloured);
  }
  function placed(rt: SF.TrackRuntime, q: ReturnType<typeof pose>, w: number, h: number, coloured: boolean) {
    if (!q) return null;
    const f = fit(rt, w, h, coloured);
    return { ...q, x: f.x + q.x * f.scale, y: f.y + q.y * f.scale };
  }
  // ---- the cars as dots (docs/previews/circuit-artwork-cars.html A): the roundel colour and the car's number ----
  const inkOn = (hex: string) => {
    const h = /^#[0-9a-f]{3}$/i.test(hex) ? hex.replace(/[0-9a-f]/gi, c => c + c) : hex;
    if (!/^#[0-9a-f]{6}$/i.test(h)) return '#ffffff';
    const lin = (i: number) => {
        const v = parseInt(h.slice(i, i + 2), 16) / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      },
      L = 0.2126 * lin(1) + 0.7152 * lin(3) + 0.0722 * lin(5);
    return (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? '#111418' : '#ffffff';
  };
  // a car as a dot: slot (car 1 = 0), its colour, the radius; from car 21 a light ring (as the roundel's stripes say the colour repeats)
  function dot(slot: number, color: string, r: number) {
    const c = /^#[0-9a-f]{3,6}$/i.test(String(color || '')) ? color : '#8a93a0';
    return `<circle r="${r}" fill="${esc(c)}" stroke="var(--bg)" stroke-width="2"/>${slot >= 20 ? `<circle r="${r - 2.5}" fill="none" stroke="#fff" stroke-width="1.5"/>` : ''}<text class="track-carnum" y="0.5" text-anchor="middle" dominant-baseline="central" fill="${inkOn(c)}" font-size="${Math.round(r * 1.2)}">${slot + 1}</text>`;
  }
  // cars that are close together are pushed a little to the side, so every number stays readable: in the order of their progress, a dot closer
  // than a dot to the one before goes to one side of the route, the next to the other side, further each time. dots: { x, y, angle (degrees), p }
  function spreadDots(dots: { x: number; y: number; angle: number; p: number }[], r: number) {
    const out = dots.map(d => ({ x: d.x, y: d.y })),
      order = dots.map((_, i) => i).sort((a, b) => dots[a].p - dots[b].p || a - b);
    let side = 0,
      last = -1;
    for (const i of order) {
      const d = dots[i];
      if (last >= 0 && Math.hypot(d.x - dots[last].x, d.y - dots[last].y) < r * 2.1)
        side = side >= 0 ? -(Math.abs(side) + 1) : Math.abs(side);
      else side = 0;
      last = i;
      if (!side) continue;
      const a = (d.angle * Math.PI) / 180;
      out[i] = { x: d.x - Math.sin(a) * side * r * 1.9, y: d.y + Math.cos(a) * side * r * 1.9 };
    }
    return out;
  }
  // lanes: the coloured lanes (every mapped lane: the colour of a car of that slot, else a quiet line); null: the artwork. Over both, the route
  // the cars are drawn on, dashed (SlotForge Digital: a reference line, not a car's lane)
  function drawing(rt: SF.TrackRuntime, w: number, h: number, lanes: { lane: number; color: string }[] | null | undefined) {
    const f = fit(rt, w, h, !!lanes),
      body = lanes
        ? rt.config.laneRoutes
            .map((id, lane) => {
              const p = rt.plans.find(p => p.route.id === id),
                s = lanes.find(x => x.lane === lane);
              return p
                ? `<path data-track-lane="${lane}" d="${p.path}" fill="none" stroke="${esc(s ? s.color : 'currentColor')}" stroke-opacity="${s ? '.65' : '.3'}" stroke-width="2" vector-effect="non-scaling-stroke"/>`
                : '';
            })
            .join('')
        : rt.picture.svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
    const ref = rt.car
      ? `<path data-track-ref="${esc(rt.car.id)}" d="${rt.car.path}" fill="none" stroke="currentColor" stroke-opacity=".6" stroke-width="1.5" stroke-dasharray="6 5" vector-effect="non-scaling-stroke"/>`
      : '';
    const lines = rt.plans
      .map(p => {
        const q = I.atTravel(p.route, 0, p.offset, rt.doc.timing.direction);
        return `<g transform="translate(${q.x} ${q.y}) rotate(${q.heading})"><path d="M0 -18V18" stroke="#fff" stroke-width="6"/><path d="M0 -18V18" stroke="#15191d" stroke-width="6" stroke-dasharray="6 6"/></g>`;
      })
      .join('');
    return `<g transform="translate(${f.x} ${f.y}) scale(${f.scale})">${body}${ref}${lines}</g>`;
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
    lanePose,
    point,
    lanePoint,
    centreLine,
    spreadDots,
    dot,
    carRouteOf,
    drawing,
    thumbnail,
    importIssues,
    esc
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.TrackDesign = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
