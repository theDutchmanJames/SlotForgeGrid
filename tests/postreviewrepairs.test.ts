const assert=require('node:assert/strict');
const C=require('../renderer/widgetcompose'),T=require('../renderer/timing'),P=require('../renderer/widgetpreview'),Charts=require('../renderer/chartwidgets');
async function main(){
  for(const scope of ['textlane','textrace']){
    const chart={...Charts.clean({style:'track',name:'Track',drivers:'one',lane:0}),id:'track'};
    const composition=C.clean({root:{kind:'free',id:'root',children:[{kind:'component',id:'chart',component:'racechart',options:{chartDesign:'track'},frame:{x:0,y:0,w:100,h:100}}]}});
    const w={type:scope,lane:0,opt:{composition}},S={...P.state(w),preview:false,chartDesigns:[chart]};
    const before=JSON.stringify(composition),out=T.content(w,S);
    assert.equal(out.components.length,1);assert(out.html.includes('data-wc-component="chart"'));
    const large=out.components[0].render({width:560,height:330}),small=out.components[0].render({width:200,height:130});
    assert(large.chartTrack,'live metadata retained');assert(large.html.includes('width="560"'));
    assert(small.html.includes('Enlarge chart'),'small chart uses supported minimum instead of clipping');
    assert.equal(JSON.stringify(composition),before,'saved design unchanged');
    if(scope==='textlane'){
      const R=require('../renderer/rows'),row={...R.defaultDesign(),id:'row',widgets:[{...w,x:0,y:0,w:1000,h:300}],ratioH:300};
      const nested=T.content({type:'leaderboard',opt:{design:'row'}},{...S,rowDesigns:[row]});
      assert(nested.components.length>1,'all leaderboard rows keep embedded charts');
      assert.equal(new Set(nested.components.map((c: { id: string })=>c.id)).size,nested.components.length,'row component identities do not collide');
      for(const descriptor of nested.components)assert(nested.html.includes('data-wc-component="'+descriptor.id+'"'));
    }
  }
  console.log('POST-REVIEW REPAIRS PASSED: nested chart lifecycle/size contracts.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
