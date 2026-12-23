import {CITIES,field,fresh,kstDay,targetCities,type Situation,type Feed} from './model';
import {savedWarnings} from './saved-warnings';
import {dailyFeedStatus,feedTimestamp,feedRegion} from './feed-health';
import {WATER_STATIONS} from './water-stations';
export type HazardId='water'|'fire'|'landslide'|'typhoon';
export type HazardScope='local'|'regional';
export type HazardRecord={id:string;city:string;title:string;text:string;at:string|null;historical?:boolean;kind?:string;measurement?:{value:string;unit:'cm';change:string|null}};
export type HazardSummary={id:HazardId;title:string;value:string;detail:string;note:string;at:string|null;records:HazardRecord[];empty:string;coverage?:string};
const titles:Record<HazardId,string>={water:'하천수위',fire:'산불',landslide:'산사태',typhoon:'태풍'};
const hazardTime=(at:string)=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(at));
const latest=(rows:HazardRecord[])=>[...rows].sort((a,b)=>(b.at??'').localeCompare(a.at??''));
function regionCities(area:string){return /^(경기도|경기\s)/.test(area.trim())?targetCities(area):[];}
export function compactWaterRows(rows:Record<string,unknown>[]){
 const groups=new Map<string,Record<string,unknown>[]>();
 for(const row of rows){const code=field(row,'WALE_OBSVTR_CD');if(!code||!feedTimestamp('water',row))continue;const group=groups.get(code)??[];group.push(row);group.sort((a,b)=>String(b.YMD_HM).localeCompare(String(a.YMD_HM)));const unique=[...new Map(group.map(r=>[String(r.YMD_HM),r])).values()].slice(0,2);groups.set(code,unique);}
 return [...groups.values()].flat();
}
export function buildHazards(data:Situation|null,scope:HazardScope,now=Date.now()):HazardSummary[]{
 const match=(city:string)=>CITIES.includes(city)&&(scope==='regional'||city==='의정부시');
 const area=scope==='local'?'의정부시':'경기도';
 const feed=(id:string)=>data?.feeds.find(f=>f.id===id);
 const water=feed('water'),fire=feed('fire'),landslide=feed('landslide'),prediction=feed('prediction');
 const waterRecords:HazardRecord[]=[];
 for(const station of WATER_STATIONS.filter(s=>match(s.city)&&(scope==='regional'||s.code==='1018665'))){
  const rows=(water?.rows??[]).filter(r=>field(r,'WALE_OBSVTR_CD')===station.code).sort((a,b)=>String(b.YMD_HM).localeCompare(String(a.YMD_HM)));
  const row=rows[0],at=row?feedTimestamp('water',row):null;
  if(!row||!at)continue;
  const value=field(row,'WALE_DATA');if(!value||!Number.isFinite(Number(value))||Number(value)<=-999)continue;
  // Source hydrologic DB defines WL (time-stamped gauge data with quality grade) in cm.
  // https://www.codil.or.kr/filebank/original/RK/OTKCRK081116/OTKCRK081116.pdf?stream=T
  // Preserve the numeric value; do not relabel it as metres or water depth.
  const prev=rows[1],delta=prev?Number(value)-Number(prev.WALE_DATA):null;
  const change=delta!==null&&Number.isFinite(delta)?`${delta>0?'+':''}${Number(delta.toFixed(2))}cm`:null;
  const trend=change?` · 직전 관측 대비 ${change}`:'';
  waterRecords.push({id:station.code,city:station.city,title:`${station.city} ${station.name}`,text:`${station.river} · 수위 ${value}cm${trend}`,at,historical:!fresh(at,120,now),kind:'관측',measurement:{value,unit:'cm',change}});
 }
 const wCurrent=latest(waterRecords.filter(r=>!r.historical)),wOld=latest(waterRecords.filter(r=>r.historical));
 const fireRecords:HazardRecord[]=[];
 for(const row of fire?.rows??[]){const at=feedTimestamp('fire',row),addr=feedRegion('fire',row);if(!at||Date.parse(at)>now||kstDay(Date.parse(at))!==kstDay(now))continue;
  const cities=regionCities(addr).filter(match);if(!cities.length)continue;
  const done=field(row,'EXTNGS_CMPTN_DT','EXTNGS_END_DT'),id=field(row,'FRSTFR_INFO_ID')||`${at}:${addr}`;
  fireRecords.push({id,city:cities[0],title:addr,text:done?`진화완료 · ${done}`:'산불 발생정보 · 진화완료 시각 미제공',at,kind:'발생'});
 }
 const fRecords=latest([...new Map(fireRecords.map(r=>[r.id,r])).values()]);
 const fireStatus=dailyFeedStatus(fire,now);
 const landslideStatuses=[dailyFeedStatus(landslide,now),dailyFeedStatus(prediction,now)];
 const landslideStatus=landslideStatuses.find(status=>status==='수신 지연')??landslideStatuses.find(status=>status!=='수신 완료')??'수신 완료';
 const lastLandslideSaved=[prediction?.savedAt,landslide?.savedAt].filter((v):v is string=>!!v).sort().at(-1);
 const allLandslide:HazardRecord[]=[];
 for(const id of ['landslide','prediction'])for(const row of feed(id)?.rows??[]){const at=feedTimestamp(id,row);if(!at||Date.parse(at)>now)continue;
  const cities=regionCities(feedRegion(id,row)).filter(match);if(!cities.length)continue;
  const isPrediction=id==='prediction',age=isPrediction?120:1440;
  const state=isPrediction?`공식 예측 ${field(row,'LNLD_FRCST_NM')}`:`${field(row,'FRCST_APNT_KND_CD_NM')} ${field(row,'FRCST_APNT_STTS')}`;
  for(const city of cities)allLandslide.push({id:`${id}:${city}:${at}`,city,title:city,text:state,at,historical:!fresh(at,age,now)||kstDay(Date.parse(at))!==kstDay(now),kind:isPrediction?'예측':'발령'});
 }
 const newestByCity=new Map<string,HazardRecord>();for(const r of latest(allLandslide)){const key=`${r.kind}:${r.city}`;if(!newestByCity.has(key))newestByCity.set(key,r);}
 const lRecords=latest([...newestByCity.values()]),lCurrent=lRecords.filter(r=>!r.historical);
 const {snapshot:w,delayed:warningDelayed}=savedWarnings(data?.warnings,now);
 const wValid=!!w;
 const tRecords:HazardRecord[]=[];
 if(wValid)for(const city of w!.cities.filter(c=>match(c.name)))for(const [kind,entries] of [['발효',city.active],['예비',city.preliminary]] as const)for(const entry of entries.filter(e=>e.kind==='태풍'))tRecords.push({id:`${city.name}:${kind}:${entry.level}`,city:city.name,title:city.name,text:`태풍 ${entry.level||'예비특보'} · ${entry.areas.join(', ')}${entry.timing?` · ${entry.timing}`:''}`,at:entry.timing&&Number.isFinite(Date.parse(entry.timing))?entry.timing:w!.effectiveAt||w!.collectedAt,historical:warningDelayed,kind});
 const tCities=new Set(tRecords.map(r=>r.city));
 const latestLocalWater=wCurrent[0]??wOld[0];
 const waterDelayed=!!water?.error||(!wCurrent.length&&!!wOld.length);
 const waterEmpty=waterDelayed?'수신 지연 · 최신 관측값을 확인할 수 없습니다.':`${area}의 확인된 수위 관측값이 없습니다.`;
 const waterSummary:HazardSummary=scope==='local'?{
  id:'water',title:titles.water,value:latestLocalWater?`${latestLocalWater.measurement!.value}cm`:'관측값 없음',
  detail:'신곡교 관측소',note:[waterDelayed?'수신 지연':'',latestLocalWater?.historical?'마지막 관측값':latestLocalWater?'관측소 기준 수위 · cm':'수위 관측값 미확보',water?.savedAt?`수집 ${hazardTime(water.savedAt)}`:''].filter(Boolean).join(' · '),
  at:latestLocalWater?.at??null,records:[...wCurrent,...wOld],empty:waterDelayed?waterEmpty:'신곡교의 확인된 수위 관측값이 없습니다.'
 }:{id:'water',title:titles.water,value:waterDelayed?'수신 지연':wCurrent.length?`${wCurrent.length}개 관측소`:'관측값 없음',detail:waterDelayed?'경기도 관측소':`${new Set(wCurrent.map(r=>r.city)).size}개 시군 관측`,note:wCurrent.length?('관측소 기준 수위 · cm'):wOld[0]?.text??`${area} 수위 관측값 미확보`,at:wCurrent[0]?.at??wOld[0]?.at??null,records:[...wCurrent,...wOld],empty:waterEmpty,coverage:`경기도 31개 시군 대상 · 소재지가 확인된 관측소 ${WATER_STATIONS.length}곳 기준`};
 const fireEmpty=fireStatus==='수신 완료'?`오늘 조회된 ${area} 산불 발생정보는 0건입니다.`:`${fireStatus} · 현재 산불 발생 건수를 확인할 수 없습니다.`;
 const landslideEmpty=landslideStatus==='수신 완료'?`오늘 조회된 ${area} 산사태 발령·예측 기록이 없습니다.`:`${landslideStatus} · 현재 산사태 발령·예측 현황을 확인할 수 없습니다.`;
 return [waterSummary,{
  id:'fire',title:titles.fire,value:fireStatus==='수신 완료'?`오늘 ${fRecords.length}건`:fireStatus,detail:`${area} 발생정보`,
  note:fireStatus==='수신 완료'?(fRecords[0]?.title??'오늘 조회된 발생정보 0건'):'마지막 정상 수신 기준',
  at:fire?.savedAt??null,records:fRecords,empty:fireEmpty
 },{
  id:'landslide',title:titles.landslide,
  value:landslideStatus==='수신 완료'?(lCurrent.length?`${new Set(lCurrent.map(r=>r.city)).size}개 지역 기록`:'오늘 기준 기록 없음'):landslideStatus,
  detail:`${area} 발령·공식 예측`,note:landslideStatus==='수신 완료'?(lCurrent[0]?.text??'오늘 공식 발령·예측 기록 없음'):'마지막 정상 수신 기준',
  at:landslideStatus==='수신 완료'?(lCurrent[0]?.at??lastLandslideSaved):lastLandslideSaved,records:lRecords,empty:landslideEmpty
 },
 {id:'typhoon',title:titles.typhoon,value:wValid?(tRecords.length?scope==='local'?tRecords.map(r=>r.kind==='예비'?'예비특보':r.text.split(' · ')[0].replace('태풍 ','')).join(' · '):`${tCities.size}개 시군`:warningDelayed?'수신 지연':'특보 없음'):'저장자료 없음',detail:`${area} 태풍특보`,note:warningDelayed?'갱신 지연 · 마지막 확인 기준':tRecords.length?tRecords.map(r=>r.city).filter((v,i,a)=>a.indexOf(v)===i).join(' · '):wValid?'발효·예비 태풍특보 없음':'최근 공식 특보 기준시각 미확정',at:w?.collectedAt??null,records:tRecords,empty:warningDelayed?'마지막 확인 기준 발효·예비 태풍특보가 없습니다.':wValid?`${area}에 발효·예비 태풍특보가 없습니다.`:`${area} 태풍특보 현황이 확정되지 않았습니다.`}];
}
