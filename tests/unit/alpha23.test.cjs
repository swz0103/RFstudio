const {test}=require('node:test'),a=require('node:assert/strict');
const fs=require('node:fs');
const {migrateLegacy}=require('../../build/packages/project/legacy');
const {reconstructLegacyRF}=require('../../build/packages/project/legacy-rf');
const {parseSource}=require('../../build/packages/parsers/dispatch');
const {index}=require('../../build/packages/model/network');
const {resolveCurves,validateMarkers}=require('../../build/packages/app/resolve-plot');
const {renderPlot}=require('../../build/packages/chart/multi');
const {packWorkspace,unpackWorkspace}=require('../../build/packages/project/workspace');
const {packBinary,unpackProject}=require('../../build/packages/project/binary');
const enc=new TextEncoder();const fixture=()=>JSON.parse(fs.readFileSync('tests/fixtures/alpha23-v49-rf.json','utf8'));
const migrate=v=>migrateLegacy(v,enc.encode(JSON.stringify(v)).buffer);
test('actual V0.49 snapshot: all three stores, exact asymmetric RI matrix, common 75 ohms and markers',async()=>{
 const raw=fixture(),before=JSON.stringify(raw),out=await migrate(raw);a.equal(JSON.stringify(raw),before);a.deepEqual(out.plots.map(p=>p.kind),['smith','xy','polar']);a.equal(out.plots[0].grid,'zy');const sheet=raw.data[0].sheets[0];const rf=out.sources.filter(s=>s.name.endsWith('.s2p'));a.equal(rf.length,1);
 const parsed=new Map(out.sources.map(s=>[s.id,parseSource(s.name,s.bytes)]));const n=parsed.get(rf[0].id).net;a.deepEqual(n.z0,[{re:75,im:0},{re:75,im:0}]);a.deepEqual(Array.from(n.freqHz),sheet.rows.map(r=>r[0]));
 for(let k=0;k<sheet.rows.length;k++)for(let i=0;i<2;i++)for(let j=0;j<2;j++){const c=sheet.cols.indexOf(`S${i+1}${j+1} (Real)`),off=index(n,k,i,j);a.equal(n.data[off],sheet.rows[k][c]);a.equal(n.data[off+1],sheet.rows[k][c+1]);}
 for(const p of out.plots){const curves=resolveCurves(p,id=>parsed.get(id));validateMarkers(p,curves);a.ok(renderPlot(p,curves).includes('<svg'));}
 a.deepEqual(out.plots[0].markers,[{traceId:'legacy-t1',index:1,number:1}]);a.deepEqual(out.plots[2].markers,[{traceId:'legacy-t2',index:0,number:2}]);a.deepEqual(out.plots[2].traces.map(t=>t.param),['1,0','0,1']);a.ok(out.warnings.some(w=>w.includes('拆為')));
 const restored=await unpackWorkspace(await packWorkspace(out.sources,out.plots));a.deepEqual(restored.plots,out.plots);for(let i=0;i<out.sources.length;i++)a.deepEqual(restored.sources[i].bytes,out.sources[i].bytes);
 const binary=await unpackProject(await packBinary(out.sources,out.plots,null));a.deepEqual(binary.plots,out.plots);
});
test('complete RF reconstruction for 1, 3 and 10 ports, row-major except two-port',()=>{
 for(const n of [1,3,10]){const cols=['Frequency (Hz)'],row=[1e9];for(let i=0;i<n;i++)for(let j=0;j<n;j++){const key=n<10?`S${i+1}${j+1}`:`S${i+1},${j+1}`;cols.push(...['dB','Phase °','Magnitude','Real','Imag'].map(s=>`${key} (${s})`));row.push(0,0,1,(i*n+j+1)/100,-(i*n+j+2)/100)}const v=reconstructLegacyRF({rf:true,z0:50,cols,rows:[row]});a.equal(v.network.ports,n);for(let i=0;i<n;i++)for(let j=0;j<n;j++){const off=index(v.network,0,i,j);a.equal(v.network.data[off],(i*n+j+1)/100);a.equal(v.network.data[off+1],-(i*n+j+2)/100)}}
});
test('invalid RF sheets fail closed: missing Z0, missing RI, wrong order, duplicate frequency and missing matrix',async()=>{
 for(const mutate of [s=>delete s.z0,s=>s.rows[0][4]=null,s=>[s.cols[6],s.cols[11]]=[s.cols[11],s.cols[6]],s=>s.rows[1][0]=s.rows[0][0],s=>{s.cols.pop();s.rows.forEach(r=>r.pop())}]){const v=fixture();mutate(v.data[0].sheets[0]);await a.rejects(migrate(v))}
});
test('invalid RF references and marker mismatch reject without mutation',async()=>{
 for(const mutate of [v=>v.stores.smith.curves[0].z0=50,v=>v.stores.smith.curves[0].x=5,v=>{v.stores.smith.curves[0]={...v.stores.polar.curves[0]}},v=>v.stores.smith.markers[0].f=1.5e9,v=>v.stores.smith.markers[0].y=0]){const v=fixture();mutate(v);const before=JSON.stringify(v);await a.rejects(migrate(v));a.equal(JSON.stringify(v),before)}
});
test('multi-page RF layout, separate stores and retained hidden curves',async()=>{
 const v=fixture(),{data,...snapshot}=v;snapshot.stores.polar.curves[1].hidden=true;const raw={format:'RF Studio Multi Plot',version:2,data,layout:2,pages:[{name:'Measurement',snapshot,extras:{lines:[{axis:'x',value:1}],notes:[],ratio:1.5,span:2,height:400}}]};const out=await migrate(raw);a.equal(out.overviewColumns,2);a.equal(out.plots.length,3);a.equal(out.plots[2].traces[1].hidden,true);a.deepEqual(out.plots[1].settings.references,[{axis:'x',value:1}]);for(const p of out.plots){a.deepEqual(p.tile,{span:2,minHeight:400});a.equal(p.aspectRatio,1.5)}
});
