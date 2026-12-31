import {el} from '../dom';
/** The browser writes the PDF, with real letters and vector lines. `css` sets the paper; the page itself is hidden meanwhile. */
export function printSheets(title:string,css:string,sheets:readonly HTMLElement[]):void{
 const box=el('div','b-print'),rule=el('style'),name=document.title;rule.textContent=css;box.append(rule,...sheets);document.body.append(box);document.title=title;
 addEventListener('afterprint',()=>{box.remove();document.title=name},{once:true});window.print();
}
