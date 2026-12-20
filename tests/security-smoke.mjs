// Prueba de humo de seguridad con servidor simulado (no toca producción). Ejecutar: node tests/security-smoke.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = path.join(os.tmpdir(), 'nexora-worker-' + process.pid + '.mjs');
fs.copyFileSync(path.join(here, '..', 'src', 'worker.js'), tmp);
const worker = (await import(pathToFileURL(tmp).href)).default;
fs.unlinkSync(tmp);
let pass=0,fails=0; const ok=(c,m)=>{c?pass++:(fails++,console.log('FALLA:',m));};
const SUPA='https://x.supabase.co';
const env={SUPABASE_URL:SUPA,SUPABASE_ANON_KEY:'a',SUPABASE_SERVICE_ROLE_KEY:'s',ASSETS:{fetch:()=>new Response('asset')}};
const users={tok_user:{id:'11111111-1111-4111-8111-111111111111'}};
globalThis.fetch=async(u,o={})=>{u=String(u);const h=o.headers||{};
 if(u.includes('/auth/v1/user')){const t=(h.authorization||'').replace('Bearer ','');return users[t]?new Response(JSON.stringify(users[t]),{status:200}):new Response('{}',{status:401});}
 if(u.includes('/rest/v1/profiles?id=eq.11111111')) return new Response(JSON.stringify([{role:'customer',banned:false,username:'u'}]),{status:200});
 if(u.includes('/rest/v1/rpc/rate_hit')) return new Response('true',{status:200});
 if(u.includes('/rest/v1/profiles?username=')) return new Response('[]',{status:200});
 if(u.includes('/rest/v1/site_settings')) return new Response('[]',{status:200});
 return new Response('[]',{status:200});};
const call=(path,method='GET',tok,body,raw)=>worker.fetch(new Request('https://n.test'+path,{method,headers:{...(tok?{authorization:'Bearer '+tok}:{}),'content-type':'application/json',...(raw&&raw.h||{})},body:raw?raw.b:(body?JSON.stringify(body):undefined)}),env,{waitUntil(){}});
let r=await call('/api/health'); ok(r.status===200,'health');
r=await call('/api/health'); ok(r.headers.get('x-content-type-options')==='nosniff','nosniff json');
// cuerpo enorme
r=await call('/api/orders','POST','tok_user',null,{b:'{"a":"'+'x'.repeat(300000)+'"}'}); ok(r.status===413,'cuerpo grande 413 got '+r.status);
r=await call('/api/orders','POST','tok_user',null,{b:'no es json'}); ok(r.status===400,'json inválido 400 got '+r.status);
// sin sesión
r=await call('/api/orders','POST',null,{product_id:'x'}); ok(r.status===401,'orders sin sesión 401 got '+r.status);
for(const p of ['/api/admin/stats','/api/admin/users','/api/admin/orders','/api/admin/prices','/api/admin/maintenance']){ r=await call(p); ok(r.status===401||r.status===403,p+' sin sesión debe negar got '+r.status);}
// cliente normal no entra al admin
for(const p of ['/api/admin/stats','/api/admin/users','/api/admin/orders','/api/admin/maintenance','/api/admin/audit']){ r=await call(p,'GET','tok_user'); ok(r.status===403,p+' cliente debe dar 403 got '+r.status);}
for(const [p,b] of [['/api/admin/stats/reset',{}],['/api/admin/maintenance',{on:true}],['/api/admin/provider/import',{}]]){ r=await call(p,'POST','tok_user',b); ok(r.status===403,p+' POST cliente 403 got '+r.status);}
// reservado
r=await call('/api/username?u=admin'); let j=await r.json(); ok(j.available===false,'admin reservado');
r=await call('/api/username?u=Nexora'); j=await r.json(); ok(j.available===false,'Nexora reservado');
r=await call('/api/username?u=pedro_99'); j=await r.json(); ok(j.available===true,'pedro_99 libre');
// bot sin secreto = 404; con secreto errado = 401
r=await call('/api/bot/payments','POST',null,{}); ok(r.status===404,'bot sin secreto 404 got '+r.status);
const env2={...env,BOT_SECRET:'secreto-largo-123'};
r=await worker.fetch(new Request('https://n.test/api/bot/payments',{method:'POST',headers:{'x-bot-key':'mal','content-type':'application/json'},body:'{}'}),env2,{waitUntil(){}}); ok(r.status===401,'bot clave mala 401 got '+r.status);
// inyección en parámetros
r=await call('/api/orders/..%2f..%2fadmin','GET','tok_user'); ok([400,404].includes(r.status),'ruta rara '+r.status);
r=await call('/api/orders/1;drop table orders','GET','tok_user'); ok([400,404].includes(r.status),'id no uuid '+r.status);
// 503 no filtra texto interno
globalThis.fetch=async()=>{throw new Error('connect ECONNREFUSED 10.0.0.1:5432 secreto')};
r=await call('/api/games'); const t=await r.text(); ok(!/ECONNREFUSED|10\.0\.0/.test(t),'no filtra error interno: '+t);
console.log(pass+' pruebas correctas, '+fails+' fallas');
