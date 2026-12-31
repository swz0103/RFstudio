const {execFile}=require('node:child_process');
const {existsSync,mkdirSync,readFileSync,watch}=require('node:fs');
const {createServer}=require('node:http');
const {createHash}=require('node:crypto');
const path=require('node:path');
const {promisify}=require('node:util');
const run=promisify(execFile);

async function buildProject(root){
 const outputDir=path.join(root,'release','.live-preview');
 const jsDir=path.join(outputDir,'build'),output=path.join(outputDir,'index.html');
 mkdirSync(outputDir,{recursive:true});
 await run(process.execPath,[path.join(root,'node_modules/typescript/bin/tsc'),'-p',path.join(root,'tsconfig.json'),'--outDir',jsDir],{cwd:root});
 await run(process.execPath,[path.join(root,'scripts/build.cjs'),jsDir,output],{cwd:root});
 return readFileSync(output,'utf8');
}

/** The delivered page runs only its own scripts and connects to nothing; the preview adds its reload script and its own address. */
const admit=(page,script)=>page.replace('script-src ',`script-src 'sha256-${createHash('sha256').update(script).digest('base64')}' `).replace("connect-src 'none'","connect-src 'self'");

/** Local development only. Failed builds never replace the last successful page. */
function startPreview({root=path.join(__dirname,'..'),port=Number(process.env.RF_PREVIEW_PORT??4173),build=buildProject,log=console.log}={}){
 if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid RF_PREVIEW_PORT');
 let page='',revision=0,building=false,queued=false,timer,closed=false;
 const watchers=[];
 async function rebuild(){
  if(closed)return;
  if(building){queued=true;return}
  building=true;
  try{
   const next=await build(root);
   if(next!==page){page=next;revision++;log(`Preview refreshed (build ${revision})`)}
  }catch(error){log(error.stdout||error.stderr||error.message)}
  finally{building=false;if(queued){queued=false;void rebuild()}}
 }
 function schedule(){clearTimeout(timer);timer=setTimeout(()=>void rebuild(),180)}
 const server=createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET'){res.writeHead(405).end();return}
  if(req.url==='/preview-revision'){res.writeHead(200,{'Content-Type':'text/plain'}).end(String(revision));return}
  if(req.url!=='/'){res.writeHead(404).end();return}
  const reload=`(function(){
 const builtRevision=${revision};
 let checking=false,reloading=false;
 const state=()=>typeof window.rfPreviewReloadState==='function'?window.rfPreviewReloadState():'safe';
 function refresh(force=false){
  if(reloading)return;
  const current=state();
  if(current==='busy')return;
  if(current==='dirty'&&(!force||!confirm('尚有未保存的工作區變更。重新載入將捨棄這些變更，確定繼續？')))return;
  reloading=true;location.reload();
 }
 function pending(current){
  let panel=document.getElementById('rf-preview-pending');
  if(!panel){
   panel=document.createElement('aside');panel.id='rf-preview-pending';
   panel.style.cssText='position:fixed;bottom:16px;right:16px;max-width:calc(100vw - 32px);z-index:2147483647;padding:12px 16px;border:1px solid #d5b66e;border-radius:8px;background:#fff8e6;color:#423411;box-shadow:0 4px 20px #0002;font:14px system-ui,sans-serif;box-sizing:border-box';
   const message=document.createElement('span');message.id='rf-preview-message';message.setAttribute('role','status');
   const button=document.createElement('button');button.type='button';button.id='rf-preview-reload';button.textContent='重新載入';button.style.marginLeft='12px';button.onclick=()=>refresh(true);
   panel.append(message,button);document.body.append(panel);
  }
  panel.querySelector('#rf-preview-message').textContent=current==='busy'?'新版本已就緒，等待工作區處理完成。':'新版本已就緒，未保存工作區已保留。請先保存，或確認捨棄後重新載入。';
  panel.querySelector('button').disabled=current==='busy';
 }
 setInterval(async()=>{
  if(checking||reloading)return;checking=true;
  try{
   const r=await fetch('/preview-revision',{cache:'no-store'});
   if(r.ok&&Number(await r.text())!==builtRevision){
    const current=state();if(current==='safe')refresh();else pending(current);
   }
  }catch{}finally{checking=false}
 },1000);
})();`;
  res.writeHead(page?200:503,{'Content-Type':'text/html; charset=utf-8'}).end((page?admit(page,reload):'<!doctype html><meta charset="utf-8"><title>RF Studio 預覽</title><p>等待第一次成功建置…</p>')+'<script>'+reload+'</script>');
 });
 server.once('close',()=>{closed=true;clearTimeout(timer);watchers.forEach(w=>w.close())});
 server.listen(port,'127.0.0.1',()=>{
  log(`RF Studio live preview http://127.0.0.1:${server.address().port}/`);
  for(const dir of ['apps','packages','scripts'].filter(d=>existsSync(path.join(root,d))))watchers.push(watch(path.join(root,dir),{recursive:true},schedule));
  watchers.push(watch(root,(_event,file)=>{if(['package.json','tsconfig.json'].includes(String(file)))schedule()}));
  void rebuild();
 });
 return server;
}
module.exports={startPreview};
if(require.main===module)startPreview().on('error',error=>{console.error(error.message);process.exit(1)});
