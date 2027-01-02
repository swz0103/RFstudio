"""Original measured TE Connectivity backplane S4P, not generated accuracy data.
Numerical agreement on measured operands only; NOT independent assembled FIX-DUT-FIX.
The original file identifies 1,3 as side A and 2,4 as side B.
Both implementations use the explicit permutation [1,3,2,4]."""
import hashlib,json,subprocess,tempfile
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
from pathlib import Path
import numpy as np
import skrf as rf
ROOT=Path(__file__).resolve().parents[2]
REV='1cf410350d1c57b4a785bbcade99bc0e51e074a6'
NAME='TEC_Whisper27in_THRU_G14G15_07202016.s4p'
BLOB='ee8327b857fae150a91c11d6045de20b6c8d7348'
URL=f'https://raw.githubusercontent.com/savob/statopt-python/{REV}/channels/{NAME}'
JS="""const fs=require('node:fs'),{parseTouchstone}=require('./build/packages/parsers/touchstone'),{sampleScattering,removeFixtures,cascadeFourPort,mixedModeFourPort,reorderFourPort}=require('./build/packages/rf-core/network-matrix');
const path=process.argv[1],n=parseTouchstone(path,fs.readFileSync(path,'utf8')),p=[0,2,1,3],out=[];
for(let i=0;i<n.freqHz.length;i++){const raw=sampleScattering(n,i).value,s=reorderFourPort(raw,p),r={frequencyHz:n.freqHz.at(i),s,mixed:mixedModeFourPort(raw,50,p).value};try{r.removed=removeFixtures(cascadeFourPort(cascadeFourPort(s,s).value,s).value,s,s).value;}catch(e){r.removedRefusal=String(e);}try{r.cascade=cascadeFourPort(s,s).value;}catch(e){r.cascadeRefusal=String(e);}out.push(r);}
process.stdout.write(JSON.stringify(out));"""
def connected(a,b):
    # Full internal wave system, independent of production's reduced 2x2 solve.
    I=np.eye(2);O=np.zeros((2,2))
    system=np.block([[I,-a[2:,2:]],[-b[:2,:2],I]])
    rhs=np.block([[a[2:,:2],O],[O,b[:2,2:]]])
    x,y=np.split(np.linalg.solve(system,rhs),2,axis=0)
    return np.block([[a[:2,:2],O],[O,b[2:,2:]]])+np.vstack((a[:2,2:]@y,b[2:,:2]@x))
def matrix(a):
    return np.array([[complex(v['re'],v['im']) for v in row] for row in a])
with tempfile.TemporaryDirectory() as tmp:
    with urlopen(URL,timeout=60) as response:data=response.read(4*1024*1024+1)
    assert len(data)==2712475 and hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==BLOB
    assert b'MODEL STATUS: Measured' in data and b'Port   1  ----->  Side A' in data and b'Port   3  ----->  Side A' in data
    path=Path(tmp)/NAME;path.write_bytes(data);n=rf.Network(str(path))
    assert n.nports==4 and np.all(n.z0==50)
    # Publication boundary test only: use a real S4P serialization operand,
    # not a solved calibration or synthetic physical accuracy reference.
    import sys
    sys.path.insert(0,str(ROOT/"tests/reference/engine"))
    from multiport_solt import publish_result
    for name,verification,accepted in (
        ("refused",{"full_pass":False},False),
        ("passed",{"full_pass":True},True),
        ("exploratory",None,True)):
        dest=Path(tmp)/("publication-"+name);dest.mkdir()
        record=dict(independent_dut_verification=verification,physical_qualification=False,
            scope="TEST ONLY publication gate with original measured S4P serialization operand")
        try:
            publish_result(n.copy(),record,dest)
        except SystemExit as exc:
            assert not accepted and "No corrected S4P" in str(exc)
        else:
            assert accepted
        assert json.loads((dest/"multiport-solt.json").read_text())==record
        assert (dest/"exploratory-corrected.s4p").exists()==accepted
        if accepted:
            roundtrip=rf.Network(str(dest/"exploratory-corrected.s4p"))
            np.testing.assert_array_equal(roundtrip.s,n.s)
            np.testing.assert_array_equal(roundtrip.f,n.f)
    # Original S4P extraction semantics: the unused ports are matched in
    # the network representation. Preserve physical port ordering and all
    # complex entries. This is measured operand arithmetic, not SOLT proof.
    for i in (1,2,3):
        pair=rf.subnetwork(n,[0,i])
        np.testing.assert_array_equal(pair.f,n.f)
        np.testing.assert_array_equal(pair.s,n.s[:,[0,i]][:,:,[0,i]])
        np.testing.assert_array_equal(pair.z0,n.z0[:,[0,i]])
    dest=Path(tmp)/"common-port-refused";dest.mkdir()
    record=dict(independent_dut_verification={"full_pass":True},
        common_port_consistency={"gate_enabled":True,"full_pass":False},
        physical_qualification=False,scope="TEST ONLY publication gate with measured S4P serialization operand")
    try:publish_result(n.copy(),record,dest)
    except SystemExit as exc:assert "Common-port coefficient consistency failed" in str(exc)
    else:raise AssertionError("Inconsistent common port accepted for publication")
    assert not (dest/"exploratory-corrected.s4p").exists()
    assert json.loads((dest/"multiport-solt.json").read_text())==record
    print(json.dumps(dict(dataset="Measured S4P pair extraction",points=len(n),pairs=3,
        exact_grid_and_complex_values=True,common_port_gate_refused=True,physical_qualification=False)),flush=True)
    print(json.dumps(dict(dataset="measured S4P publication boundary",failed_verification_refused=True,
        full_pass_roundtrip=True,exploratory_roundtrip=True,physical_qualification=False)),flush=True)
    p=[0,2,1,3];s=n.s[:,p][:,:,p]
    rows=json.loads(subprocess.check_output(['node','-e',JS,str(path)],cwd=ROOT))
    assert len(rows)==len(n)
    modal=n.copy();modal.renumber([0,1,2,3],[0,2,1,3]);modal.se2gmm(p=2)
    assert np.allclose(modal.z0,[100,100,25,25])
    diagnostics=[];mismatches=[];legacy_mismatches=[];counts={'removed':0,'cascade':0,'mixed':0}
    for i,r in enumerate(rows):
        assert r['frequencyHz']==n.f[i]
        np.testing.assert_allclose(matrix(r['s']),s[i],rtol=1e-8,atol=1e-10)
        d={'frequencyHz':r['frequencyHz']}
        for key in counts:
            if key not in r:
                d[key+'_refusal']=r[key+'Refusal'];continue
            if key=='removed':
                # The middle one of three in a row comes back; the same with scikit-rf's chain matrices, for the size of the rounding.
                expected=s[i];t=rf.s2t(s[i:i+1]);back=np.linalg.inv(t);three=rf.s2t(connected(connected(s[i],s[i]),s[i])[None])
                d['chain_matrix_removal_error']=float(np.max(abs(rf.t2s(back@three@back)[0]-expected)))
            elif key=='mixed':expected=modal.s[i]
            else:
                expected=connected(s[i],s[i]);legacy=rf.t2s(rf.s2t(s[i:i+1])@rf.s2t(s[i:i+1]))[0]
                # Preserve the original oracle disagreement; independently check scikit-rf's direct connection.
                direct=rf.connect(rf.Network(frequency=rf.Frequency.from_f([n.f[i]],unit='hz'),s=s[i:i+1],z0=50),2,rf.Network(frequency=n.frequency[i],s=s[i:i+1],z0=50),0,num=2).s[0]
                d['legacy_chain_error']=float(np.max(abs(matrix(r[key])-legacy)))
                d['direct_connect_error']=float(np.max(abs(expected-direct)))
                if not np.allclose(matrix(r[key]),legacy,rtol=1e-8,atol=1e-10):legacy_mismatches.append(dict(index=i,error=d['legacy_chain_error']))
                if not np.allclose(expected,direct,rtol=1e-8,atol=1e-10):mismatches.append(dict(index=i,operation='independent_direct_connect',error=d['direct_connect_error']))
            actual=matrix(r[key]);err=float(np.max(abs(actual-expected)))
            d[key+'_max_error']=err;counts[key]+=1
            # Taking off what lets little through lifts the last digit of the input by one over what it lets through, both ways.
            atol=1e-10 if key!='removed' else 1e-10+8*np.finfo(float).eps/(np.linalg.svd(s[i][2:,:2],compute_uv=False)[-1]*np.linalg.svd(s[i][:2,2:],compute_uv=False)[-1])
            if key=='removed':d['removed_error_in_last_digits']=err*atol**-1
            if not np.allclose(actual,expected,rtol=1e-8,atol=atol):mismatches.append(dict(index=i,operation=key,error=err))
        diagnostics.append(d)
    report=dict(scope='measured input numerical agreement; repeated measured operand cascade is a calculation, not measured assembled network; no physical deembedding claim',url=URL,git_blob=BLOB,sha256=hashlib.sha256(data).hexdigest(),port_order=[1,3,2,4],points=len(rows),accepted=counts,largest_error_of_removal_with_chain_matrices=max(r['chain_matrix_removal_error'] for r in diagnostics),max_errors={k:max((r[k+'_max_error'] for r in diagnostics if k+'_max_error' in r),default=None) for k in counts},mismatches=mismatches,legacy_chain_mismatches=legacy_mismatches,rows=diagnostics)
    out=ROOT/'release/public-solt';out.mkdir(parents=True,exist_ok=True)
    (out/'measured-four-port.json').write_text(json.dumps(report,indent=2,allow_nan=False))
    print(json.dumps({k:v for k,v in report.items() if k!='rows'}),flush=True)
    assert all(v==len(rows) for v in counts.values()) and not mismatches
