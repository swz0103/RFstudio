/** Visual settings are separate from data domains and curve transforms. */
export interface Appearance {
 background:string;textColor:string;gridColor:string;axisColor:string;
 font:'sans'|'serif'|'mono';fontSize:number;grid:boolean;title:boolean;
}
export const presetNames=['standard','paper','presentation'] as const;
export type AppearancePreset=typeof presetNames[number];
const presets:Record<AppearancePreset,Appearance>={
 standard:{background:'#ffffff',textColor:'#43586e',gridColor:'#d4dde5',axisColor:'#72879b',font:'sans',fontSize:12,grid:true,title:true},
 paper:{background:'#ffffff',textColor:'#222222',gridColor:'#dddddd',axisColor:'#444444',font:'serif',fontSize:12,grid:true,title:true},
 presentation:{background:'#f7fafc',textColor:'#24384c',gridColor:'#c7d5e0',axisColor:'#315d89',font:'sans',fontSize:15,grid:true,title:true},
};
export function appearancePreset(name:AppearancePreset):Appearance{if(!presetNames.includes(name))throw Error('圖表模板錯誤');return {...presets[name]};}
export function validateAppearance(raw:unknown):asserts raw is Appearance{
 const a=raw as Partial<Appearance>|null;
 if(!a||![a.background,a.textColor,a.gridColor,a.axisColor].every(v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v))||!['sans','serif','mono'].includes(a.font??'')||!Number.isInteger(a.fontSize)||a.fontSize!<10||a.fontSize!>16||typeof a.grid!=='boolean'||typeof a.title!=='boolean')throw Error('圖表外觀設定錯誤');
}
/** Portable user template: explicitly pick supported fields, never preserve unknown properties. */
export function appearanceTemplate(raw:unknown):Appearance {
 validateAppearance(raw);
 const {background,textColor,gridColor,axisColor,font,fontSize,grid,title}=raw;
 return {background,textColor,gridColor,axisColor,font,fontSize,grid,title};
}
export function encodeAppearanceTemplate(raw:Appearance):string {
 return JSON.stringify({format:'RF Studio Appearance',version:1,appearance:appearanceTemplate(raw)},null,2);
}
export function decodeAppearanceTemplate(text:string):Appearance {
 if(text.length>16384)throw Error('外觀模板超過容量限制');
 const value=JSON.parse(text);
 if(value?.format!=='RF Studio Appearance'||value.version!==1)throw Error('外觀模板格式錯誤');
 return appearanceTemplate(value.appearance);
}

/** V0.49 style files expose many more visual fields than R2 currently supports.
 * Convert only recognized, validated fields; callers must label the conversion partial. */
export function legacyAppearance(raw:unknown):Appearance {
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('舊外觀設定錯誤');
 const s=raw as Record<string,unknown>,a=appearancePreset('standard');
 for(const [old,key] of [['bg','background'],['textColor','textColor'],['gridColor','gridColor'],['axisColor','axisColor']] as const){if(s[old]!==undefined){const v=s[old];if(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v))throw Error('舊外觀顏色錯誤');a[key]=v;}}
 const fonts:Record<string,Appearance['font']>={Arial:'sans','Times New Roman':'serif',Calibri:'sans','Segoe UI':'sans','Microsoft JhengHei':'sans',monospace:'mono'};
 if(s.fontFamily!==undefined){if(typeof s.fontFamily!=='string'||!Object.hasOwn(fonts,s.fontFamily))throw Error('舊外觀字型不支援');a.font=fonts[s.fontFamily]}
 if(s.font!==undefined){if(typeof s.font!=='number'||!Number.isInteger(s.font)||s.font<10||s.font>16)throw Error('舊外觀字級不在 10–16 支援範圍');a.fontSize=s.font}
 if(s.grid!==undefined){if(typeof s.grid!=='boolean')throw Error('舊格線開關錯誤');a.grid=s.grid}
 if(s.showTitle!==undefined){if(typeof s.showTitle!=='boolean')throw Error('舊標題開關錯誤');a.title=s.showTitle}
 validateAppearance(a);return a;
}
export function decodeLegacyAppearanceTemplate(text:string):Appearance{
 if(text.length>16384)throw Error('外觀模板超過容量限制');const v=JSON.parse(text);
 if(v?.format!=='RF Studio Style')throw Error('舊外觀模板格式錯誤');
 const s=v.settings;if(!s||!['bg','textColor','gridColor','axisColor','fontFamily','font','grid','showTitle'].every(k=>Object.hasOwn(s,k)))throw Error('舊外觀模板缺少必要欄位');return legacyAppearance(s);
}
