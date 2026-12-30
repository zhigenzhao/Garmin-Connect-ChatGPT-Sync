// Standalone, owner-only Apps Script. No deployment or inbound endpoint.
// The manifest grants drive.file only. Never use DriveApp or request whole-Drive access.
// Keep the Apps Script project private; the scope cannot inspect its sharing settings.
// One region per standalone project. Endpoints are never supplied by users or responses.
const REGIONS_=Object.freeze({
  CN:Object.freeze({code:'CN',label:'中国区',name:'GarminCN-Training.txt',
    api:'https://personal.connectapi.garmin.cn',temp:'GARMIN_CN_KEY',key:'garminCnKey'}),
  GLOBAL:Object.freeze({code:'GLOBAL',label:'国际区',name:'GarminGlobal-Training.txt',
    api:'https://personal.connectapi.garmin.com',temp:'GARMIN_KEY',key:'garminKey'})
});
function region_(){
  const p=props_(),code=p.getProperty('region');
  if(code==='CN'||code==='GLOBAL')return REGIONS_[code];
  throw Error('SYNC_NO_TARGET');
}
const AUTH_='/personalapitoken-service/personal-api/personal-api-key/token';
const ZONE_='Asia/Shanghai';
const NA_='—';
const SUMMARY_SCHEMA_=2;
const PENDING_='GARMIN_SYNC_PENDING';
function baseline_(){
  const p=props_();
  return p.getProperty('published')||p.getProperty('initialSha')||hash_(PENDING_);
}
function targetId_(){
  const id=props_().getProperty('targetId');
  check_(id && /^[A-Za-z0-9_-]+$/.test(id),'NO_TARGET');
  return id;
}
// Explicit one-time setup only. Never adopt or overwrite an unrelated file.
function createChinaTarget(){return createTarget_('CN');}
function createGlobalTarget(){return createTarget_('GLOBAL');}
// Older instructions call createTarget for Global.
function createTarget(){return createGlobalTarget();}
function projectId_(){
  const id=ScriptApp.getScriptId();
  check_(typeof id==='string' && /^[A-Za-z0-9_-]+$/.test(id),'PROJECT_ID');
  return id;
}
function createTarget_(code){
  return safe_(()=>{
    const p=props_(),cfg=REGIONS_[code],project=projectId_();
    if(p.getProperty('region')||p.getProperty('targetId')){
      check_(region_().code===code,'REGION_LOCKED');
    }
    if(!p.getProperty('targetId')){
      check_(!p.getProperty('published') && !p.getProperty('enabled') &&
        !p.getProperty('garminKey') && !p.getProperty('garminCnKey'),'MISSING_BINDING');
      // drive.file can only list files authorized for this app. Users must separately
      // check their Drive for conflicting files. Never adopt a same-name file.
      const existing=Drive.Files.list({
        q:"trashed = false and (name = '"+cfg.name+"' or appProperties has { key='garminSyncProject' and value='"+project+"' })",
        fields:'nextPageToken,incompleteSearch,files(id)',pageSize:1,spaces:'drive'
      });
      check_(existing.incompleteSearch!==true && Array.isArray(existing.files) &&
        !existing.files.length && !existing.nextPageToken,'NAME_EXISTS');
      const file=Drive.Files.create({
        name:cfg.name,mimeType:'text/plain',
        appProperties:{garminSyncProject:project,garminSyncRegion:code}
      },Utilities.newBlob(PENDING_,'text/plain',cfg.name),{fields:'id'});
      check_(file && typeof file.id==='string' && /^[A-Za-z0-9_-]+$/.test(file.id),'DRIVE_TARGET');
      p.setProperties({region:code,targetId:file.id});
    }
    const m=meta_();
    check_(m.sha256Checksum===baseline_(),'BASELINE_CHANGED');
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
function meta_(){
  const id=targetId_(),cfg=region_();
  const m=Drive.Files.get(id,{fields:'id,name,ownedByMe,mimeType,shared,trashed,driveId,permissions(type,role),sha256Checksum,version,capabilities(canEdit,canDownload),appProperties,isAppAuthorized'});
  owned_(m,id);
  // Refuse pre-existing/migrated files or a target belonging to another script.
  check_(m.isAppAuthorized===true && m.appProperties?.garminSyncProject===projectId_() &&
    m.appProperties?.garminSyncRegion===cfg.code,'DRIVE_BINDING');
  check_(m.name===cfg.name && m.mimeType==='text/plain' && m.capabilities?.canEdit===true &&
    m.capabilities?.canDownload===true && m.version && /^[a-f0-9]{64}$/.test(m.sha256Checksum),'DRIVE_TARGET');
  return m;
}
function data_(m){
  check_(m.id===targetId_(),'DRIVE_BINDING');
  // Advanced Drive service does not reliably return media blobs. Use Google's
  // documented alt=media endpoint with the same file-scoped OAuth token.
  const response=UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(m.id)+'?alt=media',{
    method:'get',muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true,
    headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()}
  });
  check_(response.getResponseCode()===200,'DRIVE_READ');
  const s=response.getContentText('UTF-8');
  check_(hash_(s)===m.sha256Checksum,'FILE_CHANGED');
  return s;
}
function same_(a,b){return a.sha256Checksum===b.sha256Checksum && String(a.version)===String(b.version);}
function write_(before,text){
  const expected=hash_(text),cfg=region_();
  check_(text.startsWith('Garmin Connect '+cfg.label+' | ') && !/(Bearer\s|ApiKey\s|password|authorization|position_lat|position_long)/i.test(text),'CONTENT');
  check_(Utilities.newBlob(text).getBytes().length<9000000,'SIZE');
  for(let n=0;n<2;n++){
    const current=meta_();
    if(current.sha256Checksum===expected)return expected;
    check_(same_(current,before),'CONFLICT');
    let timeout=false;
    try{
      Drive.Files.update({},targetId_(),Utilities.newBlob(text,'text/plain',cfg.name),{fields:'id,sha256Checksum'});
    }catch(e){
      timeout=/timed?\s*out|timeout|超时|deadline exceeded/i.test(String(e.message));
      if(!timeout)throw Error('SYNC_DRIVE_WRITE');
    }
    for(let k=0;k<3;k++){
      if(k || timeout)Utilities.sleep(1000*(k+1));
      const after=meta_();
      if(after.sha256Checksum===expected)return expected;
      check_(same_(after,before),'CONFLICT');
    }
    check_(timeout && n===0,'SHA_MISMATCH');
  }
  throw Error('SYNC_UNVERIFIED');
}
function request_(path,auth,query,optional=false){
  check_(/^\/[a-zA-Z0-9_/-]+$/.test(path),'PATH');
  const qs=Object.keys(query||{}).map(k=>k+'='+encodeURIComponent(query[k])).join('&');
  const post=path===AUTH_,api=region_().api;
  for(let attempt=0;attempt<2;attempt++){
    if(nextRequest_>Date.now())Utilities.sleep(nextRequest_-Date.now());
    nextRequest_=Date.now()+1250;
    let res;
    try{
      res=UrlFetchApp.fetch(api+path+(qs?'?'+qs:''),{method:post?'post':'get',muteHttpExceptions:true,
        followRedirects:false,validateHttpsCertificates:true,
        headers:{Authorization:(post?'ApiKey ':'Bearer ')+auth,Accept:post?'*/*':'application/json'}});
    }catch(e){if(!attempt){Utilities.sleep(3000);continue;}throw Error('SYNC_NETWORK');}
    const code=res.getResponseCode();
    if(code===429){
      const h=res.getHeaders();
      const wait=Number(h['Retry-After']||h['retry-after']||0);
      props_().setProperty('retryAt',String(Date.now()+1000*Math.max(1800,Number.isFinite(wait)?wait:0)));
    }
    if(optional && !post && [404,405,501].includes(code))return null;
    if((code===408 || code>=500)&&!attempt){Utilities.sleep(3000);continue;}
    if(code===204&&!post&&!path.startsWith('/activitylist-'))return [];
    check_(code===200,'GARMIN_'+code);
    const value=res.getContentText('UTF-8').trim();
    if(post){check_(/^[\w-]+\.[\w-]+\.[\w-]+$/.test(value),'TOKEN_FORMAT');return value;}
    try{
      const parsed=JSON.parse(value);
      if(parsed===null || typeof parsed!=='object')throw Error();
      return parsed;
    }catch(e){throw Error('SYNC_JSON');}
  }
}
function token_(p,candidate){
  check_(Date.now()>=Number(p.getProperty('retryAt')||0),'COOLDOWN');
  const key=candidate||p.getProperty(region_().key);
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
// Calendar labels describe the Garmin day, not a UTC instant. Never infer a day by row order.
function calendarDay_(item,offset){
  if(!item || typeof item!=='object')return null;
  const fields=[item.calendarDate,item.date];
  if(offset===3)fields.push(item.dailySleepDTO?.calendarDate,item.dailySleepDTO?.date);
  for(let x of fields){
    if(Array.isArray(x) && x.length===3)x={year:x[0],month:x[1],day:x[2]};
    if(x && typeof x==='object'){
      const parts=[x.year,x.monthValue??x.month,x.dayOfMonth??x.day];
      if(!parts.every(Number.isInteger))continue;
      x=parts.map(n=>String(n).padStart(2,'0')).join('-');
    }
    if(typeof x!=='string')continue;
    const m=x.trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/);
    if(!m)continue;
    const day=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
    const t=Date.parse(day+'T00:00:00Z');
    if(Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===day)return day;
  }
  return null;
}
function health_(token,r,missing=[],skipped=[]){
  const q={startDate:r.first,endDate:r.last}, days={}, sources=[
    ['/usersummary-service/v2/dailysummaries','data',q,0,['movement.steps.value|movement.steps|totalSteps','heartRate.restingValue|restingHeartRate','stress.avgLevel|stress.avgValue|averageStressLevel']],
    ['/sleep-service/sleep/dailySleepSummariesByDate','',q,3,['sleepTimeSeconds|dailySleepDTO.sleepTimeSeconds','sleepScores.overall.value|sleepScore|overallSleepScore']],
    ['/hrv-service/hrv/daily/'+r.first+'/'+r.last,'hrvSummaries',{},5,['lastNightAvg','weeklyAvg']],
    ['/wellness-service/wellness/bodyBattery/reports/daily','',q,7,['charged','drained']]
  ];
  for(const [path,key,params,offset,fields] of sources){
    const source=({0:'日常',3:'睡眠',5:'HRV',7:'身体电量'})[offset];
    let list=request_(path,token,params,true);
    if(list===null){
      missing.push(source);
      continue;
    }
    if(!Array.isArray(list))list=(key && list[key])||list.data;
    check_(Array.isArray(list),'HEALTH_FORMAT');
    const seen=new Set();
    for(const item of list){
      const day=calendarDay_(item,offset);
      if(!day){
        if(!skipped.includes(source))skipped.push(source);
        continue;
      }
      if(day<r.first||day>r.last)continue;
      check_(!seen.has(day),'DUPLICATE_DAY');seen.add(day);
      const out=days[day]||(days[day]=Array(36).fill(null));
      const record=offset===3 && item.dailySleepDTO ? {...item.dailySleepDTO,...item}:item;
      fields.forEach((f,i)=>out[offset+i]=number_(record,...f.split('|')));
      if(offset===0){
        ['heartRate.minValue','heartRate.maxValue','stress.maxLevel','bodyBattery.minValue',
         'bodyBattery.maxValue','bodyBattery.latestValue'].forEach((f,i)=>out[9+i]=number_(item,f));
        const extra=['calories.burnedTotal|totalKilocalories','calories.burnedActive|activeKilocalories',
          'calories.burnedResting|bmrKilocalories','calories.consumedValue|consumedKilocalories',
          'hydration.consumedInFractionalMl','intensityMinutes.moderate|moderateIntensityMinutes',
          'intensityMinutes.vigorous|vigorousIntensityMinutes','respiration.avgValue|averageRespirationValue',
          'pulseOx.avgValue|averageSpO2'];
        extra.forEach((f,i)=>out[22+i]=number_(item,...f.split('|')));
      }else if(offset===3){
        ['deepSleepSeconds','lightSleepSeconds','remSleepSeconds','awakeSleepSeconds','napTimeSeconds','avgHeartRate']
          .forEach((f,i)=>out[15+i]=number_(record,f));
        out[31]=number_(record,'averageRespirationValue');
        out[32]=number_(record,'averageSpO2Value');
      }else if(offset===5)out[21]=number_(item,'lastNight5MinHigh');
    }
  }
  // Garmin documents kilograms; some device/service records have historically returned grams.
  // Accept only unambiguous adult weight ranges; never guess from an invalid value.
  const weight=request_('/weight-service/weight/range/'+r.first+'/'+r.last,token,{},true);
  if(weight===null)missing.push('体重');
  else{
    const rows=Array.isArray(weight)?weight:weight.dailyWeightSummaries;
    check_(Array.isArray(rows),'WEIGHT_FORMAT');
    const seen=new Set();
    for(const item of rows){
      const day=calendarDay_({calendarDate:item?.summaryDate??item?.calendarDate},0);
      if(!day){if(!skipped.includes('体重'))skipped.push('体重');continue;}
      if(day<r.first||day>r.last)continue;
      check_(!seen.has(day),'DUPLICATE_WEIGHT_DAY');seen.add(day);
      const latest=item.latestWeight??item;
      const kg=weightKg_(number_(latest,'weight'));
      const fat=number_(latest,'bodyFat');
      if(kg==null && number_(latest,'weight')!=null){if(!skipped.includes('体重'))skipped.push('体重');}
      const out=days[day]||(days[day]=Array(36).fill(null));
      out[33]=kg;
      out[34]=fat!=null&&fat>0&&fat<=100?fat:null;
    }
  }
  const vo2=request_('/metrics-service/metrics/maxmet/daily/'+r.first+'/'+r.last,token,{},true);
  if(vo2===null)missing.push('VO2max');
  else{
    check_(Array.isArray(vo2),'VO2_FORMAT');
    const seen=new Set();
    for(const item of vo2){
      const record=item?.generic;
      if(!record)continue;
      const day=calendarDay_(record,0);
      if(!day){if(!skipped.includes('VO2max'))skipped.push('VO2max');continue;}
      if(day<r.first||day>r.last)continue;
      check_(!seen.has(day),'DUPLICATE_VO2_DAY');seen.add(day);
      const v=number_(record,'vo2MaxPreciseValue','vo2MaxValue');
      if(v!=null&&v>0&&v<=100)(days[day]||(days[day]=Array(36).fill(null)))[35]=v;
    }
  }
  return Object.keys(days).sort().reverse().filter(d=>days[d].some(v=>v!=null)).map(d=>[d,...days[d]]);
}
function weightKg_(v){
  if(v!=null&&v>=20&&v<=500)return v;
  if(v!=null&&v>=20000&&v<=500000)return Math.round(v)/1000;
  return null;
}
function zoneRows_(token){
  const rows=request_('/biometric-service/heartRateZones/v2',token,{generateDefaults:false},true);
  if(rows===null)return ['心率区间接口不可用'];
  check_(Array.isArray(rows),'ZONES_FORMAT');
  return rows.filter(z=>z&&typeof z.sport==='string'&&/^[a-z0-9_ -]{1,40}$/i.test(z.sport))
    .map(z=>row_([z.sport,...['restingHeartRateUsed','lactateThresholdHeartRateUsed','zone1Floor','zone2Floor','zone3Floor','zone4Floor','zone5Floor','maxHeartRateUsed'].map(k=>number_(z,k))]));
}
function splitRows_(token,activities,old){
  // Preserve previously fetched summaries for unchanged activities; only the 12 newest
  // relevant workouts. No names, coordinates, notes, or whole FIT files are exported.
  const cached=new Map();
  for(const line of old.split(/\r?\n/)){
    const m=line.match(/^SPLIT \| ([1-9]\d{0,19}) \| ([a-f0-9]{64}) \| (.*)$/);
    if(m&&/^[0-9. |—]+$|^(?:NONE|UNAVAILABLE)$/.test(m[3])){
      const key=m[1]+'|'+m[2];
      if(!cached.has(key))cached.set(key,[]);
      cached.get(key).push(line);
    }
  }
  const rows=[];
  for(const act of activities.filter(a=>/run|walk|hiking|cycling|rowing|fitness|cardio|training|multisport/i.test(a.values[1]||'')).slice(0,12)){
    const sig=hash_(JSON.stringify(act.values)),key=act.id+'|'+sig;
    const prefix='SPLIT | '+act.id+' | '+sig+' | ';
    const prev=cached.get(key);
    if(prev?.length&&!prev.some(l=>l.endsWith('UNAVAILABLE'))){rows.push(...prev);continue;}
    const detail=request_('/activity-service/activity/'+act.id,token,{},true);
    if(detail===null){rows.push(prefix+'UNAVAILABLE');continue;}
    check_(String(detail.activityId)===act.id,'SPLIT_ACTIVITY');
    const splits=detail.splitSummaries??[];
    check_(Array.isArray(splits),'SPLIT_FORMAT');
    if(!splits.length){rows.push(prefix+'NONE');continue;}
    for(let i=0;i<Math.min(200,splits.length);i++){
      const v=splits[i];
      rows.push(prefix+row_([i+1,...['distance','duration','movingDuration','averageHR','maxHR',
        'averageSpeed','averageRunCadence','averagePower','elevationGain'].map(k=>number_(v,k))]));
    }
  }
  return rows;
}
function compose_(r,acts,health,old,missing=[],skipped=[],zones=[],splits=[]){
  check_(acts.length||health.length,'NO_DATA');
  const oldRows=old.split(/\r?\n/).filter(s=>/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d \| /.test(s)&&s.slice(0,10)>=r.first);
  const oldDays=old.split(/\r?\n/).filter(s=>/^\d{4}-\d\d-\d\d \| (?:\d|—)/.test(s)&&s.slice(0,10)>=r.first);
  check_(!oldRows.length||acts.length,'ACTIVITIES_EMPTY');
  check_(!oldDays.length||health.length,'HEALTH_EMPTY');
  // Do not silently drop older measurements if an endpoint disappears.
  const nextDays=new Map(health.map(row=>[row[0],row]));
  for(const source of new Set([...missing,...skipped])){
    const columns={'日常':[1,2,3,10,11,12,13,14,15,23,24,25,26,27,28,29,30,31],'睡眠':[4,5,16,17,18,19,20,21,32,33],
      'HRV':[6,7,22],'身体电量':[8,9],'体重':[34,35],'VO2max':[36]}[source];
    check_(!oldDays.some(row=>{
      const values=row.split(' | ');
      const next=nextDays.get(values[0]);
      return columns.some(i=>values[i]!=null && values[i]!==NA_ && next?.[i]==null);
    }),'HEALTH_UNAVAILABLE');
  }
  const main=['Garmin Connect '+region_().label+' | 训练和健康摘要','同步时间 '+r.now+'（北京时间）',
    '覆盖日期 '+r.first+' 至 '+r.last+'，共 '+acts.length+' 条训练，'+health.length+' 天有健康指标。',
    '来源为 Garmin Personal API。活动采用当地时间，健康按佳明日历。— 表示缺失，今天的数据可能不完整。',
    ...(missing.length?['本次未能访问'+missing.join('、')+'接口。']:[]),
    ...(skipped.length?['已跳过日期缺失或无效的记录（'+skipped.join('、')+'），未推算日期。']:[]),
    '','训练记录','当地开始时间 | 运动类型 | 距离(m) | API 计时(s) | 平均心率(bpm) | 最高心率(bpm) | 爬升(m) | 热量(kcal) | 有氧效果 | 无氧效果 | 训练负荷 | 总经过(s) | 移动(s) | 步频(步/分) | 步幅(cm) | 功率(W) | 触地(ms) | 垂直振幅(cm) | 垂直比(%) | VO₂max(ml/kg/min) | Z1(s) | Z2(s) | Z3(s) | Z4(s) | Z5(s) | 活动ID',
    ...acts.map(a=>row_([...a.values,a.id])),'','每日健康',
    '日期 | 步数 | 静息心率(bpm) | 平均压力 | 睡眠(s) | 睡眠评分 | 夜间HRV(ms) | 周均HRV(ms) | 身体电量增加 | 身体电量消耗 | 最低心率(bpm) | 最高心率(bpm) | 最高压力 | 最低电量 | 最高电量 | 最新电量 | 深睡(s) | 浅睡(s) | REM(s) | 清醒(s) | 小睡(s) | 睡眠心率(bpm) | 最高5分钟HRV(ms) | 总消耗(kcal) | 活动消耗(kcal) | 静息消耗(kcal) | 摄入(kcal，需记录) | 饮水(ml，需记录) | 中等强度(min) | 高强度(min) | 日均呼吸(次/min) | 日均血氧(%) | 睡眠呼吸(次/min) | 睡眠血氧(%) | 体重(kg) | 体脂(%) | 通用VO₂max(ml/kg/min)',
    ...health.map(row_),'','当前心率区间（bpm）','运动 | 静息 | 乳酸阈值 | Z1下限 | Z2下限 | Z3下限 | Z4下限 | Z5下限 | 最大心率',...zones,
    '','最近12项训练的API分段摘要（如有；不保证逐圈）','标记 | 活动ID | 摘要哈希 | 序号 | 距离(m) | 时间(s) | 移动(s) | 平均心率 | 最大心率 | 平均速度(m/s) | 步频 | 功率(W) | 爬升(m)',...splits];
  return main.join('\n')+'\n';
}

function sync_(mode,candidate){
  const p=props_(),r=range_(new Date());
  if(mode==='auto')check_(p.getProperty('enabled')==='yes','NOT_ACTIVE');

  const before=meta_();
  const ref=baseline_();
  check_(before.sha256Checksum===ref,'EXTERNAL_CHANGE');
  const token=token_(p,candidate);
  // Keep the first authenticated key across downstream data errors. A replacement
  // must still pass a complete preview before it can supersede an existing key.
  if(mode==='preview' && candidate && !p.getProperty(region_().key)){
    p.setProperty(region_().key,candidate);
  }
  const activities=list_(token,r);
  const sig=hash_(JSON.stringify([SUMMARY_SCHEMA_,r.first,r.last,activities]));
  const refresh=r.slot && p.getProperty('slot')!==r.slot;
  if(mode==='auto' && !refresh && sig===p.getProperty('signature'))return 'NO_CHANGE';
  const old=data_(before);
  const missing=[],skipped=[];
  const health=health_(token,r,missing,skipped);
  const zones=zoneRows_(token);
  const splits=splitRows_(token,activities,old);
  const text=compose_(r,activities,health,old,missing,skipped,zones,splits);
  if(mode==='preview'){
    check_(!p.getProperty('enabled'),'STOP_FIRST');
    const cfg=region_();
    const state={preview:JSON.stringify({sha:ref,sig,at:Date.now(),region:cfg.code})};
    if(candidate)state[cfg.key]=candidate;
    p.setProperties(state);
    return 'READ_ONLY';
  }
  if(mode==='first'){
    check_(!p.getProperty('enabled'),'STOP_FIRST');
    const preview=JSON.parse(p.getProperty('preview')||'{}');
    check_(preview.region===region_().code && preview.sha===ref && preview.sig===sig &&
      Date.now()-preview.at<1800000,'PREVIEW_REQUIRED');
  }else check_(p.getProperty('published') && p.getProperty('enabled')==='yes','NOT_ACTIVE');
  const digest=write_(before,text);
  p.setProperties({published:digest,signature:sig,slot:r.slot||'',updated:r.now});
  p.deleteProperty('preview');
  return 'VERIFIED';
}
// No key is needed here. Verify the bound private summary and Garmin reachability.
function probeCloud(){
  return safe_(()=>{

    const target=meta_();
    const cfg=region_();
    const res=UrlFetchApp.fetch(cfg.api+AUTH_,{method:'post',muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true});
    check_([400,401].includes(res.getResponseCode()),'PROBE_'+res.getResponseCode());
    check_(target.sha256Checksum===baseline_(),'BASELINE_CHANGED');
    data_(target);
    return 'PRIVATE_DRIVE_OK GARMIN_REACHABLE '+res.getResponseCode()+' '+cfg.code+' '+cfg.name;
  });
}
function importKeyAndPreview(){
  return safe_(()=>{
    const temp=PropertiesService.getScriptProperties();
    // Consume temporary inputs before network calls, even if validation fails.
    const incoming={};
    for(const cfg of [REGIONS_.CN,REGIONS_.GLOBAL]){
      const value=temp.getProperty(cfg.temp);
      if(value!=null){temp.deleteProperty(cfg.temp);incoming[cfg.code]=value.trim();}
    }
    const p=props_(),cfg=region_();
    check_(!p.getProperty('enabled'),'STOP_FIRST');
    p.deleteProperty('preview');
    check_(Object.keys(incoming).every(code=>code===cfg.code),'KEY_REGION');
    const k=incoming[cfg.code];
    if(k!=null)check_(/^[!-~]{8,4096}$/.test(k),'KEY_FORMAT');
    return sync_('preview',k);
  });
}
function controlledWrite(){return safe_(()=>sync_('first'));}
function startCloud(){
  return safe_(()=>{

    const p=props_();
    check_(!p.getProperty('preview'),'PREVIEW_PENDING');
    check_(p.getProperty('published')===meta_().sha256Checksum && !!p.getProperty('signature'),'CONTROLLED_WRITE_REQUIRED');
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
