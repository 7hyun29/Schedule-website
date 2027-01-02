// PR #4 추가 수정 회귀 테스트 (R1~R12). 로컬 전용: 실제 사용자 데이터·실제 Firebase를 쓰지 않습니다.
// 실행: NODE_PATH=<playwright 경로> CHROME=<크롬 경로> node reg.js [index.html] [R1..R12]
const fs=require('fs'),path=require('path');
const H=require('./harness');const {ok,sleep,waitFor,server,ctxFor,results}=H;
const { chromium } = require('playwright');
const SRC=process.argv[2]||path.join(__dirname,'../index.html'),ONLY=process.argv[3];
const KEY='studio-log-v1';
// 테스트 전용 사본: IIFE 안쪽 함수 몇 개를 window.__T로 꺼낸다(원본 index.html은 그대로)
const HOOKED=path.join(__dirname,'.hooked.html');
{const s=fs.readFileSync(SRC,'utf8'),mark='/* ---------- 시작 ---------- */';
 if(!s.includes(mark))throw new Error('hook point not found');
 fs.writeFileSync(HOOKED,s.replace(mark,'window.__T={takeSnap:takeSnap,snapList:snapList,snapRun:function(){return snapChain},snapErr:function(){return snapErr},editor:function(){return tabEditor}};\n'+mark));}
(async()=>{
const srv=await server(HOOKED);const base='http://localhost:'+srv.address().port+'/';
const browser=await chromium.launch({...(process.env.CHROME?{executablePath:process.env.CHROME}:{}),args:['--no-sandbox']});
const open=async(ctx,errs,hash='#today')=>{const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));await p.goto(base+hash);await p.waitForSelector('#view > :not(#alerts)');await sleep(500);return p};
const goals=async p=>p.evaluate(k=>{const o=JSON.parse(localStorage.getItem(k)||'null');return o?o.days.flatMap(d=>d.goals.map(g=>g.title)):[]},KEY);
const shown=async p=>p.$$eval('section.panel li.goal .g-title',e=>e.map(x=>x.textContent)).catch(()=>[]);
const addGoal=async(p,t)=>{await p.fill('section.panel [data-addgoal="prod"]',t);await p.click('section.panel [data-act="goal-add"][data-cat="prod"]');await sleep(250)};
const alerts=async p=>p.$eval('#alerts',e=>e.textContent).catch(()=>'');
const toastT=async p=>p.$eval('#toast',e=>e.hidden?'':e.textContent).catch(()=>'');
const ro=async p=>/보기 전용/.test(await alerts(p));
const idbSnaps=p=>p.evaluate(()=>new Promise(res=>{const r=indexedDB.open('studio-log',1);r.onsuccess=()=>{const db=r.result;if(!db.objectStoreNames.contains('snaps'))return res([]);const g=db.transaction('snaps').objectStore('snaps').getAll();g.onsuccess=()=>{res(g.result.map(x=>({k:x.k,reason:x.reason,str:x.str})));db.close()}};r.onerror=()=>res(null)}));
const mark=p=>p.evaluate(()=>{window.__alive=1});
const alive=p=>p.evaluate(()=>window.__alive===1).catch(()=>false);
const sec=(n,t)=>{H.setCur(n);console.log('\n--- '+n+' '+t+' ---')};
const run=n=>!ONLY||ONLY===n;
// 저장 실패 흉내(본 기록 키만), 잠금 API 끄기, 탭 얼리기(백그라운드 흉내)용 초기 스크립트
const FAIL=()=>{const o=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.__fail&&k==='studio-log-v1')throw new DOMException('quota','QuotaExceededError');if(k==='studio-log-v1')window.__kw=(window.__kw||0)+1;return o.apply(this,arguments)}};
const NOLOCK=()=>Object.defineProperty(navigator,'locks',{value:undefined});
// 백그라운드 흉내: 타이머와 storage 이벤트가 멈춘 탭 (__freeze=true 동안)
const FREEZABLE=()=>{const si=window.setInterval;window.setInterval=function(f,ms){return si.call(window,function(){if(!window.__freeze)f.apply(this,arguments)},ms)};
  const ae=window.addEventListener;window.addEventListener=function(t,f,o){if(t==='storage'){const g=f;f=function(e){if(!window.__freeze)return g.apply(this,arguments)}}return ae.call(this,t,f,o)}};
const cdpFreeze=async(p,on)=>{const c=await p.context().newCDPSession(p);await c.send('Page.setWebLifecycleState',{state:on?'frozen':'active'})};

/* R1 저장 실패 + 편집권 요청 동시 발생 */
if(run('R1')){sec('R1','저장 실패 중 편집권 요청');
  const errs=[];const ctx=await ctxFor(browser);await ctx.addInitScript(FAIL);
  const A=await open(ctx,errs);await mark(A);
  await addGoal(A,'실패 전 목표');await A.evaluate(()=>{window.__fail=true});await addGoal(A,'실패 중 목표');
  const B=await open(ctx,errs);
  await B.click('#alerts [data-act="take-edit"]');await sleep(1800);
  ok(await alive(A),'R1 A는 새로고침되지 않음');
  ok((await shown(A)).includes('실패 중 목표'),'R1 A 화면에 저장 못 한 목표가 남음');
  ok(!(await ro(A))&&/저장 실패/.test(await alerts(A)),'R1 A는 편집 탭 유지 + 저장 실패 경고와 내보내기 유지');
  ok(await ro(B)&&/저장에 실패하고 있어 넘겨받지 않았어요/.test(await alerts(B)),'R1 B에 거절 이유 안내');
  ok(!/그래도 여기서 편집하기/.test(await alerts(B)),'R1 저장 실패 중에는 강제 가져오기 버튼을 주지 않음');
  await A.evaluate(()=>{window.__fail=false});await A.click('#alerts [data-act="save-retry"]');await sleep(300);
  ok((await goals(A)).includes('실패 중 목표'),'R1 A에서 다시 저장 성공');
  await B.click('#alerts [data-act="take-edit"]');
  ok(await waitFor(async()=>!(await ro(B)),4000),'R1 저장이 회복된 뒤에는 B가 넘겨받음');
  ok(await waitFor(()=>ro(A),3000)&&await alive(A),'R1 A는 새로고침 없이 보기 전용');
  ok((await shown(B)).includes('실패 중 목표'),'R1 B에 A의 기록 모두 보임');
  ok(errs.length===0,'R1 페이지 오류 없음 '+errs.join('|'));await ctx.close();
}
/* R2 Web Locks 없음: 임대 만료 → 오래된 탭의 덮어쓰기 차단 */
if(run('R2')){sec('R2','Web Locks 없음, 임대 만료');
  const errs=[];const ctx=await ctxFor(browser);await ctx.addInitScript(NOLOCK);await ctx.addInitScript(FREEZABLE);
  const A=await open(ctx,errs),B=await open(ctx,errs);
  ok(!(await ro(A))&&await ro(B),'R2 임대 방식에서도 A 편집 / B 보기 전용');
  await addGoal(A,'original');
  await A.evaluate(()=>{window.__freeze=true;const k='studio-log-editor-lease',v=JSON.parse(localStorage[k]);v.t-=9000;localStorage[k]=JSON.stringify(v)}); // A의 갱신이 멈춘 상황(백그라운드 지연)
  ok(await waitFor(async()=>!(await ro(B)),5000),'R2 임대가 만료되면 B가 편집 탭이 됨');
  await addGoal(B,'B new');
  // 아직 얼어 있는 채로 저장 시도: A는 스스로 편집 탭인 줄 안다. (깨운 뒤에 하면 2초 확인 주기와 겹쳐 결과가 달라질 수 있었다)
  await addGoal(A,'A stale');await A.evaluate(()=>{window.__freeze=false});
  const g=await goals(B);
  ok(g.includes('B new')&&!g.includes('A stale'),'R2 오래된 A가 B의 저장을 덮어쓰지 않음: '+g.join(', '));
  ok(await ro(A),'R2 A는 권한을 잃고 보기 전용');
  // 저장 전에 막으므로 기록은 바뀌지 않았다: 데이터는 입력란에 그대로 있고, 보관본·미저장 안내는 없어야 맞다
  ok(await A.inputValue('section.panel [data-addgoal="prod"]')==='A stale'&&/입력한 내용은 그대로/.test(await toastT(A)),'R2 A에 적던 내용이 입력란에 남고 안내됨');
  ok(!/저장 못 한 변경/.test(await alerts(A))&&!(await idbSnaps(A)).some(x=>x.reason==='unsaved'),'R2 바뀐 기록이 없으므로 거짓 미저장 안내·보관본 없음');
  ok((await shown(A)).includes('B new'),'R2 A 화면은 B의 최신 기록으로 바뀜');
  ok(errs.length===0,'R2 페이지 오류 없음 '+errs.join('|'));await ctx.close();
  // 입력란을 거치지 않는 변경(목표 체크)은 실제로 기록을 바꾼 뒤 저장이 막힌다 → 미저장 안내와 보관본으로 복구할 수 있어야 한다
  const c1=await ctxFor(browser);await c1.addInitScript(NOLOCK);await c1.addInitScript(FREEZABLE);const e1=[];
  const A1=await open(c1,e1),B1=await open(c1,e1);await addGoal(A1,'체크할 목표');
  await A1.evaluate(()=>{window.__freeze=true;const k='studio-log-editor-lease',v=JSON.parse(localStorage[k]);v.t-=9000;localStorage[k]=JSON.stringify(v)});
  await waitFor(async()=>!(await ro(B1)),5000);await addGoal(B1,'B 기록');
  const raw=await B1.evaluate(k=>localStorage.getItem(k),KEY);
  await A1.click('section.panel li.goal [data-act="goal-toggle"]');await sleep(300);
  ok(await B1.evaluate(k=>localStorage.getItem(k),KEY)===raw,'R2 권한을 잃은 A의 체크가 B의 기록을 덮지 않음');
  ok(/저장 못 한 변경/.test(await alerts(A1))&&/저장하지 못했어요/.test(await toastT(A1)),'R2 실제 미저장 변경: 안내 + 내보내기');
  const s1=(await idbSnaps(A1)).filter(x=>x.reason==='unsaved');
  ok(s1.length===1&&JSON.parse(s1[0].str).days.some(d=>d.goals.some(g=>g.title==='체크할 목표'&&g.done)),'R2 실제 미저장 변경은 자동 보관본(unsaved)에 1개 남음');
  ok(e1.length===0,'R2 페이지 오류 없음(미저장 변경) '+e1.join('|'));await c1.close();
  // 잠금을 기록할 수 없으면 쓰기 제한
  const c2=await ctxFor(browser);await c2.addInitScript(NOLOCK);
  await c2.addInitScript(()=>{const o=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='studio-log-editor-lease')throw new DOMException('quota','QuotaExceededError');return o.apply(this,arguments)}});
  const e2=[];const P=await open(c2,e2);
  ok(/안전하게 쓸 수 없어 저장을 막았어요/.test(await alerts(P)),'R2 잠금 기록이 안 되면 보기 전용 + 이유 안내');
  const before=await goals(P);await addGoal(P,'막혀야 함');
  ok(!(await goals(P)).includes('막혀야 함')&&(await goals(P)).length===before.length,'R2 잠금 없이 쓰기 차단');
  ok(e2.length===0,'R2 페이지 오류 없음(잠금 불가) '+e2.join('|'));await c2.close();
  // 같은 키를 직접 쓰는 다른 탭(예전 버전 탭 흉내)
  const c3=await ctxFor(browser);const e3=[];const X=await open(c3,e3);await addGoal(X,'내 목표');
  const W=await c3.newPage();await W.goto(base+'blank');
  await W.evaluate(k=>{const o=JSON.parse(localStorage.getItem(k));o.days[0].goals.push(Object.assign({},o.days[0].goals[0],{id:'ext1',title:'예전 탭 목표'}));localStorage.setItem(k,JSON.stringify(o))},KEY);
  await addGoal(X,'나중 목표');
  const g3=await goals(X);
  ok(g3.includes('예전 탭 목표')&&!g3.includes('나중 목표'),'R2 다른 탭이 먼저 저장한 기록을 덮어쓰지 않음: '+g3.join(', '));
  ok(await X.inputValue('section.panel [data-addgoal="prod"]')==='나중 목표'&&/먼저 저장/.test(await toastT(X)),'R2 덮어쓰기 대신 안내 + 적던 내용은 입력란에 보존');
  ok(!(await ro(X)),'R2 잠금 방식에서는 편집 탭을 유지(최신 기록으로 이어서 편집)');
  await addGoal(X,'다시 추가');ok((await goals(X)).includes('다시 추가')&&(await goals(X)).includes('예전 탭 목표'),'R2 이어서 저장하면 두 기록 모두 유지');
  ok(e3.length===0,'R2 페이지 오류 없음(직접 쓰기) '+e3.join('|'));await c3.close();
}
/* R3 탭 4개: 요청한 탭으로 정확히 이전 */
if(run('R3'))for(const mode of ['locks','lease']){sec('R3',mode==='locks'?'탭 4개 (Web Locks)':'탭 4개 (임대 방식)');
  const errs=[];const ctx=await ctxFor(browser);if(mode==='lease')await ctx.addInitScript(NOLOCK);
  const T=[];for(let i=0;i<4;i++){T.push(await open(ctx,errs));await mark(T[i])}
  const st=async()=>Promise.all(T.map(async p=>(await ro(p))?'R':'E'));
  ok((await st()).join('')==='ERRR','R3['+mode+'] 처음: A만 편집 ('+(await st()).join('')+')');
  await T[3].click('#alerts [data-act="take-edit"]');await waitFor(async()=>!(await ro(T[3])),5000);await sleep(800);
  ok((await st()).join('')==='RRRE','R3['+mode+'] D가 요청 → D만 편집 ('+(await st()).join('')+')');
  await T[1].click('#alerts [data-act="take-edit"]');await waitFor(async()=>!(await ro(T[1])),5000);await sleep(800);
  ok((await st()).join('')==='RERR','R3['+mode+'] B가 요청 → B만 편집 ('+(await st()).join('')+')');
  await addGoal(T[1],'B 목표');await addGoal(T[3],'D 막힘');await addGoal(T[0],'A 막힘');
  const g=await goals(T[2]);
  ok(g.includes('B 목표')&&!g.includes('D 막힘')&&!g.includes('A 막힘'),'R3['+mode+'] 편집 탭만 저장: '+g.join(', '));
  await sleep(4000);ok((await st()).join('')==='RERR','R3['+mode+'] 몇 초 뒤에도 편집 탭은 하나 ('+(await st()).join('')+')');
  ok((await Promise.all(T.map(alive))).every(Boolean),'R3['+mode+'] 어떤 탭도 새로고침되지 않음');
  ok(errs.length===0,'R3['+mode+'] 페이지 오류 없음 '+errs.join('|'));await ctx.close();
}
/* R4 타이머 */
if(run('R4')){sec('R4','보기 전용 탭 타이머');
  const errs=[];const ctx=await ctxFor(browser);await ctx.addInitScript(FAIL);
  const A=await open(ctx,errs,'#piano'),B=await open(ctx,errs,'#piano');
  const tm=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).timer,KEY);
  const t0=JSON.stringify(await tm(A));
  await B.click('#timer [data-act="t-toggle"]');await sleep(300);
  ok(/보기 전용이라 타이머/.test(await toastT(B)),'R4 보기 전용 탭에서 타이머 시작 → 막고 안내');
  ok(JSON.stringify(await tm(A))===t0,'R4 저장된 타이머 그대로');
  ok(!/일시정지/.test(await B.$eval('#timer [data-act="t-toggle"]',e=>e.textContent)),'R4 B 화면에서도 타이머가 돌지 않음');
  await B.evaluate(()=>{window.__kw=0});
  await A.click('#timer [data-act="t-toggle"]');await sleep(2500);
  ok((await tm(A)).running,'R4 편집 탭에서 시작한 타이머는 저장됨');
  ok(await waitFor(async()=>/일시정지/.test(await B.$eval('#timer [data-act="t-toggle"]',e=>e.textContent)),3000),'R4 보기 전용 탭은 편집 탭의 타이머를 따라 보여 줌');
  const r1=await B.$eval('#t-read',e=>e.textContent);await sleep(1600);const r2=await B.$eval('#t-read',e=>e.textContent);
  ok(r1!==r2,'R4 보기 전용 탭에서도 시간 표시가 흐름 ('+r1+' → '+r2+')');
  ok(await B.evaluate(()=>window.__kw||0)===0,'R4 보기 전용 탭은 타이머 중 저장하지 않음');
  const logs=()=>A.evaluate(k=>JSON.parse(localStorage.getItem(k)).pieces.reduce((n,p)=>n+(p.logs||[]).length,0),KEY);
  const logsBefore=await logs();
  await A.click('#timer [data-act="t-toggle"]');await sleep(500); // 일시정지(‘끝내고 기록’ 버튼이 켜짐)
  ok(await waitFor(()=>B.$eval('#timer [data-act="t-finish"]',e=>!e.disabled),3000),'R4 보기 전용 탭도 일시정지 상태를 따라 보여 줌');
  await B.click('#timer [data-act="t-finish"]');await sleep(300);
  ok(/보기 전용이라 타이머/.test(await toastT(B))&&await logs()===logsBefore,'R4 보기 전용 탭에서 [끝내고 기록] → 막힘, 기록 안 생김');
  await A.click('#timer [data-act="t-finish"]');await sleep(400);
  const sh=await A.$('#sheet-form');if(sh){await A.click('#sheet-form .sheet-foot button.btn:not(.danger)').catch(e=>console.log(e.message));await sleep(400)}
  const logsAfter=await logs();
  ok(logsAfter===logsBefore+1,'R4 편집 탭에서 끝내면 연습 기록 1개 저장 ('+logsBefore+'→'+logsAfter+')');
  ok(await B.evaluate(()=>window.__kw||0)===0,'R4 보기 전용 탭은 끝까지 저장 0회');
  ok(errs.length===0,'R4 페이지 오류 없음 '+errs.join('|'));await ctx.close();
}
/* R5 응답 없는 편집 탭(백그라운드·얼림) */
if(run('R5'))for(const mode of ['locks','lease']){sec('R5',mode==='locks'?'응답 없는 편집 탭 (Web Locks)':'응답 없는 편집 탭 (임대 방식)');
  const errs=[];const ctx=await ctxFor(browser);if(mode==='lease')await ctx.addInitScript(NOLOCK);
  const A=await open(ctx,errs),B=await open(ctx,errs);await addGoal(A,'A 처음');
  await cdpFreeze(A,true);
  await B.click('#alerts [data-act="take-edit"]');
  ok(/요청했어요/.test(await alerts(B))||!(await ro(B)),'R5['+mode+'] 요청 중 안내(또는 이미 이전됨)');
  let t=Date.now();
  // 얼린 탭: Chrome은 얼린 탭의 Web Lock을 풀어 주므로(잠금 방식) 바로, 임대 방식은 8초 만료 뒤 넘어온다. 그 전에 4초가 지나면 응답 없음 안내
  ok(await waitFor(async()=>/응답하지 않아요/.test(await alerts(B))||!(await ro(B)),7000),'R5['+mode+'] 응답 없음 안내 또는 자동 이전 ('+Math.round((Date.now()-t)/100)/10+'초)');
  if(await ro(B))await B.click('#alerts [data-act="take-edit-force"]');
  ok(await waitFor(async()=>!(await ro(B)),5000),'R5['+mode+'] B가 편집 탭');
  await addGoal(B,'B 새 목표');
  await cdpFreeze(A,false);await sleep(300);
  await addGoal(A,'A 깨어난 뒤');await sleep(500);
  const g=await goals(B);
  ok(g.includes('B 새 목표')&&!g.includes('A 깨어난 뒤'),'R5['+mode+'] 깨어난 A가 덮어쓰지 않음: '+g.join(', '));
  ok(await waitFor(()=>ro(A),3000),'R5['+mode+'] 깨어난 A는 보기 전용');
  ok(errs.length===0,'R5['+mode+'] 페이지 오류 없음 '+errs.join('|'));await ctx.close();
}
/* R5b 잠금은 쥔 채 메시지에 응답하지 않는 편집 탭 → 4초 시간 제한, 강제 가져오기 */
if(run('R5'))for(const mode of ['locks','lease']){sec('R5b','응답 없는 편집 탭, 잠금 유지 ('+mode+')');
  const errs=[];const ctx=await ctxFor(browser);if(mode==='lease')await ctx.addInitScript(NOLOCK);
  await ctx.addInitScript(()=>{const BC=window.BroadcastChannel;window.BroadcastChannel=function(n){const c=new BC(n);let h=null;Object.defineProperty(c,'onmessage',{set(f){h=f},get(){return h}});c.addEventListener('message',e=>{if(!window.__deaf&&h)h.call(c,e)});return c}});
  const A=await open(ctx,errs),B=await open(ctx,errs);await A.evaluate(()=>{window.__deaf=true});
  await B.click('#alerts [data-act="take-edit"]');const t=Date.now();
  ok(await waitFor(async()=>/응답하지 않아요/.test(await alerts(B)),7000),'R5b['+mode+'] 응답이 없으면 약 4초 뒤 안내 ('+Math.round((Date.now()-t)/100)/10+'초)');
  ok(/그래도 여기서 편집하기/.test(await alerts(B))&&await ro(B),'R5b['+mode+'] 강제 가져오기 버튼 제공, 그 전까지는 보기 전용');
  await B.click('#alerts [data-act="take-edit-force"]');
  ok(await waitFor(async()=>!(await ro(B)),4000),'R5b['+mode+'] 강제 가져오기 → B 편집 탭');
  await addGoal(B,'B 강제 후');await addGoal(A,'A 응답 없던 탭');await sleep(300);
  const g=await goals(B);ok(g.includes('B 강제 후')&&!g.includes('A 응답 없던 탭'),'R5b['+mode+'] 원래 탭은 더 저장하지 못함: '+g.join(', '));
  ok(await waitFor(()=>ro(A),3000),'R5b['+mode+'] 원래 탭은 보기 전용');
  ok(errs.length===0,'R5b['+mode+'] 페이지 오류 없음 '+errs.join('|'));await ctx.close();
}
/* R6 입력 중인 창 보호 */
if(run('R6')){sec('R6','편집권 변경 시 입력 창 보호');
  const errs=[];const ctx=await ctxFor(browser);
  const A=await open(ctx,errs),B=await open(ctx,errs);await mark(A);
  await A.click('#btn-backup');await A.fill('#f-json','{"작성 중":1}');
  await B.click('#alerts [data-act="take-edit"]');await sleep(1200);
  ok(/입력하던 창이 열려 있어/.test(await alerts(B))&&await ro(B),'R6 입력 창이 열려 있으면 넘기지 않고 이유 안내');
  ok(await A.$eval('#f-json',e=>e.value)==='{"작성 중":1}','R6 A의 입력 내용 그대로');
  await B.click('#alerts [data-act="take-edit-force"]');
  ok(await waitFor(async()=>!(await ro(B)),4000),'R6 [그래도 여기서 편집하기] → B 편집 탭');
  ok(await waitFor(()=>ro(A),3000)&&await alive(A),'R6 A는 새로고침 없이 보기 전용');
  ok(await A.$eval('#f-json',e=>e.value).catch(()=>null)==='{"작성 중":1}','R6 강제로 넘겨도 A의 창과 입력 내용이 남음');
  const before=await goals(B);
  await A.click('#sheet-form .sheet-foot button.btn:not(.danger)');await sleep(400);
  ok(/보기 전용이라 저장하지 않았어요/.test(await toastT(A))&&await A.$eval('#f-json',e=>e.value).catch(()=>null)==='{"작성 중":1}','R6 A에서 제출하면 막고 창·내용 유지');
  ok(JSON.stringify(await goals(B))===JSON.stringify(before),'R6 제출이 저장되지 않음');
  ok(errs.length===0,'R6 페이지 오류 없음 '+errs.join('|'));await ctx.close();
}
/* R7 예전 노트를 메모로 옮겨 저장하는 것은 편집 권한을 얻은 뒤에만 */
if(run('R7')){sec('R7','이전 저장 시점');
  const errs=[];const ctx=await ctxFor(browser);await ctx.addInitScript(FAIL);
  const A=await open(ctx,errs);
  // 예전 버전이 저장한 기록 흉내: moved가 없고 직접 쓴 노트가 있다
  await A.evaluate(k=>{const o=JSON.parse(localStorage.getItem(k));delete o.moved;o.notes=[{id:'n1',sec:'ns1',title:'직접 쓴 팁',body:'내용',link:'',pin:false,updated:''}];localStorage.setItem(k,JSON.stringify(o))},KEY);
  const B=await open(ctx,errs);await sleep(800);
  ok(await ro(B),'R7 B는 보기 전용');
  ok(await B.evaluate(()=>window.__kw||0)===0,'R7 보기 전용 탭은 시작할 때 저장하지 않음');
  ok(await B.evaluate(k=>!JSON.parse(localStorage.getItem(k)).moved,KEY),'R7 보기 전용 탭은 이전 결과를 저장하지 않음');
  await A.close();
  ok(await waitFor(async()=>!(await ro(B)),4000),'R7 A를 닫으면 B가 편집 탭');
  ok(await waitFor(()=>B.evaluate(k=>(JSON.parse(localStorage.getItem(k)).memos||[]).filter(m=>m.title==='직접 쓴 팁').length===1,KEY),3000),'R7 편집 탭이 된 뒤 메모로 한 번만 옮김');
  ok(errs.length===0,'R7 페이지 오류 없음 '+errs.join('|'));await ctx.close();
}
/* R8·R9 자동 보관본 직렬화, 실패 처리, before-shrink 우선 보호 */
if(run('R8')){sec('R8','IndexedDB 연속 저장과 실패');
  const errs=[];const ctx=await ctxFor(browser);
  await ctx.addInitScript(()=>{const o=IDBObjectStore.prototype.add;IDBObjectStore.prototype.add=function(){if(window.__idbFail)throw new DOMException('disk full','QuotaExceededError');return o.apply(this,arguments)}});
  const A=await open(ctx,errs);await A.evaluate(()=>window.__T.snapRun());
  await A.evaluate(()=>{for(let i=0;i<20;i++)window.__T.takeSnap('test','{"n":'+i+'}')});
  await A.evaluate(()=>window.__T.snapRun());
  const s=await idbSnaps(A);
  ok(s.length===10,'R8 20개를 연달아 남겨도 10개만 ('+s.length+')');
  ok(s.slice(-10).map(x=>x.str).join()===Array.from({length:10},(_,i)=>'{"n":'+(i+10)+'}').join(),'R8 순서대로 저장되고 가장 최근 10개가 남음');
  ok(await A.evaluate(()=>window.__T.snapList().map(x=>x.str).join('|'))===s.map(x=>x.str).join('|'),'R8 화면 목록(캐시)과 IndexedDB 내용 일치');
  await A.evaluate(()=>{window.__idbFail=true;window.__T.takeSnap('test','{"fail":1}');window.__T.takeSnap('test','{"fail":2}')});
  await A.evaluate(()=>window.__T.snapRun());
  ok(/QuotaExceeded|disk/.test(await A.evaluate(()=>window.__T.snapErr())),'R8 보관본 저장 실패를 기록 ('+await A.evaluate(()=>window.__T.snapErr())+')');
  ok((await idbSnaps(A)).length===10&&!(await A.evaluate(()=>window.__T.snapList().some(x=>x.str.includes('fail')))),'R8 실패한 보관본은 목록에 넣지 않음');
  await addGoal(A,'보관본 실패 중 목표');ok((await goals(A)).includes('보관본 실패 중 목표'),'R8 보관본 실패해도 본 기록 저장은 계속');
  await A.click('#btn-backup');await sleep(200);await A.click('[data-act="snaps"]');await sleep(500);
  ok(/보관본을 저장하지 못한 적이 있어요/.test(await A.$eval('#sheet',e=>e.textContent)),'R8 보관본 창에 실패 안내');
  await A.keyboard.press('Escape');
  await A.evaluate(()=>{window.__idbFail=false;window.__T.takeSnap('test','{"after":1}')});await A.evaluate(()=>window.__T.snapRun());
  ok((await idbSnaps(A)).some(x=>x.str==='{"after":1}')&&!(await A.evaluate(()=>window.__T.snapErr())),'R8 회복되면 다시 저장되고 실패 표시 사라짐');
  ok(errs.length===0,'R8 페이지 오류 없음 '+errs.join('|'));await ctx.close();
}
if(run('R9')){sec('R9','before-shrink 우선 보호');
  const errs=[];const ctx=await ctxFor(browser);const A=await open(ctx,errs);await A.evaluate(()=>window.__T.snapRun());
  await A.evaluate(()=>{window.__T.takeSnap('before-shrink','{"shrink":1}');for(let i=0;i<15;i++)window.__T.takeSnap('test','{"n":'+i+'}')});
  await A.evaluate(()=>window.__T.snapRun());
  let s=await idbSnaps(A);
  ok(s.length===10&&s.some(x=>x.str==='{"shrink":1}'),'R9 가장 오래됐어도 before-shrink 보관본은 남음 ('+s.length+'개)');
  await A.evaluate(()=>{for(let i=0;i<12;i++)window.__T.takeSnap('before-shrink','{"s2":'+i+'}')});await A.evaluate(()=>window.__T.snapRun());
  s=await idbSnaps(A);
  ok(s.length===10&&s.every(x=>x.reason==='before-shrink'),'R9 모두 before-shrink면 그중 오래된 것부터 지워 10개 유지');
  ok(errs.length===0,'R9 페이지 오류 없음 '+errs.join('|'));await ctx.close();
}
/* R10 보기 전용 탭에서 보관본 보기 */
if(run('R10')){sec('R10','보기 전용 탭의 보관본');
  const errs=[];const ctx=await ctxFor(browser);const A=await open(ctx,errs);
  await A.evaluate(()=>{window.__T.takeSnap('test','{"a":1}');window.__T.takeSnap('test','{"a":2}')});await A.evaluate(()=>window.__T.snapRun());
  const B=await open(ctx,errs);ok(await ro(B),'R10 B는 보기 전용');
  await A.evaluate(()=>window.__T.takeSnap('test','{"a":3}'));await A.evaluate(()=>window.__T.snapRun());
  await B.click('#btn-backup');await sleep(200);await B.click('[data-act="snaps"]');await sleep(600);
  const txt=await B.$eval('#sheet',e=>e.textContent);
  const n=await B.$$eval('#sheet [data-act="snap-restore"], #sheet .snap-row, #sheet li',e=>e.length).catch(()=>0);
  const want=(await idbSnaps(A)).length;
  ok(/둘러볼 수만 있어요/.test(txt),'R10 보기 전용 안내');
  ok(await B.evaluate(()=>window.__T.snapList().length)===want,'R10 보기 전용 탭도 IndexedDB 보관본을 모두 읽음 ('+want+'개, 나중에 남긴 것 포함)');
  ok(errs.length===0,'R10 페이지 오류 없음 '+errs.join('|'));await ctx.close();
}
/* R11 클라우드: 거절된 크기와 실제 저장 크기 분리 */
if(run('R11')){sec('R11','클라우드 크기 분리');
  const errs=[];const mk=(n,len)=>{const m=[];for(let i=0;i<n;i++)m.push({id:'cm'+i,title:'긴 메모 '+i,body:'다'.repeat(len),pin:false,created:'2026-12-01T00:00:00.000Z',updated:'2026-12-01T00:00:00.000Z'});return m};
  const c0=await ctxFor(browser);const p0=await open(c0,errs);const baseState=await p0.evaluate(k=>JSON.parse(localStorage.getItem(k)),KEY);await c0.close();
  const st=Object.assign({},baseState,{memos:mk(2,50000),appVer:2027010201});delete st.timer;
  const cloud={doc:{data:JSON.stringify(st),updatedAt:Date.now()-60000},version:1,writes:0};
  const stored=Buffer.byteLength(cloud.doc.data);
  const ctx=await ctxFor(browser,{cloud});
  await ctx.addInitScript(s=>{if(!localStorage.getItem('__seeded')){localStorage.setItem('studio-log-v1',s.st);localStorage.setItem('studio-log-sync',JSON.stringify({uid:'u1',last:s.ts,dirty:false,mod:0}));localStorage.setItem('studio-log-backup-at',String(Date.now()));localStorage.setItem('__seeded','1')}},{st:JSON.stringify(st),ts:cloud.doc.updatedAt});
  const A=await open(ctx,errs);await sleep(1500);
  await A.click('#btn-backup');await A.fill('#f-json',JSON.stringify(Object.assign({},st,{memos:mk(8,50000)})));await A.click('#sheet-form .sheet-foot button.btn:not(.danger)');await sleep(400);
  await A.click('#btn-sync');await sleep(200);await A.click('[data-act="sync-now"]');await sleep(1500);
  const kib=n=>Math.round(n/1024).toLocaleString('en-US')+' KiB';
  const kv=await A.$eval('.kv',e=>e.textContent).catch(()=>'');
  ok(kv.includes('클라우드에 저장된 크기 '+kib(stored)),'R11 실제 클라우드 크기는 그대로 '+kib(stored)+' 표시');
  ok(/거절된 크기 1,\d{3} KiB/.test(kv),'R11 거절된 크기는 따로 표시: '+(kv.match(/거절된 크기 [\d,]+ KiB/)||[''])[0]);
  await A.keyboard.press('Escape');await sleep(200);
  const al=await alerts(A);
  ok(al.includes('클라우드에 저장된 기록은 '+kib(stored)+' 그대로')&&/올리려던 기록이 1,\d{3} KiB/.test(al),'R11 경고에도 둘을 구분해 표시');
  ok(cloud.writes===0,'R11 클라우드 쓰기 0회');
  ok(errs.length===0,'R11 페이지 오류 없음 '+errs.join('|'));await ctx.close();
}
/* R12 iOS 백업 내보내기(공유 시트) — 모의 */
if(run('R12')){sec('R12','iOS 백업 내보내기 (모의)');
  const errs=[];const ctx=await ctxFor(browser);
  await ctx.addInitScript(()=>{Object.defineProperty(navigator,'userAgent',{get:()=>'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'});
    navigator.canShare=d=>!!(d&&d.files&&d.files.length);
    navigator.share=d=>{const f=d.files[0];return f.text().then(t=>{window.__shared={name:f.name,type:f.type,len:t.length,json:(()=>{try{JSON.parse(t);return true}catch(e){return false}})()};if(window.__cancel){const e=new DOMException('cancel','AbortError');throw e}})}});
  const A=await open(ctx,errs);
  await addGoal(A,'백업할 목표');await sleep(200);
  await A.evaluate(()=>{window.__cancel=true});
  await A.click('#alerts [data-act="export-file"]');await sleep(500);
  ok(await A.evaluate(()=>!!window.__shared),'R12 iPhone에서는 공유 시트(파일에 저장)로 내보냄');
  ok(/취소/.test(await toastT(A))&&/백업 알림/.test(await alerts(A)),'R12 공유를 취소하면 백업한 것으로 치지 않음');
  await A.evaluate(()=>{window.__cancel=false;window.__shared=null});
  await A.click('#alerts [data-act="export-file"]');await sleep(500);
  const sh=await A.evaluate(()=>window.__shared);
  ok(sh&&/^studio-log-\d{4}-\d{2}-\d{2}\.json$/.test(sh.name)&&sh.type==='application/json'&&sh.json,'R12 파일 이름·형식·내용(JSON) 정상: '+(sh&&sh.name));
  ok(!/백업 알림/.test(await alerts(A)),'R12 저장이 끝나면 백업 날짜 기록');
  ok(errs.length===0,'R12 페이지 오류 없음 '+errs.join('|'));await ctx.close();
}
await browser.close();srv.close();try{fs.unlinkSync(HOOKED)}catch(e){}
const bad=results.filter(r=>!r.ok);console.log('\n'+(bad.length?'FAILED '+bad.length+' / '+results.length:'ALL PASSED '+results.length));process.exit(bad.length?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
