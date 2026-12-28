// Offline smoke tests. Run with Node 18+ from any directory. No accounts or network.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict'), crypto = require('node:crypto');
const root = path.resolve(__dirname,'../apps-script');
const manifest = JSON.parse(fs.readFileSync(path.join(root,'appsscript.json'),'utf8'));
assert.equal(manifest.timeZone, 'Asia/Shanghai');
assert.equal(manifest.dependencies.enabledAdvancedServices[0].version,'v3');
const hash=s=>crypto.createHash('sha256').update(s).digest();
const blob=s=>({getBytes:()=>Buffer.from(s),getDataAsString:()=>s});
const store=()=>{const m={};return {
  getProperty:k=>m[k],setProperty:(k,v)=>{m[k]=v},deleteProperty:k=>{delete m[k]},
  setProperties:o=>Object.assign(m,o)
}};
const p=store(),temp=store(),logs=[];
let content='',created=0,writes=0,shared=false,changed=false,status=200,jobs=[],timeout='',other=false;
const owner={ownedByMe:true,shared:false,trashed:false,permissions:[{role:'owner',type:'user'}]};
const meta=id=>id==='project'?{...owner,id,mimeType:'application/vnd.google-apps.script'}:
  {...owner,id,shared,name:'GarminGlobal-Training.txt',mimeType:'text/plain',version:String(writes+1),
   capabilities:{canEdit:true},sha256Checksum:hash(content).toString('hex')};
const ctx={
  console:{log:v=>logs.push(v)}, LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
  PropertiesService:{getUserProperties:()=>p,getScriptProperties:()=>temp},
  Utilities:{computeDigest:(_,s)=>[...hash(s)],DigestAlgorithm:{},Charset:{},newBlob:blob,sleep(){},
    formatDate:()=> '2030-02-05 10:00:00'},
  DriveApp:{getFilesByName:()=>({hasNext:()=>other||created>0}),
    createFile:(name,s,mime)=>{assert.equal(name,meta('file').name);assert.equal(mime,'text/plain');
      created++;content=s;return {getId:()=>'file'}},
    getFileById:id=>{assert.equal(id,'file');return {getBlob:()=>blob(content)}}},
  Drive:{Files:{get:meta,update:(_,id,b)=>{
    assert.equal(id,'file');writes++;
    if(timeout==='early'){timeout='';writes--;throw Error('timeout')}
    content=b.getDataAsString();if(timeout==='late')throw Error('timeout');
  }}},
  ScriptApp:{getScriptId:()=>'project',getProjectTriggers:()=>jobs,deleteTrigger:j=>jobs=jobs.filter(t=>t!==j),
    newTrigger:f=>({timeBased:()=>({everyMinutes:n=>{assert.equal(n,15);return {create:()=>jobs.push({getHandlerFunction:()=>f})}}})})},
  UrlFetchApp:{fetch:(u,o)=>{
    assert.ok(u.startsWith('https://personal.connectapi.garmin.com/'));
    assert.equal(o.followRedirects,false);
    const api=u.includes('personalapitoken-service');
    const act={activityId:101,startTimeLocal:'2030-02-04 10:00:00',activityType:{typeKey:'running'},
      activityName:'DO_NOT_EXPORT',distance:changed?2000:1000,duration:320,averageHR:130,startLatitude:37};
    const data=u.includes('activitylist-service')?[act,act]:u.includes('usersummary-service')?
      {data:[{calendarDate:'2030-02-04',totalSteps:0}]}:u.includes('hrv-service')?{hrvSummaries:[]}: [];
    return {getResponseCode:()=>!o.headers?401:status,getHeaders:()=>({}),
      getContentText:()=>api?['mock','test','only'].join('.'):JSON.stringify(data)};
  }}
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root,'Code.gs'),'utf8'),ctx);
other=true;assert.throws(()=>ctx.createTarget(),/NAME_EXISTS/);other=false;
assert.equal(ctx.createTarget(),'PRIVATE_TARGET_OK');ctx.createTarget();assert.equal(created,1);
assert.match(ctx.probeCloud(),/GARMIN_REACHABLE/);
assert.throws(()=>ctx.startCloud(),/CONTROLLED_WRITE_REQUIRED/);
assert.throws(()=>ctx.importKeyAndPreview(),/NO_KEY/);
temp.setProperty('GARMIN_KEY','OFFLINE_TEST_ONLY');
assert.equal(ctx.importKeyAndPreview(),'READ_ONLY');assert.equal(temp.getProperty('GARMIN_KEY'),undefined);
assert.equal(writes,0);changed=true;assert.throws(()=>ctx.controlledWrite(),/PREVIEW_REQUIRED/);changed=false;
assert.equal(ctx.controlledWrite(),'VERIFIED');assert.equal(writes,1);
assert.equal(content.split('2030-02-04 10:00:00').length,2);
assert.ok(content.includes('2030-02-04 | 0 | —'));
assert.doesNotMatch(content+logs.join(' '),/DO_NOT_EXPORT|OFFLINE_TEST_ONLY|startLatitude|mock\.test/);
ctx.startCloud();ctx.startCloud();assert.equal(jobs.length,1);
assert.equal(ctx.cloudTick(),'NO_CHANGE');assert.equal(writes,1);
p.setProperty('slot','old');timeout='late';assert.equal(ctx.cloudTick(),'VERIFIED');assert.equal(writes,1);
changed=true;assert.equal(ctx.cloudTick(),'VERIFIED');assert.equal(writes,2);
changed=false;timeout='early';assert.equal(ctx.cloudTick(),'VERIFIED');assert.equal(timeout,'');assert.equal(writes,3);
shared=true;assert.throws(()=>ctx.cloudTick(),/NOT_OWNER_ONLY/);shared=false;
const saved=content;content+='test';assert.throws(()=>ctx.cloudTick(),/EXTERNAL_CHANGE/);content=saved;
for(status of [401,403,500,429])assert.throws(()=>ctx.cloudTick(),/GARMIN_/);
assert.throws(()=>ctx.cloudTick(),/COOLDOWN/);assert.equal(writes,3);
ctx.stopCloud();assert.equal(jobs.length,0);assert.throws(()=>ctx.cloudTick(),/NOT_ACTIVE/);
console.log('PASS: private setup, preview, dedup, refresh, digest, retry, rate limit, trigger lifecycle');
