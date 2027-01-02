import {magnitude,mul,sub} from './complex';
import type {ComplexMatrix} from './matrix';
/** Largest ratio of the power that comes out of both ports together to the power that goes in, for any pair of incident waves: the
 * larger eigenvalue of the conjugate transpose of S times S, whose trace is the sum of |S|² and whose determinant is |det S|². */
export function largestPower(s:ComplexMatrix):number{
 if(s.length!==2||s.some(r=>r.length!==2))throw Error('僅支援二埠矩陣');
 const [[a,b],[c,d]]=s,total=[a,b,c,d].reduce((n,v)=>n+magnitude(v)**2,0);return largerRoot(total,magnitude(sub(mul(a,d),mul(b,c))));
}
/** The same from the sum of |S|² and from |det S|. */
export const largerRoot=(total:number,det:number):number=>(total+Math.sqrt(Math.max(0,total*total-4*det*det)))/2;
/** How much one frequency counts against a network that must not give out more than it takes in, IEEE 370-2020, as programmed in
 * `IEEEP370_FD_QM.check_passivity` of scikit-rf 2.0.0: nothing up to a largest singular value of 1.00001, one full point at 0.1 more. */
export const passivityLoss=(power:number):number=>Math.max(0,(Math.sqrt(power)-1.00001)/.1);
/** Share of the frequencies that is left, in percent: above 99.9 good, above 99 acceptable, above 80 inconclusive, else poor. */
export const passivityPercent=(losses:ArrayLike<number>):number=>{let sum=0;for(let i=0;i<losses.length;i++)sum+=losses[i];return Math.max(0,losses.length-sum)/losses.length*100};
