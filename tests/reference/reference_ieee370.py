"""Public upstream fixture regression, not independent physical qualification."""
import hashlib
import csv
import json
import subprocess
import sys
import tempfile
from pathlib import Path
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen
import numpy as np
import skrf as rf
from skrf.calibration.deembedding import IEEEP370_SE_NZC_2xThru, IEEEP370_SE_ZC_2xThru
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"tests/reference/engine"))
from ieee370_deembedding import solve
from calibration_engine import write_verified_touchstone
sys.path.insert(0,str(Path(__file__).resolve().parent))
from band import halves

BASE="https://raw.githubusercontent.com/scikit-rf/scikit-rf/bae3832d6b31a3da8bb7320656670517dcc2edc6/skrf/calibration/tests/deembed/"
FILES={"s2xthru.s2p":"0bade20fa080acc070a60c780e05e6ccc519978e",
       "fdf.s2p":"76773081fed28e0388da2b3a05c1b471f924f615"}
BOARD=BASE.replace("skrf/calibration/tests/deembed/","doc/source/examples/networktheory/tdr_measurement_vs_simulation/measurement/")+"P1-MSL_Thru_100-P2.s2p"
BOARD_BLOB="63bea38e84e1d11fe6f6318e5a7a60c490b0c299"

def shorter_band(js,root):
    """A measured board, judged by itself: the halves from all of its 10 GHz against those from its lower part. Shown is the largest
    error among the last twentieth of the points, where the cut of the band shows."""
    with urlopen(BOARD,timeout=60) as response:
        raw=response.read(5*1024*1024+1)
    assert len(raw)<=5*1024*1024 and hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()==BOARD_BLOB
    path=root/"board.s2p";path.write_bytes(raw);board=rf.Network(str(path));board=board[board.f>0];whole=IEEEP370_SE_NZC_2xThru(board.copy(),z0=50);truth=(whole.s_side1.s,whole.s_side2.flipped().s)
    for top in (6e9,8e9):
        part=board[board.f<=top];n=len(part);file=root/"part.s2p";part.write_touchstone(str(file.with_suffix("")),form="ri");end=slice(n-n//20,n)
        web=json.loads(subprocess.check_output(["node","-e",js,str(file),str(file)],cwd=Path(__file__).resolve().parents[2]));plain=IEEEP370_SE_NZC_2xThru(part.copy(),z0=50);row=dict(board="P1-MSL_Thru_100-P2",top_hz=top,points=n)
        for name,got in (("program",[(lambda q:q[...,0]+1j*q[...,1])(np.asarray(web[k])) for k in ("left","right")]),("scikit_rf_without_continuation",[plain.s_side1.s,plain.s_side2.flipped().s])):
            row[name]=float(max(np.max(np.abs(a[end]-b[:n][end])) for a,b in zip(got,truth)));row[name+"_largest_gain"]=float(max(np.linalg.norm(a,2,axis=(1,2)).max() for a in got))
        print(json.dumps(row));assert row["program"]<.5*row["scikit_rf_without_continuation"],row

def main():
    with tempfile.TemporaryDirectory() as td:
        root=Path(td)
        for name,expected in FILES.items():
            with urlopen(BASE+name,timeout=60) as response:
                raw=response.read(32*1024*1024+1)
            assert len(raw)<=32*1024*1024
            assert hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()==expected
            (root/name).write_bytes(raw)
        thru=rf.Network(str(root/"s2xthru.s2p"))
        fdf=rf.Network(str(root/"fdf.s2p"))
        package=Path(__file__).resolve().parent/"engine"
        def source(name):
            return dict(path=name,sha256=hashlib.sha256((root/name).read_bytes()).hexdigest())
        for method in ("nzc","zc"):
            config=dict(method=method,two_x_thru="s2xthru.s2p",fixture_dut_fixture="fdf.s2p")
            actual,report=solve(config,root)
            engine=(IEEEP370_SE_NZC_2xThru(thru.copy(),z0=50)
                    if method=="nzc" else IEEEP370_SE_ZC_2xThru(thru.copy(),fdf.copy(),z0=50))
            expected=engine.deembed(fdf.copy())
            np.testing.assert_array_equal(actual.f,expected.f)
            np.testing.assert_allclose(actual.s,expected.s,rtol=0,atol=1e-12)
            write_verified_touchstone(actual,root,method)
            assert report["physical_qualification"] is False
            # Existing measured fixture file; threshold boundary is a software
            # gate test, not a claimed IEEE 370 physical acceptance limit.
            peak=report["maximum_self_deembed_delta"]
            assert peak>0
            for label,limit,passed in (("allow",peak*2,True),("refuse",peak/2,False)):
                job=dict(method=method,two_x_thru=source("s2xthru.s2p"),
                         fixture_dut_fixture=source("fdf.s2p"),maximum_self_deembed_delta=limit)
                manifest=root/f"{method}-{label}.json";manifest.write_text(json.dumps(job))
                out=root/f"{method}-{label}-output"
                run=subprocess.run([sys.executable,str(package/"run_rf_job.py"),str(manifest),str(out)],
                                   cwd=root,capture_output=True,text=True)
                assert (run.returncode==0)==passed,run.stderr
                native=json.loads((out/"deembedding.json").read_text())
                assert native["self_deembed_gate"]["full_pass"]==passed
                assert not native["physical_qualification"]
                assert (out/"exploratory-corrected.s2p").exists()==passed
                with (out/"deembedding-diagnostics.csv").open(newline="") as stream:
                    rows=list(csv.DictReader(stream))
                assert len(rows)==len(actual.f)
                for i,row in enumerate(rows):
                    assert float(row["frequency_Hz"])==actual.f[i]
                    assert float(row["self_deembed_max_abs_delta"])==native["self_deembed_max_abs_delta"][i]
                    assert row["self_deembed_pass"]==str(native["self_deembed_gate"]["valid"][i])
                    assert row["independent_pass"]==""
            print(json.dumps(dict(method=method,points=len(actual.f),
                maximum_wrapper_delta=float(np.max(np.abs(actual.s-expected.s))),
                maximum_self_deembed_delta=report["maximum_self_deembed_delta"],
                scope="Upstream fixture regression; physical provenance unverified")))
        # The program people use, on the same board: both halves and the device.
        js="""const B=process.cwd()+'/build/packages/',fs=require('fs'),{parseTouchstone}=require(B+'parsers/touchstone'),{splitFixture}=require(B+'calibration/fixture-split'),{sampleScattering}=require(B+'rf-core/network-matrix'),{runCalibration}=require(B+'calibration/workflow');
const read=f=>parseTouchstone(f,fs.readFileSync(f,'utf8'),f),thru=read(process.argv[1]),dut=read(process.argv[2]),all=n=>({network:n,ports:[0,1]}),out=m=>m.map(q=>q.map(r=>r.map(v=>[v.re,v.im])));
(async()=>{const o=await runCalibration({method:'split',inTime:true,symmetryTolerance:.05,thru:all(thru),dut:all(dut)}),r=splitFixture(thru.freqHz,Array.from(thru.freqHz,(_,k)=>sampleScattering(thru,k).value),50);process.stdout.write(JSON.stringify({left:out(r.left),right:out(r.right),dut:out(o.rows.map(q=>q.s))}))})()"""
        web=json.loads(subprocess.check_output(["node","-e",js,str(root/"s2xthru.s2p"),str(root/"fdf.s2p")],cwd=Path(__file__).resolve().parents[2]))
        # scikit-rf on the board continued upwards by an independent predictor; the device between the halves by chain matrices.
        left,right=halves(thru);chain=lambda s:rf.network.s2a(s,50);dut=rf.network.a2s(np.linalg.inv(chain(left))@chain(fdf.s)@np.linalg.inv(chain(right)),50);delta={}
        # This board holds next to no noise, so that the predictor magnifies the rounding of both programs.
        for name,want in (("left",left),("right",right),("dut",dut)):
            got=np.asarray(web[name]);delta[name]=float(np.max(np.abs(got[...,0]+1j*got[...,1]-want)));assert delta[name]<1e-7,(name,delta)
        print(json.dumps(dict(method="nzc on a continued band, in the program",points=len(thru.f),maximum_delta=delta)))
        shorter_band(js,root)
        try:
            solve(dict(method="mm-nzc",two_x_thru="s2xthru.s2p",fixture_dut_fixture="fdf.s2p"),root)
        except ValueError as exc:
            assert "port_order" in str(exc)
        else:
            raise AssertionError("Missing mixed-mode port order accepted")

if __name__=="__main__":
    main()
