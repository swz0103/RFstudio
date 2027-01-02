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
const reflectSteps=(both:string,reflect:string):Step[]=>[['標準件隔著直通看，會變成倒數',v('Γ'),'  ⟷  1 / ',v('Γ')],[`${both}各成一對，找出 Γ = ±1 的讀值`,v('m','+'),' ,  ',v('m','−')],[`匹配的直流電阻是填的，電感由${reflect}算出`,v('y','L'),' = ',frac([v('Z','0')],[v('R'),' + ',v('jωL')]),' ,  ',v('ωL'),' = −',v('R'),frac([v('G')],[v('B')])],['讀值換成導納，誤差就知道了',v('y'),' = ',v('y','L'),frac([v('q'),'(',v('m'),')'],[v('q'),'(',v('m','L'),')']),' ,  ',v('q'),' = ',frac([v('m'),' − ',v('m','+')],[v('m'),' − ',v('m','−')])]];
const three=():Step=>['三個已知的反射，解出每一埠的三個誤差',v('Γ','m'),' = ',v('e','00'),' + ',frac([v('e','10'),v('e','01'),v('Γ')],['1 − ',v('e','11'),v('Γ')])];
export function methodSteps(m:Method,ports:2|4,unknownThru=false,inTime=false):HTMLElement{
 const many=ports===4;
 if(m==='solt'&&unknownThru)return steps([three(),['直通只要兩個方向相同，就能定出傳輸追蹤',v('S','21'),' = ',v('S','12'),' ,  ',v('e','10'),v('e','32'),' = ±(',v('t','1'),v('t','2'),v('S','21m'),' / ',v('S','12m'),')',el('sup','','1/2')],['正負號由直通的相位決定，0 Hz 時相位是 0']],many?'四個埠各做一次步驟 1，再用三個直通接起來':'轉接頭或彎曲的線都可以當直通');
 if(m==='split'&&inTime)return steps([['直通的訊號到達的時間，就是中間',v('S','21'),'(',v('t'),') 在 ',v('t','0'),' 最大'],['在那之前的反射，屬於左邊的治具',v('S','11左'),' = ',v('S','11'),'(',v('t'),' < ',v('t','0'),')'],['其餘由兩半相接得出',v('S','22左'),' = ',frac([v('S','22'),' − ',v('S','22右')],[v('S','12')])],['兩半來回的反射也要算進去',v('S','21左','2'),' = ',v('S','21'),'(1 − ',v('S','22左'),v('S','11右'),')'],['再從量測扣掉兩半',v('T','DUT'),' = ',v('T','左','−1'),v('T','M'),v('T','右','−1')]],many?'差模和共模各分一次，再合起來':'右邊的治具用 S22 同樣處理');
 switch(m){
  case 'sol':return steps([three(),['反過來算出待測件',v('Γ'),' = ',frac([v('Γ','m'),' − ',v('e','00')],[v('e','10'),v('e','01'),' + ',v('e','11'),'(',v('Γ','m'),' − ',v('e','00'),')'])]]);
  case 'solt':return steps([three(),['直通：解出另一埠的匹配',v('e','22'),' = ',frac([v('x')],[v('e','10'),v('e','01'),' + ',v('e','11'),v('x')]),' ,  ',v('x'),' = ',v('S','11m'),' − ',v('e','00')],['傳輸追蹤',v('e','10'),v('e','32'),' = ',v('S','21m'),'(1 − ',v('e','11'),v('e','22'),')']],many?'四個埠各做一次步驟 1，再用三個直通接起來':'');
  case 'trl':case 'mtrl':return steps([['直通與傳輸線，各量一次',v('T','T'),' = ',v('A'),v('B'),' ,  ',v('T','L'),' = ',v('A'),v('L'),v('B')],['相除後的特徵值，就是傳播常數',v('T','L'),v('T','T','−1'),' = ',v('A'),v('L'),v('A','','−1'),' ,  ',v('λ'),' = ',exp('±γΔℓ')],['反射：兩埠相同，定出剩下的未知數',v('Γ','1'),' = ',v('Γ','2')],['扣掉兩側',v('T','DUT'),' = ',v('A','','−1'),v('T','M'),v('B','','−1')]],m==='mtrl'?'線越多，每個頻率越容易有合適的線長差':many?'埠 1 分別和埠 2、3、4 做一次，再接起來':'');
  case 'lrm':case 'lrrm':return steps(m==='lrm'?reflectSteps('短路、匹配','短路'):reflectSteps('短路、開路、匹配','開路'));
  case 'deembed':return steps([['量到的是三段相接',v('T','M'),' = ',v('T','左'),v('T','DUT'),v('T','右')],['兩側各乘反矩陣，只留下待測件',v('T','DUT'),' = ',v('T','左','−1'),v('T','M'),v('T','右','−1')]]);
  default:return steps([['直通板是左右兩半相接',v('T','2×'),' = ',v('T','左'),v('T','右')],['左右對稱，所以能分成兩半',v('S','21','2'),' = ',v('S','21,2×'),'(1 − ',v('S','22','2'),')'],['再從量測扣掉兩半',v('T','DUT'),' = ',v('T','左','−1'),v('T','M'),v('T','右','−1')]],'只適合左右一樣的治具');
 }
}
/** What each step means: which boards it uses and why it can be done. One text for every step of `methodSteps`. */
export function explained(m:Method,unknownThru=false,inTime=false):readonly string[]{
 const reflect='短路、開路、匹配各量一次。板子真正的反射 Γ 是已知的，Γm 是儀器讀到的。三條式子剛好解出三個未知數：方向性 e00、匹配 e11、反射追蹤 e10e01。兩埠各做一次。',pair=(which:string,rest:string,reflect:string)=>['直通把左右兩邊接起來，所以右邊讀到的標準件可以換算到左邊來看，換過去之後反射會變成倒數。這樣同一種標準件就有兩個讀值可以用。',`${which}各有左右兩個讀值。只要左右兩塊一樣，就能列出一個二次方程式，兩個解就是完美短路和完美開路會讀到的值。${rest}`,`上一步只得到比例，還缺一個刻度，刻度由匹配決定。匹配的直流電阻用電表量，填進來；沒有填時當作和檔案的參考阻抗相同。先當作匹配沒有電感，算出${reflect}的導納 G + jB。${reflect}沒有損耗，G 應該是零，不是零就是因為少算了匹配的電感。每個頻率都有一個答案，合成一個電感。`,'把匹配的讀值和它的導納對上之後，任何讀值都能換成導納。左右兩邊的影響就全部知道了，最後從待測件的讀值扣掉。'];
 if(m==='solt'&&unknownThru)return [reflect,'直通不必知道長度，只要兩個方向的穿透一樣就可以，被動的板子都符合。兩個方向相乘，就得到傳輸追蹤的平方。','開根號有正負兩個答案。相位從低頻一點一點往上接，延伸到 0 Hz 時要是 0 度，就知道該用哪一個。結果上會寫延伸後剩幾度，越接近 0 度越可靠。'];
 switch(m){
  case 'sol':return [reflect.replace('兩埠各做一次。','每一埠自己算自己的。'),'把三個誤差代回去，每個頻率各算一次，就是待測件的反射。'];
  case 'solt':return [reflect,'接上直通後，埠 1 看到的就是埠 2 的輸入端。把埠 1 自己的誤差扣掉，剩下的就是 e22。','同一次量測的穿透，扣掉兩邊來回反射的影響，就是傳輸追蹤。反方向再做一次，合起來就是常說的 12 項誤差。隔離要另外量，沒有量就當成零。'];
  case 'trl':case 'mtrl':return ['直通和傳輸線都可以寫成左邊的影響 A、右邊的影響 B。兩塊板子的接頭和走線一樣，差別只有中間多出來的那一段線。','兩個矩陣相除，B 就消掉了。剩下的矩陣，特徵值只和多出來的那段線有關，所以傳播常數是算出來的，線長和介電常數都不用先知道。','兩埠接同一種反射。反射是多少不必知道，只要兩埠相同就能定出剩下的未知數；正負號由它是短路還是開路決定。','左右兩邊都知道後，各乘反矩陣，就只剩待測件。結果以線的阻抗為準。放了兩埠的匹配，就從匹配的直流電阻和傳播常數算出線的阻抗；沒有匹配也沒有填時，當成和檔案的參考阻抗相同。'];
  case 'lrm':return pair('短路和匹配','短路板本身有多少電感都沒有關係。','短路');
  case 'lrrm':return pair('短路、開路和匹配','三種都用，多出來的一條式子用最小平方一起算，誤差比較小。短路板有多少電感、開路板有多少電容，都不必知道。','開路');
  case 'deembed':return ['治具和待測件前後相接。換成 T 參數，就是三個矩陣相乘。','左右治具的檔案各取反矩陣乘上去，就只剩待測件。治具檔的方向要對，埠 1 都朝左。'];
  default:return inTime?['訊號走到中間再反射回來，花的時間剛好等於走完整塊板子，所以 S21 到達的時間就是中間的位置。切開之前先把頻帶往上推算一倍，最高頻附近才不會失準；推算的點不會輸出。','比這個時間更早回來的反射都發生在左邊，取出來就是左治具的 S11。','左右兩半接起來要等於整塊直通板，剩下的項就由這個條件算出來。','兩半之間會來回反射，這一部分也要算進去，不然高頻會差很多。','左右都知道後，各乘反矩陣，就只剩待測件。']:['直通板就是左右兩邊的治具直接相接，中間沒有待測件。','兩半一樣，而且各自前後對稱時，一塊直通板就能分成兩半。','左右各乘反矩陣，就只剩待測件。'];
 }
}
/** How far apart two methods can be. */
export function compareSteps():HTMLElement{
 const t=(a:string)=>v('T',a),size=(...a:(Node|string)[])=>el('span','','|',...a,'|'),turn=(a:string)=>el('span','',v('c'),' ',el('span','b-math-v','e',el('sup','','j'+a)));
 return steps([['同一份讀值用兩種方法校正，只差左右各一個矩陣',t('方法'),' = ',v('X'),' ',t('基準'),' ',v('Y'),'′'],['待測件不同，X 和 Y 都一樣，所以用三個讀值就能解出來',v('X'),' , ',v('Y')],['參考面和阻抗調成一樣後，任何元件會變成多少都算得出來',v('S','方法'),' = ',v('f'),'(',v('S'),')'],['差最多的元件一定沒有損耗',v('S','11'),' = ',turn('α'),' ,  ',v('S','22'),' = ',turn('β'),' ,  ',size(v('S','21')),' = ',el('span','','√(1 − ',el('span','b-math-v','c',el('sup','','2')),')')],
  ['反射和穿透各找最大的差，穿透和自己的大小比',size('Δ',v('S','11')),' ,  ',size('Δ',v('S','22')),' ,  ',size('Δ',v('S','21')),' / ',size(v('S','21')),' ,  ',size('Δ',v('S','12')),' / ',size(v('S','12'))]],'四個裡最大的就是「最多差」。對任何被動元件都成立，不只這個待測件，中間沒有近似。電容、電感和廠商資料接不接近，不用來選方法。');
}
/** What the pads add, and how it is taken off. `grounded`: of a part on one port. */
export function padSteps(measured:boolean,bridged:boolean,grounded=false):HTMLElement{
 if(grounded)return steps([['三塊板各量一個反射，換成阻抗',v('Z'),' = ',v('Z','0'),' ',frac(['1 + ',v('Γ')],['1 − ',v('Γ')])],
  ['空焊墊和接地焊墊就說明了整段焊墊：電容在開路裡，電感在短路裡',v('C'),' = ',frac(['Im 1/',v('Z','空')],[v('ω')]),' ,  ',v('L'),' = ',frac(['Im ',v('Z','接地')],[v('ω')])],
  ['把焊墊從量測裡拿掉，長一點的焊墊也成立',v('Z','待測件'),' = ',v('Z','空'),' ',frac([v('Z','量測'),' − ',v('Z','接地')],[v('Z','空'),' − ',v('Z','量測')])]]);
 if(bridged)return steps([['短接板就是左右兩半的焊墊，中間用焊錫接起來',v('T','短接'),' = ',v('T','左'),' ',v('T','右'),' = ','(',v('A'),' ',v('B'),' ; ',v('C'),' ',v('A'),')'],
  ['每一半當成外面一個到地的電容、裡面一個串聯的電感',v('Y','焊墊'),' = ',frac([v('C')],['1 + ',v('A')]),' ,  ',v('Z','焊墊'),' = ',frac([v('B')],['2'])],
  ['左右各乘反矩陣，就只剩待測件',v('T','待測件'),' = ',v('T','左','−1'),' ',v('T','量測'),' ',v('T','右','−1')]]);
 return steps([['兩埠之間是待測件，兩埠到地是焊墊',v('Z'),' = −',frac(['1'],[v('Y','21')]),' ,  ',v('Y','地'),' = ',v('Y','11'),' + ',v('Y','12')],
  [measured?'空焊墊板直接量到電容，取 0 Hz 的值':'到地的部分就是焊墊的電容，取 0 Hz 的值',v('C'),' = ',frac(['Im ',v('Y',measured?'地,空':'地')],[v('ω')]),' ,  ',v('ω'),' → 0'],
  ['左右各扣掉電容，再扣電感',v('T','待測件'),' = ',v('T','左','−1'),' ',v('T','量測'),' ',v('T','右','−1')]]);
}
/** What the terms of the analyzer say about an adapter that was not taken into account. */
export function adapterSteps(/** With the switch terms. */whole=false):HTMLElement{
 const e=(a:string,b='')=>v('E',a,b),back:Step[]=[['相位從 0 Hz 的 0° 連續算起，斜率就是延遲',v('τ'),' = −',frac([v('dφ')],[v('dω')])],['先還原成儀器的原始讀值，再用對的誤差項算一次',v('S','檔案'),' → ',v('S','原始'),' → ',v('S','修正')],
  ['要不要扣，先看扣掉後兩個方向是不是更接近','| ',v('S','21'),' − ',v('S','12'),' |'],['看不出來再看能量：不會放大的元件，超過 1 多少就至少有多少量測誤差',v('σ','max'),'(',v('S'),') ≤ 1']];
 if(whole)return steps([['用校正檔的誤差項，還原出直通的原始讀值',v('M'),' = ',v('S','直通'),' ⊗ ',v('E')],
  ['拿掉切換項，兩個方向就共用同一組誤差',v('M','21','′'),' = (',v('M','21'),' − ',v('M','22'),v('M','21'),v('Γ','F'),') / (1 − ',v('M','12'),v('M','21'),v('Γ','F'),v('Γ','R'),')'],
  ['只假設轉接頭兩個方向相同，它的穿透和反射都解得出來',v('t'),' = ±(',v('A','12'),v('A','21'),')',el('sup','','1/2'),' ,  ',v('A','11'),' ,  ',v('A','22')],
  ['用真正的直通重新算負載匹配和傳輸追蹤',v('A'),' → ',e('L'),' ,  ',e('T')],...back]);
 return steps([['正向和反向經過同一組硬體，校正對的話兩個方向會對得上',e('TF'),e('TR'),' = [',e('RR'),' + ',e('DR'),'(',e('LF'),' − ',e('SR'),')] [',e('RF'),' + ',e('DF'),'(',e('LR'),' − ',e('SF'),')]'],
  ['直通漏算了穿透是 t 的轉接頭，這四項就多乘了 t',e('T','錯'),' = ',v('t'),e('T'),' ,  ',e('L','錯'),' = ',v('t','','2'),e('L')],
  ['代回去是 t² 的二次方程式，係數全部來自校正檔。另一個解會讓負載反射超過 1，不可能',v('a'),v('t','','4'),' + ',v('b'),v('t','','2'),' + ',v('c'),' = 0'],
  ...back]);
}
export function kitSteps(limit:number):HTMLElement{
 const g=(a='')=>v('Γ',a),less=(a:string)=>['(',g(),' − ',g(a),')'],of=(a:string)=>['(',g('i'),' − ',g(a),')'];
 return steps([['每個校正件各算一次，取整段頻率最接近量測的參數','Σ |',v('Γ','量測'),' − ',v('Γ','模型'),'|',el('sup','','2'),' 最小'],['整段頻率裡差最多的那一點',v('Δ'),' = max |',v('Γ','量測'),' − ',v('Γ','模型'),'|'],['參數 i 的差讓待測件差多少，j、k 是另外兩個校正件',v('Δ'),' · ',frac(['|',...less('j'),...less('k'),'|'],['|',...of('j'),...of('k'),'|'])],[`差 ${limit} 以內才算符合，和重接一次的差別差不多大`,v('Δ'),` ≤ ${limit}　(${String(Math.round(20*Math.log10(limit))).replace('-','−')} dB)`]]);
}
/** As many numbers as the data asks for, and no more where the model is close enough. */
const fewest=(what:string,limit:number):Step=>[`${what}：平均差 ${limit/10} 以內就用最簡單的，都不到才由 AIC 決定`,'AIC = ',v('N'),' ln(',frac(['Σ |',v('Δ'),'|',el('sup','','2')],[v('N')]),') + 2',v('k'),' 最小'];
export function extractSteps(kind:'open'|'short'|'load'|'thru',limit:number):HTMLElement{
 const w=v('ω'),delay:Step=['扣掉偏移線的延遲與損耗',v('Γ','端'),' ≈ ',v('Γ','量測'),exp('2γℓ'),' ,  ',v('γℓ'),' ≈ ',v('jωτ'),' + ',v('α'),'√f'],together='延遲、線阻抗和係數一起找最接近的，係數用幾個';
 if(kind==='open')return steps([delay,['剩下的相位就是邊緣電容',v('C'),' = ',frac([v('j'),'(',v('Γ','端'),' − 1)'],[w,v('Z','0'),'(',v('Γ','端'),' + 1)'])],['隨頻率最多寫成三次式',v('C'),'(',v('f'),') = ',v('C','0'),' + ',v('C','1'),v('f'),' + ',v('C','2'),v('f','','2'),' + ',v('C','3'),v('f','','3')],fewest(together,limit)]);
 if(kind==='short')return steps([delay,['剩下的相位就是寄生電感',v('L'),' = ',frac([v('Z','0'),'(1 + ',v('Γ','端'),')'],[v('jω'),'(1 − ',v('Γ','端'),')'])],['隨頻率最多寫成三次式',v('L'),'(',v('f'),') = ',v('L','0'),' + ',v('L','1'),v('f'),' + ',v('L','2'),v('f','','2'),' + ',v('L','3'),v('f','','3')],fewest(together,limit)]);
 if(kind==='load')return steps([['匹配是一個電阻，再串一個固定的電抗或一個電感',v('Z'),' = ',v('R'),' + ',v('jX'),'  或  ',v('R'),' + ',v('jωL')],['前面可以有一段短線，把反射轉一個角度',v('Γ','模型'),' ≈ ',frac([v('Z'),' − ',v('Z','0')],[v('Z'),' + ',v('Z','0')]),exp('−2γℓ')],['找整段頻率最接近量測的數值','Σ |',v('Γ','量測'),' − ',v('Γ','模型'),'|',el('sup','','2'),' 最小'],fewest('要不要線、用哪一種',limit)]);
 return steps([['直通就是一段線',v('S','21'),' = ',exp('−γℓ')],['相位的斜率是延遲',v('τ'),' = −',frac([v('dφ')],[v('dω')])],['幅度隨頻率開根號下降，是損耗','|',v('S','21'),'| ≈ ',exp('−α√f')],['延遲、損耗、線阻抗一起找，四個 S 參數都最接近','Σ |',v('S','量測'),' − ',v('S','模型'),'|',el('sup','','2'),' 最小']]);
}
