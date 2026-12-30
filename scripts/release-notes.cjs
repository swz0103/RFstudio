// Prints what CHANGELOG.md says about the version in package.json, for the page of a release. Fails when it says nothing.
// node scripts/release-notes.cjs [version] [change log]
const fs=require('node:fs'),path=require('node:path'),root=path.join(__dirname,'..');
/** The part under "## version", without its heading; undefined when the version is not there or has no text. */
function notesFor(log,version){
 const lines=log.split(/\r?\n/),at=lines.findIndex(l=>l==='## '+version||l.startsWith('## '+version+' '));if(at<0)return undefined;
 const end=lines.findIndex((l,i)=>i>at&&/^## /.test(l));return lines.slice(at+1,end<0?undefined:end).join('\n').trim()||undefined;
}
module.exports={notesFor};
if(require.main===module){
 const version=process.argv[2]??JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version,notes=notesFor(fs.readFileSync(process.argv[3]??path.join(root,'CHANGELOG.md'),'utf8'),version);
 if(!notes){console.error('CHANGELOG.md has nothing about '+version);process.exit(1)}
 console.log(notes);
}
