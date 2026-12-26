import {type Drawing,type Shape,type ShapeStyle,addShape,emptyDrawing,setPage} from './drawing';
import {MM,type PageSetup,paperOf} from './page-setup';
/** A border with a title block for a background page. It is made of ordinary shapes; the values are found again by their id. */
export const TITLE_FIELDS=[['company','公司'],['title','圖名'],['number','圖號'],['revision','版次'],['date','日期']] as const;
export type TitleField=typeof TITLE_FIELDS[number][0];
const idOf=(f:string)=>'title-block-'+f,INK='#171c21';
const LINE:ShapeStyle={stroke:INK,strokeWidth:1,lineType:'solid',fill:'none',opacity:1,fontSize:12,textColor:INK,fontFamily:'inter',textAlign:'left'};
export function titleBlock(page:PageSetup|undefined,values:Partial<Record<TitleField,string>>):Drawing{
 const {width:w,height:h}=paperOf(page),m=Math.min(8*MM,w*.04),wide=Math.min(170*MM,w-2*m),row=11*MM,x=w-m-wide,y=h-m-2*row;
 let d=setPage(emptyDrawing(),{width:w,height:h}),n=0;
 const box=(q:readonly [number,number,number,number],strokeWidth=1)=>{d=addShape(d,{id:idOf('box-'+(++n)),kind:'rectangle',x:q[0],y:q[1],width:q[2],height:q[3],label:'',style:{...LINE,strokeWidth}})};
 const text=(id:string,label:string,at:readonly [number,number,number,number],style:Partial<ShapeStyle>)=>{d=addShape(d,{id:idOf(id),kind:'annotation',x:at[0],y:at[1],width:at[2],height:at[3],label,style:{...LINE,...style}} as Shape)};
 const cell=(f:string,name:string,value:string,from:number,to:number,line:number)=>{
  const a=x+wide*from,b=wide*(to-from),t=y+line*row;box([a,t,b,row]);
  text('name-'+f,name,[a,t+3,b,12],{fontSize:8.5,textColor:'#5d6874'});text(f,value,[a,t+row-23,b,18],{fontSize:13,...(f==='title'?{bold:true as const}:{})});
 };
 box([m,m,w-2*m,h-2*m],1.6);
 cell('company','公司',values.company??'',0,.42,0);cell('title','圖名',values.title??'{頁名}',.42,1,0);
 cell('number','圖號',values.number??'',0,.42,1);cell('revision','版次',values.revision??'A',.42,.56,1);cell('date','日期',values.date??'',.56,.8,1);cell('sheet','頁次','{頁次} / {總頁數}',.8,1,1);
 return d;
}
/** What the title block of this page says, or nothing when it has none. */
export function titleValues(d:Drawing):Partial<Record<TitleField,string>>|undefined{
 const found=TITLE_FIELDS.flatMap(([f])=>{const s=d.shapes.find(s=>s.id===idOf(f));return s?[[f,s.label] as const]:[]});return found.length?Object.fromEntries(found):undefined;
}
export function writeTitle(d:Drawing,field:TitleField,value:string):Drawing{
 if(!d.shapes.some(s=>s.id===idOf(field)))throw Error('找不到標題欄');if(value.length>200||/[\x00-\x1f]/.test(value))throw Error('標題欄的文字要在 200 字以內');
 return {...d,shapes:d.shapes.map(s=>s.id===idOf(field)?{...s,label:value.trim()}:s)};
}
