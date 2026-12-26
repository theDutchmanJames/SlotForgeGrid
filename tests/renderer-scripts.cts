'use strict';
// The renderer's scripts as renderer/index.html loads them. Screen tests name the scripts they need ('engine.js', ...);
// expand() puts in front of each one the parts that index.html loads from the folder of the same name (renderer/engine/ for
// engine.js), so a file split into parts needs no change in the tests that use it.
const fs = require('node:fs'),
  path = require('node:path');
const order = [...fs.readFileSync(path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8').matchAll(/<script src="([^"]+)"/g)].map(
  m => m[1]
);
// cars.js (SlotForge Grid: the car capacity and colours) and dialogs.js (the app's own confirm and alert) are loaded early by every page,
// so they come first unless the list names them
const ALWAYS = [
  'cars.js',
  'dialogs.js',
  'devicefacts.js',
  'fixedids.js',
  'incidents.js',
  'incidentledger.js',
  'crossorder.js',
  'penaltyrules.js',
  'devicestats.js',
  'sectortimes.js',
  'ghostlevel.js',
  'ghostview.js',
  'oxigenrules.js',
  'devicefields.js',
  'carrerafuel.js',
  'carreraview.js',
  'carfilter.js',
  'devicewords.js',
  'qualgrid.js',
  'raceevent.js',
  'heatpage.js',
  'carcontrol.js',
  'carcontrolui.js',
  'rookie.js',
  'safetycarui.js',
  'bopcarrera.js',
  'tyredrive.js',
  'failureacts.js',
  'weathergrip.js',
  'fueldrive.js',
  'missingcars.js',
  'raceextras.js'
]; // (missingcars.js: race.ts and liveview.ts light up a car that is not counted; devicefacts.js: what each device can do, asked by the race systems; rookie.js, safetycarui.js, bopcarrera.js: the race systems rework, rookie protection, the Safety Car on Race Control, Carrera BoP between heats; penaltyrules.js: the penalty rules that read the incident ledger; tyredrive.js, failureacts.js, weathergrip.js, fueldrive.js: weather, tyres, fuel and failures at race time; incidents.js: race.ts saves what the device saw with every result; incidentledger.js: the incident ledger every race system reads; crossorder.js: who crossed the line first; devicestats.js: the trigger and the lane changes, saved too; sectortimes.js: the sector times; ghostlevel.js, ghostview.js, oxigenrules.js (the oXigen race rules), devicefields.js: the device columns of the leaderboard, widgets.js reads them; carfilter.js: the Filter Strip of the car table; devicewords.js: the flag words per device; qualgrid.js: the starting grid; carcontrol.js, carcontrolui.js: car control on oXigen, its widgets and the Race Control folder)
// a script that cannot do without another one: the sound player asks the recorded voices for every call, the
// results and the race report draw the results per driver
const NEEDS: Record<string, string[]> = {
  'sound.js': ['recorded.js'],
  'report.js': ['driverresults.js'],
  'database/results.js': ['driverresults.js']
};
const expand = (list: string[]) => [
  ...ALWAYS.filter(f => order.includes(f) && !list.includes(f)),
  ...list.flatMap((f: string) => {
    const dir = f.replace(/\.js$/, '') + '/';
    return [...(NEEDS[f] || []).filter(s => !list.includes(s)), ...order.filter(s => s.startsWith(dir)), f];
  })
];
module.exports = { order, expand };
