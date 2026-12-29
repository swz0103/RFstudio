import {act,el} from '../dom';
import {icon} from './icons';
type Keys=readonly (readonly [string,string])[];
/** Every key the program listens to, by page. The same as in Office, Visio, Excel and Origin where these have one. */
export const SHORTCUTS:readonly (readonly [string,Keys])[]=[
 ['每一頁',[['Ctrl S','儲存'],['Ctrl Shift S','另存新檔'],['Ctrl O','開啟專案'],['Ctrl Z','復原'],['Ctrl Y','重做'],['Ctrl K','搜尋功能、檔案、圖表'],['Ctrl P','輸出'],['Ctrl F1','收起或打開工具列'],['Alt 1 – 5','切換頁面'],['F1','這張表']]],
 ['打字時',[['Ctrl B、I','粗體、斜體'],['Ctrl =','下標'],['Ctrl Shift =','上標']]],
 ['圖表',[['按住左鍵拖曳','放大到框選的範圍'],['連按兩下文字','改內容'],['Del','刪除選取的曲線、文字或圖形'],['Ctrl R','看全部'],['Ctrl I','放大'],['Ctrl M','縮小'],['Ctrl J','複製圖片'],['Ctrl G','輸出圖片'],['Ctrl U','圖表細節'],['F6','下一個視窗'],['滾輪','放大、縮小；在刻度上只縮放那一軸'],['按住右鍵或滾輪拖曳','移動範圍'],['拖曳標記、參考線、文字','移動；方向鍵移一點'],['Ctrl 點曲線','一次選好幾條'],['拖曳表格的欄名','加到圖上']]],
 ['表格',[['F2','編輯這一格'],['Tab、Enter','一列一列往下填'],['=','輸入公式，再點格子就填進去'],['Ctrl F、H','尋找、取代'],['Ctrl 點格子','分開選好幾塊'],['拖曳選取的邊框','搬移，按著 Ctrl 是複製'],['Ctrl C、X、V','複製、剪下、貼上'],['拖曳右下角方塊','填滿'],['Ctrl D','向下填滿'],['Ctrl R','向右填滿'],['Ctrl A','全選'],['Ctrl 空白鍵','選整欄'],['Shift 空白鍵','選整列'],['Ctrl Shift +','插入欄'],['Ctrl −','刪除欄或清除'],['Ctrl Shift L','篩選'],['F11、Alt F1','畫成圖']]],
 ['方塊圖',[['按住右鍵拖曳','移動畫面'],['Ctrl 滾輪','縮放'],['Ctrl Shift 拖曳','放大到框選的範圍'],['Ctrl 0','看全部'],['Ctrl Shift I','100%'],['Ctrl 1','選取'],['Ctrl 2、T','文字'],['Ctrl 3、Ctrl 6','畫線、接線'],['Ctrl 5、P','折線、曲線'],['Ctrl 7','弧線'],['Ctrl 8','矩形'],['Ctrl 9','圓'],['選取後直接打字','寫名稱'],['F2','改文字'],['Ctrl B、I','粗體、斜體'],['Ctrl D','再製'],['Ctrl R、L','向右、向左轉 90°'],['Ctrl H、J','左右、上下翻轉'],['Ctrl G','組成群組'],['Ctrl Shift G、U','解散群組'],['Ctrl Shift F、B','移到最上層、最下層'],['Ctrl Shift P','格式刷'],['F8','對齊'],['Ctrl F、F3','尋找與取代'],['Ctrl Shift L','元件庫'],['方向鍵','移動一格，加 Shift 移動一點']]],
];
export function openShortcuts(first:string){
 if(document.querySelector('dialog[open]'))return;const d=el('dialog','w-keys');d.setAttribute('aria-label','快捷鍵');
 const list=[...SHORTCUTS].sort((a,b)=>Number(b[0]===first)-Number(a[0]===first)),shut=act('',()=>d.close(),'b-icon','關閉快捷鍵');shut.append(icon('x'));
 d.append(el('header','',el('h2','','快捷鍵'),shut),el('div','w-keys-body',...list.map(([name,keys])=>el('section','',el('h3','',name),...keys.map(([k,what])=>el('div','',el('span','',what),el('kbd','',k)))))));
 d.onclick=e=>{if(e.target===d)d.close()};d.onclose=()=>d.remove();document.getElementById('bench')!.append(d);d.showModal();
}
