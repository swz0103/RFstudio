import type {NetworkView} from '../model/network';
export type DeviceEvidence={serial:string;referenceSerial:string;plane:string;referencePlane:string;record:string;kind:string};
function sameSamples(a:NetworkView,b:NetworkView){
 if(a.ports!==b.ports||a.freqHz.length!==b.freqHz.length||a.data.length!==b.data.length)return false;
 for(const k of ['freqHz','mask','data'] as const){
  if(a[k].length!==b[k].length)return false;
  for(let i=0;i<a[k].length;i++){
   const x=a[k].at(i),y=b[k].at(i);
   if(x!==y&&!Object.is(x,y))return false;
  }
 }
 return true;
}
/** Evidence screening only. Physical provenance cannot be inferred from S2P. */
export function screenSoltEvidence(entries:readonly {dut:NetworkView;reference:NetworkView}[],standards:readonly NetworkView[],metadata:DeviceEvidence[],plane:string,grid:string,tolerance:number,passed:boolean[]){
 const normal=(s:string)=>s.trim().normalize('NFKC').toUpperCase();
 const ids=metadata.map(m=>normal(m.serial)),records=metadata.map(m=>normal(m.record));
 const devices=entries.map(({dut,reference},i)=>{
  const m=metadata[i],issues:string[]=[];
  if(!ids[i]||ids[i]!==normal(m.referenceSerial))issues.push('DUT 與參考件識別碼缺漏或不符');
  if(ids[i]&&ids.some((id,j)=>i!==j&&id===ids[i]))issues.push('相同實體重測');
  if(m.kind!=='independent')issues.push('缺少獨立實測參考');
  if(!records[i]||records.some((r,j)=>j!==i&&r===records[i]))issues.push('參考量測紀錄缺漏或重複');
  if(!normal(plane)||normal(plane)!==normal(m.plane)||normal(plane)!==normal(m.referencePlane))issues.push('校正、DUT 與參考面缺漏或不符');
  if(grid!=='exact'||dut.freqHz.length!==reference.freqHz.length)issues.push('必須使用完整精確網格');
  if(!passed[i]||!(tolerance>0&&tolerance<=0.01))issues.push('全頻驗證未通過或容許差超過 0.01');
  if(standards.some(s=>sameSamples(s,dut)||sameSamples(s,reference)))issues.push('與校正標準資料重複');
  if(entries.some((e,j)=>j!==i&&(sameSamples(e.dut,dut)||sameSamples(e.reference,reference))))issues.push('跨 DUT 使用相同量測或參考資料');
  if(entries.some(e=>sameSamples(e.dut,reference)||sameSamples(e.reference,dut)))issues.push('參考重用原始量測');
  return {dut:dut.sourceId,reference:reference.sourceId,metadata:m,issues};
 });
 return {physicalQualification:false,calibrationPlane:plane,classification:devices.length>=2&&devices.every(d=>!d.issues.length)?'REVIEW_REQUIRED':'INSUFFICIENT_EVIDENCE',devices};
}
