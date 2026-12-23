const fs=require('node:fs');
const {embedTwelveTerm,correctTwelveTerm,solveIdealThru,solveKnownThru}=require('../../build/packages/calibration/twelve-term');
const {terms,duts,thrus,measured,knownThrus,measuredKnownThrus}=JSON.parse(fs.readFileSync(0,'utf8'));
const rows=terms.map((e,i)=>{const fitted=solveIdealThru(e.forward,e.reverse,thrus[i],{forward:e.forward.isolation,reverse:e.reverse.isolation});const knownFit=solveKnownThru(e.forward,e.reverse,knownThrus[i],measuredKnownThrus[i],{forward:e.forward.isolation,reverse:e.reverse.isolation});return {embedded:embedTwelveTerm(duts[i],e),fitted,corrected:correctTwelveTerm(measured[i],fitted),knownFit,knownCorrected:correctTwelveTerm(measured[i],knownFit)}});
process.stdout.write(JSON.stringify(rows));
