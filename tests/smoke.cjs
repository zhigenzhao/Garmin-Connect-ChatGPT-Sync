// Offline integration tests. Run with Node 18+ from any directory. No accounts or network.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict'), crypto = require('node:crypto');
const root = path.resolve(__dirname, '../apps-script');
const source = fs.readFileSync(path.join(root, 'Code.gs'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'appsscript.json'), 'utf8'));
assert.equal(manifest.timeZone, 'Asia/Shanghai');
assert.equal(manifest.dependencies.enabledAdvancedServices[0].version, 'v3');
assert.deepEqual(manifest.oauthScopes,[
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/script.external_request',
  'https://www.googleapis.com/auth/script.scriptapp'
]);
assert.doesNotMatch(source,/\bDriveApp\s*\./);
const hash = s => crypto.createHash('sha256').update(s).digest();
const blob = s => ({getBytes:()=>Buffer.from(s),getDataAsString:()=>s});
function store(){
  const m = Object.create(null);
  return {
    getProperty:k=>m[k] ?? null,
    setProperty:(k,v)=>{m[k]=v;},
    deleteProperty:k=>{delete m[k];},
    setProperties:o=>Object.assign(m,o)
  };
}
const regions = [
  {code:'CN', label:'中国区', host:'personal.connectapi.garmin.cn', name:'GarminCN-Training.txt',
   setup:'createChinaTarget', temp:'GARMIN_CN_KEY', key:'garminCnKey'},
  {code:'GLOBAL', label:'国际区', host:'personal.connectapi.garmin.com', name:'GarminGlobal-Training.txt',
   setup:'createGlobalTarget', temp:'GARMIN_KEY', key:'garminKey'}
];
const day = '2030-02-04', start = '2030-01-07', end = '2030-02-05';
const auth = '/personalapitoken-service/personal-api/personal-api-key/token';
const activities = '/activitylist-service/activities/search/activities';
const daily = '/usersummary-service/v2/dailysummaries';
const sleep = '/sleep-service/sleep/dailySleepSummariesByDate';
const hrv = '/hrv-service/hrv/daily/'+start+'/'+end;
const weight='/weight-service/weight/range/'+start+'/'+end;
const vo2='/metrics-service/metrics/maxmet/daily/'+start+'/'+end;
const zones='/biometric-service/heartRateZones/v2';
const detail='/activity-service/activity/101';
const battery = '/wellness-service/wellness/bodyBattery/reports/daily';

// Synthetic records exercise both response formats in each region.
function response(route, state){
  const act = {activityId:101,startTimeLocal:day+'T10:00:00',activityType:{typeKey:'running'},
    activityName:'DO_NOT_EXPORT',startLatitude:37,ownerDisplayName:'DO_NOT_EXPORT',
    distance:state.changed?2000:1000,duration:320,elapsedDuration:381,movingDuration:303,
    averageHR:130,maxHR:152,elevationGain:0,calories:100,aerobicTrainingEffect:2.1,
    anaerobicTrainingEffect:0,activityTrainingLoad:38,averageRunningCadenceInStepsPerMinute:170,
    avgStrideLength:90,avgPower:260,avgGroundContactTime:240,avgVerticalOscillation:8,
    avgVerticalRatio:9,vO2MaxValue:48,hrTimeInZone_1:12,hrTimeInZone_2:47};
  const old = {calendarDate:day,totalSteps:0,restingHeartRate:55,averageStressLevel:22};
  const current = {calendarDate:day,movement:{steps:{value:0}},heartRate:{restingValue:55},stress:{avgLevel:22}};
  const rest = {calendarDate:day,sleepTimeSeconds:28800,deepSleepSeconds:5000,
    lightSleepSeconds:18000,remSleepSeconds:5800,awakeSleepSeconds:400,avgHeartRate:58};
  const variability = [{calendarDate:day,lastNightAvg:66,weeklyAvg:62,lastNight5MinHigh:79}];
  const energy = [{date:day,charged:55,drained:45}];
  switch(route){
    case activities:
      return state.noActivities ? [] : [act,act,{...act,activityId:102,startTimeLocal:'2030-01-06 23:59:59'}];
    case daily: return state.legacy ? [old] : {data:[current]};
    case sleep: return state.legacy ? {data:[{dailySleepDTO:{...rest,sleepScore:88}}]} :
      [{...rest,sleepScores:{overall:{value:88}}}];
    case hrv: return state.legacy ? variability : {hrvSummaries:variability};
    case weight:return {dailyWeightSummaries:[{summaryDate:day,latestWeight:{weight:state.legacy?72000:72,bodyFat:18}}]};
    case vo2:return [{generic:{calendarDate:day,vo2MaxValue:49}}];
    case zones:return [{sport:'RUNNING',zone1Floor:110,zone2Floor:130,zone3Floor:150,zone4Floor:160,zone5Floor:175,maxHeartRateUsed:190}];
    case detail:return {activityId:101,splitSummaries:[{distance:1000,duration:320,averageHR:130,startLatitude:37}]};
    case battery: return state.legacy ? {data:energy} : energy;
    default: throw Error('Unexpected path '+route);
  }
}

function sandbox(cfg){
  const p=store(), temp=store(), logs=[], calls=[], driveCalls=[], id='file-'+cfg.code;
  const project='test-project-'+cfg.code, googleToken='GOOGLE_OFFLINE_TOKEN';
  const key='OFFLINE_TEST_ONLY_'+cfg.code, token=['mock','test',cfg.code].join('.');
  const state = {content:'',created:0,writes:0,attempts:0,shared:false,changed:false,legacy:false,
    status:200,hrvStatus:200,jobs:[],timeout:'',other:false,time:'10:00:00',noActivities:false,
    marker:null,appAuthorized:true,mediaStatus:200,mediaOverride:null,incompleteSearch:false};
  const owner={ownedByMe:true,shared:false,trashed:false,permissions:[{role:'owner',type:'user'}]};
  const meta = fileId=>{
    assert.equal(fileId,id,'Only the script-created output may be inspected');
    assert.equal(state.created,1);
    return {...owner,id,shared:state.shared,name:cfg.name,mimeType:'text/plain',version:String(state.writes+1),
      isAppAuthorized:state.appAuthorized,appProperties:state.marker,
      capabilities:{canEdit:true,canDownload:true},sha256Checksum:hash(state.content).toString('hex')};
  };
  const ctx = {
    console:{log:v=>logs.push(v)}, LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
    PropertiesService:{getUserProperties:()=>p,getScriptProperties:()=>temp},
    Utilities:{computeDigest:(_,s)=>[...hash(s)],DigestAlgorithm:{},Charset:{},newBlob:blob,sleep(){},
      formatDate:(_,zone)=>{assert.equal(zone,'Asia/Shanghai');return end+' '+state.time;}},
    Drive:{Files:{
      list:opts=>{
        assert.match(opts.q,/^trashed = false and /);
        assert.ok(opts.q.includes(cfg.name));
        assert.ok(opts.q.includes(project));
        assert.equal(opts.spaces,'drive');
        assert.equal(opts.pageSize,1);
        return {files:state.other||state.created>0?[{id:'candidate'}]:[],incompleteSearch:state.incompleteSearch};
      },
      create:(meta,b,opts)=>{
        assert.equal(meta.name,cfg.name);assert.equal(meta.mimeType,'text/plain');
        assert.equal(meta.appProperties.garminSyncProject,project);
        assert.equal(meta.appProperties.garminSyncRegion,cfg.code);
        assert.equal(opts.fields,'id');
        assert.equal(state.created,0);
        state.created++;state.content=b.getDataAsString();state.marker={...meta.appProperties};
        return {id};
      },
      get:meta,update:(_,fileId,b)=>{
        assert.equal(fileId,id);state.attempts++;
        if(state.timeout==='early'){state.timeout='';throw Error('timeout');}
        state.content=b.getDataAsString();state.writes++;
        if(state.timeout==='late')throw Error('timeout');
      }
    }},
    ScriptApp:{
      getScriptId:()=>project,getOAuthToken:()=>googleToken,getProjectTriggers:()=>state.jobs,
      deleteTrigger:j=>{state.jobs=state.jobs.filter(t=>t!==j);},
      newTrigger:f=>({timeBased:()=>({everyMinutes:n=>{
        assert.equal(n,15);assert.equal(f,'cloudTick');
        return {create:()=>state.jobs.push({getHandlerFunction:()=>f})};
      }})})
    },
    UrlFetchApp:{fetch:(url,opts)=>{
      // Record even a failed attempt before request_() can catch an assertion.
      const u=new URL(url), route=u.pathname;
      if(u.origin==='https://www.googleapis.com'){
        driveCalls.push({url,opts});
        assert.equal(url,'https://www.googleapis.com/drive/v3/files/'+id+'?alt=media');
        assert.equal(opts.headers.Authorization,'Bearer '+googleToken);
        assert.equal(opts.method,'get');
        assert.equal(opts.followRedirects,false);
        assert.equal(opts.validateHttpsCertificates,true);
        return {getResponseCode:()=>state.mediaStatus,getContentText:()=>state.mediaOverride??state.content};
      }
      calls.push({origin:u.origin,route,opts});
      const probe=!opts.headers;
      if(![auth,hrv,weight,vo2,zones,detail].includes(route)){
        assert.equal(u.searchParams.get('startDate'),start);
        assert.equal(u.searchParams.get('endDate'),end);
      }
      const code=probe?401:route===hrv?state.hrvStatus:state.status;
      return {getResponseCode:()=>code,getHeaders:()=>({}),
        getContentText:()=>route===auth?token:JSON.stringify(response(route,state))};
    }}
  };
  vm.createContext(ctx);
  vm.runInContext(source,ctx);
  function checkTraffic(){
    for(const {origin,route,opts} of calls){
      assert.equal(origin,'https://'+cfg.host);
      assert.equal(opts.followRedirects,false);
      assert.equal(opts.validateHttpsCertificates,true);
      assert.equal(opts.method,route===auth?'post':'get');
      if(!opts.headers)assert.equal(route,auth);
      else assert.equal(opts.headers.Authorization,route===auth?'ApiKey '+key:'Bearer '+token);
    }
    assert.doesNotMatch(state.content+logs.join(' '),/DO_NOT_EXPORT|OFFLINE_TEST_ONLY|GOOGLE_OFFLINE_TOKEN|startLatitude|mock\.test/);
  }
  return {ctx,state,p,temp,calls,driveCalls,key,checkTraffic};
}

function exercise(cfg,other){
  const {ctx,state,p,temp,calls,key,checkTraffic}=sandbox(cfg);
  const setup=()=>ctx[cfg.setup]();
  state.other=true;assert.throws(setup,/NAME_EXISTS/);state.other=false;
  state.incompleteSearch=true;assert.throws(setup,/NAME_EXISTS/);state.incompleteSearch=false;
  assert.equal(setup(),'PRIVATE_TARGET_OK');setup();assert.equal(state.created,1);
  assert.throws(()=>ctx[other.setup](),/REGION_LOCKED/);
  assert.equal(p.getProperty('region'),cfg.code);
  assert.equal(calls.length,0);
  assert.match(ctx.probeCloud(),/GARMIN_REACHABLE/);
  assert.equal(calls.length,1);
  assert.throws(()=>ctx.startCloud(),/CONTROLLED_WRITE_REQUIRED/);
  assert.throws(()=>ctx.importKeyAndPreview(),/NO_KEY/);
  temp.setProperty(other.temp,'WRONG_REGION');
  assert.throws(()=>ctx.importKeyAndPreview(),/KEY_REGION/);
  assert.equal(temp.getProperty(other.temp),null);
  assert.equal(calls.length,1);
  temp.setProperty(cfg.temp,key);
  assert.equal(ctx.importKeyAndPreview(),'READ_ONLY');
  assert.equal(temp.getProperty(cfg.temp),null);
  assert.equal(p.getProperty(cfg.key),key);
  assert.equal(p.getProperty(other.key),null);
  assert.equal(state.writes,0);
  state.changed=true;assert.throws(()=>ctx.controlledWrite(),/PREVIEW_REQUIRED/);state.changed=false;
  assert.equal(ctx.controlledWrite(),'VERIFIED');assert.equal(state.writes,1);
  const summary=state.content;
  assert.ok(summary.startsWith('Garmin Connect '+cfg.label+' | '));
  assert.ok(summary.includes(start+' 至 '+end));
  assert.equal(summary.split(day+' 10:00:00').length,2);
  assert.ok(!summary.includes('2030-01-06'));
  assert.ok(summary.includes(day+' 10:00:00 | running | 1000 | 320 | 130 | 152 | 0 | 100 | 2.1 | 0 | 38 | 381 | 303 | 170 | 90 | 260 | 240 | 8 | 9 | 48 | 12 | 47 | — | — | — | 101'));
  assert.ok(summary.includes(day+' | 0 | 55 | 22 | 28800 | 88 | 66 | 62 | 55 | 45 |'));
  assert.ok(summary.includes(' | 5000 | 18000 | 5800 | 400 | — | 58 | 79'));
  assert.match(summary,/体重\(kg\)/);
  assert.match(summary,/ \| 72 \| 18 \| 49/);
  assert.match(summary,/RUNNING \| — \| — \| 110 \| 130/);
  assert.match(summary,/SPLIT \| 101 \| [a-f0-9]{64} \| 1 \| 1000 \| 320/);
  assert.equal(ctx.weightKg_(72000),72);
  assert.equal(ctx.weightKg_(72),72);
  assert.equal(ctx.weightKg_(1234),null);
  checkTraffic();
  assert.equal(ctx.startCloud(),'ACTIVE_15_MIN');ctx.startCloud();assert.equal(state.jobs.length,1);
  const n=calls.length;
  assert.equal(ctx.cloudTick(),'NO_CHANGE');assert.equal(state.writes,1);
  assert.deepEqual(calls.slice(n).map(c=>c.route),[auth,activities]);

  // Both formats map to the same text. Refresh health again in the evening.
  state.legacy=true;p.setProperty('slot','old');
  assert.equal(ctx.cloudTick(),'VERIFIED');assert.equal(state.content,summary);
  assert.equal(state.writes,1);
  state.time='20:01:00';state.timeout='late';
  assert.equal(ctx.cloudTick(),'VERIFIED');assert.equal(state.writes,2);assert.equal(state.attempts,2);
  assert.equal(ctx.cloudTick(),'NO_CHANGE');
  state.timeout='early';state.changed=true;
  assert.equal(ctx.cloudTick(),'VERIFIED');assert.equal(state.timeout,'');
  assert.equal(state.writes,3);assert.equal(state.attempts,4);
  const saved=state.content;
  state.shared=true;assert.throws(()=>ctx.cloudTick(),/NOT_OWNER_ONLY/);state.shared=false;
  state.content+='test';assert.throws(()=>ctx.cloudTick(),/EXTERNAL_CHANGE/);state.content=saved;
  state.noActivities=true;assert.throws(()=>ctx.cloudTick(),/ACTIVITIES_EMPTY/);state.noActivities=false;
  state.changed=false;state.hrvStatus=404;assert.throws(()=>ctx.cloudTick(),/HEALTH_UNAVAILABLE/);
  state.hrvStatus=200;
  for(state.status of [401,403,500,429])assert.throws(()=>ctx.cloudTick(),/GARMIN_/);
  assert.throws(()=>ctx.cloudTick(),/COOLDOWN/);
  assert.equal(state.writes,3);assert.equal(state.content,saved);
  ctx.stopCloud();assert.equal(state.jobs.length,0);assert.throws(()=>ctx.cloudTick(),/NOT_ACTIVE/);
  checkTraffic();
  return summary.replace(cfg.label,'REGION');
}

function missingOnFirstRun(cfg){
  const {ctx,state,temp,key,checkTraffic}=sandbox(cfg);
  ctx[cfg.setup]();
  temp.setProperty(cfg.temp,key);
  state.hrvStatus=404;
  assert.equal(ctx.importKeyAndPreview(),'READ_ONLY');
  assert.equal(ctx.controlledWrite(),'VERIFIED');
  assert.match(state.content,/未能访问.*HRV/);
  assert.ok(state.content.includes(day+' | 0 | 55 | 22 | 28800 | 88 | — | — | 55 | 45 |'));
  checkTraffic();
}

const [cn,globalConfig]=regions;
function testDatesAndKeys(cfg){
  const {ctx,state,temp,key,p}=sandbox(cfg);
  const date=ctx.calendarDay_;
  for(const label of [day,day+'T23:55:00.000-04:00',day+' 00:00:00','2030/2/4',
      [2030,2,4],{year:2030,monthValue:2,dayOfMonth:4}]){
    assert.equal(date({calendarDate:label},0),day);
  }
  assert.equal(date({dailySleepDTO:{date:day}},3),day);
  for(const label of [null,{},'2030-02-30','2030-13-12','not-a-day',1234]){
    assert.equal(date({date:label},7),null);
  }
  ctx[cfg.setup]();
  state.status=401;
  temp.setProperty(cfg.temp,key);
  assert.throws(()=>ctx.importKeyAndPreview(),/GARMIN_401/);
  assert.equal(p.getProperty(cfg.key),null);
  state.status=200;state.hrvStatus=403;
  temp.setProperty(cfg.temp,key);
  assert.throws(()=>ctx.importKeyAndPreview(),/GARMIN_403/);
  assert.equal(p.getProperty(cfg.key),key);
  assert.equal(state.writes,0);
  state.hrvStatus=200;
  const original=ctx.request_;
  ctx.request_=(route,...args)=>{
    const v=original(route,...args);
    if(route===daily){
      v.data[0].movement.steps=123;
      v.data.unshift(null,{calendarDate:'2030-02-30',totalSteps:88888},{});
    }
    if(route===sleep)v[0].calendarDate=day+'T00:00:00+08:00';
    return v;
  };
  assert.equal(ctx.importKeyAndPreview(),'READ_ONLY');
  assert.equal(ctx.controlledWrite(),'VERIFIED');
  assert.match(state.content,/已跳过日期/);
  assert.ok(!state.content.includes('88888'));
  assert.ok(state.content.includes(day+' | 123 | 55 | 22 | 28800'));
  state.hrvStatus=403;
  temp.setProperty(cfg.temp,key+'_REPLACEMENT');
  assert.throws(()=>ctx.importKeyAndPreview(),/GARMIN_403/);
  assert.equal(p.getProperty(cfg.key),key);
  state.hrvStatus=200;
  ctx.request_=(route,...args)=>route===daily?{data:[{}]}:original(route,...args);
  assert.throws(()=>ctx.importKeyAndPreview(),/HEALTH_UNAVAILABLE/);
  assert.equal(state.writes,1);
}
for(const cfg of regions)testDatesAndKeys(cfg);
// The scope cannot read an arbitrary existing file. The only accepted target is
// a file created by this project, still app-authorized, owner-only and intact.
for(const cfg of regions){
  const {ctx,state,p,calls,driveCalls}=sandbox(cfg);
  p.setProperties({region:cfg.code,targetId:'unrelated-private-file'});
  assert.throws(()=>ctx.probeCloud(),/SYNC_SERVICE_ERROR/);
  assert.equal(calls.length+driveCalls.length,0);
  p.deleteProperty('region');p.deleteProperty('targetId');
  assert.equal(ctx[cfg.setup](),'PRIVATE_TARGET_OK');
  const marker=state.marker, reads=driveCalls.length;
  state.marker=null;
  assert.throws(()=>ctx.probeCloud(),/DRIVE_BINDING/);
  state.marker={...marker,garminSyncProject:'another-project'};
  assert.throws(()=>ctx.probeCloud(),/DRIVE_BINDING/);
  state.marker={...marker,garminSyncRegion:'wrong-region'};
  assert.throws(()=>ctx.probeCloud(),/DRIVE_BINDING/);
  state.marker=marker;state.appAuthorized=false;
  assert.throws(()=>ctx.probeCloud(),/DRIVE_BINDING/);
  state.appAuthorized=true;state.shared=true;
  assert.throws(()=>ctx.probeCloud(),/NOT_OWNER_ONLY/);
  assert.equal(driveCalls.length,reads);
  assert.equal(calls.length,0);
  state.shared=false;state.mediaStatus=403;
  assert.throws(()=>ctx[cfg.setup](),/DRIVE_READ/);
  state.mediaStatus=200;state.mediaOverride='external modification';
  assert.throws(()=>ctx[cfg.setup](),/FILE_CHANGED/);
  state.mediaOverride=null;
  assert.equal(ctx[cfg.setup](),'PRIVATE_TARGET_OK');
  assert.equal(state.created,1);assert.equal(state.writes,0);
  assert.equal(typeof ctx.bindChinaPlaceholder,'undefined');
}
assert.equal(exercise(cn,globalConfig),exercise(globalConfig,cn));
for(const cfg of regions)missingOnFirstRun(cfg);
// Older unmarked installations cannot be silently adopted.
const v1=sandbox(globalConfig);
assert.equal(v1.ctx.createTarget(),'PRIVATE_TARGET_OK');
v1.p.deleteProperty('region');
assert.throws(()=>v1.ctx.probeCloud(),/NO_TARGET/);
console.log('PASS: CN + Global, file-scoped Drive API, region isolation, denied adoption, privacy, data parity, retries, rate limits, triggers');
