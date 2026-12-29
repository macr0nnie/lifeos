const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=process.env.RELEASE_DIR||'/releases',limit=200*1024*1024;
function stat(file){try{const s=fs.lstatSync(file);return s.isFile()&&!s.isSymbolicLink()&&s.size>0&&s.size<=limit?s:null}catch{return null}}
function manifest(){try{const f=path.join(root,'latest.json');const s=stat(f);if(!s||s.size>2048)return null;
 const m=JSON.parse(fs.readFileSync(f,'utf8'));if(!Number.isInteger(m.versionCode)||m.versionCode<1||m.versionCode>2147483647||!Number.isInteger(m.bytes)||m.bytes<1||m.bytes>limit||typeof m.versionName!=='string'||!/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(m.versionName)||typeof m.sha256!=='string'||!/^[a-f0-9]{64}$/.test(m.sha256))return null;
 const apk=stat(path.join(root,'lifeos-'+m.versionCode+'.apk'));return apk&&apk.size===m.bytes?{versionCode:m.versionCode,versionName:m.versionName,bytes:m.bytes,sha256:m.sha256}:null}catch{return null}}
const server=http.createServer((req,res)=>{if(req.method!=='GET'&&req.method!=='HEAD')return res.writeHead(405).end();let p;try{p=new URL(req.url,'http://localhost').pathname.replace(/^\/android-updates\//,'/')}catch{return res.writeHead(400).end()};
 const base={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
 if(p==='/latest.json'){const m=manifest();if(!m)return res.writeHead(404,base).end();const b=Buffer.from(JSON.stringify(m));res.writeHead(200,{...base,'Content-Type':'application/json','Content-Length':b.length});return res.end(req.method==='HEAD'?undefined:b)}
 const match=/^\/lifeos-([1-9][0-9]{0,9})\.apk$/.exec(p);if(!match)return res.writeHead(404,base).end();
 const name='lifeos-'+match[1]+'.apk',f=path.join(root,name),s=stat(f);if(!s)return res.writeHead(404,base).end();
 res.writeHead(200,{...base,'Content-Type':'application/vnd.android.package-archive','Content-Disposition':'attachment; filename="LifeOS-'+match[1]+'.apk"','Content-Length':s.size});
 if(req.method==='HEAD')return res.end();const stream=fs.createReadStream(f);stream.on('error',()=>res.destroy());stream.pipe(res);
});server.listen(8080,'0.0.0.0');
