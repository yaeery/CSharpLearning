const http = require('node:http'), fs=require('node:fs'),path=require('node:path');
const root=path.resolve('out/ui/wwwroot');
const base='/CSharpLearning/';
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost').pathname;
 const file=path.resolve(root,url.slice(base.length)+(url.endsWith('/')?'index.html':''));
 if(!url.startsWith(base)||!file.startsWith(root+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){
   res.writeHead(404,{'Content-Type':'text/html; charset=utf-8'});
   fs.createReadStream(path.join(root,'404.html')).pipe(res);return;
 }
 const mime={'.html':'text/html; charset=utf-8','.wasm':'application/wasm','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
 res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
 fs.createReadStream(file).pipe(res);
});
module.exports=server;
if(require.main===module)server.listen(5091,'127.0.0.1',()=>console.log('http://127.0.0.1:5091'+base));