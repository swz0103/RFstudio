import {autofill,filePorts,lineCount,nameHints,pickOf,portOf,rank,servesBoth,slotsOf,type Candidate,type Method,type Slot,type SlotKind} from '../../../packages/calibration/file-match';
import {checkDistance,commonGrid,jobPicks,resultCheck,runCalibration,withDevice,type Definition,type Definitions,type Job,type Outcome,type Pick,type Plane,lossGrowth} from '../../../packages/calibration/workflow';
import {CAL_TEXT,emptyCalibration,type CalFamily as Family,type CalibrationSetup,type DeviceResult,type KnownStandard as Known} from '../../../packages/model/calibration-setup';
import type {NetworkView} from '../../../packages/model/network';
import {sourceLabel} from '../../../packages/model/source';
import {download} from '../browser/export';
import {act,choice,el,entry,refill} from '../dom';
import type {Group} from '../frame/ribbon';
import {frequencyRange,shortName} from '../files';
import type {BenchHost} from '../host';
import {DesignView} from './design';
import {ExtractView,type KitDefinition} from './extract';
import {methodSteps} from './formulas';
import {closePicker,fileField,openPicker,wholeCards} from './picker';
import {ResultView,type Alert,type Device,type ResultInfo} from './result';

type View='setup'|'result'|'fail'|'design'|'extract';
const METHODS:readonly (readonly [Family,string,string])[]=[['solt','SOLT','cal'],['trl','單線 TRL','width'],['mtrl','多線 TRL','rows'],['sol','SOL','sol'],['deembed','去嵌入','ext']];
const NAMES:Record<SlotKind,string>={short:'短路',open:'開路',load:'匹配',reflect:'反射',thru:'直通',line:'傳輸線',dut:'待測件',switch:'切換項',isolation:'隔離',left:'左側治具',right:'右側治具'};
const KNOWN:readonly Known[]=['short','open','load','thru'];
/** `values.misfit` is kept beside the parameters when they came from a measurement they do not fit, until one is typed over. */
interface Standard{kind:'ideal'|'model'|'file'|'unknown';values:Record<string,string>}
const misfit=(s:Standard)=>s.kind==='model'&&Number(s.values.misfit)>0?`和量測最多差 ${Number(s.values.misfit)}`:'';
const FIELDS:Record<Known,readonly (readonly [string,string,string,number,number])[]>=(()=>{
 const offset=[['delayPs','延遲','ps',1,0],['lossGohmPerS','損耗','GΩ/s',1,0],['offsetZ0','線阻抗','Ω',1,50]] as const;
 const series=(letter:string,units:readonly (readonly [string,number])[])=>units.map(([unit,scale],i)=>[letter+i,letter+i,unit,scale,0] as const);
 return {open:[...series('C',[['×10⁻¹⁵',1e-15],['×10⁻²⁷',1e-27],['×10⁻³⁶',1e-36],['×10⁻⁴⁵',1e-45]]),...offset],short:[...series('L',[['×10⁻¹²',1e-12],['×10⁻²⁴',1e-24],['×10⁻³³',1e-33],['×10⁻⁴²',1e-42]]),...offset],load:[['loadRealOhm','電阻','Ω',1,50],['loadImagOhm','電抗','Ω',1,0],...offset],thru:offset};
})();
const number=(t:string)=>Number(t.trim().replace('−','-').replace(',','.'));
/** Calibration page: method and files on one screen, then the corrected device on the next. */
/** The same text for the same settings, whichever of them was filled in first. */
const ordered=(s:CalibrationSetup)=>JSON.stringify(s,(_,v:unknown)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:1)):v);
export class CalPage {
 readonly root=el('section','b-page b-cal');private readonly setup=el('div','b-cal-setup');private readonly boards=el('div','b-boards');private readonly side=el('div','b-cal-side');private readonly fail=el('div','b-cal-fail');
 private readonly result:ResultView;private readonly design:DesignView;private readonly extract:ExtractView;
 private family:Family='solt';private ports:2|4=2;private lines=0;private split=false;/** Halves of a thru board: told apart in time, or taken as equal. */private apart=true;private view:View='setup';private options=false;private working=false;
 /** Choices by hand ('' means deliberately none) for two- and four-port work; guesses are made anew each time. */
 private readonly chosen:Record<2|4,Record<string,string>>={2:{},4:{}};private readonly more:Record<2|4,readonly string[]>={2:[],4:[]};private lengths:Record<string,string>={};
 private readonly standards:Record<Known,Standard>={short:{kind:'ideal',values:{}},open:{kind:'ideal',values:{}},load:{kind:'ideal',values:{}},thru:{kind:'ideal',values:{}}};
 /** The setup as the project holds it; another object there means that another project was opened. */
 private kept:CalibrationSetup|undefined;/** Settings at the last result, with the files that were found for them. */private solved?:{readonly live:string;readonly pinned:string;readonly setup:CalibrationSetup}|undefined;/** A result of the opened project that has not been worked out again yet. */private waiting=false;private turn=0;private progress='';
 private plane:Plane='thru-midpoint';private reflectKind:''|'short'|'open'='';private permittivity='';private lineOhms='';private thruDelay='';private seen='';/** Place of the file that is being dropped. */private aim:string|undefined;
 constructor(private readonly host:BenchHost,toChart:()=>void,analyse:(tool:string,ids:readonly string[])=>void,/** What the ribbon says may have changed. */private readonly changed:()=>void){
  this.result=new ResultView(host,()=>this.go('setup'),toChart,analyse);this.design=new DesignView(host,()=>this.go('setup'));
  this.extract=new ExtractView(host,()=>this.go('setup'),d=>this.useKit(d));
  this.setup.append(this.boards,this.side);const cards=wholeCards(this.boards,'.b-board-row:not(.pairs),.b-pair,.b-embed-files>.b-slot');this.root.addEventListener('drop',e=>{this.aim=this.view==='setup'?cards.at(e):undefined},true);this.root.append(this.setup,this.fail,this.result.root,this.design.root,this.extract.root);
 }
 private get method():Method{return this.family==='deembed'&&this.split?'split':this.family}
 private get inTime(){return this.apart||this.width===4}
 private get width():2|4{return this.family==='sol'?2:this.ports}
 private get lineTotal(){return this.family==='trl'?1:Math.min(8,Math.max(2,this.lines||lineCount(this.files())))}
 /** Places of one port where every port is calibrated by itself (SOL), else all of them. */
 private places(port:number):Slot[]{return port<0?this.slots:this.slots.filter(s=>s.ports[0]===port)}
 /** Ports of a one-port method whose files are all there. */
 private whole(c=this.choices):number[]{return [0,1].filter(p=>this.places(p).every(s=>c[s.key]))}
 private get unknownThru(){return this.family==='solt'&&this.standards.thru.kind==='unknown'}
 private files():Candidate[]{return this.host.sources().map(s=>({id:s.id,name:sourceLabel(s),net:this.host.parsed(s.id)?.net}))}
 private get slots():Slot[]{return slotsOf(this.method,this.width,this.lineTotal,this.unknownThru)}
 private get choices():Record<string,string>{
  const files=this.files(),ids=new Set(files.map(f=>f.id)),kept=this.chosen[this.width],known:Record<string,string>={};
  for(const s of this.slots){const id=kept[s.key];if(id===''||id&&ids.has(id)&&'ports' in filePorts(s,files.find(f=>f.id===id)?.net))known[s.key]=id}
  const open=this.slots.filter(s=>known[s.key]===undefined),fixed=Object.fromEntries(Object.entries(known).filter(([,v])=>v));
  // A slot emptied by hand is left out, so it is not filled again.
  return autofill([...this.slots.filter(s=>known[s.key]),...open],files,fixed);
 }
 /** Without a view the page stays as it was left, with its result. */
 open(view?:'setup'|'design'|'extract',family?:string){this.follow();if(!view){this.go(this.view);if(this.waiting)queueMicrotask(()=>{if(this.waiting)void this.again()});return}this.adopt();if(family==='sol4'){this.ports=4;this.family='solt'}else if(family==='split'){this.family='deembed';this.split=true}else if(METHODS.some(([m])=>m===family))this.family=family as Family;this.go(view)}
 /** The part of the help that fits what is shown. */
 get topic(){return this.view==='design'?'線長設計':this.view==='extract'?'參數萃取':this.family==='deembed'?'去嵌入':'校正'}
 private go(view:View){this.view=view;closePicker();this.result.outdated=this.outdated;this.render()}
 update(){if(this.follow()){if(this.waiting)void this.again();else this.go('setup');return}const now=this.host.sources().map(s=>s.id+sourceLabel(s)).join();if(now===this.seen)return;this.seen=now;closePicker();this.render()}
 // ---- what the project remembers ----
 private take():CalibrationSetup{
  const text=(m:Readonly<Record<string,string>>)=>Object.fromEntries(Object.entries(m).map(([k,v])=>[k,v.slice(0,CAL_TEXT)])),short=(v:string)=>v.slice(0,CAL_TEXT);
  return {family:this.family,ports:this.ports,lines:this.lines,split:this.split,apart:this.apart,chosen:{2:{...this.chosen[2]},4:{...this.chosen[4]}},more:{...this.more},lengths:text(this.lengths),standards:Object.fromEntries(KNOWN.map(k=>[k,{kind:this.standards[k].kind,values:text(this.standards[k].values)}])) as Record<Known,Standard>,plane:this.plane,reflectKind:this.reflectKind,permittivity:short(this.permittivity),lineOhms:short(this.lineOhms),thruDelay:short(this.thruDelay)};
 }
 private put(s:CalibrationSetup){
  Object.assign(this,{family:s.family,ports:s.ports,lines:s.lines,split:s.split,apart:s.apart,lengths:{...s.lengths},plane:s.plane,reflectKind:s.reflectKind,permittivity:s.permittivity,lineOhms:s.lineOhms,thruDelay:s.thruDelay});
  this.chosen[2]={...s.chosen[2]};this.chosen[4]={...s.chosen[4]};this.more[2]=s.more[2];this.more[4]=s.more[4];for(const k of KNOWN)this.standards[k]={kind:s.standards[k].kind,values:{...s.standards[k].values}};
  // A result from before the second port had places of its own is worked out again as it was.
  if(s.family==='sol'&&s.solved&&s.chosen[2].dut1===undefined)for(const k of ['short1','open1','load1','dut1'])this.chosen[2][k]??='';
 }
 /** The setup with everything that was read from file names written out, so that later files or names cannot change it. */
 private pinned():CalibrationSetup{
  const s=this.take(),c=this.choices,lined=this.family==='trl'||this.family==='mtrl';
  return {...s,lines:this.family==='mtrl'?this.lineTotal:s.lines,chosen:{...s.chosen,[this.width]:{...s.chosen[this.width],...Object.fromEntries(this.slots.map(q=>[q.key,c[q.key]??'']))}},...(lined?{reflectKind:this.reflect,lengths:{...s.lengths,...Object.fromEntries(this.slots.filter(q=>q.kind==='line'||q.kind==='thru').map(q=>[q.key,this.lengthOf(q.key).slice(0,CAL_TEXT)]))}}:{})};
 }
 /** Files of all devices, the one on the board first. */
 private get devices():string[]{const first=this.choices.dut,slot=this.slots.find(s=>s.kind==='dut')!,files=this.files();return [...new Set([...(first?[first]:[]),...this.more[this.width].filter(id=>'ports' in filePorts(slot,files.find(f=>f.id===id)?.net))])]}
 private set devices(ids:readonly string[]){this.chosen[this.width].dut=ids[0]??'';this.more[this.width]=ids.slice(1)}
 /** Looking at another method is not a change of the work; other files, lengths or standards are. */
 private work(s:CalibrationSetup){const {family:_f,ports:_p,lines:_l,split:_s,solved:_r,...rest}=s;return JSON.stringify(rest)}
 private get outdated(){return !!this.solved&&ordered(this.pinned())!==this.solved.pinned}
 private keep(){
  if(this.waiting||this.host.calibration()!==this.kept)return;const live=this.take(),next=this.solved&&this.solved.live===this.work(live)?this.solved.setup:live,old=this.kept??emptyCalibration;if(JSON.stringify(next)===JSON.stringify(old))return;
  const before=this.kept;this.kept=next;if(!this.host.setCalibration(next,!next.solved&&!old.solved&&this.work(next)===this.work(old)))this.kept=before;
 }
 /** Another project was opened: its settings replace the ones here. */
 private follow():boolean{
  const now=this.host.calibration();if(now===this.kept)return false;
  this.kept=now;this.turn++;this.working=false;this.solved=undefined;this.result.clear();this.extract.forget();this.put(now??emptyCalibration);this.waiting=!!now?.solved;this.view='setup';return true;
 }
 /** Work the stored result out again from the original files, and say whether it is still the same. */
 private async again(){this.adopt();const s=this.kept,old=s?.solved;if(!s||!old)return;this.go('setup');const ids=Object.keys(old).filter(id=>old[id].common);await this.start(!!old[this.runs()[0]?.key]?.common,s,new Set(ids))}
 /** From here on the settings of the opened project are the ones on screen, and its result still belongs to them. */
 private adopt(){if(!this.waiting)return;this.waiting=false;this.solved={live:this.work(this.take()),pinned:ordered(this.pinned()),setup:this.kept!}}
 render(){
  this.seen=this.host.sources().map(s=>s.id+sourceLabel(s)).join();
  this.keep();
  this.setup.hidden=this.view!=='setup';this.fail.hidden=this.view!=='fail';this.result.root.hidden=this.view!=='result';this.design.root.hidden=this.view!=='design';this.extract.root.hidden=this.view!=='extract';
  if(this.view==='design')this.design.render();else if(this.view==='extract')this.extract.render(this.files());else if(this.view==='result')this.result.refresh(this.files());else if(this.view==='setup'){this.drawBoards();this.boards.dataset.n=String(this.boards.querySelectorAll('.b-board-row').length);this.drawSide()}this.changed();
 }
 // ---- boards and their files ----
 private label(s:Slot):string{
  if(s.kind==='dut')return this.family==='sol'?'待測件　埠 '+(s.ports[0]+1):'待測件';if(s.kind==='line'&&s.ports.length>1&&this.width===2)return this.lineTotal>1?'傳輸線 '+s.key.slice(4,-3):'傳輸線';
  if(s.ports.length===1)return NAMES[s.kind]+'　埠 '+(s.ports[0]+1);
  return s.ports.length===2&&this.width===4?`${NAMES[s.kind]}　埠 1 接埠 ${s.ports[1]+1}`:NAMES[s.kind];
 }
 /** Files that came while the page is open; one dropped on a board belongs there. */
 arrived(ids:readonly string[]){
  if(this.view==='extract'){this.extract.arrived();return}
  const key=this.aim,s=this.slots.find(q=>q.key===key);this.aim=undefined;if(!s||this.view!=='setup')return;const files=this.files(),id=ids.find(i=>'ports' in filePorts(s,files.find(f=>f.id===i)?.net));
  if(!id){this.host.report(`這個檔案不能用在「${this.label(s).replace('　',' ')}」`);return}
  // More devices than one may be dropped together.
  if(s.key==='dut'&&ids.length>1)this.devices=ids.filter(i=>'ports' in filePorts(s,files.find(f=>f.id===i)?.net));else this.put1(s,id);this.host.report(`「${this.label(s).replace('　',' ')}」用 ${files.find(f=>f.id===id)!.name}`);this.render();
 }
 private put1(s:Slot,v:string){this.chosen[this.width][s.key]=v;if(s.kind==='dut')this.more[this.width]=this.more[this.width].filter(q=>v&&q!==v);if(s.kind==='line'||s.kind==='thru')delete this.lengths[s.key]}
 private field(s:Slot,label=this.label(s),choices=this.choices):HTMLElement{
  const id=choices[s.key]??'',file=this.host.sources().find(f=>f.id===id);
  return fileField(label,file&&shortName(file),b=>openPicker(this.host,b,this.label(s).replace('　',' '),()=>this.rows(s,choices),id,v=>{this.put1(s,v);this.render()}),s.optional,s.key);
 }
 /** One set of standards serves any number of devices. */
 private others():HTMLElement{
  const slot=this.slots.find(s=>s.kind==='dut')!,n=this.devices.length,b=act(n>1?`共 ${n} 顆`:'一次校多顆',()=>openPicker(this.host,b,'待測件，可選多個',()=>this.rows(slot,this.choices).map(r=>({...r,best:false})),'',()=>{},{on:this.devices,set:ids=>{this.devices=ids;this.render()}}),'b-link b-blue');
  b.setAttribute('aria-haspopup','listbox');return b;
 }
 private rows(s:Slot,choices:Record<string,string>){
  const files=this.files(),slots=this.slots;
  return rank(s,files).map(o=>{
   const n=files.find(f=>f.id===o.id)?.net,count=n?.freqHz.length??0,other=slots.find(q=>q.key!==s.key&&choices[q.key]===o.id&&n&&(p=>'ports' in p&&p.ports.join()===o.ports?.join())(filePorts(q,n)));
   const part=o.ports&&n&&o.ports.length<n.ports?'用 S'+o.ports.map(p=>p+1).join('')+(o.ports.length===1?o.ports[0]+1:''):'';
   const extra=s.kind!=='dut'&&this.more[this.width].includes(o.id);
   return {...o,net:n,info:n?[`${n.ports} 埠`,frequencyRange(n.freqHz.at(0)??0,n.freqHz.at(count-1)??0),`${count} 點`]:[],part,used:other?this.label(other).replace('　',' '):extra?'待測件':undefined};
  });
 }
 private lengthOf(key:string):string{
  if(this.lengths[key]!==undefined)return this.lengths[key];const id=this.choices[key],f=this.files().find(v=>v.id===id),m=f&&nameHints(f.name).lengthM;return m!==undefined?String(Number((m*1e3).toPrecision(6))):key.startsWith('thru')?'0':'';
 }
 private lengthField(key:string,label:string){const e=entry(label+'長度 (mm)',this.lengthOf(key),v=>{this.lengths[key]=v;this.render()},true);e.classList.add('b-length');const f=this.lengths[key]===undefined&&this.files().find(v=>v.id===this.choices[key]),guess=f&&nameHints(f.name).unsure;return el('label','b-slot',el('span','b-slot-label'+(guess?' b-guess':''),guess?'長度，請確認':'長度'),el('span','b-unit',e,el('span','','mm')))}
 private picture(name:string,label:string){const p=el('div','b-board '+'b-img-'+name);p.setAttribute('role','img');p.setAttribute('aria-label',label);return p}
 private drawBoards(){
  const slots=this.slots,c=this.choices,of=(kind:SlotKind)=>slots.filter(s=>s.kind===kind),wide=this.width===4,box=this.boards;
  box.className='b-boards '+this.method+(wide?' four':'');
  if(this.family==='deembed'){
   const f=this.split?[['扣掉','直通板',of('thru')[0]],['留下','待測件',of('dut')[0]]] as const:[['扣掉','左側治具',of('left')[0]],['留下','待測件',of('dut')[0]],['扣掉','右側治具',of('right')[0]]] as const;
   const plane=el('div','b-plane',el('span','','扣完後的參考面'));
   refill(box,el('div','b-embed',el('div','b-embed-files',...f.map(([what,name,s])=>{const n=this.field(s,name,c);n.querySelector('.b-slot-label')!.prepend(el('b',what==='扣掉'?'off':'keep',what),' ');if(s.kind==='dut')n.append(this.others());return n})),el('div','b-embed-board',this.picture(wide?'dut4':'dut','待測件電路板'),plane),
    el('p','b-note',this.split?(wide?'直通板的埠 1、2 朝左，埠 3、4 朝右；1 接 3、2 接 4。':'直通板是左右治具直接相接，軟體會把它分成左右兩半。'):wide?'治具檔：埠 1、2 朝外側的左邊，埠 3、4 朝右。':'治具檔的埠 1 都朝左。',' ',...([act(this.split?'改用左右治具各一個檔':'只有直通板也可以',()=>{this.split=!this.split;this.render()},'b-link b-blue')]))));
   return;
  }
  const rows:HTMLElement[]=[],add=(pic:string,name:string,left:HTMLElement|null,right:HTMLElement[],cls='')=>rows.push(el('div','b-board-row '+cls,el('div','b-board-left',left),this.picture(pic,name+'電路板'),el('div','b-board-right',...right)));
  // Four ports: 1 and 2 on the left of the board, 3 and 4 on the right, as they are printed on it.
  const add4=(pic:string,name:string,list:Slot[])=>rows.push(el('div','b-board-row',el('div','b-board-left',...list.slice(0,2).map(q=>this.field(q,short(q),c))),this.picture(pic+'4',name+'，四埠電路板'),el('div','b-board-right',...list.slice(2).map(q=>this.field(q,short(q),c)))));
  // A thru or line joins two ports at a time, so there is one board for every pair.
  const pairs=(pic:string,name:string,list:Slot[],length:HTMLElement|null)=>rows.push(el('div','b-board-row pairs',length&&el('div','b-board-length',el('b','',name),length),el('div','b-pairs',...list.map(q=>el('div','b-pair',this.picture(pic,`${name}，埠 ${q.ports[0]+1} 接埠 ${q.ports[1]+1}`),this.field(q,short(q),c))))));
  const short=(s:Slot)=>s.ports.length===1?'埠 '+(s.ports[0]+1):s.ports.length===2?'埠 1 接埠 '+(s.ports[1]+1):this.label(s);
  const standard=(kind:'short'|'open'|'load'|'reflect',pic:string)=>{const s=of(kind),name=kind==='reflect'?'反射（短路或開路）':NAMES[kind];if(wide)add4(pic,name,s);else if(s.length===1)add(pic,name,null,[this.field(s[0],name,c)]);else add(pic,name,this.field(s[0],'埠 1',c),[this.field(s[1],'埠 2',c)])};
  const pair=(list:Slot[],pic:string,name:string,length:boolean)=>{const len=length?this.lengthField(list[0].key,name):null;if(wide)pairs(pic,name,list,len);else add(pic,name,len,[this.field(list[0],name,c)])};
  if(this.family==='solt'||this.family==='sol')for(const k of ['short','open','load'] as const)standard(k,k);
  if(this.family==='solt')pair(of('thru'),'thru','直通',false);
  if(this.family==='trl'||this.family==='mtrl'){
   pair(of('thru'),'thru','直通',true);const all=of('line'),n=wide?3:1;
   for(let k=0;k<this.lineTotal;k++)pair(all.slice(k*n,k*n+n),'line'+Math.min(3,k+1),this.lineTotal>1?'傳輸線 '+(k+1):'傳輸線',true);
   standard('reflect',this.reflect==='open'?'open':'short');
  }
  const [dut,second]=of('dut');if(second)add('dut','待測件',this.field(dut,'待測件　埠 1',c),[this.others(),this.field(second,'埠 2',c)],'dut');else add(wide?'dut4':'dut','待測件',null,[this.field(dut,'待測件',c),this.others()],'dut');
  box.style.setProperty('--rows',String(rows.length));refill(box,...rows);
 }
 /** Short unless the chosen files say open. */
 private get reflect():'short'|'open'{if(this.reflectKind)return this.reflectKind;const f=this.files().find(v=>v.id===this.choices.reflect0);return f&&nameHints(f.name).kind==='open'?'open':'short'}
 // ---- method, state and explanation ----
 private missing():string[]{
  const c=this.choices,whole=this.family==='sol'?this.whole(c):[],out=whole.length?[]:this.slots.filter(s=>!s.optional&&!c[s.key]).map(s=>this.label(s));
  for(const k of KNOWN)if(this.uses(k)&&this.standards[k].kind==='file'&&!c['known-'+k]&&!this.chosen[2]['known-'+k])out.push(NAMES[k]+'的標準件檔案');
  return out;
 }
 private uses(k:Known){return this.family==='solt'||this.family==='sol'&&k!=='thru'}
 private badLength():string|null{
  if(this.family!=='trl'&&this.family!=='mtrl')return null;const keys=[this.slots.find(s=>s.kind==='thru')!,...this.slots.filter(s=>s.kind==='line'&&s.ports[1]===1)],v=keys.map(s=>this.lengthOf(s.key));
  const i=v.findIndex(t=>!t.trim()||!(number(t)>=0));if(i>=0)return `填上「${i?'傳輸線 '+(this.lineTotal>1?i:''):'直通'}」的長度`.replace(' 」','」');
  return new Set(v.map(number)).size<v.length?'每條線的長度要不一樣':null;
 }
 private get state(){const need=this.slots.filter(s=>!s.optional).length*(this.family==='sol'?Math.max(1,this.whole().length):1),miss=this.missing(),length=miss.length?null:this.badLength();return {need,miss,length,ready:!miss.length&&!length}}
 ribbon():Group[]{
  const {miss,length,ready}=this.state,setup=this.view==='setup',to=(run:()=>void)=>()=>{run();this.go('setup')},total=this.lineTotal,what=this.family==='deembed'?'開始扣除':'開始校正';
  return [
   {name:'網路分析儀',tools:([2,4] as const).map(n=>({icon:'m'+n,text:n+' 埠',on:this.width===n,run:to(()=>{this.ports=n;if(n===4&&this.family==='sol')this.family='solt'})}))},
   {name:'校正方法',tools:METHODS.map(([m,text,i])=>({icon:i,text,on:m===this.family,run:to(()=>{this.family=m;if(m==='sol')this.ports=2})}))},
   ...(this.family==='mtrl'?[{name:'傳輸線',tools:[{icon:'plus',text:'加一條線',off:total>=8&&'已經是最多條',run:to(()=>{this.lines=Math.min(8,total+1)})},{icon:'minus',text:'少一條線',off:total<=2&&'至少要兩條線',run:to(()=>{this.lines=total-1})}]}]:[]),
   {name:'計算',tools:[{icon:'run',text:this.working?'計算中':what,main:true,off:this.working?'計算中':!ready&&(length??`還差 ${miss.length} 個檔案：${miss.slice(0,3).join('、').replaceAll('　',' ')}${miss.length>3?'…':''}`),run:()=>{this.go('setup');void this.start()}},{icon:'chart',text:'看結果',on:this.view==='result',off:!(this.result.ready&&this.solved)&&'還沒有結果',run:()=>this.go(this.view==='result'?'setup':'result')}]},
   {name:'標準件',tools:[{icon:'standard',text:'標準件與選項',on:setup&&this.options&&this.method!=='deembed',off:this.method==='deembed'&&'去嵌入不需要標準件',run:to(()=>{this.options=setup?!this.options:true})},{icon:'ruler',text:'線長設計',on:this.view==='design',run:()=>this.go(this.view==='design'?'setup':'design')},{icon:'fx',text:'參數萃取',on:this.view==='extract',run:()=>this.go(this.view==='extract'?'setup':'extract')}]}];
 }
 private drawSide(){
  const c=this.choices,{need,miss,length,ready}=this.state;
  const some=need-miss.length,title=this.working?'計算中'+this.progress:ready?`${need} 個檔案都對上了`:length??(some?`還差 ${miss.length} 個檔案`:'選檔案'),sub=ready&&this.result.ready&&this.outdated?'設定改過，重新校正後結果才會更新':ready&&this.half(c)?this.half(c):ready?this.family==='trl'||this.family==='mtrl'?'長度與檔名點一下就能改':'檔名點一下就能換':length?'單位是 mm':some?miss.slice(0,3).join('、').replaceAll('　',' ')+(miss.length>3?'…':''):'把量測檔拖進來，會自動對到板子上';
  const old=this.side.scrollLeft;
  refill(this.side,el('div','b-cal-state',el('h1','',title),el('p','b-note',sub)),this.options&&this.method!=='deembed'?this.drawOptions(c):methodSteps(this.method,this.width,this.unknownThru,this.inTime));this.side.scrollLeft=old;
 }
 /** One port of two is there, and something was chosen for the other. */
 private half(c:Record<string,string>):string{
  if(this.family!=='sol')return '';const [p]=this.whole(c),rest=this.places(1-p),lack=rest.filter(s=>!c[s.key]);return p===undefined||!lack.length||lack.length===rest.length?'':`埠 ${2-p} 還差 ${lack.length} 個檔案，先只算埠 ${p+1}`;
 }
 private drawOptions(c:Record<string,string>):HTMLElement{
  const box=el('div','b-cal-options'),line=(name:string,...n:(Node|string)[])=>box.append(el('div','b-opt',el('span','',name),...n)),again=()=>this.render();
  if(this.family==='trl'||this.family==='mtrl'){
   line('參考面',choice('參考面',[['thru-midpoint','直通的正中央'],['thru-ends','直通的兩端']],this.plane,v=>{this.plane=v;again()}));
   line('反射板',choice('反射板種類',[['short','短路'],['open','開路']],this.reflect,v=>{this.reflectKind=v;again()}));
   const e=entry('等效介電常數',this.permittivity,v=>{this.permittivity=v;again()},true);e.placeholder='從線自動算';line('等效介電常數',e);
   const z=entry('線的阻抗',this.lineOhms,v=>{this.lineOhms=v;again()},true);z.placeholder='和檔案相同';line('線的阻抗',el('span','b-unit',z,el('span','','Ω')));
   this.switches(box,c);return box;
  }
  if(this.method==='split'){if(this.width===2)line('左右治具',choice('左右治具',[['apart','可以不一樣'],['equal','完全一樣']],this.apart?'apart':'equal',v=>{this.apart=v==='apart';again()}));box.append(el('p','b-note',this.inTime?'用時域找出直通板的中間，左右各算各的（IEEE 370）。直通板在最高頻要有 3 個波長以上，而且要和待測件的板子做得一樣。':'左右治具必須一樣，而且各自前後對稱。適合很短的直通板。'));return box}
  for(const k of KNOWN)if(this.uses(k)){
   const s=this.standards[k];line(NAMES[k],choice(NAMES[k]+'的定義',[['ideal','理想值'],['model','輸入參數'],['file','標準件檔案'],...(k==='thru'?[['unknown','未知，只要兩個方向相同']] as const:[])],s.kind,v=>{s.kind=v;again()}));
   if(s.kind==='model')box.append(el('div','b-opt-fields',...FIELDS[k].map(([key,name,unit,,start])=>{const e=entry(NAMES[k]+' '+name,s.values[key]??String(start),v=>{s.values[key]=v;delete s.values.misfit;again()},true);return el('label','',el('span','',name),e,el('span','b-opt-unit',unit))}),...(misfit(s)?[el('p','b-note b-bad','參數'+misfit(s)+'，校正結果可能不準')]:[])));
   if(s.kind==='unknown'){const e=entry('直通的大約延遲',this.thruDelay,v=>{this.thruDelay=v;again()},true);e.placeholder='自動判斷';line('大約延遲',el('span','b-unit',e,el('span','','ps')));this.switches(box,c)}
   if(s.kind==='file'){const slot:Slot={key:'known-'+k,kind:k,ports:k==='thru'?[0,1]:[0]},id=this.chosen[2][slot.key]??'',f=this.host.sources().find(v=>v.id===id);box.append(el('div','b-opt-files',fileField('廠商或已知值的檔案',f&&shortName(f),b=>openPicker(this.host,b,NAMES[k]+'的標準件',()=>this.rows(slot,c).map(r=>({...r,best:false})),id,v=>{this.chosen[2][slot.key]=v;again()}))))}
  }
  const iso=this.slots.find(q=>q.kind==='isolation');if(iso){box.append(el('div','b-opt-group',el('p','b-opt-head','隔離（沒有就不用選）'),el('div','b-opt-files',this.field(iso,'兩埠都接匹配',c))))}
  const pick=el('input');pick.type='file';pick.accept='.rfkit,.json';pick.hidden=true;pick.setAttribute('aria-label','校正件檔');pick.onchange=()=>{const f=pick.files?.[0];if(f)void this.openKit(f)};
  box.append(el('div','b-cal-links',act('儲存校正件',()=>this.saveKit(),'b-link'),act('開啟校正件',()=>pick.click(),'b-link'),pick));
  return box;
 }
 private switches(box:HTMLElement,c:Record<string,string>){box.append(el('div','b-opt-group',el('p','b-opt-head','切換項（沒有就不用選）'),el('div','b-opt-files',...this.slots.filter(q=>q.kind==='switch').map(q=>this.field(q,(this.width===2?q.ports[0]?'正向　':'反向　':'')+'埠 '+(q.ports[0]+1),c)))))}
 /** Definitions of the standards as a small file, so that a kit is typed in once. */
 private saveKit(){
  const standards=Object.fromEntries(KNOWN.map(k=>{const s=this.standards[k],f=s.kind==='file'?this.host.sources().find(v=>v.id===this.chosen[2]['known-'+k]):undefined;return [k,{kind:s.kind,...(s.kind==='model'?{values:{...Object.fromEntries(FIELDS[k].map(([key,,,,start])=>[key,s.values[key]??String(start)])),...(misfit(s)?{misfit:s.values.misfit}:{})}}:{}),...(f?{file:f.name,sha256:f.id}:{})}]}));
  download(new Blob([JSON.stringify({format:'rf-studio-kit',version:1,standards,...(this.thruDelay.trim()?{thruDelayPs:this.thruDelay}:{})},null,1)],{type:'application/json'}),'校正件.rfkit');
 }
 private async openKit(file:File){
  try{
   if(file.size>1e6)throw Error();const q=JSON.parse(await file.text()) as {format?:unknown;version?:unknown;standards?:Record<string,{kind?:unknown;values?:Record<string,unknown>;file?:unknown;sha256?:unknown}>;thruDelayPs?:unknown};if(q.format!=='rf-studio-kit'||q.version!==1||!q.standards)throw Error();
   const next=KNOWN.map(k=>{const s=q.standards![k];if(!s||!['ideal','model','file',...(k==='thru'?['unknown']:[])].includes(String(s.kind)))throw Error();const values=Object.fromEntries([...FIELDS[k].map(([key])=>key),'misfit'].flatMap(key=>{const v=s.values?.[key];if(v===undefined)return [];if(typeof v!=='string'||!Number.isFinite(number(v)))throw Error();return [[key,v]]}));return {k,kind:s.kind as Standard['kind'],values,file:s}});
   const missing:string[]=[];for(const {k,kind,values,file:s} of next){Object.assign(this.standards[k],{kind,values});if(kind==='file'){const f=this.host.sources().find(v=>v.id===s.sha256);this.chosen[2]['known-'+k]=f?.id??'';if(!f)missing.push(String(s.file??NAMES[k]))}}
   this.thruDelay=typeof q.thruDelayPs==='string'?q.thruDelayPs:'';this.render();this.host.report(missing.length?`已開啟校正件，還要匯入 ${missing.join('、')}`:'已開啟校正件');
  }catch{this.host.report('這不是校正件檔')}
 }
 private useKit(list:readonly KitDefinition[]){for(const d of list){const s=this.standards[d.kind];s.kind='model';s.values={...Object.fromEntries(FIELDS[d.kind].map(([key,,,scale])=>[key,String(Number(((d.values[key]??0)/scale).toPrecision(7)))])),...(d.misfit?{misfit:String(Number(d.misfit.toPrecision(2)))}:{})}}if(this.family!=='sol')this.family='solt';this.options=true;this.go('setup');const odd=list.filter(d=>d.misfit).map(d=>NAMES[d.kind]).join('、');this.host.report(list.map(d=>NAMES[d.kind]).join('、')+'已改用萃取出的參數'+(odd&&`，其中${odd}不合模型`))}
 // ---- running ----
 /** What is worked out one after the other: every device, and with SOL each port of it. */
 private runs():{key:string;id:string;port:number;name:string}[]{
  const files=this.files(),c=this.choices,name=(id:string)=>{const s=this.host.sources().find(q=>q.id===id);return s?shortName(s):'待測件'};if(this.family!=='sol')return this.devices.map(id=>({key:id,id,port:-1,name:name(id)}));
  const whole=this.whole(c),extra=(p:number)=>this.more[2].filter(id=>{const f=files.find(q=>q.id===id);return f?.net&&(servesBoth(f.net)||whole.length<2||(portOf(f)===1)===!!p)}),order=[c.dut,c.dut1,...this.more[2]];
  return whole.flatMap(p=>[...new Set([c[p?'dut1':'dut'],...extra(p)])].map(id=>({key:id+(p?'#2':''),id,port:p,name:name(id)+(p||whole.length>1?` 埠 ${p+1}`:'')}))).sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
 }
 private job(device=this.choices.dut,port=this.family==='sol'?0:-1):Job{
  const c=this.choices,files=this.files(),net=(id:string|undefined)=>{const n=files.find(f=>f.id===id)?.net;if(!n)throw Error('檔案已經不在專案裡');return n},pick=(s:Slot):Pick=>pickOf(s,net(c[s.key])),of=(kind:SlotKind)=>this.places(port).filter(s=>s.kind===kind&&c[s.key]).map(pick),dut=pickOf(this.places(port).find(s=>s.kind==='dut')!,net(device));
  if(this.method==='deembed')return {method:'deembed',dut,left:of('left')[0],right:of('right')[0]};if(this.method==='split')return {method:'split',dut,thru:of('thru')[0],symmetryTolerance:.05,inTime:this.inTime};
  const sw=of('switch');if(sw.length&&sw.length<this.width)throw Error(`切換項要每一埠都有，還差 ${this.width-sw.length} 個`);
  if(this.family==='trl'||this.family==='mtrl'){
   const n=this.width===4?3:1,lines=this.slots.filter(s=>s.kind==='line'),thru=this.slots.filter(s=>s.kind==='thru'),group=[thru,...Array.from({length:this.lineTotal},(_,k)=>lines.slice(k*n,k*n+n))],reflect=of('reflect');
   const eps=this.permittivity.trim()?number(this.permittivity):undefined;if(eps!==undefined&&!(eps>=1&&eps<=100))throw Error('等效介電常數要在 1 到 100 之間');
   const ohms=this.lineOhms.trim()?number(this.lineOhms):undefined;if(ohms!==undefined&&!(ohms>0&&ohms<=1000))throw Error('線的阻抗要在 0 到 1000 Ω 之間');
   return {method:this.family,dut,lines:group.map(g=>({lengthM:number(this.lengthOf(g[0].key))/1e3,picks:g.map(pick)})),reflect:Array.from({length:n},(_,k)=>[reflect[0],reflect[k+1]] as const),reflectKind:this.reflect,plane:this.plane,permittivity:eps,...(ohms===undefined?{}:{lineOhms:ohms}),...(sw.length?{switches:sw}:{})};
  }
  const define=(k:Known):Definition=>{
   const s=this.standards[k];if(!this.uses(k)||s.kind==='ideal')return {kind:'ideal'};
   if(s.kind==='unknown'){const t=this.thruDelay.trim()?number(this.thruDelay):undefined;if(t!==undefined&&!(t>=0&&t<1e6))throw Error('直通的大約延遲不是正數');return {kind:'unknown',delayPs:t}}
   if(s.kind==='file'){const n=net(this.chosen[2]['known-'+k]);return {kind:'file',picks:k==='thru'?Array.from({length:this.width===4?3:1},()=>pickOf({key:'',kind:k,ports:[0,1]},n)):(port<0?Array.from({length:this.width},(_,p)=>p):[port]).map(p=>pickOf({key:'',kind:k,ports:[n.ports===2?Math.min(p,1):n.ports===4?p:0]},n))}}
   const all=Object.fromEntries(FIELDS[k].map(([key,name,,scale,start])=>{const v=number(s.values[key]??String(start));if(!Number.isFinite(v))throw Error(`${NAMES[k]}的${name}不是數字`);return [key,v*scale]}));
   const {delayPs,lossGohmPerS,offsetZ0,...parameters}=all;return {kind:'model',offset:{delayPs,lossGohmPerS,offsetZ0},parameters};
  };
  const definitions=Object.fromEntries(KNOWN.map(k=>[k,define(k)])) as unknown as Definitions,[short,open,load]=(['short','open','load'] as const).map(of);
  if(this.family==='sol')return {method:'sol',dut,measured:{short:short[0],open:open[0],load:load[0]},definitions};
  return {method:'solt',dut,measured:{short,open,load},thru:of('thru'),definitions,isolation:of('isolation')[0],...(sw.length?{switches:sw}:{})};
 }
 /** `common` accepts the shared frequencies for every file, `agreed` for single devices. */
 private async start(common=false,stored?:CalibrationSetup,agreed:ReadonlySet<string>=new Set()){
  if(this.working)return;const runs=this.runs(),several=runs.length>1,ports=[...new Set(runs.map(r=>r.port))];let jobs:Job[];try{if(!runs.length)throw Error('還沒有選檔案');jobs=ports.map(p=>this.job(runs.find(r=>r.port===p)!.id,p))}catch(e){this.host.report('不能校正：'+(e as Error).message);return}
  const odd=(nets:readonly NetworkView[])=>{const z=nets[0].z0[0]?.re;return nets.some(n=>n.z0.some(v=>v.re!==z||v.im!==0))};
  // With several devices only the standards have to agree first; a device that does not fit is set aside by itself.
  for(const [k,job] of jobs.entries()){
   const nets=[...new Set(jobPicks(job).filter(p=>!several||p!==job.dut).map(p=>p.network))],grid=commonGrid(nets).hz.length;
   if(odd(nets)){this.explain(nets,'z0',grid,ports[k]);return}
   if(!grid||!common&&nets.some(n=>n.freqHz.length!==grid)){this.explain(nets,'grid',grid,ports[k]);return}
  }
  // The files found by their names stay chosen, so that adding the result to the project does not disturb them.
  const turn=++this.turn,pinned=this.pinned();for(const [k,id] of Object.entries(this.choices))if(id)this.chosen[this.width][k]=id;const live=this.work(this.take());this.working=true;this.progress='';this.drawSide();
  const pause=()=>new Promise<void>(r=>setTimeout(r)),solved:Record<string,DeviceResult>={},out:Device[]=[],ideal=KNOWN.filter(k=>this.uses(k)&&this.standards[k].kind==='ideal').map(k=>NAMES[k]);
  try{
   for(const [k,{key:id,id:file,port,name}] of runs.entries()){
    const one=withDevice(jobs[ports.indexOf(port)],this.job(file,port).dut),all=[...new Set(jobPicks(one).map(p=>p.network))],shared=commonGrid(all).hz.length,short=common&&!(stored?.solved&&!stored.solved[id])||agreed.has(id);
    if(several){this.progress=`　${k+1} / ${runs.length}`;if(this.view==='setup')this.drawSide()}
    const aside=(reason:string,retry?:Device['retry'])=>out.push({id,name,port,reason,...(retry?{retry}:{})});
    if(several&&odd(all)){aside('參考阻抗和標準件不同');continue}
    if(several&&!shared){aside('和標準件沒有相同的頻率點');continue}
    if(several&&!short&&all.some(n=>n.freqHz.length!==shared)){aside(`頻率點和標準件不一樣，相同的有 ${shared} 點`,{label:`只用相同的 ${shared} 點`,run:()=>void this.start(common,undefined,new Set([...agreed,id]))});continue}
    try{
     const o=await runCalibration(one,pause);if(turn!==this.turn||this.host.calibration()!==this.kept)return;
     if(!o.rows.some(r=>'s' in r)){const why=o.rows.find(r=>'reason' in r);throw Error('沒有任何頻率解得出來。'+(why&&'reason' in why?why.reason:''))}
     const check=resultCheck(o,k?4:24),old=stored?.solved?.[id];solved[id]={common:short,check};
     out.push({id,name,port,outcome:o,info:this.describe(one,o,file,port,name,ideal,()=>void this.start(common,undefined,agreed),old&&checkDistance(check,old.check))});
    }catch(e){if(!several)throw e;aside((e as Error).message)}
   }
   if(turn!==this.turn||this.host.calibration()!==this.kept)return;
   if(!out.some(d=>d.outcome)&&!several)return;
   this.solved={live,pinned:ordered(pinned),setup:stored??{...pinned,...(Object.keys(solved).length?{solved}:{})}};this.result.set(out);this.go('result');
  }catch(e){this.host.report('校正失敗：'+(e as Error).message)}finally{if(turn===this.turn){this.working=false;if(this.view==='setup')this.drawSide()}}
 }
 /** What the lines themselves say about the switch terms. */
 private switching(o:Outcome):Alert|undefined{
  const q=o.switching;if(!q||q.verdict==='fine')return undefined;const by=`${(q.spread*100).toPrecision(2)}%`;
  if(q.verdict==='missing')return {say:`直通和傳輸線的兩個方向差 ${by}，可能少了切換項；結果的誤差也會是百分之幾`};
  if(q.verdict==='worse')return {say:`用了切換項，兩個方向反而更對不上（差 ${by}）；檔案可能不對，或儀器已經處理過`};
  const [a,b]=this.slots.filter(s=>s.kind==='switch').map(s=>s.key),c=this.choices,fix=this.width===2&&a&&b?{label:'對調再算',run:()=>{const [x,y]=[c[a],c[b]];this.chosen[2][a]=y;this.chosen[2][b]=x;void this.start(true)}}:undefined;
  return {say:'正向和反向的切換項看起來放反了',...(fix?{fix}:{})};
 }
 /** Every file that went into a result, once. */
 private used(device:string,port:number):{name:string;sha256:string}[]{
  const c=this.choices,ids=new Set([...this.places(port).map(s=>s.kind==='dut'?device:c[s.key]),...KNOWN.filter(k=>this.uses(k)&&this.standards[k].kind==='file').map(k=>this.chosen[2]['known-'+k])]);
  return this.host.sources().filter(s=>ids.has(s.id)).map(s=>({name:sourceLabel(s),sha256:s.id}));
 }
 /** What the result rests on, for the head of the exported file. */
 private assumed(job:Job,device:string,port:number):string[]{
  const c=this.choices,name=(id:string|undefined)=>{const f=this.host.sources().find(s=>s.id===id);return f?sourceLabel(f):''},z=job.dut.network.z0[0]?.re;
  const known=KNOWN.filter(k=>this.uses(k)).map(k=>{const s=this.standards[k];return NAMES[k]+' '+(s.kind==='ideal'?'理想值':s.kind==='unknown'?'未知，只假設兩個方向相同':s.kind==='file'?name(this.chosen[2]['known-'+k]):FIELDS[k].map(([key,label,unit,,start])=>`${label}=${s.values[key]??start} ${unit}`).join(' ')+(misfit(s)&&`（${misfit(s)}，不合模型）`))});
  const lines='lines' in job?[`長度：${job.lines.map(l=>Number((l.lengthM*1e3).toPrecision(6))+' mm').join('、')}；參考面：${job.plane==='thru-ends'?'直通的兩端':'直通的正中央'}；線的阻抗：${job.lineOhms===undefined?'當作和參考阻抗相同':job.lineOhms+' Ω'}；等效介電常數：${job.permittivity??'從線算出'}`]:[];
  return [`參考阻抗 ${z} Ω（檔案寫的）`,...(known.length?['標準件：'+known.join('；')]:[]),...lines,...(job.method==='solt'&&!this.unknownThru?[job.isolation?'隔離：已扣除':'隔離：沒有扣除']:[]),...(job.method==='deembed'||job.method==='split'||job.method==='sol'?[]:['switches' in job&&job.switches?'切換項：已使用':'切換項：沒有提供']),...this.places(port).filter(s=>s.kind==='dut'||c[s.key]).map(s=>`${this.label(s).replace('　',' ')}：${name(s.kind==='dut'?device:c[s.key])}`)];
 }
 private describe(job:Job,o:Outcome,id:string,port:number,name:string,ideal:string[],redo:()=>void,moved?:number):ResultInfo{
  const alert=o.cut&&o.cut.waves<3?{say:`直通板偏短，在最高頻只有 ${o.cut.waves.toPrecision(2)} 個波長（建議 3 個以上），左右可能分不乾淨`,...(this.width===2?{fix:{label:'當作左右一樣再算',run:()=>{this.apart=false;void this.start(true)}}}:{})}:this.switching(o);
  const grown=lossGrowth(job),poor=KNOWN.filter(k=>this.uses(k)&&misfit(this.standards[k]));
  return {job,title:this.family==='deembed'?'扣除完成':'校正完成',name,method:(this.unknownThru?'SOLR':METHODS.find(([m])=>m===this.family)![1])+(this.width===4?' 四埠':''),notes:[...(o.cut?[`直通板中間 ${o.cut.ohms.toFixed(1)} Ω，全長延遲 ${(o.cut.delaySeconds*1e12).toFixed(0)} ps`,...(o.cut.resampled?['頻率不是等距從一格開始，分治具時重新取樣；待測件沒有補點']:[])]:[]),...(o.permittivity?[`等效介電常數 ${o.permittivity.toFixed(2)}${this.permittivity.trim()?'':'（從線算出）'}`]:[]),...(ideal.length?[ideal.join('、')+'當作理想標準件']:[]),...(job.method==='sol'&&servesBoth(job.dut.network)?['SOL 只修正這一埠的反射；待測件另一埠接的東西和穿透要用 SOLT']:[]),...((this.unknownThru||'lines' in job)&&!('switches' in job)?['沒有切換項，儀器要已經處理過']:[]),...(job.method==='trl'&&job.reflect.some(([a,b])=>a.network!==b.network)?['反射是兩個一埠檔，少了兩埠之間的量測；和同時量兩埠的 S2P 比，結果可能差到百分之幾']:[]),...('lineOhms' in job&&job.lineOhms?[`線的阻抗當作 ${job.lineOhms} Ω`]:[])],assumed:this.assumed(job,id,port),files:this.used(id,port),redo,alerts:[...(alert?[alert]:[]),...(poor.length?[{say:poor.map(k=>`${NAMES[k]}的參數${misfit(this.standards[k])}`).join('，')+'，結果可能不準'}]:[]),...(grown>=2?[{say:`參考面在直通兩端，兩條線接頭的差異會放大約 ${grown.toPrecision(2)} 倍，變成損耗誤差；換長一點的線可以減少`,fix:{label:'改用正中央再算',run:()=>{this.plane='thru-midpoint';void this.start(true)}}}]:[]),...(moved!==undefined&&!(moved<1e-9)?[{say:`重新計算後和存檔時不一樣${Number.isFinite(moved)?`，最多差 ${moved.toPrecision(2)}`:''}；可能是軟體更新過`}]:[])]};
 }
 /** Why the files do not go together, as a table, with the way out as the main button. */
 private explain(nets:readonly NetworkView[],what:'grid'|'z0',common:number,port=-1){
  const c=this.choices,rows=[...this.places(port).filter(s=>c[s.key]).map(s=>({name:this.label(s),id:c[s.key]})),...KNOWN.filter(k=>this.uses(k)&&this.standards[k].kind==='file').map(k=>({name:NAMES[k]+'標準件',id:this.chosen[2]['known-'+k]??''}))],net=(id:string)=>this.host.parsed(id)?.net;
  const value=(n:NetworkView)=>what==='z0'?(n.z0[0]?.re??0)+' Ω':n.freqHz.length+' 點',tally=new Map<string,number>();for(const n of nets)tally.set(value(n),(tally.get(value(n))??0)+1);
  const usual=[...tally].sort((a,b)=>b[1]-a[1])[0][0],table=el('div','b-fail-table'),used=new Set<string>();
  for(const r of rows){const n=net(r.id);if(!n||used.has(r.id))continue;used.add(r.id);const f=this.host.sources().find(s=>s.id===r.id),odd=value(n)!==usual;table.append(el('div','',el('b','',r.name),el('span','',f?shortName(f):''),el('span','',frequencyRange(n.freqHz.at(0)??0,n.freqHz.at(n.freqHz.length-1)??0)),el('span',odd?'odd':'',value(n))))}
  const odd=rows.find(r=>{const n=net(r.id);return n&&value(n)!==usual});
  const say=what==='z0'?`「${odd?.name??''}」的參考阻抗和其他檔案不同。先到「分析」的「矩陣數值」換成一樣的。`:common?(odd?`「${odd.name}」是 ${value(net(odd.id)!)}，其他檔案是 ${usual}。`:'點數一樣，但頻率不同。'):'這些檔案沒有任何相同的頻率點。軟體不會用猜的補點，請用同樣的頻率設定重新量測。';
  refill(this.fail,el('div','',el('h1','',what==='z0'?'還不能校正：參考阻抗不一樣':'還不能校正：頻率點不一樣'),el('p','b-note',say),table,el('div','b-actions',...(what==='grid'&&common?[act(`只用共同的 ${common} 點`,()=>void this.start(true),'b-primary')]:[]),act('回去換檔案',()=>this.go('setup'),'b-link'))));
  this.go('fail');
 }
}
