import type {DatasetView} from '../../../../packages/model/dataset';
/** Order and filter of the rows on screen. The data and the charts never depend on them. */
export interface RowView{sort?:{column:number;down:boolean};filters:{column:number;text:string}[]}
/** `> -3`, `<= 5`, `= 0`, `1..5` or a plain number. */
export function condition(text:string):(v:number|null)=>boolean{
 const t=text.trim().replace(/−/g,'-').replace(/≥/g,'>=').replace(/≤/g,'<='),num='([+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?)';
 let m=new RegExp(`^${num}\\s*(?:\\.\\.|~|到)\\s*${num}$`).exec(t);if(m){const [a,b]=[Number(m[1]),Number(m[2])].sort((p,q)=>p-q);return v=>v!==null&&v>=a&&v<=b}
 m=new RegExp(`^(>=|<=|>|<|=)?\\s*${num}$`).exec(t);if(!m)throw Error('條件請寫成 > 3、< -10 或 1..5');const k=Number(m[2]);
 switch(m[1]){case '>':return v=>v!==null&&v>k;case '<':return v=>v!==null&&v<k;case '>=':return v=>v!==null&&v>=k;case '<=':return v=>v!==null&&v<=k;default:return v=>v===k}
}
export function visibleRows(t:DatasetView,view:RowView):number[]|null{
 if(!view.sort&&!view.filters.length)return null;let rows=t.rows.map((_,i)=>i);
 for(const f of view.filters){const ok=condition(f.text);rows=rows.filter(r=>ok(t.rows[r][f.column]??null))}
 if(view.sort){const {column:c,down}=view.sort;rows.sort((a,b)=>{const x=t.rows[a][c],y=t.rows[b][c];if(x===null||y===null)return x===y?a-b:x===null?1:-1;return (down?y-x:x-y)||a-b})}
 return rows;
}
export interface Summary{count:number;mean:number;sd:number;min:number;max:number}
export function summary(values:Iterable<number|null|undefined>):Summary|null{
 let n=0,mean=0,m2=0,min=Infinity,max=-Infinity;for(const v of values){if(v===null||v===undefined||!Number.isFinite(v))continue;n++;const d=v-mean;mean+=d/n;m2+=d*(v-mean);min=Math.min(min,v);max=Math.max(max,v)}
 return n?{count:n,mean,sd:n>1?Math.sqrt(m2/(n-1)):NaN,min,max}:null;
}
