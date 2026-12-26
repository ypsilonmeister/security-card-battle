'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {create}=require('../game'),{defs}=require('../cards'),{chooser}=require('../scripts/simulate');
test('each relay card takes one former duplicate slot; opening anchors and event deck unchanged',()=>{
 const d=Object.values(defs),player=d.filter(x=>x.id[0]!=='G');
 assert.equal(player.reduce((a,c)=>a+c.copies,0),57);assert.equal(d.filter(x=>x.id[0]==='G').reduce((a,c)=>a+c.copies,0),17);
 const h=d.filter(x=>x.id[0]==='H');assert.equal(h.length,6);assert.equal(new Set(h.map(x=>x.replaces)).size,6);
 for(const c of h){assert.equal(c.copies,1);assert.ok(defs[c.replaces].copies>=1);}
});
test('legal actions only: both forms of all six cards, public cues, costs, caps and once-per-shift conditions',()=>{
 const branches=new Set(),comboNames=new Set(),hits={};
 for(let seed=1000;seed<1280;seed++){
  const g=create({seed});let v=g.view();
  while(!v.over){
   const [cmd,...args]=chooser(v,'balanced')||['end'],c=cmd==='play'&&v.hand.find(x=>x.uid===args[0]);
   const res=g[cmd](...args);assert(res.ok);const w=g.view();
   if(cmd==='end'&&!w.over){assert.deepEqual(w.shift,{heard:false,responded:false});}
   if(c&&c.id[0]==='H'){
    hits[c.id]=(hits[c.id]||0)+1;
    const on=({H1:v.observed.round===v.round,H2:v.shift.responded,H3:v.installed.includes(defs.A5.name),H4:v.event.id==='G7',H5:v.convenience<=4,H6:v.shift.heard})[c.id];
    branches.add(c.id+on);
    const earns=on&&(c.id!=='H2'||v.convenience<10),mom=w.log.slice(v.log.length).filter(x=>x.kind);
    assert.equal(mom.length,Number(earns));if(earns)comboNames.add(mom[0].title);
    assert.equal(w.effort,v.effort-c.effortCost+Number(c.id==='H1'&&on));
    assert.equal(w.budget,v.budget-c.budgetCost+Number(c.id==='H6'&&on));
    const conv={H1:0,H2:on?2:0,H3:on?1:0,H4:on?3:1,H5:on?2:0,H6:1}[c.id];
    assert.equal(w.convenience,Math.min(10,v.convenience+conv));
    assert.equal(w.shadow,Math.max(0,v.shadow-Number(on&&['H5','H6'].includes(c.id))));
    if(c.id==='H1'){assert(w.alerts.find(a=>a.id===args[1]).investigated);assert.equal(w.alerts.filter(a=>a.investigated).length,v.alerts.filter(a=>a.investigated).length+1);}
    if(c.id==='H2')assert.equal(w.observed.round,v.round);
    if(c.id==='H6'){const first=v.hand.find(x=>['F1','F3'].includes(x.id));assert.deepEqual(w.hand.map(x=>x.uid),v.hand.filter(x=>x.uid!==c.uid&&x.uid!==first?.uid).map(x=>x.uid));}
   }v=w;
  }
 }assert.equal(comboNames.size,6);assert.equal(branches.size,12,JSON.stringify([...branches]));
});
