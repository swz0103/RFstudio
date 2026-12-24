import {lineOf,widthFor,type LineKind,type Stack} from '../../../../packages/rf-tools/line-size';
import {act,choice,el} from '../dom';
import {BLUE,number,ORANGE,plain,remembered,show,ToolFrame} from './frame';
const KIND={microstrip:'微帶線',stripline:'帶線',cpwg:'共面波導（有底層地）'} as const,NS='http://www.w3.org/2000/svg';
type Values={kind:LineKind;ohms:string;width:string;er:string;height:string;thickness:string;gap:string;freq:string;from:'ohms'|'width'};
/** Trace width from impedance, or impedance from width. The last one typed decides. */
export class LineTool extends ToolFrame{
 private readonly store=remembered<Values>('line',{kind:'microstrip',ohms:'50',width:'',er:'3.66',height:'0.254',thickness:'0.035',gap:'0.2',freq:'10',from:'ohms'});private readonly board=el('div','b-section');
 constructor(host:ConstructorParameters<typeof ToolFrame>[0]){super(host);this.main.prepend(this.board)}
 protected render(){
  const s=this.store.value,set=(k:Exclude<keyof Values,'kind'|'from'>)=>(t:string)=>{s[k]=t;if(k==='ohms'||k==='width')s.from=k;this.store.save()},stack:Stack={kind:s.kind,height:number(s.height),er:number(s.er),thickness:s.kind==='cpwg'?0:number(s.thickness),gap:number(s.gap)};
  let w=number(s.width),z=number(s.ohms),e=NaN,problem='';
  try{if(s.from==='ohms'){const r=widthFor(stack,z);if(r===undefined)throw Error('這個疊構做不出這個阻抗，請改板厚或介電常數');w=r}const r=lineOf(stack,w);z=s.from==='ohms'?z:r.z0;e=r.eeff}catch(x){problem=plain(x,'請把每一格都填上數字')}
  if(!problem&&!Number.isFinite(z+w+e))problem='請把每一格都填上數字';
  const quarter=299.792458/(number(s.freq)*4*Math.sqrt(e)),width=problem&&s.from==='ohms'?'':s.from==='ohms'?show(w):s.width,ohms=s.from==='ohms'?s.ohms:problem?'':show(z);
  this.title(problem?'這組數值算不出來':s.from==='ohms'?`${show(z)} Ω 要畫 ${show(w,3)} mm 寬`:`${show(w)} mm 寬是 ${show(z,3)} Ω`,problem||(s.kind==='cpwg'?'銅箔當作很薄':'沒有算進損耗、色散與防焊漆'),act('輸出數值',()=>this.csv('線路尺寸.csv',[['項目','數值','單位'],['種類',KIND[s.kind],''],['特性阻抗',z,'Ω'],['線寬',w,'mm'],['介電常數',s.er,''],[s.kind==='stripline'?'兩層地的距離':'板厚',s.height,'mm'],...(s.kind==='cpwg'?[['間隙',s.gap,'mm']]:[['銅厚',s.thickness,'mm']]),['等效介電常數',e,''],[`${s.freq} GHz 四分之一波長`,quarter,'mm']]),'b-primary'));
  this.form.replaceChildren(el('div','b-opt',el('span','','種類'),choice('種類',Object.entries(KIND) as [LineKind,string][],s.kind,k=>{s.kind=k;this.store.save();this.render()})),this.input('阻抗',ohms,'Ω',set('ohms')),this.input('線寬',width,'mm',set('width')),this.input('介電常數',s.er,'',set('er')),this.input(s.kind==='stripline'?'地到地':'板厚',s.height,'mm',set('height')),s.kind==='cpwg'?this.input('間隙',s.gap,'mm',set('gap')):this.input('銅厚',s.thickness,'mm',set('thickness')),this.input('頻率',s.freq,'GHz',set('freq')),
   el('p','b-opt-head','結果'),this.row('等效介電常數',show(e)),this.row('四分之一波長',show(quarter),'mm'),el('p','b-steps-note b-note','改阻抗會算線寬，改線寬會算阻抗。'));
  if(problem){this.board.replaceChildren();this.draw([]);return}
  this.section(stack,w);
  const lo=Math.max(stack.height*.02,w/6),hi=w*3,points=Array.from({length:161},(_,k)=>{const x=lo+(hi-lo)*k/160;return {x,y:lineOf(stack,x).z0}});
  this.draw([{id:'z',name:'特性阻抗',color:BLUE,axis:'left',xLabel:'線寬 (mm)',yLabel:'特性阻抗 (Ω)',points},{id:'p',name:'目前',color:ORANGE,axis:'left',display:'points',points:[{x:w,y:z}]}]);
 }
 /** Cross-section in proportion, copper drawn thick enough to see. */
 private section(s:Stack,w:number){
  const svg=document.createElementNS(NS,'svg');svg.setAttribute('viewBox','0 0 720 190');svg.setAttribute('role','img');svg.setAttribute('aria-label',KIND[s.kind]+'截面');
  const total=Math.max(w*2.6+(s.kind==='cpwg'?s.gap*4:0),s.height*4.5),k=Math.min(560/total,104/s.height),W=Math.max(6,w*k),H=Math.max(26,s.height*k),g=Math.max(5,s.gap*k),cx=330,half=290,top=(s.kind==='stripline'?34:46),cu=8;
  const box=(x:number,y:number,a:number,b:number,fill:string)=>`<rect x="${x}" y="${y}" width="${a}" height="${b}" fill="${fill}"/>`,copper='#d9a441',mid=s.kind==='stripline'?top+H/2-cu/2:top-cu;
  const text=(x:number,y:number,t:string,anchor='middle')=>`<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${BLUE}" font-size="14" font-weight="600">${t}</text>`,span=(x0:number,x1:number,y:number)=>`<path d="M${x0} ${y-5}v10M${x1} ${y-5}v10M${x0} ${y}H${x1}" stroke="${BLUE}" fill="none" stroke-width="1.4"/>`;
  let b=box(cx-half,top,half*2,H,'#e3ece6')+box(cx-half,top+H,half*2,cu,copper)+box(cx-W/2,mid,W,cu,copper);
  if(s.kind==='stripline')b+=box(cx-half,top-cu,half*2,cu,copper);if(s.kind==='cpwg')b+=box(cx-half,mid,half-W/2-g,cu,copper)+box(cx+W/2+g,mid,half-W/2-g,cu,copper)+text(cx+W/2+g/2,mid-9,`G ${show(s.gap,3)}`,'start');
  const wy=s.kind==='stripline'?mid-12:mid-14;b+=span(cx-W/2,cx+W/2,wy)+text(s.kind==='cpwg'?cx-W/2-10:cx,s.kind==='cpwg'?wy+5:wy-9,`W ${show(w,3)} mm`,s.kind==='cpwg'?'end':'middle');
  b+=`<path d="M${cx+half+10} ${top}h10M${cx+half+10} ${top+H}h10M${cx+half+15} ${top}V${top+H}" stroke="${BLUE}" fill="none" stroke-width="1.4"/>`+text(cx+half+26,top+H/2+5,`${show(s.height,3)} mm`,'start');
  svg.setAttribute('viewBox',`0 0 720 ${top+H+cu+10}`);svg.innerHTML=b;this.board.replaceChildren(svg);
 }
}
