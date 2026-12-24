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
def published_tug(lines,reflect,dut,lengths,offset_from_ends,switch_terms,er_est):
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
                result=model.apply_cal(dut).s*np.exp(-model.gamma*lengths[0])[:,None,None]
                gamma=model.gamma.copy()
        finally:
            sys.path.remove(tmp)
            for name in modules:sys.modules.pop(name,None)
    assert np.isfinite(result).all() and np.isfinite(gamma).all()
    return result,gamma,dict(revision=REV,license='BSD-3-Clause',source_files=metadata,offset_from_midpoint_m=offset_mid,
                              output_plane='thru-ends',method='author run_tug, default lnorm=1, no DUT in solve',
                              paper_dois=['10.1109/ARFTG52954.2022.9844064','10.1109/TIM.2023.3296123'])
