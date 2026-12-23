"""Convert repeated measured A/B wave matrices into switch-corrected S.

S A = B. Use batched solves, never average A/B before converting.
Repeat scatter is a diagnostic only, not a complete uncertainty budget.
"""
import argparse,csv,json
from pathlib import Path
import numpy as np
import skrf as rf
from calibration_engine import read_network,require,evidence,positive,write_verified_touchstone

def convert_pairs(pairs,minimum_rcond):
    require(1<=len(pairs)<=50,"One to fifty paired observations required")
    minimum_rcond=positive(minimum_rcond,"minimum incident-wave reciprocal condition")
    floor=2*np.finfo(float).eps
    require(floor<=minimum_rcond<1,"Reciprocal condition must be at least the numerical rank floor and below one")
    first=pairs[0][0];z=first.z0
    values=[];conditions=[]
    for a,b in pairs:
        require(a.nports==b.nports==2 and np.array_equal(a.f,first.f) and np.array_equal(b.f,first.f)
            and np.array_equal(a.z0,z) and np.array_equal(b.z0,z),"Exact paired original frequency and wave metadata required")
        singular=np.linalg.svd(a.s,compute_uv=False)
        with np.errstate(divide="ignore",invalid="ignore"):
            ratio=singular[:,-1]/singular[:,0]
        require(np.isfinite(ratio).all() and np.all(ratio>=minimum_rcond),"Incident wave matrix unidentifiable")
        s=np.linalg.solve(a.s.transpose(0,2,1),b.s.transpose(0,2,1)).transpose(0,2,1)
        require(np.isfinite(s).all(),"Nonfinite wave conversion")
        values.append(s);conditions.append(ratio)
    values=np.asarray(values);mean=values.mean(axis=0)
    scatter=np.sqrt(np.mean(abs(values-mean[None,...])**2,axis=0))
    require(np.isfinite(mean).all() and np.isfinite(scatter).all(),"Nonfinite mean or repeat scatter")
    return rf.Network(frequency=first.frequency,s=mean,z0=z),dict(points=len(first),repeats=len(pairs),
        minimum_observed_rcond=float(np.min(conditions)),minimum_rcond_by_frequency=np.min(conditions,axis=0).tolist(),
        numerical_rank_floor=float(floor),maximum_repeat_rms_by_element=scatter.max(axis=0).tolist(),
        repeat_rms_by_frequency=scatter.tolist(),physical_qualification=False,
        scope="Measured wave-ratio conversion; repeat scatter only, no absolute calibration or complete uncertainty budget")

def solve(config,base=None):
    keys={"wave_matrix_method","pairs","minimum_rcond","acquisition_evidence"}
    require(isinstance(config,dict) and set(config)==keys and config["wave_matrix_method"]=="paired-ba-inverse","Explicit wave observation manifest required")
    evidence(config["acquisition_evidence"],"paired raw wave acquisition evidence")
    entries=config["pairs"];require(isinstance(entries,list) and 1<=len(entries)<=50,"Invalid paired wave observations")
    pairs=[];hashes=[];used=set()
    for entry in entries:
        require(isinstance(entry,dict) and set(entry)=={"incident","reflected"},"Explicit paired incident/reflected matrices required")
        a,ha=read_network(entry["incident"],2,base);b,hb=read_network(entry["reflected"],2,base)
        require(ha!=hb and not used.intersection({ha,hb}),"Distinct original A/B wave acquisitions required")
        used.update((ha,hb));pairs.append((a,b));hashes.append(dict(incident=ha,reflected=hb))
    network,report=convert_pairs(pairs,config["minimum_rcond"])
    report.update(method=config["wave_matrix_method"],source_sha256=hashes,frequency_Hz=network.f.tolist(),
        acquisition_evidence=config["acquisition_evidence"],minimum_required_rcond=config["minimum_rcond"],
        absolute_calibration_verified=False)
    return network,report

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("manifest",type=Path);parser.add_argument("output_directory",type=Path)
    args=parser.parse_args();require(args.manifest.stat().st_size<=128*1024,"Manifest too large")
    network,report=solve(json.loads(args.manifest.read_text(encoding="utf-8")),args.manifest.resolve().parent)
    args.output_directory.mkdir(parents=True,exist_ok=False)
    (args.output_directory/"wave-matrix.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    with (args.output_directory/"wave-matrix.csv").open("w",newline="",encoding="utf-8") as stream:
        writer=csv.writer(stream)
        writer.writerow(["frequency_Hz","minimum_rcond","S11_repeat_rms","S21_repeat_rms","S12_repeat_rms","S22_repeat_rms"])
        for hz,rcond,scatter in zip(report["frequency_Hz"],report["minimum_rcond_by_frequency"],report["repeat_rms_by_frequency"],strict=True):
            writer.writerow([hz,rcond,scatter[0][0],scatter[1][0],scatter[0][1],scatter[1][1]])
    write_verified_touchstone(network,args.output_directory,"wave-ratio-mean")

if __name__=="__main__":main()
