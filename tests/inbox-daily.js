// 미분류 할 일·카테고리·분류하기, 데일리 그룹·건너뛰기·일시 중지.   실행: node tests/inbox-daily.js [index.html 경로] [묶음]
const fs=require('fs'),path=require('path');
const H=require('./harness');const {ok,sleep,waitFor,server,ctxFor,results}=H;
const { chromium } = require('playwright');
const FILE=process.argv[2]||path.join(__dirname,'../index.html'), ONLY=process.argv[3];
const FIX=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/old-2027010205.json'),'utf8'));
const KEY='studio-log-v1',clone=x=>JSON.parse(JSON.stringify(x));
const run=id=>!ONLY||ONLY===id,sec=(id,n)=>{H.setCur(id);console.log('\n--- '+id+' '+n+' ---')};
const addD=(s,n)=>{const d=new Date(s+'T12:00:00');d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
(async()=>{
const srv=await server(FILE);const url='http://localhost:'+srv.address().port+'/';
const browser=await chromium.launch({...(process.env.CHROME?{executablePath:process.env.CHROME}:{}),args:['--no-sandbox']});
const errs=[];
async function open(items,o={}){
  const ctx=await ctxFor(browser,{inbox:true,viewport:o.viewport,cloud:o.cloud});
  await ctx.addInitScript(s=>{if(!localStorage.getItem('__seeded')){for(const k in s)localStorage.setItem(k,s[k]);localStorage.setItem('__seeded','1')}},items||{[KEY]:FIX.storage[KEY]});
  if(o.init)await ctx.addInitScript(o.init);
  const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));await p.goto(url+'#memo');await p.waitForSelector('#mm-new');await sleep(900);return {ctx,p};
}
const state=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),KEY);
const go=async(p,h)=>{await p.evaluate(h=>{location.hash=h},h);await sleep(150)};
const toast=p=>p.$eval('#toast',e=>e.hidden?'':e.textContent);
const add=async(p,t)=>{await p.fill('#mm-new',t);await p.click('#mm-quick button');await sleep(150)};
const texts=p=>p.$$eval('.ib-list .ib-text',e=>e.map(x=>x.textContent));
const pick=async(p,...ts)=>{for(const t of ts)await p.click('.ib-row:has(.ib-text:text-is("'+t+'")) .ib-ck')};
const classify=async(p,ts,dest,fn)=>{await pick(p,...ts);await p.click('[data-act="ib-gosel"]');await p.click('.ib-dest label:has(#ib-to-'+dest+')');if(fn)await fn();await p.click('#sheet-form button.btn.primary');await sleep(250)};
const undo=async p=>{await p.click('#toast [data-act="undo"]');await sleep(250)};
const closed=p=>p.$eval('#sheet',e=>e.hidden);
const err=p=>p.$eval('#f-err',e=>e.textContent).catch(()=>'');
const has=(a,t)=>a.find(x=>[x.title,x.text,x.name,x.body].includes(t));
const inb=s=>s.inbox.map(x=>x.text);

if(run('I1')){sec('I1','여러 줄 등록·수정·선택·검색·고정·순서');
  const {ctx,p}=await open();
  ok((await p.$eval('[data-t="ib"]',e=>e.getAttribute('aria-pressed')))==='true','I1 메모 화면은 미분류에서 시작');
  await add(p,'- 우유 사기\r\n\n  마이크 수리 맡기기  \n• 스케일 연습\n[ ] 세금 서류\n1. 번호는 그대로');
  let s=await state(p);
  ok(JSON.stringify(inb(s))===JSON.stringify(['우유 사기','마이크 수리 맡기기','스케일 연습','세금 서류','1. 번호는 그대로'])&&await p.inputValue('#mm-new')==='','I1 줄마다 할 일 하나, 빈 줄·글머리 기호 제외, 적은 순서 유지');
  await undo(p);s=await state(p);ok(s.inbox.length===0&&(await p.inputValue('#mm-new')).includes('우유 사기'),'I1 등록 되돌리기 → 적은 글이 입력칸으로 돌아옴');
  await p.click('#mm-quick button');await sleep(150);
  await p.click('.ib-row:nth-child(3) .ib-pin');ok((await texts(p))[0]==='스케일 연습','I1 고정하면 맨 위');await p.click('.ib-row:nth-child(1) .ib-pin');
  await p.click('.ib-text:text-is("우유 사기")');await p.fill('#ib-text','우유와 빵 사기');await p.click('#sheet-form .sheet-foot .primary');await sleep(150);ok((await texts(p))[0]==='우유와 빵 사기','I1 수정');
  await p.click('[data-act="reorder"][data-kind="ib"]');
  const h=await p.locator('.ib-row').nth(0).locator('.drag-h').boundingBox(),t=await p.locator('.ib-row').nth(2).boundingBox();
  await p.mouse.move(h.x+8,h.y+8);await p.mouse.down();await p.mouse.move(h.x+8,h.y+40,{steps:4});await p.mouse.move(h.x+8,t.y+t.height-2,{steps:6});await p.mouse.up();await sleep(200);
  ok((await texts(p))[2]==='우유와 빵 사기','I1 끌어서 순서 바꾸기: '+(await texts(p)).slice(0,3).join(' / '));
  await p.click('[data-act="ibmove"][data-dir="-1"]:not([disabled])');await p.click('[data-act="reorder"][data-kind="ib"]');const o1=await texts(p);await p.reload();await sleep(700);ok(JSON.stringify(await texts(p))===JSON.stringify(o1),'I1 순서는 새로고침 뒤에도 유지');
  await p.fill('#mm-q','세금');await sleep(150);ok((await texts(p)).join()==='세금 서류','I1 검색');await p.fill('#mm-q','');await sleep(100);
  await pick(p,'세금 서류','1. 번호는 그대로');await p.click('[data-act="ib-delsel"]');await sleep(150);ok((await state(p)).inbox.length===3,'I1 선택 삭제');await undo(p);ok((await state(p)).inbox.length===5,'I1 삭제 되돌리기');
  await p.click('[data-t="memo"]');await add(p,'긴 글 첫 줄\n둘째 줄\n셋째 줄');s=await state(p);ok(has(s.memos,'긴 글 첫 줄\n둘째 줄\n셋째 줄')&&s.inbox.length===5,'I1 일반 메모는 여러 줄을 한 메모로 저장 (기존 기능)');
  await ctx.close();
}
if(run('I2')){sec('I2','분류하기: 목적지마다');
  const {ctx,p}=await open();const base=await state(p),td=base.curDay;
  const L=['오늘1','오늘2','달력1','달력2','세부','새프로젝트','곡세부','새곡','데일리1','데일리2','나중','메모1','메모2','메모3','끝'];await add(p,L.join('\n'));
  await p.click('.ib-row:nth-child(1) [data-act="ib-go"]');ok(await p.$$eval('.ib-dest input:checked',e=>e.length)===0,'I2 목적지를 미리 골라 두지 않음(자동 분류 없음)');
  await p.click('#sheet-form button.btn.primary');ok(/고르세요/.test(await err(p)),'I2 고르지 않으면 옮기지 않음');await p.keyboard.press('Escape');
  await classify(p,['오늘1','오늘2'],'today',()=>p.check('#f-tcat-etc',{force:true}));let s=await state(p);
  const g=s.days.find(d=>d.id===td).goals;ok(has(g,'오늘1')&&has(g,'오늘2').cat==='etc'&&!inb(s).includes('오늘1'),'I2 오늘 할 일 (여러 개, 분류 지정) → 미분류에서 제거');
  await undo(p);s=await state(p);ok(inb(s).includes('오늘1')&&!has(s.days.find(d=>d.id===td).goals,'오늘1'),'I2 되돌리기 → 미분류로 복귀, 오늘에서 제거');
  await classify(p,['오늘1'],'today',()=>p.check('#f-tday-1',{force:true}));s=await state(p);ok(has(s.days.find(d=>d.id===addD(td,1)).goals,'오늘1'),'I2 내일로 보내기');
  await classify(p,['달력1'],'cal',async()=>{await p.fill('#f-date','2027-02-10')});s=await state(p);ok(has(s.tasks,'달력1').date==='2027-02-10','I2 캘린더: 날짜');
  await classify(p,['달력2'],'cal',async()=>{await p.fill('#f-date','2027-02-01');await p.selectOption('#f-repeat','weekly');await p.fill('#f-repeat-until','2027-02-14');for(const d of [0,1,2,3,4,5,6])await p.setChecked('#f-day-'+d,d===1||d===4,{force:true})});
  s=await state(p);const rp=s.tasks.filter(t=>t.title==='달력2').map(t=>t.date).sort();ok(rp.join()==='2027-02-01,2027-02-04,2027-02-08,2027-02-11'&&s.series.length===base.series.length+1,'I2 캘린더: 반복 요일 '+rp.join(' '));
  await classify(p,['세부'],'proj',()=>p.selectOption('#ib-proj','p1'));s=await state(p);const pj=s.projects.find(x=>x.id==='p1');ok(has(pj.subs,'세부')&&pj.subs.length===2&&pj.subs[0].done,'I2 작업실: 기존 프로젝트의 세부 목표로 (원래 세부 목표 유지)');
  await classify(p,['새프로젝트'],'proj',async()=>{await p.selectOption('#ib-proj','+');await p.fill('#ib-due','2027-03-01')});s=await state(p);ok(has(s.projects,'새프로젝트').due==='2027-03-01','I2 작업실: 새 프로젝트');
  await classify(p,['곡세부'],'piece',()=>p.selectOption('#ib-piece','q1'));await classify(p,['새곡'],'piece',()=>p.selectOption('#ib-piece','+'));s=await state(p);ok(has(s.pieces.find(x=>x.id==='q1').subs,'곡세부')&&has(s.pieces,'새곡')&&s.pieces.find(x=>x.id==='q1').logs.length===1,'I2 연주: 기존 곡 연결·새 곡');
  await classify(p,['데일리1'],'daily',()=>p.check('#f-rep-we',{force:true}));await classify(p,['데일리2'],'daily',async()=>{await p.check('#f-rep-pick',{force:true});for(const d of [0,2,3,4,5,6])await p.setChecked('#rt-d'+d,false,{force:true})});
  s=await state(p);ok(has(s.routines,'데일리1').days.slice().sort().join()==='0,6'&&has(s.routines,'데일리2').days.join()==='1','I2 데일리: 주말·특정 요일');
  await classify(p,['나중'],'maybe');await classify(p,['메모1','메모2'],'memo',()=>p.check('#f-join-1',{force:true}));await classify(p,['메모3'],'memo');s=await state(p);
  ok(has(s.maybe,'나중')&&has(s.memos,'메모1\n메모2')&&has(s.memos,'메모3'),'I2 나중에 할 일, 일반 메모(합치기·하나씩)');
  ok(inb(s).join()==='오늘2,끝','I2 옮긴 것만 빠지고 나머지는 남음: '+inb(s).join());
  await add(p,'오늘1');await p.click('.ib-row:last-child [data-act="ib-go"]');await p.click('.ib-dest label:has(#ib-to-today)');await p.check('#f-tday-1',{force:true});await p.click('#sheet-form button.btn.primary');await sleep(200);
  ok(!(await closed(p))&&/이미 있어/.test(await err(p))&&inb(await state(p)).includes('오늘1'),'I2 같은 이름이 이미 있으면 합쳐 없애지 않고 미분류에 둠');await p.keyboard.press('Escape');
  for(const k of ['tasks','projects','pieces','memos','routines','maybe'])ok(base[k].every(x=>s[k].some(y=>y.id===x.id)),'I2 기존 '+k+' 모두 그대로');
  await p.reload();await sleep(700);ok((await state(p)).inbox.length===3,'I2 새로고침 뒤에도 같음');
  await ctx.close();
}
if(run('I3')){sec('I3','카테고리');
  const {ctx,p}=await open();await add(p,'가\n나\n다');
  await p.click('[data-act="cat-new"]');await p.fill('#ct-name','집안일');await p.click('#sheet-form [data-color="#f2994a"]');await p.click('#sheet-form .sheet-foot .primary');await sleep(150);
  let s=await state(p);const c=s.inboxCats[0];ok(c.name==='집안일'&&c.color==='#f2994a','I3 만들기·색상');
  await p.click('[data-t="ib"]');await classify(p,['가','나'],'cat',()=>p.selectOption('#ib-tocat',c.id));s=await state(p);ok(s.inbox.filter(x=>x.cat===c.id).length===2&&(await texts(p)).join()==='다','I3 선택한 할 일을 카테고리로 (미분류에서 빠짐)');
  await p.click('[data-t="'+c.id+'"]');await add(p,'라');ok((await texts(p)).join()==='가,나,라','I3 카테고리 안에서 바로 등록');
  await p.click('[data-act="cat-edit"]');await p.fill('#ct-name','살림');await p.click('#sheet-form .sheet-foot .primary');await sleep(150);ok((await state(p)).inboxCats[0].name==='살림','I3 수정');
  await p.click('[data-act="cat-edit"]');await p.click('[data-act="cat-del"]');await sleep(150);s=await state(p);ok(s.inboxCats.length===0&&s.inbox.length===4&&(await texts(p)).length===4,'I3 지워도 할 일은 미분류로 남음');
  await undo(p);s=await state(p);ok(s.inboxCats.length===1&&s.inbox.filter(x=>x.cat===c.id).length===3,'I3 삭제 되돌리기');
  await ctx.close();
}
if(run('I4')){sec('I4','저장 실패·보기 전용');
  const {ctx,p}=await open(null,{init:`(()=>{const o=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.__full&&k==='${KEY}'&&!v.includes(window.__full))throw new DOMException('q','QuotaExceededError');return o.apply(this,arguments)}})()`});
  await add(p,'지켜야 할 일');const before=await p.evaluate(k=>localStorage.getItem(k),KEY);
  await p.evaluate(()=>{window.__full='"inbox":[{"id"'}); // 미분류에서 빠진 기록은 저장되지 않는 상황
  await classify(p,['지켜야 할 일'],'maybe');
  ok(!(await closed(p))&&/저장 공간/.test(await err(p))&&await p.evaluate(k=>localStorage.getItem(k),KEY)===before,'I4 저장이 실패하면 옮기지 않고 창 유지, 기록 그대로');
  await p.evaluate(()=>{window.__full=''});await p.click('#sheet-form button.btn.primary');await sleep(200);let s=await state(p);ok(has(s.maybe,'지켜야 할 일')&&!s.inbox.length,'I4 공간이 생긴 뒤 다시 누르면 옮겨짐 (한 번만)');
  const B=await ctx.newPage();B.on('pageerror',e=>errs.push(e.message));await B.goto(url+'#memo');await B.waitForSelector('#alerts [data-act="take-edit"]');await B.fill('#mm-new','보기 전용에서');await B.click('#mm-quick button');await sleep(200);
  ok(await B.inputValue('#mm-new')==='보기 전용에서'&&!(await state(B)).inbox.length,'I4 보기 전용 탭: 입력 유지, 저장 안 함');
  await ctx.close();
}
if(run('D1')){sec('D1','데일리 그룹·반복·건너뛰기·일시 중지');
  const {ctx,p}=await open();await go(p,'today');await p.click('#tt-daily');
  ok(/^데일리/.test(await p.$eval('#tt-panel h2',e=>e.textContent))&&!/인사이트/.test(await p.content()),'D1 이름은 데일리');
  for(const n of ['아침','저녁']){await p.click('[data-act="rg-new"]');await p.fill('#rg-name',n);await p.click('#sheet-form .sheet-foot .primary');await sleep(120)}
  let s=await state(p);const [am,pm]=s.rtGroups;
  const mk=async(gid,t,f)=>{await p.click('[data-act="rt-new"][data-grp="'+gid+'"]');await p.fill('#rt-title',t);if(f)await f();await p.click('#sheet-form .sheet-foot .primary');await sleep(120)};
  await mk(am.id,'스트레칭',async()=>{await p.fill('#rt-note','10분');await p.fill('#rt-link','example.com/s')});await mk(am.id,'물 마시기');await mk(pm.id,'일기');
  const dow=new Date(s.curDay+'T12:00:00').getDay(),off=dow===0||dow===6?'wd':'we';await mk(pm.id,'다른 날 항목',()=>p.check('#f-rep-'+off,{force:true}));
  s=await state(p);const id=t=>s.routines.find(r=>r.title===t).id;
  ok(has(s.routines,'스트레칭').grp===am.id&&has(s.routines,'스트레칭').link==='https://example.com/s'&&has(s.routines,'스트레칭').note==='10분','D1 그룹·메모·링크 저장');
  const cnt=()=>p.$eval('#tt-panel h2 .count',e=>e.textContent);ok(await cnt()==='0/4','D1 오늘 개수: 쉬는 항목 제외 '+await cnt());
  await p.click('[data-act="rt-toggle"][data-id="'+id('스트레칭')+'"]');ok(await cnt()==='1/4','D1 체크');
  await p.click('[data-act="rt-toggle"][data-id="'+id('스트레칭')+'"]');ok(await cnt()==='0/4','D1 체크 취소');await p.click('[data-act="rt-toggle"][data-id="'+id('스트레칭')+'"]');
  await p.click('[data-act="rt-skip"][data-id="'+id('일기')+'"]');ok(await cnt()==='1/3'&&/건너뜀/.test(await p.$eval('#tt-panel',e=>e.textContent)),'D1 오늘만 건너뛰기 → 개수에서 제외');
  await p.click('[data-act="rt-edit"][data-id="'+id('물 마시기')+'"]');await p.check('#rt-paused',{force:true});await p.click('#sheet-form .sheet-foot .primary');await sleep(120);ok(await cnt()==='1/2','D1 일시 중지');
  await p.click('[data-id="_rest"]');await p.click('[data-act="rt-resume"]');ok(await cnt()==='1/3','D1 다시 시작');
  await p.click('[data-act="rt-fold"][data-id="'+am.id+'"]');ok(!/스트레칭/.test(await p.$eval('.rt-groups',e=>e.textContent)),'D1 접기');await p.reload();await sleep(700);ok(!/스트레칭/.test(await p.$eval('.rt-groups',e=>e.textContent)),'D1 접은 상태 기억');await p.click('[data-act="rt-fold"][data-id="'+am.id+'"]');
  await p.click('[data-act="reorder"][data-kind="rt"]');
  await p.click('[data-act="rtmove"][data-id="'+id('물 마시기')+'"][data-dir="-1"]');ok((await p.$$eval('.rt-grp:first-child .rt-title',e=>e.map(x=>x.textContent))).join()==='물 마시기,스트레칭','D1 루틴 순서');
  await p.click('[data-act="rgmove"][data-id="'+pm.id+'"][data-dir="-1"]');ok((await p.$$eval('.rt-gh b',e=>e.map(x=>x.textContent))).slice(0,2).join()==='저녁,아침','D1 그룹 순서');
  const gh=await p.locator('.rt-grp[data-dg="rg"]').nth(0).locator('.rt-gh .drag-h').boundingBox(),g2=await p.locator('.rt-grp[data-dg="rg"]').nth(1).boundingBox();
  await p.mouse.move(gh.x+8,gh.y+8);await p.mouse.down();await p.mouse.move(gh.x+8,gh.y+60,{steps:5});await p.mouse.move(gh.x+8,g2.y+g2.height,{steps:8});await p.mouse.up();await sleep(200);ok((await p.$$eval('.rt-gh b',e=>e.map(x=>x.textContent)))[0]==='아침','D1 그룹 끌어서 옮기기');
  await p.selectOption('.rt-to[data-id="'+id('스트레칭')+'"]',pm.id);await sleep(150);s=await state(p);ok(has(s.routines,'스트레칭').grp===pm.id,'D1 그룹 간 이동');await p.click('[data-act="reorder"][data-kind="rt"]');
  const day=s.curDay;await p.click('[data-act="close-day"]');await p.click('#sheet-form .sheet-foot .primary');await sleep(250);s=await state(p);await p.click('#tt-daily');
  const nd=s.days.find(d=>d.id===s.curDay);ok(s.curDay===addD(day,1)&&!(nd&&nd.routine&&Object.keys(nd.routine).length)&&!(nd&&nd.skip)&&/^0\//.test(await cnt()),'D1 하루 마치기 → 다음 날은 체크·건너뛰기가 비어 있음 '+await cnt());
  ok(s.days.find(d=>d.id===day).routine[id('스트레칭')]===true,'D1 어제 체크 기록은 보존');
  await p.click('[data-act="rg-edit"][data-id="'+pm.id+'"]');await p.click('[data-act="rg-del"]');await sleep(150);s=await state(p);ok(s.rtGroups.length===1&&has(s.routines,'일기')&&!has(s.routines,'일기').grp,'D1 그룹을 지워도 루틴은 남음');
  await ctx.close();
}
if(run('T1')){sec('T1','오늘 화면·320px');
  for(const w of [320,1200]){
    const L='아주긴할일'.repeat(14);const {ctx,p}=await open(null,{viewport:{width:w,height:700}});
    await add(p,L+'\n짧은 일');await p.click('[data-act="cat-new"]');await p.fill('#ct-name','긴카테고리이름'.repeat(4));await p.click('#sheet-form .sheet-foot .primary');await sleep(100);await p.click('[data-t="ib"]');
    const bad=[],chk=async n=>{const x=await p.evaluate(()=>{const W=document.documentElement.clientWidth;const s=document.querySelector('.sheet');return document.documentElement.scrollWidth>W||(s&&s.scrollWidth>s.clientWidth+1)});if(x)bad.push(n)};
    await chk('미분류');await p.click('[data-act="ib-all"]');await chk('선택');await p.click('[data-act="ib-gosel"]');for(const d of ['today','cal','proj','piece','daily','maybe','memo','cat']){await p.click('.ib-dest label:has(#ib-to-'+d+')');await chk('분류 '+d)}await p.keyboard.press('Escape');
    await p.click('[data-act="reorder"][data-kind="ib"]');await chk('순서');
    await go(p,'today');ok(/미분류 2개/.test(await p.$eval('.ib-bar',e=>e.textContent)),'T1 '+w+'px 미분류 개수 표시');
    await p.click('#tt-daily');await p.click('[data-act="rg-new"]');await p.fill('#rg-name',L.slice(0,40));await p.click('#sheet-form .sheet-foot .primary');await sleep(100);await p.click('.rt-gh [data-act="rt-new"]');await p.fill('#rt-title',L);await p.fill('#rt-link','https://a.com');await chk('데일리 창');await p.click('#sheet-form .sheet-foot .primary');await sleep(100);await chk('데일리');await p.click('[data-act="reorder"][data-kind="rt"]');await chk('데일리 순서');
    ok(!bad.length,'T1 '+w+'px 넘침 없음 '+bad.join());
    await p.click('.ib-bar [data-act="ib-open"]');await sleep(150);ok(await p.evaluate(()=>location.hash)==='#memo'&&await p.isVisible('.ib-list'),'T1 '+w+'px [정리하기] → 미분류');
    if(process.env.SHOT)await p.screenshot({path:process.env.SHOT+'/memo-'+w+'.png'});
    await ctx.close();
  }
}
if(run('S1')){sec('S1','백업·동기화·예전 기록');
  const {ctx,p}=await open();let s=await state(p);
  ok(JSON.stringify([s.inbox,s.inboxCats,s.rtGroups])==='[[],[],[]]'&&s.routines.some(r=>r.id==='r1'&&r.kind==='learn'),'S1 예전 기록을 열면 새 항목은 비어 있고 데일리는 그대로');
  await add(p,'백업할 일');await p.click('[data-act="cat-new"]');await p.fill('#ct-name','백업분류');await p.click('#sheet-form .sheet-foot .primary');await sleep(100);await go(p,'today');await p.click('#tt-daily');await p.click('[data-act="rg-new"]');await p.fill('#rg-name','아침');await p.click('#sheet-form .sheet-foot .primary');await sleep(100);await p.click('[data-act="rt-skip"]');
  const imp=async o=>{await p.click('#btn-backup');await p.fill('#f-json',JSON.stringify(o));await p.click('#sheet-form .sheet-foot button.btn:not(.danger)');await sleep(500)};
  await p.click('#btn-backup');const [d]=await Promise.all([p.waitForEvent('download'),p.click('#sheet [data-act="export-file"]')]);const exp=JSON.parse(fs.readFileSync(await d.path(),'utf8'));await p.keyboard.press('Escape');
  await imp(FIX.backup);s=await state(p);ok(!s.inbox.length&&s.tasks.length===FIX.backup.tasks.length,'S1 예전 JSON 백업도 불러와짐');
  await imp(exp);s=await state(p);const td=s.days.find(x=>x.id===s.curDay);ok(has(s.inbox,'백업할 일')&&has(s.inboxCats,'백업분류')&&has(s.rtGroups,'아침')&&td.skip&&td.skip.r1,'S1 새 백업 복원: 미분류·카테고리·그룹·건너뛰기');
  await ctx.close();
  // 두 기기 동기화 (가짜 Firestore, 수동)
  const cloud={doc:clone(FIX.cloud),version:1,writes:0},press=async p=>{await p.click('#btn-sync');await p.click('#sheet [data-act="sync-now"]');await sleep(1500);await p.keyboard.press('Escape');await sleep(100)};
  const A=await open(FIX.storage,{cloud}),B=await open(FIX.storage,{cloud});await sleep(800);
  await add(A.p,'A1\nA2\n공통');await press(A.p);await add(B.p,'B1');await press(B.p);
  let b=await state(B.p);ok(['A1','A2','공통','B1'].every(t=>has(b.inbox,t)),'S1 양쪽 미분류가 합쳐짐 (예전 상태의 클라우드에서 시작)');await press(A.p);
  await classify(A.p,['A1'],'maybe');await classify(A.p,['공통'],'daily');await classify(B.p,['공통'],'daily');await classify(B.p,['B1'],'maybe');await press(A.p);await press(B.p);await press(A.p);
  const a=await state(A.p);b=await state(B.p);
  ok([a,b].every(x=>inb(x).join()==='A2'&&x.routines.filter(r=>r.title==='공통').length===1&&has(x.maybe,'A1')&&has(x.maybe,'B1')),'S1 두 기기에서 옮겨도 미분류에서 빠지고, 같은 곳으로 옮긴 것은 하나: '+inb(a).join()+' / '+inb(b).join());
  const n=clone(JSON.parse(cloud.doc.data));ok(n.appVer>2027010206&&n.inbox.length===1,'S1 클라우드에도 새 항목 저장, 더 새 버전 표시');
  await A.ctx.close();await B.ctx.close();
}
ok(errs.length===0,'페이지 오류 없음 '+errs.join('|'));
await browser.close();srv.close();
const bad=results.filter(r=>!r.ok);console.log('\n'+(bad.length?'FAILED '+bad.length+' / '+results.length:'ALL PASSED '+results.length));process.exit(bad.length?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
