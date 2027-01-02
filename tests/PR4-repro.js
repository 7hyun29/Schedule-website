// PR #4 · 07ee169 · 첨부 ZIP의 tests 폴더에 넣고 node PR4-repro.js 실행
// harness.js와 after.html 사용. 로컬 테스트 전용. 출력 비교용이며 자동 합격 판정은 하지 않습니다.
// 1. '실패 중 목표'가 편집권 요청 뒤 원래 탭에 남아 있어야 합니다.
// 2. Web Locks 미지원 환경에서 잠금 시각을 9초 과거로 바꿔 갱신 지연을 모의합니다.
// B new가 저장된 후 A stale을 추가해도 B new가 남아야 합니다.
// 기존 탭이 먼저 잠금을 갱신해 B new가 처음부터 저장되지 않으면 2번은 재현되지 않은 것입니다.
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
{
  const errs=[];const ctx=await ctxFor(browser);
  await ctx.addInitScript(()=>{const o=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.__fail&&k==='studio-log-v1'){const e=new DOMException('quota','QuotaExceededError');throw e}return o.apply(this,arguments)}});
  const A=await open(ctx,errs);
  await addGoal(A,'실패 전 목표');
  await A.evaluate(()=>{window.__fail=true});
  await addGoal(A,'실패 중 목표');
 const B=await open(ctx,errs);
 console.log('before',await shown(A),await alerts(A));
 await B.click('#alerts [data-act="take-edit"]');await sleep(1800);
 console.log('after',await shown(A),await shown(B),await goals(B),await alerts(A));
 await ctx.close();
}
{
 const ctx=await ctxFor(browser);
 await ctx.addInitScript(()=>Object.defineProperty(navigator,'locks',{value:undefined}));
 const A=await open(ctx,[]),B=await open(ctx,[]);
 await addGoal(A,'original')
 await A.evaluate(()=>{const k='studio-log-editor-lease',v=JSON.parse(localStorage[k]);v.t-=9000;localStorage[k]=JSON.stringify(v)})
 await sleep(2700);
 console.log('lease',await alerts(A),await alerts(B));
 await addGoal(B,'B new');console.log(await goals(B));await addGoal(A,'A stale');console.log(await goals(B));
}
await browser.close();srv.close()
})().catch(e=>{console.error(e);process.exit(1)})
