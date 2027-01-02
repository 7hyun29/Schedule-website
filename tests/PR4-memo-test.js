// Run from the supplied tests folder: node PR4-memo-test.js [after.html]
const {chromium}=require('playwright');
const {server,ctxFor}=require('./harness');
const assert=require('node:assert/strict');
(async()=>{
 const srv=await server(process.argv[2]||require('path').join(__dirname,'../index.html'));
 let browser;
 try {
  browser=await chromium.launch(process.env.CHROME?{executablePath:process.env.CHROME}:{});
  const ctx=await ctxFor(browser);await ctx.addInitScript(()=>localStorage.setItem('studio-log-memotab','memo'));
  const url='http://localhost:'+srv.address().port+'/#memo';
  const a=await ctx.newPage(); await a.goto(url);await a.waitForSelector('#mm-new');
  await a.waitForFunction(async()=> (await navigator.locks.query()).held.length>0);
  const b=await ctx.newPage();await b.goto(url);await b.waitForSelector('#alerts [data-act="take-edit"]');
  const draft=p=>p.evaluate(()=>localStorage.getItem('studio-log-draft'));
  await a.fill('#mm-new','편집 탭 초안');
  const before=await draft(a);
  await b.fill('#mm-new','보기 전용 탭 초안');
  const during=await draft(a);
  await b.press('#mm-new','Control+Enter');
  const after=await draft(a),input=await b.inputValue('#mm-new');
  const saved=await b.evaluate(()=>JSON.parse(localStorage.getItem('studio-log-v1')).memos.some(m=>m.body==='보기 전용 탭 초안'));
  await a.reload();await a.waitForSelector('#mm-new');
  const restored=await a.inputValue('#mm-new');
  console.log({before,during,after,input,saved,restored});
  assert.equal(restored,'편집 탭 초안');
  assert.ok(input==='보기 전용 탭 초안'||saved);
 }finally{if(browser)await browser.close();srv.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
