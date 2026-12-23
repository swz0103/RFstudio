import type {DrawingPage} from "../../packages/rf-visio/book";
import {renderSvg} from "../../packages/rf-visio/svg";

/** Local browser print preview. SVG stays vector markup, not a PNG canvas.
 * The browser / selected PDF printer controls final font embedding and
 * rasterization. No external resources or PDF service are involved. */
export function openVisioPrint(pages:readonly DrawingPage[]){
 if(!pages.length||pages.length>32)throw Error("Invalid page count");
 // Render a bounded snapshot before opening the child window.
 const snapshot=pages.map(p=>({name:p.name,svg:renderSvg(p.drawing)}));
 if(snapshot.reduce((n,p)=>n+p.svg.length,0)>20_000_000)throw Error("Print document too large");
 const target=window.open("","_blank");
 if(!target)throw Error("請允許開啟列印預覽視窗");
 try{
  target.opener=null;
  const doc=target.document;
  doc.title="RF Visio — Print";
  doc.documentElement.lang="zh-Hant";
  const style=doc.createElement("style");
  style.textContent=`
@page{size:A4 landscape;margin:10mm}
*{box-sizing:border-box}
body{margin:0;background:#e8ebef;color:#243247;font:14px sans-serif}
.print-toolbar{position:sticky;top:0;padding:12px;background:white;border-bottom:1px solid #bfc6ce}
.print-toolbar button{padding:8px 18px;font:inherit;cursor:pointer}
.print-sheet{width:277mm;height:187mm;margin:12px auto;padding:0;background:white;overflow:hidden}
.print-heading{height:10mm;display:flex;align-items:center;justify-content:space-between;font-size:12pt;border-bottom:1px solid #c8cdd5;white-space:nowrap;overflow:hidden}
.print-name{overflow:hidden;text-overflow:ellipsis}
.print-sheet>svg{display:block;width:100%;height:175mm}
@media print{
 body{background:white}
 .print-toolbar{display:none!important}
 .print-sheet{margin:0;break-inside:avoid;break-after:page}
 .print-sheet:last-child{break-after:auto}
}
`;
  doc.head.append(style);
  const toolbar=doc.createElement("div");toolbar.className="print-toolbar";
  const button=doc.createElement("button");button.type="button";button.textContent="列印／另存 PDF";
  button.onclick=()=>target.print();
  const note=doc.createElement("span");note.textContent="  A4 橫向 · "+snapshot.length+" 頁；請在列印視窗選擇另存 PDF，關閉瀏覽器頁首頁尾。";
  toolbar.append(button,note);
  const main=doc.createElement("main");
  for(const [i,p] of snapshot.entries()){
   const section=doc.createElement("section");section.className="print-sheet";
   const heading=doc.createElement("header");heading.className="print-heading";
   const name=doc.createElement("span");name.className="print-name";name.textContent=p.name;
   const page=doc.createElement("span");page.textContent=(i+1)+" / "+snapshot.length;heading.append(name,page);
   const svg=new DOMParser().parseFromString(p.svg,"image/svg+xml").documentElement;
   if(svg.localName!=="svg"||svg.namespaceURI!=="http://www.w3.org/2000/svg")throw Error("Invalid print SVG");
   section.append(heading,doc.importNode(svg,true));main.append(section);
  }
  doc.body.replaceChildren(toolbar,main);
 }catch(e){target.close();throw e;}
}
