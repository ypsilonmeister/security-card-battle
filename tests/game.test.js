'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {create}=require('../game');
const {defs}=require('../cards');
const {play,chooser}=require('../scripts/simulate');

test('自然開始ではseedを明かさず、指定したseedでの二局は読取回数によらず一致する',()=>{
  assert.equal('seed' in create().view(),false);
  const a=create({seed:1024}),b=create({seed:1024});
  for(let i=0;i<120;i++){
    const v=a.view();a.view();a.view();
    assert.deepEqual(v,b.view());if(v.over)return;
    const [cmd,...args]=chooser(v,'balanced')||['end'];
    assert.deepEqual(a[cmd](...args),b[cmd](...args));
  }assert.fail('non-terminating game');
});
test('22種類の手札と7種類の出来事／ルール上のカードidと図版のパスが一意',()=>{
  const cards=Object.values(defs);assert.equal(cards.filter(d=>!d.id.startsWith('G')).length,22);
  assert.equal(cards.filter(d=>d.id.startsWith('G')).length,7);
  assert.equal(new Set(cards.map(d=>d.art)).size,cards.length);
  for(const d of cards){assert.ok(d.copies>=1&&d.desc.length>8);assert.equal(d.art,'assets/illustrations/'+d.id+'.svg');}
});
test('初期は未観測。帯域スナップショットと個別の真偽を分離し古い観測を書き換えない',()=>{
  const g=create({seed:17}),v=g.view(),b=v.hand.find(c=>c.id==='B1');
  assert.deepEqual(v.observed,{round:null,band:null});assert.equal(v.result,null);
  assert.ok(!('invasion' in v));assert.ok(!('history' in v));assert.ok(!('answers' in v));
  const id=v.alerts[0].id;assert.equal('result' in v.alerts[0],false);
  assert.ok(g.play(b.uid).ok);assert.deepEqual(g.view().observed,{round:1,band:'偵察'});
  assert.equal('result' in g.view().alerts[0],false);assert.equal(g.respond(id).ok,false);
  assert.ok(g.investigate(id).ok);assert.equal(typeof g.view().alerts[0].result.genuine,'boolean');
  assert.equal(g.investigate(id).ok,false);g.end();assert.deepEqual(g.view().observed,{round:1,band:'偵察'});
});
test('破壊不能な返り値ではなく独立コピー：公開オブジェクトを編集してもゲーム内を変更できない',()=>{
  const g=create({seed:81}),v=g.view();v.hand.length=0;v.alerts[0].clue='tampered';v.log[0].text='tampered';v.observed.band='tampered';
  const w=g.view();assert.equal(w.hand.length,5);assert.notEqual(w.alerts[0].clue,'tampered');assert.notEqual(w.log[0].text,'tampered');assert.equal(w.observed.band,null);
});
test('不正入力、対象なし、費用不足、重複調査は支払いや進行を発生させない',()=>{
  const g=create({seed:42}),old=g.view();for(const [cmd,arg] of [['play','unknown'],['investigate','N1000'],['respond','N1'],['emergency']]){
    assert.equal(g[cmd](arg).ok,false);assert.deepEqual(g.view(),old);}
  assert.ok(g.investigate('N1').ok);const checked=g.view();assert.equal(g.investigate('N1').ok,false);assert.deepEqual(g.view(),checked);
  let g2,card;
  for(let seed=1;seed<500;seed++){g2=create({seed});card=g2.view().hand.find(c=>c.ok&&c.requiresAlert);if(card)break;}
  assert.ok(card);const snap=g2.view();assert.equal(g2.play(card.uid).ok,false);assert.deepEqual(g2.view(),snap);
});
test('全見送りも重大警告を飛び越えず、警告時には年度1回の緊急対処が実際に働く',()=>{
  for(let seed=60;seed<95;seed++){
    const g=create({seed});let warned=false;
    for(let t=1;t<=12;t++){
      const v=g.view();if(v.endWarning){warned=true;assert.ok(v.canEmergency);assert.ok(g.emergency().ok);
        assert.equal(g.view().canEmergency,false);assert.equal(g.view().endWarning,null);const settled=g.end();assert.ok(settled.ok);
        assert.notEqual(g.view().result?.ending,'leak');break;}
      g.end();assert.notEqual(g.view().result?.ending,'leak');
    }assert.ok(warned);
  }
});
test('予算は第1/4/7/10期だけ。工数の繰越しなし、12期目の出来事を精算してから年度末',()=>{
  let witnessed=false;
  for(let seed=1000;seed<1030;seed++){
    const g=create({seed});let prev=0,round=0,used=0;
    for(let i=0;i<200;i++){
      const v=g.view();
      if(v.over){if(v.result.won){assert.equal(round,12);assert.equal(v.round,12);assert.equal(v.roundsLeft,0);
        assert.ok(v.result.history.some(h=>h.round===12&&h.label.includes('現場の締め')));witnessed=true;}break;}
      if(round!==v.round){
        const grant=[1,4,7,10].includes(v.round)?3:0;
        assert.equal(v.budget,prev+grant);prev=v.budget;round=v.round;
        if(!used)used=v.effort;assert.equal(v.effort,used);
      }
      const [cmd,...args]=chooser(v,'balanced')||['end'];const ok=g[cmd](...args);assert.ok(ok.ok);
      if(cmd!=='end')prev=g.view().budget;
    }
  }assert.ok(witnessed);
});
test('各期の警告は締めの実結果と一致。全件の答え合わせ、両種の誤判定しやすい表、全行の数値境界',()=>{
  const combos=new Map(),endings=new Set();
  for(const p of ['pass','balanced','noResearch','fieldOnly','investigateAll'])for(let seed=1000;seed<1065;seed++){
    let prior;
    const {v}=play(seed,p,(v,cmd)=>{
      if(cmd[0]==='end')prior=v;
      for(const c of v.hand){assert.ok(!('effects' in c));assert.ok(!('risk' in c));assert.ok(c.effortCost>=0&&c.budgetCost>=0);}
      for(const a of v.alerts){if(!a.investigated){assert.ok(!('result' in a));assert.ok(!('genuine' in a));assert.equal(a.respondOk,false);}}
      assert.ok(v.round>=1&&v.round<=12&&v.hand.length<=5&&v.budget>=0&&v.effort>=0&&v.shadow>=0&&v.shadow<=6);
      assert.equal(new Set(v.hand.map(c=>c.uid)).size,v.hand.length);
    });
    const z=v.result;endings.add(z.ending);assert.equal(!!prior.endWarning,!z.won);
    assert.equal(z.invasion,z.history.at(-1).value);assert.equal(z.answers.length,v.alerts.length);
    assert.equal(new Set(z.answers.map(a=>a.id)).size,z.answers.length);
    assert.ok(z.history.every(h=>h.value>=0&&h.value<=100));
    z.answers.forEach(a=>{const k=a.clue;if(!combos.has(k))combos.set(k,new Set());combos.get(k).add(a.genuine);});
    assert.ok(!z.contained||z.won&&z.invasion<30&&z.answers.some(a=>a.genuine&&a.responded));
  }for(const x of combos.values())assert.equal(x.size,2);assert.equal(combos.size,4);
  const both=play(1346,'balanced').v.result;assert.equal(both.ending,'both');assert.ok(both.contained&&both.equipped);endings.add(both.ending);
  for(const e of ['year','leak','containment','equipped','both'])assert.ok(endings.has(e),'unused ending '+e);
});
test('ゲーム終了後は操作不可。利便性0だけで敗北はしない',()=>{
  let zero=false;
  for(let seed=0;seed<35;seed++){
    const g=create({seed});for(let n=0;n<100;n++){
      const v=g.view();if(v.over)break;
      if(!v.convenience)zero=true;
      const h=['C2','A4','C1','D3','A1'].map(id=>v.hand.find(c=>c.id===id&&c.ok)).find(Boolean);
      if(h)g.play(h.uid);else g.end();
    }
    const last=g.view();assert.ok(last.over);for(const [cmd,arg] of [['end'],['emergency'],['investigate','N1'],['respond','N1'],['play','c1']])assert.equal(g[cmd](arg).ok,false);
    assert.deepEqual(g.view(),last);
  }assert.ok(zero);
});
test('真の通知は両方の段階で工数を消費する。拒否された再対応は副作用なし',()=>{
  let witnessed=false;
  for(let s=1;s<120&&!witnessed;s++){
    const g=create({seed:s});
    for(let day=1;day<=6&&!g.view().over;day++){
      const v=g.view(),a=v.alerts.find(a=>!a.investigated);if(!a){g.end();continue;}
      assert.ok(g.investigate(a.id).ok);const checked=g.view();assert.equal(checked.effort,v.effort-v.investigateCost);
      const c=checked.alerts.find(x=>x.id===a.id);
      if(c.result.genuine){assert.ok(c.respondOk);assert.ok(g.respond(a.id).ok);assert.equal(g.view().effort,checked.effort-1);
        const after=g.view();assert.ok(after.alerts.find(a=>a.id===c.id).result.responded);assert.equal(g.respond(c.id).ok,false);
        assert.deepEqual(after,g.view());witnessed=true;break;}
      assert.ok(!c.respondOk);assert.equal(g.respond(c.id).ok,false);g.end();
    }
  }assert.ok(witnessed);
});
test('期末の圧力は事後の全成分と一致、最終期に落ちる症例も同じ精算',()=>{
  let lateLoss=false,aftercare=false,ssoOutage=false;const counts=[0,0,0,0],genuine=[0,0,0,0];
  for(let s=1000;s<1150;s++){
    for(const p of ['balanced','lateReset','ssoFirst','noResearch']){
      const {v}=play(s,p);const {result:z}=v;let prev=0;
      for(const h of z.history.filter(h=>h.label.includes('現場の締め'))){
        assert.equal(h.value,Math.min(100,h.from+Math.max(0,h.eventLoad+h.shadowLoad+h.deskLoad+h.caseLoad-h.guard)));
        const b=prev>=85?3:prev>=60?2:prev>=30?1:0;
        // Morning samples only. Band-crossing and EDR can add further alerts,
        // so use only the first receipt of the round.
        const a=z.answers.find(x=>x.round===h.round);
        counts[b]++;genuine[b]+=Number(a.genuine);prev=h.value;
        if(h.round===12&&h.deskLoad>=6)aftercare=true;
      }
      if(!z.won&&v.round===12)lateLoss=true;
      if(v.log.some(x=>x.text.includes('認証窓口に行列')))ssoOutage=true;
    }
  }
  assert.ok(lateLoss&&aftercare&&ssoOutage);assert.ok(counts.every(n=>n>40));
  const rates=genuine.map((x,i)=>x/counts[i]);for(let i=1;i<rates.length;i++)assert.ok(rates[i]>rates[i-1],JSON.stringify(rates));
});
test('公開情報だけの封じ込め方策で単独達成と設備との両達成に届く',()=>{
  for(const [seed,ending] of [[1092,'containment'],[1295,'both'],[2009,'containment'],[2259,'both']]){
    const z=play(seed,'contain').v.result;
    assert.equal(z.ending,ending);assert.ok(z.contained&&z.invasion<30);assert.ok(z.answers.some(a=>a.genuine&&a.investigated&&a.responded));
  }
});
