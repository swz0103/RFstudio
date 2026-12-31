/** Errors nobody expected. They are said, and kept for the person who has to report them; nothing is sent anywhere.
 * The same one from the same place is counted, whatever led there: browsers write the way there differently. */
const kept:{readonly at:string;readonly key:string;readonly text:string;times:number}[]=[];
/** Where the page lies on this computer is nobody's business. */
const here=location.href.replace(/[?#].*$/,''),folder=here.replace(/[^/]*$/,'');
const clean=(t:string)=>t.replaceAll(here,'').replaceAll(folder,'').replace(/\bfile:\/\/\S*\//g,'');
export const faults=():readonly {readonly at:string;readonly text:string;readonly times:number}[]=>kept;
/** Chromium says this when a panel is measured twice in one frame; nothing is lost. */
const HARMLESS=/^ResizeObserver loop/;
/** All that a browser says when it keeps the reason to itself, as WebKit does for a page opened from a file. */
const HIDDEN=/^Script error\.?$/;
export function watchFaults(say:(text:string)=>void){
 const note=(e:unknown,fallback:string)=>{
  const what=e instanceof Error?e:undefined,said=clean(what?.message||(typeof e==='string'?e:'')||fallback),message=HIDDEN.test(said)?'瀏覽器沒有提供細節':said;if(HARMLESS.test(message))return;
  const name=what?`${what.name}: ${message}`:message,way=(what?.stack??'').split('\n').filter(l=>/^\s*at |@/.test(l)).slice(0,8).map(l=>clean(l.trim()));
  const key=`${name}\n${way[0]??''}`,same=kept.find(q=>q.key===key);
  if(same)same.times++;else{kept.push({at:new Date().toLocaleTimeString('zh-Hant',{hour12:false}),key,text:[name,...way].join('\n').trim().slice(0,2000),times:1});if(kept.length>20)kept.shift()}
  say(`程式發生沒預期的錯誤，剛才的動作可能沒有完成：${message.slice(0,120)}。請先存檔；「關於」裡可以複製診斷資料`);
 };
 addEventListener('error',e=>note(e.error,e.message));addEventListener('unhandledrejection',e=>note(e.reason,'沒有說明的錯誤'));
}
