const http=require('http'),fs=require('fs');
const { chromium } = require('playwright');
let results=[],cur='';
const ok=(c,m)=>{results.push({s:cur,ok:!!c,m});console.log((c?'ok:   ':'FAIL: ')+m)};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn,ms=8000,step=100){const t0=Date.now();for(;;){try{const v=await fn();if(v)return v}catch(e){}if(Date.now()-t0>ms)return false;await sleep(step)}}
function server(file){return new Promise(res=>{const s=http.createServer((q,r)=>{const u=q.url.split('?')[0];if(u==='/'||u==='/index.html'){r.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});r.end(fs.readFileSync(file))}else if(u==='/blank'){r.writeHead(200,{'content-type':'text/html'});r.end('<!doctype html><title>blank</title>')}else if(u==='/version.txt'){r.writeHead(200);r.end('0')}else{r.writeHead(404);r.end()}}).listen(0,()=>res(s))})}
const MOCK=`(function(){
  var listeners=[];
  function snapOf(doc){return {exists:!!doc,data:function(){return doc?JSON.parse(JSON.stringify(doc)):undefined},metadata:{hasPendingWrites:false,fromCache:false}}}
  function fail(code){var e=new Error(code);e.code=code;return e}
  function unwrap(r){if(r&&r.__err)throw fail(r.__err);return r}
  var user={uid:'u1',email:'t@example.com'};
  function ref(){return {onSnapshot:function(cb){listeners.push(cb);window.__fsGetV().then(function(r){if(r&&!r.__err)cb(snapOf(r.doc))});return function(){}},
    get:function(){return window.__fsGetV().then(unwrap).then(function(r){return snapOf(r.doc)})},set:function(d){return window.__fsCommit(-1,d).then(unwrap)}}}
  var db={collection:function(){return {doc:function(){return ref()}}},runTransaction:function(fn){var ver=null,w=null;
    var tx={get:function(){return window.__fsGetV().then(unwrap).then(function(r){ver=r.version;return snapOf(r.doc)})},set:function(_r,d){w=d}};
    return Promise.resolve().then(function(){return fn(tx)}).then(function(){if(w===null)return;return window.__fsCommit(ver,w).then(unwrap)})}};
  var auth={onAuthStateChanged:function(cb){setTimeout(function(){cb(user)},0)},signOut:function(){return Promise.resolve()}};
  window.firebase={initializeApp:function(){},auth:Object.assign(function(){return auth},{GoogleAuthProvider:function(){}}),firestore:function(){return db}};
})();`;
async function ctxFor(browser,opts={}){
  const ctx=await browser.newContext({viewport:opts.viewport||{width:1200,height:900},locale:'ko-KR',acceptDownloads:true});
  /* 메모 화면의 첫 구역은 '미분류'다. 일반 메모를 쓰는 기존 테스트는 '일반 메모' 구역에서 시작한다 */
  if(!opts.inbox)await ctx.addInitScript(()=>{if(!localStorage.getItem('studio-log-memotab'))localStorage.setItem('studio-log-memotab','memo')});
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
  if(opts.cloud){
    const cl=opts.cloud;
    await ctx.route(/firebase-app-compat\.js/,r=>r.fulfill({contentType:'application/javascript',body:MOCK}));
    await ctx.route(/firebase-(auth|firestore)-compat\.js/,r=>r.fulfill({contentType:'application/javascript',body:''}));
    await ctx.exposeFunction('__fsGetV',async()=>({doc:cl.doc&&JSON.parse(JSON.stringify(cl.doc)),version:cl.version}));
    await ctx.exposeFunction('__fsCommit',async(ver,d)=>{if(ver!==-1&&ver!==cl.version)return {__err:'aborted'};if(Buffer.byteLength(JSON.stringify(d.data||''))>1048576)return {__err:'invalid-argument'};cl.doc=JSON.parse(JSON.stringify(d));cl.version++;cl.writes++;return {ok:true}});
  } else await ctx.route(/gstatic\.com\/firebasejs/,r=>r.abort());
  return ctx;
}
module.exports={ok,sleep,waitFor,server,ctxFor,results,setCur:x=>{cur=x}};
