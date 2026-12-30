// Puts the compiled modules, styles, fonts and pictures into one file that opens without a server.
// node scripts/build.cjs [compiled folder] [output file]
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),{createHash}=require('node:crypto'),{execFileSync}=require('node:child_process');
const root=path.join(__dirname,'..'),web=path.join(root,'apps/web');
const buildDir=path.resolve(root,process.argv[2]??'build'),output=path.resolve(root,process.argv[3]??'release/RF_Studio.html');
const read=file=>fs.readFileSync(file,'utf8');

const modules=new Map();
(function walk(dir){
 for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
  const file=path.join(dir,entry.name);
  if(entry.isDirectory())walk(file);
  else if(file.endsWith('.js'))modules.set(path.relative(buildDir,file).replaceAll('\\','/'),read(file));
 }
})(buildDir);

/** Only what the entry really imports is delivered. */
function reachable(entry){
 const seen=new Set();
 (function visit(id){
  if(seen.has(id))return;
  const source=modules.get(id);if(source===undefined)throw Error('Missing bundled module: '+id);
  seen.add(id);
  for(const dep of ts.preProcessFile(source,true,true).importedFiles){
   if(!dep.fileName.startsWith('.'))throw Error('Unsupported bundle dependency: '+dep.fileName);
   visit(path.posix.normalize(path.posix.join(path.posix.dirname(id),dep.fileName))+'.js');
  }
 })(entry);
 return [...seen].sort();
}
function bundle(entry){
 const ids=reachable(entry),entries=ids.map(id=>JSON.stringify(id)+':function(require,module,exports){\n'+modules.get(id)+'\n}');
 console.log('Bundle '+entry+': '+ids.length+'/'+modules.size+' modules, '+entries.reduce((n,s)=>n+Buffer.byteLength(s),0)+' module bytes');
 return `(()=>{const modules={${entries.join(',')}};const cache={};function load(id){if(cache[id])return cache[id].exports;const m={exports:{}};cache[id]=m;modules[id](p=>{const parts=id.split('/');parts.pop();for(const t of p.split('/')){if(t==='..')parts.pop();else if(t!=='.')parts.push(t)}return load(parts.join('/')+'.js')},m,m.exports);return m.exports}load(${JSON.stringify(entry)})})();`;
}

const asset=(name,type)=>'data:'+type+';base64,'+fs.readFileSync(path.join(web,'assets',name)).toString('base64');
const boards=fs.readdirSync(path.join(web,'assets/boards')).sort().map(f=>'.b-img-'+f.replace('.webp','')+'{background-image:url('+asset('boards/'+f,'image/webp')+')}');
/** The scripts of the page, and nothing else: whatever a file brings along is refused by the browser, and so is every connection.
 * The browser reads line ends as one character, so they are written that way before the fingerprint is taken. */
const scripts=['window.rfParserWorker='+JSON.stringify(bundle('apps/web/browser/parser-worker.js')).replace(/</g,'\\u003c')+';',bundle('apps/web/main.js')].map(t=>t.replace(/\r\n?/g,'\n'));
const mark=text=>"'sha256-"+createHash('sha256').update(text).digest('base64')+"'";
const policy=["default-src 'none'",'script-src '+scripts.map(mark).join(' '),"style-src 'unsafe-inline'",'img-src data: blob:','font-src data:','worker-src blob:',"connect-src 'none'","base-uri 'none'","form-action 'none'"].join('; ');
/** Version, commit and its date, the same for every build of one commit; "+" says that the files were changed since. */
const git=(...args)=>{try{return execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()}catch{return ''}};
const commit=git('rev-parse','--short=12','HEAD'),version=[JSON.parse(read(path.join(root,'package.json'))).version,...(commit?[commit+(git('status','--porcelain','--untracked-files=no')?'+':''),git('show','-s','--format=%cs','HEAD')]:[])].join(' ');
const words=text=>text.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'})[c]);
const parts={
 __VERSION__:version,
 // The fonts, and a calculation that follows scikit-rf, are inside the file, so their licences travel with it.
 __LICENSES__:[['Inter','INTER-LICENSE.txt'],['Noto Sans TC','NOTO-LICENSE.txt'],['scikit-rf','SCIKIT-RF-LICENSE.txt']].map(([name,f])=>name+'\n\n'+words(read(path.join(web,'assets',f)).replace(/\r\n/g,'\n').trim())).join('\n\n\n'),
 __STYLES__:read(path.join(web,'base.css')),
 __FONT__:"@font-face{font-family:Inter;font-weight:100 900;src:url("+asset('inter-latin.woff2','font/woff2')+") format('woff2')}",
 // Only for the interface: exported pictures carry the face above, and this one would make every one of them 2 MB larger.
 __UI_FONT__:"@font-face{font-family:\"RF Sans TC\";font-weight:400 700;font-display:swap;src:url("+asset('noto-sans-tc.woff2','font/woff2')+") format('woff2')}",
 __BENCH_STYLES__:['app.css','frame/frame.css','cal/cal.css','diagram/diagram.css'].map(f=>read(path.join(web,f))).join('\n')+boards.join('\n'),
 __LOGO__:asset('logo.png','image/png'),
 __SCRIPTS__:scripts.map(t=>'<script>'+t+'</script>').join(''),
 __POLICY__:policy,
};
fs.writeFileSync(output,read(path.join(web,'index.html')).replace(/__[A-Z_]+__/g,key=>{if(!(key in parts))throw Error('Unknown template part: '+key);return parts[key]}));
