const {chromium}=require('../.tools/node_modules/playwright-core');
const server=require('../serve.cjs');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const page=await browser.newPage();
 const base='http://127.0.0.1:'+server.address().port+'/CSharpLearning/';
 const failures=[];
 let externalRequests=0;
 server.on('upgrade',(_,socket)=>{externalRequests++;socket.destroy()});
 await page.route('**/probe.js',route=>{externalRequests++;return route.fulfill({contentType:'text/javascript',body:'export default 1'})});
 page.on('response',r=>{if(r.status()>=400)failures.push(r.url())});
 // Inject a JS probe only in this test, in the same worker as the runtime.
 await page.route('**/runner.js*',async route=>{
   const response=await route.fetch();
   const body=(await response.text()).replace('self.onmessage=null;',`
      const blocked=async op=>{try{await op();return true}catch{return false}};
      const channel=new BroadcastChannel('probe');
      let received=false;
      channel.onmessage=()=>received=true;
      channel.postMessage('worker');
      const access=await Promise.all([
        blocked(()=>caches.open("probe")),
        blocked(()=>navigator.storage.getDirectory()),
        blocked(()=>import('${base}probe.js')),
        blocked(()=>new Promise((resolve,reject)=>{
          const s=new WebSocket('ws://127.0.0.1:${server.address().port}');
          s.onopen=()=>{s.close();resolve()};s.onerror=reject;
        })),
        typeof document!=='undefined'||typeof window!=='undefined'||typeof localStorage!=='undefined',
        fetch('${base}').then(()=>true,()=>false),
        new Promise(resolve=>{
           try {const req=indexedDB.open('probe');req.onerror=()=>resolve(false);req.onsuccess=()=>resolve(true)}
           catch {resolve(false)}
        })
      ]);
      await new Promise(resolve=>setTimeout(resolve,500));
      channel.close();
      postMessage({value:JSON.stringify([self.origin,...access,received])});
      return;`);
   await route.fulfill({response,body});
 });
 await page.goto(base+'compiler/');
 await page.evaluate(()=>{
   window.received=false;
   const channel=new BroadcastChannel('probe');
   channel.onmessage=()=>window.received=true;
   setInterval(()=>channel.postMessage('parent'),25);
 });
 await page.locator('button').first().click();
 await page.waitForFunction(()=>document.querySelector('pre')?.textContent.startsWith('['));
 const result=JSON.parse(await page.locator('pre').textContent());
 console.log(result,failures);
 assert.deepEqual(result,['null',false,false,false,false,false,false,false,false]);
 assert.equal(await page.evaluate(()=>window.received),false);
 assert.equal(externalRequests,0);
 assert.deepEqual(failures,[]);
 }finally{server.close();await browser.close()}
})()