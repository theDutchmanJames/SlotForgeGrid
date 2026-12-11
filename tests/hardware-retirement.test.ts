const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const H=require('../renderer/hardware');
test('removed hardware is unavailable and legacy selection cannot auto-connect another interface',()=>{
  // (SlotForge Digital: the analogue interfaces it retired, as Timing retired the Phidget)
  for(const gone of ['phidget','mega','parallel','plugin','trackmate','arduino']){
    assert(!H.TIMING.some((x: string[])=>x[0]===gone),gone);
    for(const extra of [{},{abVirtual:true},{abDevice:{vid:1}},{tmDevice:{vid:1}}])assert.equal(H.timingChosen({...extra,timingHw:gone}),'none',gone);
  }
  for(const file of ['main.js','preload.js','renderer/index.html','renderer/app.js','renderer/race.js','renderer/help.js'])assert(!/phidget/i.test(fs.readFileSync(path.join(__dirname,'..',file),'utf8')),file);
  assert(!JSON.stringify(require('../package.json')).includes('phidget'));
});
