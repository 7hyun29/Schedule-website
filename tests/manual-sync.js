// 수동 동기화: [지금 동기화]를 누르기 전에는 클라우드를 읽지도 쓰지도 않는다.   실행: node tests/manual-sync.js [index.html 경로]
// 실제 Firebase에 연결하지 않는다. 가짜 Firestore의 읽기·쓰기 횟수를 센다.
const fs=require('fs'),path=require('path');
const H=require('./harness');const {ok,sleep,server,ctxFor,results}=H;
const { chromium } = require('playwright');
const FILE=process.argv[2]||path.join(__dirname,'../index.html'), ONLY=process.argv[3];
const FIX=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/old-2027010205.json'),'utf8'));
const KEY='studio-log-v1',META='studio-log-sync',BASE='studio-log-sync-base';
const clone=x=>JSON.parse(JSON.stringify(x));
const run=id=>!ONLY||ONLY===id;
const sec=(id,name)=>{H.setCur(id);console.log('\n--- '+id+' '+name+' ---')};
(async()=>{
const srv=await server(FILE);const url='http://localhost:'+srv.address().port+'/#today';
const browser=await chromium.launch({...(process.env.CHROME?{executablePath:process.env.CHROME}:{}),args:['--no-sandbox']});
const errs=[];
/* reads/writes: 이 가짜 클라우드에 온 요청 수. fail: 쓰기를 실패시킬 오류 코드 */
const mkCloud=doc=>{const c={version:1,writes:0,reads:0,_doc:doc===undefined?clone(FIX.cloud):doc};Object.defineProperty(c,'doc',{get(){c.reads++;return c._doc},set(v){c._doc=v}});return c};
const data=c=>c._doc?JSON.parse(c._doc.data):null;
const has=(st,t)=>!!st&&st.memos.some(m=>(m.title+m.body).includes(t));
async function device(cloud,items,o={}){
  const ctx=await ctxFor(browser,{cloud});
  await ctx.addInitScript(s=>{if(!localStorage.getItem('__seeded')){for(const k in s)localStorage.setItem(k,s[k]);localStorage.setItem('__seeded','1')}},items||{});
  if(o.init)await ctx.addInitScript(o.init);
  const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));await p.goto(url);await p.waitForSelector('#view > :not(#alerts)');await sleep(1800);return {ctx,p};
}
const reload=async p=>{await p.reload();await p.waitForSelector('#view > :not(#alerts)');await sleep(1800)};
const state=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),KEY);
const meta=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'{}'),META);
const label=p=>p.$eval('#btn-sync',e=>e.textContent);
const addMemo=async(p,t)=>{await p.evaluate(()=>{location.hash='memo'});await sleep(200);await p.fill('#mm-new',t);await p.click('#mm-quick button');await sleep(300)};
const press=async p=>{await p.click('#btn-sync');await p.click('#sheet [data-act="sync-now"]');await sleep(1600)};
const close=async p=>{await p.keyboard.press('Escape');await sleep(200)};
const asks=p=>p.evaluate(()=>{const s=document.querySelector('#sheet');return !s.hidden&&/어느 기록을 쓸까요/.test(s.textContent)});
const mark=c=>({r:c.reads,w:c.writes,d:c._doc&&c._doc.data});
const quiet=(c,m)=>c.reads===m.r&&c.writes===m.w&&(c._doc&&c._doc.data)===m.d;
const diff=(c,m)=>'(읽기 '+(c.reads-m.r)+', 쓰기 '+(c.writes-m.w)+')';
/* 다른 기기가 클라우드에 메모를 더한 것처럼 만든다 */
const remoteAdd=(c,t)=>{const o=data(c);o.memos.push({id:'rm-'+t,title:t,body:'다른 기기',pin:false,created:'2027-01-02T00:00:00.000Z',updated:'2027-01-02T00:00:00.000Z'});c._doc={data:JSON.stringify(o),updatedAt:Date.now()};c.version++};
/* 새 버전으로 이미 한 번 맞춘 기기 상태 (동기화 방식 지정) */
async function synced(mode){
  const c=mkCloud();const d=await device(c,FIX.storage);await press(d.p);
  if(mode==='auto'){await d.p.click('#sheet [data-act="sync-mode"][data-v="auto"]');await sleep(2500)}
  await close(d.p);return {c,...d};
}

if(run('S1')){sec('S1','수동: 다시 열기·바꾸기·기다리기');
  const {c,ctx,p}=await synced();let m=mark(c);
  await addMemo(p,'안 올린 메모');await sleep(2500);
  ok(quiet(c,m)&&await label(p)==='올릴 내용 있음','S1 메모를 써도 올리지 않고 “올릴 내용 있음” '+diff(c,m));
  await reload(p);ok(quiet(c,m),'S1 올리지 않은 메모가 있는 채로 다시 열어도 읽기·쓰기 0회 '+diff(c,m));
  ok(has(await state(p),'안 올린 메모')&&(await meta(p)).dirty===true&&await label(p)==='올릴 내용 있음','S1 메모는 이 기기에 남고 “올릴 내용 있음” 유지');
  await reload(p);await p.evaluate(()=>{window.dispatchEvent(new Event('online'));document.dispatchEvent(new Event('visibilitychange'))});await sleep(1500);
  ok(quiet(c,m),'S1 여러 번 열기·인터넷 재연결·화면 복귀에도 0회 '+diff(c,m));
  await press(p);ok(has(data(c),'안 올린 메모')&&c.writes===m.w+1&&await label(p)==='동기화됨','S1 [지금 동기화] 한 번이면 올라감');await close(p);
  m=mark(c);remoteAdd(c,'폰에서 쓴 메모');m=mark(c);await reload(p);
  ok(quiet(c,m)&&!has(await state(p),'폰에서 쓴 메모'),'S1 다른 기기 변경도 누르기 전에는 받지 않음 '+diff(c,m));
  await press(p);ok(has(await state(p),'폰에서 쓴 메모'),'S1 누르면 받음');await close(p);
  await addMemo(p,'둘째 메모');remoteAdd(c,'또 폰 메모');await reload(p);ok(!has(data(c),'둘째 메모'),'S1 양쪽이 바뀐 채 다시 열어도 그대로');
  await press(p);const s=await state(p);ok(['둘째 메모','또 폰 메모','안 올린 메모'].every(t=>has(s,t)&&has(data(c),t)),'S1 누르면 양쪽 변경이 모두 합쳐짐');
  await ctx.close();
}
if(run('S2')){sec('S2','수동: 데이터 이전');
  const c=mkCloud(),m=mark(c);const {ctx,p}=await device(c,FIX.storage);
  const s=await state(p);
  ok(s.memos.some(x=>String(x.id).startsWith('mv-')),'S2 이전은 이 기기에서 끝남');
  ok(quiet(c,m),'S2 이전 결과를 저절로 올리지 않음 '+diff(c,m));
  ok(await label(p)==='올릴 내용 있음','S2 “올릴 내용 있음” 표시: '+await label(p));
  await reload(p);ok(quiet(c,m)&&(await state(p)).memos.length===s.memos.length,'S2 다시 열어도 그대로 '+diff(c,m));
  await press(p);ok(data(c).memos.length===s.memos.length&&data(c).notes.every(n=>n.id==='tip-feynman'),'S2 누르면 옮긴 메모가 올라감');
  await ctx.close();
}
if(run('S3')){sec('S3','수동: 로그인·최초 연결');
  const local=JSON.parse(FIX.storage[KEY]);local.memos.push({id:'only',title:'이 기기에만 있는 메모',body:'x',pin:false,created:'',updated:''});
  let c=mkCloud(),m=mark(c);let d=await device(c,{[KEY]:JSON.stringify(local)});
  ok(quiet(c,m)&&!(await asks(d.p))&&has(await state(d.p),'이 기기에만'),'S3a 기록이 있는 기기로 처음 로그인: 누르기 전 읽기·쓰기 0회 '+diff(c,m));
  ok(await label(d.p)==='동기화 필요','S3a 아직 맞추지 않았다고 표시: '+await label(d.p));
  await addMemo(d.p,'로그인 뒤 메모');await reload(d.p);ok(quiet(c,m),'S3a 바꾸고 다시 열어도 0회 '+diff(c,m));
  await press(d.p);ok(await asks(d.p)&&c.writes===0&&has(await state(d.p),'로그인 뒤 메모'),'S3a 누르면 덮어쓰지 않고 어느 기록을 쓸지 물음');
  await close(d.p);m=mark(c);await reload(d.p);ok(quiet(c,m)&&has(await state(d.p),'이 기기에만'),'S3a 고르지 않고 다시 열어도 양쪽 그대로 '+diff(c,m));
  await press(d.p);ok(await asks(d.p)&&c.writes===0,'S3a 다시 눌러도 합치거나 덮지 않고 다시 물음');
  await d.p.click('#sheet [data-act="sync-use-local"]');await sleep(1500);ok(has(data(c),'이 기기에만')&&has(data(c),'로그인 뒤 메모'),'S3a 이 기기 기록을 고르면 올라감');await d.ctx.close();
  c=mkCloud();m=mark(c);d=await device(c,{});ok(quiet(c,m),'S3b 빈 기기로 처음 로그인: 0회 '+diff(c,m));
  await press(d.p);ok(!(await asks(d.p))&&has(await state(d.p),'직접 쓴 메모'),'S3b 누르면 클라우드 기록을 받음');await d.ctx.close();
  c=mkCloud(null);m=mark(c);d=await device(c,{[KEY]:JSON.stringify(local)});ok(quiet(c,m),'S3c 클라우드가 비어 있어도 저절로 올리지 않음 '+diff(c,m));
  await press(d.p);ok(has(data(c),'이 기기에만'),'S3c 누르면 첫 기록이 올라감');await d.ctx.close();
}
if(run('S4')){sec('S4','수동: 실패와 재시도, 방식 바꾸기');
  const init=()=>{const s=window.setTimeout;window.setTimeout=(f,ms,...a)=>s(f,ms>=15000&&ms<=900000?300:ms,...a)}; // 재시도 대기를 줄인다
  const c=mkCloud();const {ctx,p}=await device(c,FIX.storage,{init});await press(p);await close(p);
  await addMemo(p,'실패할 메모');
  let bump=true;const v=Object.getOwnPropertyDescriptor(c,'version');let ver=c.version;Object.defineProperty(c,'version',{configurable:true,get(){return bump?ver++:ver},set(x){ver=x}}); // 쓰는 동안 계속 바뀌어 실패(aborted)
  await press(p);const w=c.writes;let m=mark(c);await sleep(2000);
  ok(c.writes===w&&c.reads===m.r&&has(await state(p),'실패할 메모'),'S4 올리기에 실패하면 저절로 재시도하지 않고 기록은 남음 '+diff(c,m));
  ok(await label(p)==='동기화 오류','S4 오류 표시');
  bump=false;await p.click('#sheet [data-act="sync-now"]');await sleep(1500);ok(has(data(c),'실패할 메모'),'S4 다시 누르면 올라감');
  await p.click('#sheet [data-act="sync-mode"][data-v="auto"]');await sleep(800);await close(p);
  await addMemo(p,'곧 수동으로');await p.click('#btn-sync');await p.click('#sheet [data-act="sync-mode"][data-v="manual"]');m=mark(c);await sleep(2500);
  ok(quiet(c,m)&&!has(data(c),'곧 수동으로'),'S4 자동에서 수동으로 바꾸면 예약된 올리기도 취소 '+diff(c,m));
  await ctx.close();
}
if(run('S5')){sec('S5','자동 모드는 그대로');
  const {c,ctx,p}=await synced('auto');
  ok(data(c).settings.syncMode==='auto','S5 (준비) 자동으로 바꾸면 저절로 올라감');
  await addMemo(p,'자동 메모');await sleep(2500);ok(has(data(c),'자동 메모'),'S5 바꾸면 1~2초 뒤 저절로 올라감');
  remoteAdd(c,'폰 자동 메모');await reload(p);ok(has(await state(p),'폰 자동 메모'),'S5 다시 열면 저절로 받음');
  await p.evaluate(()=>{location.hash='memo'});await sleep(200);await p.fill('#mm-new','닫기 직전 메모');await p.click('#mm-quick button');await reload(p);await sleep(800);
  ok(has(data(c),'닫기 직전 메모'),'S5 올리지 못하고 닫아도 다시 열면 저절로 올라감');
  await ctx.close();
}
ok(errs.length===0,'페이지 오류 없음 '+errs.join('|'));
await browser.close();srv.close();
const bad=results.filter(r=>!r.ok);console.log('\n'+(bad.length?'FAILED '+bad.length+' / '+results.length:'ALL PASSED '+results.length));process.exit(bad.length?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
