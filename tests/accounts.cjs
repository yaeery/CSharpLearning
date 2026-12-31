const {chromium}=require('../.tools/node_modules/playwright-core');
const server=require('../serve.cjs');
const assert=require('node:assert/strict');
const files=new Map();
let collisions=0, forceConflict=false, writes=0;
async function mock(route){
 const req=route.request(),path=new URL(req.url()).pathname;
 const reply=(status,json={})=>route.fulfill({status,json,headers:{'access-control-allow-origin':'*'}});
 const id=Number(req.headers().authorization?.split('test-')[1]);
 if(!id)return reply(401);
 if(path==='/user')return reply(200,{id,login:'student'+id});
 const repo='/repos/yaeery/CSharpLearningData';
 if(path===repo)return reply(200,{private:true,permissions:{push:true}});
 assert.equal(path,repo+'/contents/users/'+id+'.json');
 const previous=files.get(id);
 if(req.method()==='GET')return previous?reply(200,previous):reply(404);
 const {sha,content}=req.postDataJSON();
 if(forceConflict && previous){
    forceConflict=false;
    const remote=JSON.parse(Buffer.from(previous.content,'base64'));
    const key='11111111-2222-4333-8444-555555555555';
    remote.attempts[key]={id:key,exercise:'probe',correct:true,time:'2026-01-01T10:00:00Z'};
    remote.rewards.probe=10;
    previous.content=Buffer.from(JSON.stringify(remote)).toString('base64');
    previous.sha='new';
 }
 if(sha!==previous?.sha){collisions++;return reply(409)}
 assert.equal(JSON.parse(Buffer.from(content,'base64')).userId,id);
 files.set(id,{sha:String(++writes),content});
 return reply(previous?200:201);
}
const steps=require('../src/CSharpLingo/wwwroot/content/hello.json').steps;
assert.equal(steps.filter(s=>s.type==='write').length,6);
const profile=id=>JSON.parse(Buffer.from(files.get(id).content,'base64'));
const snap=async(p,name)=>{
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,name);
 if(process.env.SCREENSHOTS)await p.screenshot({path:'.tools/'+name+'.png',fullPage:true});
};
async function login(p,id){
 await p.fill('#pat','test-'+id);
 await p.locator('form button').click();
 await p.waitForSelector('.track');
 assert.equal(await p.locator('.locked').count(),require('../src/CSharpLingo/wwwroot/content/course.json').lessons.length-1-profile(id).lessons.length);
}
async function account(browser,id,mobile=false){
 const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1366,height:850},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
 p.setDefaultTimeout(20000);
 p.on('pageerror',console.error);
 p.on('console',m=>{if(m.text().includes('Unhandled'))console.error(m.text().slice(0,600))});
 await p.route('https://api.github.com/**',mock);
 await p.goto('http://127.0.0.1:'+server.address().port+'/CSharpLearning/');
 await p.waitForSelector('#pat');
 await snap(p,mobile?'loginMobile':'login');
 await login(p,id);
 await snap(p,mobile?'mapMobile':'map');
 return p;
}
async function start(p){
 await p.locator('.node').first().click();
 await p.waitForSelector('.task');
}
async function step(p,i,lesson=steps){
 const s=lesson[i];
 await p.getByRole('heading',{name:s.title,exact:true}).waitFor();
 if(s.type!=='theory'){
   if(s.type==='choice'||s.type==='output')await p.locator('.option').nth(s.options.indexOf(s.answer)).click();
   if(s.type==='multi')for(const val of s.answer.split('|'))await p.locator('.option').nth(s.options.indexOf(val)).click();
   if(s.type==='blank')await p.fill('#blank',s.answer);
   if(s.type==='order'){
      let remaining=s.answer;
      while(remaining){
        const index=s.options.findIndex(x=>remaining.startsWith(x));
        assert.ok(index>=0);
        await p.locator('.bank button').nth(index).click();
        remaining=remaining.slice(s.options[index].length).trimStart();
      }
   }
   if(s.type==='fix'||s.type==='write'){
     if(s.type==='write')assert.equal(await p.inputValue('#program'),'');
     if(s.type==='fix')assert.equal(await p.inputValue('#program'),s.code);
     if(s.rules && s.id.startsWith('integer-')===false){
       const lines=[],prints=[];
       for(const [j,rule] of s.rules.entries()){
         const {value,reverse}=rule;
         const name=rule.name||'item'+j;
         let type=rule.type.split('|')[0];
         if(type==='int' && +value>2147483647)type='long';
         const literal=type==='string'?JSON.stringify(value):type==='char'?"'"+value+"'":
           type==='bool'?value.toLowerCase():value+({float:'f',decimal:'m',long:'L'}[type]||'');
         lines[reverse?'unshift':'push'](type+' '+name+' = '+literal+';');
         prints.push('Console.WriteLine('+name+');');
       }
       await p.fill('#program',lines.concat(prints).join('\n'));
     }else if(s.rules){
       const lines=s.rules.map(({type,member,value,name})=>{
         const literal=member?type+'.'+member:value.replace(/\B(?=(\d{3})+(?!\d))/g,'_')+({long:'L',uint:'U',ulong:'UL'}[type]||'');
         return name?type+' '+name+' = '+literal+';\nConsole.WriteLine('+name+');':'Console.WriteLine('+literal+');';
       });
       await p.fill('#program',lines.join('\n'));
     }else if(s.variable){
       const {name,value,writes}=s.variable, key=name||'computers';
       if(value===18){
         await p.fill('#program','int age=18; Console.WriteLine(18);');
         await p.click('#check');await p.waitForSelector('.bad',{timeout:45000});
       }
       await p.fill('#program','int '+key+'='+value+';\n'+('Console.WriteLine( '+key+' );\n').repeat(writes));
     }else await p.fill('#program',s.answer.split('\n').map(line=>'Console.WriteLine('+(line?JSON.stringify(line):'')+');').join('\n'));
     if(s.type==='write')await snap(p,'final'+p.viewportSize().width);
   }
   await p.click('#check');
   await p.waitForSelector('.feedback',{timeout:60000});
   if(!await p.locator('.good').count())throw Error(s.id+' '+(await p.innerText('.task')).slice(-400));
 }
 await p.click('#next');
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 if(process.argv.includes('--new')){
   const course=require('../src/CSharpLingo/wwwroot/content/course.json').lessons;
   const startAt=Number(process.argv[3]||3);
   files.set(80,{sha:'seed',content:Buffer.from(JSON.stringify({userId:80,schemaVersion:1,lessons:course.slice(0,startAt).map(x=>x.id),rewards:{},attempts:{}})).toString('base64')});
   const p=await account(browser,80);
   let count=0;
   for(let j=startAt;j<8;j++){
     const item=course[j],lesson=require('../src/CSharpLingo/wwwroot/content/'+item.file).steps;
     await p.setViewportSize(j%2?{width:390,height:844}:{width:1280,height:850});
     await p.locator('.node').nth(j).click();
     for(const [i,s] of lesson.entries()){
       console.log(item.id,i);
       await p.waitForSelector('.task');
       if(s.type==='theory')await snap(p,item.id+i);
       await step(p,i,lesson);
     }
     await p.waitForSelector('.result');
     const expected=[30,15,20,15,20][j-3];
     assert.deepEqual(await p.locator('.stats strong').allTextContents(),[String(expected),'0','+'+10*expected]);
     count+=expected;
     assert.ok(profile(80).lessons.includes(item.id));
     await p.getByText('К карте курса').click();
     await p.waitForSelector('.track');
     assert.equal(await p.locator('.account .xp').innerText(),'ϟ '+count*10+' XP');
   }
   console.log(count,'tasks OK');return;
 }
 if(process.argv.includes('--integers')){
   files.set(74,{sha:'seed',content:Buffer.from(JSON.stringify({userId:74,schemaVersion:1,lessons:['hello','variables'],rewards:{},attempts:{}})).toString('base64')});
   const p=await account(browser,74,true);
   const lesson=require('../src/CSharpLingo/wwwroot/content/integers.json').steps;
   await p.locator('.node').nth(2).click();
   for(let i=0;i<lesson.length;i++){
     const item=lesson[i];
     if(item.diagram)await snap(p,'diagram'+i);
     console.log(i,item.id||item.diagram);
     await step(p,i,lesson);
   }
   await p.waitForSelector('.result');
   assert.deepEqual(await p.locator('.stats strong').allTextContents(),['25','0','+250']);
   assert.ok(profile(74).lessons.includes('types'));
   console.log('Integer lesson OK');
   return;
 }
 const v=require('../src/CSharpLingo/wwwroot/content/variables.json').steps;
 const rewards=Object.fromEntries(v.filter(s=>s.id).slice(0,12).map(s=>[s.id,10]));
 files.set(75,{sha:'seed',content:Buffer.from(JSON.stringify({userId:75,schemaVersion:1,lessons:['hello'],rewards,attempts:{}})).toString('base64')});
 const p=await account(browser,75);
 await p.locator('.node').nth(1).click();
 await p.getByText('Выведи возраст',{exact:true}).waitFor();
 await p.fill('#program','int age = 18;\nConsole.WriteLine(age);');
 const script=await p.locator('script[src*="runner.js"]').getAttribute('src');
 assert.match(script,/runner\.js\?v=[a-f0-9]{64}/i);
 const workers=new Set(),logs=[];
 p.on('worker',worker=>workers.add(worker));
 p.on('console',m=>{if(m.type()==='error')logs.push(m.text())});
 const snapshot=()=>p.evaluate(()=>learning.access('75'));
 const before=await snapshot();
 // Reproduce the original missing binding in a fresh worker, without changing production files.
 await p.evaluate(async url=>{
   const js=await (await fetch(url)).text();
   window.normalRunner=window.checkLessonCode;
   const injected=document.createElement('script');
   injected.textContent='(()=>{'+js.replace('Run(source,ruleJson)','Run(source,rule)')+'})()';
   document.head.append(injected);
   const broken=window.checkLessonCode;
   let first=true;
   window.checkLessonCode=(...args)=>{
     const run=first?broken:window.normalRunner;
     first=false;
     return run(...args);
   };
 },script);
 await p.click('#check');
 await p.waitForSelector('.technical',{timeout:45000});
 assert.ok(logs.some(m=>m.includes('ReferenceError: rule is not defined')));
 assert.equal(await p.locator('.bad').count(),0);
 assert.doesNotMatch(await p.innerText('main'),/ReferenceError|Попробуй ещё раз/);
 assert.deepEqual(await snapshot(),before);

 await p.click('#check');
 await p.waitForSelector('.good',{timeout:45000}).catch(async e=>{
   console.error(logs.slice(-2).map(m=>m.slice(0,200)),await p.innerText('.feedback'));throw e;
 });
 assert.equal(workers.size,2);
 const after=await snapshot();
 assert.equal(Object.keys(after.profile.attempts).length,1);
 assert.equal(after.profile.rewards['variables-8'],10);
 assert.equal(after.marks.variables.errors,0);
 await p.close();
 console.log('Chrome: missing rule isolated, no statistics changed, same code retried in new worker +10 XP');
 if(process.argv.includes("--regression"))return;
 const a=await account(browser,71);
 await a.getByText('Выйти',{exact:true}).click();
 await a.fill('#pat','invalid');
 await a.locator('form button').click();
 await a.waitForSelector('.error');
 assert.equal(await a.inputValue('#pat'),'');
 await login(a,71);
 await start(a);await step(a,0);
 await a.locator('.option').first().click();
 await a.click('#check');await a.waitForSelector('.bad');
 await snap(a,'wrong');
 await step(a,1);
 assert.equal(writes,1);
 await a.reload();await login(a,71);await start(a);
 await step(a,2);await step(a,3);
 forceConflict=true;
 await a.click('#leave');await a.waitForSelector('.track');
 assert.equal(collisions,1);
 assert.equal(Object.keys(profile(71).attempts).length,4);
 assert.match(await a.innerText('.account'),/20 XP/);
 const b=await account(browser,71,true);
 assert.match(await b.innerText('.ready'),/Продолжить/);
 await start(b);
 for(let i=4;i<steps.length;i++){
    await snap(b,'step'+i);
    await step(b,i);
 }
 await b.waitForSelector('.result');
 await snap(b,'resultMobile');
 assert.deepEqual(await b.locator('.stats strong').allTextContents(),['15','1','+150']);
 assert.match(await b.innerText('.account'),/150 XP/);
 assert.equal(profile(71).lessons.includes('hello'),true);
 assert.equal(Object.keys(profile(71).rewards).length,16);
 await b.getByText('Пройти ещё раз',{exact:true}).click();
 await b.getByRole('heading',{name:steps[0].title,exact:true}).waitFor();
 await b.click('#next');
 await b.click('#leave');
 await b.getByText('Продолжить повтор →').click();
 await b.getByRole('heading',{name:steps[1].title,exact:true}).waitFor();
 await b.click('#leave');
 await b.setViewportSize({width:1366,height:850});
 await start(b);
 for(let i=0;i<steps.length;i++)await step(b,i);
 await b.waitForSelector('.result');
 assert.deepEqual(await b.locator('.stats strong').allTextContents(),['15','0','+0']);
 assert.match(await b.innerText('.account'),/150 XP/);
 await b.getByText('К карте курса').click();
 await b.locator('.node').nth(1).click();
 const variables=require('../src/CSharpLingo/wwwroot/content/variables.json').steps;
 await b.waitForSelector('.parcel');
 await snap(b,'variables');
 for(let i=0;i<variables.length;i++){
    if(variables[i].examples){
      await b.setViewportSize({width:360,height:800});
      assert.equal(await b.locator('.type-example .parcel').count(),5);
      await snap(b,'types');
      await b.setViewportSize({width:1366,height:850});
    }
    await step(b,i,variables);
 }
 await b.waitForSelector('.result');
 assert.deepEqual(await b.locator('.stats strong').allTextContents(),['20','1','+200']);
 assert.ok(profile(71).lessons.includes('variables'));
 assert.match(await b.innerText('.account'),/350 XP/);
 await b.getByText('Выйти',{exact:true}).click();
 await b.waitForSelector('#pat');
 assert.equal(await b.inputValue('#pat'),'');
 await login(b,72);
 assert.match(await b.innerText('.account'),/ϟ 0 XP/);
 assert.equal(profile(72).lessons.length,0);
 const legacy=profile(71);
 legacy.userId=73;
 for(const id of Object.keys(legacy.rewards))if(id.startsWith('variables-types-'))delete legacy.rewards[id];
 for(const [key,attempt] of Object.entries(legacy.attempts))if(attempt.exercise.startsWith('variables-types-'))delete legacy.attempts[key];
 files.set(73,{sha:'legacy',content:Buffer.from(JSON.stringify(legacy)).toString('base64')});
 await b.getByText('Выйти',{exact:true}).click();
 await login(b,73);
 assert.match(await b.innerText('.account'),/300 XP/);
 await b.locator('.node').nth(1).click();
 for(let i=0;i<variables.length;i++)await step(b,i,variables);
 await b.waitForSelector('.result');
 assert.deepEqual(await b.locator('.stats strong').allTextContents(),['20','1','+50']);
 assert.match(await b.innerText('.account'),/350 XP/);
 console.log('OK: 35 exercises, variables, wrong answer, reload, exit, 409, resume on mobile, 150 XP, replay +0, logout, independent account');
 }finally{server.close();await browser.close()}
})()