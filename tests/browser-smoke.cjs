'use strict';
// Real UI input, natural seeded hands. No page-state injection or debug API.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createServer } = require('node:http');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..'), shots = process.env.SCREENSHOT_DIR;
const viewports = [[360, 740], [390, 844], [1363, 936]];
const mime = {'.html':'text/html', '.css':'text/css', '.js':'text/javascript', '.svg':'image/svg+xml', '.png':'image/png', '.json':'application/json'};
async function serve() {
  const server = createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404).end(); return;
    }
    res.setHeader('Content-Type', (mime[path.extname(file)] || 'application/octet-stream'));
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve,reject)=>server.once('error', reject).listen(0, '127.0.0.1', resolve));
  return {server, url: 'http://127.0.0.1:' + server.address().port + '/'};
}
async function snap(p, key) {
  if (!shots) return;
  fs.mkdirSync(shots, {recursive:true});
  await p.screenshot({path:path.join(shots, key + '.png')});
}
async function setup(browser,url,[width,height],seed) {
  const p = await browser.newPage({viewport:{width,height},screen:{width,height},isMobile:width<500,
    hasTouch:width<500,deviceScaleFactor:1,reducedMotion:'reduce'});
  p.setDefaultTimeout(4500);
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('requestfailed', r => errors.push(r.url()+': '+r.failure()?.errorText));
  p.on('response', r => { if(r.status()>=400 && !r.url().endsWith('/favicon.ico')) errors.push(r.status()+' '+r.url()); });
  await p.goto(url+(seed==null?'':'?seed='+seed));
  await p.locator('#start').waitFor();
  await snap(p, 'arrival-'+width);
  await p.locator('#start').click();
  await p.locator('#hand button[data-uid]').first().waitFor();
  return {p,errors};
}
async function inFrame(p,selectors) {
  const data = await p.evaluate(selectors=>{
    const d = document.documentElement;
    const rects = Array.from(document.querySelectorAll(selectors.join(','))).filter(el => el.checkVisibility())
      .map(el=>{const {left,top,right,bottom}=el.getBoundingClientRect(); return [el.id||el.textContent.slice(0,30),left,top,right,bottom];});
    return {w:innerWidth,h:innerHeight,sw:d.scrollWidth,sh:d.scrollHeight,rects};
  },selectors);
  const {width,height} = p.viewportSize();
  assert.equal(data.w,width,'mobile viewport meta missing');assert.equal(data.h,height);
  assert(data.sw<=width+1 && data.sh<=height+1, 'page scroll: '+JSON.stringify(data));
  assert(data.rects.length);
  for(const [id,l,t,r,b] of data.rects) assert(l>=-1 && t>=-1 && r<=data.w+1 && b<=data.h+1,'offscreen '+JSON.stringify([id,l,t,r,b,data.w,data.h]));
}
// Include alt text, title, aria-live/aria-label and data-* attributes, not just pixels.
async function noLeak(p) {
  const snapshots = await p.evaluate(()=> {
    const els = [...document.querySelectorAll('body *:not(script):not(style)')];
    return [...new Set(els.flatMap(e=> [
      ...[...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent),
      ...[...e.attributes].filter(a=>/^(title|alt|aria-|data-)/.test(a.name)).map(a=>a.name+'='+a.value)
    ]).filter(s=>s && s.trim()))];
  });
  const hidden = /(?:侵入度|内部値|intrusion(?:Level)?|secretLevel)(?:[：:=＝]|は現在|の現在値は|が|を|\s)\s*[+\-−]?\d+(?![\d〜～–])/i;
  for(const s of snapshots) {
    // A static loss threshold or band range in a rulebook is public, not a reading.
    const ruleSafe=s.replace(/(?:侵入度|内部値)(?:が|は|を)?\s*100(?:になると|に達(?:したら|すると)|に達した時)/g,'公開の敗北条件').replace(/(?:侵入度|内部値)(?:は|が)?[：:=＝\s]*\d+\s*[〜～–]\s*\d+/g,'公開の帯域幅');
    assert(!hidden.test(ruleSafe),'live secret number on screen/DOM: '+s);
  }
  const pills = await p.locator('.cb-feedback__label').allTextContents();
  assert(pills.every(x=>!/侵入|真偽|本物|誤検知/.test(x)), 'private delta in feedback: '+pills.join(', '));
}
async function assets(p) {
  const tree = d => fs.readdirSync(d,{withFileTypes:true})
     .flatMap(e=>e.isDirectory()?tree(path.join(d,e.name)):[path.join(d,e.name)]);
  const bases = ['assets','art','images'].map(k=>path.join(root,k)).filter(d=>fs.existsSync(d));
  const files = bases.flatMap(tree).filter(f=>/\.(svg|webp|png|jpg|jpeg)$/i.test(f)).map(f=>path.relative(root,f));
  assert(files.length,'no game artwork found');
  const broken = await p.evaluate(async files => (await Promise.all(files.map(file=>new Promise(done=>{
    const i=new Image();i.onload=()=>done(i.naturalWidth&&i.naturalHeight?null:file);i.onerror=()=>done(file);i.src=file;
  })))).filter(Boolean), files);
  assert.deepEqual(broken,[]);console.log('decoded original artworks:',files.length);return files.length;
}

const api=require('../game.js'), {action,inspect} = require('./play-policy.cjs');
const visibleBoard=['#end','#hand button','#alertList','#event','#reserve','#log','#help','#observed','.handover'];
const firstNum=s=>Number.parseInt(s,10);
async function board(p,v) {
  inspect(v);
  for(const k of ['round','effort','budget','convenience','shadow']) {
    const t=await p.locator('#'+k).textContent();
    assert.equal(firstNum(t),v[k],k+' display: '+t);
  }
  assert.deepEqual(await p.locator('#hand button[data-uid]').evaluateAll(els=>els.map(e=>e.dataset.uid)),v.hand.map(c=>String(c.uid)));
  assert((await p.locator('#remaining').textContent()).includes(String(v.roundsLeft)));
  const t=await p.locator('#observed').textContent();
  if(v.observed.band==null) assert.match(t,/未観測|未確認|観測なし|まだ/);
  else {assert(t.includes(v.observed.band));assert(t.includes(String(v.observed.round)));}
  assert.equal(Number(await p.locator('#operation').textContent()),v.round);
  const waiting=v.alerts.filter(a=>!a.investigated),confirmed=v.alerts.filter(a=>a.result?.genuine&&!a.result.responded);
  assert.deepEqual(await p.locator('#alerts [data-alert]').evaluateAll(xs=>xs.map(b=>b.dataset.alert)),
    [...confirmed,...waiting.slice().reverse()].map(a=>a.id),'desk must list every unresolved case, including older ones');
  const summary=await p.locator('#queueSummary').textContent();
  assert(summary.includes('未調査 '+waiting.length+'件')&&summary.includes('要対処 '+confirmed.length+'件'));
  for(const a of [...confirmed,...waiting].slice(0,2)){
    const txt=await p.locator('#alerts button[data-alert="'+a.id+'"]').textContent();
    assert(txt.includes(a.clue));assert(txt.includes(a.investigated?'封じ込め 工数1':'調査 工数'+v.investigateCost));
  }
  assert.equal((await p.locator('#reserve').textContent()).includes('使用済み'),v.emergencyUsed);
  if(!v.effort&&!v.endWarning)assert.match(await p.locator('#decision').textContent(),/残工数0/);
  const safe=await p.evaluate(()=>{
    const box=document.querySelector('#feedbackSlot .cb-feedback:not([hidden])');if(!box)return true;
    const rect=box.getBoundingClientRect(), host=document.querySelector('.handover').getBoundingClientRect();
    return getComputedStyle(box).position==='static' && rect.top>=host.top-1 &&
      host.top>=document.querySelector('.hand-panel').getBoundingClientRect().bottom-1 &&
      host.bottom<=document.querySelector('.commands').getBoundingClientRect().top+1;
  });
  assert(safe,'feedback must stay in its non-overlay area');
  await noLeak(p);
}
// The dialog's close event is asynchronous and the page moves focus in it, so let it run before the next step.
async function afterClose(p,action) {
  await p.evaluate(()=>{window.__dialogClosed=new Promise(r=>document.getElementById('dialog').addEventListener('close',()=>r(),{once:true}));});
  await action();
  await p.evaluate(()=>window.__dialogClosed);
}
async function closeDialog(p) {
  if(await p.locator('#dialog').isVisible()) await afterClose(p,()=>p.keyboard.press('Escape'));
  assert(!(await p.locator('#dialog').isVisible()),'Escape did not close the dialog');
}
async function endReport(p,v,key) {
  assert(v.over);await p.locator('#result').waitFor();
  assert.equal(await p.locator('#endingTitle').textContent(),v.result.title);
  assert((await p.locator('#finalStats').textContent()).includes(String(v.result.invasion)));
  await p.locator('#history').click();
  const history=await p.locator('#dialogBody').textContent();
  assert(history.includes(String(v.result.history.at(-1).value)));
  await closeDialog(p);await p.locator('#review').click();
  const review=await p.locator('#dialogBody').textContent();
  for(const a of v.result.answers){assert(review.includes(a.title),a.title);assert(review.includes(a.cause),a.cause);}
  await closeDialog(p);await snap(p,'ending-'+key);await p.locator('#newGame').click();
  assert(await p.locator('#start').isVisible()||await p.locator('#board').isVisible());
}
async function openAlert(p,id) {
  await p.locator('#alertList').click();
  await p.locator('#dialog button[data-alert="'+id+'"]').click();
}
async function clickAction(p,m,a,met,key) {
  const v=m.view(), [verb,...args]=a;
  if(verb==='investigate'||verb==='respond'){
    const id=args[0],old=v.alerts.find(x=>x.id===id);
    await openAlert(p,id);
    if(!old.investigated){
      await noLeak(p);assert(!(await p.locator('#respond').isVisible()));
      const surface=await p.locator('#dialog').evaluate(d=>({
        text:d.textContent,attrs:[...d.querySelectorAll('*')].flatMap(e=>Array.from(e.attributes,a=>a.name+'='+a.value)).join(' ')
      }));
      assert(surface.text.includes(old.clue));assert(!surface.text.includes('裏 ／ 調査結果'));
      assert(!/data-(?:genuine|truth|cause|invasion|risk)=/.test(surface.attrs));
      if(met.pre)met.pre.push({id,surface});
    }
    const btn=verb==='respond'?'#respond':'#investigate';assert(await p.locator(btn).isEnabled());await p.locator(btn).click();
    m[verb](id);
    const actual=m.view().alerts.find(x=>x.id===id);const text=await p.locator('#dialogBody').textContent();
    assert(actual.investigated);assert(text.includes(actual.result.cause),'missing investigated cause '+actual.result.cause);
    if(verb==='investigate') {met[actual.result.genuine?'trueRead':'falseRead']++;await snap(p,actual.result.genuine?'confirmed-alert':'false-alert');}
    else met.respond++;
    await closeDialog(p);
  } else if(verb==='play') {
    const card=v.hand.find(c=>c.uid===args[0]);
    await p.locator('#hand button[data-uid="'+card.uid+'"]').click();
    assert((await p.locator('#dialogTitle').textContent()).includes(card.name));await noLeak(p);
    if(card.requiresAlert){
      const options=await p.locator('#target option').evaluateAll(a=>a.map(x=>x.value));
      assert.deepEqual(options.filter(Boolean),v.alerts.filter(a=>!a.investigated).map(a=>a.id));
      assert(!(await p.locator('#activate').isEnabled()),'investigation card must ask which alert');
      await p.selectOption('#target',String(args[1]));
    }
    assert(await p.locator('#activate').isEnabled());await p.locator('#activate').click();
    m.play(...args);met.plays++;
  } else if(verb==='end'||verb==='emergency'){
    await p.locator('#end').click();
    if(v.endWarning){
      assert(await p.locator('#confirmEnd').isVisible());met.warn++;
      await noLeak(p);await snap(p,'decision-'+key);
      if(verb==='emergency'){assert(await p.locator('#emergency').isEnabled());await p.locator('#emergency').click();met.rescue++;}
      else await p.locator('#confirmEnd').click();
    } else assert.equal(verb,'end');
    m[verb]();
  } else assert.fail(verb);
}
async function match(browser,url,size,seed,policy,key){
  const {p,errors}=await setup(browser,url,size,seed),m=api.create({seed});
  const met={warn:0,rescue:0,trueRead:0,falseRead:0,respond:0,plays:0,pre:[]};
  for(let i=0;i<150;i++){
    const v=m.view();if(v.over)break;
    await board(p,v);await inFrame(p,visibleBoard);
    const a=action(v,policy);
    if(i===0)await snap(p,'board-'+size[0]);
    await clickAction(p,m,a,met,key);
  }
  const v=m.view();assert(v.over);
  // The oracle is only consulted after play; compare each individual front with its actual answer.
  for(const {id,surface} of met.pre){
    const ans=v.result.answers.find(a=>a.id===id);assert(ans);
    assert(!surface.text.includes(ans.cause)&&!surface.attrs.includes(ans.cause),'unexamined front disclosed its actual answer');
  }
  delete met.pre;
  await endReport(p,v,key);assert.deepEqual(errors,[]);await p.close();
  console.log('natural game',JSON.stringify({viewport:size.join('x'),seed,policy,round:v.round,ending:v.result.ending,invasion:v.result.invasion,...met}));
  return {...met,won:v.result.won,ending:v.result.ending};
}
async function keyboard(browser,url) {
  const {p,errors}=await setup(browser,url,viewports[2],42);
  await p.locator('#reserve').click();
  assert.match(await p.locator('#dialogBody').textContent(),/締めの確認画面/);
  assert.equal(await p.locator('#emergency, #openWarning').count(),0,'early stop must not be playable');
  await afterClose(p,()=>p.locator('#reserveClose').click());
  assert.equal(await p.evaluate(()=>document.activeElement.id),'reserve');
  await p.locator('#alerts [data-alert]').first().click();
  await p.locator('#backToInbox').click();assert.equal(await p.locator('#dialogTitle').textContent(),'警報受信箱');
  await afterClose(p,()=>p.locator('#inboxClose').click());assert.equal(await p.evaluate(()=>document.activeElement.dataset.alert),'N1');
  await p.locator('#help').focus();await p.keyboard.press('Enter');
  assert(await p.locator('#dialog').isVisible());
  for(let i=0;i<6;i++){await p.keyboard.press('Tab');assert(await p.locator('#dialog').evaluate(d=>d.contains(document.activeElement)||document.activeElement===document.body),'keyboard focus reached a control behind the modal');}
  await closeDialog(p);
  assert.equal(await p.evaluate(()=>document.activeElement.id),'help','focus did not return to opener');
  await p.locator('#log').click();assert((await p.locator('#dialogBody').textContent()).length>6);await closeDialog(p);
  const first=p.locator('#hand button').first();await first.focus();await p.keyboard.press('Enter');
  assert((await p.locator('#dialogBody').textContent()).length>14);
  await snap(p,'card-detail');await closeDialog(p);
  await p.locator('#settings').click();await p.locator('#restart').click();await p.locator('#confirmRestart').click();
  assert(await p.locator('#start').isVisible()||await p.locator('#board').isVisible());
  await assets(p);assert.deepEqual(errors,[]);await p.close();
}
async function edr(browser,url){
  // Natural seed 3 has A2; after installation only one effort remains.
  const seed=3,{p,errors}=await setup(browser,url,viewports[0],seed),m=api.create({seed});
  const met={plays:0,trueRead:0,falseRead:0,respond:0};
  for(const id of ['A2']){
    const c=m.view().hand.find(x=>x.id===id&&x.ok);assert(c);await clickAction(p,m,['play',c.uid],met,'edr');
  }
  const v=m.view();assert.equal(v.effort,1);assert.equal(v.investigateCost,1);
  const a=v.alerts.find(x=>!x.investigated);await clickAction(p,m,['investigate',a.id],met,'edr');
  await board(p,m.view());assert.equal(m.view().effort,0);assert.deepEqual(errors,[]);await p.close();
}
async function blindGame(browser,url){
  // A genuinely unseeded game, navigating by the rendered controls only.
  const {p,errors}=await setup(browser,url,viewports[1],null);let checks=0,responds=0;
  for(let t=1;t<=12 && await p.locator('#board').isVisible();t++){
    assert.equal(Number(await p.locator('#round').textContent()),t);
    const alert=p.locator('#alerts button[data-alert]').first();
    if(await alert.isVisible()){
      await alert.click();
      if(await p.locator('#investigate').isVisible() && await p.locator('#investigate').isEnabled()){
        await p.locator('#investigate').click();checks++;
        if(await p.locator('#respond').isVisible() && await p.locator('#respond').isEnabled()){await p.locator('#respond').click();responds++;}
      }
      await closeDialog(p);
    }
    await noLeak(p);await p.locator('#end').click();
    if(await p.locator('#dialog').isVisible()){
      if(await p.locator('#emergency').isVisible() && await p.locator('#emergency').isEnabled()){
        await p.locator('#emergency').click();await p.locator('#end').click();
      }
      if(await p.locator('#confirmEnd').isVisible())await p.locator('#confirmEnd').click();
    }
  }
  await p.locator('#result').waitFor();assert(checks>0);assert.deepEqual(errors,[]);
  console.log('blind deal (no seed or model)',JSON.stringify({ending:await p.locator('#endingTitle').textContent(),checks,responds}));
  await p.locator('#newGame').click();assert.equal(Number(await p.locator('#round').textContent()),1);
  assert.equal(await p.locator('#chart').getAttribute('aria-label'),null,'stale terminal aria-label in a new year');
  await p.close();
}
async function testedCombo(browser,url,size){
  // Natural opening: setup card + paid targeted research, no injected state.
  const {p,errors}=await setup(browser,url,size,2),m=api.create({seed:2}),met={plays:0};
  const inHand=id=>m.view().hand.find(c=>c.id===id);
  await p.locator('#hand button[data-uid="'+inHand('H1').uid+'"]').click();
  assert.match(await p.locator('#dialogBody').textContent(),/連携条件は未成立/);
  await p.locator('#cancelCard').click();
  await clickAction(p,m,['play',inHand('B1').uid],met);
  await p.locator('#hand button[data-uid="'+inHand('H1').uid+'"]').click();
  assert.match(await p.locator('#dialogBody').textContent(),/連携条件成立/);
  await p.locator('#cancelCard').click();
  await clickAction(p,m,['play',inHand('H1').uid,'N1'],met);
  await board(p,m.view());await inFrame(p,[...visibleBoard,'.cb-moment__title']);
  const cue=p.locator('#momentSlot .cb-moment:not([hidden])');
  assert.equal(await cue.getAttribute('data-kind'),'combo');assert.equal(await cue.getAttribute('data-motion'),'false');
  assert.match(await cue.innerText(),/同席者が引き取った/);assert.equal(await p.locator('#feedbackSlot .cb-feedback:not([hidden])').count(),0);
  assert(await cue.evaluate(n=>{const c=n.closest('.handover').getBoundingClientRect(),a=n.getBoundingClientRect(),b=document.querySelector('.commands').getBoundingClientRect();return a.top>=c.top-1&&a.bottom<=c.bottom+1&&c.bottom<=b.top+1&&getComputedStyle(n).pointerEvents==='none';}));
  await snap(p,'combo-'+size[0]);
  await p.locator('#end').click();assert.equal(await p.locator('#round').textContent(),'02');
  assert.deepEqual(errors,[]);await p.close();
}
async function main(){
  const {url,server}=await serve(),exe=process.env.CHROMIUM_EXECUTABLE;
  let browser;
  try {
    browser=await chromium.launch({headless:true,...(exe?{executablePath:exe,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote']}: {})});
    for(const size of viewports)await testedCombo(browser,url,size);
    await keyboard(browser,url); await edr(browser,url);
    const all=[];
    for(const [idx,seed,policy] of [[0,7,'pass'],[1,1,'inspect'],[2,37,'defend'],[0,478,'equip'],[1,1,'equip']]){
      all.push(await match(browser,url,viewports[idx],seed,policy,policy+'-'+seed));
    }
    assert(all.some(x=>x.won)&&all.some(x=>!x.won));
    assert.deepEqual(new Set(all.map(x=>x.ending)),new Set(['leak','year','containment','equipped','both']));
    await blindGame(browser,url);
    for(const n of ['warn','rescue','trueRead','falseRead','respond','plays'])assert(all.some(x=>x[n]>0),'not exercised in browser: '+n);
  } finally {if(browser)await browser.close();await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
