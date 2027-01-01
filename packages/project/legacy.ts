import {legacyMarkerNumber} from '../model/marker';
import {migrateLegacyAppearance,migrateLegacyPointStyle,migrateLegacySmithAppearance} from './legacy-style';
import {validateRfRadius} from '../model/rf-radius';
import {validateOverviewColumns,validateTileLayout,validateAspectRatio} from '../model/plot-view';
import {inspectLegacy} from './archive';
import {sha256,Source} from '../model/source';
import type {Plot} from '../model/plot';
import {defaults,validateSettings,Axis} from '../model/plot';
import {parseTable} from '../parsers/table';
import {validatePlots} from './workspace';
import {reconstructLegacyRF} from './legacy-rf';
import {index} from '../model/network';
import {checkSourceSizes,LIMITS} from '../model/source-policy';
/** Conservative migration of the actual V0.49 stores; reconstructed sources are not original measurement bytes. */
export async function migrateLegacy(raw:unknown,original:ArrayBuffer){
 inspectLegacy(raw);const a=raw as any;const pages=a.format==='RF Studio Multi Plot'?a.pages:[{name:'曲線圖 1',snapshot:a}];const overviewColumns=validateOverviewColumns(a.format==='RF Studio Multi Plot'?a.layout:undefined);const hash=await sha256(original),sources:Source[]=[],plots:Plot[]=[];const map=new Map<string,Source>();
 /** What the person called it, and that it is not the measured file itself. */
 const calm=(v:unknown)=>typeof v==='string'?v.replace(/[\u0000-\u001f\\/:*?"<>|]/g,' ').trim().slice(0,60):'',from=(fi:number,si:number)=>{const f=a.data[fi],base=calm(f.name.replace(/\.[a-z0-9]{1,5}$/i,''))||`表格 ${fi+1}`;return f.sheets.length>1?`${base} ${calm(f.sheets[si].name)||si+1}`:base};
 const named=(name:string)=>{const at=name.lastIndexOf('.'),full=(n:number)=>`${name.slice(0,at)}（舊專案重建${n>1?' '+n:''}）${name.slice(at)}`;let n=1;while(sources.some(s=>s.name===full(n)))n++;return full(n)};
 async function addSource(name:string,text:string){const bytes=new TextEncoder().encode(text).buffer,id=await sha256(bytes);let s=map.get(id);if(!s){checkSourceSizes([...sources.map(s=>s.bytes.byteLength),bytes.byteLength]);if(sources.reduce((sum,s)=>sum+s.bytes.byteLength,bytes.byteLength)>LIMITS.legacyBytes/4)throw Error('遷移專案超過 JSON 原始資料容量限制');s={id,name:named(name),bytes};map.set(id,s);sources.push(s)}else if(s.name.split('.').at(-1)!==name.split('.').at(-1))throw Error('重建資料格式衝突');return s}
 async function source(name:string,cols:string[],rows:(number|null)[][]){const csv=(v:string)=>'"'+v.replace(/"/g,'""')+'"';const text=cols.map(csv).join(',')+'\n'+rows.map(r=>r.map(v=>v===null?'':String(v)).join(',')).join('\n');parseTable(text);return addSource(name+'.csv',text)}
 const tables:Source[][]=[];for(const [fi,f] of a.data.entries()){const arr:Source[]=[];for(const [si,sh] of f.sheets.entries()){if(!sh.cols.length||new Set(sh.cols).size!==sh.cols.length||sh.cols.some((c:string)=>!c.trim()||c!==c.trim()))throw Error('舊資料欄名無法無損轉換');let index='__legacy_row__';while(sh.cols.includes(index))index+='_' ;arr.push(await source(from(fi,si)+' 表格',[...sh.cols,index],sh.rows.map((r:(number|null)[],i:number)=>[...r,i])))}tables.push(arr)}
 const rfCache=new Map<string,{source:Source;rf:ReturnType<typeof reconstructLegacyRF>}>();
 const modes=['xy','smith','polar'] as const;
 const warnings=['來源 CSV 與 RI SnP 由舊工作區內嵌資料重建，不是原始量測檔案。','保留支援範圍內的曲線、標記、座標與配置；舊版完整外觀、指定點數、圖例自由位置等未完整移植；支援的基本 XY／RF 外觀、Smith 格線、點樣式、圖例樣式與 RF 半徑已轉換。','請保留原始 .rfplot.json；本工具不修改它。'];
 const warn=(v:string)=>{if(!warnings.includes(v))warnings.push(v)};
for(const [pi,page] of pages.entries()){
 const snap=page.snapshot,st=snap.settings??{},stores=snap.stores;
 if(!modes.includes(snap.mode)||!stores||modes.some(k=>!Array.isArray(stores[k]?.curves)||!Array.isArray(stores[k]?.markers)))throw Error('舊曲線或圖型格式錯誤');
 const active=snap.mode as typeof modes[number];const selected=[active,...modes.filter(k=>k!==active&&(stores[k].curves.length||stores[k].markers.length))];const split=selected.length>1;
 if(!selected.includes('xy')&&(page.extras?.lines?.length||page.extras?.notes?.length))throw Error('舊工作區有 XY 註解但無 XY 曲線圖');
 if(split)warnings.push(`舊分頁 ${pi+1} 的各圖型已拆為獨立曲線圖，未捨棄非目前圖型。`);
 for(const kind of selected){const old=stores[kind];const plotId=kind===active?`legacy-${pi+1}`:`legacy-${pi+1}-${kind}`;
 if(kind!=='xy'){
 const grid=st.rfGrid??'z';if(!['z','y','zy'].includes(grid))throw Error('舊 Smith 格線設定錯誤');
 const title=st[kind==='smith'?'rfTitleSmith':'rfTitlePolar'];const p:Plot={id:plotId,title:split?`${page.name} · ${kind==='smith'?'Smith':'Polar'}`:typeof title==='string'&&title?title:page.name,kind,grid,traces:[],markers:[],settings:defaults()};
 const cfg=p.settings!;if(st.rfRadius!==undefined&&st.rfRadius!==0){validateRfRadius(st.rfRadius);cfg.rfRadius=kind==='smith'?Math.max(1,st.rfRadius):st.rfRadius;validateRfRadius(cfg.rfRadius,kind);}if(st.legend===false)cfg.legend='none';else if(['bottom','top-left','top-right','bottom-left','bottom-right'].includes(st.legendPos))cfg.legend=st.legendPos;
 migrateLegacyAppearance(cfg,st,false,warn);if(kind==='smith')migrateLegacySmithAppearance(cfg,st,warn);
 const refs:{rf:ReturnType<typeof reconstructLegacyRF>;i:number;j:number}[]=[];
 for(const [ci,c] of old.curves.entries()){
 const sh=a.data[c.source]?.sheets[c.sheet];if(!sh||!Number.isSafeInteger(c.source)||!Number.isSafeInteger(c.sheet)||typeof c.name!=='string'||!/^#[0-9a-f]{6}$/i.test(c.color)||!Number.isFinite(c.width)||c.width<.2||c.width>10||!['',undefined,'6 4','2 3','8 3 2 3'].includes(c.dash)||c.z0!==sh.z0)throw Error('舊 RF 曲線設定或 Z0 不一致');
 const key=`${c.source}:${c.sheet}`;let cached=rfCache.get(key);if(!cached){const rf=reconstructLegacyRF(sh),source=await addSource(`${from(c.source,c.sheet)}.s${rf.ports}p`,rf.text);cached={rf,source};rfCache.set(key,cached)}
 const q=cached.rf.parameters.get(c.rfParam);if(!q||q.x!==c.x||q.y!==c.y||(kind==='smith'&&q.i!==q.j))throw Error('舊 RF 參數或實虛部欄位不一致');
 refs.push({rf:cached.rf,i:q.i,j:q.j});p.traces.push({id:`legacy-t${ci+1}`,sourceId:cached.source.id,param:`${q.i},${q.j}`,mode:'re',name:c.name,color:c.color,width:c.width,hidden:!!c.hidden,dash:({'6 4':'5 3','2 3':'1 3','8 3 2 3':'8 3 1 3'} as Record<string,string>)[c.dash]??'',...migrateLegacyPointStyle(c,st,false,warn)});
 }
 for(const m of old.markers){const r=refs[m.curveIndex],t=p.traces[m.curveIndex];if(!r||!t||!Number.isFinite(m.f)||!Number.isFinite(m.x)||!Number.isFinite(m.y))throw Error('舊 RF 標記格式錯誤');const n=r.rf.network,k=n.freqHz.indexOf(m.f);if(k<0)throw Error('舊 RF 標記頻率無法對應');const off=index(n,k,r.i,r.j);if(n.data[off]!==m.x||n.data[off+1]!==m.y)throw Error('舊 RF 標記複數值無法對應');p.markers.push({traceId:t.id,index:k,...(m.id===undefined?{}:{number:legacyMarkerNumber(m.id)})})}
 applyExtras(p,page.extras,false);validateSettings(cfg);plots.push(p);continue;
 }
 if(st.kind&&!['line','scatter'].includes(st.kind))throw Error('不支援的舊 XY 曲線圖類型');const p:Plot={id:plotId,title:split?`${page.name} · XY`:typeof st.title==='string'&&st.title?st.title:page.name,kind:'xy',grid:'z',traces:[],markers:[],settings:defaults()};const cfg=p.settings!;const axis=(scale:unknown,min:unknown,max:unknown):Axis=>{const out:Axis={scale:scale==='log'?'log':'linear'};if(scale!==undefined&&!['linear','log'].includes(String(scale)))throw Error('不支援的舊座標比例');for(const [k,v] of [['min',min],['max',max]] as const)if(v!==undefined&&v!==''){if((typeof v!=='number'&&typeof v!=='string')||!Number.isFinite(Number(v)))throw Error('舊座標範圍錯誤');out[k]=Number(v)}return out};cfg.x=axis(st.xScale,st.xmin,st.xmax);cfg.left=axis(st.yScale,st.ymin,st.ymax);cfg.right=axis(st.y2Scale,st.y2min,st.y2max);if(st.legend===false)cfg.legend='none';else if(['bottom','top-left','top-right','bottom-left','bottom-right'].includes(st.legendPos))cfg.legend=st.legendPos;
 migrateLegacyAppearance(cfg,st,true,warn);
 const rowsByTrace:{x:number|null;y:number|null}[][]=[];for(const [ci,c] of old.curves.entries()){const sh=a.data[c.source]?.sheets[c.sheet];if(!sh||![c.x,c.y].every(v=>Number.isSafeInteger(v)&&v>=0&&v<sh.cols.length)||!Number.isFinite(c.scale)||c.scale<=0||typeof c.name!=='string'||!/^#[0-9a-f]{6}$/i.test(c.color)||!Number.isFinite(c.width)||c.width<.2||c.width>10||!['',undefined,'6 4','2 3','8 3 2 3'].includes(c.dash)||![undefined,'left','right'].includes(c.axis))throw Error('舊曲線設定無效或不支援');const values=sh.rows.map((r:(number|null)[])=>({x:r[c.x]===null?null:r[c.x]!/c.scale,y:r[c.y]}));if(values.some((r:{x:number|null})=>r.x!==null&&!Number.isFinite(r.x)))throw Error('舊曲線縮放超出數值範圍');rowsByTrace.push(values);let sid=tables[c.source][c.sheet].id,x=c.x,y=c.y;if(c.scale!==1){const label=sh.cols[c.x]+` / ${c.scale}`,yl=sh.cols[c.y]===label?'Y '+sh.cols[c.y]:sh.cols[c.y];sid=(await source(`${from(c.source,c.sheet)} ${calm(c.name)||'曲線'}`,[label,yl,'__legacy_index__'],values.map((r:{x:number|null;y:number|null},i:number)=>[r.x,r.y,i]))).id;x=0;y=1}p.traces.push({id:`legacy-t${ci+1}`,sourceId:sid,param:String(y),mode:`table:0:${x}`,name:c.name,color:c.color,width:c.width,axis:c.axis??'left',hidden:!!c.hidden,dash:({'6 4':'5 3','2 3':'1 3','8 3 2 3':'8 3 1 3'} as Record<string,string>)[c.dash]??'',...migrateLegacyPointStyle(c,st,st.kind==='scatter',warn)})}
 for(const m of old.markers){const rows=rowsByTrace[m.curveIndex],trace=p.traces[m.curveIndex];if(!rows||!trace||!Number.isFinite(m.x)||!Number.isFinite(m.y))throw Error('舊標記資料錯誤');const index=rows.findIndex(r=>r.x===m.x&&r.y===m.y);if(index<0)throw Error('舊標記不是可識別的原始資料點，拒絕遷移');p.markers.push({traceId:trace.id,index,...(m.id===undefined?{}:{number:legacyMarkerNumber(m.id)})})}
 applyExtras(p,page.extras,true);validateSettings(cfg);plots.push(p)}}
 validatePlots(plots,sources);let plotView:string|undefined;if(a.format==='RF Studio Multi Plot'&&a.active!==undefined){if(!Number.isSafeInteger(a.active)||a.active<0||a.active>=pages.length)throw Error('舊 active 分頁索引錯誤');plotView=`legacy-${a.active+1}`;}return {sources,plots,overviewColumns,plotView,originalHash:hash,warnings}
}
function applyExtras(p:Plot,ex:any,xy:boolean){if(!ex)return;const cfg=p.settings!;if(ex.ratio!==undefined&&ex.ratio!==0){validateAspectRatio(ex.ratio);p.aspectRatio=ex.ratio;}if(ex.span!==undefined||ex.height!==undefined){const tile={span:ex.span??1,minHeight:ex.height??0};validateTileLayout(tile);p.tile=tile;}if(!Array.isArray(ex.lines)||!Array.isArray(ex.notes))throw Error('舊註解格式錯誤');if(!xy)return;cfg.references=ex.lines.map((l:any)=>{if(!['x','y'].includes(l.axis))throw Error('舊參考線設定錯誤');return {axis:l.axis==='x'?'x':'left',value:l.value}});cfg.notes=ex.notes.map((n:any)=>({x:n.x,y:n.y,text:n.text}))}
