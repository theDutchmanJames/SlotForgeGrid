// The app's own dialogs, in place of the browser's confirm() and alert(): they look like the app, do not stop the window,
// name their buttons, and put the focus on Cancel for an action that cannot be undone.
//   if (!(await Dialog.confirm('Delete this driver?', { ok: 'Delete', danger: true }))) return;
//   await Dialog.alert('Connect the DS box first.');
// A message is plain text; a blank line starts a new paragraph. One dialog at a time: a second one waits for the first.
// Without a real page (node tests with a stand-in document) the browser's confirm()/alert() are used, so a test's stand-ins still answer.
const DialogLib = (function (root: any) {
  // any: the page's global object (window, or globalThis in Node): its own confirm and alert are used when there is no page to draw on
  let queue: Promise<unknown> = Promise.resolve();
  const real = () =>
    typeof document !== 'undefined' &&
    typeof root.HTMLDialogElement === 'function' &&
    typeof root.HTMLDialogElement.prototype.showModal === 'function' &&
    !!document.body;
  function paragraphs(text: string | null | undefined) {
    const box = document.createDocumentFragment();
    String(text ?? '')
      .split(/\n\s*\n/)
      .forEach(part => {
        const p = document.createElement('p');
        part.split('\n').forEach((line, i) => {
          if (i) p.appendChild(document.createElement('br'));
          p.appendChild(document.createTextNode(line));
        });
        box.appendChild(p);
      });
    return box;
  }
  // kind: 'confirm' (two buttons, resolves true/false) or 'alert' (one button, resolves undefined)
  function show(kind: string, message: string, o: SF.DialogOptions = {}) {
    if (!real()) {
      // (no page to draw on: the browser's own, or a test's stand-in)
      if (kind === 'confirm') return Promise.resolve(typeof root.confirm === 'function' ? !!root.confirm(message) : true);
      if (typeof root.alert === 'function') root.alert(message);
      return Promise.resolve();
    }
    const run = () =>
      new Promise(resolve => {
        const d = document.createElement('dialog');
        d.className = 'appdlg appdlg-' + kind + (o.danger ? ' appdlg-danger' : ''); // (Flag Dialog, 2.4.0: the kind picks the badge in front of the title)
        d.setAttribute('aria-labelledby', 'appdlg-title');
        const title = document.createElement('h3');
        title.id = 'appdlg-title';
        title.textContent = o.title || (kind === 'confirm' ? (o.danger ? 'Are you sure?' : 'Please confirm') : 'SlotForge Grid');
        const body = document.createElement('div');
        body.className = 'appdlg-body';
        body.appendChild(paragraphs(message));
        const row = document.createElement('div');
        row.className = 'row appdlg-buttons';
        const okBtn = document.createElement('button');
        okBtn.type = 'button';
        okBtn.className = 'btn ' + (o.danger ? 'danger' : 'primary');
        okBtn.textContent = o.ok || 'OK';
        let cancelBtn = null;
        if (kind === 'confirm') {
          cancelBtn = document.createElement('button');
          cancelBtn.type = 'button';
          cancelBtn.className = 'btn';
          cancelBtn.textContent = o.cancel || 'Cancel';
          row.append(cancelBtn, okBtn);
        } else row.append(okBtn);
        d.append(title, body, row);
        const before = document.activeElement as HTMLElement | null;
        let done = false;
        const finish = (answer: boolean) => {
          if (done) return;
          done = true;
          d.close();
          d.remove();
          if (before && before.isConnected && typeof before.focus === 'function') before.focus();
          resolve(kind === 'confirm' ? answer : undefined);
        };
        okBtn.onclick = () => finish(true);
        if (cancelBtn) cancelBtn.onclick = () => finish(false);
        d.addEventListener('cancel', ev => {
          ev.preventDefault(); // Escape: the same as Cancel (or OK for a message)
          finish(false);
        });
        document.body.appendChild(d);
        d.showModal();
        (o.danger && cancelBtn ? cancelBtn : okBtn).focus();
      });
    const next = queue.then(run, run);
    queue = next.catch(() => {});
    return next;
  }
  // (2.5.2) a question with a few answers as Choice Rows (o.choices: [{ value, label, note, ok }], the first is picked to begin with); the value of the
  // one picked, or null for Cancel. Without a page to draw on: the browser's own yes/no for the first answer.
  function choose(message: string, o: SF.DialogChooseOptions = {}) {
    const list = Array.isArray(o.choices) ? o.choices.filter((c: SF.DialogChoice) => c && c.label) : [];
    if (!list.length) return Promise.resolve(null);
    if (!real())
      return Promise.resolve(typeof root.confirm === 'function' && !root.confirm(message + ' ' + list[0].label) ? null : list[0].value);
    const run = () =>
      new Promise(resolve => {
        const d = document.createElement('dialog');
        d.className = 'appdlg appdlg-confirm appdlg-choose' + (o.danger ? ' appdlg-danger' : '');
        d.setAttribute('aria-labelledby', 'appdlg-title');
        const title = document.createElement('h3');
        title.id = 'appdlg-title';
        title.textContent = o.title || 'Please choose';
        const body = document.createElement('div');
        body.className = 'appdlg-body';
        if (message) body.appendChild(paragraphs(message));
        const rows = document.createElement('div');
        rows.className = 'appdlg-choices';
        rows.setAttribute('role', 'radiogroup');
        let picked = 0;
        const okBtn = document.createElement('button');
        okBtn.type = 'button';
        okBtn.className = 'btn ' + (o.danger ? 'danger' : 'primary');
        const buttons = list.map((c: SF.DialogChoice, i: number) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'appdlg-choice';
          b.setAttribute('role', 'radio');
          b.dataset.value = String(c.value);
          const t = document.createElement('b');
          t.textContent = c.label;
          b.appendChild(t);
          if (c.note) {
            const n = document.createElement('small');
            n.textContent = c.note;
            b.appendChild(n);
          }
          b.onclick = () => pick(i);
          b.ondblclick = () => finish(c.value);
          return b;
        });
        const pick = (i: number) => {
          picked = i;
          buttons.forEach((b: HTMLButtonElement, k: number) => {
            b.classList.toggle('on', k === i);
            b.setAttribute('aria-checked', String(k === i));
            b.tabIndex = k === i ? 0 : -1; // (a radio group is one Tab stop; the arrows move inside it)
          });
          okBtn.textContent = list[i].ok || o.ok || list[i].label;
        };
        rows.append(...buttons);
        body.appendChild(rows);
        const row = document.createElement('div');
        row.className = 'row appdlg-buttons';
        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn';
        cancelBtn.textContent = o.cancel || 'Cancel';
        row.append(cancelBtn, okBtn);
        d.append(title, body, row);
        const before = document.activeElement as HTMLElement | null;
        let done = false;
        const finish = (answer: unknown) => {
          if (done) return;
          done = true;
          d.close();
          d.remove();
          if (before && before.isConnected && typeof before.focus === 'function') before.focus();
          resolve(answer);
        };
        okBtn.onclick = () => finish(list[picked].value);
        cancelBtn.onclick = () => finish(null);
        d.addEventListener('cancel', ev => {
          ev.preventDefault();
          finish(null);
        });
        // (2.5.2) the keys of a radio group: the arrows move the choice, Enter on a choice answers with it
        if (rows.addEventListener)
          rows.addEventListener('keydown', ev => {
            const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[ev.key];
            if (step) {
              ev.preventDefault();
              pick((picked + step + list.length) % list.length);
              buttons[picked].focus();
            } else if (ev.key === 'Enter') {
              ev.preventDefault();
              if (ev.repeat) return; // (a held Enter, from the key that opened the question, is not an answer)
              const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
              finish(list[at >= 0 ? at : picked].value); // (the choice that has the focus)
            }
          });
        pick(0);
        document.body.appendChild(d);
        d.showModal();
        buttons[0].focus();
      });
    const next = queue.then(run, run);
    queue = next.catch(() => {});
    return next;
  }
  /** a list to tick: "Who is racing?" on Home. Answers the values chosen, in the order of the list; null: cancelled */
  function pickMany(
    list: { value: string; label: string }[],
    o: { title: string; chosen?: string[]; noun: string; min?: number; max?: number }
  ): Promise<string[] | null> {
    const run = (): Promise<string[] | null> =>
      new Promise(resolve => {
        const d = document.createElement('dialog'),
          on = new Set((o.chosen || []).filter(v => list.some(x => x.value === v))),
          el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') => {
            const x = document.createElement(tag);
            x.className = cls;
            if (text) x.textContent = text;
            return x;
          },
          button = (text: string, cls = 'btn') => {
            const b = el('button', cls, text);
            b.type = 'button';
            return b;
          };
        d.className = 'appdlg appdlg-many';
        d.setAttribute('aria-labelledby', 'appdlg-title');
        const head = el('div', 'appdlg-mhead'),
          title = el('h3', '', o.title),
          count = el('span', 'muted'),
          all = button('All', 'btn sm'),
          none = button('None', 'btn sm'),
          find = el('input', 'appdlg-find'),
          box = el('div', 'appdlg-mlist'),
          nobody = el('p', 'muted'),
          row = el('div', 'row appdlg-buttons'),
          cancel = button('Cancel'),
          ok = button('', 'btn primary');
        title.id = 'appdlg-title';
        count.setAttribute('role', 'status');
        find.type = 'search';
        find.placeholder = `Find a ${o.noun}…`;
        find.setAttribute('aria-label', `Find a ${o.noun}`);
        head.append(title, count, all, none);
        const ticks = list.map(x => {
          const l = el('label', 'appdlg-tick'),
            c = el('input', '');
          c.type = 'checkbox';
          c.value = x.value;
          l.append(c, el('span', '', x.label));
          c.onchange = () => {
            if (c.checked) on.add(x.value);
            else on.delete(x.value);
            draw();
          };
          return { l, c, x };
        });
        const shown = () => ticks.filter(t => !t.l.hidden);
        const draw = () => {
          const q = find.value.trim().toLowerCase();
          ticks.forEach(t => {
            t.l.hidden = !!q && !t.x.label.toLowerCase().includes(q);
            t.c.checked = on.has(t.x.value);
            t.l.classList.toggle('on', t.c.checked);
          });
          const over = !!o.max && on.size > o.max;
          count.textContent = over ? `${on.size} chosen · ${o.max} is the most at once` : `${on.size} of ${list.length} chosen`;
          count.classList.toggle('over', over);
          ok.textContent = `Use ${on.size === 1 ? 'this' : 'these'} ${on.size} ${o.noun}${on.size === 1 ? '' : 's'}`;
          ok.disabled = over || on.size < (o.min || 0);
          ok.title = over ? `Choose ${o.max} at most` : ok.disabled ? `Choose ${o.min} or more` : '';
          nobody.textContent = list.length ? 'Nothing found.' : `There are no ${o.noun}s yet. Add them in the Database.`;
          nobody.hidden = shown().length > 0;
        };
        // (All and None work on what the search shows)
        all.onclick = () => {
          shown().forEach(t => on.add(t.x.value));
          draw();
        };
        none.onclick = () => {
          shown().forEach(t => on.delete(t.x.value));
          draw();
        };
        find.oninput = draw;
        box.append(...ticks.map(t => t.l), nobody);
        row.append(cancel, ok);
        d.append(head, find, box, row);
        const before = document.activeElement as HTMLElement | null;
        const finish = (answer: string[] | null) => {
          d.close();
          d.remove();
          if (before && before.isConnected && typeof before.focus === 'function') before.focus();
          resolve(answer);
        };
        ok.onclick = () => finish(list.filter(x => on.has(x.value)).map(x => x.value));
        cancel.onclick = () => finish(null);
        d.addEventListener('cancel', ev => {
          ev.preventDefault();
          finish(null);
        });
        draw();
        document.body.appendChild(d);
        d.showModal();
        find.focus();
      });
    const next = queue.then(run, run);
    queue = next.catch(() => {});
    return next;
  }
  const api = {
    choose,
    pickMany,
    confirm: (message: string, options?: SF.DialogOptions) => show('confirm', message, options),
    alert: (message: string, options?: SF.DialogOptions) => show('alert', message, options),
    // how many are open or waiting (tests, and the unsaved-changes check before closing)
    get open() {
      return typeof document !== 'undefined' && document.querySelectorAll ? document.querySelectorAll('dialog.appdlg[open]').length : 0;
    }
  };
  root.Dialog = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Dialog: typeof DialogLib;
