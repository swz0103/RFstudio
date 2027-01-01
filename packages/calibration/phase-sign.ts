import {scale,type Complex} from '../rf-core/complex';
/* A value known but for its sign at every frequency, whose phase goes on from point to point. Twice the phase does not depend on the
 * sign, so it is followed over frequency (J. Du, X. Chen, J. Wu and Y. Wang, J. Phys.: Conf. Ser. 2724, 012004, 2024,
 * 10.1088/1742-6596/2724/1/012004, sec. 2.3.3), and the sign is settled once for the whole sweep. It can be followed as long as it
 * turns by less than half a turn between two points. */
const TURN=2*Math.PI,wrap=(v:number)=>v-TURN*Math.round(v/TURN),angle=(z:Complex)=>Math.atan2(z.im,z.re);
export interface FollowedSign{/** Whether the sign of each value has to be turned. */readonly turned:readonly boolean[];
 /** Delay that the phase shows, one way for what passes through. */readonly seconds:number;
 /** The longest delay that can be followed over these frequencies. */readonly most:number;
 /** Phase in degrees that is left for 0 Hz, or with a given delay at the lowest frequency. It should be none; at 90 the sign
  * could as well be the other one. */readonly left:number}
/** `start` is the sign at 0 Hz. With a delay, the value is expected to be nearest to it at the lowest frequency; what remains is
 * followed from there. Without one, the phase has to point at `start` for 0 Hz, as it does for any cable, line or adapter: it is
 * continued to 0 Hz as a straight line (US 6,300,775 B1, 2001, column 12). Each point counts by 1 / f², so the line is the one whose
 * phase delay, phase over frequency, is the most constant. That weight is our own choice, because what bends the phase of a line
 * grows with the frequency: on 10 cm of microstrip from 10 MHz to 50 GHz equal weights take the wrong sign
 * (tests/unit/phase-sign.test.cjs). Undefined values are skipped. */
export function followSign(hz:ArrayLike<number>,values:readonly (Complex|undefined)[],start:1|-1,delayPs?:number):FollowedSign{
 const at=values.flatMap((z,k)=>z?[k]:[]),late=(delayPs??0)*1e-12,rest=at.map(k=>angle(scale(values[k]!,start))+TURN*hz[k]*late),n=at.length;
 if(!n||delayPs===undefined&&n<2&&hz[at[0]]>0)throw Error('頻率點太少，請填直通的大約延遲');
 const twice=rest.map(v=>2*v);let step=0;for(let i=1;i<n;i++){twice[i]=twice[i-1]+wrap(twice[i]-twice[i-1]);step=Math.max(step,hz[at[i]]-hz[at[i-1]])}
 // phase / f = a / f + b, where a is the phase at 0 Hz. A point at 0 Hz itself says what a is.
 const own=hz[at[0]]>0?undefined:twice[0],of=at.flatMap((k,i)=>hz[k]>0?[{v:hz[at[n-1]]/hz[k],u:twice[i]*hz[at[n-1]]/hz[k]}]:[]),mean=(f:(q:{u:number;v:number})=>number)=>of.reduce((t,q)=>t+f(q),0)/(of.length||1);
 const mv=mean(q=>q.v),mu=mean(q=>q.u),vv=mean(q=>(q.v-mv)**2),a=own??(vv>0?mean(q=>(q.v-mv)*(q.u-mu))/vv:twice[0]),slope=of.length?(mu-a*mv)/hz[at[n-1]]:0;
 const first=delayPs===undefined?a:twice[0],whole=TURN*Math.round(first/TURN),turned=values.map(()=>false);
 at.forEach((k,i)=>{turned[k]=Math.abs(wrap(rest[i]-(twice[i]-whole)/2))>Math.PI/2});
 return {turned,seconds:late-slope/(2*TURN),most:step>0?1/(4*step):Infinity,left:(first-whole)*90/Math.PI};
}
