import type {Appearance} from './appearance';
/** Smith-grid-specific styling is separate from the common circular canvas. */
export interface SmithAppearance {
 density:'basic'|'dense';labels:boolean;labelSize:number;labelColor:string;gridColor:string;zColor:string;yColor:string;lineWidth:number;
}
export function smithAppearanceDefaults(appearance?:Appearance):SmithAppearance{
 return {density:'dense',labels:true,labelSize:appearance?.fontSize??9,labelColor:appearance?.textColor??'#737b83',gridColor:appearance?.gridColor??'#a1a7ad',zColor:'#6386b1',yColor:'#b77e72',lineWidth:.65};
}
export function validateSmithAppearance(raw:unknown):asserts raw is SmithAppearance{
 const s=raw as SmithAppearance|null;
 if(!s||!['basic','dense'].includes(s.density)||typeof s.labels!=='boolean'||typeof s.labelSize!=='number'||!Number.isFinite(s.labelSize)||s.labelSize<5||s.labelSize>18||typeof s.lineWidth!=='number'||!Number.isFinite(s.lineWidth)||s.lineWidth<.2||s.lineWidth>3||![s.labelColor,s.gridColor,s.zColor,s.yColor].every(v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)))throw Error('Smith 格線外觀設定錯誤');
}
/** Portable grid-only template. Whitelist fields and never import project or data settings. */
export function smithAppearanceTemplate(raw:unknown):SmithAppearance{
 validateSmithAppearance(raw);const {density,labels,labelSize,labelColor,gridColor,zColor,yColor,lineWidth}=raw;return {density,labels,labelSize,labelColor,gridColor,zColor,yColor,lineWidth};
}
export function encodeSmithAppearanceTemplate(raw:SmithAppearance):string{
 return JSON.stringify({format:'RF Studio Smith Appearance',version:1,appearance:smithAppearanceTemplate(raw)},null,2);
}
export function decodeSmithAppearanceTemplate(text:string):SmithAppearance{
 if(text.length>16384)throw Error('Smith 格線模板超過容量限制');const v=JSON.parse(text);if(v?.format!=='RF Studio Smith Appearance'||v.version!==1)throw Error('Smith 格線模板格式錯誤');return smithAppearanceTemplate(v.appearance);
}
