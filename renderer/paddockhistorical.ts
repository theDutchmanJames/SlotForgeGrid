const PaddockHistorical = (() => {
  // Paddock.exclusive rejects this exact message BEFORE admitting any work.
  // Never repeat an uncertain write, network failure, or changed identity here.
  async function requestWhenReady<T>(
    request: () => T | Promise<T>,
    active = () => true,
    wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
  ) {
    for (let attempt = 0; ; attempt++) {
      if (!active()) throw Error('Historical Review closed.');
      try {
        return await request();
      } catch (error: unknown) {
        if (!String((error as Error)?.message).endsWith('Wait for the current Paddock operation.') || attempt === 5) throw error;
        await wait(250 * (attempt + 1));
      }
    }
  }
  const esc = (x?: string | null) =>
    String(x ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const missingLabel = {
    'crossing-times': 'lap crossing timestamps',
    'driver-boundaries': 'driver change times',
    classification: 'final classification and awards',
    'record-eligibility': 'record eligibility',
    'race-date': 'race start and finish times',
    configuration: 'captured car configurations',
    'lane-lengths': 'recorded lane lengths'
  };
  const label = {
    queued: 'Waiting to submit — not accepted',
    pending: 'Pending review — not accepted',
    approved: 'Approved in Paddock — original acceptance confirmed',
    rejected: 'Rejected — not accepted',
    cancelled: 'Cancelled — not accepted',
    conflict: 'Conflict — no history replaced'
  };
  const notice =
    'Received is not accepted. Only an approved decision from Paddock Review confirms acceptance. Pending imports do not add laps, mileage, wins or records to the collection. Your original Grid results remain unchanged.';
  // (2.4.0, SlotForgeRestyle.md "Review Sheet") the race as a head, the notice as a callout, the drivers with a tag each, what is missing as chips, the fine print folded away
  const tone = (s: string) =>
    s === 'approved' ? 'good' : s === 'rejected' || s === 'conflict' ? 'bad' : s === 'cancelled' ? 'off' : 'wait';
  function previewHtml(p: any) {
    // any: wire data (Paddock's preview of an older race)
    const who = (v: any) =>
      // any: wire data (a driver of that preview)
      v.kind === 'virtual'
        ? '<span class="hr-tag off">Virtual</span>'
        : v.carId
          ? `<span class="hr-tag good">Recorded collection car: ${esc(v.carId)}</span>`
          : '<span class="hr-tag warn">No recorded collection identity — not linked automatically</span>';
    return `<div class="hr-race"><span class="hr-k">Older race</span><h3>${esc(p.name)}</h3><p>${esc(p.track)} · ${p.laps} saved ${p.laps === 1 ? 'lap' : 'laps'}</p><p class="hr-dest"><strong>Review destination:</strong> ${esc(p.collectionName || p.databaseId)}</p></div><p class="hr-notice">${notice}</p>${p.approvalEnabled === true ? '' : '<p class="muted hr-note">Historical approval is not available on this connection yet. Evidence can still be submitted for review.</p>'}<h4 class="hr-k">Drivers in the evidence</h4><ul class="hr-people">${p.participants
      .map((v: any) => `<li><b>${esc(v.name)}</b><span class="hr-laps">${v.laps} ${v.laps === 1 ? 'lap' : 'laps'}</span>${who(v)}</li>`) // any: wire data (a driver of that preview)
      .join(
        ''
      )}</ul><p class="hr-missing"><strong>Missing or not mapped:</strong> ${p.missing.map((k: string) => `<span class="hr-tag off">${esc((missingLabel as Record<string, string>)[k] || k)}</span>`).join(' ')}</p><details class="hr-fine"><summary>What is sent, and the limits</summary><p class="muted">Saved overall/class results and identifiable heat/final results accompany the lap evidence. Championship awards without saved values and virtual replay summaries stay in Grid’s original evidence. Unknown values stay unknown. No current car configuration or track length is substituted. One session per submission, up to 50,000 laps and 8 MiB. Large transfers resume after interruptions when Paddock supports them; delivery still only means awaiting review.</p></details><button class="btn primary" data-historical-submit>Submit evidence for review</button>`;
  }
  function rowHtml(r: any, controls = true) {
    // any: wire data (a submission as Paddock reports it)
    return `<article class="card hr-row"><div class="hr-rhead"><h4>${esc(r.name)}</h4>${r.state === 'blocked' ? '<span class="hr-pill bad"><strong>Needs attention — automatic retry stopped</strong></span>' : r.cancelRequested && r.state !== 'complete' ? '<span class="hr-pill wait">Cancellation requested — awaiting confirmation</span>' : ''}</div>${r.items.map((i: { sessionId: string; status: string; message?: string }) => `<p class="hr-item">${r.items.length > 1 ? '<span class="hr-sess">Session ' + esc(i.sessionId) + '</span>' : ''}<span class="hr-pill ${tone(i.status)}"><strong>${esc((label as Record<string, string>)[i.status] || 'Unsupported decision — needs review')}</strong></span>${i.message ? ' · ' + esc(i.message) : ''}${i.status === 'approved' ? '<br><small>Accepted at revision 1. This receipt does not confirm the current state: check Collection race history for later corrections or withdrawal.</small>' : ''}</p>`).join('')}<p class="muted hr-ids">${esc(r.databaseId)} · ${esc(r.sessionId)}${r.checkedAt ? ' · Checked ' + esc(new Date(r.checkedAt).toLocaleString()) : ''}</p>${r.error ? `<p role="alert">${esc(r.error)}</p>` : ''}${r.state === 'blocked' ? '<p>Original evidence and request identity are retained. Compare this submission in Paddock Review before any manual reconciliation; Grid will not redirect or recreate it after a restore.</p>' : r.state === 'complete' || !controls ? '' : `<div class="row"><button class="btn" data-review-refresh="${esc(r.id)}">Check status / retry</button><button class="btn" data-review-cancel="${esc(r.id)}" ${r.cancelRequested ? 'disabled' : ''}>Cancel pending submission</button></div>`}</article>`;
  }
  async function mount(root: HTMLElement, api: SF.Api) {
    let page = 0;
    async function load() {
      if (!root.isConnected) return;
      try {
        const rows = await api.paddockHistoricalReview!({ action: 'list' });
        if (!root.isConnected) return;
        page = Math.min(page, Math.max(0, Math.ceil(rows.length / 10) - 1));
        const wasOpen = root.querySelector('details')?.open;
        root.innerHTML = `<details class="card" ${wasOpen ? 'open' : ''}><summary>Historical Review · ${rows.length} retained ${rows.length === 1 ? 'submission' : 'submissions'}</summary><p>${notice}</p><p>To submit an older race, open its local session below and choose <strong>Historical Review…</strong>. Nothing is submitted automatically. Review decisions belong to Paddock → Review → Historical imports. Grid cannot approve evidence.</p><div role="status" data-review-message></div>${rows
          .slice(page * 10, page * 10 + 10)
          .map((r: any) => rowHtml(r)) // any: wire data (a submission as Paddock reports it)
          .join(
            ''
          )}${rows.length > 10 ? `<div class="row"><button class="btn" data-review-page="-1" ${page ? '' : 'disabled'}>Previous</button><span>Page ${page + 1}</span><button class="btn" data-review-page="1" ${(page + 1) * 10 < rows.length ? '' : 'disabled'}>Next</button></div>` : ''}<button class="btn" data-review-reload>Refresh saved statuses</button></details>`;
      } catch (e: unknown) {
        root.textContent = 'Historical Review could not be loaded: ' + (e as Error).message;
      }
    }
    root.onclick = async (e: MouseEvent) => {
      const b = (e.target as Element).closest('button');
      if (!b) return;
      if (b.hasAttribute('data-review-reload')) return load();
      if (b.hasAttribute('data-review-page')) {
        page += Number(b.dataset.reviewPage);
        return load();
      }
      const id = b.dataset.reviewRefresh || b.dataset.reviewCancel;
      if (!id) return;
      b.disabled = true;
      try {
        await requestWhenReady(
          () => api.paddockHistoricalReview!({ action: b.dataset.reviewCancel ? 'cancel' : 'refresh', id }),
          () => root.isConnected
        );
        await load();
      } catch (error: unknown) {
        if (root.isConnected) {
          root.querySelector('[data-review-message]').textContent = (error as Error).message;
          b.disabled = false;
        }
      }
    };
    root.addEventListener('historical-changed', () => void load());
    await load();
  }
  async function open(api: SF.Api, sessionId: string) {
    const dialog = document.createElement('dialog');
    dialog.className = 'paddock-dialog historical-dialog';
    dialog.innerHTML =
      '<header class="hr-head"><span class="hr-k">Paddock · Historical Review</span><h2>Submit older race evidence</h2></header><div data-historical-preview role="status">Checking saved evidence and host support…</div><div data-historical-message role="status"></div><div class="row hr-foot"><button class="btn" data-historical-close>Close</button></div>';
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    dialog.querySelector('[data-historical-close]').onclick = () => dialog.close();
    dialog.showModal();
    async function loadPreview() {
      dialog.querySelector('[data-historical-preview]').textContent = 'Checking saved evidence and host support…';
      try {
        const p = await requestWhenReady(
          () => api.paddockHistoricalReview!({ action: 'preview', sessionId }),
          () => dialog.isConnected
        );
        if (!dialog.isConnected) return;
        dialog.querySelector('[data-historical-preview]').innerHTML = previewHtml(p);
        const go = dialog.querySelector('[data-historical-preview] [data-historical-submit]'),
          foot = dialog.querySelector('.hr-foot');
        dialog.querySelectorAll('.hr-foot [data-historical-submit]').forEach(x => x.remove());
        if (go && foot) foot.append(go);
        dialog.querySelector('[data-historical-submit]').onclick = async (e: SF.DomEventOn<HTMLButtonElement>) => {
          e.target.disabled = true;
          dialog.querySelector('[data-historical-message]').textContent = 'Submitting saved evidence…';
          try {
            const row = await requestWhenReady(
              () =>
                api.paddockHistoricalReview!({
                  action: 'submit',
                  sessionId,
                  originHash: p.originHash,
                  databaseId: p.databaseId,
                  recoveryId: p.recoveryId
                }),
              () => dialog.isConnected
            );
            if (dialog.isConnected) {
              dialog.querySelector('[data-historical-message]').textContent = '';
              dialog.querySelector('[data-historical-preview]').innerHTML = `<p class="hr-notice">${notice}</p>` + rowHtml(row, false);
              e.target.remove();
            }
            document.querySelector('[data-historical-review]')?.dispatchEvent(new Event('historical-changed'));
          } catch (error: unknown) {
            if (dialog.isConnected) {
              dialog.querySelector('[data-historical-message]').textContent = (error as Error).message;
              e.target.disabled = false;
            }
          }
        };
      } catch (e: unknown) {
        if (dialog.isConnected) {
          const box = dialog.querySelector('[data-historical-preview]');
          box.textContent = (e as Error).message;
          const retry = document.createElement('button');
          retry.className = 'btn';
          retry.dataset.historicalRetry = '';
          retry.textContent = 'Retry preview';
          retry.onclick = loadPreview;
          box.append(document.createElement('br'), retry);
        }
      }
    }
    await loadPreview();
  }
  return { mount, open, previewHtml, rowHtml, notice, requestWhenReady };
})();
if (typeof module !== 'undefined') module.exports = PaddockHistorical;
