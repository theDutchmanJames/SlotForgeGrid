// Takes pictures of the app header (dark and light) in an isolated profile: tools/qa/header-shot-electron.cts <out folder>
const { app } = require('electron'), fs = require('fs'), path = require('path');
const out = path.resolve(process.argv[process.argv.length - 1]); fs.mkdirSync(out, { recursive: true });
app.setPath('appData', fs.mkdtempSync(path.join(require('os').tmpdir(), 'sf-header-'))); app.disableHardwareAcceleration();
setTimeout(() => { console.error('timed out'); app.exit(1); }, 60000).unref();
let done = false;
app.on('browser-window-created', (_e: Electron.Event, win: Electron.BrowserWindow) => {
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return; done = true;
    const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
    await wait(2500); win.setContentSize(1700, 900); await wait(500);
    for (const theme of ['dark', 'light']) {
      await win.webContents.executeJavaScript(`(async()=>{state.settings=await api.setSettings({theme:'${theme}'});if(typeof applyTheme==='function')applyTheme();await render();})()`);
      await wait(700);
      const r = await win.webContents.executeJavaScript(`(()=>{const b=document.querySelector('.app-identity').getBoundingClientRect();return {x:Math.floor(b.x)-8,y:Math.floor(b.y)-8,width:Math.ceil(b.width)+260,height:Math.ceil(b.height)+16};})()`);
      fs.writeFileSync(path.join(out, 'header-' + theme + '.png'), (await win.webContents.capturePage(r)).toPNG());
    }
    console.log('HEADER SHOTS ' + out); app.exit(0);
  });
});
require('../../app/main.js');
