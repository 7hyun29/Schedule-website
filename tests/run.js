const fs=require('fs');
const H=require('./harness');const {ok,sleep,waitFor,server,ctxFor}=H;
const { chromium } = require('playwright');
const FILE=process.argv[2]||require('path').join(__dirname,'../index.html'), ONLY=process.argv[3];
const KEY='studio-log-v1';
(async()=>{
const srv=await server(FILE);const base='http://localhost:'+srv.address().port+'/';
const browser=await chromium.launch({...(process.env.CHROME?{executablePath:process.env.CHROME}:{}),args:['--no-sandbox']});
const open=async(ctx,errs)=>{const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));await p.goto(base+'#today');await p.waitForSelector('#view > :not(#alerts)');await sleep(400);return p};
const goals=async p=>p.evaluate(k=>{const o=JSON.parse(localStorage.getItem(k)||'null');return o?o.days.flatMap(d=>d.goals.map(g=>g.title)):[]},KEY);
const shown=async p=>p.$$eval('section.panel li.goal .g-title',e=>e.map(x=>x.textContent)).catch(()=>[]);
const addGoal=async(p,t)=>{await p.fill('section.panel [data-addgoal="prod"]',t);await p.click('section.panel [data-act="goal-add"][data-cat="prod"]');await sleep(200)};
const alerts=async p=>p.$eval('#alerts',e=>e.textContent).catch(()=>'');
const toastT=async p=>p.$eval('#toast',e=>e.hidden?'':e.textContent).catch(()=>'');

/* ---------- T1 여러 탭 ---------- */
if(!ONLY||ONLY==='T1'){H.setCur('T1');console.log('\n--- T1 여러 탭 ---');
  const errs=[];const ctx=await ctxFor(browser);
  const A=await open(ctx,errs);const B=await open(ctx,errs);
  ok(!/보기 전용/.test(await alerts(A)),'T1a 먼저 연 탭 A는 편집 탭 (경고 없음)');
  ok(/보기 전용/.test(await alerts(B)),'T1a 나중에 연 탭 B에 보기 전용 안내');
  await addGoal(A,'탭A 목표1');
  await addGoal(B,'탭B 목표(저장 안 돼야 함)');
  ok(/보기 전용이라 저장하지 않았어요/.test(await toastT(B)),'T1b B에서 바꾸면 성공 대신 보기 전용 안내: '+(await toastT(B)).slice(0,30));
  let g=await goals(A);
  ok(g.includes('탭A 목표1')&&!g.includes('탭B 목표(저장 안 돼야 함)'),'T1b 오래된 탭 B가 A의 기록을 덮어쓰지 않음 (저장된 목표: '+g.join(', ')+')');
  await addGoal(A,'탭A 목표2');
  ok(await waitFor(async()=>(await shown(B)).includes('탭A 목표2'),3000),'T1c A의 최신 변경이 B 화면에 바로 반영됨');
  ok(!(await shown(B)).includes('탭B 목표(저장 안 돼야 함)'),'T1c B 화면에서도 저장 안 된 변경은 사라짐');
  await A.close();
  ok(await waitFor(async()=>!/보기 전용/.test(await alerts(B)),3000),'T1d A를 닫으면 B가 편집 탭이 됨');
  await addGoal(B,'탭B 목표3');
  g=await goals(B);ok(['탭A 목표1','탭A 목표2','탭B 목표3'].every(x=>g.includes(x)),'T1d B에서 저장됨, A의 기록도 그대로: '+g.join(', '));
  const C=await open(ctx,errs);
  ok(/보기 전용/.test(await alerts(C)),'T1e 새 탭 C는 보기 전용');
  await B.evaluate(()=>{window.__noReload=true;window.addEventListener('beforeunload',()=>{window.__reloaded=1})});
  await C.click('#alerts [data-act="take-edit"]');
  ok(await waitFor(async()=>!/보기 전용/.test(await alerts(C)),5000),'T1e [이 탭에서 편집하기] → C가 편집 탭이 됨');
  await B.waitForSelector('#view > :not(#alerts)');await sleep(500);
  ok(await waitFor(async()=>/보기 전용/.test(await alerts(B)),5000),'T1e 넘겨준 B는 새로고침 없이 제자리에서 보기 전용');
  ok(await B.evaluate(()=>!window.__reloaded&&window.__noReload===true),'T1e 넘겨준 B는 새로고침하지 않음(입력 내용 보존)');
  await addGoal(C,'탭C 목표4');
  g=await goals(C);ok(g.length===4&&g.includes('탭C 목표4'),'T1e C에서 저장됨, 앞 기록 4개 모두 있음');
  ok(await waitFor(async()=>(await shown(B)).includes('탭C 목표4'),3000),'T1e B에도 반영');
  ok(errs.length===0,'T1 페이지 오류 없음 '+errs.join('|'));
  await ctx.close();
}

/* ---------- T2 저장 실패 ---------- */
if(!ONLY||ONLY==='T2'){H.setCur('T2');console.log('\n--- T2 저장 실패 ---');
  const errs=[];const ctx=await ctxFor(browser);
  await ctx.addInitScript(()=>{const o=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.__fail&&k==='studio-log-v1'){const e=new DOMException('quota','QuotaExceededError');throw e}return o.apply(this,arguments)}});
  const A=await open(ctx,errs);
  await addGoal(A,'실패 전 목표');
  await A.evaluate(()=>{window.__fail=true});
  await addGoal(A,'실패 중 목표');
  const t=await toastT(A);
  ok(/저장하지 못했어요/.test(t)&&!/추가/.test(t),'T2a 저장 실패 시 성공 문구 대신 실패 안내: '+t.slice(0,40));
  ok(/저장 실패/.test(await alerts(A)),'T2a 화면 위 저장 실패 경고');
  for(const v of ['calendar','studio','piano','memo']){await A.evaluate(v=>{location.hash=v},v);await sleep(250);ok(/저장 실패/.test(await alerts(A)),'T2b '+v+' 화면에도 경고')}
  await A.evaluate(()=>{location.hash='today'});await sleep(250);
  let g=await goals(A);ok(!g.includes('실패 중 목표'),'T2c (확인) 실패 중 변경은 저장소에 없음');
  ok((await shown(A)).includes('실패 중 목표'),'T2c 화면(메모리)에는 남아 있어 내보내기 가능');
  const [dl]=await Promise.all([A.waitForEvent('download'),A.click('#alerts [data-act="export-file"]')]);
  const txt=fs.readFileSync(await dl.path(),'utf8');ok(txt.includes('실패 중 목표'),'T2d 경고의 [JSON 파일로 내보내기]로 실패 중 변경까지 보존');
  await A.evaluate(()=>{window.__fail=false});
  await A.click('#alerts [data-act="save-retry"]');await sleep(200);
  ok(!/저장 실패/.test(await alerts(A)),'T2e 다시 저장 성공 시 경고 사라짐');
  g=await goals(A);ok(g.includes('실패 중 목표'),'T2e 다시 저장으로 기록 반영');
  ok(errs.length===0,'T2 페이지 오류 없음 '+errs.join('|'));
  await ctx.close();
}

/* ---------- T3 보관본 IndexedDB 이전 / 용량 ---------- */
if(!ONLY||ONLY==='T3'){H.setCur('T3');console.log('\n--- T3 자동 보관본 ---');
  const errs=[];const ctx=await ctxFor(browser);
  const A0=await open(ctx,errs);
  const st=await A0.evaluate(k=>localStorage.getItem(k),KEY);
  await A0.close();
  // 옛 보관본 12개(서로 다른 메모 수)를 localStorage에 넣는다
  const seed=await (async()=>{const p=await ctx.newPage();await p.goto(base+'blank');await p.evaluate(([k,st])=>{const o=JSON.parse(st);const list=[];for(let i=0;i<12;i++){const c=JSON.parse(st);c.memos=[{id:'m'+i,title:'보관본 '+i,body:'내용 '+i,pin:false,created:'',updated:''}];list.push({at:new Date(Date.UTC(2026,10,1+i)).toISOString(),day:'2026-11-'+String(1+i).padStart(2,'0'),reason:'daily',counts:{memos:1,notes:0,projects:0,pieces:0,tasks:0,maybe:0,routines:0},str:JSON.stringify(c)})}localStorage.setItem('studio-log-snaps',JSON.stringify(list))},[KEY,st]);await p.close()})();
  const A=await open(ctx,errs);await sleep(800);
  const r=await A.evaluate(()=>new Promise(res=>{const q=indexedDB.open('studio-log');q.onsuccess=()=>{const tx=q.result.transaction('snaps','readonly');const g=tx.objectStore('snaps').getAll();g.onsuccess=()=>res({n:g.result.length,titles:g.result.map(x=>{try{return JSON.parse(x.str).memos.map(m=>m.title)[0]||'(오늘)'}catch(e){return '?'}}),ls:localStorage.getItem('studio-log-snaps')})}}));
  ok(r.ls===null,'T3a 옛 localStorage 보관본은 옮긴 뒤 지움');
  ok(r.n===10,'T3a IndexedDB에 최근 10개만 순환 보관 ('+r.n+'개)');
  ok(r.titles.includes('보관본 11')&&!r.titles.includes('보관본 0')&&!r.titles.includes('보관본 1'),'T3a 가장 오래된 것부터 빠짐: '+r.titles.join(','));
  await A.click('#btn-backup');await A.click('[data-act="snaps"]');await sleep(200);
  const items=await A.$$eval('.snap',e=>e.length);ok(items===10,'T3b 자동 보관본 창에 10개 표시');
  const before=await goals(A);
  await A.click('.snap [data-act="snap-all"]');await sleep(300); // 가장 최근 보관본
  ok(/되돌렸어요/.test(await toastT(A)),'T3b 보관본으로 되돌리기 동작');
  // 큰 기록에서 localStorage가 본 기록만 쓰는지: 약 80만 자 기록 + 저장 성공
  const big=await A.evaluate(()=>{const S=JSON.parse(localStorage.getItem('studio-log-v1'));S.memos=[];for(let i=0;i<16;i++)S.memos.push({id:'big'+i,title:'큰 메모 '+i,body:'가'.repeat(50000),pin:false,created:'',updated:''});localStorage.setItem('studio-log-v1',JSON.stringify(S));return JSON.stringify(S).length});
  await A.reload();await A.waitForSelector('#view > :not(#alerts)');await sleep(1000);
  for(let i=0;i<3;i++){await addGoal(A,'큰 기록 목표 '+i)}
  const g=await goals(A);const lsKeys=await A.evaluate(()=>Object.keys(localStorage).map(k=>k+':'+localStorage.getItem(k).length));
  ok(g.includes('큰 기록 목표 2')&&!/저장 실패/.test(await alerts(A)),'T3c 약 '+Math.round(big/1000)+'천 자 기록에서도 저장 성공 (localStorage: '+lsKeys.filter(x=>!x.endsWith(':1')).join(' ')+')');
  ok(errs.length===0,'T3 페이지 오류 없음 '+errs.join('|'));
  await ctx.close();
}

/* ---------- T4 백업 알림·내보내기·복원 ---------- */
if(!ONLY||ONLY==='T4'){H.setCur('T4');console.log('\n--- T4 백업 ---');
  const errs=[];const ctx=await ctxFor(browser);
  const A=await open(ctx,errs);
  await addGoal(A,'백업 확인용 목표');
  await A.click('[data-act="clear-sample"]').catch(()=>{});await sleep(300);
  await addGoal(A,'백업 확인용 목표2');
  ok(/백업 알림/.test(await alerts(A)),'T4a 백업 기록이 없으면 오늘 화면에 월간 백업 알림');
  await A.evaluate(()=>{location.hash='calendar'});await sleep(250);ok(!/백업 알림/.test(await alerts(A)),'T4a 다른 화면에는 백업 알림을 띄우지 않음');
  await A.evaluate(()=>{location.hash='today'});await sleep(250);
  const [dl]=await Promise.all([A.waitForEvent('download'),A.click('#alerts [data-act="export-file"]')]);
  const file=await dl.path();const exp=JSON.parse(fs.readFileSync(file,'utf8'));
  ok(!/백업 알림/.test(await alerts(A)),'T4b 내보내면 알림이 사라짐');
  await A.evaluate(()=>localStorage.setItem('studio-log-backup-at',String(Date.now()-40*864e5)));await A.reload();await A.waitForSelector('#view > :not(#alerts)');await sleep(500);
  ok(/40일 전/.test(await alerts(A)),'T4c 40일 지나면 다시 알림 ("40일 전")');
  await A.click('#alerts [data-act="backup-later"]');await sleep(200);
  ok(!/백업 알림/.test(await alerts(A)),'T4c [7일 뒤에]로 미룸');
  // 복원: 모든 기록 지우기 → 내보낸 파일 불러오기
  await A.click('#btn-backup');await A.click('[data-act="wipe"]');await sleep(300);
  ok((await goals(A)).length===0,'T4d (준비) 모든 기록 지움');
  await A.click('#btn-backup');await A.waitForSelector('#f-file');await A.setInputFiles('#f-file',file);await A.click('#sheet-form .sheet-foot button.btn:not(.danger)');await sleep(800);
  const back=await A.evaluate(()=>JSON.parse(localStorage.getItem('studio-log-v1')));
  ok(back.days.flatMap(d=>d.goals.map(g=>g.title)).includes('백업 확인용 목표2')&&back.tasks.length===exp.tasks.length&&back.projects.length===exp.projects.length,'T4d 내보낸 JSON을 불러오면 그대로 복원 (일정 '+back.tasks.length+' · 프로젝트 '+back.projects.length+')');
  // 옛 형식 백업
  await A.click('#btn-backup');await A.fill('#f-json',JSON.stringify({tasks:[{id:'o1',title:'옛 일정',cat:'prod',date:'2026-05-01',status:'todo'}],projects:[{id:'op',name:'옛 프로젝트',tags:[],progress:30,due:''}],pieces:[]}));
  await A.click('#sheet-form .sheet-foot button.btn:not(.danger)');await sleep(400);
  const old=await A.evaluate(()=>JSON.parse(localStorage.getItem('studio-log-v1')));
  ok(old.tasks.some(t=>t.title==='옛 일정')&&old.projects.some(p=>p.name==='옛 프로젝트'),'T4e 옛 형식 백업도 그대로 불러옴');
  ok(errs.length===0,'T4 페이지 오류 없음 '+errs.join('|'));
  await ctx.close();
}

/* ---------- T5 클라우드 용량 (가짜 Firestore) ---------- */
if(!ONLY||ONLY==='T5'){H.setCur('T5');console.log('\n--- T5 클라우드 용량 ---');
  const errs=[];
  const mk=n=>{const memos=[];for(let i=0;i<n;i++)memos.push({id:'cm'+i,title:'긴 메모 '+i,body:'다'.repeat(Math.min(50000,i<Math.floor(n)?50000:0)),pin:false,created:'2026-12-01T00:00:00.000Z',updated:'2026-12-01T00:00:00.000Z'});return memos};
  // 약 850 KiB 상태(메모 6개 × 5만 자 × 3바이트 ≈ 900KB)
  const ctx0=await ctxFor(browser);const p0=await open(ctx0,errs);
  const baseState=await p0.evaluate(k=>JSON.parse(localStorage.getItem(k)),KEY);await ctx0.close();
  const st=Object.assign({},baseState,{memos:mk(6),appVer:2027010201});delete st.timer;
  const cloud={doc:{data:JSON.stringify(st),updatedAt:Date.now()-60000},version:1,writes:0};
  const ctx=await ctxFor(browser,{cloud});
  await ctx.addInitScript(s=>{if(!localStorage.getItem('__seeded')){localStorage.setItem('studio-log-v1',s.st);localStorage.setItem('studio-log-sync',JSON.stringify({uid:'u1',last:s.ts,dirty:false,mod:0}));localStorage.setItem('studio-log-backup-at',String(Date.now()));localStorage.setItem('__seeded','1')}},{st:JSON.stringify(st),ts:cloud.doc.updatedAt});
  const A=await open(ctx,errs);await sleep(1500);
  const al=await alerts(A);
  ok(/클라우드 용량/.test(al)&&/KiB/.test(al),'T5a 800KiB 넘으면 모든 화면 위 사전 경고: '+(al.match(/\d[\d,]* KiB/)||[''])[0]);
  await A.click('#btn-sync');await sleep(300);
  const kv=await A.$eval('.kv',e=>e.textContent).catch(()=>'');
  ok(/클라우드 크기/.test(kv)&&/한도 1,024 KiB/.test(kv),'T5b 동기화 창에 현재 크기 표시: '+kv.split('클라우드 크기')[1]);
  await A.click('[data-act="close-sheet"]').catch(()=>{});await A.keyboard.press('Escape').catch(()=>{});await sleep(200);
  // 한도를 넘게 키운 뒤 올리기 → 막히고 클라우드·이 기기 기록은 그대로
  const docBefore=cloud.doc.data,wBefore=cloud.writes;
  await A.evaluate(()=>{});
  await A.click('#btn-backup');await A.fill('#f-json',JSON.stringify(Object.assign({},st,{memos:mk(8)})));await A.click('#sheet-form .sheet-foot button.btn:not(.danger)');await sleep(400);
  await A.click('#btn-sync');await sleep(200);await A.click('[data-act="sync-now"]');await sleep(1500);
  const errTxt=await A.$eval('#sheet .err',e=>e.textContent).catch(()=>'');
  ok(/한도/.test(errTxt),'T5c 1MiB를 넘으면 올리지 않고 이유 안내: '+errTxt.slice(0,40));
  ok(cloud.doc.data===docBefore&&cloud.writes===wBefore,'T5c 클라우드의 기존 문서는 그대로 (쓰기 '+cloud.writes+'회)');
  const local=await A.evaluate(k=>JSON.parse(localStorage.getItem(k)).memos.length,KEY);
  ok(local===8,'T5c 이 기기 기록도 그대로 (메모 '+local+'개)');
  await sleep(16000);ok(cloud.writes===wBefore,'T5d 한도 초과는 자동 재시도를 반복하지 않음');
  ok(/클라우드 용량/.test(await alerts(A)),'T5d 한도 초과 경고가 계속 보임');
  ok(errs.length===0,'T5 페이지 오류 없음 '+errs.join('|'));
  await ctx.close();
}

/* ---------- T6 화면 전체 ---------- */
if(!ONLY||ONLY==='T6'){H.setCur('T6');console.log('\n--- T6 화면 ---');
  const errs=[];const ctx=await ctxFor(browser,{viewport:{width:390,height:844}});const A=await open(ctx,errs);
  for(const v of ['today','calendar','studio','piano','memo','stats','notes','compass'/* 옛 주소 */]){await A.evaluate(v=>{location.hash=v},v);await sleep(250)}
  ok(errs.length===0,'T6 모든 화면 열기 오류 없음 '+errs.join('|'));
  await A.evaluate(()=>{location.hash='today'});await sleep(300);await A.screenshot({path:require('path').join(__dirname,'today-mobile.png')});
  await ctx.close();
}
await browser.close();srv.close();
const f=H.results.filter(r=>!r.ok);console.log('\n'+(f.length?'FAILED '+f.length+'/'+H.results.length:'ALL PASSED '+H.results.length));f.forEach(x=>console.log(' -',x.s,x.m));
process.exit(f.length?1:0);
})();
