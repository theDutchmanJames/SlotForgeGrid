const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {Store}=require('../pluginstore'),Packs=require('../contentpacks'),D=require('../renderer/plugindisplay'),E=require('../renderer/engine');
/** A car as ruleplugin.js context reads it: its lap times and the laps that do not count (bad, invalid, removed, pit laps). */
interface PluginAuditCar { laps: number[]; bad: boolean[]; invalid: number[]; removed: number[]; pitLaps: number[] }
const root=path.resolve(__dirname,'../.tmp-test/plugin-audit-'+process.pid);fs.mkdirSync(root,{recursive:true});

test('rule pace statistics use the latest eligible laps without copying an entire endurance history',()=>{
 const Rules=require('../renderer/ruleplugin'),car: PluginAuditCar={laps:Array.from({length:220},(_,i)=>5000+i),bad:[],invalid:[219,215],removed:[218],pitLaps:[217]};car.bad[216]=true;
 const expected=car.laps.filter((_: number,i: number)=>!car.bad[i]&&!car.invalid.includes(i)&&!car.removed.includes(i)&&!car.pitLaps.includes(i)).slice(-100).sort((a: number,b: number)=>a-b),ctx=Rules.context(car);
 assert.equal(ctx.averageMs,expected.reduce((a: number,b: number)=>a+b,0)/100);assert.equal(ctx.medianMs,(expected[49]+expected[50])/2);assert.equal(ctx.bestMs,expected[0]);assert.equal(ctx.lap,220);
 let reads=0;const history=new Proxy(Array(100000).fill(5000),{get(target,key){if(/^\d+$/.test(String(key)))reads++;return (target as unknown[] & Record<string | symbol, unknown>)[key];}});
 assert.equal(Rules.context({laps:history}).medianMs,5000);assert(reads<=100,'A clean long race needs only the latest 100 lap values');
});

test('verified package and registry must describe the same plugin',()=>{
 const store=new Store(path.join(root,'metadata'),'1.99.2'),pack=require('../tools/fixtures/display-plugin.cjs').make();store.install(pack);
 const disk=JSON.parse(fs.readFileSync(store.file,'utf8'));disk.plugins[0].current.manifest.name='Altered manifest';fs.writeFileSync(store.file,JSON.stringify(disk));
 const loaded=new Store(store.root,'1.99.2');assert.equal(loaded.error,'');
 assert.throws(()=>loaded.verify(pack.manifest.id),/manifest|metadata/i);
});

test('content-pack rollback cannot change pack identity',()=>{
 const store=new Packs.Store(path.join(root,'packs.json'),'1.99.2');
 const pack={format:Packs.FORMAT,apiVersion:1,manifest:{id:'test.pack',name:'Test',version:'1.0.0',author:'Test',license:'MIT',minAppVersion:'1.99.2'},items:{},themes:[{id:'theme',name:'Theme',colors:require('../renderer/theme').customOf({})}]};
 store.install(pack);store.install({...pack,manifest:{...pack.manifest,version:'1.1.0'}});
 const disk=JSON.parse(fs.readFileSync(store.file,'utf8'));disk.packs[0].previous.manifest.id='another.pack';fs.writeFileSync(store.file,JSON.stringify(disk));
 const loaded=new Packs.Store(store.file,'1.99.2');assert.match(loaded.error,/rollback identity/i);assert.throws(()=>loaded.rollback('test.pack'));
});

test('truncated display laps retain an explicit absolute index origin',()=>{
 const S=require('../renderer/widgetpreview').state({}),car=S.carByLane(0);car.laps=Array.from({length:130},(_,i)=>10000+i);car.invalid=[29,30,129];
 const sample=D.cleanSnapshot(D.snapshot(S)).cars[0];
 assert.equal(sample.lapStartIndex,30);assert.equal(sample.lapTimesMs[0],10030);assert.deepEqual(sample.invalidLapIndices,[30,129]);
 assert.deepEqual(D.forApi(D.cleanSnapshot(D.snapshot(S)),1).lanes[0].invalidLapIndices,[30,129],'An API 1 plugin reads the same sample');
 const old=D.forApi(D.snapshot(S),1);old.lanes.forEach((l: { lapStartIndex?: number })=>delete l.lapStartIndex);assert.doesNotThrow(()=>D.cleanSnapshot(old),'Older API 1 senders still accepted');
 for(const v of [D.snapshot(S),D.forApi(D.snapshot(S),1)]){const fractional=structuredClone(v);(fractional.cars||fractional.lanes)[0].invalidLapIndices=[30.5];assert.throws(()=>D.cleanSnapshot(fractional));
 const outside=structuredClone(v);(outside.cars||outside.lanes)[0].invalidLapIndices=[130];assert.throws(()=>D.cleanSnapshot(outside));}
});

test('native disqualified heats do not acquire plugin score fields',()=>{
 const entries=[{driverId:'a',driverName:'James'},{driverId:'b',driverName:'Sam'}];
 const heat=E.createHeatRace({participants:entries,schedule:[[{p:0,lane:0},{p:1,lane:1}]],lanes:2,resultBy:'points',points:[10,8]});
 const race=E.createRace({type:'race',laps:20,entries:heat.entries()});race.start(0);race.cross(0,10000);race.cross(1,11000);race.stop(11000);race.cars[0].dq=true;heat.record(race);
 assert(heat.overall().every((row: object)=>!Object.hasOwn(row,'pluginPoints')));
});

test('tool remains locked through display refresh and empty numeric input stays empty',async()=>{
 let callbacks,finish,calls=0,lastRequest;
 const field={value:''},button={disabled:false,dataset:{},hasAttribute:(k: string)=>k==='data-run'},status={},message={},output={innerHTML:''};
 const box: any={ // any: test fake (pluginpages.js gives it its onclick, which the test calls)
 isConnected:true,innerHTML:'',querySelector:(s: string)=>s==='[data-run]'?button:s==='[data-page-runtime]'?status:s==='[data-page-message]'?message:s==='.pd-page-output'?output:field};
 const catalog=[{id:'test.tool',name:'Tool',state:'running',display:{pages:[],tools:[{id:'estimate',label:'Estimate',settings:[{id:'number',type:'number',min:0,max:10,default:1}]}]}}];
 const c: any={ // any: sandbox value (the page of pluginpages.js: the script adds renderPluginPages, the test replaces its parts)
 PluginDisplay:D,PluginDisplayClient:{refresh:async()=>{},catalog:()=>catalog,setPage:(v: { paint(): void })=>callbacks=v},WidgetPreview:{state:()=>({preview:true})},PluginsPage:{field:()=>''},api:{pluginDisplayTool:(r: { settings: Record<string, unknown> })=>{calls++;lastRequest=r;return new Promise(resolve=>{finish=resolve;});}}};vm.createContext(c);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../renderer/pluginpages.js'),'utf8'),c);await c.renderPluginPages(box);
 assert(box.innerHTML.includes('<span class="pd-kind">Tool</span><h3>Estimate</h3>')&&box.innerHTML.includes('data-state="running">Tool · running')&&box.innerHTML.includes('<div class="pd-sec pd-inputs"><h4 class="pd-k">Inputs</h4>')&&box.innerHTML.includes('<h4 class="pd-k">Result</h4><div class="pd-page-output"'),'2.4.0 Plugin Desk: the head says Tool, the plugin is a status pill, the inputs and the result are boxes');
 const running=box.onclick({target:{closest:()=>button}});callbacks!.paint();
 assert.equal(button.disabled,true,'Refresh must not unlock a pending tool');
 await box.onclick({target:{closest:()=>button}});assert.equal(calls,1);assert.equal(lastRequest!.settings.number,null,'Blank is not numeric zero');
 finish!({kind:'text',text:'Done'});await running;assert.equal(button.disabled,false);assert.match(output.innerHTML,/Done/);
 field.value='1';const again=box.onclick({target:{closest:()=>button}});
 assert(!output.innerHTML.includes('Done'),'A new run clears the previous result');
 await box.onclick({target:{closest:()=>({dataset:{page:'0'},hasAttribute:()=>false})}});callbacks!.paint();assert(button.disabled);
 finish!({kind:'text',text:'Old page result'});await again;assert(!output.innerHTML.includes('Old page result'),'Returning to a page must not insert an obsolete run');
 c.api.pluginDisplayTool=async()=>{throw Error('Tool failed');};await box.onclick({target:{closest:()=>button}});assert(!button.disabled);assert.match(output.innerHTML,/Tool failed/);
 c.WidgetPreview.state=()=>({preview:false,phase:'paused'});callbacks!.paint();assert(button.disabled,'Race lock still applies after a tool finishes');
});

