const test=require('node:test'),assert=require('node:assert/strict');
const {nameHints,namesHalves,slotsOf,rank,autofill,filePorts,lineCount}=require('../../build/packages/calibration/file-match');
const net=(ports,data=new Float64Array(2*ports*ports).fill(.5))=>({ports,freqHz:Float64Array.of(1),z0:[],data}),file=(name,ports)=>({id:name,name,net:ports?net(ports):undefined});
test('file names say which standard, port, pair and length',()=>{
 assert.deepEqual(['short_port2.s1p','open_A.s1p','Load-1.s1p','through_1_2.s2p','line_2_5mm.s2p','line_0_0mm.s2p','line_15mm.s2p','sw_forward.s1p','Gamma_12.s1p','amplifier_board.s2p','直通.s2p'].map(n=>{const h=nameHints(n);return [h.kind,h.port,h.pair?.join(),h.lengthM]}),
  [['short',1,undefined,undefined],['open',0,undefined,undefined],['load',0,undefined,undefined],['thru',1,'0,1',undefined],['line',undefined,undefined,.0025],['thru',undefined,undefined,0],['line',undefined,undefined,.015],['switch',1,undefined,undefined],['switch',0,'0,1',undefined],[undefined,undefined,undefined,undefined],['thru',undefined,undefined,undefined]]);
});
test('two digits after an underscore are a fraction to be confirmed',()=>{
 const at=n=>{const h=nameHints(n);return [h.lengthM===undefined?undefined:Number((h.lengthM*1e3).toPrecision(9)),!!h.unsure]};
 assert.deepEqual(['line_2_50mm.s2p','line_12_25mm.s2p','line_2_5mm.s2p','line_2.50mm.s2p','line_3_250um.s2p','line_20251225_50mm.s2p','line_50mm.s2p'].map(at),[[2.5,true],[12.25,true],[2.5,false],[2.5,false],[.25,false],[50,false],[50,false]]);
});
test('a full SOLT set is filled by name and the rest becomes the device',()=>{
 const files=['load_port2','amp','open_port1','through_1_2','short_port1','load_port1','open_port2','short_port2'].map(n=>file(n,/amp|thr/.test(n)?2:1));
 assert.deepEqual(autofill(slotsOf('solt',2),files,{}),{short0:'short_port1',short1:'short_port2',open0:'open_port1',open1:'open_port2',load0:'load_port1',load1:'load_port2',thru12:'through_1_2',dut:'amp'});
 // A choice made by hand stays; two unnamed files are not guessed.
 assert.equal(autofill(slotsOf('solt',2),[...files,file('other',2)],{short0:'open_port1'}).short0,'open_port1');assert.equal(autofill(slotsOf('solt',2),[...files,file('other',2)],{}).dut,undefined);
});
test('lines are filled from short to long and one two-port reflect serves both ports',()=>{
 const files=['line_10_0mm','short_0_0mm','line_0_0mm','line_2_5mm','step_line'].map(n=>file(n,2)),got=autofill(slotsOf('mtrl',2,2),files,{});
 assert.equal(lineCount(files),2);assert.deepEqual([got.thru12,got['line1:12'],got['line2:12'],got.reflect0,got.reflect1],['line_0_0mm','line_2_5mm','line_10_0mm','short_0_0mm','short_0_0mm']);
});
test('four ports: 15 files find their places',()=>{
 const files=[...['short','open','load'].flatMap(k=>[4,3,2,1].map(p=>file(`${k}_p${p}`,1))),...['14','12','13'].map(p=>file('thru_'+p,2)),file('dut',4)],got=autofill(slotsOf('solt',4),files,{});
 assert.equal(Object.keys(got).length,16);for(const p of [1,2,3,4])assert.equal(got['open'+(p-1)],'open_p'+p);for(const p of ['12','13','14'])assert.equal(got['thru'+p],'thru_'+p);
});
test('four ports: names say that the thrus are 1-2, 3-4 and 1-3',()=>{
 const files=names=>[...['short','open','load'].flatMap(k=>[1,2,3,4].map(p=>file(`${k}_p${p}`,1))),...names.map(p=>file('thru_'+p,2)),file('dut',4)],keys=s=>s.filter(q=>q.kind==='thru').map(q=>q.key);
 assert.equal(namesHalves(files(['12','34','13'])),true);for(const n of [['12','13','14'],['12','34','13','14'],[]])assert.equal(namesHalves(files(n)),false);
 assert.deepEqual(keys(slotsOf('solt',4,1,false,false,true)),['thru12','thru34','thru13']);assert.deepEqual(keys(slotsOf('trl',4,1,false,false,true)),['thru12','thru13','thru14']);assert.deepEqual(keys(slotsOf('solt',2,1,false,false,true)),['thru12']);
 const got=autofill(slotsOf('solt',4,1,false,false,true),files(['13','34','12']),{});for(const p of ['12','34','13'])assert.equal(got['thru'+p],'thru_'+p);
});
test('unusable files come last with the reason, the best one first',()=>{
 const slots=slotsOf('solt',2),thru=slots.find(s=>s.key==='thru12'),list=rank(thru,[file('table'),file('short_port1',1),file('amp',2),file('thru',2)]);
 assert.deepEqual(list.map(o=>[o.name,o.best,!!o.reason]),[['thru',true,false],['amp',false,false],['table',false,true],['short_port1',false,true]]);
 assert.match(list[3].reason,/一埠.*二埠/);assert.deepEqual(filePorts(slots[1],net(2)),{ports:[1]});assert.deepEqual(filePorts(thru,net(4)),{ports:[0,1]});
 assert.equal(rank(thru,[file('amp',2)])[0].best,false);
});
test('designed lines cover the asked range with the fewest boards',()=>{
 const {chooseTrlLines,designTrlLines}=require('../../build/packages/calibration/trl-line-design');
 for(const [lo,hi,n] of [[1e9,8e9,1],[1e9,40e9,2],[1e8,2e10,3]]){const l=chooseTrlLines(2.9,1e-3,lo,hi),q=designTrlLines({effectivePermittivity:2.9,thruLengthM:1e-3,lineLengthsM:l,startHz:lo*1.0000001,stopHz:hi*.9999999});assert.equal(l.length,n);assert.ok(q.fullyCovered,JSON.stringify(q.gaps));assert.ok(l.every((v,i)=>v>1e-3&&(!i||v>l[i-1])))}
 assert.throws(()=>chooseTrlLines(2.9,0,1e9,1e9));
});
test('a two-port file that holds one reflection only counts as a one-port file',()=>{
 const slots=slotsOf('solt',2),at=(key,data)=>filePorts(slots.find(s=>s.key===key),net(2,Float64Array.from(data))).ports,z=[0,0],r=[.9,.1],one=[1,0];
 assert.deepEqual([at('short0',[...r,...z,...z,...z]),at('short1',[...r,...z,...z,...z])],[[0],[0]]);assert.deepEqual([at('short0',[...z,...z,...z,...r]),at('short1',[...z,...z,...z,...r])],[[1],[1]]);
 assert.deepEqual(at('short1',[...r,...one,...one,...one]),[0],'0 dB and 0° stand for nothing as well');
 // Two real reflections, a thru without reflection, and a perfect load are what they are.
 for(const d of [[...r,...z,...z,...r],[...z,...one,...one,...z],[...z,...z,...z,...z]])assert.deepEqual([at('short0',d),at('short1',d)],[[0],[1]]);
 // So each port gets a file of its own.
 const only=id=>({...file(id,2),net:net(2,Float64Array.from([...r,...z,...z,...z]))}),got=autofill(slots,[only('short_p1'),only('short_p2')],{});assert.deepEqual([got.short0,got.short1],['short_p1','short_p2']);assert.equal(autofill(slots,[only('short')],{}).short1,undefined);
});
test('one-port method on two ports: one file for each, or one two-port file for both',()=>{
 const slots=slotsOf('sol',2),std=(end,ports)=>['short','open','load'].map(k=>file(k+end,ports)),fill=files=>autofill(slots,files,{});
 assert.deepEqual(slots.filter(s=>!s.optional).map(s=>s.key),['short0','open0','load0','dut'],'the second port can stay empty');
 assert.deepEqual(fill([...std('_p1',1),...std('_p2',1),file('part_p1',1),file('part_p2',1)]),{short0:'short_p1',short1:'short_p2',open0:'open_p1',open1:'open_p2',load0:'load_p1',load1:'load_p2',dut:'part_p1',dut1:'part_p2'});
 assert.deepEqual(fill([...std('',2),file('amp',2)]),{short0:'short',short1:'short',open0:'open',open1:'open',load0:'load',load1:'load',dut:'amp',dut1:'amp'});
 assert.deepEqual(fill([...std('',1),file('amp',2)]),{short0:'short',open0:'open',load0:'load',dut:'amp'},'no second port without its standards');
 // Two numbered parts are two parts, not two ports.
 const parts=fill([...std('_p1',1),...std('_p2',1),file('board_1',1),file('board_2',1)]);assert.equal(parts.dut,undefined);assert.equal(parts.dut1,undefined);
});
test('LRM and LRRM take the boards of SOLT that they need, for two ports, with switch terms if there are any',()=>{
 const keys=m=>slotsOf(m,2).filter(s=>!s.optional).map(s=>s.key);assert.deepEqual(keys('lrm'),['short0','short1','load0','load1','thru12','dut']);assert.deepEqual(keys('lrrm'),['short0','short1','open0','open1','load0','load1','thru12','dut']);assert.deepEqual(slotsOf('lrm',2).filter(s=>s.optional).map(s=>s.key),['match-line','switch0','switch1','match-value0','match-value1']);
 // Files that were found for SOLT are found for these as well.
 const files=[file('short',2),file('open',2),file('load',2),file('thru',2),file('amp',2)],solt=autofill(slotsOf('solt',2),files,{});for(const m of ['lrm','lrrm']){const got=autofill(slotsOf(m,2),files,{});for(const [k,v] of Object.entries(got))assert.equal(v,solt[k],m+' '+k)}
 // One line tells the loads apart, and the longest starts to do so at the lowest frequency. What a load is known to be is never guessed from a name.
 const lined=autofill(slotsOf('lrrm',2),[...files,file('line_4mm',2),file('line_8_5mm',2),file('line_0_5mm',2),file('匹配已知值',1)],{});assert.equal(lined['match-line'],'line_8_5mm');assert.equal(lined['match-value0'],undefined);assert.equal(lined['match-value1'],undefined);
});
test('boards of pads are no standards and no device, whatever word is in their name',()=>{
 for(const n of ['空焊墊','C1_空焊墊','empty_pad','pads-only'])assert.equal(nameHints(n+'.s2p').kind,'padOpen',n);for(const n of ['短接焊墊','bridged_pad','接地焊墊','R1_grounded_pads','shorted pads','pad_bridged'])assert.equal(nameHints(n+'.s2p').kind,'padShort',n);
 // These could as well be standards that stand on pads, so they stay what they were.
 assert.equal(nameHints('open_pad.s2p').kind,'open');assert.equal(nameHints('pad_short.s2p').kind,'short');
 const got=autofill(slotsOf('solt',2),[file('空焊墊',2),file('短接焊墊',2),file('短路',2),file('開路',2),file('匹配',2),file('直通',2),file('amp',2)],{});assert.deepEqual([got.short0,got.open0,got.dut],['短路','開路','amp']);
});
