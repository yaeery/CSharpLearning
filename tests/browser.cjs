const {chromium}=require('../.tools/node_modules/playwright-core');
const server=require('../serve.cjs');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const page=await browser.newPage();
 page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,200))});
 page.on('pageerror',console.log);
 page.setDefaultTimeout(90000);
 const base=process.argv.includes('--pages')?'https://yaeery.github.io/CSharpLearning/':'http://127.0.0.1:'+server.address().port+'/CSharpLearning/';
 const errors=[];
 page.on('response',r=>{if(r.status()>=400 && !r.url().endsWith('/missing/')) errors.push(r.url())});
 assert.equal((await page.goto(base)).status(),200);
 let requests=0;
 page.on('request',req=>{if(req.url().includes('/runner/')) requests++});
 await page.locator('button').first().click();
 await page.waitForFunction(()=>document.querySelector('pre')?.textContent.trim()==='15');
 const cold=requests;
 console.log('Blazor UI OK',cold,await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/runner/')).reduce((n,r)=>n+r.encodedBodySize,0)));
 for(const [code,expected] of [
 ['using System; using System.Linq; using System.Collections.Generic; Console.Write(new List<int>{1,2,3}.Select(X.Double).Sum()); class X {public static int Double(int i)=>i*2;}','12'],
 ['System.Console.Write(new string((char)65,9000));','Превышен лимит'],
 ['bad;', 'CS0103'],
 ['while(true){}','Время истекло'],
 ['System.Console.Write(42);','42']]){
 const value=await page.evaluate(s=>executeCode(s),code);
 console.log(value.slice(0,200));
 if(expected==='Превышен лимит')assert.ok(value.includes(expected));
 else if(expected==='CS0103')assert.match(value,/CS0103/);
 else assert.equal(value,expected);
 }
 console.log('Repeated requests',requests-cold);assert.equal(requests,cold);
 assert.ok(cold>0);
 assert.equal((await page.goto(base+'compiler/')).status(),200);
 await page.locator('textarea').waitFor();
 assert.equal((await page.reload()).status(),200);
 await page.locator('textarea').waitFor();
 assert.equal((await page.goto(base+'missing/')).status(),404);
 await page.getByText('Вернуться на главную').click();
 await page.locator('textarea').waitFor();
 assert.equal(page.url(),base);
 assert.equal((await page.reload()).status(),200);
 await page.locator('textarea').waitFor();
 assert.deepEqual(errors,[]);
 console.log('Routes, reload, 404 OK');
 }finally{server.close();await browser.close()}
})()