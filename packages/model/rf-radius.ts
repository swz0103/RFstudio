/** Display radius in dimensionless complex S units, not physical impedance. */
export function validateRfRadius(value:unknown,kind?:'xy'|'smith'|'polar'):void {
 if(value===undefined)return;
 if(typeof value!=='number'||!Number.isFinite(value)||value<.001||value>1000)throw Error('RF 顯示半徑須介於 0.001 至 1000（空白為自動）');
 if(kind==='smith'&&value<1)throw Error('Smith Chart 顯示半徑不得小於 1');
}

/** Keep rendering and centred zoom on exactly the same range. Hidden traces do not set it. */
export function rfDisplayRange(curves:readonly {hidden?:boolean;points:readonly {x:number;y:number}[]}[],manual?:number):number {
 if(manual!==undefined)return manual;
 let max=1;for(const c of curves)if(!c.hidden)for(const q of c.points)if(Number.isFinite(q.x)&&Number.isFinite(q.y))max=Math.max(max,Math.hypot(q.x,q.y));
 return Math.max(1,Math.ceil(max*10)/10);
}
