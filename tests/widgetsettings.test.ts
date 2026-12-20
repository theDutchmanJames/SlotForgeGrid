const assert=require('assert/strict');
const F=global.Frame=require('../renderer/frame'),W=require('../renderer/widgetsettings');
/** a widget of these tests that a paste (widgetsettings.ts paste) gives the look of the copied one */
type PastedWidget = { type: string; lane: number; opt: object; typography?: { mode?: string; valueSize?: number }; appearance?: SF.WidgetAppearance };
const w={type:'aiolane',lane:0,w:300,h:200,radius:10,opt:{avatar:true},x:5,y:10},layout={laneColors:[{bg:'#336699'}]};
assert.deepEqual(F.style('#abc',{},'var(--line)'),{background:'#abc',borderColor:'',backgroundClip:'',borderWidth:''});
for(const [angle] of W.directions){const widget={...w,appearance:{fill:'gradient',angle,source:'lane',accent:'lane',edge:'right'}};assert.match(F.style(F.baseColour(widget,layout),widget,'',layout).background,new RegExp('linear-gradient\\('+angle+'deg'));assert.equal(F.laneStripe(widget,layout).cls,' lcstripe-right');}
assert.deepEqual(F.cleanAppearance({angle:1000,source:'url(evil)',baseColor:'#abc',surfaceOpacity:-10,depth:75,rubbish:12}),{depth:'75',angle:359,surfaceOpacity:0,baseColor:'#aabbcc'});
const sample={...w,appearance:{fill:'gradient',angle:37,accent:'lane',edge:'left',highlights:false}};
assert.match(F.style('#ff0000',sample,'',layout).background,/linear-gradient/);
assert.equal(F.laneStripe(sample,{}).color,'#2f9fc5');
assert.equal(F.laneStripe({...sample,lane:null},{}).cls,'');
assert.equal(F.appearance({...sample,appearance:{angle:90}},{widgetAppearance:{angle:270,fill:'gradient'}}).angle,90);
assert.equal(F.appearance(w,{widgetAppearance:{angle:270,fill:'gradient'}}).angle,270);
assert.equal(F.pickLayout({widgetAppearance:{angle:80}}).widgetAppearance.angle,80);
W.copy(sample,layout);const target: PastedWidget={...w,lane:3,type:'pace',opt:{foo:2},typography:{mode:'manual'}};const old=JSON.stringify({lane:target.lane,type:target.type,opt:target.opt});W.paste(target,layout);assert.equal(old,JSON.stringify({lane:target.lane,type:target.type,opt:target.opt}));assert.equal(target.typography,undefined,'the text settings are part of the look: the copied widget has none');assert.equal(target.appearance!.radiusPixels,20);
W.change(target,'appearance','angle',123);assert.equal(target.appearance!.angle,123);W.change(target,'appearance','angle','');assert.equal(target.appearance!.angle,undefined);
W.change(target,'typography','mode','manual');W.change(target,'typography','valueSize',5000);assert.equal(target.typography!.valueSize,200);
assert.equal(F.typography({typography:{shrink:false}}).shrink,false);
const original=JSON.stringify(sample);W.panel(sample,layout);assert.equal(JSON.stringify(sample),original,'reading controls never migrates a widget');
assert.deepEqual(JSON.parse(JSON.stringify(target)),target,'settings round-trip as plain JSON');
// Group resets preserve legacy appearance, data and independent overrides.
const grouped={...w,bgColor:'#123456',borderMode:'custom',borderColor:'#abcdef',laneColorStyle:'right',typography:{mode:'manual'},appearance:{fill:'gradient',source:'lane',baseColor:'#445566',angle:37,strength:'strong',surfaceOpacity:72,border:'custom',borderColor:'#aabbcc',borderShade:15,borderWidth:3,borderOpacity:55,accent:'lane',accentColor:'#112233',accentShade:22,edge:'top',accentWidth:6,accentOpacity:66,depth:'35',padding:16,highlights:false}};
const before=structuredClone(grouped),defaults={widgetAppearance:{fill:'solid',source:'theme',angle:90,surfaceOpacity:80,border:'lane',accent:'shade'}};
W.resetGroup(grouped,'background');
assert.equal(F.appearance(grouped,defaults).source,'theme');assert.equal(F.appearance(grouped,defaults).surfaceOpacity,80);
assert.equal(grouped.appearance.angle,undefined);assert.equal(grouped.appearance.baseColor,undefined);
assert.deepEqual(Object.fromEntries(Object.entries(grouped.appearance).filter(([k])=>k.startsWith('border')||k.startsWith('accent')||k==='edge')),Object.fromEntries(Object.entries(before.appearance).filter(([k])=>k.startsWith('border')||k.startsWith('accent')||k==='edge')));
W.resetGroup(grouped,'border');assert.equal(grouped.appearance.borderColor,undefined);assert.equal(grouped.appearance.borderOpacity,undefined);assert.equal(grouped.appearance.accentWidth,6);
W.resetGroup(grouped,'accent');assert.deepEqual(grouped.appearance,{depth:'35',padding:16,highlights:false});
assert.deepEqual({...grouped,appearance:null},{...before,appearance:null},'content, typography and original fields never reset');
assert.equal(F.appearance(grouped,{}).source,'custom');assert.equal(F.appearance(grouped,{}).border,'custom');assert.equal(F.appearance(grouped,{}).edge,'right');
const only={...w,appearance:{border:'none'}};W.resetGroup(only,'border');assert.equal(Object.hasOwn(only,'appearance'),false);W.resetGroup(only,'border');W.resetGroup(only,'__proto__');
const event={bg:'#ffd400',color:'#000'},stateW={...w,appearance:{fill:'gradient',source:'custom',baseColor:'#112233',highlightTarget:'text'}};
assert.equal(F.appearance(w).highlightTarget,'background','legacy defaults stay unchanged');
assert.deepEqual(F.cleanAppearance({highlightTarget:'invalid'}),{});
assert.equal(F.appearance(w,{widgetAppearance:{highlightTarget:'text-border'}}).highlightTarget,'text-border');
assert.equal(F.stateText(w,{},event),'');assert.equal(F.stateText(stateW,{},event),'#ffd400','event colour, not its black contrast text');
assert.match(F.style(event.bg,stateW,'',{}).background,/linear-gradient/);
assert.equal(F.style(event.bg,stateW,'',{}).background,F.style('',stateW,'',{}).background,'text keeps surface unchanged');
assert.equal(F.stateText(stateW,{},{}),'','flash ending clears colour');
assert.equal(F.stateText(stateW,{}, {bg:'#336699'}),'','plain lane swatch is not an event');
assert.equal(F.stateText({...stateW,appearance:{...stateW.appearance,highlights:false}},{},event),'');
assert.equal(F.stateText({...stateW,type:'clock'},{},{color:'var(--clock-red)'}),'var(--clock-red)');
assert.equal(F.stateText({...stateW,type:'clock',opt:{flagColour:false}},{},{color:'var(--clock-red)'}),'');
W.copy(stateW,{});const copied: PastedWidget={...w};W.paste(copied,{});assert.equal(copied.appearance!.highlightTarget,'text');W.resetGroup(copied,'background');assert.equal(copied.appearance!.highlightTarget,'text','group reset preserves race-state target');
console.log('WIDGET SETTINGS PASSED: legacy, directions, sanitization, inheritance, status colours, lane fallback, copy isolation and round-trip');
// (2026-12) Copy and paste carry the whole look, and only the look.
{
  const g=globalThis as any;
  g.Widgets=require('../renderer/widgets');g.WidgetThemes=require('../renderer/widgetthemes');g.WidgetDesign=require('../renderer/widgetdesign');
  const look={theme:'endurance',glow:{text:true,textStrength:70},effects:{trail:true,outline:false},slant:'left',slantAngle:20,
    appearance:{source:'custom',baseColor:'#102030',lapColor:'#ff0000'},typography:{mode:'manual',valueSize:44,textSource:'custom'},fonts:{value:'inter'},
    textColor:'#ffee00',bgColor:'#102030',textSize:33,titleSize:18,titleAlign:'center',titleBold:true,showTitle:false,valueAlign:'right',valueBold:false,
    valueItalic:true,borderMode:'custom',borderColor:'#abcdef',borderShade:20,borderWidth:3,radius:8,transparency:15,laneColorStyle:'top',
    numberFormat:{digits:1,units:'below',fraction:80,sign:true,clock:false}};
  const L=(o={})=>({widgets:[],laneColors:[],...o}) as any;
  const make=(type: string,lane: number|null,more={}): any=>({...g.Widgets.newWidget(type,lane,10,20),...structuredClone(more)});
  const rule={field:'fuelpct',op:'lt',value:'20',target:'border',color:'#ffbd45',enabled:true};
  const src=make('fuel',0,{...look,title:'Mine',designRules:[rule],opt:{mode:'litres',barStyle:'digital',lowColor:'#123456',lowAt:40}}),lay=L();
  const dst=make('fuel',3,{title:'Theirs',appearanceStyle:'s1',opt:{mode:'pct',critColor:'#654321'}}),place=[dst.id,dst.x,dst.y,dst.w,dst.h,dst.lane,dst.title];
  W.copy(src,lay);W.paste(dst,lay);
  for(const k of Object.keys(look)) if(k!=='appearance') assert.deepEqual(dst[k],(src as any)[k],k+' goes along');
  assert.equal(dst.appearance.lapColor,'#ff0000');
  assert.deepEqual([dst.id,dst.x,dst.y,dst.w,dst.h,dst.lane,dst.title],place,'its place, lane and title text stay');
  assert.deepEqual(dst.opt,{mode:'pct',barStyle:'digital',lowColor:'#123456'},'the look of its own options, not what it shows');
  assert.deepEqual(dst.designRules,[rule]);assert.equal(dst.appearanceStyle,undefined);
  dst.glow.text=false;assert.equal(src.glow.text,true,'a copy of its own');
  // another kind of widget: no options; a widget with nothing set takes everything off again, and fixes no colours of the theme
  const pos=make('position',1,{...look,opt:{arrows:true},designRules:[rule]});
  W.copy(make('lap',0),lay);W.paste(pos,lay);
  for(const k of ['theme','glow','effects','slant','appearance','typography','fonts','borderMode','radius','transparency']) assert.equal(pos[k],undefined,k+' is off again');
  assert.deepEqual(pos.opt,{arrows:true});assert.deepEqual(pos.designRules,[rule],'its own rules stay');
  // in another layout: what the first layout gave the widget goes with it
  const a=L({widgetTheme:'heritage',widgetAppearance:{surfaceOpacity:60},widgetFonts:{value:'inter'}}),b=L({widgetAppearance:{borderWidth:9}}),far=make('lap',2);
  W.copy(make('lap',0),a);W.paste(far,b);
  assert.equal(far.theme,'heritage');assert.equal(far.appearance.surfaceOpacity,60);assert.equal(far.fonts.value,'inter');assert.equal(far.appearance.borderWidth,1,'not the border of the other layout');
  // a font only the other layout gives is the theme's own on the pasted widget
  const plainL=L(),fontL=L({widgetFonts:{value:'inter',support:'mono'}}),mine=make('lap',1);
  W.copy(make('lap',0),plainL);W.paste(mine,fontL);assert.deepEqual(mine.fonts,{value:'theme',support:'same'});
  // Back to standard takes off everything paste can bring
  const back=make('fuel',2,{opt:{mode:'pct'}});W.copy(src,lay);W.paste(back,lay);W.resetLook(back);
  assert.deepEqual(back.opt,{mode:'pct'});assert.equal(back.designRules,undefined);assert.equal(back.theme,undefined);assert.equal(back.textSize,'');
  const av=make('avatar',0,{opt:{avatarMirror:true}}),av2=make('avatar',1);W.copy(av,lay);W.paste(av2,lay);assert.equal(av2.opt.avatarMirror,true);
}
// (2026-12) A saved style holds the whole look too, but never the colour rules, the decimals or the size of the picture.
{
  const g=globalThis as any,D=g.WidgetDesign,L=(o={})=>({widgets:[],laneColors:[],...o}) as any;
  const make=(type: string,lane: number|null,more={}): any=>({...g.Widgets.newWidget(type,lane,0,0),...structuredClone(more)});
  const rule={field:'fuelpct',op:'lt',value:'20',target:'border',color:'#ffbd45',enabled:true};
  const look={theme:'endurance',themeExtras:{'nightrace:glow':true},glow:{text:true,textStrength:70},effects:{trail:true,outline:false,washFrom:'right'},slant:'left',slantAngle:20,
    appearance:{source:'custom',baseColor:'#102030'},typography:{mode:'manual',valueSize:44,iconSize:90},fonts:{value:'inter'},textColor:'#ffee00',bgColor:'#102030',textSize:33,
    titleSize:18,showTitle:false,borderMode:'custom',borderColor:'#abcdef',borderWidth:3,radius:8,transparency:15,laneColorStyle:'top'};
  const src=make('fuel',0,{...look,numberFormat:{digits:1},designRules:[rule],opt:{mode:'litres',barStyle:'digital',lowColor:'#123456'}}),lay=L({widgetTheme:'heritage'});
  const st=D.saveStyle(lay,src,'Club');
  assert.deepEqual(D.cleanStyles(lay.widgetStyles),lay.widgetStyles,'reading a style again changes nothing');
  assert.deepEqual(F.pickLayout(lay).widgetStyles,lay.widgetStyles,'and it travels with the layout');
  const a=make('fuel',2,{opt:{mode:'pct'},typography:{iconSize:50},numberFormat:{digits:3},designRules:[{...rule,value:'5'}]});
  D.applyStyle(a,st,false,lay);
  for(const k of ['theme','themeExtras','glow','effects','slant','slantAngle','fonts','textColor','bgColor','textSize','titleSize','showTitle','borderMode','borderColor','borderWidth','radius','transparency','laneColorStyle'])
    assert.deepEqual(a[k],(src as any)[k],k+' is in the style');
  assert.deepEqual(a.opt,{mode:'pct',barStyle:'digital',lowColor:'#123456'},'the look of its own options, not what it shows');
  assert.deepEqual([a.numberFormat.digits,a.designRules[0].value,a.typography.iconSize,a.lane],[3,'5',50,2],'never the decimals, the rules, the picture size, the lane');
  // a widget that leaves everything to its layout: the same in its own layout, and as it was in another one
  const lay2=L({widgetTheme:'heritage'}),plainStyle=D.saveStyle(lay2,make('lap',0),'Plain'),here=make('lap',1,{theme:'nightrace'}),there=make('lap',1);
  D.applyStyle(here,plainStyle,false,lay2);assert.equal(here.theme,undefined);assert.equal(here.appearance,undefined,'no colours are fixed');
  D.applyStyle(there,plainStyle,false,L({widgetTheme:'nightrace'}));assert.equal(there.theme,'heritage');
  // linked widgets follow an update of the whole look
  const linked=make('fuel',3);lay.widgets=[src,linked];D.applyStyle(linked,st,true,lay);assert.equal(linked.appearanceStyle,st.id);
  src.theme='grandprix';src.glow={border:true};D.updateStyle(lay,src,st.id);
  assert.deepEqual([linked.theme,linked.glow,linked.appearanceStyle],['grandprix',{border:true},st.id]);
  // a style saved before: the theme, the glow, the effects and the slant of the widget stay
  const old=D.cleanStyles([{id:'old',name:'Old',style:{appearance:{source:'custom',baseColor:'#ff0000'},valueBold:false}}])[0],w2=make('lap',0,{theme:'endurance',glow:{text:true},slant:'left'});
  D.applyStyle(w2,old,false,lay);
  assert.deepEqual([w2.theme,w2.glow,w2.slant,w2.appearance.baseColor,w2.valueBold],['endurance',{text:true},'left','#ff0000',false]);
  // a style from a file: nothing that is not a look gets in
  const bad=D.cleanStyles([{id:'x',style:{from:{theme:'<b>',appearance:'x',radius:'1px'},theme:'url(x)',glow:{text:1,textStrength:9999},effects:{trail:true,washFrom:'"><i>'},slant:'up',slantAngle:'a',
    textSize:1e9,bgColor:'red;',borderMode:'zzz',type:'fuel',opt:{barStyle:'nonsense',lowColor:'"onerror=1',mode:'litres',__proto__x:{a:1},lowAt:{}},lane:5,designRules:[rule],title:'x'}}])[0].style;
  assert.deepEqual([bad.theme,bad.slant,bad.slantAngle,bad.bgColor,bad.borderMode,bad.textSize,bad.glow,bad.effects,bad.lane,bad.designRules,bad.title],
    [undefined,undefined,undefined,undefined,undefined,200,{textStrength:100},{trail:true},undefined,undefined,undefined]);
  assert.deepEqual(bad.from,{theme:'classic',laneColorStyle:'full',transparency:0,radius:'',appearance:{},fonts:{}});
  const into=make('fuel',0);D.applyStyle(into,{id:'x',style:bad},false,L());assert.deepEqual(into.opt,{},'a choice the widget does not have is left out');
  // a picture set, a row design and the size of the picture stay the widget's own; an older shared glow strength goes along
  const P1=make('pace',0,{opt:{look:'gauge',gaugeScale:80},glow:{text:true,strength:95}}),P2=make('pace',1,{opt:{gaugeScale:30}}),ps=D.saveStyle(L(),P1,'P');
  D.applyStyle(P2,ps,false,L());assert.deepEqual([P2.opt.look,P2.opt.gaugeScale,P2.glow.strength],['gauge',30,95]);
  const b1=make('leaderboard',null,{opt:{design:'D1'}}),b2=make('leaderboard',null,{opt:{design:'D2'}}),bs=D.saveStyle(L(),b1,'B');
  D.applyStyle(b2,bs,false,L());assert.equal(b2.opt.design,'D2');assert.ok(!JSON.stringify(bs).includes('D1'));
}
