import {defaults,unzoomed,validateSettings,type Plot,type Axis} from '../model/plot';
import {EXTRA_KEYS,FILL_ZERO} from '../model/trace-extra';
import {movePlot} from '../model/plot-view';
import {appendMarker,markerNumbers,type Marker} from '../model/marker';
import {axisForNewTrace,fillLeft,changeQuantity} from '../model/rf-axis-policy';
import {validateProjectionVersion,type ProjectionVersion} from '../model/projection-version';

type Trace=Plot['traces'][number];
export type PlotPatch=Partial<Pick<Plot,'title'|'kind'|'grid'|'settings'|'tile'|'aspectRatio'|'inset'|'insets'|'figure'>>;
const plotPatchKeys=new Set(['title','kind','grid','settings','tile','aspectRatio','inset','insets','figure']);
export type TracePatch=Partial<Pick<Trace,'name'|'color'|'axis'|'hidden'|'width'|'dash'|'display'|'symbol'|'hollow'|'pointSize'|'pointCount'|'pointFill'|'pointEdge'|'error'|'fill'|'bins'|'map'|'bar'>>;
const tracePatchKeys=new Set(['name','color','axis','hidden','width','dash','display','symbol','hollow','pointSize','pointCount','pointFill','pointEdge',...EXTRA_KEYS]);

/** Explicit synchronous plot lifecycle commands. No DOM, cache or history effects. */
export type PlotCommand =
 | {type:'add';plot:Plot}
 | {type:'duplicate';id:string;newId:string}
 | {type:'remove';id:string}
 | {type:'move';id:string;direction:-1|1}
 | {type:'replace';plots:readonly Plot[]}
 | {type:'plot-edit';plotId:string;patch:PlotPatch}
 | {type:'plot-sync-x';plotIds:readonly string[];axis:Axis;linkGroup?:string}
 | {type:'plot-unlink-x';plotId:string}
 | {type:'trace-add';plotId:string;trace:Trace}
 | {type:'trace-edit';plotId:string;traceId:string;patch:TracePatch;/** More curves that get the same. */also?:readonly string[]}
 | {type:'trace-projection';plotId:string;traceId:string;version:ProjectionVersion|undefined}
 /** Show another parameter or format of the same file; style, name and markers stay with the curve. */
 | {type:'trace-view';plotId:string;traceId:string;param:string;mode:string}
 | {type:'trace-remove';plotId:string;traceId:string;also?:readonly string[]}
 /** The curve takes this place among the others; the last one is drawn on top. */
 | {type:'trace-order';plotId:string;traceId:string;to:number}
 | {type:'trace-transfer';plotId:string;traceId:string;targetId:string;move:boolean}
 | {type:'marker-add';plotId:string;traceId:string;index:number}
 | {type:'marker-update';plotId:string;slot:number;expected:Marker;index:number}
 | {type:'marker-remove';plotId:string;slot:number;expected:Marker};

/** Construct a detached candidate. Replace is reserved for a staged source
 * rebind and may not alter plot identity, membership or order. */
export function applyPlotCommand(current:readonly Plot[],command:PlotCommand):Plot[]{
 const plots=structuredClone([...current]);
 const locate=(id:string)=>{const index=plots.findIndex(p=>p.id===id);if(index<0)throw Error('曲線圖不存在');return index;};
 const ensureNew=(id:string)=>{if(plots.some(p=>p.id===id))throw Error('曲線圖識別重複');};
 const findTrace=(p:Plot,id:string)=>{const index=p.traces.findIndex(t=>t.id===id);if(index<0)throw Error('曲線不存在');return index;};
 // A zoom belonged to the curves that were there; limits that were typed stay.
 const refit=(p:Plot)=>{if(p.kind!=='xy')return;fillLeft(p);const s=p.settings;if(s)for(const k of ['x','left','right'] as const)s[k]=unzoomed(s[k])};
 const pruneInsetTrace=(p:Plot,id:string)=>{
  for(const t of p.traces)if(t.fill?.to===id)delete t.fill;
  const keep=(i:NonNullable<Plot['inset']>)=>{if(i.traceIds===undefined)return true;i.traceIds=i.traceIds.filter(v=>v!==id);return i.traceIds.length>0;};
  if(p.inset&&!keep(p.inset))delete p.inset;
  if(p.insets){p.insets=p.insets.filter(keep);if(!p.insets.length)delete p.insets;}
 };
 const checkMarker=(p:Plot,slot:number,expected:Marker)=>{
  const m=Number.isSafeInteger(slot)&&slot>=0?p.markers[slot]:undefined;
  if(!m||m.traceId!==expected.traceId||m.index!==expected.index||m.number!==expected.number)throw Error('標記不存在或已變更');
  return m;
 };
 switch(command.type){
  case 'add':ensureNew(command.plot.id);plots.push(structuredClone(command.plot));return plots;
  case 'duplicate':{
   const i=locate(command.id);ensureNew(command.newId);
   const p=structuredClone(plots[i]);p.id=command.newId;delete p.xLink;delete p.figure;p.title+=' 副本';plots.push(p);return plots;
  }
  case 'remove':plots.splice(locate(command.id),1);for(const p of plots){if(!p.figure)continue;p.figure.plotIds=p.figure.plotIds.filter(id=>id!==command.id);if(!p.figure.plotIds.length)delete p.figure;}return plots;
  case 'move':
   locate(command.id);if(command.direction!==-1&&command.direction!==1)throw Error('曲線圖排序方向錯誤');
   return movePlot(plots,command.id,command.direction);
  case 'replace':
   if(command.plots.length!==plots.length||command.plots.some((p,i)=>p.id!==plots[i].id))throw Error('替換不得改變曲線圖識別或順序');
   return structuredClone([...command.plots]);
  case 'plot-unlink-x':{delete plots[locate(command.plotId)].xLink;return plots;}
  case 'plot-sync-x':{
   if(command.plotIds.length<2||new Set(command.plotIds).size!==command.plotIds.length)throw Error('至少選取兩張不同曲線圖');
   if(command.axis.min===undefined||command.axis.max===undefined)throw Error('同步須明示 X 軸範圍');
   const ids=new Set(command.plotIds);if(command.linkGroup!==undefined){if(!/^[-a-zA-Z0-9_]{1,128}$/.test(command.linkGroup))throw Error('無效聯動群組');for(const p of plots)if(p.xLink===command.linkGroup&&!ids.has(p.id))delete p.xLink;}
   for(const id of command.plotIds){const p=plots[locate(id)];if(p.kind!=='xy')throw Error('僅支援 XY 曲線圖同步');const settings=structuredClone(p.settings??defaults());settings.x=structuredClone(command.axis);validateSettings(settings);p.settings=settings;if(command.linkGroup!==undefined)p.xLink=command.linkGroup;else delete p.xLink;}
   return plots;
  }
  case 'plot-edit':{
   const p=plots[locate(command.plotId)];
   if(Object.keys(command.patch).some(key=>!plotPatchKeys.has(key)))throw Error('不允許修改曲線圖識別或資料引用');
   const before=JSON.stringify((p.settings??defaults()).x),group=p.xLink;
   Object.assign(p,structuredClone(command.patch));
   if(p.kind!=='xy'){delete p.xLink;delete p.inset;delete p.insets;}
   if(p.xLink&&group&&before!==JSON.stringify((p.settings??defaults()).x)){
    const axis=(p.settings??defaults()).x;
    if(axis.min===undefined||axis.max===undefined){for(const q of plots)if(q.xLink===group)delete q.xLink;}
    else for(const q of plots)if(q.id!==p.id&&q.xLink===group&&q.kind==='xy'){const settings=structuredClone(q.settings??defaults());settings.x=structuredClone(axis);validateSettings(settings);q.settings=settings;}
   }
   for(const k of ['settings','tile','aspectRatio','inset','insets','figure'] as const)if(p[k]===undefined)delete p[k];
   return plots;
  }
  case 'trace-add':{
   const p=plots[locate(command.plotId)];
   if(p.traces.some(t=>t.id===command.trace.id))throw Error('曲線識別重複');
   delete p.xLink;p.traces.push(structuredClone(command.trace));return plots;
  }
  case 'trace-edit':{
   const p=plots[locate(command.plotId)];
   if(Object.keys(command.patch).some(key=>!tracePatchKeys.has(key)))throw Error('不允許修改曲線來源或識別');
   for(const id of [command.traceId,...command.also??[]]){const t=p.traces[findTrace(p,id)];Object.assign(t,structuredClone(command.patch));for(const k of EXTRA_KEYS)if(t[k]===undefined)delete t[k]}return plots;
  }
  case 'trace-projection':{
   const p=plots[locate(command.plotId)],t=p.traces[findTrace(p,command.traceId)];
   if(p.kind!=='xy'||t.derivation||!['db','mag','phase','re','im'].includes(t.mode))throw Error('僅原始 RF 直角座標曲線可切換投影版本');
   const v=validateProjectionVersion(command.version,t.mode);
   if(v===undefined)delete t.projectionVersion;else t.projectionVersion=v;
   return plots;
  }
  case 'trace-view':{
   const p=plots[locate(command.plotId)],t=p.traces[findTrace(p,command.traceId)];
   if(t.derivation)throw Error('運算得到的曲線不能改資料');
   if(t.mode.startsWith('table:')!==command.mode.startsWith('table:'))throw Error('資料格式與檔案不符');
   if(!command.mode.startsWith('table:'))t.projectionVersion=validateProjectionVersion(2,command.mode);
   t.param=command.param;if(p.kind==='xy'&&command.mode!==t.mode)changeQuantity(p,t,command.mode);else t.mode=command.mode;delete p.xLink;return plots;
  }
  case 'trace-transfer':{
   const from=plots[locate(command.plotId)],to=plots[locate(command.targetId)];
   if(from===to||from.kind!==to.kind||typeof command.move!=='boolean')throw Error('請選擇另一張相同類型曲線圖');
   const i=findTrace(from,command.traceId),trace=structuredClone(from.traces[i]),oldId=trace.id;
   let id=oldId,n=1;while(to.traces.some(t=>t.id===id))id=oldId+'-copy-'+n++;
   trace.id=id;if(trace.fill&&trace.fill.to!==FILL_ZERO)delete trace.fill;
   if(to.kind==='xy'){if(axisForNewTrace(to.traces,trace.mode,trace.axis)==='right')trace.axis='right';else delete trace.axis}
   to.traces.push(trace);delete to.xLink;
   for(const m of from.markers.filter(m=>m.traceId===oldId))appendMarker(to.markers,id,m.index);
   if(command.move){const labels=markerNumbers(from.markers);from.markers.forEach((m,k)=>{if(m.number===undefined)m.number=labels[k]});from.traces.splice(i,1);pruneInsetTrace(from,oldId);refit(from);from.markers=from.markers.filter(m=>m.traceId!==oldId);delete from.xLink;}
   return plots;
  }
  case 'trace-remove':{
   const p=plots[locate(command.plotId)];
   delete p.xLink;for(const id of new Set([command.traceId,...command.also??[]])){p.traces.splice(findTrace(p,id),1);pruneInsetTrace(p,id);p.markers=p.markers.filter(m=>m.traceId!==id)}
   refit(p);return plots;
  }
  case 'trace-order':{
   const p=plots[locate(command.plotId)],[t]=p.traces.splice(findTrace(p,command.traceId),1);
   if(!Number.isSafeInteger(command.to)||command.to<0||command.to>p.traces.length)throw Error('曲線順序錯誤');p.traces.splice(command.to,0,t);return plots;
  }
  case 'marker-add':{
   const p=plots[locate(command.plotId)];findTrace(p,command.traceId);
   if(!Number.isSafeInteger(command.index)||command.index<0)throw Error('標記設定錯誤');
   appendMarker(p.markers,command.traceId,command.index);return plots;
  }
  case 'marker-update':{
   const p=plots[locate(command.plotId)],m=checkMarker(p,command.slot,command.expected);
   if(!Number.isSafeInteger(command.index)||command.index<0)throw Error('標記設定錯誤');
   m.index=command.index;return plots;
  }
  case 'marker-remove':{
   const p=plots[locate(command.plotId)];checkMarker(p,command.slot,command.expected);
   p.markers.splice(command.slot,1);return plots;
  }
 }
}
