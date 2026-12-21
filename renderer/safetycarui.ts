// Race systems rework, flags and Safety Car (docs/previews/race-systems-flags-safetycar.html, option A): what Race Control shows while the Safety
// Car is out (FS1: the pills that say what holds the field), the words of its bar (FS3 "Safety Car · automatic", FS4 "Safety Car in this lap"),
// its buttons (In this lap, Only a yellow, the Safety Car on a plain yellow), the call card of an automatic Safety Car or of a suggestion, and
// the chips of the order. Pure: it builds HTML and words from the race's scState (safetycar.ts); race.ts draws them and wires data-sc="...".
const SafetyCarUiLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const DF = (): typeof DeviceFactsLib => root.DeviceFacts || require!('./devicefacts.js');
  /** (FS1) how the field is held: 'program' the Carrera way (the PACE CAR key or the virtual Safety Car), else every car at the pace; lanes: they
   * can be locked (devicefacts.ts; no device given: as the package says) */
  const howOf = (v: View) => {
    const f = DF().of(v.device);
    return { cu: f.topSpeed === 'program', lanes: !DF().isDevice(v.device) || f.lockLanes };
  };
  const carWord = (lane: number) => `car ${Math.floor(Number(lane)) + 1}`;
  type View = SF.SafetyCarView;
  /** (FS1) the pills of Race Control: what holds the field now */
  function pills(v: View | null | undefined): { text: string; tone: string }[] {
    if (!v || !v.out) return [];
    const { cu, lanes } = howOf(v);
    return [
      cu ? { text: v.cuMode === 'pace' ? 'PACE CAR key' : 'Virtual Safety Car', tone: 'pace' } : { text: `Pace ${v.pace} %`, tone: 'pace' },
      ...(!lanes
        ? []
        : [{ text: v.lanes === 'locked' ? 'Lanes locked' : 'Lane changes allowed', tone: v.lanes === 'locked' ? 'lock' : '' }]),
      {
        text:
          v.overtake === 'nothing'
            ? 'Overtaking not checked'
            : v.overtake === 'giveback'
              ? 'No overtaking · give it back'
              : 'No overtaking',
        tone: 'nopass'
      },
      ...(v.pit > 0 ? [{ text: `Pit work ${100 - v.pit} %`, tone: '' }] : []),
      ...(v.target > 0 ? [{ text: `Target ${(v.target / 1000).toFixed(1)} s`, tone: '' }] : []),
      ...(v.ending ? [{ text: 'Green at the line', tone: 'green' }] : [])
    ];
  }
  /** (FS1, FS3, FS4) the words of the bar while the Safety Car is out, or null (the generic yellow words then). names: the driver of each car */
  function stateOf(v: View | null | undefined, o: { lanes?: number[]; names?: string[]; leader?: string } = {}) {
    if (!v || !v.out) return null;
    const who = (i: number) => (o.names && o.names[i] ? o.names[i] : carWord(o.lanes && Number.isInteger(o.lanes[i]) ? o.lanes[i] : i));
    const { cu, lanes } = howOf(v);
    const hold = cu
      ? v.cuMode === 'pace'
        ? 'The PACE CAR key holds the field'
        : 'Every car one speed level down (virtual Safety Car)'
      : `${lanes && v.lanes === 'locked' ? 'Lanes locked, every' : 'Every'} car at ${v.pace} %`;
    const pass = v.overtake === 'nothing' ? '' : ', no overtaking';
    if (v.ending)
      return {
        key: 'yellow',
        kicker: 'Safety Car in this lap',
        title: v.paceCar ? 'Green once the pace car stands' : 'Green when the leader crosses',
        sub: `${hold} until ${v.paceCar ? `the pace car has stopped after the line and ${o.leader || 'the leader'} has crossed it` : `${o.leader || 'the leader'} reaches the line`}. Then green: the pace lifts${lanes ? ', the lanes are free' : ''} and push-to-pass is on again.`
      };
    if (v.auto)
      return {
        key: 'yellow',
        kicker: 'Safety Car · automatic',
        title:
          v.auto.why === 'long' ? `${who(v.auto.cars[0])} off the slot too long` : `${v.auto.cars.map(who).join(' and ')} off together`,
        sub: `${hold}${pass}. Press In this lap a lap before green.`
      };
    return {
      key: 'yellow',
      kicker: 'Safety Car',
      title: 'The field is held',
      sub: `${hold}${pass}. Press In this lap a lap before green.`
    };
  }
  /** (FS4, FS3) the Safety Car's buttons beside the flags: In this lap (out), Only a yellow (out), the Safety Car (a plain yellow) */
  function controls(v: View | null | undefined, running: boolean) {
    if (!v || !running) return [];
    if (v.out)
      return [
        { act: 'scin', label: v.ending ? 'In this lap · called' : 'In this lap', key: '', cls: 'primary', disabled: v.ending },
        { act: 'scdown', label: 'Only a yellow', key: '', cls: 'rc-quiet', disabled: false }
      ];
    if (v.plain) return [{ act: 'scup', label: 'Safety Car', key: '', cls: 'rc-yellow', disabled: false }];
    return [];
  }
  /** (FS3) the call card of the automatic Safety Car (Only a yellow steps down, Red flag) or of a suggestion (Safety Car, Not now) */
  function cardHtml(
    v: View | null | undefined,
    o: { lanes?: number[]; names?: string[]; colors?: string[]; at?: string; C?: typeof CarsLib } = {}
  ) {
    if (!v) return '';
    const cards: { cars: number[]; why: string; suggest: boolean }[] = [];
    if (v.out && v.auto) cards.push({ ...v.auto, suggest: false });
    else if (!v.out && v.suggest) cards.push({ cars: v.suggest.cars, why: v.suggest.why, suggest: true });
    if (!cards.length) return '';
    const name = (i: number) => (o.names && o.names[i]) || carWord(o.lanes ? o.lanes[i] : i);
    return cards
      .map(k => {
        const marks = k.cars
          .map(i =>
            o.C
              ? o.C.roundel(o.lanes ? o.lanes[i] : i, (o.colors && o.colors[i]) || null).replace(
                  'class="car-roundel',
                  'class="car-roundel rc-cl-lane'
                )
              : `<span class="rc-cl-lane">${esc((o.lanes ? o.lanes[i] : i) + 1)}</span>`
          )
          .join('');
        const what =
          k.why === 'long'
            ? `${name(k.cars[0])} has been off the slot too long`
            : `${k.cars.map(name).join(' and ')} left the slot together`;
        const title = k.suggest
          ? 'Safety Car suggested'
          : k.why === 'long'
            ? 'Safety Car · a car off too long'
            : `Safety Car · ${k.cars.length} cars off`;
        const line = k.suggest
          ? `${what}. The Safety Car waits for you.`
          : `${what}. The Safety Car is out; press In this lap when the track is clear.`;
        const acts = k.suggest
          ? `<button type="button" class="btn primary" data-sc="up">Safety Car</button><button type="button" class="btn" data-sc="dismiss">Not now</button>`
          : `<button type="button" class="btn" data-sc="down">Only a yellow</button><button type="button" class="btn rc-redb" data-sc="red">Red flag</button>`;
        return `<div class="rc-call rc-sc" style="--c:#f5c518"><span class="rc-sc-cars">${marks}</span><div class="rc-cl-w"><h3>${esc(title)}</h3><p>${esc(line)}</p></div><span class="rc-cl-t">${esc(o.at || '')}</span><div class="rc-cl-acts">${acts}</div></div>`;
      })
      .join('');
  }
  /** (FS1) the chips of a car on the order under the Safety Car: a place gained (points, or to give back) */
  function chipsOf(eng: { events?: SF.RaceEvent[]; cars?: SF.Car[] } | null | undefined, i: number, v: View | null | undefined) {
    if (!eng || !v || !v.out) return [];
    const ev = (eng.events || []) as (SF.RaceEvent & { passed?: number; points?: number; giveback?: boolean })[];
    let since = -1;
    for (let k = ev.length - 1; k >= 0; k--)
      if (ev[k].type === 'safetycar') {
        since = k;
        break;
      }
    const out: { text: string; kind: string }[] = [],
      c = eng.cars ? eng.cars[i] : null;
    for (let k = since + 1; k < ev.length; k++) {
      const e = ev[k];
      if (e.type !== 'scpass' || e.car !== i) continue;
      const lane = eng.cars && eng.cars[e.passed!] ? eng.cars[e.passed!].lane : e.passed!;
      const owes = !!c && (c.scOwe || []).includes(e.passed!);
      out.push(
        e.giveback
          ? {
              text: owes ? `Passed ${carWord(lane)} · give it back` : `Gave the place back to ${carWord(lane)}`,
              kind: owes ? 'call' : 'pit'
            }
          : { text: `Passed ${carWord(lane)}${e.points ? ` · ${e.points} pts` : ''}`, kind: 'call' }
      );
    }
    return out;
  }
  /** the Safety Car widget's line (the race screen): what the field does now */
  function lineOf(v: View | null | undefined) {
    if (!v || !v.out) return '';
    return pills(v)
      .map(p => p.text)
      .join(' · ');
  }
  /** (review QA4) Race Control's headline while a Track Call waits: under the Safety Car it says so ("Safety Car · Track call · Car 3"), not
   * a plain yellow */
  function withCall<T extends { key: string; kicker: string }>(state: T, v: View | null | undefined): T {
    return v && v.out && state.key === 'yellow' ? { ...state, kicker: 'Safety Car' } : state;
  }
  /** (review QA4) what the call cards depend on of the Safety Car: out or not, and what holds the field (its pace, its lanes) */
  const keyOf = (v: View | null | undefined) => (v && v.out ? 'sc:' + lineOf(v) : v && v.plain ? 'plain' : '');
  const api = { pills, stateOf, controls, cardHtml, chipsOf, lineOf, withCall, keyOf };
  root.SafetyCarUi = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SafetyCarUi: typeof SafetyCarUiLib;
