// The page frame of an interface page and of the App Settings pages (moved out of the Trackmate page, hardwareui.ts, which SlotForge Digital no longer has):
// the header, the rail of sections and the folders. It only arranges controls; connection state, serial traffic and settings remain owned by their pages.
const HardwarePage = (() => {
  const views = new Map();
  function view(key: string) {
    if (!views.has(key)) views.set(key, { active: 'connection', open: {} });
    return views.get(key);
  }
  function html(o: SF.InterfacePage) {
    const v = view(o.key);
    const nav = o.sections
      .map(
        (s: SF.InterfaceSection) =>
          `${s.optional ? '<div class="tm-railcap tm-optional">Only if you need it</div>' : ''}<button type="button" class="tm-nav${v.active === s.id ? ' active' : ''}" data-interface-go="${s.id}" aria-controls="${o.key}-${s.id}-section"${v.active === s.id ? ' aria-current="true"' : ''}><i aria-hidden="true">${s.icon}</i><span><b>${esc(s.title)}</b><small>${esc(s.note)}</small></span><em class="tm-dot${s.ready ? ' on' : ''}" aria-hidden="true"></em></button>`
      )
      .join('');
    const sections = o.sections
      .map(
        (s: SF.InterfaceSection) =>
          `<details class="tm-section" id="${o.key}-${s.id}-section" data-interface-section="${s.id}"${(v.open[s.id] ?? s.open ?? false) ? ' open' : ''}><summary><i aria-hidden="true">${s.icon}</i><strong>${esc(s.title)}</strong><span>${esc(s.note)}</span><b aria-hidden="true">⌄</b></summary><div class="tm-content">${s.body}</div></details>`
      )
      .join('');
    return `<section class="tm-setup interface-setup ${o.key}-setup" aria-label="${esc(o.title)} setup"><div class="tm-frame"><header class="tm-header"><div class="tm-tile" aria-hidden="true">${o.icon}</div><div class="tm-heading"><div class="tm-eyebrow">${esc(o.eyebrow || 'Timing interface')}</div><h2>${esc(o.title)}</h2><div class="tm-pills">${o.pills.map((p: string) => `<span>${esc(p)}</span>`).join('')}</div></div><div class="tm-headerstate" role="status"><i class="tm-dot${o.connected ? ' on' : ''}" aria-hidden="true"></i>${esc(o.status)}</div></header><div class="tm-body"><nav class="tm-rail" aria-label="${esc(o.title)} sections"><div class="tm-railcap">${esc(o.railTitle || 'Set up the interface')}</div>${nav}<aside class="tm-railhelp"><b>${esc(o.helpTitle)}</b><p>${esc(o.help)}</p></aside></nav><main class="tm-main"><div class="tm-say"><i aria-hidden="true">▸</i><div><div class="tm-eyebrow">In plain words</div><p>${o.description}</p></div></div>${sections}</main></div>${o.footer ? `<footer class="interface-footer">${o.footer}</footer>` : ''}</div></section>`;
  }
  function bind(box: ParentNode, key: string) {
    const v = view(key),
      sections: HTMLDetailsElement[] = [],
      buttons: HTMLElement[] = [];
    box.querySelectorAll('[data-interface-section]').forEach((s: HTMLDetailsElement) => sections.push(s));
    box.querySelectorAll('[data-interface-go]').forEach((b: HTMLElement) => buttons.push(b));
    const highlight = (id: string) => {
      v.active = id;
      buttons.forEach(b => {
        const active = b.dataset.interfaceGo === id;
        b.classList.toggle('active', active);
        if (active) b.setAttribute('aria-current', 'true');
        else b.removeAttribute('aria-current');
      });
    };
    sections.forEach(section => {
      section.querySelector('summary').onclick = () => {
        v.open[section.dataset.interfaceSection!] = !section.open;
        if (!section.open) highlight(section.dataset.interfaceSection!);
      };
      section.ontoggle = () => {
        if (!section.isConnected) return;
        v.open[section.dataset.interfaceSection!] = section.open;
        if (!section.open && v.active === section.dataset.interfaceSection)
          highlight(sections.find(s => s.open)?.dataset.interfaceSection || '');
      };
    });
    buttons.forEach(b => {
      b.onclick = () => {
        const section = sections.find(s => s.dataset.interfaceSection === b.dataset.interfaceGo);
        if (!section) return;
        section.open = true;
        v.open[b.dataset.interfaceGo!] = true;
        highlight(b.dataset.interfaceGo!);
        section.scrollIntoView({ block: 'start', behavior: 'auto' });
        section.querySelector('summary')?.focus({ preventScroll: true });
      };
    });
  }
  return { html, bind };
})();
