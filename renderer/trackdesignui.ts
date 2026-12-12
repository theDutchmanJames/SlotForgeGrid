// Database editor for a track's design, independent of its records and measured lengths.
(function (root: any) {
  // any: globalThis, with the page's libraries on it (TrackDesign, SlotForgeIntegration: untyped)
  const D = root.TrackDesign,
    I = root.SlotForgeIntegration,
    E = D.esc;
  async function open(api: SF.Api, initial: any, onSaved: (() => unknown) | null | undefined) {
    // any: the track to save to, its trackDesign read as stored
    const tracks = await api.list('tracks'),
      dialog = document.createElement('dialog');
    dialog.className = 'track-design-dialog';
    document.body.append(dialog);
    let target = initial || null,
      doc: any = null, // any: imported file (a track design, TrackDesign.normalize)
      mapping: string[] = [],
      confirmed = false,
      png = '',
      busy = false,
      previewRun = 0,
      reading = false,
      fileRun = 0;
    const readControls = new Map();
    function lockRead() {
      dialog.setAttribute('aria-busy', 'true');
      const status = dialog.querySelector('[data-file-status]');
      if (status) status.textContent = 'Loading track file…';
      for (const el of dialog.querySelectorAll('button,input,select')) {
        if (!readControls.has(el)) readControls.set(el, el.disabled);
        el.disabled = true;
      }
    }
    function unlockRead() {
      dialog.removeAttribute('aria-busy');
      const status = dialog.querySelector('[data-file-status]');
      if (status) status.textContent = '';
      for (const [el, disabled] of readControls) if (el.isConnected) el.disabled = disabled;
      readControls.clear();
    }
    let choices = { name: !target, lanes: !target, lengths: !target, picture: !target };
    const error = (text: string) => {
      const el = dialog.querySelector('[data-design-error]');
      if (el) {
        el.textContent = text;
        el.scrollIntoView({ block: 'nearest' });
      }
    };
    const count = () => (choices.lanes ? doc?.track.laneCount || doc?.track.slotCountsInDrawing[0] || 1 : Number(target?.lanes || 2));
    function setMapping(previous: unknown) {
      const restored = D.restoreMapping(doc, previous, count());
      mapping = restored.laneRoutes;
      confirmed = restored.confirmed;
    }
    async function loadRaw(raw: unknown) {
      if (busy) return;
      doc = D.normalize(raw);
      setMapping(target?.trackDesign);
      png = '';
      render();
      await paint();
    }
    function change() {
      confirmed = false;
      dialog.querySelector('[data-confirm]').checked = false;
      paint();
    }
    async function paint() {
      const seq = ++previewRun,
        box = dialog.querySelector('[data-preview]');
      if (!doc) return;
      dialog.querySelector('.td-warnings').innerHTML = D.importIssues(doc)
        .map((w: { message: string }) => `<li>${E(w.message)}</li>`)
        .join('');
      try {
        const p = await D.thumbnail(doc);
        if (seq !== previewRun || !dialog.isConnected) return;
        png = p;
        const ready = D.configure(doc, mapping, true),
          rt = D.runtime(ready, mapping.length);
        if (rt?.error) throw Error(rt.error);
        sensorGuidance();
        const colors = ['#35a8cf', '#80b354', '#e7bb31', '#ae8ce6', '#e47766', '#5fcac3', '#e885b9', '#a9b8cb'];
        box.innerHTML = `<svg viewBox="0 0 720 400" role="img" aria-label="Track design with lane numbers and direction arrows">${D.drawing(rt, 720, 400)}${mapping
          .map((_, i) => {
            const q = D.point(rt, i, 0.04, 720, 400);
            return `<g transform="translate(${q.x} ${q.y})"><path d="M-14 -7L0 0L-14 7" transform="rotate(${q.angle})" fill="none" stroke="${colors[i]}" stroke-width="4"/><circle r="10" fill="${colors[i]}"/><text y="4" text-anchor="middle" fill="#101820" font-size="12" font-weight="bold">${i + 1}</text></g>`;
          })
          .join('')}</svg>`;
      } catch (e: unknown) {
        if (seq !== previewRun || !dialog.isConnected) return;
        box.innerHTML = png
          ? `<img src="${png}" alt="Imported track design"><p class="muted">${E((e as Error).message)}</p>`
          : `<p class="muted">${E((e as Error).message)}</p>`;
      }
    }
    function sensorGuidance() {
      if (!doc) return;
      const piece = doc.pieces.find((p: { id: string }) => p.id === dialog.querySelector('[data-line]')?.value);
      const freeform = doc.definitions.find((d: { id: string }) => d.id === piece?.definitionId)?.parameters.type === 'freeform';
      dialog.querySelector('[data-position-label]').textContent = freeform
        ? 'Sensor position around the circuit (%)'
        : 'Sensor position along the section (%)';
      dialog.querySelector('[data-sensor-help]').textContent = freeform
        ? 'This FreeForm drawing is one complete circuit. The percentage follows its reference lane from the first drawing anchor, not each lane’s total length. Use the preview arrows to check the sensor location and direction.'
        : 'The percentage follows the section’s reference path from its local start to end. On flowing curves or squeezes, every lane meets the same cross-section. Use the preview arrows to check the sensor location and direction.';
    }
    function render() {
      const lanes = doc?.track.lanes || [],
        defs = new Map<any, any>((doc?.definitions || []).map((d: any) => [d.id, d])); // any: imported file (a definition's id); any: imported file (a definition of the design); any: the same definition
      const roads = (doc?.pieces || []).filter(
        (p: { definitionId: string }) =>
          !['reference', 'straight-border', 'curve-border'].includes(defs.get(p.definitionId)?.parameters.type)
      );
      const options = (a: (string | number)[][], value: unknown) =>
        a
          .map(
            ([id, label]: (string | number)[]) =>
              `<option value="${E(id)}"${String(id) === String(value) ? ' selected' : ''}>${E(label)}</option>`
          )
          .join('');
      const check = (key: string, label: string) =>
        `<label class="td-check"><input type="checkbox" data-copy="${key}"${(choices as Record<string, boolean>)[key] ? ' checked' : ''}${!target && ['name', 'lanes'].includes(key) ? ' disabled' : ''}>${label}</label>`;
      dialog.innerHTML = `<form class="td-form"><h3>Circuit design</h3><p class="muted td-lead">Import a SlotForge Circuit or older Track Builder drawing, confirm your timing lanes, then use it in Live Track charts. Positions are estimates between sensor crossings: the profile changes the animation, never measured laps or race rules.</p><div class="formgrid grouped td-body">
      <details class="fgroup" id="td-import" open><summary><strong>Import & destination</strong> <span class="muted">The Circuit file, and the track it is saved to</span></summary><div class="td-fields"><label class="field td-file"><span>Circuit file</span><span class="td-drop"><span class="td-drop-i" aria-hidden="true">${typeof Icons !== 'undefined' ? Icons.svg('pin', { size: 20, stroke: 1.8 }) : ''}</span><span class="td-drop-t"><b>${doc ? 'Choose another Circuit file' : 'Choose a Circuit file, or drop it here'}</b><small>A .slotforge.json export, up to 5 MiB. No separate picture is needed.</small></span><span class="btn td-drop-b" aria-hidden="true">Browse…</span><input type="file" accept=".json,.slotforge.json" data-file></span></label><p class="muted" data-file-status role="status"></p><label class="field">Save design to<select data-target>${options([['', 'Create a new track'], ...tracks.map((t: SF.Track) => [t.id, t.name || 'Unnamed track'])], target?.id || '')}</select></label>${target ? `<p>Updating <strong>${E(target.name)}</strong>. Its identity and race records stay linked.</p>` : ''}${
        doc
          ? `<h3>${E(doc.title)}</h3><p>${lanes.length} closed routes · ${doc.pieces.length} ${doc.pieces.length === 1 ? 'section' : 'sections'} · ${(doc.definitions || []).filter((d: { parameters: { type: string } }) => d.parameters.type === 'reference').length} reference definitions</p><div class="td-preview" data-preview></div><ul class="td-warnings">${D.importIssues(
              doc
            )
              .map((w: { message: string }) => `<li>${E(w.message)}</li>`)
              .join('')}</ul>`
          : '<p class="muted">Choose an export to see the track and its nominal lane lengths.</p>'
      }</div></details>
      <details class="fgroup" id="td-mapping" open><summary><strong>Lanes & timing line</strong> <span class="muted">Which route is which lane, and where the lap sensor is</span></summary><div class="td-fields">${
        doc
          ? `${check('lanes', 'Use the design’s lane count')}<div class="td-lanes">${mapping.map((id, i) => `<label class="field">Timing lane ${i + 1}<select data-lane="${i}">${options([['', 'Not mapped'], ...lanes.map((l: { id: string; label: string; lengthMm: number }) => [l.id, `${l.label} · ${(l.lengthMm / 1000).toFixed(3)} m nominal`])], id)}</select></label>`).join('')}</div><div class="formgrid"><label class="field">Track section containing the lap sensor<select data-line>${options([['', 'Choose a track section'], ...roads.map((p: { id: string; definitionId: string }) => [p.id, `${defs.get(p.definitionId).name} · ${p.id}`])], doc.timing.startFinish?.pieceId || '')}</select></label><label class="field"><span data-position-label>Sensor position along the section (%)</span><input type="number" data-fraction min="0" max="100" step="any" value="${(doc.timing.startFinish?.fraction ?? 0.5) * 100}"></label><label class="field">Travel direction<select data-direction>${options(
              [
                [1, 'Forward along the route'],
                [-1, 'Reverse along the route']
              ],
              doc.timing.direction
            )}</select></label></div><p class="muted"><span data-sensor-help></span> A changed circuit requires confirmation again.</p><label class="td-check"><input type="checkbox" data-confirm${confirmed ? ' checked' : ''}>I have checked every lane, direction and the sensor position</label>`
          : 'Import a design first.'
      }</div></details>
      <details class="fgroup" id="td-profile"><summary><strong>Animation profile</strong> <span class="muted">How the cars move on a Live Track chart</span></summary><div class="td-fields"><p class="muted">Inherited from SlotForge Circuit. Straight speed, braking and cornering shape the movement within each estimated lap. In Chart Editor, choose “Imported tuning profile” under “Estimate lap progress using” to use its calculated lap duration too. Other benchmarks scale this movement to the selected lap time. These estimates never count laps; only sensor crossings do.</p>${
        doc
          ? `<div class="td-lanes">${[
              ['speed', 'Straight speed (mm/s)', 200, 3000, 10],
              ['acceleration', 'Acceleration (mm/s²)', 100, 4000, 10],
              ['brake', 'Braking (mm/s²)', 100, 5000, 10],
              ['corner', 'Corner speed factor', 0.2, 0.95, 0.01],
              ['drift', 'Visual body drift (degrees)', 0, 30, 1]
            ]
              .map(
                ([key, label, min, max, _step]) =>
                  `<label class="field">${label}<input type="number" data-profile="${key}" min="${min}" max="${max}" step="any" value="${doc.profile[key]}"></label>`
              )
              .join('')}</div>`
          : ''
      }</div></details>
      <details class="fgroup" id="td-apply" open><summary><strong>Save to database</strong> <span class="muted">What the design changes on the track</span></summary><div class="td-fields">${check('name', 'Use the design’s track name')}${check('lengths', 'Use the design’s nominal length (the mean of the mapped routes)')}${check('picture', 'Use the generated transparent PNG as the track picture')}<p class="muted">The existing length and picture stay unchanged unless selected. The nominal length is calculated from the 2D route paths, not a verified physical measurement. Your track’s lap limits, target time and race records remain unchanged.</p><p class="muted">Next: Customization → Chart Editor → Live Track → Appearance. Choose Coloured Lanes or Circuit Artwork; both follow this imported layout. Select this track in your Race Setup. Changes apply to the next race.</p></div></details></div>
      <p class="td-message error" data-design-error role="alert"></p>
      <div class="row td-foot"><button type="button" class="btn primary" data-save${!doc ? ' disabled' : ''}>${target ? 'Save track design' : 'Create track'}</button><button type="button" class="btn" data-close>Close</button>${target?.trackDesign ? '<button type="button" class="btn danger" data-remove>Remove linked design</button>' : ''}</div></form>`;
      dialog.querySelector('[data-close]').onclick = () => dialog.close();
      dialog.querySelectorAll('[data-section]').forEach(
        // (2.4.0: no side menu any more; kept for a page that still has these buttons)
        b =>
          (b.onclick = () => {
            const el = dialog.querySelector('#td-' + b.dataset.section);
            if (el.tagName === 'DETAILS') el.open = true;
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          })
      );
      dialog.querySelector('[data-file]').onchange = async (e: SF.DomEventOn<HTMLInputElement>) => {
        if (busy || reading) return;
        const file = e.target.files![0];
        if (!file) return;
        const seq = ++fileRun;
        reading = true;
        lockRead();
        try {
          if (file.size > D.MAX_BYTES) throw Error('The file exceeds 5 MiB.');
          const raw = await file.text();
          if (seq !== fileRun || !dialog.isConnected) return;
          await loadRaw(raw);
        } catch (e: unknown) {
          if (seq === fileRun && dialog.isConnected) {
            dialog.querySelector('[data-file]').value = '';
            error((e as Error).message + (doc ? ' The previous design is unchanged.' : ''));
          }
        } finally {
          reading = false;
          unlockRead();
        }
      };
      dialog.querySelector('[data-target]').onchange = (e: SF.DomEventOn<HTMLSelectElement>) => {
        if (busy || reading) return;
        target = tracks.find((t: SF.Track) => t.id === e.target.value) || null;
        choices = { name: !target, lanes: !target, lengths: !target, picture: !target };
        if (doc) setMapping(target?.trackDesign);
        render();
        paint();
      };
      dialog.querySelectorAll('[data-copy]').forEach(
        el =>
          (el.onchange = () => {
            (choices as Record<string, boolean>)[el.dataset.copy] = el.checked;
            if (el.dataset.copy === 'lanes' && doc) {
              setMapping(null);
              render();
              paint();
            }
          })
      );
      dialog.querySelectorAll('[data-lane]').forEach(
        el =>
          (el.onchange = () => {
            mapping[Number(el.dataset.lane)] = el.value;
            change();
          })
      );
      sensorGuidance();
      const lineChange = () => {
        const pieceId = dialog.querySelector('[data-line]').value,
          fraction = Number(dialog.querySelector('[data-fraction]').value) / 100;
        if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) {
          error('Sensor position must be between 0% and 100%.');
          return;
        }
        doc = I.prepare(
          doc,
          {
            ...I.readState(doc),
            startFinish: pieceId ? { pieceId, fraction } : null,
            direction: Number(dialog.querySelector('[data-direction]').value)
          },
          false
        );
        sensorGuidance();
        change();
      };
      for (const sel of ['[data-line]', '[data-fraction]', '[data-direction]'])
        if (dialog.querySelector(sel)) dialog.querySelector(sel).onchange = lineChange;
      dialog.querySelectorAll('[data-profile]').forEach(
        el =>
          (el.onchange = () => {
            if (!el.checkValidity()) {
              error('Use a profile value within the shown limits.');
              return;
            }
            doc = I.prepare({ ...doc, profile: { ...doc.profile, [el.dataset.profile]: Number(el.value) } }, undefined, false);
            paint();
          })
      );
      if (dialog.querySelector('[data-confirm]'))
        dialog.querySelector('[data-confirm]').onchange = (e: SF.DomEventOn<HTMLInputElement>) => {
          confirmed = e.target.checked;
        };
      dialog.querySelector('[data-save]').onclick = async () => {
        if (busy || reading) return;
        const controls = [...dialog.querySelectorAll('button,input,select')],
          disabled = controls.map(el => el.disabled);
        try {
          if (![...dialog.querySelectorAll('input[type=number]')].every(el => el.reportValidity()))
            throw Error('Check the highlighted values.');
          // Freeze the intended document, destination and copy choices across asynchronous I/O.
          const saved = D.configure(doc, mapping, confirmed),
            targetId = target?.id,
            copy = { ...choices };
          busy = true;
          controls.forEach(el => (el.disabled = true));
          const fresh = targetId ? (await api.list('tracks')).find((t: SF.Track) => t.id === targetId) : null;
          if (targetId && !fresh) throw Error('The destination track was removed. Choose another destination.');
          const patch = D.patch(fresh, saved, { ...copy, png: copy.picture ? await D.thumbnail(saved.document) : '' });
          if (targetId) await api.update('tracks', targetId, patch);
          else await api.add('tracks', patch);
          dialog.close();
          await onSaved?.();
        } catch (e: unknown) {
          error((e as Error).message);
        } finally {
          busy = false;
          controls.forEach((el, i) => {
            if (el.isConnected) el.disabled = disabled[i];
          });
        }
      };
      if (dialog.querySelector('[data-remove]'))
        dialog.querySelector('[data-remove]').onclick = async () => {
          if (busy || reading) return;
          try {
            await api.update('tracks', target.id, { trackDesign: null });
            dialog.close();
            await onSaved?.();
          } catch (e: unknown) {
            error((e as Error).message);
          }
        };
      if (reading) lockRead();
    }
    dialog.oncancel = e => {
      if (busy) e.preventDefault();
    };
    dialog.onclose = () => {
      ++previewRun;
      ++fileRun;
      dialog.remove();
    };
    render();
    dialog.showModal();
    if (target?.trackDesign)
      try {
        await loadRaw(target.trackDesign.document);
      } catch (e: unknown) {
        error((e as Error).message);
      }
    return { dialog, loadRaw };
  }
  root.TrackDesignUI = { open };
})(globalThis);
