import {el} from '../dom';
/** What a formula can hold: how it is written, and what it gives. */
const WORDS:readonly (readonly [string,string,string])[]=[
 ['SUM','範圍','加總'],['AVERAGE','範圍','平均'],['MIN','範圍','最小值'],['MAX','範圍','最大值'],['COUNT','範圍','有幾個數字'],['STDEV','範圍','標準差'],['MEDIAN','範圍','中位數'],
 ['sqrt','x','平方根'],['abs','x','絕對值'],['log10','x','以 10 為底的對數'],['log2','x','以 2 為底的對數'],['ln','x','自然對數'],['exp','x','e 的 x 次方'],['pow','x, n','x 的 n 次方'],
 ['sin','弧度','正弦'],['cos','弧度','餘弦'],['tan','弧度','正切'],['asin','x','反正弦，得到弧度'],['acos','x','反餘弦，得到弧度'],['atan','x','反正切，得到弧度'],['atan2','y, x','由兩邊求角度（弧度）'],['sinh','x','雙曲正弦'],['cosh','x','雙曲餘弦'],['tanh','x','雙曲正切'],
 ['round','x','四捨五入到整數'],['floor','x','往下取整數'],['ceil','x','往上取整數'],['sign','x','正負號：1、0 或 −1'],['pi','','圓周率']];
/** The function whose brackets hold the end of `text`. */
function within(text:string):string{let depth=0;for(let i=text.length-1;i>=0;i--){if(text[i]===')')depth++;else if(text[i]==='('&&depth--===0)return /([A-Za-z]\w*)\s*$/.exec(text.slice(0,i))?.[1]??''}return ''}
/** Names of functions while they are typed, and what stands in the brackets. `always`: the field holds formulas only, with no = needed. */
export function formulaHelp(input:HTMLInputElement,always=false){
 let box:HTMLElement|null=null,list:HTMLButtonElement[]=[],at=0,shut=false;
 const close=()=>{box?.remove();box=null;list=[]},mark=()=>list.forEach((b,i)=>{b.classList.toggle('on',i===at);b.setAttribute('aria-selected',String(i===at));if(i===at)b.scrollIntoView({block:'nearest'})});
 const take=(name:string)=>{const k=input.selectionStart??0,from=k-(/[A-Za-z]\w*$/.exec(input.value.slice(0,k))?.[0].length??0),call=name!=='pi'&&input.value[k]!=='(';input.setRangeText(name+(call?'(':''),from,k,'end');input.dispatchEvent(new Event('input'));input.focus()};
 const show=()=>{
  close();const k=input.selectionStart??0,left=input.value.slice(0,k);if(shut||document.activeElement!==input||!always&&!/^\s*=/.test(input.value))return;
  const word=/(?<![\w$\]])[A-Za-z]\w*$/.exec(left)?.[0]??'',low=word.toLowerCase(),fits=word?WORDS.filter(w=>w[0].toLowerCase().startsWith(low)&&(w[0].toLowerCase()!==low||input.value[k]!=='(')):[],own=WORDS.find(w=>w[0].toLowerCase()===within(left).toLowerCase());
  if(!fits.length&&!own)return;box=el('div','b-help');box.setAttribute('role','listbox');box.setAttribute('aria-label','函數');
  if(fits.length){at=0;list=fits.slice(0,7).map(([n,,what])=>{const b=el('button','b-link',el('b','',n),el('span','',what));b.type='button';b.setAttribute('role','option');b.onpointerdown=e=>{e.preventDefault();take(n)};return b});box.append(...list)}
  else if(own)box.append(el('p','',el('b','',`${own[0]}(${own[1]})`),'　'+own[2]+(own[1]==='範圍'?'；直接在表格上拖曳選格子':'')));
  (input.closest('dialog')??document.getElementById('bench')??document.body).append(box);const r=input.getBoundingClientRect(),h=box.offsetHeight,ask=input.closest('.b-ask')?.getBoundingClientRect();
  // Beside a small window, never over its buttons.
  if(ask&&(ask.right+6+box.offsetWidth<innerWidth||ask.left-6-box.offsetWidth>0)){box.style.left=(ask.right+6+box.offsetWidth<innerWidth?ask.right+6:ask.left-6-box.offsetWidth)+'px';box.style.top=Math.max(6,Math.min(innerHeight-h-6,r.top))+'px';mark();return}
  box.style.left=Math.max(6,Math.min(innerWidth-box.offsetWidth-6,r.left))+'px';box.style.top=(r.bottom+4+h<innerHeight-6?r.bottom+4:r.top-h-4)+'px';mark();
 };
 input.addEventListener('input',()=>{shut=false;show()});input.addEventListener('click',show);input.addEventListener('blur',close);
 input.addEventListener('keydown',e=>{
  if(e.isComposing||!box)return;const done=()=>{e.preventDefault();e.stopImmediatePropagation()};
  if(list.length&&(e.key==='ArrowDown'||e.key==='ArrowUp')){done();at=(at+(e.key==='ArrowDown'?1:-1)+list.length)%list.length;mark()}
  else if(list.length&&(e.key==='Tab'||e.key==='Enter'&&!/^[A-Za-z]{1,2}$/.test(/[A-Za-z]\w*$/.exec(input.value.slice(0,input.selectionStart??0))?.[0]??''))){done();take(list[at].querySelector('b')!.textContent!)}
  else if(e.key==='Escape'){done();shut=true;close()}
 },true);
}
