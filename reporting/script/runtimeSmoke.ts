import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const runId='b2-production-runtime-'+new Date().toISOString().replace(/[:.]/g,'-');
const report=path.resolve('test-report',runId);mkdirSync(report,{recursive:true});
const reservation=createServer();await new Promise<void>(resolve=>reservation.listen(0,'127.0.0.1',()=>resolve()));const address=reservation.address(); if(!address || typeof address === 'string') throw new Error('Fixture address unavailable'); const port=address.port;await new Promise(resolve=>reservation.close(resolve));
const env: NodeJS.ProcessEnv={...process.env,NEXT_TELEMETRY_DISABLED:'1'};for(const key of Object.keys(env))if(/^(REPORTING_|OBSERVABILITY_|SUPPORT_|NEXT_PUBLIC_STYTCH_)/.test(key))delete env[key];
const child=spawn(process.execPath,[path.resolve('node_modules/next/dist/bin/next'),'start','--hostname','127.0.0.1','--port',String(port)],{cwd:process.cwd(),env,windowsHide:true,stdio:['ignore','pipe','pipe']});
let log='';child.stdout.on('data',data=>log+=data);child.stderr.on('data',data=>log+=data);
const check: string[]=[];
// v0.6.1 M2/M2-R1 (DEF-02): independently written expectation of the response security headers.
// Pages carry a request-specific nonce policy; the MCP endpoint and discovery keep the M2 policy.
const NONCE_SOURCE=/'nonce-([A-Za-z0-9+/]{22}==)'/;
const documentPolicy=["base-uri 'self'","frame-ancestors 'none'","object-src 'none'","script-src 'self' 'nonce' 'strict-dynamic'"];
const resourcePolicy=["base-uri 'self'","frame-ancestors 'none'","object-src 'none'"];
const disabledFeature=['bluetooth','camera','display-capture','geolocation','hid','microphone','midi','payment','serial','usb','xr-spatial-tracking'];
function assertSecurityHeaders(response: Response,label: string,expected: string[]=resourcePolicy){
 const policy=(response.headers.get('content-security-policy')??'').replace(NONCE_SOURCE,"'nonce'").split(';').map(part=>part.trim()).filter(Boolean).map(part=>part.split(/\s+/).join(' ')).sort();
 assert.deepEqual(policy,expected,`${label}: enforced policy`);
 assert.equal(response.headers.get('content-security-policy-report-only'),null,`${label}: no report-only policy`);
 for(const [name,value] of [['x-content-type-options','nosniff'],['x-frame-options','DENY'],['referrer-policy','strict-origin-when-cross-origin'],['x-robots-tag','noindex, nofollow, noarchive']])assert.equal(response.headers.get(name),value,`${label}: ${name}`);
 const feature=(response.headers.get('permissions-policy')??'').split(',').map(item=>item.trim());
 assert.deepEqual(feature.map(item=>item.split('=')[0]).sort(),disabledFeature,`${label}: permissions policy`);assert.ok(feature.every(item=>item.endsWith('=()')),`${label}: features disabled`);
}
try {
 let ready=false;for(let i=0;i<100;i++){try{const response=await fetch(`http://127.0.0.1:${port}/.well-known/oauth-protected-resource`);if(response.status===503){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,100));}assert.ok(ready,'production runtime readiness');
 for(const [route,method] of [['/mcp','POST'],['/mcp','GET'],['/.well-known/oauth-protected-resource','GET']]){
  const response=await fetch(`http://127.0.0.1:${port}${route}`,{method,headers:{'Content-Type':'application/json'},...(method==='POST'?{body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'observability_report',arguments:{schemaVersion:1,range:'24h'}}})}:{})});
  const body=await response.text();assert.equal(response.status,503);assert.deepEqual(JSON.parse(body),{error:'configuration_unavailable'});assert.equal(response.headers.get('cache-control'),'no-store');assert.ok(!/stack|password|postgresql|navigationCount/.test(body));assertSecurityHeaders(response,`${method} ${route}`);check.push(`${method} ${route}: fail-closed production runtime PASS`);
 }
 for(const [route,message] of [['/oauth/authorize','Test sign-in has not been configured.'],['/oauth/live/authorize','Live sign-in has not been configured.']]){
  const response=await fetch(`http://127.0.0.1:${port}${route}`);assert.equal(response.status,200);assert.ok((await response.text()).includes(message));assertSecurityHeaders(response,`GET ${route}`,documentPolicy);assert.match(response.headers.get('cache-control')??'',/no-store/);check.push(`GET ${route}: unavailable without SDK configuration PASS`);
 }
 const missing=await fetch(`http://127.0.0.1:${port}/missing-reporting-route`);assert.equal(missing.status,404);assertSecurityHeaders(missing,'GET missing route',documentPolicy);
 // Independent documents carry distinct nonces, a caller-supplied nonce is ignored, and every script carries the response nonce.
 const spoofed='QUFBQUFBQUFBQUFBQUFBQQ==';const page:{nonce?:string;html:string}[]=[];for(let i=0;i<2;i++){const response=await fetch(`http://127.0.0.1:${port}/oauth/authorize`,{headers:{'x-nonce':spoofed,'content-security-policy':`script-src 'nonce-${spoofed}'`}});page.push({nonce:NONCE_SOURCE.exec(response.headers.get('content-security-policy')??'')?.[1],html:await response.text()});}
 assert.ok(page[0].nonce&&page[1].nonce&&page[0].nonce!==page[1].nonce,'distinct document nonces');
 for(const item of page){assert.ok(!item.html.includes(spoofed),'spoofed nonce absent');const tag=[...item.html.matchAll(/<script\b[^>]*>/g)].map(match=>match[0]);assert.ok(tag.length>0&&tag.every(value=>value.includes(`nonce="${item.nonce}"`)),'every script carries the response nonce');}
 check.push('distinct request nonces on pages; caller nonce ignored; scripts carry the response nonce PASS');assert.match(missing.headers.get('cache-control')??'',/no-store/);
 check.push('security headers on fail-closed MCP, discovery (M2 policy), OAuth pages and 404 (nonce policy) PASS');
 function files(directory: string): string[]{return readdirSync(directory,{withFileTypes:true}).flatMap(item=>item.isDirectory()?files(path.join(directory,item.name)):[path.join(directory,item.name)]);}
 const client=files('.next/static').filter(file=>file.endsWith('.js'));
 for(const file of client){const source=readFileSync(file,'utf8');assert.ok(!/REPORTING_DATABASE_URL|REPORTING_INTROSPECTION_CLIENT_SECRET|REPORTING_ALLOWED_SUBJECTS/.test(source));}
 const server=files('.next/server').filter(file=>file.endsWith('.js'));
 for(const file of server){const source=readFileSync(file,'utf8');assert.ok(!/FROM observability\.error_diagnostic|support\.dashboard_report|Resize worker initialization failed/.test(source));}
 check.push('no reporting secret identifiers in client bundles PASS');check.push('no diagnostic/support SQL or diagnostic test fixtures in production server bundle PASS');
 writeFileSync(path.join(report,'results.json'),JSON.stringify({runId,status:'PASS',check},null,2));console.log(runId,check);
}finally{child.kill();await new Promise(resolve=>{child.once('exit',resolve);setTimeout(resolve,3000);});writeFileSync(path.join(report,'runtime.log'),log);}
