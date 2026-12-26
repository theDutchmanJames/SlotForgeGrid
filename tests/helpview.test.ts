const assert=require('node:assert/strict'),Help=require('../renderer/help'),V=require('../renderer/helpview');
const v=V.create({folders:Help.folders,WELCOME:Help.WELCOME}),topics=Help.folders(),ids=v.groups.flatMap((g: HelpGroup)=>g.ids);
/** a group of topics of the help view (helpview.js create: groups) */
interface HelpGroup { id: string; ids: string[] }
assert.equal(topics.length,149,'all current topics (+ One event, + Results per driver in a team, + Fuel, tyres and off-tracks on the race screen, + Send a car to the pit lane, + A car that is not counted, + Recorded voices, + KERS, rumble and free driving; Scalextric Pro: + Scalextric Pro (ARC Pro), + Scalextric Pro in a race; race systems rework: + Safety Car on the track, + BoP on clean laps, + Rookie protection, + Classes on the track, + Swaps in the pit lane, + 2 of weather, tyres, fuel and failures; race systems: + Damage from the device, + Penalties from the device; device statistics: + Driver data from the controllers; Carrera: + Carrera Control Unit extras; oXigen speed effects: + oXigen speed and car control; SlotForge Grid: + oXigen race rules, + Pairing controllers, the car table, + Device fields; phase 6: - Rotation setups; phase 7: + Ghost & pace car, + Sector times) after retiring Phidget support, with Database lists, Record Book, Timing Desk, Commentary Booth and Widget Workshop, the Paddock recovery topics in one Paddock article, Find and Racing Rules (2.4.0), Swap Seats (2.5.0), Solo (2.5.2), Statistics (2.5.5), SlotForge Mega (2026-12)');assert(ids.includes('statistics'));assert(!ids.includes('slotforgemega'));assert(ids.includes('swapseats'));assert(ids.includes('solo'));assert(!ids.includes('phidget'));assert(ids.includes('paddock'));assert(!ids.includes('dscapture'));assert(ids.includes('sqlitestorage'));assert.equal(new Set(ids).size,ids.length);assert.deepEqual([...ids].sort(),topics.map((t: { id: string })=>t.id).sort());
for(const t of topics){assert(v.search(t.title).some((x: { id: string })=>x.id===t.id),'search reaches '+t.id);assert(v.select(t.id));assert(v.html().includes(t.body),'full article is available: '+t.id);}
assert.equal(v.select('not-a-topic'),false);assert(v.select('start-guide'));assert(v.html().includes('Your first race'));
assert.equal(v.search('Lap Highlights')[0].id,'laphighlights');assert(v.search('flash').some((t: { id: string })=>t.id==='laphighlights'));
assert.deepEqual(v.search('pit stop').map((x: { id: string })=>x.id),v.search('pitstop').map((x: { id: string })=>x.id));assert(v.search('Carrera Digital').some((x: { id: string })=>x.id==='hardware'),'search includes body content');
assert.equal(v.search('no_such_topic_9273').length,0);assert.equal(v.search(' ').length,0);
v.state.query='<img src=x onerror=alert(1)>';assert(!v.html().includes('<img'));assert(v.html().includes('&lt;img'));assert(!v.html().includes('undefined'));
const sample=JSON.stringify(Help.SECTIONS);assert.deepEqual(V.fuelExample(100,2,10),{laps:50,seconds:10});assert.deepEqual(V.fuelExample(60,.5,2),{laps:120,seconds:30});
for(const x of [0,-1,'',NaN,Infinity,'oops',10001])assert.equal(V.fuelExample(x,2,10),null);assert.equal(V.fuelExample(100,0,10),null);assert.equal(V.fuelExample(100,2,0),null);assert.equal(JSON.stringify(Help.SECTIONS),sample);
v.select('fuel');assert(v.state.opened.has('systems'));v.state.articleOpened.add('fuel');assert(v.html().includes('data-help-more="fuel" open'));
assert.deepEqual(V.ROUTES.fuel,{tab:'setup',setupSub:'fuel'});assert.equal(V.ROUTES.unknown,undefined);
// Event delegation must ignore unrelated and forged controls, and copy routes.
let dest: Record<string, string> | undefined;const box: SF.ScreenTestBox={innerHTML:'',querySelectorAll:()=>[]};v.render(box,{onNavigate:(d: Record<string, string>)=>{dest=d;}});box.onclick({target:{closest:()=>null}});box.onclick({target:{}});
box.onclick({target:{closest:()=>({dataset:{helpRoute:'unknown'}})}});assert.equal(dest,undefined);
box.onclick({target:{closest:()=>({dataset:{helpRoute:'fuel'}})}});
Promise.resolve().then(()=>{assert.deepEqual(dest,V.ROUTES.fuel);dest!.setupSub='wrong';assert.equal(V.ROUTES.fuel.setupSub,'fuel');console.log('Help view: all 118 topics, grouping, full-content search, escaping, example validation, state and navigation passed.');});

for(const id of ['paddock','paddockcatalogue','paddockfiles'])assert(v.groups.find((g: HelpGroup)=>g.id==='settings').ids.includes(id));
assert(v.search('cooldown').some((t: { id: string })=>t.id==='paddock'));assert(v.search('independent copies').some((t: { id: string })=>t.id==='paddockfiles'));

for(const id of ['paddockhistory','paddockhistorical','paddockhistoryuploads'])assert(v.groups.find((g: HelpGroup)=>g.id==='results').ids.includes(id));
