'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Game=require('../game.js'),{inspect,run}=require('./play-policy.cjs');

test('uninvestigated notifications have no answer; asking about one ID does not answer another',()=>{
  let genuine=0,falseAlarm=0,pairs=0;
  for(let seed=1;seed<=30;seed++){
    const m=Game.create({seed});let v=m.view();
    while(!v.over){
      inspect(v);const a=v.alerts.find(a=>!a.investigated);
      if(a&&v.effort>=v.investigateCost){
        const other=v.alerts.filter(b=>b.id!==a.id&&!b.investigated).map(b=>b.id);
        m.investigate(a.id);const w=m.view(), got=w.alerts.find(b=>b.id===a.id);
        assert.equal(w.effort,v.effort-v.investigateCost);
        assert.equal(w.budget,v.budget);
        assert(got.investigated);assert.equal(typeof got.result.genuine,'boolean');assert(got.result.cause);
        got.result.genuine?genuine++:falseAlarm++;
        for(const id of other){const b=w.alerts.find(x=>x.id===id);assert.equal(b.investigated,false);assert(b.result==null);pairs++;}
        inspect(w);
      }
      m.end();v=m.view();
    }
    inspect(v);assert(v.result.answers.every(a=>typeof a.genuine==='boolean'&&a.cause));
    assert(v.result.history.length>=v.round);
    assert(v.result.history.every(x=>Number.isInteger(x.value)&&x.value>=0&&x.value<=100));
  }
  assert(genuine>0 && falseAlarm>0 && pairs>0);
});

test('natural pairs of equally seeded hands repeat for four public-only policies and span win and loss',()=>{
  const seen=new Set();
  for(let seed=1;seed<=6;seed++) for(const p of ['pass','inspect','defend','sso-first']){
    const r=run(seed,p);assert.deepEqual(r,run(seed,p));seen.add(r.won);
  }
  assert.deepEqual(seen,new Set([false,true]));
});

test('normal random games publish no replay seed; API exposes no mutable engine or raw state',()=>{
  const m=Game.create(),a=m.view();assert(!Object.hasOwn(a,'seed'));
  assert(!m.core&&!m.state&&!m.game);a.alerts[0].title='改ざん';a.hand[0].cost.budget=999;a.observed.band='改ざん';
  const b=m.view();assert.notEqual(b.alerts[0].title,'改ざん');assert.notEqual(b.hand[0].cost.budget,999);assert.equal(b.observed.band,null);
});

test('late reset cannot escape its own end-of-year field burden, paired same-seed R12 comparison',()=>{
  const {action}=require('./play-policy.cjs');
  const play=(seed,reset)=>{
    const m=Game.create({seed});let v=m.view();
    while(!v.over && v.round<12){const [a,...args]=action(v,'defend');m[a](...args);v=m.view();}
    if(v.over||!v.hand.some(c=>c.id==='C2'&&c.ok)||v.convenience<5||v.convenience>8||v.shadow>=5)return null;
    const first=JSON.stringify(v);
    if(reset){const c=v.hand.find(c=>c.id==='C2'&&c.ok);m.play(c.uid);}
    m.end();v=m.view();assert(v.over);assert.equal(v.round,12);
    return {first,r:v.result.history.at(-1)};
  };
  // Discover a naturally dealt position, never inject a card or set a resource.
  let checked=false;
  for(let s=1;s<=80&&!checked;s++){
    const yes=play(s,true);if(!yes)continue;const no=play(s,false);assert.equal(no.first,yes.first);
    assert(yes.r.deskLoad>no.r.deskLoad,'reset aftercare disappeared at annual audit');
    assert(yes.r.shadowLoad>no.r.shadowLoad,'lower convenience failed to add a shadow burden');checked=true;
  }
  assert(checked);
});

test('emergency reserve is public but activation still requires the critical close warning',()=>{
  const m=Game.create({seed:7});let v=m.view();
  assert.equal(v.emergencyUsed,false);assert(!v.canEmergency);assert(!m.emergency().ok);
  while(!v.endWarning&&!v.over){m.end();v=m.view();}
  assert(!v.over&&v.endWarning&&v.canEmergency);
  assert(m.emergency().ok);v=m.view();assert(v.emergencyUsed);assert(!v.canEmergency);assert(!m.emergency().ok);
  m.end();assert(m.view().emergencyUsed);
});

test('shift log explains hand rotation and EDR second arrival without identifying an unopened alert',()=>{
  const m=Game.create({seed:3}),a=m.view().hand.find(c=>c.id==='A2'&&c.ok);
  assert(m.play(a.uid).ok);m.end();const v=m.view(), log=v.log.filter(x=>x.round===2).map(x=>x.text).join(' ');
  assert.match(log,/古い通常札《/);assert.match(log,/新しい勤務の工数/);assert.match(log,/EDRによる追加照会1件/);
  assert.equal(v.alerts.filter(a=>a.round===2).length,2);
  assert(!v.alerts.some(a=>a.result));assert(!/誤検知|未承認|真偽判明/.test(log));
});
