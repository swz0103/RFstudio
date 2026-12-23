const fs=require('node:fs');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {fitReflectionKit,fitThruKit}=require('../../build/packages/calibration/kit-fit');
const {path,kind,offset,min,max,tolerance,order}=JSON.parse(fs.readFileSync(0,'utf8'));
const n=parseTouchstone(path,fs.readFileSync(path,'utf8'));
const q=kind==='thru'?fitThruKit(n,offset,min,max,tolerance):fitReflectionKit(n,kind,offset,order,min,max,tolerance);
process.stdout.write(JSON.stringify(q));
