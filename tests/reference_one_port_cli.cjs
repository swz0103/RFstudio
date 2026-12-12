const fs=require('node:fs');
const {parseTouchstone}=require('../build/packages/parsers/touchstone');
const {calibrateOnePort}=require('../build/packages/calibration/one-port');
const paths=process.argv.slice(2);
if(paths.length!==7)throw Error('Expected three known, three measured, one DUT');
const n=paths.map(p=>parseTouchstone(p,fs.readFileSync(p,'utf8')));
process.stdout.write(JSON.stringify([...calibrateOnePort(n.slice(0,3),n.slice(3,6),n[6])]));
