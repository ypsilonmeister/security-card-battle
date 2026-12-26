/* Projection of Security.view(). Rules, draws and the hidden incident state live in game.js. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, cls = '', text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text !== undefined) node.textContent = String(text); return node; };
  const append = (parent, ...nodes) => parent.append(...nodes.filter(Boolean));
  const button = (id, label, click, cls = 'action') => { const b = el('button', cls, label); if (id) b.id = id; b.type = 'button'; b.addEventListener('click', click); return b; };
  const img = (src, alt = '') => { const i = el('img'); i.src = src; i.alt = alt; return i; };
  const d = $('dialog'), body = $('dialogBody'), actions = $('dialogActions');
  const ntext = (id, text) => { $(id).textContent = String(text); };
  let game, v, first = true, returnFocus, focusKey, motion = true;
  try { motion = localStorage.getItem('secops-motion') !== 'off'; } catch (_) {}
  const readout=window.CardBattleReadout;
  const feedback = window.CardBattleFeedback?.create({motion:()=>motion,host:$('feedbackSlot')});
  // The static catalogue is public. Warming known art never inspects a deck or alert.
  readout.preload(Object.values(window.SecurityCards.defs).map(c=>c.art));
  let moments;
  function freshMoments(){moments?.destroy();moments=window.CardBattleMoment.create({host:$('momentSlot'),motion:()=>motion});}
  const dim = [['convenience','利便性'],['effort','工数'],['budget','予算'],['shadow','シャドーIT']];
  function screen(id) { for (const s of ['intro','board','result']) $(s).hidden = s !== id; }
  const logText = x => typeof x === 'string' ? x : String(x?.text || '');
  const announce = t => { ntext('announcer',t); };
  function open(label,title) {
    if (!d.open) {
      returnFocus = document.activeElement;
      focusKey = returnFocus?.dataset.uid !== undefined ? ['uid',returnFocus.dataset.uid] : returnFocus?.dataset.alert !== undefined ? ['alert',returnFocus.dataset.alert] : null;
    }
    ntext('dialogLabel',label); ntext('dialogTitle',title); body.replaceChildren(); actions.replaceChildren();
    $('dialogInner').scrollTop=0;
    if (!d.open) d.showModal();
    $('close').focus({preventScroll:true});
  }
  function close() { if (d.open) d.close(); }
  d.addEventListener('close',() => {
    if (returnFocus?.isConnected && returnFocus.getClientRects().length) returnFocus.focus({preventScroll:true});
    else if (v && !v.over) {
      const pick = focusKey && Array.from($('board').querySelectorAll('button')).find(b=>b.dataset[focusKey[0]]===focusKey[1]);
      (pick || (focusKey?.[0]==='alert'?$('alertList'):$('end'))).focus({preventScroll:true});
    } else if (v?.over) $('newGame').focus({preventScroll:true});
  });
  d.addEventListener('click',e => { if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();} });
  $('close').onclick=close;
  const para = (s,c='body-copy') => el('p',c,s);
  function notice(s,kind='hint'){ if(s) body.append(para(s,kind)); }
  function pills(...s){const dv=el('div','keyvals'); append(dv,...s.map(t=>el('span','',t)));body.append(dv);}
  const insertReadout=data=>{const host=el('div');body.append(host);readout.render(host,data);};
  const publicChanges=(before,after)=>dim.filter(([k])=>Number.isFinite(before[k])&&Number.isFinite(after[k])&&after[k]!==before[k]).map(([key,label])=>({label,before:before[key],after:after[key]}));
  function act(fn,title,{after,tone='neutral',major=false,detail=''}={}) {
    const before=v, res=fn();
    if(!res?.ok){v=game.view();const msg=res?.reason||'操作できません。'; if(d.open)notice(msg,'notice'); else feedback?.show({title:'操作できません',detail:msg,tone:'warning'});announce(msg);return;}
    v=game.view(); render();
    if(v.over){ close(); moments.clear(); feedback?.clear(); announce(v.result.title); $('newGame').focus({preventScroll:true});return; }
    if(after)after();else close();
    // Only explicit public resource fields can enter common effects.
    const earned=v.log.slice(before.log.length).findLast(x=>x.kind);
    const rescue=before.endWarning&&!v.endWarning&&before.round===v.round;
    if(earned||rescue){feedback?.clear();moments.show(rescue?{kind:'comeback',title:'今期、持ちこたえた',detail:(earned?earned.title+'。':'')+'締めの重大警告が消えた。'}:earned);return;}
    moments.clear();
    feedback?.show({title,detail:typeof detail==='function'?detail(v):detail,tone,major,changes:publicChanges(before,v)});
  }
  function start() {
    close(); feedback?.clear(); freshMoments(); announce('');
    $('dialogBody').replaceChildren(); $('dialogActions').replaceChildren(); for (const id of ['endingTitle','endingReason','finalStats','chart','answerCount','lastShift']) $(id).replaceChildren(); $('chart').removeAttribute('role'); $('chart').removeAttribute('aria-label');ntext('dialogTitle','');ntext('dialogLabel','OPERATIONS DESK');
    let seed;
    if(first){const raw=new URLSearchParams(location.search).get('seed'); if(raw!==null && /^\d+$/.test(raw))seed=Number(raw)>>>0;}
    first=false;
    game=seed===undefined?window.Security.create():window.Security.create({seed}); v=game.view(); render(); $('end').focus({preventScroll:true}); announce('当直を開始しました。');
  }
  function costText(c){return '工数 '+c.effortCost+'　予算 '+c.budgetCost;}
  function renderHand() {
    $('deskGuide')?.remove(); const arr=v.hand; ntext('handCount',arr.length+' 枚'); $('hand').replaceChildren();
    for(const c of arr){const b=button('', '',()=>cardDetail(c.uid),'card'+(c.ok?'':' unavailable'));b.dataset.uid=String(c.uid);
      b.setAttribute('aria-label',c.name+'、'+costText(c)+'、'+(c.ok?'発動可能':'発動不可：'+(c.reason||'条件不足'))+'。詳細を開く');
      const frame=el('span','frame'); append(frame,img(c.art),el('span','id',c.id+' / '+c.category)); if(!c.ok) frame.append(el('span','lock','使用不可'));
      append(b,frame,el('span','name cb-card-title',c.name),el('span','cost',costText(c)));$('hand').append(b);
    }
    if(!arr.length)$('hand').append(el('p','empty','今期の手札はありません。'));
    if(arr.length===5){
      const p=button('deskGuide','',showHelp,'desk-guide');p.setAttribute('aria-label','当直メモ：遊び方を開く');
      append(p,el('small','','DESK NOTE'),el('strong','','当直メモ'),el('span','','通知を読むだけなら、工数はかからない。'),el('i','','手帳を開く ↗'));$('hand').append(p);
    }
  }
  function alertState(a){if(!a.investigated||!a.result)return '未調査';if(!a.result.genuine)return '誤報';return a.result.responded?'封じ込め済み':'要対処';}
  function alertEntry(a,compact=false) {
    const b=button('','',()=>alertDetail(a.id),compact?'alert-line':'record');b.dataset.alert=String(a.id);
    const cost=!a.investigated?'調査 工数'+v.investigateCost:a.result?.genuine&&!a.result.responded?'封じ込め 工数1':'対応不要';
    b.classList.toggle('needs-response',alertState(a)==='要対処');
    append(b,el('small','','第'+a.round+'期 '+a.id+' ／ '+alertState(a)),el('strong','',a.title),el('span','',compact?cost:a.clue+'　'+cost));
    if(compact)b.append(el('em','clue',a.clue));return b;
  }
  function render(){
    if(v.over){renderReport();return;}screen('board');
    ntext('lastEntry',logText(v.log.at(-1))||'当直を開始しました。');
    ntext('round',String(v.round).padStart(2,'0')); ntext('operation',String(v.round).padStart(2,'0')); ntext('remaining','残り'+v.roundsLeft+'期'); $('round').parentElement.setAttribute('aria-label','第'+v.round+'期、年度末まで'+v.roundsLeft+'期');
    $('ticks').replaceChildren(...Array.from({length:12},(_,i)=>el('i',i<v.round?'on':'')));
    for(const [id] of dim)ntext(id,v[id]);
    ntext('eventName',v.event?.name||'環境札なし');
    if(v.event?.id){$('eventArt').src=v.event.art||('assets/illustrations/'+v.event.id+'.svg');}
    ntext('observed',v.observed?.band?('第'+v.observed.round+'期・'+v.observed.band):'未観測');
    const all=v.alerts || [], pending=all.filter(a=>!a.investigated);
    const confirmed=all.filter(a=>a.investigated&&a.result?.genuine&&!a.result.responded);
    const order=[...confirmed,...pending.slice().reverse()];
    ntext('queueSummary','未調査 '+pending.length+'件　要対処 '+confirmed.length+'件');
    const box=$('alerts'),scroll=box.scrollTop;box.replaceChildren(...order.map(a=>alertEntry(a,true)));
    if(!order.length)box.append(el('p','empty','未解決の警報はありません。'));
    box.scrollTop=scroll;
    ntext('reserve',v.emergencyUsed?'緊急停止枠：使用済み':'緊急停止枠：残り1回');
    $('reserve').setAttribute('aria-label',$('reserve').textContent+'。使える条件を確認');
    ntext('installedCount',(v.installed||[]).length);renderHand();
    const cmd=$('end').parentElement;cmd.classList.toggle('warning',!!v.endWarning);
    ntext('decisionType',v.endWarning?'要判断 ／ 終期警告':'SHIFT DECISION');
    const alternate=v.hand.some(c=>c.requiresAlert&&c.ok);
    const guide=confirmed.length&&v.effort>=1?'要対処の警報を開くと、工数1で封じ込められます。':
      pending.length&&v.effort>=v.investigateCost?'未調査の警報あり。読むのは無料、調査は工数'+v.investigateCost+'。':
      pending.length&&alternate?'通常調査の工数は不足。手札の調査札は使えます。':
      !v.effort?'残工数0。記録を確認して、今期を締めましょう。':
      pending.length?'通常調査には工数'+v.investigateCost+'必要。手札を使うか次の期へ。':'手札で対策を整えるか、次の期へ。';
    ntext('decision',v.endWarning||guide);
    $('end').classList.toggle('warning-btn',!!v.endWarning);
  }
  function showHelp(){
    open('FIELD GUIDE / 当直手帳','遊び方');
    body.append(para('目標は、情報漏洩を起こさず全12期の当直を終えること。警報が出たことと、実際に何かが起きたことは別です。'));
    const steps=[['1　通知の表を読む','警報の件名と手掛かりは無料で読めます。調査すると裏の事情が分かります。本物なら追加の工数で封じ込められます。'],['2　その場の対処か、仕組みを変えるか','手札をタップすると効果・費用・使用条件を確認できます。今期の工数と、一年共通の予算は別の資源です。予算の定期補充は四半期の頭だけです。導入済みの対策は卓に残ります。'],['3　年度末まで現場を回す','利便性を削りすぎると非公式な運用（シャドーIT）が広がります。「最終観測」は過去に確認した帯域で、いまの侵入度ではありません。'],['連携札の使いどころ','手札の連携札を開くと、組み合わせが今成立するかを確認できます。例えば先に全社記録を観測してから《同席レビュー》を使うと、工数1が戻ります。'],['4　期を締める','次の期に進む前に、このままで漏洩が確定する場合は警告が出ます。年度に一度の緊急停止は、残工数に関係なく使えます。']];
    for(const [h,p] of steps)append(body,el('h3','',h),para(p));
    notice('これは架空の会社の運用を題材にしたカードゲームです。実際のインシデント対応手順ではありません。');
    actions.append(button('helpClose','卓に戻る',close,'primary'));
  }
  function settings(){
    open('CONSOLE / 操作設定','当直卓の設定');notice('端末で「動きを減らす」を選んでいる場合、ここでオンにしても演出は動きません。');
    append(actions,button('motion','演出の動き：'+(motion?'オン':'オフ'),()=>{motion=!motion;try{localStorage.setItem('secops-motion',motion?'on':'off')}catch(_){}feedback?.clear();freshMoments();settings();}),button('restart','最初から遊ぶ',restartConfirm));
  }
  function restartConfirm(){open('CONSOLE / 再開','今の年度を終了しますか？');body.append(para('現在の手札と当直記録は引き継がれません。新しい配牌で第1期から始まります。'));append(actions,button('cancelRestart','戻る',close),button('confirmRestart','新しい年度を始める',start,'primary'));}
  function eventDetail(){open('ENVIRONMENT / 今期の環境',v.event?.name||'環境札なし');if(v.event?.id){const p=el('div','card-hero');p.append(img(v.event.art||'assets/illustrations/'+v.event.id+'.svg'));body.append(p);}body.append(para(v.event?.desc||'今期に追加の環境情報はありません。'));actions.append(button('eventClose','確認した',close,'primary'));}
  function reserveInfo(){
    open('ANNUAL RESERVE / 年度の備え','緊急停止枠');
    insertReadout({effects:[{label:v.emergencyUsed?'今年度は使用済み':'今年度は残り1回',tone:v.emergencyUsed?'neutral':'warning'}], notes:['このまま締めると漏洩が確定する時だけ、締めの確認画面から選べます。工数・予算は不要、利便性は3低下。今期をしのぐ措置で、翌期までは守りません。']});
    if(v.canEmergency)actions.append(button('openWarning','締めの確認へ',endTurn,'primary warning-btn'));
    actions.append(button('reserveClose','卓に戻る',close));
  }
  function controls(){open('CONTROLS / 継続対策','導入済みの対策');const set=v.installed||[];if(!set.length)body.append(para('継続中の対策はありません。手札から導入するとここに残ります。'));else{insertReadout({effects:set.map(name=>({label:name,detail:Object.values(window.SecurityCards.defs).find(d=>d.name===name)?.desc||'',tone:'good'}))});}actions.append(button('controlClose','戻る',close));}
  function log(){open('OPERATIONS LOG / 引継ぎ','当直記録');const logs=v.log||[];if(!logs.length)body.append(para('まだ記録はありません。'));[...logs].reverse().forEach(a=>{const r=el('div','record');append(r,el('small','','第'+a.round+'期'),el('span','',logText(a)));body.append(r);});}
  function allAlerts(){open('INBOX / 受信履歴','警報受信箱');body.append(para('件名と手掛かりを照合して、今期の工数を使うか決めよう。'));if(!v.alerts.length)body.append(para('受信した警報はありません。'));[...v.alerts].reverse().forEach(a=>body.append(alertEntry(a)));actions.append(button('inboxClose','卓に戻る',close));}
  function alertDetail(id){
    const a=v.alerts.find(x=>x.id===id);if(!a){allAlerts();return;}
    open('INBOX / 警報票',a.title);pills('第'+a.round+'期',alertState(a));append(body,el('h3','','表 ／ 通知の手掛かり'),para(a.clue));
    if(a.investigated && a.result){
      append(body,el('h3','','裏 ／ 調査結果'),para((a.result.genuine?'本物。':'誤報。')+a.result.cause));
      if(a.result.genuine&&!a.result.responded){
        notice('この警報を完了にする操作です（工数1）。手札の「隔離」は全体の被害を抑えますが、個別の警報は完了になりません。');const b=button('respond','封じ込める（工数1）',()=>act(()=>game.respond(id),'封じ込め完了',{after:()=>alertDetail(id),tone:'good',major:true}),'primary');b.disabled=!a.respondOk;actions.append(b);if(b.disabled)notice('工数が不足しています。','notice');
      }else notice(a.result.responded?'この警報には対処済みです。':'この警報に封じ込めは不要です。');
    }else{
      notice('裏面は未確認。調査で工数'+v.investigateCost+'を使います。通知を読むだけなら無料です。');
      const b=button('investigate','調査する（工数'+v.investigateCost+'）',()=>act(()=>game.investigate(id),'調査が完了しました',{after:()=>alertDetail(id),detail:vv=>alertState(vv.alerts.find(x=>x.id===id))}),'primary');b.disabled=!a.investigateOk;actions.append(b);if(b.disabled)notice('今期の工数が足りません。調査札の費用も確認できます。','notice');
    }
    append(actions,button('backToInbox','全履歴を見る',allAlerts),button('ticketClose','卓に戻る',close));
  }
  function cardDetail(uid){
    const c=v.hand.find(x=>x.uid===uid);if(!c)return;
    open('RESPONSE CARD / '+c.id,c.name);const hero=el('div','card-hero');hero.append(img(c.art));body.append(hero);pills(c.category,'工数 '+c.effortCost,'予算 '+c.budgetCost);
    body.append(para(c.desc));const conditions={
      H1:[v.observed.round===v.round,'今期に全社記録を観測'],H2:[v.shift.responded,'今期に本物の警報を封じ込め'],
      H3:[v.installed.includes(window.SecurityCards.defs.A5.name),'バックアップ導入済み'],H4:[v.event.id==='G7','今期は認証障害'],
      H5:[v.convenience<=4,'使用前の利便性が4以下'],H6:[v.shift.heard,'今期に現場ヒアリング']};
    if(conditions[c.id]){const [met,why]=conditions[c.id];insertReadout({effects:[{label:met?'連携条件成立':'連携条件は未成立',detail:why,tone:met?'good':'neutral'}]});}
    if(c.ok){
      const changes=[{label:'工数',before:v.effort,after:v.effort-c.effortCost},{label:'予算',before:v.budget,after:v.budget-c.budgetCost}];
      insertReadout({changes,notes:changes.some(x=>x.before!==x.after)?['支払い直後の見込み（札の効果を除く）']:[]});
    }if(c.id==='C1')notice('隔離は全体の被害を抑える札です。調査済みの本物の警報を完了にするには、その警報票で「封じ込める」を選びます。');if(!c.ok)notice(c.reason||'この状況では発動できません。','notice');
    let select;
    if(c.requiresAlert){const label=el('label','select-label','調査する警報');label.htmlFor='target';select=el('select');select.id='target';const prompt=el('option','','対象を選んでください');prompt.value='';select.append(prompt);
      for(const a of v.alerts.filter(a=>!a.investigated)){const o=el('option','','第'+a.round+'期：'+a.title);o.value=String(a.id);select.append(o);} append(body,label,select);}
    const b=button('activate','この札を使う',()=>{
      const target=select?v.alerts.find(a=>String(a.id)===select.value)?.id:undefined;
      act(()=>game.play(uid,target),c.name,{tone:'neutral',major:true,detail:vv=>target?(vv.alerts.find(a=>a.id===target)?.title+'：'+alertState(vv.alerts.find(a=>a.id===target))):logText(vv.log.at(-1))});
    },'primary');const state=()=>{b.disabled=!c.ok||!!(select&&!select.value);};if(select)select.onchange=state;state();append(actions,button('cancelCard','戻る',close),b);
  }
  function endTurn(){
    if(!v.endWarning){advance();return;}
    open('DECISION / 終期警告','このまま締めますか？');notice(v.endWarning,'notice');body.append(para('対処せず締めるとこの年度は終了します。手札や調査に戻ることもできます。'));
    if(v.canEmergency) {notice('年度に一度の緊急停止：工数と予算を使わず危機を回避しますが、現場の利便性が3下がります。');
      actions.append(button('emergency','現場を緊急停止する',()=>act(()=>game.emergency(),'緊急停止を実施',{major:true,tone:'warning'}),'primary warning-btn'));}
    append(actions,button('backToDesk','卓に戻る',close),button('confirmEnd','対処せず締める',advance));
  }
  function advance(){act(()=>game.end(),'次の勤務へ',{detail:vv=>'第'+vv.round+'期　'+(vv.event?.name||'')});}
  function renderReport(){
    screen('result');const r=v.result;ntext('endingTitle',r.title);ntext('endingReason',r.reason);document.title='年次報告｜情報セキュリティカードバトル';
    const f=$('finalStats');f.replaceChildren();for(const [label,val] of [['到達','第'+v.round+'期'],['最終侵入度',r.invasion],['利便性',v.convenience],['残予算',v.budget]]){const cell=el('div');append(cell,el('dt','',label),el('dd','',val));f.append(cell);}
    const hist=r.history||[],chart=$('chart');chart.replaceChildren();chart.setAttribute('role','img');chart.setAttribute('aria-label','侵入度の推移。最終値 '+r.invasion+'。詳細は「時系列を読む」。');
    // Group by periods for a small-screen chart. The table includes every change without sampling.
    const per=new Map();for(const h of hist)per.set(h.round,h.value);for(const [round,value] of per){const bar=el('i');bar.style.height=Math.max(2,Math.min(100,value))+'%';bar.title='第'+round+'期：'+value;chart.append(bar);}
    const last=[...hist].reverse().find(h=>Number.isFinite(h.from));
    if(last) ntext('lastShift','第'+last.round+'期の締め：'+last.from+' → '+last.value+'。'+tally(last));
    const a=r.answers||[];ntext('answerCount','全'+a.length+'件 ／ 本物 '+a.filter(x=>x.genuine).length+'件 ／ 誤報 '+a.filter(x=>!x.genuine).length+'件');
  }
  function review(){open('DEBRIEF / 全件開示','警報の答え合わせ');const a=v.result.answers||[];if(!a.length)body.append(para('この年度に警報はありませんでした。'));for(const x of a){const r=el('div','record');append(r,el('small','','第'+x.round+'期　'+(x.genuine?'本物':'誤報')+'　'+(x.responded?'封じ込め済み':x.investigated?'調査済み':'当時は未調査')),el('strong','',x.title),el('span','','表：'+x.clue),el('span','','裏：'+x.cause));body.append(r);}}
  function tally(h){
    const fields=[['環境','eventLoad'],['シャドーIT','shadowLoad'],['手札・現場負担','deskLoad'],['未対応の警報','caseLoad']];
    const parts=fields.filter(([,k])=>h[k]>0).map(([name,k])=>name+'＋'+h[k]);
    if(h.guard>0)parts.push('防御枠 '+h.guard);
    return parts.length?'内訳：'+parts.join('、')+'。':'追加の負荷なし。';
  }
  function history(){open('DEBRIEF / 監査記録','侵入度の時系列');for(const h of v.result.history||[]){const r=el('div','record');append(r,el('small','','第'+h.round+'期　侵入度 '+h.value),el('span','',h.label),Number.isFinite(h.from)&&el('span','',tally(h)));body.append(r);}}
  $('start').onclick=start;$('newGame').onclick=()=>{document.title='情報セキュリティカードバトル｜情シス当直室';start();};
  $('introHelp').onclick=showHelp;$('help').onclick=showHelp;$('settings').onclick=settings;$('event').onclick=eventDetail;$('alertList').onclick=allAlerts;$('controls').onclick=controls;$('reserve').onclick=reserveInfo;$('log').onclick=log;$('end').onclick=endTurn;$('review').onclick=review;$('history').onclick=history;
})();
