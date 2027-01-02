// 통계·학습 노트·나의 기준 제거와, 직접 쓴 내용의 메모 이전 테스트.   실행: node tests/migrate.js [index.html 경로]
// 데이터는 fixtures/old-2027010205.json (이전 버전 앱이 저장·동기화·내보낸 모양의 가짜 데이터)을 쓴다.
const fs=require('fs'),path=require('path');
const H=require('./harness');const {ok,sleep,waitFor,server,ctxFor,results}=H;
const { chromium } = require('playwright');
const FILE=process.argv[2]||path.join(__dirname,'../index.html'), ONLY=process.argv[3];
const FIX=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/old-2027010205.json'),'utf8'));
const KEY='studio-log-v1';
const OLD=JSON.parse(FIX.storage[KEY]);
const clone=x=>JSON.parse(JSON.stringify(x));
const canon=x=>Array.isArray(x)?'['+x.map(canon).join(',')+']':x&&typeof x==='object'?'{'+Object.keys(x).sort().filter(k=>x[k]!==undefined).map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}':JSON.stringify(x);
const run=id=>!ONLY||ONLY===id;
const sec=(id,name)=>{H.setCur(id);console.log('\n--- '+id+' '+name+' ---')};

(async()=>{
const srv=await server(FILE);const base='http://localhost:'+srv.address().port+'/';
const browser=await chromium.launch({...(process.env.CHROME?{executablePath:process.env.CHROME}:{}),args:['--no-sandbox']});

/* ---------- 도우미 ---------- */
async function newCtx(items,opts){
  const ctx=await ctxFor(browser,opts||{});
  if(items)await ctx.addInitScript(s=>{if(!localStorage.getItem('__seeded')){for(const k in s)localStorage.setItem(k,s[k]);localStorage.setItem('__seeded','1')}},items);
  return ctx;
}
const open=async(ctx,errs,hash='#today')=>{const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));await p.goto(base+hash);await p.waitForSelector('#view > :not(#alerts)');await sleep(500);return p};
const state=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),KEY);
const moved=st=>(st.memos||[]).filter(m=>String(m.id).startsWith('mv-'));
const toastT=p=>p.$eval('#toast',e=>e.hidden?'':e.textContent).catch(()=>'');
const go=async(p,h)=>{await p.evaluate(h=>{location.hash=h},h);await sleep(250)};
const snaps=p=>p.evaluate(()=>new Promise((res,rej)=>{const r=indexedDB.open('studio-log',1);r.onerror=()=>rej(r.error);r.onsuccess=()=>{const g=r.result.transaction('snaps').objectStore('snaps').getAll();g.onsuccess=()=>{r.result.close();res(g.result.map(x=>({reason:x.reason,str:x.str})))};g.onerror=()=>rej(g.error)}}));
/* 이전 버전 기록이 하나도 빠지거나 바뀌지 않았는가 (새 버전이 더한 반복 회차는 허용) */
function preserved(st,old){
  const bad=[];
  for(const k of ['tasks','series','projects','pieces','days','maybe','routines','notes','noteSecs']){
    const by=Object.fromEntries((st[k]||[]).map(x=>[x.id,x]));
    for(const x of old[k]||[])if(!by[x.id]||canon(by[x.id])!==canon(x))bad.push(k+':'+x.id);
  }
  if(canon(st.compass)!==canon(old.compass))bad.push('compass');
  for(const m of old.memos)if(!(st.memos||[]).some(y=>canon(y)===canon(m)))bad.push('memo:'+m.id);
  return bad;
}
const titles=st=>moved(st).map(m=>m.title).sort();
// 옮겨야 하는 메모. 손대지 않은 파인만 팁은 옮기지 않는다
const WANT_ALL=['나의 기준 · 연주','나의 기준 · 음악 작업','만든 목차의 팁','직접 쓴 팁','학습 노트 목차'].sort();
const noDup=st=>new Set(st.memos.map(m=>m.id)).size===st.memos.length&&new Set(st.memos.map(m=>m.title+'\n'+m.body)).size===st.memos.length;
const importJson=async(p,obj)=>{await p.click('#btn-backup');await p.waitForSelector('#f-json');await p.fill('#f-json',JSON.stringify(obj));await p.click('#sheet-form .sheet-foot button.btn:not(.danger)');await sleep(500)};
const exportJson=async p=>{await p.click('#btn-backup');await p.waitForSelector('#sheet [data-act="export-file"]');const [d]=await Promise.all([p.waitForEvent('download'),p.click('#sheet [data-act="export-file"]')]);const o=JSON.parse(fs.readFileSync(await d.path(),'utf8'));await p.keyboard.press('Escape');await sleep(150);return o};
const delMemo=async(p,id)=>{await go(p,'memo');await p.click('.mm-open[data-act="memo-edit"][data-id="'+id+'"]');await p.click('#sheet [data-act="memo-del"]');await sleep(300)};
const editMemo=async(p,id,body)=>{await go(p,'memo');await p.click('.mm-open[data-act="memo-edit"][data-id="'+id+'"]');await p.fill('#mm-body',body);await p.click('#sheet-form .sheet-foot button.btn:not(.danger)');await sleep(300)};
const N1=st=>moved(st).find(m=>m.id.startsWith('mv-note-n1-'));

/* ---------- M1 저장된 기록 이전 ---------- */
if(run('M1')){sec('M1','이전 버전 기록을 열면');
  const errs=[];const ctx=await newCtx({[KEY]:FIX.storage[KEY]});const A=await open(ctx,errs);
  const toast=await toastT(A);
  const st=await state(A);
  ok(preserved(st,OLD).length===0,'M1 일정·프로젝트·연습곡·하루 목표·데일리·되면 하기·노트 원본·기준 원본·기존 메모 그대로 '+preserved(st,OLD).join(' '));
  ok(canon(titles(st))===canon(WANT_ALL)&&st.memos.length===OLD.memos.length+5,'M1 직접 쓴 내용 5건을 메모로 옮김: '+titles(st).join(', '));
  ok(!st.memos.some(m=>/파인만/.test(m.title)),'M1 손대지 않은 기본 팁은 옮기지 않음');
  const n1=N1(st),piano=moved(st).find(m=>m.title==='나의 기준 · 연주'),prod=moved(st).find(m=>m.title==='나의 기준 · 음악 작업'),secs=moved(st).find(m=>m.title==='학습 노트 목차');
  ok(n1&&n1.pin===true&&n1.updated==='2026-12-03T00:00:00.000Z'&&n1.body==='[학습 노트 · 사운드 디자인]\n리버브 프리딜레이 20ms\n\n자료 링크: https://example.com/a','M1 노트의 목차·내용·링크·고정·수정일 유지');
  ok(prod&&prod.body==='[좌우명]\n내가 바꾼 좌우명\n\n[원칙]\n원칙 하나\n원칙 둘','M1 기준은 직접 쓴 칸만 (기본 문구 제외): '+(prod&&prod.body.replace(/\n/g,'⏎')));
  ok(piano&&piano.body==='[목표]\n내가 쓴 목표','M1 연주 기준도 직접 쓴 칸만');
  ok(secs&&/8\. 내가 만든 목차/.test(secs.body),'M1 직접 만든 목차 이름 보관');
  ok(Array.isArray(st.moved)&&st.moved.length===5&&noDup(st),'M1 옮긴 id 5개 기록, 중복 없음');
  ok(/메모 5개로 옮겼어요/.test(toast),'M1 옮겼다는 안내: '+toast);
  const sn=(await snaps(A)).filter(x=>x.reason==='before-move');
  ok(sn.length===1&&sn[0].str===FIX.storage[KEY],'M1 이전 전 원본을 자동 보관본에 그대로 남김');
  await go(A,'memo');const txt=await A.$eval('#view',e=>e.textContent);
  ok(WANT_ALL.every(t=>txt.includes(t))&&txt.includes('직접 쓴 메모'),'M1 메모 화면에서 보임');

  /* M2 여러 번 열어도 그대로 */
  sec('M2','중복 이전 방지');
  await A.reload();await sleep(800);await A.reload();await sleep(800);
  const again=await state(A);
  ok(canon(again.memos)===canon(st.memos)&&canon(again.moved)===canon(st.moved),'M2 새로고침 두 번 뒤에도 메모 수·내용 같음 ('+again.memos.length+'개)');
  ok((await snaps(A)).filter(x=>x.reason==='before-move').length===1,'M2 이전 전 보관본은 하나만');
  ok(!/옮겼어요/.test(await toastT(A)),'M2 안내를 다시 띄우지 않음');

  /* M3 옮긴 메모를 고치거나 지우면 그대로 둔다 */
  sec('M3','옮긴 메모 수정·삭제');
  await delMemo(A,n1.id);
  await editMemo(A,prod.id,'고쳐 쓴 기준');
  await A.reload();await sleep(800);
  let s3=await state(A);
  ok(!s3.memos.some(m=>m.id===n1.id),'M3 지운 메모를 다시 만들지 않음');
  ok(s3.memos.filter(m=>m.title==='나의 기준 · 음악 작업').length===1&&s3.memos.find(m=>m.id===prod.id).body==='고쳐 쓴 기준','M3 고친 메모 유지, 옛 내용 사본 없음');
  ok(s3.notes.some(n=>n.id==='n1'),'M3 메모를 지워도 노트 원본은 데이터에 남음');

  /* M4 이전 전 보관본으로 되살리기 */
  sec('M4','자동 보관본 복구');
  const openSnap=async()=>{await A.click('#btn-backup');await A.click('#sheet [data-act="snaps"]');await sleep(500)};
  await openSnap();
  const row=A.locator('.snap',{hasText:'메뉴 정리 전 원본'});
  ok(await row.count()===1,'M4 보관본 목록에 “메뉴 정리 전 원본”');
  await row.locator('[data-act="snap-memos"]').click();await sleep(600);
  let s4=await state(A);
  ok(s4.memos.some(m=>m.id===n1.id)&&s4.memos.find(m=>m.id===prod.id).body==='고쳐 쓴 기준'&&noDup(s4),'M4 [메모만 되살리기]: 지운 메모만 돌아오고 고친 메모는 그대로');
  await A.keyboard.press('Escape');await sleep(200);await openSnap();
  await A.locator('.snap',{hasText:'메뉴 정리 전 원본'}).locator('[data-act="snap-all"]').click();await sleep(600);
  s4=await state(A);
  ok(preserved(s4,OLD).length===0&&canon(titles(s4))===canon(WANT_ALL)&&noDup(s4),'M4 [전체 되돌리기]: 이전 전 기록 전체 복구 '+preserved(s4,OLD).join(' '));
  ok(errs.length===0,'M1~M4 페이지 오류 없음 '+errs.join('|'));await ctx.close();
}

/* ---------- M5 JSON 백업 호환 ---------- */
if(run('M5')){sec('M5','JSON 백업');
  const errs=[];const ctx=await newCtx(null);const A=await open(ctx,errs);
  let st=await state(A);
  ok(!st||(moved(st).length===0&&st.memos.length===0&&st.notes.length===0),'M5 새로 설치하면 옮긴 메모·안내 노트 없음');
  ok((await snaps(A)).every(x=>x.reason!=='before-move'),'M5 새 설치에는 이전 전 보관본 없음');
  ok(!('moved' in FIX.backup),'M5 (확인) 예전 백업 파일에는 이전 표시가 없음');
  await importJson(A,FIX.backup);st=await state(A);
  ok(preserved(st,OLD).length===0&&canon(titles(st))===canon(WANT_ALL)&&noDup(st),'M5 예전 백업 불러오기: 기록 그대로 + 메모 이전 '+preserved(st,OLD).join(' '));
  await importJson(A,FIX.backup);const st2=await state(A);
  ok(st2.memos.length===st.memos.length&&noDup(st2),'M5 같은 백업을 다시 불러와도 중복 없음');
  await delMemo(A,N1(st2).id);await go(A,'today');
  const exp=await exportJson(A);
  ok(exp.app==='studio-log'&&exp.v===1&&['tasks','projects','pieces','notes','noteSecs','compass','memos'].every(k=>k in exp)&&exp.moved.length===5,'M5 새 백업도 같은 형식(v1) + 원본 항목 포함 + 이전 표시');
  const ctx2=await newCtx(null);const B=await open(ctx2,errs);
  await importJson(B,exp);const sb=await state(B);
  ok(preserved(sb,OLD).length===0&&sb.memos.length===st2.memos.length-1&&!N1(sb),'M5 새 백업 불러오기: 지운 메모는 되살아나지 않음');
  // 사용자가 고친 기본 팁은 옮기고, 아무것도 안 쓴 기준·예전 기본 목차 이름은 옮기지 않는다
  const v=clone(FIX.backup);v.notes=v.notes.filter(n=>n.id==='tip-feynman');v.notes[0].body+=' 내가 덧붙임';
  v.noteSecs=v.noteSecs.slice(0,7);v.noteSecs[3].title='피아노 연습법';
  v.compass={};v.memos=[]; // compass가 비어 있으면 기본 문구로 채워진다
  const ctx3=await newCtx(null);const C=await open(ctx3,errs);
  await importJson(C,v);const sc=await state(C);
  ok(moved(sc).length===1&&/파인만/.test(moved(sc)[0].title)&&/내가 덧붙임/.test(moved(sc)[0].body),'M5 고친 기본 팁만 옮김, 기본 기준·기본 목차는 제외: '+titles(sc).join(', '));
  ok(errs.length===0,'M5 페이지 오류 없음 '+errs.join('|'));await ctx.close();await ctx2.close();await ctx3.close();
}

/* ---------- M6 기기 간 동기화 (가짜 Firestore) ---------- */
const newCloud=()=>({doc:clone(FIX.cloud),version:1,writes:0});
const cdata=c=>JSON.parse(c.doc.data);
const device=async(cloud,errs,items)=>{const ctx=await newCtx(items===undefined?FIX.storage:items,{cloud});const p=await open(ctx,errs);await sleep(1500);return {ctx,p}};
const syncNow=async p=>{await p.click('#btn-sync');await p.click('#sheet [data-act="sync-now"]');await sleep(1500);await p.keyboard.press('Escape');await sleep(200)};
const asks=p=>p.evaluate(()=>{const s=document.querySelector('#sheet');return !s.hidden&&/어느 기록을 쓸까요/.test(s.textContent)});
if(run('M6')){sec('M6','두 기기 동기화');
  const errs=[];const cloud=newCloud();
  const A=await device(cloud,errs);
  ok(!(await asks(A.p)),'M6a 업그레이드한 기기: “어느 기록” 질문 없음');
  // 업그레이드만 하고 바꾼 것이 없으면 클라우드는 그대로 둔다(기존 동작). 각 기기가 같은 메모를 만든다.
  await syncNow(A.p);
  ok(cloud.writes===0&&canon(cdata(cloud))===canon(JSON.parse(FIX.cloud.data)),'M6a 바꾼 것이 없으면 클라우드 문서는 그대로');
  await go(A.p,'memo');await A.p.fill('#mm-new','업그레이드 뒤 새 메모');await A.p.click('#mm-quick button');await sleep(300);await go(A.p,'today');await syncNow(A.p);
  let c=cdata(cloud),s=await state(A.p);
  ok(canon(titles(c))===canon(WANT_ALL)&&noDup(c)&&noDup(s)&&c.memos.length===OLD.memos.length+6&&preserved(c,OLD).length===0,'M6a 바꾼 뒤 올리면 클라우드에 기록 보존 + 메모 한 벌 '+preserved(c,OLD).join(' '));
  ok(c.appVer>JSON.parse(FIX.cloud.data).appVer,'M6a 클라우드에 새 버전 표시 (예전 버전 기기는 덮어쓰지 못함)');
  const w=cloud.writes;await syncNow(A.p);ok(cloud.writes===w,'M6a 다시 눌러도 불필요한 쓰기 없음 ('+w+'→'+cloud.writes+')');
  const B=await device(cloud,errs);await syncNow(B.p);
  c=cdata(cloud);const sb=await state(B.p);
  ok(!(await asks(B.p))&&canon(titles(c))===canon(WANT_ALL)&&noDup(c)&&noDup(sb)&&sb.memos.length===OLD.memos.length+6,'M6b 두 번째 기기를 업그레이드해도 중복 없음 ('+sb.memos.length+'개)');
  const D=await device(cloud,errs,null);await syncNow(D.p);
  const sd=await state(D.p);
  ok(!(await asks(D.p))&&sd.memos.length===OLD.memos.length+6&&preserved(sd,OLD).length===0,'M6d 새 기기 로그인: 질문 없이 클라우드 기록을 받음');
  await A.ctx.close();await B.ctx.close();await D.ctx.close();

  const cl2=newCloud();const A2=await device(cl2,errs);await syncNow(A2.p);
  const gone=N1(await state(A2.p)).id;await delMemo(A2.p,gone);await go(A2.p,'today');await syncNow(A2.p);
  ok(!cdata(cl2).memos.some(m=>m.id===gone),'M6c (준비) A에서 지운 메모가 클라우드에도 없음');
  const B2=await device(cl2,errs);await syncNow(B2.p);
  ok(!cdata(cl2).memos.some(m=>m.id===gone)&&!(await state(B2.p)).memos.some(m=>m.id===gone),'M6c 아직 예전 상태인 B를 업그레이드해도 지운 메모가 되살아나지 않음');
  await syncNow(A2.p);ok(!(await state(A2.p)).memos.some(m=>m.id===gone),'M6c A에도 되살아나지 않음');
  await A2.ctx.close();await B2.ctx.close();

  // 업그레이드 전에 다른 기기(예전 버전)가 노트를 고쳐 올린 경우
  const cl3=newCloud();const d3=cdata(cl3);d3.notes.find(n=>n.id==='n1').body='다른 기기에서 고친 내용';cl3.doc={data:JSON.stringify(d3),updatedAt:cl3.doc.updatedAt+1000};
  const E=await device(cl3,errs);await syncNow(E.p);
  let se=await state(E.p);let n1=moved(se).filter(m=>m.id.startsWith('mv-note-n1-'));
  ok(n1.length===1&&/다른 기기에서 고친 내용/.test(n1[0].body)&&noDup(cdata(cl3)),'M6e 클라우드에서 고쳐진 노트는 최신 내용 메모 하나');
  await E.ctx.close();
  // 이 기기에서 고치고 아직 올리지 않은 채 업그레이드
  const cl4=newCloud();const items=clone(FIX.storage);const l=JSON.parse(items[KEY]);l.notes.find(n=>n.id==='n1').body='이 기기에서 고치고 안 올림';items[KEY]=JSON.stringify(l);
  const meta=JSON.parse(items['studio-log-sync']);meta.dirty=true;items['studio-log-sync']=JSON.stringify(meta);
  const F=await device(cl4,errs,items);await syncNow(F.p);
  const cf=cdata(cl4);n1=moved(cf).filter(m=>m.id.startsWith('mv-note-n1-'));
  ok(n1.length===1&&/안 올림/.test(n1[0].body)&&noDup(cf)&&noDup(await state(F.p)),'M6f 올리지 못한 노트 수정도 메모로 옮겨 올림');
  await F.ctx.close();
  ok(errs.length===0,'M6 페이지 오류 없음 '+errs.join('|'));
}

/* ---------- M7 메뉴와 제거된 화면 ---------- */
if(run('M7')){sec('M7','메뉴 5개, 제거된 화면');
  const errs=[];
  for(const [w,nav] of [[1200,'#nav'],[390,'#tabs'],[320,'#tabs']]){
    const ctx=await newCtx({[KEY]:FIX.storage[KEY]},{viewport:{width:w,height:800}});const A=await open(ctx,errs);
    const items=await A.$$eval(nav+' a',a=>a.map(x=>x.textContent.trim()));
    ok(canon(items)===canon(['오늘','캘린더','작업실','연주','메모'])&&await A.isVisible(nav),'M7 '+w+'px 메뉴 5개: '+items.join('/'));
    const found=[];
    for(const v of ['today','calendar','studio','piano','memo']){
      await go(A,v);
      const views=v==='today'?['goals','daily','maybe','sched']:[''];
      for(const t of views){
        if(t){await A.click('#tt-'+t).catch(()=>{});await sleep(150)}
        const n=await A.$$eval('a[href="#stats"],a[href="#notes"],a[href="#compass"],[data-act^="nt-"],[data-act^="cp-"],.tc-motto,.chart,.tiles',e=>e.length);
        if(n)found.push(v+'/'+t+':'+n);
      }
    }
    ok(found.length===0,'M7 '+w+'px 제거된 화면으로 가는 버튼·링크, 좌우명, 통계 조각 없음 '+found.join(' '));
    for(const [old,to] of [['stats','today'],['notes','memo'],['compass','memo']]){
      await go(A,'calendar');await go(A,old);
      ok(await A.evaluate(()=>location.hash)==='#'+to,'M7 '+w+'px 옛 주소 #'+old+' → #'+to);
    }
    const B=await open(ctx,errs,'#notes');ok(await B.evaluate(()=>location.hash)==='#memo','M7 옛 주소로 바로 열어도 메모 화면');
    await ctx.close();
  }
  const src=fs.readFileSync(FILE,'utf8');
  const left=['statData','vStats','barChart','drawCharts','vNotes','noteSheet','vCompass','cpSheet','seedTips','mottoCard','todayPrinciple'].filter(n=>src.includes(n));
  ok(left.length===0,'M7 통계·노트·기준 코드가 남아 있지 않음 '+left.join(' '));
  ok(errs.length===0,'M7 페이지 오류 없음 '+errs.join('|'));
}

/* ---------- M8 320px 화면 넘침 ---------- */
if(run('M8')){sec('M8','320px 넘침');
  const errs=[];
  const L='아주긴제목'.repeat(12)+' aVeryLongUnbrokenEnglishWordForOverflowTesting0123456789';
  const o=clone(OLD),today=await (async()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')})();
  o.curDay=today;
  Object.assign(o.projects[0],{name:L,aim:L,note:L+'\nhttps://example.com/'+'a'.repeat(80),subs:[{id:'s',text:L,done:false}]});
  Object.assign(o.pieces[0],{title:L,composer:L,section:L,aim:L});
  Object.assign(o.tasks[0],{title:L,date:today,time:'10:00',timeEnd:'12:30'});
  o.maybe=[{id:'m1',title:L,cat:'job',done:false,ref:{type:'custom',id:'m1'}}];
  o.routines=[{id:'r1',title:L,kind:'learn',note:L,link:'https://example.com',days:[]}];
  o.days=[{id:today,wake:'07:30',blocks:[],goals:[{id:'g1',title:L,cat:'prod',done:false,ref:{type:'custom',id:'g1'},subs:[{id:'x',text:L,done:false}]},{id:'g2',title:'목표 둘',cat:'etc',done:true,ref:{type:'custom',id:'g2'}}]}];
  o.memos=[{id:'mm1',title:L,body:L+' https://example.com/'+'b'.repeat(90),pin:true,created:new Date().toISOString(),updated:new Date().toISOString()}];
  const ctx=await newCtx({[KEY]:JSON.stringify(o)},{viewport:{width:320,height:640}});const A=await open(ctx,errs);
  const over=()=>A.evaluate(()=>{const W=document.documentElement.clientWidth,out=[];
    const clipped=e=>{for(let p=e.parentElement;p&&p!==document.body;p=p.parentElement)if(getComputedStyle(p).overflowX!=='visible')return true;return false};
    document.querySelectorAll('body *').forEach(e=>{const r=e.getBoundingClientRect();if(!r.width||!r.height||(getComputedStyle(e).position==='absolute'&&r.width<=1))return;
      if((r.right>W+.5||r.left<-.5)&&!clipped(e))out.push(e.tagName+'.'+e.getAttribute('class')+' '+Math.round(r.right))});
    return document.documentElement.scrollWidth>W||out.length?document.documentElement.scrollWidth+' '+out.slice(0,3).join(', '):''});
  const bad=[];const check=async n=>{const r=await over();if(r)bad.push(n+' ['+r+']')};
  for(const v of ['today','calendar','studio','piano','memo']){
    await go(A,v);await check(v);
    if(v==='today')for(const t of ['goals','daily','maybe','sched']){await A.click('#tt-'+t);await sleep(150);await check(v+'/'+t)}
  }
  await go(A,'today');
  for(const t of ['동기화 켜기','올릴 내용 있음','동기화 오류','기록 선택 필요']){
    await A.evaluate(t=>{document.getElementById('btn-sync').textContent=t},t);await check('머리글 '+t);
    await A.evaluate(()=>{const p=document.getElementById('pill');p.classList.add('on');p.textContent='1:02:03'});await check('머리글+타이머 '+t);
    await A.evaluate(()=>document.getElementById('pill').classList.remove('on'));
  }
  let sheets=0;
  for(const [v,s] of [['today','#btn-prefs'],['today','#btn-backup'],['today','#btn-sync'],['studio','[data-act="new-proj"]'],['studio','[data-act="edit-proj"]'],['piano','[data-act="new-piece"]'],['piano','[data-act="edit-piece"]'],['calendar','[data-act="new-task"]'],['memo','[data-act="memo-edit"]']]){
    await go(A,v);const el=A.locator(s).first();if(!(await el.count()))continue;
    await el.click();await sleep(300);sheets++;await check('창 '+s);await A.keyboard.press('Escape');await sleep(150);
  }
  ok(sheets>=8,'M8 (확인) 입력 창 '+sheets+'개를 열어 봄');
  ok(bad.length===0,'M8 긴 내용이 있어도 320px에서 화면 밖으로 넘치지 않음 '+bad.slice(0,5).join(' / '));
  ok(errs.length===0,'M8 페이지 오류 없음 '+errs.join('|'));await ctx.close();
}
await browser.close();srv.close();
const fail=results.filter(r=>!r.ok);console.log('\n'+(fail.length?'FAILED '+fail.length+' / '+results.length:'ALL PASSED '+results.length));process.exit(fail.length?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
