const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root='out/ui/wwwroot';
const sources=cp.execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{encoding:'utf8'}).split('\0').filter(p=>p&&fs.existsSync(p));
const site=fs.readdirSync(root,{recursive:true}).map(p=>path.join(root,p)).filter(p=>fs.statSync(p).isFile());
const secret=/(?:gh[pousr]_[a-zA-Z0-9_]{30,}|github_pat_[a-zA-Z0-9_]{40,}|-----BEGIN (?:\w+ )?PRIVATE KEY-----|AKIA[A-Z0-9]{16}|Bearer\s+[a-zA-Z0-9_.-]{24,}|https?:\/\/[^\s/:@]+:[^\s/@]+@|(?:password|token|secret|apiKey)["']?\s*[:=]\s*["'][^"'\s]{16,}["']|[A-Za-z]:[\\/]Users[\\/][^\\/\s]+[\\/])/i;
for(const p of [...sources,...site]){
 const data=fs.readFileSync(p);
 if(secret.test(data.toString('latin1'))||secret.test(data.toString('utf16le'))||
 /(?:^|[\\/])(?:users|\.env[^\\/]*|\.tools|\.dotnet|obj|bin)(?:[\\/]|$)|\.(pfx|pem|key|pdb)$/i.test(p)||
 (p.startsWith('out')&&p.endsWith('.json')&&path.basename(p)!=='files.json'&&!p.startsWith(path.join(root,'content')+path.sep))){
 console.error('Review file:',p);process.exitCode=1;
 }
}
console.log('Scanned',sources.length,'tracked files and',site.length,'published files');