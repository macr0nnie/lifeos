// Isolated HTTPS reverse proxy for the local Google login browser test.
const https=require('node:https'),http=require('node:http'),fs=require('node:fs');
const [key,cert]=process.argv.slice(2);
https.createServer({key:fs.readFileSync(key),cert:fs.readFileSync(cert)},(req,res)=>{
 const upstream=http.request({host:'127.0.0.1',port:13502,method:req.method,path:req.url,headers:{...req.headers,host:'localhost:13502','x-forwarded-proto':'https','x-forwarded-host':'localhost:13501'}},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res)});
 upstream.on('error',()=>{res.writeHead(502);res.end()});req.pipe(upstream);
}).listen(13501,'127.0.0.1');
