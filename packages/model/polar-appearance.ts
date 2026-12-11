import type {Appearance} from './appearance';
/** Polar only; optional settings preserve the historical renderer when absent. */
export interface PolarAppearance {rings:number;angleStep:15|30|45|60|90;labels:boolean;labelSize:number;labelColor:string;gridColor:string;axisColor:string;lineWidth:number}
export function polarAppearanceDefaults(a?:Appearance):PolarAppearance{return {rings:5,angleStep:30,labels:true,labelSize:a?.fontSize??12,labelColor:a?.textColor??'#43586e',gridColor:a?.gridColor??'#cbd7e3',axisColor:a?.axisColor??'#cbd7e3',lineWidth:1}}
export function validatePolarAppearance(raw:unknown):asserts raw is PolarAppearance{
 const s=raw as PolarAppearance|null;
 if(!s||!Number.isSafeInteger(s.rings)||s.rings<2||s.rings>10||![15,30,45,60,90].includes(s.angleStep)||typeof s.labels!=='boolean'||!Number.isFinite(s.labelSize)||s.labelSize<5||s.labelSize>18||!Number.isFinite(s.lineWidth)||s.lineWidth<.2||s.lineWidth>3||![s.labelColor,s.gridColor,s.axisColor].every(v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)))throw Error('Polar 格線外觀設定錯誤');
}
export function polarAppearanceTemplate(raw:unknown):PolarAppearance{validatePolarAppearance(raw);const {rings,angleStep,labels,labelSize,labelColor,gridColor,axisColor,lineWidth}=raw;return {rings,angleStep,labels,labelSize,labelColor,gridColor,axisColor,lineWidth}}
export function encodePolarAppearanceTemplate(raw:PolarAppearance):string{return JSON.stringify({format:'RF Studio Polar Appearance',version:1,appearance:polarAppearanceTemplate(raw)},null,2)}
export function decodePolarAppearanceTemplate(text:string):PolarAppearance{if(text.length>16384)throw Error('Polar 格線模板超過容量限制');const v=JSON.parse(text);if(v?.format!=='RF Studio Polar Appearance'||v.version!==1)throw Error('Polar 格線模板格式錯誤');return polarAppearanceTemplate(v.appearance)}
