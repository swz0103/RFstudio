"""Pinned published BSD-3-Clause author implementation, used only in public-data CI.
Hatab et al. 2022 DOI 10.1109/ARFTG52954.2022.9844064; 2023
DOI 10.1109/TIM.2023.3296123. No code vendored in the product.
The pinned source and license are hash-checked before import; the temporary
directory is isolated from the product and contains no private measurements.
All lengths and offsets passed to the reference are recorded."""
import contextlib,hashlib,importlib,io,sys,tempfile
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path
import numpy as np
REV='fb73c1c563bec2c82749ad005df73cfd7c5ff29e'
BLOBS={'LICENSE':'e2f3ec2bb62762935f4e5d90e0e6bbe57320ced9',
       'mTRL.py':'6daa23dc2d7dd6aff934be0151c5d53c54b61e68',
       'MultiCal.py':'d876846b079b27722985b4c6470d4160ee45633b',
       'TUGmTRL.py':'340adf8f729cf82bdfd734d529d8e42edaee4046'}
def level(s,corrected_lines,lengths,gamma):
    """A calibration whose transmission is set by the first line, set by all of them instead.

    Every corrected line should have S21 = S12 = exp(-gamma l). The factor of each direction that comes nearest to that for all
    lines, in the sense of least squares, is the one of Williams, Wang and Arz 2003 (10.1109/TMTT.2003.819211, eq. 2) over
    this factor alone; the error boxes only change by a diagonal matrix, so S11 and S22 take the geometric mean of both."""
    ideal=np.exp(-np.outer(lengths,gamma));power=np.sum(abs(ideal)**2,0)
    there,back=(np.sum(ideal.conj()*np.array([c[:,i,j] for c in corrected_lines]),0)/power for i,j in ((1,0),(0,1)))
    both=np.sqrt(there)*np.sqrt(back)
    return np.stack([np.stack([s[:,0,0]/both,s[:,0,1]/back],-1),np.stack([s[:,1,0]/there,s[:,1,1]/both],-1)],-2)
def shown_lengths(f,corrected_lines,lengths,gamma):
    """Lengths that the corrected lines show: the phase of each over the first, which needs no length (Reynoso-Hernandez 2002,
    10.1109/LMWC.2002.804572), as a straight line over the phase constant, at up to 600 frequencies evenly apart where two lines
    are told apart (20 to 160 degrees). One factor for all brings them as near as possible to the given ones."""
    rel=np.array(lengths,float)-lengths[0];k=np.arange(0,len(f),max(1,int(np.ceil(len(f)/600))));beta=gamma.imag
    k=k[np.max([abs(np.sin(beta[k]*(a-b))) for a in rel for b in rel],0)>=np.sin(np.pi/9)];beta=beta[k]
    both=np.stack([np.array([c[k][:,i,j] for c in corrected_lines]).T for i,j in ((1,0),(0,1))],-1)
    # What the two directions of all lines have in common, apart from one factor each: the largest singular vector.
    shared=np.linalg.svd(both)[0][:,:,0];a=-np.angle(shared/shared[:,:1]);want=np.outer(beta,rel);turned=a+2*np.pi*np.round((want-a)/2/np.pi)
    found=beta@turned/(beta@beta);return lengths[0]+found*(found@rel)/(found@found)
def by_all_lines(f,run,lines,lengths):
    """A calibration whose transmission is set by the first line, `run(lengths)`, with the lengths that the lines show and with the
    transmission that all of them set. Gives the calibration and its correction, both relative to the impedance of the lines."""
    import skrf as rf
    net=lambda s:rf.Network(f=f,f_unit='hz',s=s,z0=50)
    first=run(lengths);found=shown_lengths(f,[first.apply_cal(l).s for l in lines],lengths,first.gamma)
    cal=run(found);solved=[cal.apply_cal(l).s for l in lines]
    return cal,lambda s:level(cal.apply_cal(net(s)).s,solved,found,cal.gamma)
def published_tug(lines,reflect,dut,lengths,offset_from_ends,switch_terms,er_est):
    """The held-out device and the lines, both corrected, the propagation, and what was used."""
    # The author API defines offset from the thru MIDPOINT, while RF Studio
    # and scikit-rf input are relative to the physical thru ends.
    offset_mid=offset_from_ends-lengths[0]/2
    metadata={}
    with tempfile.TemporaryDirectory() as tmp:
        for name,blob in BLOBS.items():
            url=f'https://raw.githubusercontent.com/ZiadHatab/multiline-trl-calibration/{REV}/{name}'
            with urlopen(url,timeout=60) as response:data=response.read(2*1024*1024+1)
            assert len(data)<=2*1024*1024 and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==blob,name
            (Path(tmp)/name).write_bytes(data);metadata[name]=dict(url=url,git_blob=blob,sha256=hashlib.sha256(data).hexdigest())
        modules=['mTRL','MultiCal','TUGmTRL']
        assert not any(n in sys.modules for n in modules)
        sys.path.insert(0,tmp)
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                model=importlib.import_module('mTRL').mTRL(lines=lines,line_lengths=lengths,reflect=[reflect],reflect_est=[-1],
                        reflect_offset=[offset_mid],ereff_est=er_est,switch_term=list(switch_terms) if switch_terms is not None else None)
                model.run_tug()
                # Author's apply_cal returns thru-midpoint; identical physical
                # shift to thru ends, NOT an arbitrary phase alignment to DUT.
                ends=np.exp(-model.gamma*lengths[0])[:,None,None];result=model.apply_cal(dut).s*ends;solved=[model.apply_cal(n).s*ends for n in lines]
                gamma=model.gamma.copy()
        finally:
            sys.path.remove(tmp)
            for name in modules:sys.modules.pop(name,None)
    assert np.isfinite(result).all() and np.isfinite(gamma).all()
    return result,solved,gamma,dict(revision=REV,license='BSD-3-Clause',source_files=metadata,offset_from_midpoint_m=offset_mid,
                              output_plane='thru-ends',method='author run_tug, default lnorm=1, no DUT in solve',
                              paper_dois=['10.1109/ARFTG52954.2022.9844064','10.1109/TIM.2023.3296123'])
