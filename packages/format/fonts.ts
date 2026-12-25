/** Font choices shared by charts and vector diagrams. Exports name the family and end in a generic
 * fallback, so a file opened on a computer without the font still renders. */
export const FONT_FAMILIES={
 inter:['Inter','Inter,Arial,PingFang TC,Microsoft JhengHei,Noto Sans CJK TC,Noto Sans TC,sans-serif'],
 arial:['Arial','Arial,Helvetica,sans-serif'],
 calibri:['Calibri','Calibri,Carlito,sans-serif'],
 segoe:['Segoe UI','Segoe UI,sans-serif'],
 times:['Times New Roman','Times New Roman,Times,serif'],
 cambria:['Cambria','Cambria,Georgia,serif'],
 courier:['Courier New','Courier New,Courier,monospace'],
 jhenghei:['微軟正黑體','Microsoft JhengHei,PingFang TC,Noto Sans CJK TC,sans-serif'],
 mingliu:['新細明體','PMingLiU,Songti TC,Noto Serif CJK TC,serif'],
 kaiti:['標楷體','DFKai-SB,BiauKai,Kaiti TC,serif'],
} as const;
export type FontFamily=keyof typeof FONT_FAMILIES;
export const isFontFamily=(v:unknown):v is FontFamily=>typeof v==='string'&&Object.hasOwn(FONT_FAMILIES,v);
export const familyStack=(v:FontFamily):string=>FONT_FAMILIES[v][1];
export const fontOptions=(Object.keys(FONT_FAMILIES) as FontFamily[]).map(k=>[k,FONT_FAMILIES[k][0]] as const);
