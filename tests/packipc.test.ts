const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const D=require('../db'),P=require('../contentpacks');
/** An ipcMain handler packipc.ts registers (packs:list, packs:open, ...), with the field of a reply this test reads. */
type PackIpcTestHandler=(event: unknown,...args: unknown[])=>Promise<{ raceLocked?: boolean }>;
(async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sf-packipc-')),db=new D(path.join(tmp,'db.json')),handlers: Record<string, PackIpcTestHandler>={};let racing=false;
 const sender={mainFrame:{}},win={webContents:sender,isDestroyed:()=>false},event={sender,senderFrame:sender.mainFrame};
 const pack={format:P.FORMAT,apiVersion:1,manifest:{id:'example.test',name:'Example',author:'Tester',license:'CC0',version:'1.0.0',minAppVersion:'1.99.2'},items:{chartdesigns:[{id:'chart',name:'Chart',style:'bars'}]}};
 const input=path.join(tmp,'input.slotforge-pack');fs.writeFileSync(input,JSON.stringify(pack));
 let choose: () => Promise<{ canceled?: boolean; filePaths: string[] }>=async()=>({canceled:false,filePaths:[input]});
 const store=require('../packipc').register({ipcMain:{handle:(k: string,v: PackIpcTestHandler)=>handlers[k]=v},dialog:{showOpenDialog:()=>choose(),showSaveDialog:async()=>({canceled:true})},BrowserWindow:{fromWebContents:()=>win},db,getMain:()=>win,isRacing:()=>racing,appVersion:'1.99.2'});
 const call=(name: string,...args: unknown[])=>handlers['packs:'+name](event,...args);
 await assert.rejects(()=>handlers['packs:list']({sender:{}}),/main app/);await assert.rejects(()=>handlers['packs:list']({sender,senderFrame:{}}),/main app/);
 await assert.rejects(()=>call('install'),/review/);await call('open');assert.equal(store.list().packs.length,0);await call('install');assert.equal(store.list().packs.length,1);
 racing=true;for(const name of ['open','install','enable','remove','rollback','disableAll','recover','copy','theme','create','export'])await assert.rejects(()=>call(name,'example.test'),/Finish the race/);
 assert.equal((await call('list')).raceLocked,true);racing=false;await call('copy','example.test');assert.equal(db.list('chartdesigns').length,1);
 // Race starts while the native file chooser is open: recheck after it returns.
 choose=async()=>{racing=true;return {filePaths:[input]};};await assert.rejects(()=>call('open'),/Finish/);racing=false;await assert.rejects(()=>call('install'),/review/);
 // A failed read cannot leave an older pending file installable.
 choose=async()=>({filePaths:[input]});await call('open');fs.writeFileSync(input,'invalid');await assert.rejects(()=>call('open'),/readable/);await assert.rejects(()=>call('install'),/review/);
 await call('remove','example.test');assert.equal(db.list('chartdesigns').length,1);
 // Grid 1.0.0: packs are checked against the SlotForge version it was forked from (compatVersion), not against its own version, which the list still shows
 {const h2: Record<string, PackIpcTestHandler>={},t2=fs.mkdtempSync(path.join(os.tmpdir(),'sf-packipc-compat-')),db2=new D(path.join(t2,'db.json'));
  const timingPack={...pack,manifest:{...pack.manifest,id:'timing.pack',minAppVersion:'2.7.0'}},file2=path.join(t2,'timing.slotforge-pack');fs.writeFileSync(file2,JSON.stringify(timingPack));
  const s2=require('../packipc').register({ipcMain:{handle:(k: string,v: PackIpcTestHandler)=>h2[k]=v},dialog:{showOpenDialog:async()=>({canceled:false,filePaths:[file2]}),showSaveDialog:async()=>({canceled:true})},BrowserWindow:{fromWebContents:()=>win},db:db2,getMain:()=>win,isRacing:()=>false,appVersion:'1.0.0',compatVersion:'2.7.0'});
  await h2['packs:open'](event);await h2['packs:install'](event);assert.equal(s2.list().packs.length,1);assert.equal(s2.list().packs[0].compatibility,'');
  const shown=await h2['packs:list'](event) as unknown as { appVersion: string; compatVersion: string };assert.equal(shown.appVersion,'1.0.0');assert.equal(shown.compatVersion,'2.7.0');}
 console.log('PACK IPC PASSED: owner/frame validation, staged review, race locks, dialog race, stale pending files, independent imported copies and packs of SlotForge Timing 2.7 in Grid 1.0.0.');
})().catch(e=>{console.error(e);process.exitCode=1;});
