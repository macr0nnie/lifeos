// Test fixture only; never loaded by deployed API. Provider endpoints cannot reach the network.
const {generateKeyPairSync,createHash,sign}=require('node:crypto');
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...publicKey.export({format:'jwk'}),kid:'browser-test',alg:'RS256',use:'sig'};
const actual=global.fetch;
global.fetch=async(url,init)=>{
 if(url==='https://www.googleapis.com/oauth2/v3/certs')return Response.json({keys:[jwk]});
 if(url==='https://oauth2.googleapis.com/token'){
  const p=new URLSearchParams(init.body), code=JSON.parse(Buffer.from(p.get('code'),'base64url').toString());
  if(createHash('sha256').update(p.get('code_verifier')).digest('base64url')!==code.challenge)return Response.json({error:'invalid_grant'},{status:400});
  const now=Math.floor(Date.now()/1000);
  const data=Buffer.from(JSON.stringify({alg:'RS256',kid:'browser-test'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({iss:'https://accounts.google.com',aud:p.get('client_id'),iat:now,exp:now+120,nonce:code.nonce,sub:'browser-test-subject',name:'Browser tester',email_verified:true})).toString('base64url');
  return Response.json({id_token:data+'.'+sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url')});
 }
 return actual(url,init);
};
