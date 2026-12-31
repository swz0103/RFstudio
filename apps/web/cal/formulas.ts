import type {Method} from '../../../packages/calibration/file-match';
import {el} from '../dom';
/** Small formula setter: italic letters, subscripts, superscripts and fractions as plain HTML. */
type Part=Node|string;
const row=(...p:Part[])=>el('span','b-math-row',...p);
export const v=(name:string,sub='',sup='')=>{const n=el('span','b-math-v',el('i','',name));if(sub)n.append(el('sub','',sub));if(sup)n.append(el('sup','',sup));return n};
export const frac=(a:Part[],b:Part[])=>el('span','b-frac',el('span','',...a),el('span','',...b));
export const exp=(...p:Part[])=>el('span','b-math-v',el('i','','e'),el('sup','',...p));
export type Step=readonly [string,...Part[]];
export function steps(list:readonly Step[],note=''):HTMLElement{
 const box=el('div','b-steps');list.forEach(([text,...math],i)=>{const m=row(...math);m.setAttribute('role','math');box.append(el('div','w-step',el('p','',el('b','',String(i+1)),text),m))});if(note)box.append(el('p','b-steps-note',note));return box;
}
/** The two readings that an open and a short at the plane would give come out of the thru and two pairs of equal reflects. */
const reflectSteps=(both:string):Step[]=>[['標準件隔著直通看，會變成倒數',v('Γ'),'  ⟷  1 / ',v('Γ')],[`${both}各成一對，找出 Γ = ±1 的讀值`,v('m','+'),' ,  ',v('m','−')],['匹配的值由檔案的低頻算出',v('y','L'),' = ',v('Z','0'),'(1/',v('R'),' + ',v('jωC'),')'],['讀值換成導納，誤差就知道了',v('y'),' = ',v('y','L'),frac([v('q'),'(',v('m'),')'],[v('q'),'(',v('m','L'),')']),' ,  ',v('q'),' = ',frac([v('m'),' − ',v('m','+')],[v('m'),' − ',v('m','−')])]];
const three=():Step=>['三個已知的反射，解出每一埠的三個誤差',v('Γ','m'),' = ',v('e','00'),' + ',frac([v('e','10'),v('e','01'),v('Γ')],['1 − ',v('e','11'),v('Γ')])];
export function methodSteps(m:Method,ports:2|4,unknownThru=false,inTime=false):HTMLElement{
 const many=ports===4;
 if(m==='solt'&&unknownThru)return steps([three(),['直通只要兩個方向相同，就能定出傳輸追蹤',v('S','21'),' = ',v('S','12'),' ,  ',v('e','10'),v('e','32'),' = ±(',v('t','1'),v('t','2'),v('S','21m'),' / ',v('S','12m'),')',el('sup','','1/2')],['正負號由直通的相位決定，0 Hz 時相位是 0']],many?'四個埠各做一次步驟 1，再用三個直通接起來':'轉接頭或彎曲的線都可以當直通');
 if(m==='split'&&inTime)return steps([['直通的訊號到達的時間，就是中間',v('S','21'),'(',v('t'),') 在 ',v('t','0'),' 最大'],['在那之前的反射，屬於左邊的治具',v('S','11左'),' = ',v('S','11'),'(',v('t'),' < ',v('t','0'),')'],['其餘由兩半相接得出',v('S','22左'),' = ',frac([v('S','22'),' − ',v('S','22右')],[v('S','12')])],['兩半來回的反射也要算進去',v('S','21左','2'),' = ',v('S','21'),'(1 − ',v('S','22左'),v('S','11右'),')'],['再從量測扣掉兩半',v('T','DUT'),' = ',v('T','左','−1'),v('T','M'),v('T','右','−1')]],many?'差模和共模各分一次，再合起來':'右邊的治具用 S22 同樣處理');
 switch(m){
  case 'sol':return steps([three(),['反過來算出待測件',v('Γ'),' = ',frac([v('Γ','m'),' − ',v('e','00')],[v('e','10'),v('e','01'),' + ',v('e','11'),'(',v('Γ','m'),' − ',v('e','00'),')'])]]);
  case 'solt':return steps([three(),['直通：解出另一埠的匹配',v('e','22'),' = ',frac([v('x')],[v('e','10'),v('e','01'),' + ',v('e','11'),v('x')]),' ,  ',v('x'),' = ',v('S','11m'),' − ',v('e','00')],['傳輸追蹤',v('e','10'),v('e','32'),' = ',v('S','21m'),'(1 − ',v('e','11'),v('e','22'),')']],many?'四個埠各做一次步驟 1，再用三個直通接起來':'');
  case 'trl':case 'mtrl':return steps([['直通與傳輸線，各量一次',v('T','T'),' = ',v('A'),v('B'),' ,  ',v('T','L'),' = ',v('A'),v('L'),v('B')],['相除後的特徵值，就是傳播常數',v('T','L'),v('T','T','−1'),' = ',v('A'),v('L'),v('A','','−1'),' ,  ',v('λ'),' = ',exp('±γΔℓ')],['反射：兩埠相同，定出剩下的未知數',v('Γ','1'),' = ',v('Γ','2')],['扣掉兩側',v('T','DUT'),' = ',v('A','','−1'),v('T','M'),v('B','','−1')]],m==='mtrl'?'線越多，每個頻率越容易有合適的線長差':many?'埠 1 分別和埠 2、3、4 做一次，再接起來':'');
  case 'lrm':case 'lrrm':return steps(reflectSteps(m==='lrm'?'短路、匹配':'短路、開路'));
  case 'deembed':return steps([['量到的是三段相接',v('T','M'),' = ',v('T','左'),v('T','DUT'),v('T','右')],['兩側各乘反矩陣，只留下待測件',v('T','DUT'),' = ',v('T','左','−1'),v('T','M'),v('T','右','−1')]]);
  default:return steps([['直通板是左右兩半相接',v('T','2×'),' = ',v('T','左'),v('T','右')],['左右對稱，所以能分成兩半',v('S','21','2'),' = ',v('S','21,2×'),'(1 − ',v('S','22','2'),')'],['再從量測扣掉兩半',v('T','DUT'),' = ',v('T','左','−1'),v('T','M'),v('T','右','−1')]],'只適合左右一樣的治具');
 }
}
const square=()=>el('span','b-math-v','|',v('S','校正'),' − ',v('S','線'),'|',el('sup','','2'));
/** How the methods are told apart. */
export function compareSteps(pass:number,smooth:number):HTMLElement{
 return steps([['沒用到的線校正後，應該是一條均勻的線',v('Z','c'),' ,  ',v('γℓ'),' = ',v('jωτ'),' + ',v('α'),'√f'],['只用低頻段，找出最接近的阻抗、延遲和損耗','min Σ',square()],['對不上的部分就是誤差',v('ε'),' = ( ',frac(['1'],['4']),' Σ',square(),el('span','b-math-v',' )',el('sup','','1/2'))],[`平均 ${smooth/1e9} GHz 的寬度，找出 ε 還沒超過 ${pass*100} % 的最高頻率`,v('ε'),'(',v('f'),` ≤ `,v('f','上限'),`) ≤ ${pass*100} %`],['用到這個頻率為止的資料再配一次，直到上限不變',v('f','上限'),' → ',v('f','上限')]],'線的阻抗沒有先假設，所以整體阻抗差一個比例時看不出來；要一起看「需要先相信」什麼。電容、電感和廠商資料接不接近，不用來選方法。');
}
/** What the pads add, and how it is taken off. */
export function padSteps(measured:boolean,bridged:boolean):HTMLElement{
 const w=()=>v('jω');
 return steps([['兩埠之間是待測件，兩埠到地是焊墊',v('Z'),' = −',frac(['1'],[v('Y','21')]),' ,  ',v('Y','地'),' = ',v('Y','11'),' + ',v('Y','21')],
  measured?['空焊墊板直接量到電容',v('C'),' = ',frac(['Im ',v('Y','地,空')],[v('ω')])]:['低頻時，到地的部分就是焊墊的電容',v('C'),' = ',frac(['Im ',v('Y','地')],[v('ω')])],
  ...(bridged?[['短接板扣掉空焊墊，剩下焊墊加短接的電感',w(),'(',v('L','焊墊'),' + ',v('L','短接'),') = 1 / (',v('y','短'),' − ',v('y','空'),')'] as Step,['短接和走線一樣寬時，由多出來的電容算它的電感',v('L','短接'),' = ',v('Z','c','2'),'(',v('C','短'),' − ',v('C','空'),')'] as Step]:[]),
  ['扣掉電容，再扣電感',v('Z','待測件'),' = ',frac(['1'],[v('y'),measured?' − ':'',...(measured?[v('y','空')]:[])]),' − ',w(),v('L','焊墊')]]);
}
/** What the terms of the analyzer say about an adapter that was not taken into account. */
export function adapterSteps():HTMLElement{
 const e=(a:string,b='')=>v('E',a,b);
 return steps([['正向和反向經過同一組硬體，校正對的話兩個方向會對得上',e('TF'),e('TR'),' = [',e('RR'),' + ',e('DR'),'(',e('LF'),' − ',e('SR'),')] [',e('RF'),' + ',e('DF'),'(',e('LR'),' − ',e('SF'),')]'],
  ['直通漏算了穿透是 t 的轉接頭，這四項就多乘了 t',e('T','錯'),' = ',v('t'),e('T'),' ,  ',e('L','錯'),' = ',v('t','','2'),e('L')],
  ['代回去是 t² 的二次方程式，係數全部來自校正檔',v('a'),v('t','','4'),' + ',v('b'),v('t','','2'),' + ',v('c'),' = 0'],
  ['相位從 0 Hz 的 0° 連續算起，斜率就是延遲',v('τ'),' = −',frac([v('dφ')],[v('dω')])],
  ['先還原成儀器的原始讀值，再用對的誤差項算一次',v('S','檔案'),' → ',v('S','原始'),' → ',v('S','修正')],
  ['檢查：被動元件出來的能量不會比進去的多',v('σ','max'),'(',v('S'),') ≤ 1']]);
}
export function kitSteps(limit:number):HTMLElement{
 return steps([['每個校正件各算一次，取最接近量測的參數',v('Γ','模型'),' = ',v('Γ','端'),exp('−2γℓ')],['整段頻率裡差最多的那一點',v('Δ'),' = max |',v('Γ','量測'),' − ',v('Γ','模型'),'|'],[`差 ${limit} 以內才算符合`,v('Δ'),` ≤ ${limit}　(${Math.round(20*Math.log10(limit))} dB)`]]);
}
export function extractSteps(kind:'open'|'short'|'load'|'thru'):HTMLElement{
 const w=v('ω'),delay:Step=['扣掉偏移線的延遲與損耗',v('Γ','端'),' ≈ ',v('Γ','量測'),exp('2γℓ'),' ,  ',v('γℓ'),' ≈ ',v('jωτ'),' + ',v('α'),'√f'];
 if(kind==='open')return steps([delay,['剩下的相位就是邊緣電容',v('C'),' = ',frac([v('j'),'(',v('Γ','端'),' − 1)'],[w,v('Z','0'),'(',v('Γ','端'),' + 1)'])],['隨頻率寫成三次式',v('C'),'(',v('f'),') = ',v('C','0'),' + ',v('C','1'),v('f'),' + ',v('C','2'),v('f','','2'),' + ',v('C','3'),v('f','','3')]]);
 if(kind==='short')return steps([delay,['剩下的相位就是寄生電感',v('L'),' = ',frac([v('Z','0'),'(1 + ',v('Γ','端'),')'],[v('jω'),'(1 − ',v('Γ','端'),')'])],['隨頻率寫成三次式',v('L'),'(',v('f'),') = ',v('L','0'),' + ',v('L','1'),v('f'),' + ',v('L','2'),v('f','','2'),' + ',v('L','3'),v('f','','3')]]);
 if(kind==='load')return steps([delay,['整段頻率取平均的反射',v('Γ','平均'),' = ',v('Γ','端'),' 的平均'],['反射換成阻抗',v('R'),' + ',v('jX'),' = ',v('Z','0'),frac(['1 + ',v('Γ','平均')],['1 − ',v('Γ','平均')])]]);
 return steps([['直通就是一段線',v('S','21'),' = ',exp('−γℓ')],['相位的斜率是延遲',v('τ'),' = −',frac([v('dφ')],[v('dω')])],['幅度隨頻率開根號下降，是損耗','|',v('S','21'),'| ≈ ',exp('−α√f')]]);
}
