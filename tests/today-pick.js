// 오늘 할 세부 목표 고르기와 하루 마치기 묻기.   실행: node tests/today-pick.js [index.html 경로]
const fs=require('fs'),path=require('path');
const H=require('./harness');const {ok,sleep,server,ctxFor,results}=H;
const { chromium } = require('playwright');
const FILE=process.argv[2]||path.join(__dirname,'../index.html');
const FIX=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/old-2027010205.json'),'utf8'));
const KEY='studio-log-v1',clone=x=>JSON.parse(JSON.stringify(x)),T='2027-01-02';
(async()=>{
H.setCur('P');
const srv=await server(FILE);const url='http://localhost:'+srv.address().port+'/#today';
const browser=await chromium.launch({...(process.env.CHROME?{executablePath:process.env.CHROME}:{}),args:['--no-sandbox']});const errs=[];
const subs=(k,n)=>Array.from({length:n},(_,i)=>({id:k+(i+1),text:k+' 세부 '+(i+1),done:false}));
const prep=o=>{o.projects[0].subs=subs('s',5);o.pieces[0].subs=subs('q',3);
  o.days=o.days.filter(d=>d.id!==T).concat([{id:T,wake:'08:00',blocks:[],goals:[{id:'g1',title:'가짜 프로젝트',cat:'prod',ref:{type:'proj',id:'p1'},done:false,subs:[],sec:120},{id:'g2',title:'가짜 연습곡',cat:'piano',ref:{type:'piece',id:'q1'},done:false,subs:[]}]}]);return o};
async function open(items,o={}){const ctx=await ctxFor(browser,o);await ctx.addInitScript(s=>{if(!localStorage.getItem('__s')){for(const k in s)localStorage.setItem(k,s[k]);localStorage.setItem('__s','1')}},items);
  const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));await p.goto(url);await p.waitForSelector('#tt-goals');await sleep(900);return {ctx,p}}
const state=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),KEY);
const goal=(s,id,d)=>s.days.find(x=>x.id===(d||s.curDay)).goals.find(g=>g.id===id);
const shown=(p,id)=>p.$$eval('.goal:has([data-act="goal-toggle"][data-id="'+id+'"]) .sub span:last-child',e=>e.map(x=>x.textContent));
const choose=async(p,id,list,all)=>{await p.click('.goal [data-act="goal-subs"][data-id="'+id+'"]');for(const s of all)await p.setChecked('#gs-'+s,list.includes(s),{force:true});await p.click('#sheet-form .sheet-foot .primary');await sleep(200)};
const S5=['s1','s2','s3','s4','s5'],Q3=['q1','q2','q3'];
const tick=async(p,id)=>{await p.click('.goal [data-act="sub-toggle"][data-sub="'+id+'"]');await sleep(150)};
const items={[KEY]:JSON.stringify(prep(JSON.parse(FIX.storage[KEY])))};

const {ctx,p}=await open(items,{viewport:{width:320,height:740}});
ok((await shown(p,'g1')).length===5,'고르기 전에는 전부 보임 (기존 동작)');
await choose(p,'g1',['s2','s4'],S5);let s=await state(p);
ok((await shown(p,'g1')).join()==='s 세부 2,s 세부 4'&&goal(s,'g1').pick.join()==='s2,s4'&&s.projects[0].subs.length===5,'고른 2개만 보이고 프로젝트의 5개는 그대로');
ok(await p.$$eval('.blk:has([data-id="g1"]) .blk-sq',e=>e.length)===2&&/0\/2/.test(await p.$eval('.blk:has([data-id="g1"])',e=>e.textContent)),'달성 블록도 고른 것만');
ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),'320px 넘침 없음');
await p.click('[data-act="goal-pick"]');await p.click('#sheet-form .sheet-foot .primary');await sleep(200);s=await state(p);ok(goal(s,'g1').pick.join()==='s2,s4'&&goal(s,'g1').sec===120,'[바꾸기] 창을 저장해도 고른 것과 잰 시간 유지');
await p.click('.goal [data-act="goal-detail"][data-id="g1"]');await p.fill('#gd-subs',['s 세부 1','둘째 고침','s 세부 3','s 세부 4','s 세부 5'].join('\n'));await p.click('#sheet-form .sheet-foot .primary');await sleep(200);
ok((await shown(p,'g1')).join()==='둘째 고침,s 세부 4','글을 고쳐도 고른 상태 유지');
await tick(p,'s2');s=await state(p);ok(!goal(s,'g1').done,'하나만 끝내면 아직 진행 중');
await tick(p,'s4');s=await state(p);ok(goal(s,'g1').done&&s.projects[0].subs.filter(x=>x.done).length===2&&!(await p.$('#all-done')),'고른 것을 다 끝내면 달성, 나머지 3개는 작업실에 남음. 다른 목표가 남아 안내는 없음');
await tick(p,'s4');ok(!goal(await state(p),'g1').done,'체크를 풀면 다시 진행 중');await tick(p,'s4');
await choose(p,'g2',['q1','q3'],Q3);await tick(p,'q1');await tick(p,'q3');s=await state(p);
ok(goal(s,'g2').done&&await p.$('#all-done')&&/다 끝냈어요/.test(await p.$eval('#toast',e=>e.textContent))&&await p.$('#toast [data-act="close-day"]')&&s.curDay===T,'모두 끝내면 안내와 [하루 마치기] 버튼, 날짜는 그대로 (연주곡도 같음)');
await p.click('#toast [data-act="close-day"]');ok(/마치기/.test(await p.$eval('.sheet-h h2',e=>e.textContent))&&(await state(p)).curDay===T,'누르면 확인 창이 먼저 열림');await p.keyboard.press('Escape');
await tick(p,'q3');ok(!(await p.$('#all-done')),'하나라도 풀면 안내가 사라짐');
await p.click('[data-act="close-day"]');await p.click('#sheet-form .sheet-foot .primary');await sleep(300);s=await state(p);
const ng=s.days.find(d=>d.id===s.curDay).goals;ok(s.curDay==='2027-01-03'&&ng.length===1&&ng[0].pick.join()==='q3'&&(await shown(p,ng[0].id)).join()==='q 세부 3','넘기면 고른 것 중 남은 것만 이어짐');
await choose(p,ng[0].id,[],Q3);ok((await shown(p,ng[0].id)).length===3&&!goal(await state(p),ng[0].id).pick,'하나도 고르지 않으면 다시 전부');
await choose(p,ng[0].id,['q2'],Q3);await p.evaluate(()=>{location.hash='piano'});await p.click('[data-act="edit-piece"]');await p.fill('#f-qsubs','q 세부 1\nq 세부 3');await p.click('#sheet-form .sheet-foot .btn.piano');await p.evaluate(()=>{location.hash='today'});await sleep(250);
ok((await shown(p,ng[0].id)).length===2,'고른 세부 목표가 지워지면 남은 전부를 보여 줌');
await choose(p,ng[0].id,['q1'],['q1','q3']);
await p.click('#btn-backup');const [d]=await Promise.all([p.waitForEvent('download'),p.click('#sheet [data-act="export-file"]')]);const exp=JSON.parse(fs.readFileSync(await d.path(),'utf8'));
await p.fill('#f-json',JSON.stringify(exp));await p.click('#sheet-form .sheet-foot button.btn:not(.danger)');await sleep(400);ok(goal(await state(p),ng[0].id).pick.join()==='q1','JSON 백업·복원에 포함');
await p.reload();await sleep(800);ok((await shown(p,ng[0].id)).length===1,'새로고침 뒤에도 유지');await ctx.close();

// 두 기기 (가짜 Firestore)
const st=clone(FIX.storage),c=clone(FIX.cloud);for(const k of [KEY,'studio-log-sync-base'])st[k]=JSON.stringify(prep(JSON.parse(st[k])));c.data=JSON.stringify(prep(JSON.parse(c.data)));
const cloud={doc:c,version:1,writes:0},press=async p=>{await p.click('#btn-sync');await p.click('#sheet [data-act="sync-now"]');await sleep(1500);await p.keyboard.press('Escape');await sleep(100)};
const A=await open(st,{cloud}),B=await open(st,{cloud});await press(A.p);await press(B.p);
await choose(A.p,'g1',['s1','s2'],S5);await B.p.click('.goal [data-act="sub-toggle"][data-sub="s1"]');await sleep(150);await press(A.p);await press(B.p);await press(A.p);
const a=await state(A.p),b=await state(B.p);ok([a,b].every(x=>goal(x,'g1',T).pick.join()==='s1,s2'&&x.projects[0].subs[0].done&&x.projects[0].subs.length===5),'한 기기에서 고르고 다른 기기에서 체크해도 둘 다 남음');
ok(errs.length===0,'페이지 오류 없음 '+errs.join('|'));
await browser.close();srv.close();
const bad=results.filter(r=>!r.ok);console.log('\n'+(bad.length?'FAILED '+bad.length+' / '+results.length:'ALL PASSED '+results.length));process.exit(bad.length?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
