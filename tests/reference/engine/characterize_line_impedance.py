"""Characteristic impedance of an independently calibrated uniform reciprocal line.

Use scikit-rf ABCD conversion and Zc=sqrt(B/C). This is not a raw TRL
reference-impedance solution and cannot remove arbitrary launch parasitics.
Reference: conventional ideal transmission-line ABCD model, NIST
Interconnection Transmission Line Parameter Characterization.
https://tsapps.nist.gov/publication/get_pdf.cfm?pub_id=3071
"""
import argparse,json
from pathlib import Path
import numpy as np
from calibration_engine import read_network,require,evidence,positive,complex_json

def solve(config,base=None):
    keys={"line_impedance_method","source","calibration_evidence","uniform_line_evidence","reference_plane_evidence",
          "maximum_reflection_asymmetry","maximum_transmission_nonreciprocity","minimum_transmission","minimum_normalized_bc"}
    require(isinstance(config,dict) and set(config)==keys and config["line_impedance_method"]=="uniform-calibrated-abcd",
            "Explicit calibrated uniform-line impedance manifest required")
    for k in ("calibration_evidence","uniform_line_evidence","reference_plane_evidence"):evidence(config[k],k)
    amax=positive(config["maximum_reflection_asymmetry"],"reflection asymmetry")
    rmax=positive(config["maximum_transmission_nonreciprocity"],"transmission nonreciprocity")
    tmin=positive(config["minimum_transmission"],"minimum transmission")
    bmin=positive(config["minimum_normalized_bc"],"minimum normalized B and C")
    n,digest=read_network(config["source"],2,base)
    z=float(n.z0[0,0].real);s=n.s
    asym=np.abs(s[:,0,0]-s[:,1,1]);recip=np.abs(s[:,0,1]-s[:,1,0])
    tx=np.minimum(abs(s[:,0,1]),abs(s[:,1,0]))
    usable=(tx>=tmin)&np.isfinite(tx)
    bc=np.full(len(n),np.nan);zc=np.full(len(n),np.nan+1j*np.nan,complex)
    # Avoid singular S-to-ABCD conversion on unusable points.
    if usable.any():
        with np.errstate(divide="ignore",invalid="ignore",over="ignore"):
            a=n[usable].a
            b,c=a[:,0,1],a[:,1,0]
            bc[usable]=np.minimum(abs(b)/z,abs(c)*z)
            zc[usable]=np.sqrt(b/c)
    finite=np.isfinite(zc)&(zc.real>0)&np.isfinite(bc)
    valid=usable&finite&(bc>=bmin)&(asym<=amax)&(recip<=rmax)
    rows=[]
    for i,f in enumerate(n.f):
        reasons=[]
        if not usable[i]:reasons.append("transmission")
        if not finite[i] or bc[i]<bmin:reasons.append("ABCD-conditioning")
        if asym[i]>amax:reasons.append("reflection-asymmetry")
        if recip[i]>rmax:reasons.append("nonreciprocal")
        rows.append(dict(original_index=i,frequency_Hz=float(f),valid=bool(valid[i]),reasons=reasons,
            reflection_asymmetry=float(asym[i]),transmission_nonreciprocity=float(recip[i]),minimum_transmission=float(tx[i]),
            normalized_bc=float(bc[i]) if np.isfinite(bc[i]) else None,
            candidate_Zc_ohm_ri=complex_json(zc[i]) if finite[i] else None,
            accepted_Zc_ohm_ri=complex_json(zc[i]) if valid[i] else None))
    return dict(method=config["line_impedance_method"],source_sha256=digest,reference_ohms=z,points=len(n),
        valid_points=int(valid.sum()),accepted=bool(valid.all()),rows=rows,settings={k:v for k,v in config.items() if k!="source"},
        physical_qualification=False,scope="Uniform reciprocal line model conditional on independently established calibration and reference planes; asymmetry and conditioning gates cannot prove absence of launch parasitics")

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("manifest",type=Path);parser.add_argument("output_directory",type=Path)
    args=parser.parse_args();require(args.manifest.stat().st_size<=128*1024,"Manifest too large")
    report=solve(json.loads(args.manifest.read_text(encoding="utf-8")),args.manifest.resolve().parent)
    args.output_directory.mkdir(parents=True,exist_ok=False)
    (args.output_directory/"line-impedance.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    if not report["accepted"]:raise SystemExit("Full original grid did not pass uniform-line model gates; see diagnostic report.")
    import csv
    with (args.output_directory/"line-impedance.csv").open("w",newline="",encoding="utf-8") as file:
        w=csv.writer(file);w.writerow(["frequency_Hz","Zc_real_ohm","Zc_imag_ohm"])
        for row in report["rows"]:w.writerow([row["frequency_Hz"],*row["accepted_Zc_ohm_ri"]])

if __name__=="__main__":main()
