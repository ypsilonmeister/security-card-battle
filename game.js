'use strict';
/* One engine state machine. Rules write only through its resource/zone API.
 * The append-only journal & trace below are receipts, never inputs to a rule.
 * This is a local fictional game, not a secure protocol or an incident guide. */
(function(root){
  const node=typeof module!=='undefined'&&module.exports;
  const {createGame}=node?require('./engine/engine.js'):root.CardBattleEngine;
  const {defs}=node?require('./cards.js'):root.SecurityCards;
  const LAST=12, MAX_ALERT=64, bands=['偵察','侵入','横展開','持ち出し'];
  const band=v=>v>=85?3:v>=60?2:v>=30?1:0;
  const bounded=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  const setup=['A1','A2','A4','A5','C4','E1'];
  const kinds=['','標的型メール','ランサムウェア','サプライチェーン汚染','内部のうっかり','不審なログインアラート','ベンダーからの脆弱性通知','認証サービス障害'];
  const titles=['受付記録がいつもと違う','共有棚の動きが重なった','夜間作業の確認依頼','同じ窓口に二つの連絡'];
  const fronts=['予定変更の申請が一件ある。','同じ時間帯に別部署からも連絡がある。','当番表に印はあるが、引継ぎ欄は空白。','担当者の返事と受付の時刻がずれている。'];
  const backTrue=['委託先に確認すると、この処理は依頼されていなかった。','二部署の照会記録は同じ未承認の利用を指していた。','夜勤の担当者は該当の処理をしていなかった。','記録を突き合わせると、依頼のない利用が一件残った。'];
  const backFalse=['事前申請された通常作業の時間変更だった。','正規の棚卸しを二つの部署が別々に報告していた。','引継ぎ欄は未記入だったが、当番の交代は承認済みだった。','問い合わせ窓口の時計がずれた、通常の処理だった。'];
  const fail=reason=>({ok:false,reason}), success=()=>({ok:true});
  function create(options={}){
    const explicit=options.seed!=null;
    const seed=explicit?(Number(options.seed)>>>0):((Date.now()^Math.floor(Math.random()*0x100000000))>>>0);
    const journal=[], trace=[];
    const say=(g,text)=>journal.push({round:g.state.turn,text});
    const moment=(g,kind,title,detail)=>journal.push({round:g.state.turn,text:title+'：'+detail,kind,title,detail});
    const receipt=(g,label,extra={})=>trace.push({round:g.state.turn,value:r(g,'invasion'),label,...extra});
    const r=(g,k)=>g.getResource(g.currentPlayer(),k);
    const put=(g,k,n)=>g.setResource(g.currentPlayer(),k,n);
    const add=(g,k,n)=>g.addResource(g.currentPlayer(),k,n);
    const hand=g=>g.currentPlayer().zones.hand;
    const active=(g,id)=>r(g,'has'+id)===1;
    const rand=(g,n)=>Math.floor(g.rng()*n);
    const hasHand=(g,id)=>hand(g).some(x=>x.defId===id);
    // Each alert is engine-owned: round / event / front / genuine bit / stage.
    // All printed clues can be either true or false. A dated observation does
    // not silently track the live band and one case never resolves its peers.
    const key=i=>'alert'+i;
    function alert(g,i){
      const code=r(g,key(i)),stage=code%10, genuine=Math.floor(code/10)%10===1;
      const f=Math.floor(code/100)%10,e=Math.floor(code/1000)%10,round=Math.floor(code/10000);
      return {id:'N'+i,round,title:titles[f],clue:fronts[f],genuine,
        cause:kinds[e]+'の照会：'+(genuine?backTrue:backFalse)[f],investigated:stage>0,responded:stage===2};
    }
    function idx(g,id){
      const m=/^N([1-9]\d*)$/.exec(typeof id==='string'?id:'');const i=m?Number(m[1]):0;
      return i<=r(g,'count')?i:0;
    }
    function each(g){return Array.from({length:r(g,'count')},(_,n)=>alert(g,n+1));}
    function newAlert(g){
      const i=r(g,'count')+1;if(i>MAX_ALERT)throw Error('alert capacity exceeded');
      const prob=[.14,.43,.71,.88][band(r(g,'invasion'))];
      const genuine=g.rng()<prob,roll=g.rng();
      const f=genuine?(roll<.13?0:roll<.56?1:roll<.76?2:3):(roll<.46?0:roll<.61?1:roll<.85?2:3);
      put(g,key(i),g.state.turn*10000+r(g,'event')*1000+f*100+(genuine?10:0));
      put(g,'count',i);
    }
    function observe(g){
      const b=band(r(g,'invasion'));put(g,'observedBand',b);put(g,'observedRound',g.state.turn);
      if(b===0&&r(g,'handledAfterEntry'))put(g,'verified',1);
      say(g,'全社の記録を確認：'+bands[b]+'（第'+g.state.turn+'期の観測）。');
    }
    function openAlert(g,i){
      add(g,key(i),1);const a=alert(g,i);
      say(g,a.id+' '+(a.genuine?'要対応':'誤検知')+'：'+a.cause);
    }
    function mitigate(g,n,label){
      // Repair accumulated impact immediately; unused capacity guards tonight.
      const old=r(g,'invasion');put(g,'invasion',old-n);add(g,'guard',Math.max(0,n-old));
      if(r(g,'invasion')!==old)receipt(g,label,{from:old});
    }
    function cost(g,d){
      const paper=r(g,'paper')&&['C1','C2','C4'].includes(d.id);
      return {effort:Math.max(0,d.effort-(paper?1:0)),budget:d.budget};
    }
    function reason(g,d){
      if(g.state.over)return '年度の記録は確定しました';
      if(d.permanent&&active(g,d.id))return 'すでに導入済みです';
      if(d.requiresAlert&&!each(g).some(a=>!a.investigated))return '未調査の警報がありません';
      const c=cost(g,d),e=c.effort-r(g,'effort'),b=c.budget-r(g,'budget');
      if(e>0&&b>0)return '工数があと'+e+'、予算があと'+b+'必要です';
      if(e>0)return '工数があと'+e+'必要です';if(b>0)return '予算があと'+b+'必要です';
      return '';
    }
    function move(g,from,to,n){if(n)g.applyEffect({op:'card.move',from,to,which:'last',amount:n},g.currentPlayer());}
    function take(g,from,to,test){
      const z=g.currentPlayer().zones[from],i=z.findIndex(test);if(i<0)return false;
      const top=z.length-1-i;move(g,from,'buffer',top);move(g,from,to,1);move(g,'buffer',from,top);return true;
    }
    function desk(g,ctx,e,opts){
      const id=e.id,d=defs[id],fees=cost(g,d);
      add(g,'effort',-fees.effort);add(g,'budget',-fees.budget);
      if(r(g,'paper')&&['C1','C2','C4'].includes(id))put(g,'paper',0);
      if(d.permanent)put(g,'has'+id,1);
      say(g,'《'+d.name+'》'+(d.permanent?'を導入した。':'を使用した。'));
      switch(id){
      case 'A1':add(g,'convenience',-1);break;
      case 'A2':case 'A5':case 'C4':break;
      case 'A3':put(g,'patchedUntil',g.state.turn+1);break;
      case 'A4':add(g,'convenience',-2);break;
      case 'B1':observe(g);break;
      case 'B2':case 'B3':openAlert(g,idx(g,opts.alertId));if(id==='B3')observe(g);break;
      case 'C1':mitigate(g,active(g,'C4')?18:12,d.name);add(g,'convenience',-1);break;
      case 'C2':mitigate(g,23,d.name);add(g,'convenience',-4);add(g,'aftercare',6);break;
      case 'C3':put(g,'paper',1);break;
      case 'D1':add(g,'budget',1);break;
      case 'D2':put(g,'posted',1);break;
      case 'D3':put(g,'trainedUntil',g.state.turn+(r(g,'posted')?3:2));if(!r(g,'posted'))add(g,'convenience',-1);put(g,'posted',0);break;
      case 'E1':add(g,'convenience',3);break;
      case 'E2':put(g,'heard',1);add(g,'convenience',1);add(g,'shadow',-2);break;
      case 'E3':add(g,'convenience',3);add(g,'shadow',-1);break;
      case 'E4':add(g,'convenience',2);if(take(g,'hand','discard',c=>c.defId==='F3'))say(g,'私物PCを予備機と交換した。');add(g,'shadow',-1);break;
      case 'H1':
        openAlert(g,idx(g,opts.alertId));
        if(r(g,'observedRound')===g.state.turn){add(g,'effort',1);moment(g,'combo','同席者が引き取った','今期の観測記録を共有。調査に払った工数1が戻った。');} break;
      case 'H2':{
        observe(g);const before=r(g,'convenience');
        if(r(g,'respondedThisShift')){add(g,'convenience',2);if(r(g,'convenience')>before)moment(g,'combo','一件落着の報告会','今期の封じ込めを現場に説明。利便性 '+before+'→'+r(g,'convenience')+'。');} break;}
      case 'H3':{
        const drilled=active(g,'A5');mitigate(g,drilled?16:8,d.name);
        if(drilled){add(g,'convenience',1);moment(g,'power','帳票、復元できました','バックアップの訓練が通し稽古につながり、復旧の効き目が倍になった。');}break;}
      case 'H4':{
        const outage=r(g,'event')===7;add(g,'convenience',outage?3:1);
        if(outage){mitigate(g,7,d.name);moment(g,'combo','紙の窓口、開きます','認証障害の日に別の受付を確保。窓口の混乱を抑えた。');}break;}
      case 'H5':{
        const before=r(g,'convenience');mitigate(g,6,d.name);
        if(before<=4){add(g,'convenience',2);add(g,'shadow',-1);moment(g,'combo','応援、到着','現場に二人戻った。利便性 '+before+'→'+r(g,'convenience')+'。');}break;}
      case 'H6':
        add(g,'convenience',1);
        if(take(g,'hand','discard',c=>c.defId==='F1'||c.defId==='F3'))say(g,'手札の備品を一件回収した。');
        if(r(g,'heard')){add(g,'budget',1);add(g,'shadow',-1);moment(g,'combo','返却場所はここです','ヒアリングで置き場所が決まり、返却分の予算1が戻った。');}break;
      case 'F1':case 'F2':break;
      case 'F3':add(g,'shadow',-1);break;
      default:throw Error('unknown '+id);
      }
    }
    function env(g,ctx,e){
      const k=Number(e.id.slice(1));put(g,'event',k);
      // Roll once before the decision. Rendering or previewing never rolls.
      put(g,'noise',rand(g,4));
      if(k===7&&active(g,'E1')){add(g,'convenience',-2);say(g,'認証窓口に行列。利便性−2。');}
      say(g,'朝の引継ぎ：《'+defs[e.id].name+'》。');
      newAlert(g);if(active(g,'A2'))newAlert(g);
      say(g,active(g,'A2')?'通常の受付1件と、EDRによる追加照会1件を受信した。':'通常の受付で警報を1件受信した。');
    }
    function project(g){
      const k=r(g,'event'),old=r(g,'invasion'),conv=r(g,'convenience');
      const shadow=bounded(r(g,'shadow')+(conv<=2?2:conv<=4?1:0)+(hasHand(g,'F3')?1:0),0,6);
      let event=[0,10,18,12,7,7,12,5][k]+r(g,'noise')+(g.state.turn>=7?2:0);
      if(active(g,'A1'))event-=3;
      if(active(g,'E1')&&active(g,'A1')&&k!==7)event-=1;
      if(active(g,'A4')&&(k===2||k===3))event-=9;
      if(active(g,'A5')&&k===2)event-=14;
      if(r(g,'patchedUntil')>=g.state.turn&&(k===3||k===6))event-=10;
      if(r(g,'trainedUntil')>=g.state.turn&&k===1)event-=10;
      if(k===7&&active(g,'E1'))event+=8;
      const incident=(hasHand(g,'F1')?1:0)+(hasHand(g,'F2')?2:0);
      // Unconfirmed genuine cases keep a short tail; false alarms cost only
      // the time spent investigating. Never expose this component until audit.
      const cases=Math.min(6,2*each(g).filter(a=>a.genuine&&!a.responded&&g.state.turn-a.round<=1).length);
      const field=shadow*2,guard=r(g,'guard'),aftercare=r(g,'aftercare');
      const change=Math.max(0,Math.max(0,event)+field+incident+cases+aftercare-guard);
      return {old,predicted:bounded(old+change,0,100),shadow,eventLoad:Math.max(0,event),shadowLoad:field,deskLoad:incident+aftercare,caseLoad:cases,guard};
    }
    function settle(g){
      const x=project(g),before=r(g,'shadow');
      put(g,'shadow',x.shadow);
      if(x.shadow>before){const causes=[r(g,'convenience')<=4?'現場の利便性低下':'',hasHand(g,'F3')?'《私物PCで仕事》の持ち越し':''].filter(Boolean);
        say(g,causes.join('・')+'のため、シャドーIT '+before+'→'+x.shadow+'。');
        if(!hasHand(g,'F3')&&x.shadow>before&&r(g,'convenience')<=4)g.giveCard(g.currentPlayer().id,'F3','deck');}
      put(g,'invasion',x.predicted);
      receipt(g,kinds[r(g,'event')]+'／現場の締め',{from:x.old,eventLoad:x.eventLoad,shadowLoad:x.shadowLoad,deskLoad:x.deskLoad,caseLoad:x.caseLoad,guard:x.guard});
      if(x.predicted<100&&band(x.predicted)>band(x.old)){
        newAlert(g);say(g,'追加の照会が一件届いた。全社の観測記録はまだ更新されていない。');
      }
      if(g.state.turn===LAST)put(g,'audit',1);
    }
    function prepare(g){
      const t=g.state.turn,p=g.currentPlayer();
      if(t===1){g.giveCard(p.id,'B1','hand');g.giveCard(p.id,'C1','hand');receipt(g,'年度開始');}
      else{
        // One oldest ordinary ticket rotates even if the player could not pay
        // for anything. Accident cards instead require an explicit resolution.
        const outgoing=hand(g).find(c=>!c.defId.startsWith('F'));
        if(take(g,'hand','discard',c=>!c.defId.startsWith('F')))say(g,'引継ぎで古い通常札《'+defs[outgoing.defId].name+'》を手放した。');
        g.drawCards(p,Math.min(5-hand(g).length,p.zones.deck.length));
      }
      for(const k of ['guard','aftercare','respondedThisShift','heard'])put(g,k,0);
      const priorEffort=r(g,'effort');put(g,'effort',3);
      if(t>1 && priorEffort!==3)say(g,'新しい勤務の工数：'+priorEffort+'→3。');
      if([1,4,7,10].includes(t)){add(g,'budget',3);say(g,'四半期の予算＋3。');}
    }
    const res={invasion:[0,100],effort:[0,3],budget:[0,99],convenience:[0,10,7],shadow:[0,6],
      observedBand:[0,3],observedRound:[0,LAST],count:[0,MAX_ALERT],event:[0,7],noise:[0,9],
      guarded:[0,1],guard:[0,999],aftercare:[0,99],trainedUntil:[0,20],patchedUntil:[0,20],
      handledAfterEntry:[0,1],verified:[0,1],respondedThisShift:[0,1],heard:[0,1],paper:[0,1],posted:[0,1],audit:[0,1]};
    for(const id of setup)res['has'+id]=[0,1];
    for(let i=1;i<=MAX_ALERT;i++)res[key(i)]=[0,999999];
    const deck=[],environmentDeck=[];
    for(const d of Object.values(defs)){
      if(d.replaces)continue;
      const swap=Object.values(defs).find(x=>x.replaces===d.id);
      const count=d.copies+(swap?1:0)-(['B1','C1'].includes(d.id)?1:0);
      for(let i=0;i<count;i++)(d.id.startsWith('G')?environmentDeck:deck).push(swap&&i===count-1?swap.id:d.id);
    }
    const rules={resources:Object.entries(res).map(([id,[min,max,initial=0]])=>({id,min,max,initial})),deck,environmentDeck,initialHand:3,handLimit:5,
      playerZones:['deck','hand','field','discard','buffer'],phases:[{id:'prepare',actor:'current'},{id:'morning',actor:'environment',oncePerRound:true},{id:'desk',actor:'current'},{id:'close',actor:'current'}],
      handlers:{card:desk,environment:env},hooks:{onPhaseEnter(g,phase){if(phase.id==='prepare')prepare(g);if(phase.id==='close')settle(g);}},
      winConditions:[{id:'leak',check:s=>s.players[0].resources.invasion>=100?{winner:'all-lose'}:null},{id:'fiscal',check:s=>s.players[0].resources.audit?{winner:'office'}:null}]};
    const g=createGame({rules,cardDefs:defs,players:[{id:'office',name:'情報システム部'}],seed});
    const advance=()=>{while(!g.state.over&&g.currentPhase().id!=='desk')g.advancePhase();};
    g.start();advance();
    function play(uid,alertId){
      if(g.state.over)return fail('年度の記録は確定しました');
      const c=hand(g).find(x=>x.uid===uid);if(!c)return fail('その札は手札にありません');
      const d=defs[c.defId],why=reason(g,d);if(why)return fail(why);
      if(d.requiresAlert){const i=idx(g,alertId);if(!i||alert(g,i).investigated)return fail('未調査の警報を一件選んでください');}
      return g.playCard('office',uid,{alertId});
    }
    const investigateCost=()=>active(g,'A2')?1:2;
    function investigate(id){
      if(g.state.over)return fail('年度の記録は確定しました');
      const i=idx(g,id);if(!i||alert(g,i).investigated)return fail('未調査の警報を一件選んでください');
      if(r(g,'effort')<investigateCost())return fail('調査には工数'+investigateCost()+'が必要です');
      add(g,'effort',-investigateCost());openAlert(g,i);return success();
    }
    function respond(id){
      if(g.state.over)return fail('年度の記録は確定しました');
      const i=idx(g,id),a=i&&alert(g,i);if(!a||!a.investigated||!a.genuine||a.responded)return fail('調査済みで未対処の本物の警報を選んでください');
      if(r(g,'effort')<1)return fail('個別対応には工数1が必要です');
      add(g,'effort',-1);add(g,key(i),1);put(g,'respondedThisShift',1);
      if(r(g,'invasion')>0)put(g,'handledAfterEntry',1);
      mitigate(g,active(g,'C4')?15:10,a.id+' 個別対応');
      say(g,a.id+' の対象を確認して対応した。再確認はログの精査で。');return success();
    }
    function warned(){return !g.state.over&&project(g).predicted>=100;}
    function emergency(){
      if(!warned())return fail('重大警告が出ていません');
      if(r(g,'guarded'))return fail('年度の緊急停止は使用済みです');
      put(g,'guarded',1);add(g,'convenience',-3);
      mitigate(g,22,'緊急停止');
      // A full stop must actually give the player tonight back, including the
      // shadow-IT consequence of its own convenience loss. No immunity later.
      const x=project(g);
      if(x.predicted>=100)add(g,'guard',x.old+x.eventLoad+x.shadowLoad+x.deskLoad+x.caseLoad-x.guard-99);
      say(g,'緊急停止。現場を一部停止して点検した。利便性−3、今年度の緊急枠は使用済み。');return success();
    }
    function end(){if(g.state.over)return fail('年度の記録は確定しました');g.advancePhase();advance();return success();}
    function result(){
      if(!g.state.over)return null;
      const won=g.state.winner==='office',contained=!!r(g,'verified')&&band(r(g,'invasion'))===0;
      const equipped=(active(g,'A1')||active(g,'E1'))&&active(g,'A2')&&(active(g,'A5')||active(g,'C4'));
      const ending=!won?'leak':contained&&equipped?'both':contained?'containment':equipped?'equipped':'year';
      const titles={leak:'情報漏洩が発覚',year:'いつも通りの年度末',containment:'封じ込めを確認した年度末',equipped:'備えが根づいた年度末',both:'備えと封じ込めがそろった年度末'};
      const reason=won?'年度を最後まで守った。対応件数で年度の価値は変わらない。':'締めで情報漏洩が発覚した。記録からどの判断が効いたか振り返ろう。';
      return {ending,won,title:titles[ending],reason,invasion:r(g,'invasion'),contained:won&&contained,equipped:won&&equipped,
        history:trace.map(x=>({...x})),answers:each(g)};
    }
    function view(){
      const obs=r(g,'observedRound'), id='G'+r(g,'event'),d=defs[id],warn=warned(),over=g.state.over;
      return {...(explicit||over?{seed}:{}),round:g.state.turn,roundsLeft:over?0:LAST-g.state.turn+1,budget:r(g,'budget'),effort:r(g,'effort'),
        convenience:r(g,'convenience'),shadow:r(g,'shadow'),observed:{round:obs||null,band:obs?bands[r(g,'observedBand')]:null},
        alerts:each(g).map(a=>({id:a.id,round:a.round,title:a.title,clue:a.clue,investigated:a.investigated,
          investigateOk:!over&&!a.investigated&&r(g,'effort')>=investigateCost(),
          respondOk:!over&&a.investigated&&a.genuine&&!a.responded&&r(g,'effort')>=1,
          ...(a.investigated?{result:{genuine:a.genuine,cause:a.cause,responded:a.responded}}:{})})),
        shift:{heard:!!r(g,'heard'),responded:!!r(g,'respondedThisShift')},
        installed:setup.filter(x=>active(g,x)).map(x=>defs[x].name),investigateCost:investigateCost(),
        hand:hand(g).map(x=>{const d=defs[x.defId],costs=cost(g,d),why=reason(g,d);
          return {uid:x.uid,id:d.id,name:d.name,category:d.category,art:d.art,desc:d.desc,cost:costs,effortCost:costs.effort,
            budgetCost:costs.budget,ok:!why,reason:why,requiresAlert:!!d.requiresAlert};}),
        event:{id,name:d.name,desc:d.desc,art:d.art},endWarning:warn?'重大警告：このまま締めると情報漏洩が発覚します。':null,
        emergencyUsed:!!r(g,'guarded'),canEmergency:warn&&!r(g,'guarded'),over,result:result(),log:journal.map(x=>({...x}))};
    }
    return Object.freeze({view,play,investigate,respond,end,emergency});
  }
  const out={create};if(node)module.exports=out;root.Security=out;
})(typeof window==='undefined'?globalThis:window);
