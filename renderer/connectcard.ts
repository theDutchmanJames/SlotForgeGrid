// SlotForge Grid: the parts of a Connect card that the Carrera Control Unit (carreraui.ts, docs/previews/carrera-connect-and-join.html 1A)
// and the oXigen dongle (oxigenui.ts, docs/previews/oxigen-guide-connect.html 1A, 2A) share: the state line (connected, looking, not
// available) and the nothing-found box (a checklist, Try again, Choose it myself), and the repaint of every card on screen when its state
// changes. Each device keeps its own words and its own data attribute for the clicks (data-cu-c, data-ox-c).
// Pure apart from repaint(): tests/oxigenconnect.test.ts, tests/carreraconnect.test.ts.
const ConnectCardLib = (function (root: any) {
  // any: the page's window or Node's globalThis
  const esc = (v: unknown) =>
    String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
  /** the state of a card. connected / looking: HTML (the device escapes what it puts in); the rest is text */
  type State = {
    attr: string; // (the data attribute of the card's buttons: 'cu-c' gives data-cu-c="connect")
    on: boolean;
    busy: boolean;
    connected: string;
    looking: string;
    none?: { title: string; error?: string; checklist: string[] } | null;
    canTry: boolean; // (Try again: the device can be looked for here)
    canChoose: boolean; // (Choose it myself: the window can list the ports)
    unavailable?: string; // (said when the device cannot be looked for here at all)
  };
  /** the state line or the nothing-found box ('' when there is nothing to say) */
  function status(s: State) {
    if (s.on) return `<p class="cu-cstate ok" role="status"><i aria-hidden="true"></i>${s.connected}</p>`;
    if (s.busy) return `<p class="cu-cstate looking" role="status"><i aria-hidden="true"></i>${s.looking}</p>`;
    if (s.none)
      return `<div class="cu-none" role="alert"><b>${esc(s.none.title)}</b>${s.none.error ? `<p class="muted">${esc(s.none.error)}</p>` : ''}<ul>${s.none.checklist.map(t => `<li>${esc(t)}</li>`).join('')}</ul><div class="row"><button type="button" class="btn primary" data-${s.attr}="connect"${s.canTry ? '' : ' disabled'}>Try again</button><button type="button" class="btn" data-${s.attr}="myself"${s.canChoose ? '' : ' disabled'}>Choose it myself (the list of ports)</button></div></div>`;
    return s.unavailable ? `<p class="cu-cstate" role="status">${esc(s.unavailable)}</p>` : '';
  }
  /** every card on screen (selector) drawn again when its HTML changed; bind(el) gives the new one its clicks */
  function repaint(selector: string, htmlOf: (el: HTMLElement) => string, bind: (el: HTMLElement) => void) {
    if (typeof document === 'undefined') return;
    document.querySelectorAll<HTMLElement>(selector).forEach(el => {
      const t = document.createElement('template');
      t.innerHTML = htmlOf(el);
      const next = t.content.firstElementChild as HTMLElement | null;
      if (next && el.outerHTML !== next.outerHTML) {
        el.replaceWith(next);
        bind(next);
      }
    });
  }
  /** Web Serial in this window (the desktop app) */
  const canSerial = () => typeof navigator !== 'undefined' && !!(navigator as any).serial; // any: Web Serial is not in the DOM types yet
  const api = { esc, status, repaint, canSerial };
  root.ConnectCard = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ConnectCard: typeof ConnectCardLib;
