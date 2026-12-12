const {execFile}=require('node:child_process');
const {mkdirSync,readFileSync,watch}=require('node:fs');
const {createServer}=require('node:http');
const path=require('node:path');
const {promisify}=require('node:util');
const run=promisify(execFile);

async function buildProject(root){
 const outputDir=path.join(root,'release','.live-preview');
 const jsDir=path.join(outputDir,'build'),output=path.join(outputDir,'index.html');
 mkdirSync(outputDir,{recursive:true});
 await run(process.execPath,[path.join(root,'node_modules/typescript/bin/tsc'),'-p',path.join(root,'tsconfig.json'),'--outDir',jsDir],{cwd:root});
 await run(process.execPath,[path.join(root,'build-preview.cjs'),jsDir,output],{cwd:root});
 return readFileSync(output,'utf8');
}

/** Local development only. Failed builds never replace the last successful page. */
function startPreview({root=__dirname,port=Number(process.env.RF_PREVIEW_PORT??4173),build=buildProject,log=console.log}={}){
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
  const reload=`<script>setInterval(async()=>{try{const r=await fetch('/preview-revision',{cache:'no-store'});if(r.ok&&Number(await r.text())!==${revision})location.reload()}catch{}},1000)</script>`;
  res.writeHead(page?200:503,{'Content-Type':'text/html; charset=utf-8'}).end((page||'<!doctype html><meta charset="utf-8"><title>RF Studio 預覽</title><p>等待第一次成功建置…</p>')+reload);
 });
 server.once('close',()=>{closed=true;clearTimeout(timer);watchers.forEach(w=>w.close())});
 server.listen(port,'127.0.0.1',()=>{
  log(`RF Studio live preview http://127.0.0.1:${server.address().port}/`);
  for(const dir of ['apps','packages'])watchers.push(watch(path.join(root,dir),{recursive:true},schedule));
  watchers.push(watch(root,(_event,file)=>{if(['package.json','tsconfig.json','build-preview.cjs'].includes(String(file)))schedule()}));
  void rebuild();
 });
 return server;
}
module.exports={startPreview};
if(require.main===module)startPreview().on('error',error=>{console.error(error.message);process.exit(1)});
