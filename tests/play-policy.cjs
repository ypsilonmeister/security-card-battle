'use strict';
// Policy inputs stop at the public view. Seed the initial deal, not individual actions.
const assert = require('node:assert/strict');
function inspect(v) {
  assert(v.round>=1 && v.round<=12);
  for (const k of ['effort','budget','convenience','shadow']) assert(Number.isFinite(v[k]) && v[k]>=0,k);
  assert(v.hand.length<=5);
  if (v.over) {
    assert(v.result && v.result.invasion>=0 && v.result.invasion<=100);
    if (v.result.won) assert.equal(v.round,12,'early victory');
    return;
  }
  assert.equal(v.result,null);
  for(const k of ['invasion','intrusion','genuine','history','answers','cause','risk','band']) assert(!Object.hasOwn(v,k),'hidden top-level '+k);
  for(const a of v.alerts) {
    for(const k of ['genuine','cause','truth','invasion']) assert(!Object.hasOwn(a,k),'raw alert field '+k);
    if(!a.investigated) assert(a.result==null,'uninvestigated alert has result');
  }
  for(const c of v.hand) assert(!/侵入(?:度)?[：:\s]?[＋+−\-]\s*\d/.test(c.desc),c.name+' hidden damage printed');
  assert.equal(v.observed.round==null,v.observed.band==null);assert(v.observed.round==null||v.observed.round<=v.round);
}
function action(v,policy) {
  if(policy==='pass') return ['end'];
  const unexamined=v.alerts.filter(a=>!a.investigated);
  // Choose the freshest by public timestamp only; no hidden event/cause lookups.
  const u=unexamined.slice().sort((a,b)=>b.round-a.round)[0];
  const confirmed=v.alerts.find(a=>a.investigated && a.result?.genuine && !a.result.responded);
  if(v.endWarning&&v.canEmergency) return ['emergency'];
  if(confirmed && v.effort>=1) return ['respond',confirmed.id];
  const byId=(...ids) => ids.map(id=>v.hand.find(c=>c.id===id&&c.ok&&(!c.requiresAlert||u))).find(Boolean);
  const play=c=>c.requiresAlert?['play',c.uid,u.id]:['play',c.uid];
  let c;
  if(policy==='inspect' && u && v.effort>=v.investigateCost) return ['investigate',u.id];
  if(u&&v.observed.round!==v.round&&v.effort>=2&&v.budget>0&&byId('H1')&&(c=byId('B1','H2')))return play(c);
  if(u&&v.observed.round===v.round&&(c=byId('H1')))return play(c);
  if(v.shift.responded&&(c=byId('H2')))return play(c);
  if(v.shift.heard&&(c=byId('H6')))return play(c);
  if(v.event.id==='G7'&&(c=byId('H4')))return play(c);
  if(v.installed.includes('バックアップ（復旧訓練つき）')&&(c=byId('H3')))return play(c);
  if(v.endWarning && (c=byId('C1','C2','E2','E3'))) return play(c);
  if((v.convenience<=4 || v.shadow>=2) && (c=byId('E2','H5','E3','E4'))) return play(c);
  if(policy==='sso-first' && (c=byId('E1','A1'))) return play(c);
  if(policy==='equip' && (c=byId('A2','C4','A5','A1','E1'))) return play(c);
  if((c=byId('A1','A5','C4'))) return play(c);
  if(v.round>=2 && (c=byId('C1'))) return play(c);
  if(v.round>=7 && v.convenience>=5 && (c=byId('C2'))) return play(c);
  if(u && (c=byId('B2','B3','H1'))) return play(c);
  if((v.observed.round==null || v.round-v.observed.round>=2) && (c=byId('B1','H2'))) return play(c);
  if((c=byId('F2','F3','F1','A3','D3','E2','E3','D1','C3','D2','H3','H6','H5','H4'))) return play(c);
  if(u && v.effort>=v.investigateCost) return ['investigate',u.id];
  return ['end'];
}
function run(seed,policy) {
  const m=require('../game.js').create({seed}),used={};let actions=0,warnings=0,avoid=0;
  for(;actions<150;actions++){
    const v=m.view();inspect(v);
    if(v.over) return {won:v.result.won,round:v.round,ending:v.result.ending,
       investigations:v.result.answers.filter(a=>a.investigated).length,
       trueRead:v.result.answers.filter(a=>a.investigated&&a.genuine).length,
       falseRead:v.result.answers.filter(a=>a.investigated&&!a.genuine).length,
       invasion:v.result.invasion,used,warnings,emergencies:avoid};
    const [verb,...args]=action(v,policy);
    if(verb==='play'){const c=v.hand.find(c=>c.uid===args[0]);used[c.id]=(used[c.id]||0)+1;}
    if(v.endWarning) warnings++;
    if(verb==='emergency') avoid++;
    const before=JSON.stringify(v);m[verb](...args);
    assert.notEqual(JSON.stringify(m.view()),before,'public policy attempted illegal action '+JSON.stringify({seed,policy,verb,args}));
  }
  throw Error('turn loop seed '+seed);
}
module.exports={action,run,inspect};
if(require.main===module) {
  const n=Number(process.argv[2]||250),start=Number(process.argv[3]||1000);
  for(const policy of ['pass','inspect','defend','sso-first','equip']){
    let wins=0,sso=0,mfa=0,both=0,checked=0,trues=0,falses=0,rescue=0;
    const endings={};
    for(let i=0;i<n;i++){
      const r=run(start+i,policy);wins+=Number(r.won);sso+=Number(!!r.used.E1);mfa+=Number(!!r.used.A1);both+=Number(!!r.used.E1&&!!r.used.A1);
      checked+=r.investigations;trues+=r.trueRead;falses+=r.falseRead;rescue+=r.emergencies;
      endings[r.ending]=(endings[r.ending]||0)+1;
    }
    console.log(JSON.stringify({policy,n,start,wins,endings,sso,mfa,both,checked,trues,falses,rescue}));
  }
}
