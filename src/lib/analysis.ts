import {kstDay,type Situation} from './model';
import {savedWarnings} from './saved-warnings';
import {synthesiseSituation} from './situation-summary';
export function messagesToday(data:Situation|null,now=Date.now()){return (data?.feeds.find(f=>f.id==='messages')?.messages??[]).filter(m=>m.cities.length&&kstDay(Date.parse(m.at))===kstDay(now)).sort((a,b)=>b.at.localeCompare(a.at));}
export function analyse(data:Situation|null,now=Date.now()){
 const {snapshot:w,delayed}=savedWarnings(data?.warnings,now);
 const valid=!!w;
 const local=valid?w?.cities.find(c=>c.name==='의정부시'):null;
 const region=valid?w?.cities.filter(c=>c.active.length)??[]:[];
 const messages=messagesToday(data,now),localMessages=messages.filter(m=>m.cities.includes('의정부시'));
 return {...synthesiseSituation(data,messages,now),valid,delayed,local,region,messages,localMessages};
}
