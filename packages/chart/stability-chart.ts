import type {StabilityBoundary} from '../rf-core/gain';
import {smithGrid} from './smith';

/** One sample per plane, clipped to passive terminations |Γ| <= 1.
 * Display only; a conditionally stable region is not a large-signal verdict.
 * Distinct ids avoid source/load grids masking one another. */
export function stabilityChart(boundary:StabilityBoundary,plane:'source'|'load'):string{
 if(plane!=='source'&&plane!=='load')throw Error('穩定度圖平面錯誤');
 const cx=210,cy=210,R=170,id='stability-'+plane;
 const grid=smithGrid('z',cx,cy,R).replaceAll('rfUnit',id+'-unit').replaceAll('smithLabelClear',id+'-labels');
 const X=(x:number)=>cx+R*x,Y=(y:number)=>cy-R*y;
 const fill='#15803d',edge='#b45309';
 let shape='',line='',caption='';
 if(boundary.kind==='circle'){
  const {center,radius,stableInside}=boundary;
  if(![center.re,center.im,radius].every(Number.isFinite)||radius<=0||Math.max(Math.abs(center.re),Math.abs(center.im),radius)>1e6)throw Error('穩定圓超出安全顯示範圍');
  const x=X(center.re),y=Y(center.im),r=R*radius;
  const circle='M'+(x-r)+' '+y+'a'+r+' '+r+' 0 1 0 '+(2*r)+' 0a'+r+' '+r+' 0 1 0 '+(-2*r)+' 0Z';
  shape=stableInside?'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'"/>':'<path d="M0 0H420V420H0Z '+circle+'" fill-rule="evenodd" fill="'+fill+'"/>';
  line='<circle data-boundary="circle" cx="'+x+'" cy="'+y+'" r="'+r+'" fill="none" stroke="'+edge+'" stroke-width="2"/>';
  caption=stableInside?'圓內：|Γother| &lt; 1':'圓外：|Γother| &lt; 1';
 }else if(boundary.kind==='line'){
  const {normal:n,offset:o,stableLess}=boundary;
  if(![n.re,n.im,o].every(Number.isFinite)||Math.abs(Math.hypot(n.re,n.im)-1)>1e-10)throw Error('無效直線邊界');
  // Clip a half-plane to the unit disc. An out-of-disc line has no visible edge.
  const a=stableLess?1:-1;
  if(a*o>=1)shape='<rect width="420" height="420" fill="'+fill+'"/>';
  else if(a*o> -1){
   const tx=-n.im,ty=n.re,px=o*n.re,py=o*n.im;
   const pts=[[px+3*tx,py+3*ty],[px-3*tx,py-3*ty],[px-3*tx-4*a*n.re,py-3*ty-4*a*n.im],[px+3*tx-4*a*n.re,py+3*ty-4*a*n.im]];
   shape='<polygon fill="'+fill+'" points="'+pts.map(([x,y])=>X(x)+','+Y(y)).join(' ')+'"/>';
   const d=Math.sqrt(Math.max(0,1-o*o));
   line='<line data-boundary="line" x1="'+X(px+d*tx)+'" y1="'+Y(py+d*ty)+'" x2="'+X(px-d*tx)+'" y2="'+Y(py-d*ty)+'" stroke="'+edge+'" stroke-width="2"/>';
  }
  caption='半平面：|Γother| &lt; 1';
 }else caption='退化邊界；不顯示區域判定';
 const label=plane==='source'?'Source ΓS':'Load ΓL';
 return '<svg xmlns="http://www.w3.org/2000/svg" data-stability-plane="'+plane+'" viewBox="0 0 420 450" role="img" aria-label="'+label+' stability boundary" style="width:100%;max-width:420px;display:block"><rect width="420" height="450" fill="white"/><defs><clipPath id="'+id+'-clip"><circle cx="'+cx+'" cy="'+cy+'" r="'+R+'"/></clipPath></defs><g clip-path="url(#'+id+'-clip)" opacity=".16" data-stable-region="true">'+shape+'</g>'+grid+'<g clip-path="url(#'+id+'-clip)">'+line+'</g><g font-family="Arial,sans-serif" fill="#334155" text-anchor="middle" font-size="12"><text x="210" y="18">'+label+'</text><text x="210" y="425">'+caption+'</text></g></svg>';
}
