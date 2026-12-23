const fs=require('node:fs'),{createHash}=require('node:crypto');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {prepareSolt}=require('../../build/packages/calibration/solt-session');
const {calibrateSolt}=require('../../build/packages/calibration/solt-sweep');
const read=p=>{const bytes=fs.readFileSync(p);return {...parseTouchstone(p,bytes.toString('utf8')),sourceId:createHash('sha256').update(bytes).digest('hex')};};
const [short,load,open,thru,dut]=process.argv.slice(2).map(read);
const rows=[...calibrateSolt(prepareSolt({standardMode:'ideal',measured:[short,load,open],measuredThru:thru,isolation:{kind:'explicit-zero'},dut}))];
process.stdout.write(JSON.stringify(rows));
