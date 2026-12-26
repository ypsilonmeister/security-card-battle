'use strict';
// Reproducible strategy probes. No policy may read engine state, inspect the
// deck, replay a seed for a second opinion, or access the result before play.
// Run: node scripts/simulate.js [number of seeds] [first seed]
const {create}=require('../game.js');
const policies=['pass','investigateAll','fieldOnly','installOnly','balanced','noResearch','ssoFirst','lateReset','contain'];
function chooser(v,p){
  if(p==='pass')return null;
  const h=id=>v.hand.find(c=>c.id===id&&c.ok);
  const un=v.alerts.filter(a=>!a.investigated),to=un.find(a=>a.clue.startsWith('同じ時間帯'))||un[un.length-1];
  const ready=v.alerts.find(a=>a.result?.genuine&&!a.result.responded);
  const pick=(ids)=>{for(const id of ids){const c=h(id);if(c&&(!c.requiresAlert||to))return ['play',c.uid,...c.requiresAlert?[to.id]:[]];}return null;};
  if(!['fieldOnly','installOnly','investigateAll'].includes(p)){
    const line=[
      ...(p!=='noResearch'&&v.observed.round===v.round?['H1']:[]),
      ...(p!=='noResearch'&&v.shift.responded?['H2']:[]),
      ...(v.event.id==='G7'?['H4']:[]),
      ...(v.installed.includes('バックアップ（復旧訓練つき）')?['H3']:[]),
      ...(v.convenience<=4?['H5']:[]),...(v.shift.heard?['H6']:[])];
    const c=pick(line);if(c)return c;
  }
  if(p==='contain'){
    // Containment is earned, not assumed from a low ending value: keep the
    // office running, investigate promising reports, respond, then reobserve.
    // Unlike a survival-only policy, keep pressing even without a flood alarm.
    if(ready&&v.effort)return ['respond',ready.id];
    if(v.endWarning&&v.canEmergency)return ['emergency'];
    const didRespond=v.alerts.some(a=>a.result?.responded);
    const recentCheck=v.observed.round!==null&&v.round-v.observed.round<=1;
    const list=[
      ...(v.convenience<=4||v.shadow>=2?['E2','E3','E4']:[]),
      ...(v.round<=7?['A1','C4','A2']:[]),
      ...(v.event.id==='G2'?['A5','A4']:[]),
      ...(v.round>=2?['C1']:[]),
      ...(v.round>=6&&v.convenience>=6?['C2']:[]),
      ...(didRespond&&!recentCheck?['B3','B1']:[]),
      ...(v.event.id==='G1'?['D3']:[]),
      ...(['G3','G6'].includes(v.event.id)?['A3']:[]),
      'B2','B3','H1','H2','H5','H3','F3','F2','E2','E3','F1','A5','C3',...(didRespond?['B1']:[])];
    const c=pick(list);if(c)return c;
    if(to&&v.effort>=v.investigateCost)return ['investigate',to.id];
    return null;
  }
  if(p==='investigateAll'){
    if(to&&v.effort>=v.investigateCost)return ['investigate',to.id];
    if(ready&&v.effort)return ['respond',ready.id];return null;
  }
  if(p==='fieldOnly')return pick(['E2','E3','E1','E4','H4','H5','H6','F3','F2','F1']);
  if(p==='installOnly')return pick(['A1','A5','A4','A2','C4','E1','D1','A3','D3']);
  if(ready&&v.effort&&p!=='noResearch')return ['respond',ready.id];
  if(v.endWarning){
    const a=pick(['C1','C2','E2','E3','A5','A4','A1','A3']);if(a)return a;
    if(v.canEmergency)return ['emergency'];
  }
  if(p==='lateReset'&&v.round>=11){const a=pick(['C2']);if(a)return a;}
  if(p==='ssoFirst'){const a=pick(['E1','A1']);if(a)return a;}
  if(v.shadow>=2||v.convenience<=3){const a=pick(['E2','E3','E4','F3']);if(a)return a;}
  const actions=[
    ...(v.event.id==='G2'?['A5','A4']:[]),...(v.event.id==='G1'?['D3']:[]),
    ...(['G3','G6'].includes(v.event.id)?['A3']:[]),'A1','A2','C4','A5',
    ...(p!=='noResearch'?['B3','B2','H1']:[]),...(v.round>=2?['C1']:[]),'F3','F2','E2','F1',
    ...(v.convenience<7?['E3','E4']:[]),'C3','D2',...(p!=='noResearch'?['B1']:[]),'D1',...(p!=='noResearch'?['H2']:[]),'H3','H5','H6','H4'];
  const played=pick(actions);if(played)return played;
  if(p!=='noResearch'&&to&&v.effort>=v.investigateCost&&(v.round>=3||to.clue.startsWith('同じ時間帯')))return ['investigate',to.id];
  return null;
}
function play(seed,p='balanced',observer=()=>{}){
  const g=create({seed}),h={};
  for(let n=0;n<200;n++){
    const v=g.view();if(v.over)return {v,h};
    const a=chooser(v,p)||['end'];observer(v,a);
    if(a[0]==='play'){const id=v.hand.find(c=>c.uid===a[1]).id;h[id]=(h[id]||0)+1;}
    const ans=g[a[0]](...a.slice(1));if(!ans.ok)throw Error(p+': '+JSON.stringify(a)+': '+ans.reason);
  }throw Error('did not terminate');
}
function summarize(count=100,start=1000){
  const out={count,start,policies:{}};
  for(const p of policies){
    const reasons={},fields={},sample={};let wins=0,sum=0,observed=0,investigated=0,truth=0;
    for(let i=0;i<count;i++){
      const {v}=play(start+i,p),z=v.result;
      if(z.won)wins++;sum+=z.invasion;reasons[z.ending]=(reasons[z.ending]||0)+1;sample[z.ending]??=start+i;
      for(const x of v.installed)fields[x]=(fields[x]||0)+1;
      observed+=z.answers.length;investigated+=z.answers.filter(a=>a.investigated).length;truth+=z.answers.filter(a=>a.genuine).length;
    }
    out.policies[p]={wins,losses:count-wins,averageFinalInvasion:+(sum/count).toFixed(2),endings:reasons,sampleSeeds:sample,finalInstalledCounts:fields,alerts:{total:observed,investigated,genuine:truth}};
  }
  return out;
}
module.exports={play,chooser,summarize,policies};
if(require.main===module){const n=Number(process.argv[2]||100),start=Number(process.argv[3]||1000);if(!Number.isInteger(n)||n<1||!Number.isInteger(start))throw Error('usage: node scripts/simulate.js [positive count] [start seed]');console.log(JSON.stringify(summarize(n,start),null,2));}
