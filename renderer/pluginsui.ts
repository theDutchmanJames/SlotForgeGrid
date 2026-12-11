// Plugin-authored text is escaped; no plugin HTML or script enters this renderer.
const PluginsPage = (() => {
  let pending: SF.PluginPackage | null = null,
    notice = '',
    busy = false,
    renderTicket = 0;
  const h = (x: unknown) => esc(String(x ?? ''));
  const destinations = {
    widgets: { tab: 'custom', customSub: 'layouts' },
    pages: { tab: 'custom', customSub: 'pluginpages' },
    rules: { tab: 'setup', setupSub: 'setups' }
  };
  const shortcut = (where: string, label: string) => `<button class="btn" data-plugin-go="${where}">${label}</button>`;
  function features(m: { rules?: unknown; display?: { widgets?: unknown[]; pages?: unknown[]; tools?: unknown[] } }) {
    const buttons = [];
    if (m.display?.widgets?.length) buttons.push(shortcut('widgets', 'Open Layout Editor'));
    if (m.display?.pages?.length || m.display?.tools?.length) buttons.push(shortcut('pages', 'Open Pages &amp; Tools'));
    if (m.rules) buttons.push(shortcut('rules', 'Open Race Setups'));
    return buttons.length
      ? `<div class="plugin-feature-links"><span>Use this plugin</span><div class="plugin-actions">${buttons.join('')}</div><small>Opens the relevant page. Your race setup stays as it is.</small></div>`
      : '';
  }
  const capabilities =
    () => `<p>Plugins add features without rebuilding SlotForge. What you can use depends on the plugin you install. Review its settings and start it before using its features.</p><div class="plugin-capabilities">
  <article class="plugin-capability" data-capability="widgets"><h4>Race screen widgets</h4><p>Add a plugin’s displays to your race layouts. Use the usual widget colours, fonts, borders and sizing controls.</p><p class="muted">In Customization → Layout Editor, add a widget from the Plugins folder, then choose its plugin and settings.</p>${shortcut('widgets', 'Open Layout Editor')}</article>
  <article class="plugin-capability" data-capability="pages"><h4>Pages &amp; tools</h4><p>Use extra information screens, calculators and utilities. Pages update automatically; tools run when you press Run tool.</p><p class="muted">Find them in Customization → Plugin Pages &amp; Tools. Tools are unavailable during racing or results review.</p>${shortcut('pages', 'Open Pages &amp; Tools')}</article>
  <article class="plugin-capability" data-capability="rules"><h4>Race rules</h4><p>Modify fuel use and tyre wear, add time consequences or award competition-point bonuses.</p><p class="muted">Edit a Race Setup → Rules and Systems → Plugin race rules. Rules are fixed before the race and kept with recovery data and results. Time Token Sessions do not support rule plugins.</p>${shortcut('rules', 'Open Race Setups')}</article>
  <article class="plugin-capability" data-capability="background"><h4>Background features &amp; commands</h4><p>Plugins can perform calculations, store their own data and provide commands. Settings and command buttons appear on each installed plugin’s card.</p><p class="muted">Starting a plugin also enables it on future normal launches. Stop and disable turns that automatic startup off.</p></article>
 </div><details class="plugin-technical"><summary>Technical details &amp; current limits</summary><p>Display API 1 uses app-rendered blocks and controls, not arbitrary HTML or scripts. Rule API 1 supports one rule plugin per Race Setup and evaluates a bounded, frozen program; it cannot replace the race engine. Raw lap timing stays intact.</p><p>Plugin code runs in a separate process with your operating-system access. This separation is not a security sandbox.</p></details>`;
  function field(f: SF.PluginSettingField, value: unknown, disabled: unknown) {
    const a = `data-plugin-setting="${h(f.id)}" ${disabled ? 'disabled' : ''}`;
    const input =
      f.type === 'boolean'
        ? `<input type="checkbox" ${a} ${value ? 'checked' : ''}>`
        : f.type === 'select'
          ? `<select ${a}>${f.choices!.map((c: unknown) => `<option ${c === value ? 'selected' : ''}>${h(c)}</option>`).join('')}</select>`
          : `<input ${a} type="${f.type === 'number' ? 'number' : 'text'}" ${f.type === 'number' ? `min="${f.min}" max="${f.max}" step="any"` : 'maxlength="1000"'} value="${h(value)}">`;
    return `<label class="plugin-field ${f.type === 'boolean' ? 'plugin-check' : ''}"><span>${h(f.label)}</span>${input}</label>`;
  }
  async function render(box: HTMLElement) {
    const ticket = ++renderTicket,
      model = await api.pluginsList!();
    if (ticket !== renderTicket || state.settingsSub !== 'plugins' || !box.isConnected) return;
    box.onclick = box.onchange = box.oninput = null;
    const locked = busy || model.raceLocked || !!model.error,
      off = locked ? 'disabled' : '';
    box.innerHTML = `<div class="plugin-notice" role="status">${h(notice || 'Install, review and start plugins here. No plugins are included with the app.')}</div>${model.error ? `<p role="alert">${h(model.error)}</p>` : ''}${model.safeMode ? '<p class="plugin-trust">Plugins are off for this session. Close SlotForge and start it normally to activate plugins.</p>' : ''}${model.recovery ? '<p class="plugin-trust">The previous session did not close cleanly. Automatic startup was skipped. Review your plugins before starting them again.</p>' : ''}${model.raceLocked ? '<p>Finish the race and finalise its results before changing or running plugins.</p>' : ''}
  <section data-settings-group="installed"><h3>Installed plugins</h3><p>Started plugins also start on the next normal launch. Stop disables automatic startup. Refresh to see current status and logs.</p><button class="btn" id="plugin-refresh">Refresh status</button><div class="plugin-library">${
    model.plugins.length
      ? model.plugins
          .map((p: any) => {
            // any: untrusted IPC payload (a plugin as plugins:list gives it, shown escaped)
            const active = ['starting', 'running', 'stopping'].includes(p.state),
              stop = active || p.enabled;
            return `<article class="plugin-card" data-plugin-id="${h(p.manifest.id)}"><header><div><h3>${h(p.manifest.name)}</h3><p>${h(p.manifest.author)} · v${h(p.manifest.version)}</p></div><span class="pill">${h(p.state)}</span></header><p>${h(p.manifest.description)}</p>${p.manifest.rules ? `<p><b>Race rules:</b> ${h(p.manifest.rules.label)} · choose in Race Setup → Rules and Systems</p>` : ''}${p.manifest.display ? `<p>${p.manifest.display.widgets.length} widgets · ${p.manifest.display.pages.length} pages · ${p.manifest.display.tools.length} tools</p>` : ''}${features(p.manifest)}<p class="plugin-status">${h(p.message || 'Installed, not running')}</p><div class="plugin-actions"><button class="btn ${stop ? '' : 'primary'}" data-plugin-action="${stop ? 'stop' : 'start'}" ${off || (!stop && model.safeMode ? 'disabled' : '')}>${stop ? 'Stop and disable' : 'Start trusted plugin'}</button>${p.previousVersion ? `<button class="btn" data-plugin-action="rollback" ${off}>Roll back to ${h(p.previousVersion)}</button>` : ''}<button class="btn" data-plugin-action="remove" ${off}>Remove</button></div>
   ${p.manifest.settings.length ? `<details class="plugin-settings"><summary>Plugin settings · stop before editing</summary><div class="plugin-fields">${p.manifest.settings.map((f: SF.PluginSettingField) => field(f, p.settings[f.id], locked || active)).join('')}</div><button class="btn" data-plugin-action="settings" ${locked || active ? 'disabled' : ''}>Save plugin settings</button></details>` : ''}
   ${p.manifest.commands.length ? `<div class="plugin-actions">${p.manifest.commands.map((c: { id: string; label?: string }) => `<button class="btn" data-plugin-action="command" data-command="${h(c.id)}" ${locked || p.state !== 'running' || p.commandPending ? 'disabled' : ''}>${h(c.label)}</button>`).join('')}</div>` : ''}
   <details><summary>Details and session logs</summary><p>ID: ${h(p.manifest.id)} · Licence: ${h(p.manifest.license)}</p><p class="plugin-digest">SHA-256: ${h(p.digest)}</p><pre>${h(p.logs.join('\n') || 'No messages this session.')}</pre></details></article>`;
          })
          .join('')
      : `<div class="rr-empty plugin-empty ss-skip"><span class="rr-emptyico" aria-hidden="true">${Icons.svg('bolt', { size: 26, stroke: 1.6 })}</span><h3>No plugins yet</h3><p class="muted">A plugin adds a feature you install yourself: race rules, widgets or pages. None come with the app.</p><button type="button" class="btn primary" id="plugin-open-empty" ${off}>Install a plugin…</button></div>`
  }</div></section>
  <section data-settings-group="install"><h3>Install or update</h3><p>Choose a local <b>.slotforge-plugin</b> file from its author. Review the package, install it, check its settings, then start it when you are ready. Installation alone does not run the plugin.</p><p><b>Updating:</b> choose a newer version of the same plugin. The old version stops, and the update starts with the new version’s default settings. Check those settings before starting it. One previous version and its settings are kept for rollback.</p><button class="btn" id="plugin-open" ${off}>Choose plugin file</button>${pending ? `<article class="plugin-card plugin-review"><h3>${h(pending.manifest.name)} · ${h(pending.manifest.version)}</h3><p>${h(pending.manifest.author)} · ${h(pending.manifest.license)}</p><p>${h(pending.manifest.description)}</p><p>${pending.fileCount} files · ${Math.ceil(pending.bytes / 1024)} KB${pending.previousVersion ? ' · Replaces ' + h(pending.previousVersion) : ''}</p>${pending.previousVersion ? '<p class="plugin-update-note"><b>Settings will reset to this version’s defaults.</b> After installation, review and save its settings before starting it. Rollback restores the previous version and its settings.</p>' : ''}<p class="plugin-digest">SHA-256: ${h(pending.digest)}</p><p class="plugin-trust">When started, this plugin runs JavaScript with your operating-system access, including files and network. Only start code from an author you trust. Process separation is not a security sandbox; a fingerprint identifies a package, not a verified author.</p><div class="plugin-actions"><button class="btn primary" id="plugin-install" ${off}>Install without starting</button><button class="btn" id="plugin-cancel">Cancel</button></div></article>` : ''}</section>
  <section data-settings-group="recovery"><h3>Recovery</h3><p><b>If a plugin crashes or stops responding:</b> it is stopped and disabled. Refresh its status, inspect Details and session logs, and resolve the problem before starting it again.</p><p><b>If only a widget, page or tool times out:</b> its display requests stop, while the plugin may remain running to keep timing hardware connected. Finish or leave the race before stopping and restarting the plugin.</p><p><b>Roll back:</b> use the button on the installed plugin to restore its previous version and settings. Files written by the plugin are kept as they are. Removing a plugin also keeps its saved data for reinstallation.</p><div class="plugin-actions"><button class="btn" id="plugin-disable-all" ${off}>Stop and disable all plugins</button><button class="btn" id="plugin-safe" ${model.raceLocked ? 'disabled' : ''}>Restart with plugins off</button></div><p>You can also start SlotForge with <code>--disable-plugins</code>. After an unclean exit, automatic plugin startup is skipped.</p></section>
  <section data-settings-group="roadmap"><h3>What plugins can do</h3>${capabilities()}</section>`;
    AppSettingsPage.enhance(box, 'plugins');
    if (pending) box.querySelector('[data-interface-go="install"]')?.click();
    const perform = async (fn: () => Promise<string | undefined>) => {
      if (busy) return;
      busy = true;
      box.setAttribute('aria-busy', 'true');
      box.querySelectorAll('button').forEach((b: HTMLButtonElement) => (b.disabled = true));
      try {
        notice = (await fn()) || 'Plugin library updated.';
      } catch (e: unknown) {
        notice = 'Could not complete: ' + (e as Error).message;
      } finally {
        busy = false;
        box.removeAttribute('aria-busy');
        if (box.isConnected && state.settingsSub === 'plugins') await render(box);
      }
    };
    // (after a question the page may have been left or redrawn, which replaces the button: then nothing is done)
    const still = (b: HTMLButtonElement) => b.isConnected && !b.disabled && !busy && state.settingsSub === 'plugins';
    box.onclick = async (e: MouseEvent) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b || b.disabled || busy) return;
      if (Object.hasOwn(destinations, b.dataset.pluginGo)) {
        Object.assign(state, (destinations as Record<string, object>)[b.dataset.pluginGo]);
        return window.render();
      }

      if (b.id === 'plugin-refresh') return perform(async () => 'Status refreshed.');
      if (b.id === 'plugin-open' || b.id === 'plugin-open-empty')
        // (2.4.0: the empty card's button chooses the file too)
        return perform(async () => {
          pending = null;
          const r = await api.pluginsOpen();
          pending = r.canceled ? null : r;
          return r.canceled ? 'Cancelled.' : 'Review the package before installing.';
        });
      if (b.id === 'plugin-cancel')
        return perform(async () => {
          await api.pluginsCancel();
          pending = null;
          return 'Cancelled.';
        });
      if (b.id === 'plugin-install')
        return perform(async () => {
          await api.pluginsInstall();
          pending = null;
          return 'Installed and disabled. Start only if you trust its author and code.';
        });
      if (b.id === 'plugin-disable-all')
        return perform(async () => {
          await api.pluginsDisableAll();
          return 'All plugins stopped and disabled.';
        });
      if (b.id === 'plugin-safe') {
        if (
          (await Dialog.confirm('Restart SlotForge with all plugins off for this session?', { ok: 'Restart with plugins off' })) &&
          still(b)
        )
          return perform(() => api.pluginsRestartSafe());
        return;
      }
      const a = b.dataset.pluginAction,
        card = b.closest('[data-plugin-id]'),
        p = model.plugins.find((x: { manifest: { id: string } }) => x.manifest.id === card?.dataset.pluginId);
      if (!p || !a) return;
      const id = p.manifest.id;
      const ask =
        a === 'start'
          ? [
              `Start ${p.manifest.name} v${p.manifest.version}?\n\nThis code has your operating-system access, including files and network. It will also start on future normal launches until disabled. Only continue if you trust it.`,
              { title: 'Start trusted plugin', ok: 'Start plugin' }
            ]
          : a === 'rollback'
            ? [
                'Stop this plugin and restore its previous version and settings? Plugin-written data is not rolled back.',
                { ok: 'Roll back', danger: true }
              ]
            : a === 'remove'
              ? ['Stop and remove this plugin? Its saved data will be kept for reinstallation.', { ok: 'Remove plugin', danger: true }]
              : null;
      if (ask && !(await Dialog.confirm(...(ask as [string, object])))) return;
      if (ask && (!still(b) || !model.plugins.includes(p))) return; // (the plugin list may have changed while asking)
      let values: Record<string, unknown> | undefined;
      if (a === 'settings')
        values = Object.fromEntries(
          p.manifest.settings.map((f: SF.PluginSettingField) => {
            const el = card.querySelector(`[data-plugin-setting="${f.id}"]`);
            return [
              f.id,
              f.type === 'boolean' ? el.checked : f.type === 'number' ? (el.value.trim() === '' ? null : Number(el.value)) : el.value
            ];
          })
        );
      return perform(async () => {
        if (a === 'start') {
          await api.pluginsStart(id, p.digest, true);
          return 'Plugin started. It will start on future normal launches.';
        }
        if (a === 'stop') await api.pluginsStop(id);
        if (a === 'rollback') await api.pluginsRollback(id);
        if (a === 'remove') await api.pluginsRemove(id, false);
        if (a === 'settings') await api.pluginsSettings(id, values);
        if (a === 'command') return (await api.pluginsCommand(id, b.dataset.command)) || 'Command completed.';
      });
    };
  }
  return { render, field };
})();
