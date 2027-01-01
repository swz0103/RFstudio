import {smithAppearanceDefaults,validateSmithAppearance} from '../model/smith-appearance';
import {legacyAppearance} from '../model/appearance';
import type {Settings} from '../model/plot';
import {validateTraceStyle,type TraceStyle} from '../model/trace-style';
/** Compatible legacy common appearance fields, with separate XY and RF settings. */
export function migrateLegacyAppearance(cfg:Settings,s:Record<string,unknown>,xy:boolean,warn:(s:string)=>void){
 if(['bg','textColor','gridColor','axisColor','fontFamily','font','grid','showTitle'].some(k=>s[k]!==undefined)){
  try{if(xy)cfg.appearance=legacyAppearance(s);else cfg.rfAppearance=legacyAppearance(s)}catch(e){warn('部分舊曲線圖外觀不支援，使用預設外觀：'+String(e))}
 }
 if(['legendBackground','legendOpacity','legendBorder','legendColumns'].some(k=>s[k]!==undefined)){
  const background=s.legendBackground??'#ffffff',opacity=s.legendOpacity??94,border=s.legendBorder??true,columns=s.legendColumns??0;
  if(typeof background==='string'&&/^#[0-9a-f]{6}$/i.test(background)&&typeof opacity==='number'&&Number.isFinite(opacity)&&opacity>=0&&opacity<=100&&typeof border==='boolean'&&typeof columns==='number'&&Number.isSafeInteger(columns)&&columns>=0&&columns<=5)cfg.legendStyle={background,opacity:opacity/100,border,columns};
  else warn('舊圖例背景、不透明度、邊框或欄數超出支援範圍，使用預設圖例。');
 }
}
export function migrateLegacyPointStyle(c:Record<string,unknown>,s:Record<string,unknown>,scatter:boolean,warn:(s:string)=>void):TraceStyle{
 const mode=c.pointMode||s.pointMode||'off';
 // V0.49 RF charts always draw lines, but visibleSymbols also observes the global
 // XY kind. A legacy scatter kind forces symbols even on circular plots.
 if(mode==='off'&&!scatter&&s.kind!=='scatter')return {};
 const symbol=c.pointShape||s.pointShape||'circle',pointSize=c.pointSize??s.pointSize??3,opacity=c.pointOpacity??s.pointOpacity??100;
 if(!['off','all','count'].includes(String(mode))||!['circle','square','diamond'].includes(String(symbol))||typeof pointSize!=='number'||!Number.isFinite(pointSize)||pointSize<1||pointSize>8||opacity!==100){
  if(scatter)throw Error('舊散佈圖指定點數、符號或不透明度不支援，拒絕改變資料顯示');
  warn('舊折線資料點樣式不支援，保留折線及原始數據。');return {};
 }
 const style:TraceStyle={display:scatter?'points':'both',symbol:symbol as TraceStyle['symbol'],pointSize};
 if(mode==='count'){const count=c.pointCount??s.pointCount??20;if(typeof count!=='number'||!Number.isSafeInteger(count)||count<1||count>10000){if(scatter)throw Error('舊散佈圖指定點數超出 1–10000 支援範圍');warn('舊折線指定點數不支援，保留折線及原始數據。');return {};}style.pointCount=count;}
 validateTraceStyle(style);return style;
}

/** Migrate each known Smith-specific field with the same validation used by R2. */
export function migrateLegacySmithAppearance(cfg:Settings,s:Record<string,unknown>,warn:(s:string)=>void){
 const fields={density:'smithDensity',labels:'smithLabels',labelSize:'smithLabelSize',labelColor:'smithLabelColor',gridColor:'smithGridColor',zColor:'smithZColor',yColor:'smithYColor',lineWidth:'smithGridWidth'} as const;
 if(!Object.values(fields).some(k=>s[k]!==undefined))return;
 let style=smithAppearanceDefaults(cfg.rfAppearance);
 for(const [key,old] of Object.entries(fields)){if(s[old]===undefined)continue;const candidate={...style,[key]:s[old]};try{validateSmithAppearance(candidate);style=candidate}catch{warn(`舊 ${old} 超出支援範圍，使用預設值。`)}}
 cfg.smithAppearance=style;
}
