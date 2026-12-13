// Weather on screen: the controls of the Race Director (race screen and Race Director page): the weather now and what comes next, the buttons to set it, and the cars with their tyres.
// What it all means is in weather.js, what the cars get is in engine.js; this file only draws and passes on what is pressed.
// o: { eng (the engine, or a function that gives the current one: the race window's, or the one a viewer follows), lanes: [lane numbers (0...)], phase() (the phase of the race screen), now() (the time of the race clock),
//      send(state) (state: dry | cloudy | wet | clearing), buttons (false: no row of state buttons, 1.72.0: the lane cards of the Race Director have them) }
// Built once; update() only changes what changed, so a button never moves under a finger.
const WeatherPanel = (() => {
  const ICON = { dry: '☀️', cloudy: '☁️', wet: '🌧️', clearing: '🌤️' };
  function build(box: HTMLElement, o: SF.WeatherPanelOptions) {
    const getE = () => (typeof o.eng === 'function' ? o.eng() : o.eng),
      buttons = o.buttons !== false;
    box.hidden = false;
    box.innerHTML = `<div class="bophead"><strong>Weather</strong><span data-wx="info" class="muted"></span></div>
      ${buttons ? `<div class="tkbtns wxbtns" role="group" aria-label="Weather">${Wx.STATES.map(([s, t]: string[]) => `<button class="btn" type="button" data-wx="${s}" aria-pressed="false">${(ICON as Record<string, string>)[s]} ${t}</button>`).join('')}</div>` : ''}
      <div class="wrap"><table class="fields boptable wxtable"><thead><tr><th>Car</th><th>Driver</th><th>Tyres</th><th>To do</th><th>Hindered</th></tr></thead><tbody>${o.lanes
        .map(
          (l: number) => `<tr data-lane="${l}">
        <td><strong>${l + 1}</strong></td><td data-wx="who"></td><td><span class="tyrechip" data-wx="tyre"></span></td><td data-wx="todo"></td><td data-wx="hinder"></td></tr>`
        )
        .join('')}</tbody></table></div>`;
    box.onclick = (ev: MouseEvent) => {
      const b = (ev.target as HTMLElement).closest && (ev.target as HTMLElement).closest('button[data-wx]');
      if (!b || b.disabled) return;
      if (b.blur) b.blur();
      o.send(b.dataset.wx);
    };
    const set = (el: HTMLElement | null, text: string) => {
      if (el && el.textContent !== text) el.textContent = text;
    };
    function update() {
      const v: ReturnType<typeof WxLib.view> = Wx.view(getE(), o.phase(), o.now ? o.now() : 0, o.lanes);
      box.hidden = !v.on;
      if (!v.on) return;
      set(box.querySelector('[data-wx="info"]'), v.info);
      if (buttons)
        v.buttons.forEach((b: ReturnType<typeof WxLib.view>['buttons'][number]) => {
          const bt = box.querySelector(`button[data-wx="${b.state}"]`);
          if (!bt) return;
          bt.disabled = b.disabled;
          const pressed = b.on ? 'true' : 'false';
          if (bt.getAttribute && bt.getAttribute('aria-pressed') !== pressed && bt.setAttribute) bt.setAttribute('aria-pressed', pressed);
        });
      v.rows.forEach((r: ReturnType<typeof WxLib.view>['rows'][number]) => {
        const tr = box.querySelector(`tr[data-lane="${r.lane}"]`);
        if (!tr) return;
        const q = (s: string) => tr.querySelector(`[data-wx="${s}"]`);
        set(q('who'), r.who);
        set(q('todo'), r.todo);
        set(q('hinder'), r.hinderText);
        const chip = q('tyre');
        set(chip, `${r.code} ${r.tyre}`);
        if (chip && chip.style && chip.style.background !== r.color) chip.style.background = r.color;
      });
    }
    return { update };
  }
  return { build };
})();
