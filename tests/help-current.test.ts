// Current Help is product guidance, not a historical changelog. Keep it short
// and tied to the names and workflows users see in the application today.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..');
const Help = require(path.join(root, 'renderer/help.js'));
/** A folder of the Help (Help.folders). */
interface HelpCurTestFolder { id: string; title: string; note: string; body: string }
const plain = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const source = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const folders = Help.folders(), folder = (id: string) => folders.find((x: HelpCurTestFolder) => x.id === id);
const words = (id: string) => plain(folder(id).body);

assert.equal(Help.SECTIONS.length, 4, 'Help keeps its four top-level sections');
assert.equal(new Set(folders.map((x: HelpCurTestFolder) => x.id)).size, folders.length, 'every Help folder has a unique id');
assert(folders.every((x: HelpCurTestFolder) => x.title.length > 3 && x.note.length > 5 && /<li>/.test(x.body)), 'every folder has a useful title, note and task-focused content');
assert(folders.every((x: HelpCurTestFolder) => plain(x.body).length < 1400), 'every Help folder stays under the at-a-glance wording cap');

assert(words('results').includes('red flag') && words('results').includes('Track Record'), 'records explain invalid and red-flag laps');
assert(words('charteditor').includes('Charts → Race Chart') && words('charteditor').includes('Layout Editor') && words('charteditor').includes('Delta Trend'), 'Chart Editor explains the separate editor and widget workflow');
assert(words('chartoptions').includes('red-flag') && words('chartoptions').includes('second display') && words('chartoptions').includes('display-only'), 'chart Help explains eligibility, shared designs and display-only behavior');
assert(/median/i.test(words('calculations')) && /track target/i.test(words('calculations')) && /weighted/i.test(words('calculations')) && /trimmed/i.test(words('calculations')), 'Calculations explains the selectable benchmarks, including new average methods');
assert(words('servicestop').includes('Penalty time always adds afterward') && words('servicestop').includes('Release car'), 'Service Stop explains its timer and release flow');
// (2.4.0, Setup Sheet: The race, Start and flags, Race systems, Screen and sound; the summary is This race in one line)
assert(words('setups').includes('Start and flags') && words('setups').includes('start lights') && words('setups').includes('Screen and sound') && words('setups').includes('Race systems'), 'Race Setup Help follows the current page structure');
assert(words('setupwords').includes('This race in one line') && words('setupwords').includes('Pits and service') && words('setupwords').includes('Used by'), 'the setup rail and its summary are explained');
assert(words('start').includes('After a red flag') && words('start').includes('The first lap'), 'starting Help uses the current controls');
assert(words('screen').includes("Director's Final Check") && words('screen').includes('Victory Spotlight'), 'the finished-race flow is explained');
assert(words('fuel').includes('empty-to-full') && words('fuel').includes('Push & Save'), 'Fuel Help explains the revised pace hand-off');
assert(words('tyrewear').includes('Push & Save') && words('tyrewear').includes('no longer adds a second pace multiplier') && words('tyrewear').includes('Lasts about'), 'Tyre Wear Help explains pace-based wear and the simpler tyre editor');
assert(words('pushsave').includes('Full push') && words('pushsave').includes('Full save') && words('pushsave').includes('Which Laps Count'), 'Push & Save Help explains the interactive pace curve');
assert(words('custom').includes('Victory Spotlight') && words('custom').includes('Championship points'), 'Customization explains Race Results configuration');

const all = plain(Help.WELCOME+folders.map((f: HelpCurTestFolder)=>f.body).join(''));
for (const tab of ['Calculations', 'Race Results', 'Timing Hardware', 'Layout Editor']) assert(all.includes(tab), `Help names ${tab}`);
for (const [name, file] of [['Calculations', 'renderer/app.js'], ['Race Results', 'renderer/editor.js']]) assert(source(file).includes(name), `${name} Help points to a current application screen`);

const html = Help.html();
assert(html.includes('data-system="fuel"') && html.includes('data-system="weather"') && html.includes('data-system="tyrewear"'), 'race-system Help folders retain their colour identity');
assert(folders.every((f: HelpCurTestFolder)=>html.includes('data-help-topic="'+f.id+'"')), 'every existing topic is reachable in the navigation');
assert(html.includes('data-help-search') && html.includes('Your first race'), 'Help opens its searchable first-race guide');
console.log('Current Help: passed.');
