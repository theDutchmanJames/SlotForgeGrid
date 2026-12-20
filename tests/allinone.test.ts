const assert=require('node:assert/strict');
const A=require('../renderer/allinone'),W=require('../renderer/widgets'),T=require('../renderer/timing'),E=require('../renderer/engine'),Share=require('../renderer/liveshare'),Tw=require('../renderer/tyrewear'),Ps=require('../renderer/pushsave');
const entries=[{lane:0,driverName:'James',driverId:'a',carName:'NSR Mosler MT900R'},{lane:1,driverName:'Bjornie',driverId:'b',carName:'NSR Corvette'}];
const fuel={on:true,tank:100,perLap:2,rate:2,pitHold:2000,empty:'warn'};
const race=(extra={})=>{const e=E.createRace({type:'race',laps:65,minLap:100,entries,...extra});e.start(0);for(let lap=1;lap<=5;lap++){e.cross(0,lap*10000);e.cross(1,lap*10300);}return e;};
const context=(eng: SF.Race,now: string | number | boolean=55000,more: Record<string, unknown>={})=>({raceId:'aio',eng,now,phase:eng.status,setup:{name:'Club night',sessionType:'race',laps:65},track:{name:'Club track'},layout:{widgets:[],laneColors:[]},base:{personal:new Map(),track:Infinity},flash:new Map(),bestBy:new Map(),bestAll:Infinity,...more});
const view=(e: SF.Race,t: number,more?: Record<string, unknown>)=>Share.makeShared(context(e,t,more));
const draw=(e: SF.Race,type: string,opt={},now=55000,more={},lane=0)=>T.content({...W.newWidget(type,lane,0,0),opt},view(e,now,more)).html;
let count=0;const test=(name: string,fn: () => void)=>{fn();count++;console.log('ok   '+name);};
test('ten registered cards (1.1.2: the three sector cards), sensible samples, presets and no outer title by default',()=>{
 assert.equal(A.DEFINITIONS.length,10);assert.equal(new Set(W.REGISTRY.map((x: SF.WidgetKind)=>x.type)).size,W.REGISTRY.length);
 for(const [type,label] of A.DEFINITIONS){const d=W.def(type),w=W.newWidget(type,0,0,0);assert.equal(d.label,label);assert.equal(d.group,'All-in-One');assert.equal(w.showTitle,false);assert(W.sampleOf(d,0,w).includes('aio-content'));assert(draw(race(),type).includes('aio-content'));if(d.perLane)assert.equal(draw(race(),type,{},55000,{},7),'');}
 assert.equal(A.clean({preset:'compact'}).avatar,false);assert.equal(A.clean({preset:'detailed'}).last,true);assert.equal(A.clean({preset:'compact',avatar:true}).avatar,true);assert.equal(A.applyPreset({avatar:false},'standard').avatar,true);assert.equal(A.clean({arrangement:'bad'}).arrangement,'auto');
});
test('timing values reuse current timing, legal best and clean average after review edits',()=>{
 const e=race(),c=e.cars[0];e.cross(0,56000);e.setInvalid(0,c.laps.length-1,true);
 const s=view(e,57000),h=draw(e,'aiotiming',{last:true},57000);
 for(const type of ['laptime','bestlap','avglap'])assert(h.includes(T.content(W.newWidget(type,0,0,0),s).html));
 assert(h.includes('Best lap'));
 const cell=(label: string)=>new RegExp('<small>'+label+'</small><b>([^<]*)</b>').exec(h)?.[1];
 assert.notEqual(cell('Best lap'),'6.000','an invalid lap is no best');assert.equal(cell('Last lap'),'6.000');
});
test('driver identity is escaped; avatar and car can be independently hidden',()=>{
 const e=race({entries:[{...entries[0],driverName:'<script>x</script>',carName:'<b>car</b>'}]});
 const h=draw(e,'aiolane');assert(h.includes('&lt;script&gt;'));assert(!h.includes('<script>'));assert(h.includes('&lt;b&gt;'));
 const off=draw(e,'aiolane',{avatar:false,car:false});assert(!off.includes('class="aio-avatar"'));assert(!off.includes('&lt;b&gt;'));
});
test('enabled and disabled fuel/tyre/pace slots keep the same structure',()=>{
 const e=race({fuel,tyrewear:Tw.clean({}),pushsave:Ps.clean({})});
 const before=draw(e,'aiodriver');assert(before.includes('aio-meter'));assert(!before.includes('<b>Off</b>'));
 for(const k of ['fuel','tyrewear','pushsave'])assert(e.setSystem(k,false,55000));
 const off=draw(e,'aiodriver');assert.equal((off.match(/<b>Off<\/b>/g)||[]).length,3);assert.equal((off.match(/class="aio-cell/g)||[]).length,(before.match(/class="aio-cell/g)||[]).length);
 const hidden=draw(e,'aiodriver',{fuel:false,tyres:false,pace:false});assert(!/Fuel|Tyres|Push &amp; Save/.test(hidden));
 e.setSystem('fuel',true,55000);assert(!/Fuel lasts<\/small><b>Off/.test(draw(e,'aiostrategy')));
});
test('custom compounds retain their name and range; missing history is explicit',()=>{
 const cfg=Tw.clean({tyres:{C_1234567890ABCDEF:{name:'Club endurance',icon:'M',cls:'dry',wear:.125,bonus:0,cliff:30,hind:0}}});
 const e=race({fuel,tyrewear:cfg,entries:[{...entries[0],tyre:'C_1234567890ABCDEF'}]});assert(draw(e,'aiodriver').includes('Club endurance'));
 assert(/Fuel lasts<\/small><b>[\d.]+<i class="aio-unit">laps<\/i>/.test(draw(e,'aiostrategy')));
 const fresh=E.createRace({type:'race',fuel,entries});assert(draw(fresh,'aiostrategy',{},0).includes('learning 0/3'));
});
test('pit hold, additive penalties and paused clocks use authoritative stop state',()=>{
 const e=race({fuel,pitControl:{mode:'manual',seconds:30,waitReturn:true}});e.pitSensor(0,true,60000);e.block(0,60000);e.tick(62000);e.cars[0].pending.push({kind:'stopgo',seconds:5});e.tick(62000);
 const h=draw(e,'aiopit',{},63000);assert(h.includes('Service stop'));assert(h.includes('s penalty')||h.includes('>Penalty<'));
 e.pause(64000);assert.equal(draw(e,'aiopit',{},65000),draw(e,'aiopit',{},95000));
 const plain=race({fuel});plain.block(0,60000);assert(draw(plain,'aiopit',{},61000).includes('Pit time elapsed'));
});
test('Race Overview (2026-12): the flag block, the countdown and clock, the race, the leader with the gap, the fastest lap, every car on the line',()=>{
 const e=race(),h=draw(e,'aiorace',{},55000,{bestAll:10000,bestAllName:'James'});
 assert(!draw(e,'aiorace').includes('Fastest lap'),'no fastest lap before the race has one');
 assert(h.includes('data-flag="green"')&&h.includes('Green flag'),'the moment of the race');
 assert(h.includes('<b>60</b>')&&h.includes('laps to go'),'the laps to go of 65');assert(h.includes('00:55.0'),'the race clock');
 assert(h.includes('>Club night<'),'the race');assert(h.includes('Club track'),'the track');
 assert(h.includes('>James<')&&h.includes('leads by 1.500'),'the leader and the lead over P2');
 assert(h.includes('Fastest lap')&&h.includes('<b>10.000</b>'),'the fastest lap of the race');
 assert.equal((h.match(/class="aio-rx-car/g)||[]).length,2,'every car on the progress line');assert(h.includes('aio-rx-p1'),'the leader marked');
 const timed=draw(e,'aiorace',{},55000,{setup:{sessionType:'race',raceBy:'time',duration:2}});assert(timed.includes('time left'));assert(timed.includes('1:05'));assert(timed.includes('--aio-rx-p:45.8%'),'the progress of a race by time: 55 s of 2 minutes');
 const practice=draw(e,'aiorace',{},55000,{setup:{sessionType:'practice'}});assert(practice.includes('Free practice'));assert(!practice.includes('laps to go'));
 const q=E.createRace({type:'qualifying',minLap:100,entries});q.start(0);q.cross(0,10000);q.cross(1,10300);q.stop(20000);const qd=draw(q,'aiorace',{},20000,{phase:'finished'});assert(qd.includes('Session over')&&!qd.includes('wins')&&!qd.includes('Winner'),'qualifying has no winner');
 const last=draw(e,'aiorace',{},55000,{setup:{name:'Club night',sessionType:'race',laps:6}});assert(last.includes('data-flag="final"')&&last.includes('Final lap')&&last.includes('lap to go'),'the final lap');
 const off=draw(e,'aiorace',{tags:false,leader:false,fastest:false,progress:false});assert(!off.includes('aio-rx-tag')&&!off.includes('aio-rx-lead')&&!off.includes('aio-rx-fast')&&!off.includes('aio-rx-line'),'every part can be switched off');
 e.stop(55000);const done=draw(e,'aiorace',{},55000,{phase:'finished'});assert(done.includes('data-flag="chequered"')&&done.includes('James wins')&&done.includes('Winner')&&done.includes('laps raced'),'the finish');
 const p=race();p.pause(55000);assert(draw(p,'aiorace',{},55000,{phase:'paused'}).includes('data-flag="paused"'));assert.equal(draw(p,'aiorace',{},55000),draw(p,'aiorace',{},85000),'a paused race stands still');
 assert(!/<script/i.test(draw(race({entries:[{...entries[0],driverName:'<script>x</script>'},entries[1]]}),'aiorace')),'the leader is escaped');
});
test('main and serialized shared screens agree for all ten cards, with no race mutation',()=>{
 const e=race({fuel,tyrewear:Tw.clean({}),pushsave:Ps.clean({}),pitControl:{mode:'manual',seconds:30}}),ctx=context(e),v=Share.viewer();
 // (1.1.2: the sector times from the Check Lanes reach the second screen too)
 e.cars.forEach((c: SF.Car,i: number)=>{c.splits={n:4,cur:[1000+i,null,null,null],last:[1001,1100,null,1300+i],best:[1000,1090+i,1200,1290],theo:4580+i,laps:5,run:{k:1,at:50000+i}};});
 v.feedStatic(JSON.parse(JSON.stringify(Share.packStatic(ctx))));v.feedDynamic(JSON.parse(JSON.stringify(Share.packDynamic(ctx))),ctx.now);
 const before=JSON.stringify(e.cars);
 for(const [type] of A.DEFINITIONS){const w=W.newWidget(type,0,0,0);assert.equal(T.content(w,Share.makeShared(ctx)).html,T.content(w,v.shared(ctx.now)).html,type);}
 assert.equal(JSON.stringify(e.cars),before);
});
test('Service Stop state reaches Pit Card and Builder on both screens',()=>{
 const e=race({fuel,pitControl:{mode:'manual',seconds:30}});
 e.pitSensor(0,true,60000);e.block(0,60000);e.tick(62000);
 for(const [at,covered,want] of [[63000,false,'00:29.0'],[100000,false,'READY']]) {
  e.pitSensor(0,covered,at);e.tick(at);
  const ctx=context(e,at),main=Share.makeShared(ctx),v=Share.viewer();
  v.feedStatic(JSON.parse(JSON.stringify(Share.packStatic(ctx))));v.feedDynamic(JSON.parse(JSON.stringify(Share.packDynamic(ctx))),at);
  const shared=v.shared(at),w=W.newWidget('aiopit',0,0,0),html=T.content(w,main).html;
  assert(html.includes('Service stop'));assert(html.includes('>'+String(want).replace(/^0(\d:)/,'$1')+'<'),'the stop timer, large (0:29.0)');assert.equal(html,T.content(w,shared).html);
  assert.equal(T.composeValues(main,e.cars[0],at).service,want);
  assert.equal(T.composeValues(shared,shared.carByLane(0),at).service,want);
 }
});
test('Head to Head: the fight for a place or two lanes, the gap between them and who is closing',()=>{
 const four=[...entries,{lane:2,driverName:'Maria',driverId:'c',carName:'Audi'}];
 const e=E.createRace({type:'race',laps:65,minLap:100,entries:four});e.start(0);
 // James laps 10.0 s, Bjornie 10.3 s and Maria 10.6 s: James pulls away from Bjornie
 for(let lap=1;lap<=5;lap++){e.cross(0,lap*10000);e.cross(1,lap*10300);e.cross(2,lap*10600);}
 assert.equal(W.def('aiohead').perLane,false,'a card of the race, not of a lane');
 const p1=draw(e,'aiohead',{},55000);
 assert(p1.includes('Head to head · for P1'));assert(p1.includes('>James<'));assert(p1.includes('>Bjornie<'));
 assert(p1.includes('<b>1.500</b>'),'the gap between them: '+p1.match(/<b>[^<]*<\/b>/));
 assert(p1.includes('James pulling away, 0.30 s a lap'));assert(!p1.includes('aio-closing'));
 const p2=draw(e,'aiohead',{pair:'p2'},55000);assert(p2.includes('for P2'));assert(p2.includes('>Bjornie<'));assert(p2.includes('>Maria<'));assert(!p2.includes('>James<'));
 // two lanes of your own: the one ahead on the left, whatever the order chosen
 const lanes=draw(e,'aiohead',{pair:'lanes',laneA:3,laneB:1},55000);assert(lanes.includes('Car 3 v car 1'));assert(lanes.indexOf('>James<')<lanes.indexOf('>Maria<'));
 assert(draw(e,'aiohead',{trend:false},55000).indexOf('aio-trend')<0,'the trend can be switched off');
 // fewer than two cars: no gap, nothing breaks
 const one=E.createRace({type:'race',laps:65,minLap:100,entries:[entries[0]]});one.start(0);assert(draw(one,'aiohead',{},1000).includes('<b>—</b>'));
 // a car laps down: the gap in laps; the same lane twice: no fight; before the first lap: no gap and the bar in the middle
 const lapped=E.createRace({type:'race',laps:65,minLap:100,entries});lapped.start(0);for(let lap=1;lap<=6;lap++)lapped.cross(0,lap*10000);for(let lap=1;lap<=4;lap++)lapped.cross(1,lap*14000);
 // (2.6.1) the laps down as the gaps count them: 6 laps against 4, but the leader has passed the other car once (1.7 laps apart), not twice
 assert(draw(lapped,'aiohead',{},61000).includes('<b>1 lap</b>'),'a car a lap down');
 assert(draw(e,'aiohead',{pair:'lanes',laneA:2,laneB:2},55000).includes('<b>—</b>'),'one driver is no fight');
 const fresh=E.createRace({type:'race',laps:65,minLap:100,entries});fresh.start(0);const f=draw(fresh,'aiohead',{},500);assert(f.includes('<b>—</b>'));assert(f.includes('--aio-at:50%'));
 // a gap over a minute is read as minutes and seconds
 assert.equal(A.read('aiohead',null,{eng:e,now:55000,rowOf:(c: SF.Car)=>c===e.cars[0]?{pos:1,gap:''}:{pos:2,gap:'+1:02.345'}},{pair:[e.cars[0],e.cars[1]]}).gap,'62.345');
 assert(!/[\u0000-\u0008\u000e-\u001f]/.test(require('node:fs').readFileSync(require('node:path').join(__dirname,'..','renderer','allinone.css'),'utf8')),'no control characters in the style sheet');
 assert(A.sample('aiohead',0,{}).includes('aio-rope'));assert.equal(A.clean({pair:'x',laneA:9}).pair,'p1');assert.equal(A.clean({laneA:9}).laneA,9);assert.equal(A.clean({laneA:40}).laneA,1,'past the 39 cars of SlotForge Grid');
});
test('(2.6.1 review) the leader that has just crossed the line has not lapped the car behind; the lead over P2 never reads Out or DQ',()=>{
 // James 10.0 s a lap, Bjornie 10.3 s: after 5 laps 1.500 apart; James crosses for the 6th lap, Bjornie is still on his 5th
 const e=race();e.cross(0,60000);
 const h=draw(e,'aiohead',{},60500);assert(!h.includes('1 lap'),'no "1 lap" while the car behind is on the same lap');assert(h.includes('<b>1.500</b>'),'the time gap: '+h.match(/<b>[^<]*<\/b>/));
 assert(draw(e,'aiorace',{},60500).includes('leads by 1.500'));
 // P2 retires: no "leads by Out"
 const r=race();r.retire(1,55000);const ro=draw(r,'aiorace',{},55000);assert(!/leads by (Out|DQ)/.test(ro),'no lead over a car that is out');
 // P2 a lap down: the lead in laps
 const L=E.createRace({type:'race',laps:65,minLap:100,entries});L.start(0);for(let lap=1;lap<=6;lap++)L.cross(0,lap*10000);for(let lap=1;lap<=4;lap++)L.cross(1,lap*14000);
 assert(draw(L,'aiorace',{},61000).includes('leads by 1 lap'),'the lead over a car a lap down');
 // qualifying: ranked by best lap; a car with more laps than the fastest one is not drawn on the finish line
 const p=E.createRace({type:'qualifying',minLap:100,entries});p.start(0);
 // (Bjornie the fastest with 2 laps of 5.0 s, James 8 laps of 6.0 s: half of the 2 minutes gone)
 for(let lap=1;lap<=8;lap++)p.cross(0,lap*6000);for(let lap=1;lap<=2;lap++)p.cross(1,lap*5000);
 const pd=draw(p,'aiorace',{},60000,{setup:{sessionType:'qualifying',duration:2}});
 const at=[...pd.matchAll(/class="aio-rx-car[^"]*" style="--at:([\d.]+)/g)].map(m=>Number(m[1]));
 assert.equal(at.length,2);assert(at.every(x=>x<=0.5001),'no car past the share of the session gone: '+at);assert(Math.max(...at)>0.49,'the car with most laps at the share: '+at);
});
test('(2026-12) the cells: every value of Lane Card, Timing Bar, Driver Dashboard and Best Sectors is a choice, and the rooms always fill the card',()=>{
 const e=race({fuel});
 // the user's own choice, in the place of the standard value
 const h=draw(e,'aiolane',{cell1:'best',cell2:'fuel'});assert(h.includes('>Best lap<')&&h.includes('>Fuel<'));assert(!h.includes('>Laps<')&&!h.includes('>Gap to leader<'));
 // an unknown choice is the standard one; every choice draws in every slot
 assert.deepEqual(A.cellsOf('aiolane',{cell1:'nonsense'}),{cell1:'laps',cell2:'gap'});
 for(const type of ['aiolane','aiotiming','aiodriver','aiobestsectors'])for(const [key,label] of A.CHOICES){
  const keys=Object.keys(A.cellsOf(type,{})),opt=Object.fromEntries(keys.map(k=>[k,key])),out=draw(e,type,opt);
  assert(!/undefined|NaN|\[object/.test(out),type+' '+label+': '+out.slice(0,200));
  const spec=A.options(type).filter((o: SF.WidgetOptionSpec)=>/^cell\d$/.test(o.key));assert.equal(spec.length,keys.length);
 }
 // a card made before: its switches say what its cells show; a preset takes the choices back
 assert.equal(A.cellsOf('aiolane',{gap:false}).cell2,'none');assert.equal(A.cellsOf('aiotiming',{gapTo:'ahead'}).cell1,'ahead');
 assert.equal(A.cellsOf('aiodriver',{preset:'compact'}).cell4,'none');assert.equal(A.cellsOf('aiodriver',{preset:'compact',cell4:'best'}).cell4,'best');
 assert.deepEqual(A.cellsOf('aiobestsectors',{ideal:false}),{cell0:'none',cell1:'none',cell2:'best'});
 assert.equal(A.applyPreset({cell1:'best'},'standard').cell1,undefined);
 // in every shape the cells that are there cover the card, none over another, whatever is left out
 const area=(html: string,k: string)=>{const at=[...html.matchAll(/style="([^"]*)"/g)].map(m=>new RegExp('--i'+k+':([\\d.]+)% ([\\d.]+)% ([\\d.]+)% ([\\d.]+)%').exec(m[1])).filter(Boolean).map(m=>m!.slice(1).map(Number));
  for(let a=0;a<at.length;a++)for(let b=a+1;b<at.length;b++){const [p,q]=[at[a],at[b]];assert(p[3]>=100-q[1]-.1||q[3]>=100-p[1]-.1||p[0]>=100-q[2]-.1||q[0]>=100-p[2]-.1,'two cells over each other');}
  return at.reduce((n,r)=>n+(100-r[1]-r[3])*(100-r[0]-r[2]),0)/100;};
 for(const type of A.CELL_CARDS)for(const opt of [{},{preset:'compact'},{preset:'detailed',history:true},{cell1:'none'},{cell2:'none',cell4:'none',cell5:'none'}])for(const k of 'wsqt'){
  const n=area(draw(e,type,opt),k);assert(Math.abs(n-100)<.3,`${type} ${JSON.stringify(opt)} ${k}: ${n}`);}
 // the shape of a card, by its own widths
 assert.equal(A.shapeOf(340,175,'auto',175,'aiolane').shape,'square');assert.equal(A.shapeOf(680,254,'auto',254,'aiolane').shape,'standard');assert.equal(A.shapeOf(300,400,'wide',400,'aiolane').shape,'wide');
});
test('(2026-12) a state shows only when it says something; Pit & Service says what to do next',()=>{
 const e=race({fuel,pitControl:{mode:'manual',seconds:30}});
 for(const [type] of A.DEFINITIONS)assert(!/>Live<|On track/.test(draw(e,type)),type+': no Live badge');
 assert(draw(e,'aiopit').includes('>Stay out<'));
 e.cars[1].pending.push({kind:'stopgo',seconds:10});const p=draw(e,'aiopit',{},55000,{},1);assert(p.includes('Pit<span class="aio-why">: penalty</span>')&&p.includes('<b>0:10</b>'),'a penalty asks for the pits');
 e.pitSensor(0,true,60000);e.block(0,60000);e.tick(62000);assert(draw(e,'aiolane',{},63000).includes('>In pits<'));assert(/aio-due[^>]*>In pits</.test(draw(e,'aiodriver',{},63000)));
 const r=race();r.retire(1,55000);assert(draw(r,'aiolane',{},55000,{},1).includes('>Retired<'));
 // fuel for less than a lap is a stop now; fuel that lasts to the finish is not
 const low={status:'On track',fuel:{percent:2,value:'2%'},tyres:{percent:null,value:'Off'},range:{laps:.8,value:'≈ 0.8 laps'},penalty:{value:'CLEAR'},service:{value:'—'}};
 assert(A.html('aiopit',{...low,togo:10}).includes(': fuel'));assert(A.html('aiopit',{...low,togo:0}).includes('Stay out'));
 // what cannot wait comes first; a failure counts as a repair; no tyres left is no reason to stop; a race that is over asks nothing
 const base={...low,fuel:{percent:60},range:{laps:30},togo:20};
 assert(A.html('aiopit',{...low,togo:10,range:{laps:.3},repair:{tone:'warn',when:'Pit in 5 laps'}}).includes(': fuel'));
 assert(A.html('aiopit',{...base,repair:{tone:'bad',when:'Pit now',why:'repair'}}).includes('repair · </span>Pit now<'));
 assert(A.html('aiopit',{...base,tyres:{percent:0,value:'0%',level:'out'}}).includes(': tyres'));
 assert(A.html('aiopit',{...base,tyres:{percent:0,value:'0%',level:'out',none:true}}).includes('Stay out'));
 const Fl=require('../renderer/failures'),F=Fl.defaults(),fr=race({damage:require('../renderer/damage').clean({name:'d',failuresOn:'on',failures:F.list},0)});
 if(fr.giveFailure&&fr.giveFailure(0,0,55000))assert(draw(fr,'aiopit').includes('Pit<span'),'a failure asks for the pits');else assert.fail('no failure could be given');
 const over=race({fuel});over.stop(55000);assert(draw(over,'aiopit').includes('>Finished<'));
 assert(!/aria-label="[^"]*" onclick/.test(A.html('aiopit',{...base,tyres:{percent:50,value:'50%',name:'S" onclick="x<b>'}})));
 for(const [text,want] of [['stops 0 of 1, dry tyres 1 of 2','0<i>/ 1</i>'],['dry tyres 1 of 2','1<i>/ 2</i>'],['did not keep the rule','Not kept'],['done','Done']])assert(A.html('aiopit',{...base,mandatory:text}).includes(want),text);
 // Best Sectors: the best lap stays when the ideal lap is switched off, also on a narrow card
 assert(!/--dq:none/.test(A.html('aiobestsectors',{best:'4.1',sec:{any:true,best:[null,null,null]}},{ideal:false})));
 // a long first and last name stands on two lines; a short one on one
 assert(draw(race({entries:[{...entries[0],driverName:'Maximiliano Wolfeschlegel'},entries[1]]}),'aiolane').includes('<span>Maximiliano </span><span>Wolfeschlegel</span>'));
 assert(draw(race(),'aiolane').includes('<strong>James</strong>'));
});
console.log(`ALL-IN-ONE TESTS PASSED (${count} groups)`);
