// node edit-transfer.js /path/to/index.html
const {chromium}=require('playwright'),{server,ctxFor}=require('./harness');
(async()=>{
 const srv=await server(process.argv[2]||require('path').join(__dirname,'../index.html'));
 let b;
 try{
 b=await chromium.launch(process.env.CHROME?{executablePath:process.env.CHROME}:{});
 const ctx=await ctxFor(b);await ctx.addInitScript(()=>localStorage.setItem('studio-log-memotab','memo'));
 const url='http://localhost:'+srv.address().port+'/#';
 let owner=await ctx.newPage();
 await owner.goto(url+'memo');
 await owner.waitForFunction(async()=> (await navigator.locks.query()).held.length>0);
 await owner.fill('#mm-new','original memo');
 await owner.press('#mm-new','Control+Enter');
 await owner.waitForSelector('[data-act="memo-edit"]');
 for(const [route,act,field,key] of [['memo','memo-edit','body','memos'],['studio','edit-proj','name','projects'],['piano','edit-piece','title','pieces'],['calendar','edit-task','title','tasks']]){
  const p=await ctx.newPage();
  await p.goto(url+route);
  await p.waitForSelector('#alerts [data-act="take-edit"]');
  const button=p.locator('#view [data-act="'+act+'"]:visible').first();
  const id=await button.getAttribute('data-id');
  await button.click();
  const expected='updated-'+route;
  await p.fill('#sheet-form [name="'+field+'"]',expected);
  await owner.close();
  await p.waitForSelector('#alerts [data-act="take-edit"]',{state:'detached'});
  await p.click('#sheet-form .sheet-foot button:not([type=button])');
  const result=await p.evaluate(([key,id,field])=>({
   message:document.querySelector('#toast').innerText,
   stored:JSON.parse(localStorage.getItem('studio-log-v1'))[key].find(x=>x.id===id)?.[field],
   formOpen:!document.querySelector('#sheet').hidden
  }),[key,id,field]);
  console.log(route, expected,result);
  if(result.stored!==expected)process.exitCode=1;
  owner=p;
 }
 }finally{if(b)await b.close();srv.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
