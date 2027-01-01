import {type Complex,scale,sub,magnitude} from '../rf-core/complex';
const TAU=2*Math.PI;
/** Lines are told apart well when the phase between two of them is at least this far from a multiple of half a turn: 20° to
 * 160°, the usual rule for TRL (Keysight, and Engen and Hoer 1979, 10.1109/TMTT.1979.1129778, on the eigenvalues that meet). */
export const CLEAR=Math.sin(20*Math.PI/180);
/** How well the best pair of lines is told apart, from 0 to 1. Only differences of the lengths count. */
export function toldApart(beta:number,lengths:readonly number[]):number{let best=0;for(let a=0;a<lengths.length;a++)for(let b=a+1;b<lengths.length;b++)best=Math.max(best,Math.abs(Math.sin(beta*(lengths[a]-lengths[b]))));return best}
/** What the propagation per metre is expected to be. Measured lines give it up to whole turns and up to which of the two waves
 * is which; both are settled by the value nearest to an estimate (Z. Hatab, M. E. Gadringer, W. Bösch, IEEE Trans. Instrum.
 * Meas. 72, 2023, 10.1109/TIM.2023.3296123, eq. 15). The first estimate comes from a speed. Every later one is the last
 * result that was told apart well, in proportion to the frequency, as in the code the authors published and in scikit-rf: so a
 * line that slows down towards low frequencies, where its metal resists, is followed without any limit for the speed. */
export function expectation(speed:number){
 if(!(speed>0)||!Number.isFinite(speed))throw Error('Positive wave speed required');let perHertz:Complex={re:0,im:TAU/speed};
 return {at:(hz:number):Complex=>scale(perHertz,hz),learn:(hz:number,gamma:Complex,lengths:readonly number[])=>{if(hz>0&&gamma.im>0&&toldApart(gamma.im,lengths)>CLEAR)perHertz=scale(gamma,1/hz)}};
}
/** Of two eigenvalues e^-γd and e^γd the one of the wave that runs along the line, as γd with its whole turns: the nearest to
 * what is expected for the length d. */
export function nearestPropagation(roots:readonly [Complex,Complex],expected:Complex):{readonly transmission:Complex;readonly other:Complex;readonly turned:Complex}{
 const [a,b]=roots.map(t=>{const im=-Math.atan2(t.im,t.re),turned={re:-Math.log(magnitude(t)),im:im+TAU*Math.round((expected.im-im)/TAU)};return {turned,far:magnitude(sub(turned,expected))}});
 if(!Number.isFinite(a.far)||!Number.isFinite(b.far))throw Error('TRL eigenvalues unresolved');
 return a.far<=b.far?{transmission:roots[0],other:roots[1],turned:a.turned}:{transmission:roots[1],other:roots[0],turned:b.turned};
}
