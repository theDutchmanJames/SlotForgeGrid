const assert=require('node:assert/strict');
const W=require('../renderer/widgets'),T=require('../renderer/timing'),E=require('../renderer/engine'),Share=require('../renderer/liveshare');
let groups=0;const test=(name: string,fn: () => void)=>{fn();groups++;console.log('ok '+name);};
const draw=(level: number,opt={})=>W.fuelHtml(level,100,{mode:'both',...opt});
test('saved fuel widgets retain Original; unknown styles fall back safely',()=>{
 assert.equal(draw(72),draw(72,{barStyle:'original'}));assert.equal(draw(72),draw(72,{barStyle:'unknown'}));
 assert.match(draw(72),/class="ftxt">72 L/);assert(!draw(20).includes('LOW FUEL'));
 for(const dir of ['horizontal','vertical'])assert.match(draw(72,{dir}),dir==='vertical'?/height:72%/:/width:72%/);
});
test('digital segments represent exact fractional quantities without a false full segment at empty',()=>{
 for(const dir of ['horizontal','vertical']){
  const o={barStyle:'digital',dir,segments:12};
  assert.equal((draw(100,o).match(/class="fg-segment fg-lit"/g)||[]).length,12);
  assert.equal((draw(0,o).match(/class="fg-segment fg-lit"/g)||[]).length,0);
  assert.equal((draw(1,o).match(/class="fg-segment fg-lit"/g)||[]).length,1);assert.match(draw(1,o),/--lit:12%/);
  assert.match(draw(72,o),/--lit:64%/);assert.match(draw(0,o),/EMPTY/);
 }
 for(const [segments,count]of [[-1,8],[1000,20],['invalid',12]])assert.equal((draw(50,{barStyle:'digital',segments}).match(/class="fg-segment/g)||[]).length,count);
 assert(!draw(70,{barStyle:'digital',glow:false}).includes('fg-glow'));
});
test('Reserve Scale uses the chosen warning threshold and both orientations',()=>{
 for(const dir of ['horizontal','vertical']){const h=draw(50,{barStyle:'scale',dir,lowAt:35});assert.match(h,/--reserve:35%/);assert.match(h,/fg-scale-labels/);assert.equal(h.includes('fg-vertical'),dir==='vertical');}
 assert.match(draw(50,{barStyle:'scale',lowAt:1,critAt:10}),/--reserve:10%/);
});
test('quantity colours, warning visibility, values and invalid input behave in every style',()=>{
 for(const barStyle of ['original','digital','scale']){
  assert(draw(100,{barStyle}).includes('#2fb86a'));assert(!draw(100,{barStyle}).includes('var(--accent)'));
  assert(draw(25,{barStyle}).includes('#ffd400'));assert(draw(10,{barStyle}).includes('#d62828'));
  assert.match(draw(20,{barStyle,warningText:'show'}),/LOW FUEL/);assert(!draw(20,{barStyle,warningText:'hide'}).includes('LOW FUEL'));
  assert.match(draw(72,{barStyle,barValues:'percent'}),/72%/);assert(!draw(72,{barStyle,barValues:'percent'}).includes('72 L'));
  assert.match(draw(72,{barStyle,barValues:'both'}),/72 \/ 100 L/);
  assert(!draw(72,{barStyle,mode:'bar'}).includes('fg-values'));assert(!draw(72,{barStyle,mode:'bar'}).includes('ftxt'));
  assert.equal(draw(72,{barStyle,mode:'number'}),'<span class="fnum">72 L</span>');
  assert.equal(W.fuelHtml(NaN,100,{barStyle}),'–');assert.equal(W.fuelHtml(20,0,{barStyle}),'–');
  assert(!draw(8,{barStyle,critColor:'red;" onmouseover="bad'}).includes('onmouseover'));
 }
 assert.match(draw(150,{barStyle:'digital'}),/--amount:100%/);assert.match(draw(-1,{barStyle:'scale'}),/--amount:0%/);
});
test('only relevant editor options appear; samples use the shared renderer',()=>{
 const ops=Object.fromEntries(W.def('fuel').options.map((o: SF.WidgetOptionSpec)=>[o.key,o]));
 assert.equal(ops.barStyle.default,'theme');assert.equal(ops.barStyle.choices.length,5,"The widget theme's own (2026-12), Original, Digital, Scale and the Fuel Strip (2.4.0)");
 assert(!ops.barStyle.show({mode:'number'}));assert(!ops.segments.show({barStyle:'scale'}));assert(ops.segments.show({barStyle:'digital'}));
 assert(!ops.barValues.show({mode:'bar'}));
 for(const barStyle of ['digital','scale'])assert(W.sampleOf(W.def('fuel'),0,{opt:{barStyle}}).includes('fg-'+barStyle));
});
test('live and shared displays use adjusted tank size, preserve options, and never change the race',()=>{
 const eng=E.createRace({type:'race',laps:10,entries:[{lane:0,driverId:'a',driverName:'Alex'}],fuel:{on:true,tank:100,perLap:2,rate:10}});eng.start(0);eng.cars[0].fuel=20;
 const layout={widgets:[{...W.newWidget('fuel',0,0,0),opt:{barStyle:'digital',segments:16,dir:'vertical',glow:false,barValues:'both',warningText:'show'}}]};
 const c={raceId:'fuel-styles',eng,now:0,phase:'running',setup:{sessionType:'race'},layout,track:{},lanes:1,base:{personal:new Map(),track:Infinity},flash:new Map(),bestBy:new Map(),bestAll:Infinity};
 const S=Share.makeShared(c),before=JSON.stringify(eng.snapshot(0)),v=Share.viewer();
 v.feedStatic(JSON.parse(JSON.stringify(Share.packStatic(c))));v.feedDynamic(JSON.parse(JSON.stringify(Share.packDynamic(c))),0);
 const w=layout.widgets[0],html=T.content(w,S).html;assert.equal(T.content(w,v.shared(0)).html,html);assert.match(html,/fg-vertical/);assert.match(html,/LOW FUEL/);
 assert.equal(JSON.stringify(eng.snapshot(0)),before);
 eng.tankOf=()=>80;assert.match(T.content(w,S).html,/--amount:25%/);
 eng.setSystem('fuel',false,0);assert.equal(T.content(w,S).html,'–');
});
console.log(`FUEL STYLES PASSED: ${groups} groups`);
test("2026-12: a bar with no style of its own takes its widget theme's bar, drawn on the widget itself; Classic and a style of its own keep theirs",()=>{
 const th=(theme: string,o: Record<string,unknown>={})=>W.fuelHtml(12,100,{mode:'both',...o},{theme});
 for(const t of ['grandprix','endurance','heritage','nightrace']){const h=th(t);assert.match(h,new RegExp('class="fz fz-'+t+' fz-before fz-low"'));assert.doesNotMatch(h,/<svg/);assert.match(h,/<b class="fz-pct">12<small>%<\/small><\/b>/);}
 assert.match(th('grandprix'),/fz-call">BOX</);assert.match(th('endurance'),/fz-call">PIT</);assert.match(th('nightrace'),/fz-call">PIT</);assert.match(th('heritage'),/fz-call">REFUEL</);
 assert.doesNotMatch(th(''),/class="fz/);assert.doesNotMatch(th('endurance',{barStyle:'digital'}),/class="fz/);assert.doesNotMatch(th('endurance',{mode:'number'}),/class="fz/);
 const full=W.fuelHtml(72,100,{mode:'both'},{theme:'grandprix'});
 assert.doesNotMatch(full,/fz-low|fz-call|LAPS/);assert(full.indexOf('fz-pct')<full.indexOf('fz-bar'));
 const after=W.fuelHtml(72,100,{valuePlacement:'after'},{theme:'grandprix'});assert(after.indexOf('fz-pct')>after.indexOf('fz-bar'),'after the bar');assert.doesNotMatch(W.fuelHtml(72,100,{mode:'bar'},{theme:'grandprix'}),/fz-pct/);assert.equal((full.match(/<i class="on">/g)||[]).length,14);assert.equal((full.match(/<i/g)||[]).length,20);
 assert.match(W.fuelHtml(50,100,{mode:'bar'},{theme:'heritage'}),/fz-fill" style="width:50.0%".*fz-cap fz-e">E<.*fz-cap fz-f">F</);
 assert.doesNotMatch(W.fuelHtml(50,100,{mode:'bar'},{theme:'endurance'}),/fz-laps/);
});
test('2.11.0: the fuel value stands before, after, above or over the bar in every bar style, and never goes missing',()=>{
 for(const barStyle of ['original','digital','scale','strip'])for(const dir of ['horizontal','vertical'])for(const valuePlacement of ['overlay','before','after','above']){
  const h=W.fuelHtml(72,100,{mode:'both',barStyle,dir,valuePlacement,barValues:'percent'},{});assert.match(h,/72%<\/(strong|b|span)>/,barStyle+' '+dir+' '+valuePlacement);
  if(barStyle==='strip')continue;
  const v=h.indexOf('fg-values'),m=h.indexOf('fg-meter-space');if(valuePlacement==='before')assert(v>0&&v<m,barStyle);if(valuePlacement==='after')assert(v>m,barStyle);
 }
});
