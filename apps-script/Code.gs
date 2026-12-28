// Standalone, owner-only Apps Script. No deployment or inbound endpoint.
const NAME_='GarminGlobal-Training.txt';
const API_='https://personal.connectapi.garmin.com';
const AUTH_='/personalapitoken-service/personal-api/personal-api-key/token';
const ZONE_='Asia/Shanghai';
const NA_='—';
const PENDING_='GARMIN_SYNC_PENDING';
function targetId_(){
  const id=props_().getProperty('targetId');
  check_(id && /^[A-Za-z0-9_-]+$/.test(id),'NO_TARGET');
  return id;
}
// Explicit one-time setup only. Never adopt or overwrite an unrelated file.
function createTarget(){
  return safe_(()=>{
    meta_(true);
    const p=props_();
    if(!p.getProperty('targetId')){
      check_(!p.getProperty('published') && !p.getProperty('enabled'),'MISSING_BINDING');
      check_(!DriveApp.getFilesByName(NAME_).hasNext(),'NAME_EXISTS');
      const file=DriveApp.createFile(NAME_,PENDING_,'text/plain');
      p.setProperty('targetId',file.getId());
    }
    const m=meta_(false);
    check_(m.sha256Checksum===(p.getProperty('published')||hash_(PENDING_)),'BASELINE_CHANGED');
    data_(m);
    return 'PRIVATE_TARGET_OK';
  });
}
let nextRequest_=0;
function check_(ok,code){if(!ok)throw Error('SYNC_'+code);}
function hash_(text){
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,text,Utilities.Charset.UTF_8)
    .map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
}
function props_(){return PropertiesService.getUserProperties();}
function safe_(fn){
  const lock=LockService.getScriptLock();
  check_(lock.tryLock(1000),'BUSY');
  try{
    const result=fn();
    console.log(result);
    return result;
  }catch(e){
    const code=/^SYNC_[A-Z0-9_]+$/.test(String(e.message))?e.message:'SYNC_SERVICE_ERROR';
    throw Error(code);
  }finally{lock.releaseLock();}
}
function owned_(m,id){
  const p=m.permissions;
  check_(m.id===id && m.ownedByMe===true && m.trashed===false && m.shared===false &&
    !m.driveId && Array.isArray(p) && p.length===1 && p[0].type==='user' && p[0].role==='owner','NOT_OWNER_ONLY');
}
function meta_(project){
  const id=project?ScriptApp.getScriptId():targetId_();
  const m=Drive.Files.get(id,{fields:'id,name,ownedByMe,mimeType,shared,trashed,driveId,permissions(type,role),sha256Checksum,version,capabilities(canEdit)'});
  owned_(m,id);
  if(project)check_(m.mimeType==='application/vnd.google-apps.script','PROJECT_TYPE');
  else check_(m.name===NAME_ && m.mimeType==='text/plain' && m.capabilities.canEdit &&
    m.version && /^[a-f0-9]{64}$/.test(m.sha256Checksum),'DRIVE_TARGET');
  return m;
}
function data_(m){
  const s=DriveApp.getFileById(targetId_()).getBlob().getDataAsString('UTF-8');
  check_(hash_(s)===m.sha256Checksum,'FILE_CHANGED');
  return s;
}
function same_(a,b){return a.sha256Checksum===b.sha256Checksum && String(a.version)===String(b.version);}
function write_(before,text){
  const expected=hash_(text);
  check_(text.startsWith('Garmin Connect 国际区') && !/(Bearer\s|ApiKey\s|password|authorization|position_lat|position_long)/i.test(text),'CONTENT');
  check_(Utilities.newBlob(text).getBytes().length<9000000,'SIZE');
  for(let n=0;n<2;n++){
    const current=meta_(false);
    if(current.sha256Checksum===expected)return expected;
    check_(same_(current,before),'CONFLICT');
    let timeout=false;
    try{
      Drive.Files.update({},targetId_(),Utilities.newBlob(text,'text/plain',NAME_),{fields:'id,sha256Checksum'});
    }catch(e){
      timeout=/timed?\s*out|timeout|超时|deadline exceeded/i.test(String(e.message));
      if(!timeout)throw Error('SYNC_DRIVE_WRITE');
    }
    for(let k=0;k<3;k++){
      if(k || timeout)Utilities.sleep(1000*(k+1));
      const after=meta_(false);
      if(after.sha256Checksum===expected)return expected;
      check_(same_(after,before),'CONFLICT');
    }
    check_(timeout && n===0,'SHA_MISMATCH');
  }
  throw Error('SYNC_UNVERIFIED');
}
function request_(path,auth,query){
  check_(/^\/[a-zA-Z0-9_/-]+$/.test(path),'PATH');
  const qs=Object.keys(query||{}).map(k=>k+'='+encodeURIComponent(query[k])).join('&');
  const post=path===AUTH_;
  for(let attempt=0;attempt<2;attempt++){
    if(nextRequest_>Date.now())Utilities.sleep(nextRequest_-Date.now());
    nextRequest_=Date.now()+1250;
    let res;
    try{
      res=UrlFetchApp.fetch(API_+path+(qs?'?'+qs:''),{method:post?'post':'get',muteHttpExceptions:true,
        followRedirects:false,validateHttpsCertificates:true,
        headers:{Authorization:(post?'ApiKey ':'Bearer ')+auth,Accept:post?'*/*':'application/json'}});
    }catch(e){if(!attempt){Utilities.sleep(3000);continue;}throw Error('SYNC_NETWORK');}
    const code=res.getResponseCode();
    if(code===429){
      const h=res.getHeaders();
      const wait=Number(h['Retry-After']||h['retry-after']||0);
      props_().setProperty('retryAt',String(Date.now()+1000*Math.max(1800,Number.isFinite(wait)?wait:0)));
    }
    if(code>=500&&!attempt){Utilities.sleep(3000);continue;}
    if(code===204&&!post&&!path.startsWith('/activitylist-'))return [];
    check_(code===200,'GARMIN_'+code);
    const value=res.getContentText('UTF-8').trim();
    if(post){check_(/^[\w-]+\.[\w-]+\.[\w-]+$/.test(value),'TOKEN_FORMAT');return value;}
    try{return JSON.parse(value);}catch(e){throw Error('SYNC_JSON');}
  }
}
function token_(p){
  check_(Date.now()>=Number(p.getProperty('retryAt')||0),'COOLDOWN');
  const key=p.getProperty('garminKey');
  check_(key && /^[!-~]{8,4096}$/.test(key),'NO_KEY');
  // The bearer token lives only for this execution.
  return request_(AUTH_,key);
}
function range_(t){
  const now=Utilities.formatDate(t,ZONE_,'yyyy-MM-dd HH:mm:ss');
  const last=now.slice(0,10);
  const first=new Date(Date.parse(last+'T00:00:00Z')-29*86400000).toISOString().slice(0,10);
  const h=Number(now.slice(11,13));
  return {first,last,now,slot:h>=20?last+'PM':h>=8?last+'AM':''};
}
function number_(obj,...keys){
  for(const key of keys){
    const v=key.split('.').reduce((a,b)=>a==null?null:a[b],obj);
    if(typeof v==='number' && Number.isFinite(v) && v>=0 && v<1e10)return Math.round(v*1000)/1000;
  }
  return null;
}
function row_(arr){return arr.map(v=>v==null?NA_:v).join(' | ');}
function list_(token,r){
  const byId=new Map();
  for(let pg=0;pg<20;pg++){
    const list=request_('/activitylist-service/activities/search/activities',token,
      {startDate:r.first,endDate:r.last,start:pg*100,limit:100});
    check_(Array.isArray(list),'LIST_FORMAT');
    let size=byId.size;
    for(const item of list){
      const id=String(item.activityId);
      const local=String(item.startTimeLocal).replace('T',' ').slice(0,19);
      check_(/^[1-9]\d{0,19}$/.test(id) && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(local),'ACTIVITY_FORMAT');
      if(local.slice(0,10)<r.first||local.slice(0,10)>r.last)continue;
      const kind=(item.activityType||{}).typeKey;
      const values=[local,/^[a-z0-9_]{1,60}$/i.test(kind||'')?kind:null];
      for(const field of ['distance','duration','averageHR','maxHR','elevationGain','calories',
          'aerobicTrainingEffect','anaerobicTrainingEffect','activityTrainingLoad','elapsedDuration',
          'movingDuration','averageRunningCadenceInStepsPerMinute','avgStrideLength','avgPower',
          'avgGroundContactTime','avgVerticalOscillation','avgVerticalRatio','vO2MaxValue',
          'hrTimeInZone_1','hrTimeInZone_2','hrTimeInZone_3','hrTimeInZone_4','hrTimeInZone_5']){
        values.push(number_(item,field));
      }
      byId.set(id,{id,values});
    }
    if(list.length<100)return [...byId.values()].sort((x,y)=>y.values[0].localeCompare(x.values[0])||y.id.localeCompare(x.id));
    check_(byId.size>size,'PAGINATION');
  }
  throw Error('SYNC_PAGE_LIMIT');
}
function health_(token,r){
  const q={startDate:r.first,endDate:r.last}, days={}, sources=[
    ['/usersummary-service/v2/dailysummaries','data',q,0,['movement.steps.value|totalSteps','heartRate.restingValue|restingHeartRate','stress.avgLevel|stress.avgValue|averageStressLevel']],
    ['/sleep-service/sleep/dailySleepSummariesByDate','',q,3,['sleepTimeSeconds|dailySleepDTO.sleepTimeSeconds','sleepScores.overall.value|sleepScore|overallSleepScore']],
    ['/hrv-service/hrv/daily/'+r.first+'/'+r.last,'hrvSummaries',{},5,['lastNightAvg','weeklyAvg']],
    ['/wellness-service/wellness/bodyBattery/reports/daily','',q,7,['charged','drained']]
  ];
  for(const [path,key,params,offset,fields] of sources){
    let list=request_(path,token,params);
    if(key&&!Array.isArray(list))list=list[key];
    check_(Array.isArray(list),'HEALTH_FORMAT');
    const seen=new Set();
    for(const item of list){
      const day=item.calendarDate||item.date;
      check_(/^\d{4}-\d\d-\d\d$/.test(day||''),'BAD_DATE');
      if(day<r.first||day>r.last)continue;
      check_(!seen.has(day),'DUPLICATE_DAY');seen.add(day);
      const out=days[day]||(days[day]=Array(22).fill(null));
      fields.forEach((f,i)=>out[offset+i]=number_(item,...f.split('|')));
      if(offset===0){
        ['heartRate.minValue','heartRate.maxValue','stress.maxLevel','bodyBattery.minValue',
         'bodyBattery.maxValue','bodyBattery.latestValue'].forEach((f,i)=>out[9+i]=number_(item,f));
      }else if(offset===3){
        ['deepSleepSeconds','lightSleepSeconds','remSleepSeconds','awakeSleepSeconds','napTimeSeconds','avgHeartRate']
          .forEach((f,i)=>out[15+i]=number_(item,f));
      }else if(offset===5)out[21]=number_(item,'lastNight5MinHigh');
    }
  }
  return Object.keys(days).sort().reverse().filter(d=>days[d].some(v=>v!=null)).map(d=>[d,...days[d]]);
}
function compose_(r,acts,health,old){
  check_(acts.length||health.length,'NO_DATA');
  const oldRows=old.split(/\r?\n/).filter(s=>/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d \| /.test(s)&&s.slice(0,10)>=r.first);
  const oldDays=old.split(/\r?\n/).filter(s=>/^\d{4}-\d\d-\d\d \| (?:\d|—)/.test(s)&&s.slice(0,10)>=r.first);
  check_(!oldRows.length||acts.length,'ACTIVITIES_EMPTY');
  check_(!oldDays.length||health.length,'HEALTH_EMPTY');
  const main=['Garmin Connect 国际区 | 训练和健康摘要','同步时间 '+r.now+'（北京时间）',
    '覆盖日期 '+r.first+' 至 '+r.last+'，共 '+acts.length+' 条训练，'+health.length+' 天有健康指标。',
    '来源为 Garmin Personal API。活动采用当地时间，健康按佳明日历。— 表示缺失，今天的数据可能不完整。',
    '','训练记录','当地开始时间 | 运动类型 | 距离(m) | API 计时(s) | 平均心率(bpm) | 最高心率(bpm) | 爬升(m) | 热量(kcal) | 有氧效果 | 无氧效果 | 训练负荷 | 总经过(s) | 移动(s) | 步频(步/分) | 步幅(cm) | 功率(W) | 触地(ms) | 垂直振幅(cm) | 垂直比(%) | VO₂max(ml/kg/min) | Z1(s) | Z2(s) | Z3(s) | Z4(s) | Z5(s) | 活动ID',
    ...acts.map(a=>row_([...a.values,a.id])),'','每日健康',
    '日期 | 步数 | 静息心率(bpm) | 平均压力 | 睡眠(s) | 睡眠评分 | 夜间HRV(ms) | 周均HRV(ms) | 身体电量增加 | 身体电量消耗 | 最低心率(bpm) | 最高心率(bpm) | 最高压力 | 最低电量 | 最高电量 | 最新电量 | 深睡(s) | 浅睡(s) | REM(s) | 清醒(s) | 小睡(s) | 睡眠心率(bpm) | 最高5分钟HRV(ms)',
    ...health.map(row_)];
  return main.join('\n')+'\n';
}

function sync_(mode){
  const p=props_(),r=range_(new Date());
  if(mode==='auto')check_(p.getProperty('enabled')==='yes','NOT_ACTIVE');
  meta_(true);
  const before=meta_(false);
  const token=token_(p);
  const activities=list_(token,r);
  const sig=hash_(JSON.stringify([r.first,r.last,activities]));
  const ref=p.getProperty('published')||hash_(PENDING_);
  check_(before.sha256Checksum===ref,'EXTERNAL_CHANGE');
  const refresh=r.slot && p.getProperty('slot')!==r.slot;
  if(mode==='auto' && !refresh && sig===p.getProperty('signature'))return 'NO_CHANGE';
  const old=data_(before);
  const health=health_(token,r);
  const text=compose_(r,activities,health,old);
  if(mode==='preview'){
    check_(!p.getProperty('enabled'),'STOP_FIRST');
    p.setProperty('preview',JSON.stringify({sha:ref,sig,at:Date.now()}));
    return 'READ_ONLY';
  }
  if(mode==='first'){
    check_(!p.getProperty('enabled'),'STOP_FIRST');
    const preview=JSON.parse(p.getProperty('preview')||'{}');
    check_(preview.sha===ref && preview.sig===sig && Date.now()-preview.at<1800000,'PREVIEW_REQUIRED');
  }else check_(p.getProperty('published') && p.getProperty('enabled')==='yes','NOT_ACTIVE');
  const digest=write_(before,text);
  p.setProperties({published:digest,signature:sig,slot:r.slot||'',updated:r.now});
  p.deleteProperty('preview');
  return 'VERIFIED';
}
// No key is needed here. Verify the Drive service, project visibility and Garmin reachability.
function probeCloud(){
  return safe_(()=>{
    meta_(true);
    const target=meta_(false);
    const res=UrlFetchApp.fetch(API_+AUTH_,{method:'post',muteHttpExceptions:true,followRedirects:false});
    check_([400,401].includes(res.getResponseCode()),'PROBE_'+res.getResponseCode());
    check_(target.sha256Checksum===(props_().getProperty('published')||hash_(PENDING_)),'BASELINE_CHANGED');
    data_(target);
    return 'PRIVATE_DRIVE_OK GARMIN_REACHABLE '+res.getResponseCode();
  });
}
function importKeyAndPreview(){
  return safe_(()=>{
    check_(!props_().getProperty('enabled'),'STOP_FIRST');
    const temp=PropertiesService.getScriptProperties();
    const k=temp.getProperty('GARMIN_KEY');
    if(k){
      try{
        meta_(true);
        check_(/^[!-~]{8,4096}$/.test(k.trim()),'KEY_FORMAT');
        props_().setProperty('garminKey',k.trim());
      }finally{temp.deleteProperty('GARMIN_KEY');}
    }
    return sync_('preview');
  });
}
function controlledWrite(){return safe_(()=>sync_('first'));}
function startCloud(){
  return safe_(()=>{
    meta_(true);
    const p=props_();
    check_(!p.getProperty('preview'),'PREVIEW_PENDING');
    check_(p.getProperty('published')===meta_(false).sha256Checksum && !!p.getProperty('signature'),'CONTROLLED_WRITE_REQUIRED');
    const jobs=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='cloudTick');
    check_(jobs.length<=1,'DUPLICATE_TRIGGER');
    if(!jobs.length)ScriptApp.newTrigger('cloudTick').timeBased().everyMinutes(15).create();
    p.setProperty('enabled','yes');
    return 'ACTIVE_15_MIN';
  });
}
function cloudTick(){return safe_(()=>sync_('auto'));}
function stopCloud(){
  return safe_(()=>{
    props_().deleteProperty('enabled');
    for(const job of ScriptApp.getProjectTriggers())if(job.getHandlerFunction()==='cloudTick')ScriptApp.deleteTrigger(job);
    return 'STOPPED';
  });
}
