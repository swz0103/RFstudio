// Coefficients of one measured standard as the extraction view works them out: {path, kind, min, max, limit} in, the fit out.
const fs=require('node:fs');
const {parseTouchstone}=require('../../build/packages/parsers/touchstone');
const {extractKit}=require('../../build/packages/calibration/kit-extract');
const {path,kind,min,max,limit=.01}=JSON.parse(fs.readFileSync(0,'utf8'));
process.stdout.write(JSON.stringify(extractKit(parseTouchstone(path,fs.readFileSync(path,'utf8')),kind,min,max,limit).fit));
