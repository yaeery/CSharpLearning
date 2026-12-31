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
 await page.locator('#pat').waitFor();
 await page.goto(base+'compiler/');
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
 const rule={type:'int',name:'age',value:18,writes:1};
 const check=(code,settings=rule)=>page.evaluate(([source,rule])=>executeCode(source,rule),[code,settings]);
 assert.equal((await check('System.Int32 age = 18; System.Console.WriteLine((age));')).trim(),'18');
 for(const code of [
   'Console.WriteLine(18);',
   'int years=18; Console.WriteLine(years);',
   'long age=18; Console.WriteLine(age);',
   'int age=17; age=18; Console.WriteLine(age);',
   'int age=18; int other=18; Console.WriteLine(other);',
   'int age=18; Console.WriteLine("18");'
 ])assert.notEqual((await check(code)).trim(),'18',code);
 assert.notEqual((await check('int age=18; Console.WriteLine(age); Console.WriteLine(18); Console.WriteLine(age);',{...rule,writes:3})).trim(),'18\n18\n18');
 const integers=require('../src/CSharpLingo/wwwroot/content/integers.json').steps;
 const test=async(n,code)=>check(code,integers.find(x=>x.id==='integer-'+n).rules);
 assert.equal((await test(18,'ulong stars=15000000000000000000; Console.WriteLine(stars);')).trim(),'15000000000000000000');
 for(const [id,code,reason] of [
   [5,'byte age=20; Console.WriteLine(20);','по имени'],
   [5,'int age=20; Console.WriteLine(age);','тип byte'],
   [5,'byte years=20; Console.WriteLine(years);','переменная age'],
   [18,'ulong stars=15000000000000000001UL; Console.WriteLine(stars);','значение 15000000000000000000'],
   [21,'Console.WriteLine(-32768); Console.WriteLine(32767);','short.MinValue'],
   [23,'long maximum=9223372036854775807L; Console.WriteLine(maximum);','long.MaxValue'],
   [24,'sbyte minimum=sbyte.MinValue; byte maximum=255; Console.WriteLine(minimum); Console.WriteLine(maximum);','byte.MaxValue']
 ])assert.ok((await test(id,code)).includes(reason),code);
 const practice=(id,code)=>check(code,require('../src/CSharpLingo/wwwroot/content/'+id.split('-')[0]+'.json').steps.find(s=>s.id===id).rules);
 for(const [id,code,reason] of [
   ['fractions-5','float h=1.82f; Console.WriteLine(h);','тип double'],
   ['fractions-5','Console.WriteLine(1.82);','по имени'],
   ['fractions-15','float a=7.51F; Console.WriteLine(a);','значение 7.5'],
   ['fractions-26','decimal a=3.5m; double b=2.5; float c=1.5f; Console.WriteLine(a); Console.WriteLine(b); Console.WriteLine(c);','обратном'],
   ['characters-11',"char s='X'; Console.WriteLine(s);",'проверь значение'],
   ['strings-10','string x="125"; Console.WriteLine(x);','значение 00125'],
   ['strings-12','string x=" "; Console.WriteLine(x);','проверь значение'],
   ['strings-14','string x="Привет Мир"; Console.WriteLine(x);','проверь значение'],
   ['logic-5','bool isLightOn=false; Console.WriteLine(isLightOn);','значение True'],
   ['mixed-11','string n="Дмитрий"; int age=32; int pay=125000; string job="Программист"; Console.WriteLine(n); Console.WriteLine(age); Console.WriteLine(pay); Console.WriteLine(job);','тип decimal']
 ]){
   const result=await practice(id,code);
   assert.ok(result.includes(reason),id+' '+result);
 }
 assert.equal((await practice('mixed-11','string n="Дмитрий"; byte age=32; double pay=125000.50D; string job="Программист"; Console.WriteLine(n); Console.WriteLine(age); Console.WriteLine(pay); Console.WriteLine(job);')).trim(),'Дмитрий\n32\n125000.5\nПрограммист');
 console.log('Variable semantics OK');
 console.log('Repeated requests',requests-cold);assert.equal(requests,cold);
 assert.ok(cold>0);
 assert.equal((await page.goto(base+'compiler/')).status(),200);
 await page.locator('textarea').waitFor();
 assert.equal((await page.reload()).status(),200);
 await page.locator('textarea').waitFor();
 assert.equal((await page.goto(base+'missing/')).status(),404);
 await page.getByText('Вернуться на главную').click();
 await page.locator('#pat').waitFor();
 assert.equal(page.url(),base);
 assert.equal((await page.reload()).status(),200);
 await page.locator('#pat').waitFor();
 assert.deepEqual(errors,[]);
 console.log('Routes, reload, 404 OK');
 }finally{server.close();await browser.close()}
})()