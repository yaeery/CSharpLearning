const {chromium}=require('../.tools/node_modules/playwright-core');
const server=require('../serve.cjs');
const assert=require('node:assert/strict');
const files=new Map();
let collisions=0;
async function mock(route){
 const req=route.request(),path=new URL(req.url()).pathname;
 const reply=(status,json={})=>route.fulfill({status,json,headers:{'access-control-allow-origin':'*'}});
 const id=Number(req.headers().authorization?.split('test-')[1]);
 if(!id)return reply(401);
 if(path==='/user')return reply(200,{id,login:'student'+id});
 const repo='/repos/owner/CSharpLearningData';
 if(path===repo)return reply(200,{private:true,permissions:{push:true}});
 assert.equal(path,repo+'/contents/users/'+id+'.json');
 const previous=files.get(id);
 if(req.method()==='GET')return previous?reply(200,previous):reply(404);
 const {sha,content}=req.postDataJSON();
 if(sha!==previous?.sha){collisions++;return reply(409)}
 assert.equal(JSON.parse(Buffer.from(content,'base64')).userId,id);
 files.set(id,{sha:String(Number(sha||0)+1),content});
 return reply(previous?200:201);
}
async function account(browser,id){
 const page=await browser.newPage();
 page.setDefaultTimeout(15000);
 await page.route('https://api.github.com/**',mock);
 await page.goto('http://127.0.0.1:'+server.address().port+'/CSharpLearning/');
 await page.fill('#owner','owner');
 await page.fill('#pat','test-'+id);
 await page.getByText('Войти и прочитать').click();
 await page.locator('#account').waitFor();
 await page.locator('#status').filter({hasText:/Прочитано|отсутствует/}).waitFor();
 return page;
}
async function save(page){
 await page.getByText('Записать тестовую попытку').click();
 await page.locator('#status').filter({hasText:'Запись проверена'}).waitFor();
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const a=await account(browser,71);
 await save(a);
 const b=await account(browser,71);
 assert.match(await b.innerText('#summary'),/Попыток: 1/);
 await Promise.all([save(a),save(b)]);
 assert.equal(collisions,1);
 const c=await account(browser,72);
 await save(c);
 for(const [id,count] of [[71,3],[72,1]]){
   const profile=JSON.parse(Buffer.from(files.get(id).content,'base64'));
   assert.equal(Object.keys(profile.attempts).length,count);
   assert.equal(profile.rewards.probe,10);
 }
 await c.getByText('Выйти').click();
 assert.equal(await c.inputValue('#pat'),'');
 console.log('Mock API OK: 3 isolated contexts, 2 IDs, 1 conflict, 3+1 attempts, logout');
 }finally{server.close();await browser.close()}
})()