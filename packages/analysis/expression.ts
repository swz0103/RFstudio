/** Arithmetic typed by the user, for worksheet columns and fit models. The text is parsed into a
 * tree; nothing is ever passed to the script engine. */
export type Node=
 |{readonly t:'n';readonly v:number}
 |{readonly t:'v';readonly name:string}
 |{readonly t:'u';readonly a:Node}
 |{readonly t:'b';readonly op:'+'|'-'|'*'|'/'|'^';readonly a:Node;readonly b:Node}
 |{readonly t:'f';readonly name:string;readonly args:readonly Node[]}
 /** Only in the formula of a cell: a range, and a function that takes any number of values and ranges. */
 |{readonly t:'r';readonly a:{readonly column:string;readonly row:number};readonly b:{readonly column:string;readonly row:number}}
 |{readonly t:'g';readonly name:string;readonly args:readonly Node[]};
const GATHERING:Record<string,string>={sum:'sum',average:'average',mean:'average',count:'count',min:'min',max:'max',stdev:'stdev',median:'median'};
const FUNCTIONS:Record<string,readonly [number,(...v:number[])=>number]>={
 sin:[1,Math.sin],cos:[1,Math.cos],tan:[1,Math.tan],asin:[1,Math.asin],acos:[1,Math.acos],atan:[1,Math.atan],atan2:[2,Math.atan2],
 sinh:[1,Math.sinh],cosh:[1,Math.cosh],tanh:[1,Math.tanh],exp:[1,Math.exp],ln:[1,Math.log],log:[1,Math.log10],log10:[1,Math.log10],log2:[1,Math.log2],
 sqrt:[1,Math.sqrt],abs:[1,Math.abs],sign:[1,Math.sign],round:[1,Math.round],floor:[1,Math.floor],ceil:[1,Math.ceil],pow:[2,Math.pow],min:[2,Math.min],max:[2,Math.max]};
const isFunction=(name:string)=>Object.prototype.hasOwnProperty.call(FUNCTIONS,name);
export const applyFunction=(name:string,args:readonly number[])=>FUNCTIONS[name][1](...args);
export const MAX_FORMULA=400;
/** `^` binds tighter than a leading minus and groups to the right, as in written mathematics. */
export function parseExpression(source:string,cells=false):Node{
 const text=source.trim().replace(/−/g,'-').replace(/×/g,'*').replace(/÷/g,'/');
 if(!text)throw Error('請輸入公式');if(text.length>MAX_FORMULA)throw Error('公式太長');
 let i=0,depth=0;
 const skip=()=>{while(i<text.length&&/\s/.test(text[i]))i++},peek=()=>{skip();return text[i]};
 const fail=():never=>{skip();throw Error(i>=text.length?'公式還沒寫完':`公式第 ${i+1} 個字看不懂：${text[i]}`)};
 const atom=():Node=>{
  const c=peek();if(c===undefined)return fail();
  if(c==='('){i++;const v=sum();if(peek()!==')')return fail();i++;return v}
  const rest=text.slice(i),num=/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(rest);
  if(num){i+=num[0].length;return {t:'n',v:Number(num[0])}}
  const quoted=/^\[([^\]]+)\]/.exec(rest);if(quoted){i+=quoted[0].length;return {t:'v',name:quoted[1].trim()}}
  const place=()=>{skip();const m=cells?/^\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6})(?![A-Za-z0-9_\u0370-\u03ff]|\s*\()/.exec(text.slice(i)):null;if(m)i+=m[0].length;return m&&{column:m[1].toUpperCase(),row:Number(m[2])-1}};
  const first=place();if(first){if(peek()!==':')return {t:'v',name:first.column+(first.row+1)};i++;const last=place();return last?{t:'r',a:first,b:last}:fail()}
  const word=/^[A-Za-z_\u0370-\u03ff][A-Za-z0-9_\u0370-\u03ff]*/.exec(rest);if(!word)return fail();
  i+=word[0].length;const plain=word[0].toLowerCase(),name=cells&&!isFunction(word[0])&&isFunction(plain)?plain:word[0];
  if(peek()==='('){
   const many=cells&&Object.prototype.hasOwnProperty.call(GATHERING,plain)?GATHERING[plain]:undefined;
   if(many){i++;const args=[sum()];while(peek()===','){i++;args.push(sum())}if(peek()!==')')return fail();i++;return {t:'g',name:many,args}}
   if(!isFunction(name))throw Error('沒有這個函數：'+name);
   i++;const args=[sum()];while(peek()===','){i++;args.push(sum())}
   if(peek()!==')')return fail();i++;
   if(args.length!==FUNCTIONS[name][0])throw Error(`${name} 需要 ${FUNCTIONS[name][0]} 個值`);
   return {t:'f',name,args};
  }
  if(isFunction(name))throw Error(`${name} 後面要接括號`);
  return name==='pi'||name==='π'?{t:'n',v:Math.PI}:{t:'v',name};
 };
 const power=():Node=>{const a=atom();if(peek()==='^'){i++;return {t:'b',op:'^',a,b:unary()}}return a};
 const unary=():Node=>{if(++depth>200)throw Error('公式太複雜');try{const c=peek();if(c==='-'){i++;return {t:'u',a:unary()}}if(c==='+'){i++;return unary()}return power()}finally{depth--}};
 const product=():Node=>{let a=unary();for(let c=peek();c==='*'||c==='/';c=peek()){i++;a={t:'b',op:c,a,b:unary()}}return a};
 const sum=():Node=>{if(++depth>200)throw Error('公式太複雜');let a=product();for(let c=peek();c==='+'||c==='-';c=peek()){i++;a={t:'b',op:c,a,b:product()}}depth--;return a};
 const out=sum();if(peek()!==undefined)fail();return out;
}
/** Names used in the formula, in the order they first appear. */
export function expressionNames(n:Node,out:string[]=[]):string[]{
 if(n.t==='v'){if(!out.includes(n.name))out.push(n.name)}else if(n.t==='u')expressionNames(n.a,out);
 else if(n.t==='b'){expressionNames(n.a,out);expressionNames(n.b,out)}else if(n.t==='f'||n.t==='g')for(const a of n.args)expressionNames(a,out);
 return out;
}
/** `slot` says where a name's value is found in the array the result is called with. */
export function compileExpression(n:Node,slot:(name:string)=>number):(v:ArrayLike<number>)=>number{
 if(n.t==='r'||n.t==='g')throw Error('整欄的公式不能用範圍');
 if(n.t==='n'){const v=n.v;return ()=>v}
 if(n.t==='v'){const k=slot(n.name);return v=>v[k]}
 if(n.t==='u'){const a=compileExpression(n.a,slot);return v=>-a(v)}
 if(n.t==='f'){const f=FUNCTIONS[n.name][1],a=n.args.map(q=>compileExpression(q,slot));return a.length===1?v=>f(a[0](v)):v=>f(a[0](v),a[1](v))}
 const a=compileExpression(n.a,slot),b=compileExpression(n.b,slot);
 switch(n.op){case '+':return v=>a(v)+b(v);case '-':return v=>a(v)-b(v);case '*':return v=>a(v)*b(v);case '/':return v=>a(v)/b(v);case '^':return v=>a(v)**b(v)}
}
/** Slope of a function with one value, from that value and the result. A function that is flat between its steps has none. */
const SLOPES:Record<string,(a:number,f:number)=>number>={
 sin:a=>Math.cos(a),cos:a=>-Math.sin(a),tan:(_,f)=>1+f*f,asin:a=>1/Math.sqrt(1-a*a),acos:a=>-1/Math.sqrt(1-a*a),atan:a=>1/(1+a*a),sinh:a=>Math.cosh(a),cosh:a=>Math.sinh(a),tanh:(_,f)=>1-f*f,
 exp:(_,f)=>f,ln:a=>1/a,log:a=>Math.LOG10E/a,log10:a=>Math.LOG10E/a,log2:a=>Math.LOG2E/a,sqrt:(_,f)=>.5/f,abs:a=>Math.sign(a),sign:()=>0,round:()=>0,floor:()=>0,ceil:()=>0};
/** Value of a formula, and its derivative by every name at once, left in `out`: the chain rule from the result back to the
 * names (A. Griewank, A. Walther, Evaluating Derivatives, 2nd ed., SIAM 2008, 10.1137/1.9780898717761, chapter 3). */
export function compileSlopes(tree:Node,slot:(name:string)=>number):(v:ArrayLike<number>,out:Float64Array)=>number{
 type Line={readonly n:Exclude<Node,{t:'r'|'g'}>;readonly a:number;readonly b:number;readonly k:number};const lines:Line[]=[];
 const add=(n:Node):number=>{
  if(n.t==='r'||n.t==='g')throw Error('整欄的公式不能用範圍');
  const [a,b]=n.t==='u'?[add(n.a),-1]:n.t==='b'?[add(n.a),add(n.b)]:n.t==='f'?[add(n.args[0]),n.args[1]?add(n.args[1]):-1]:[-1,-1];lines.push({n,a,b,k:n.t==='v'?slot(n.name):-1});return lines.length-1;
 };
 add(tree);const value=new Float64Array(lines.length),part=new Float64Array(lines.length);
 const run=({n,a,b,k}:Line,v:ArrayLike<number>)=>{
  const x=value[a],y=value[b];switch(n.t){case 'n':return n.v;case 'v':return v[k];case 'u':return -x;case 'f':return b<0?applyFunction(n.name,[x]):applyFunction(n.name,[x,y])}
  switch(n.op){case '+':return x+y;case '-':return x-y;case '*':return x*y;case '/':return x/y;case '^':return x**y}
 };
 /** What one line hands back to the two it was made of. */
 const back=({n,a,b,k}:Line,f:number,d:number,out:Float64Array)=>{
  if(n.t==='n')return;if(n.t==='v'){out[k]+=d;return}if(n.t==='u'){part[a]-=d;return}const x=value[a],y=value[b];
  const both=(p:number,q:number)=>{part[a]+=d*p;part[b]+=d*q},op=n.t==='b'?n.op:n.name;
  switch(op){
   case '+':return both(1,1);case '-':return both(1,-1);case '*':return both(y,x);case '/':return both(1/y,-f/y);
   case '^':case 'pow':part[a]+=y?d*y*x**(y-1):0;if(lines[b].n.t!=='n')part[b]+=f?d*f*Math.log(x):0;return;
   case 'atan2':{const s=x*x+y*y;return both(y/s,-x/s)}
   case 'min':return x<=y?both(1,0):both(0,1);case 'max':return x>=y?both(1,0):both(0,1);
   default:part[a]+=d*SLOPES[op](x,f);
  }
 };
 return (v,out)=>{const end=lines.length-1;for(let i=0;i<=end;i++)value[i]=run(lines[i],v);out.fill(0);part.fill(0);part[end]=1;for(let i=end;i>=0;i--)if(part[i])back(lines[i],value[i],part[i],out);return value[end]};
}
/** Whether a formula is a sum of terms with at most one of the names as a plain factor, so that they can be solved for directly. */
export function linearIn(n:Node,names:readonly string[]):boolean{
 const order=(q:Node):number=>{
  if(q.t==='n')return 0;if(q.t==='v')return names.includes(q.name)?1:0;if(q.t==='u')return order(q.a);if(q.t==='r'||q.t==='g')return 2;if(q.t==='f')return q.args.some(order)?2:0;
  const a=order(q.a),b=order(q.b);return q.op==='+'||q.op==='-'?Math.max(a,b):q.op==='*'?a+b:q.op==='/'?b?2:a:a||b?2:0;
 };return order(n)<2;
}
