import type {NetworkView} from '../model/network';
/** Exact source coverage; per-component selections are keyed by source and kind. */
export function kitSourceBand(n:NetworkView){
 const minHz=n.freqHz.at(0),maxHz=n.freqHz.at(-1);
 if(minHz===undefined||maxHz===undefined||!Number.isFinite(minHz)||!Number.isFinite(maxHz)||minHz<0||minHz>maxHz)throw Error('Invalid standard frequency range');
 return {minHz,maxHz,points:n.freqHz.length};
}
export function validateKitBand(n:NetworkView,minHz:number,maxHz:number){
 const coverage=kitSourceBand(n);
 if(!Number.isFinite(minHz)||!Number.isFinite(maxHz)||minHz<coverage.minHz||maxHz>coverage.maxHz||minHz>maxHz)throw Error('Fit band must be inside the original SnP frequency range');
 let points=0;for(const f of n.freqHz)if(f>=minHz&&f<=maxHz)points++;
 if(!points)throw Error('Fit band contains no measured frequency points');
 return {minHz,maxHz,points};
}
