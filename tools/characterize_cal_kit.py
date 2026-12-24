"""Keysight coefficient model fitted using SciPy's mature bounded TRF solver.

Independent, already characterized S-parameters only; not raw VNA readings.
Model: Keysight 5989-4840; scikit-rf DistributedCircuit calibration example.
Fixed reflection offsets remain the default. Explicit bounded joint offset
and termination fits use the same published model, not a new model.
All selected original points checked, even-index fit / odd-index holdout.
"""
import argparse
import csv
import json
from pathlib import Path
import numpy as np
import scipy
from scipy.optimize import least_squares, minimize
from types import SimpleNamespace
import skrf as rf
from skrf.media import DistributedCircuit
from calibration_engine import require, evidence, read_network, positive, complex_json, write_verified_touchstone


def line(freq, offset, z):
    """Offset line from its ABCD matrix, normalized to z.

    The library's line loses digits when the line is short or close to z: one step in the last digit of the
    delay moved its result by more than the instrument entry check allows, so that check passed or failed by
    chance. library_line is kept for independent comparison.
    """
    delay, loss, zoff = map(float,offset)
    require(np.isfinite([delay,loss,zoff]).all() and delay>=0 and loss>=0 and zoff>0,
            "Invalid offset")
    s=np.zeros((len(freq),2,2),complex)
    if delay == 0:
        s[:,0,1]=s[:,1,0]=1
        return rf.Network(frequency=freq,s=s,z0=z)
    f=freq.f
    t=delay*1e-12
    R=loss*1e9*t*np.sqrt(f/1e9)
    series=R+1j*(2*np.pi*f*t*zoff+R)
    shunt=1j*2*np.pi*f*t/zoff
    gamma=np.sqrt(series*shunt);ratio=np.sqrt(series/shunt)/z
    b=ratio*np.sinh(gamma);c=np.sinh(gamma)/ratio
    total=2*np.cosh(gamma)+b+c
    s[:,0,0]=s[:,1,1]=(b-c)/total
    s[:,0,1]=s[:,1,0]=2/total
    return rf.Network(frequency=freq,s=s,z0=z)


def library_line(freq, offset, z):
    """The same line by scikit-rf."""
    delay, loss, zoff = map(float,offset)
    if delay == 0:
        return line(freq,offset,z)
    f=freq.f
    t=delay*1e-12
    R=loss*1e9*t*np.sqrt(f/1e9)
    return DistributedCircuit(frequency=freq,R=R,L=t*zoff+R/(2*np.pi*f),
                              C=t/zoff,G=0,z0_port=z).line(1,"m")


# Keysight 85033D guide, Table A-4, and 5989-4840 application note:
# PNA coefficient display multipliers are NOT uniformly spaced in order.
PNA_COEFFICIENT_SCALES={
    "open":(1e-15,1e-27,1e-36,1e-45),
    "short":(1e-12,1e-24,1e-33,1e-42),
}
PNA_REFERENCE="https://helpfiles.keysight.com/csg/pxivna/S3_Cals/Translating_8510_Models.htm"
PXIE_STANDARDS_REFERENCE="https://helpfiles.keysight.com/csg/pxivna/S3_Cals/Standards_Tab.htm"
PXIE_LOAD_PROFILE="keysight-pxie-complex-arbitrary-impedance"
PXIE_FIXED_LOAD_PROFILE="keysight-pxie-ideal-fixed-load"


def instrument_entry_rows(kind,offset,params,profile=None):
    """Candidate displayed values, with explicit SI scales and units.
    A complex research Load is not automatically a native PNA Load type."""
    rows=[]
    def add(name,value,scale,unit,display_unit,mapping):
        value=float(value)
        entry=value/scale
        require(np.isfinite([value,entry]).all(),"Nonfinite instrument entry value")
        rows.append(dict(parameter=name,si_value=value,si_unit=unit,
                         display_multiplier_to_si=scale,entry_value=entry,
                         entry_unit=display_unit,mapping=mapping))
    add("Offset Delay",offset[0]*1e-12,1e-12,"s","ps","documented-display")
    add("Offset Loss",offset[1]*1e9,1e9,"ohm/s","Gohm/s","documented-display")
    add("Offset Z0",offset[2],1.,"ohm","ohm","documented-display")
    if kind in PNA_COEFFICIENT_SCALES:
        prefix,unit=("C","F") if kind=="open" else ("L","H")
        for i,scale in enumerate(PNA_COEFFICIENT_SCALES[kind]):
            u=unit if i==0 else f"{unit}/Hz^{i}"
            add(prefix+str(i),params[prefix+str(i)],scale,u,
                f"{u} per {scale:.0e}","documented-display")
    elif kind=="load" and profile!=PXIE_FIXED_LOAD_PROFILE:
        for name in ("loadRealOhm","loadImagOhm"):
            add(name,params[name],1.,"ohm","ohm",
                "documented-complex-arbitrary-impedance" if profile==PXIE_LOAD_PROFILE else "research-termination-not-native-field")
    return rows


def reconstruct_instrument_entries(kind,freq,z,rows):
    """Reconstruct from displayed values, not the optimizer coordinates.
    Use the published termination model and mature network connection."""
    entries={r["parameter"]:r["entry_value"]*r["display_multiplier_to_si"] for r in rows}
    fixture=line(freq,[entries["Offset Delay"]*1e12,entries["Offset Loss"]*1e-9,
                       entries["Offset Z0"]],z)
    if kind=="thru":
        return fixture
    f=freq.f
    if kind in ("open","short"):
        prefix="C" if kind=="open" else "L"
        # Horner evaluation on physical Hz, using displayed-coefficient SI.
        polynomial=np.polynomial.polynomial.polyval(f,[entries[prefix+str(i)] for i in range(4)])
        q=1j*2*np.pi*f*polynomial*(z if kind=="open" else 1/z)
        reflection=(1-q)/(1+q) if kind=="open" else (q-1)/(q+1)
    else:
        if "loadRealOhm" not in entries and "loadImagOhm" not in entries:
            require(set(entries)=={"Offset Delay","Offset Loss","Offset Z0"} and
                    entries["Offset Delay"]==0 and entries["Offset Loss"]==0 and entries["Offset Z0"]==z,
                    "Ideal Fixed Load requires zero offset and reference-matched Z0")
            impedance=complex(z)
        else:
            impedance=complex(entries["loadRealOhm"],entries["loadImagOhm"])
        reflection=np.full(len(f),(impedance-z)/(impedance+z),dtype=complex)
    termination=rf.Network(frequency=freq,s=reflection[:,None,None],z0=z)
    return rf.network.connect(fixture,1,termination,0)


def thru_model_diagnostics(observed, modeled, f, train, hold, limit):
    """Necessary structural bounds for a uniform reciprocal symmetric Thru.

    Equal reference impedances at both ports are already required by the
    input parser. The closest unrestricted symmetric reciprocal matrix
    in Frobenius norm is its pairwise complex average. This is a lower
    bound, NOT a physically realizable model or a replacement for measured S.
    """
    reflection_gap=np.abs(observed[:,0,0]-observed[:,1,1])/2
    transmission_gap=np.abs(observed[:,0,1]-observed[:,1,0])/2
    lower=np.maximum(reflection_gap,transmission_gap)
    model_error=np.abs(modeled-observed)
    # Pair averaging is an orthogonal projection in complex S space.
    diag=(observed[:,0,0]+observed[:,1,1])/2
    cross=(observed[:,0,1]+observed[:,1,0])/2
    projection=np.empty_like(observed)
    projection[:,0,0]=projection[:,1,1]=diag
    projection[:,0,1]=projection[:,1,0]=cross
    projection_error=np.abs(projection-observed)
    remaining=np.abs(modeled-projection)
    # Pythagorean identity per point for squared Frobenius errors.
    lhs=np.sum(model_error**2,axis=(1,2))
    rhs=np.sum(projection_error**2+remaining**2,axis=(1,2))
    np.testing.assert_allclose(lhs,rhs,rtol=1e-8,atol=1e-24)
    sv=np.linalg.svd(observed,compute_uv=False)[:,0]
    def stats(mask):
        return dict(points=int(np.count_nonzero(mask)),
            structural_minimax_lower_bound=float(lower[mask].max()),
            reflection_asymmetry_half_max=float(reflection_gap[mask].max()),
            nonreciprocity_half_max=float(transmission_gap[mask].max()),
            unavoidable_points=int(np.count_nonzero(lower[mask]>limit)),
            measured_max_singular_value=float(sv[mask].max()),
            model_max_abs_error=float(model_error[mask].max()),
            structural_rms_lower_bound=float(np.sqrt(np.mean(projection_error[mask]**2))),
            remaining_symmetric_model_rms=float(np.sqrt(np.mean(remaining[mask]**2))),
            model_element_max_abs_error=model_error[mask].max(axis=0).tolist())
    full=np.ones(len(f),bool)
    return dict(all=stats(full),train=stats(train),holdout=stats(hold),
        lower_bound_exceeds_tolerance=bool(np.any(lower>limit)),
        rows=[dict(frequency_Hz=float(hz),reflection_asymmetry_half=float(r),
            nonreciprocity_half=float(t),structural_minimax_lower_bound=float(b),
            model_element_abs_error=e.tolist(),max_measured_singular_value=float(v))
            for hz,r,t,b,e,v in zip(f,reflection_gap,transmission_gap,lower,model_error,sv)],
        scope="Mathematical lower bound for any symmetric reciprocal S matrix, not a physical uncertainty claim; measurement asymmetry may include uncertainty")


def evaluate_ideal_fixed_load(config,n,sha,ix,freq,z,observed,train,hold,selection,
                              proof,plane,profile_evidence,limit):
    """Evaluate the manufacturer's DEFAULT Fixed Load, not fit arbitrary R/X.

    This deliberately excludes offset-mismatched Fixed Loads and compound
    Offset Load standards. A nonideal measured load may fail this profile.
    """
    allowed={"kind","source","band_hz","max_abs_s_error","characterization_evidence",
        "reference_plane_evidence","offset_ps_loss_gohm_s_z0","fixed_offset_evidence",
        "instrument_profile","instrument_profile_evidence","partition_policy"}
    require(set(config)<=allowed,"Ideal Fixed Load does not accept optimizer or termination settings")
    offset=np.asarray(config["offset_ps_loss_gohm_s_z0"],dtype=float)
    require(offset.shape==(3,) and np.array_equal(offset,[0.,0.,z]),
            "Ideal Fixed Load requires zero delay, zero loss and matched offset Z0")
    offset_proof=evidence(config["fixed_offset_evidence"],"declared ideal Fixed Load definition evidence")
    entries=instrument_entry_rows("load",offset,{},PXIE_FIXED_LOAD_PROFILE)
    model=reconstruct_instrument_entries("load",freq,z,entries)
    require(np.array_equal(model.f,n.f[ix]) and np.array_equal(model.z0,n.z0[ix])
            and np.all(model.s==0),"Ideal Fixed Load reconstruction mismatch")
    errors=np.abs(observed-model.s)
    maximum=float(errors.max())
    accepted=maximum<=limit
    f=freq.f
    report=dict(kind="load",engine="fixed-model-evaluation:no-optimizer",source_sha256=sha,
        characterization_evidence=proof,reference_plane_evidence=plane,
        fixed_offset_evidence=offset_proof,referenceZ0=z,parametersSI={},
        offset=dict(delayPs=0.,lossGohmPerS=0.,offsetZ0=z),
        settings=dict(band_hz=list(config["band_hz"]),initial_offset=offset.tolist()),
        frequency_Hz=f.tolist(),original_indices=ix.tolist(),minHz=float(f[0]),maxHz=float(f[-1]),
        points=len(f),train_points=int(train.sum()),holdout_points=int(hold.sum()),
        partition_policy=config.get("partition_policy","interleaved-two-way"),
        train_max=float(errors[train].max()),holdout_max=float(errors[hold].max()),
        selection_max=float(errors[selection].max()) if selection is not None else None,
        maxError=maximum,rmsError=float(np.sqrt(np.mean(errors**2))),maxAllowedError=limit,
        solver_success=True,nfev=0,jacobian_rank=0,parameter_count=0,jacobian_rcond=None,
        rejection_reasons=[] if accepted else ["ideal-fixed-load-error-exceeds-tolerance"],
        instrument_entry=dict(reference=PNA_REFERENCE,standards_reference=PXIE_STANDARDS_REFERENCE,
            rows=entries,roundtrip=dict(passed=True,max_abs_delta=0.,max_observed_error=maximum,
                scope="Default ideal termination reconstruction, not instrument firmware verification"),
            mapping_status="DOCUMENTED_IDEAL_FIXED_LOAD",instrument_profile=PXIE_FIXED_LOAD_PROFILE,
            instrument_profile_evidence=profile_evidence,instrument_standard_type="LOAD / Fixed Load",
            field_labels={},firmware_compatibility="NOT_VERIFIED",
            scope="Zero-offset ideal Fixed Load only; no arbitrary impedance fields"),
        physical_parameter_status="NOT_INDEPENDENTLY_VALIDATED",
        accepted=accepted,observed_ri=complex_json(observed),modeled_ri=complex_json(model.s),
        scope="Measured characterized Load compared to default ideal Fixed Load. No parameters fitted; not an independent hardware qualification")
    return model,report


def fit(config, base_dir=None, *, _minimax_seed=None):
    kind=config["kind"]
    require(kind in ("open","short","load","thru"),"Invalid standard kind")
    profile=config.get("instrument_profile")
    profile_evidence=None
    if profile is not None:
        require(kind=="load" and profile in (PXIE_LOAD_PROFILE,PXIE_FIXED_LOAD_PROFILE),
                "Supported instrument profiles are applicable only to Load")
        profile_evidence=evidence(config.get("instrument_profile_evidence"),
                "operator-confirmed model/firmware and selected Load type availability")
    else:
        require("instrument_profile_evidence" not in config,"Instrument profile evidence requires explicit profile")
    proof=evidence(config["characterization_evidence"],"independent characterization evidence")
    plane=evidence(config["reference_plane_evidence"],"reference plane evidence")
    n,sha=read_network(config["source"],2 if kind=="thru" else 1,base_dir)
    band=config["band_hz"]
    require(isinstance(band,list) and len(band)==2
            and all(isinstance(v,(int,float)) and not isinstance(v,bool) and np.isfinite(v) for v in band),
            "Explicit finite numeric fit band required")
    lo,hi=map(float,band)
    require(n.f[0]<=lo<=hi<=n.f[-1],
            "Fit band outside characterized measurement bounds")
    limit=positive(config["max_abs_s_error"],"complex S error tolerance")
    require(limit<1 and np.isfinite([lo,hi]).all() and 0<lo<hi,
            "Explicit positive frequency band and tolerance required")
    ix=np.flatnonzero((n.f>=lo)&(n.f<=hi))
    require(len(ix)>=8,"At least eight original positive frequency points required")
    f=n.f[ix]; observed=n.s[ix]
    z=float(n.z0[0,0].real)
    freq=rf.Frequency.from_f(f,unit="hz")
    full=slice(None)
    # Cache immutable frequency grids per partition across optimizer evaluations.
    frequency_cache={}
    def selected_frequency(partition):
        key=(partition.start,partition.stop,partition.step) if isinstance(partition,slice) else (partition.dtype.str,partition.shape,partition.tobytes())
        if key not in frequency_cache:
            frequency_cache[key]=rf.Frequency.from_f(f[partition],unit="hz")
        return frequency_cache[key].copy()
    train=np.arange(len(f))%2==0
    hold=~train
    partition_policy=config.get('partition_policy','interleaved-two-way')
    require(partition_policy in ('interleaved-two-way','interleaved-three-way'), 'Unsupported partition policy')
    selection=None
    if partition_policy=='interleaved-three-way':
        require(len(f)>=12,'At least twelve points for three-way partition')
        groups=np.arange(len(f))%3
        train=groups==0
        selection=groups==1
        hold=groups==2
    if profile==PXIE_FIXED_LOAD_PROFILE:
        return evaluate_ideal_fixed_load(config,n,sha,ix,freq,z,observed,train,hold,selection,proof,plane,profile_evidence,limit)
    offset=np.array(config["offset_ps_loss_gohm_s_z0"],float)
    require(offset.shape==(3,) and np.isfinite(offset).all() and offset[0]>=0
            and offset[1]>=0 and offset[2]>0,"Explicit offset required")
    initialization=config.get("initialization","explicit-default")
    require(initialization in ("explicit-default","deembed-training"),"Unsupported fit initialization")
    require(kind!="thru" or initialization=="explicit-default","Thru uses explicit physical offset initial values")
    offset_fit=config.get("reflection_offset_fit")
    offset_proof=None
    offset_fit_evidence=None
    free=np.array([],dtype=int)
    offset_scales=np.maximum(np.abs(offset),[1.,1.,1.])
    base_offset=offset.copy()
    offset_names=["delay_ps","loss_gohm_s","offset_z0"]
    if kind=="thru":
        require(offset_fit is None,"Reflection offset settings not valid for Thru")
        bounds=np.array(config["thru_bounds"],float)
        require(bounds.shape==(2,3) and np.isfinite(bounds).all()
                and np.all(bounds[0]<bounds[1]) and np.all(offset>=bounds[0])
                and np.all(offset<=bounds[1]) and bounds[0,0]>=0 and bounds[0,1]>=0
                and bounds[0,2]>0,"Explicit physical thru bounds required")
        scales=np.maximum(np.abs(offset),[1.,1.,1.])
        initial=offset/scales
        lower,upper=bounds/scales
        def model(x, partition=full):
            return line(selected_frequency(partition),x*scales,z).s
        parameter_names=["delay_ps","loss_gohm_s","offset_z0"]
    else:
        if offset_fit is None:
            offset_proof=evidence(config["fixed_offset_evidence"],"independently established offset evidence")
        else:
            require(isinstance(offset_fit,dict),"Explicit reflection offset fit settings required")
            offset_fit_evidence=evidence(offset_fit["bounds_evidence"],"physical offset bound and fixed-parameter evidence")
            bounds=np.asarray(offset_fit["bounds"],float)
            require(bounds.shape==(2,3) and np.isfinite(bounds).all() and np.all(bounds[0]<=bounds[1])
                    and np.all(offset>=bounds[0]) and np.all(offset<=bounds[1])
                    and bounds[0,0]>=0 and bounds[0,1]>=0 and bounds[0,2]>0,
                    "Explicit reflection offset bounds required; equal bounds fix a parameter")
            free=np.flatnonzero(bounds[1]>bounds[0])
            require(len(free)>0,"At least one independently bounded offset parameter must be free")
        def unpack(x):
            o=base_offset.copy()
            o[free]=x[:len(free)]*offset_scales[free]
            return o,x[len(free):]
        fixed=line(freq,offset,z) if not len(free) else None
        def terminated(x,g,partition):
            o,_=unpack(x)
            selected=selected_frequency(partition)
            fixture=fixed[partition] if fixed is not None else line(selected,o,z)
            return rf.connect(fixture,1,rf.Network(frequency=selected,s=g[:,None,None],z0=z),0).s
        if kind in ("open","short"):
            order=config["order"]
            require(isinstance(order,int) and not isinstance(order,bool) and 0<=order<=3,
                    "Explicit polynomial order 0-3 required")
            unit=1e-15 if kind=="open" else 1e-12
            xfreq=(2*f-f[0]-f[-1])/(f[-1]-f[0])
            initial=np.zeros(order+1)
            lower=np.full(order+1,-np.inf);upper=-lower
            def model(x, partition=full):
                _,termination=unpack(x)
                value=unit*np.polynomial.polynomial.polyval(xfreq[partition],termination)
                q=1j*2*np.pi*f[partition]*value*(z if kind=="open" else 1/z)
                g=(1-q)/(1+q) if kind=="open" else (q-1)/(q+1)
                return terminated(x,g,partition)
            parameter_names=[("C" if kind=="open" else "L")+str(i) for i in range(order+1)]
        else:
            initial=np.array([1.,0.]);lower=np.array([0.,-np.inf]);upper=np.array([np.inf,np.inf])
            def model(x, partition=full):
                _,termination=unpack(x)
                Z=z*complex(*termination)
                g=np.full(len(f[partition]),(Z-z)/(Z+z),complex)
                return terminated(x,g,partition)
            parameter_names=["loadRealOhm","loadImagOhm"]
        termination_names=parameter_names.copy()
        if len(free):
            initial=np.r_[base_offset[free]/offset_scales[free],initial]
            lower=np.r_[bounds[0,free]/offset_scales[free],lower]
            upper=np.r_[bounds[1,free]/offset_scales[free],upper]
            parameter_names=[offset_names[i] for i in free]+termination_names

    # Optional independently established bounds in the documented scaled
    # termination basis. Never derive bounds from held-out observations.
    termination_bounds=config.get("termination_scaled_bounds")
    termination_bounds_evidence=None
    if termination_bounds is not None:
        require(kind!="thru","Termination bounds do not apply to Thru")
        termination_bounds_evidence=evidence(config["termination_bounds_evidence"],
                                             "independent termination bounds evidence")
        b=np.asarray(termination_bounds,dtype=float)
        count=len(termination_names)
        require(b.shape==(2,count) and np.isfinite(b).all() and np.all(b[0]<b[1]),
                "Finite increasing scaled termination bounds required")
        start=len(free)
        lower[start:]=np.maximum(lower[start:],b[0])
        upper[start:]=np.minimum(upper[start:],b[1])
        require(np.all(lower<upper),"Termination bounds conflict with physical constraints")
        initial=np.clip(initial,lower,upper)

    # Remove independently fixed termination coordinates from the solver.
    fixed_values=config.get("fixed_termination_scaled_values")
    fixed_evidence=None
    if fixed_values is not None:
        require(kind!="thru" and isinstance(fixed_values,dict) and bool(fixed_values),
                "Fixed termination values require a reflection standard")
        fixed_evidence=evidence(config["fixed_termination_evidence"],"independent fixed termination evidence")
        require(set(fixed_values)<=set(termination_names),"Unknown fixed termination parameter")
        require(all(isinstance(v,(int,float)) and not isinstance(v,bool) and np.isfinite(v)
                    for v in fixed_values.values()),"Finite fixed termination values required")
        template=initial.copy()
        locked=np.array([parameter_names.index(k) for k in fixed_values],dtype=int)
        template[locked]=list(fixed_values.values())
        require(np.all(template[locked]>=lower[locked]) and np.all(template[locked]<=upper[locked]),
                "Fixed termination values outside bounds")
        active=np.array([i for i in range(len(initial)) if i not in locked],dtype=int)
        require(len(active)>0,"At least one free parameter required")
        original_model=model
        def expand(x):
            v=template.copy()
            v[active]=x
            return v
        def model(x, partition=full):
            return original_model(expand(x),partition)
        # Original model closures resolve unpack dynamically; keep unpack
        # unchanged during model evaluation, expand only for report extraction.
        initial=initial[active]
        lower,upper=lower[active],upper[active]
        parameter_names=[parameter_names[i] for i in active]
    else:
        def expand(x): return x

    def residual(x, partition=train):
        r=(model(x,partition)-observed[partition]).ravel()
        require(np.isfinite(r).all(),"Nonfinite model residual")
        return np.concatenate((r.real,r.imag))

    def partition_seed(partition):
        if initialization=="explicit-default":
            return initial.copy()
        # Use the known initial offset as a starting model only. Mature
        # scikit-rf network inversion removes it from TRAINING observations.
        # The independent held-out frequencies are never used to initialize
        # or choose the primary fit. A singular inverse is a refusal.
        fixture=line(freq,base_offset,z)[partition]
        termination=rf.connect(fixture.inv,1,n[ix][partition],0)
        if kind=="open":
            values=termination.y[:,0,0].imag/(2*np.pi*f[partition])/unit
        elif kind=="short":
            values=termination.z[:,0,0].imag/(2*np.pi*f[partition])/unit
        else:
            values=termination.z[:,0,0]/z
        require(np.isfinite(values).all(),"Nonfinite training deembedded termination; use independently established offset")
        if kind in ("open","short"):
            coeff=np.polynomial.polynomial.polyfit(xfreq[partition],values,order)
        else:
            mean=np.mean(values)
            coeff=np.array([max(0.,mean.real),mean.imag])
        # Seed in full model coordinates, then project onto the free
        # coordinates. Independently locked values are never overwritten.
        seed=expand(initial).copy()
        seed[len(free):]=coeff
        if fixed_values is not None:
            seed=seed[active]
        require(np.isfinite(seed).all(),"Invalid training-only initial coefficients")
        return np.clip(seed,lower,upper)

    objective=config.get("fit_objective","least-squares")
    require(objective in ("least-squares","minimax-training"),"Unsupported explicit fitting objective")
    # Optional bounded Chebyshev (epigraph) fit, using SciPy SLSQP:
    # https://docs.scipy.org/doc/scipy/reference/optimize.minimize-slsqp.html
    # Minimize t subject to |S_model-S_observed|^2 / tolerance^2 <= t
    # on TRAINING complex samples only. No holdout selection or fallback.
    # Same Keysight model and unchanged full-grid acceptance gate.
    # Internal-only warm start from the exact selected training solution.
    # A user manifest cannot inject this argument. Validate the original
    # source, grid, partition and coordinates before reusing a solved point.
    warm=None
    if _minimax_seed is not None:
        require(objective=="minimax-training" and selection is not None and not config.get("multistart",False),
                "Warm minimax requires the same three-way single-start fit")
        prior=_minimax_seed
        require(prior["source_sha256"]==sha and prior["kind"]==kind
                and prior["partition_policy"]==partition_policy
                and prior["original_indices"]==ix.tolist()
                and prior["scaled_variable_names"]==parameter_names
                and prior["fit_objective"]=="least-squares"
                and prior["settings"]["polynomial_order"]==config.get("order")
                and prior["settings"]["initial_offset"]==config["offset_ps_loss_gohm_s_z0"]
                and prior["settings"]["reflection_offset_fit"]==offset_fit
                and prior["settings"]["thru_bounds"]==config.get("thru_bounds")
                and prior["fixed_termination_scaled_values"]==fixed_values
                and prior["termination_scaled_bounds"]==termination_bounds
                and prior["settings"]["initialization"]==initialization,
                "Warm start model or measurement mismatch")
        warm=np.asarray(prior["optimized_scaled_variables"],dtype=float)
        require(warm.shape==initial.shape and np.isfinite(warm).all() and np.all(warm>=lower) and np.all(warm<=upper),
                "Invalid warm start coordinates")
        measured_training_max=float(np.abs(model(warm,train)-observed[train]).max())
        require(np.isclose(measured_training_max,prior["train_max"],rtol=1e-10,atol=1e-14),
                "Warm start training response mismatch")
    def optimize_partition(partition,seed):
        fun=lambda x:residual(x,partition)
        use_warm=warm is not None and np.array_equal(partition,train)
        if use_warm:
            ls=SimpleNamespace(x=warm.copy(),nfev=0)
        else:
            ls=least_squares(fun,seed,bounds=(lower,upper),method="trf",
                             jac="3-point",x_scale="jac",loss="linear",
                             ftol=1e-12,xtol=1e-12,gtol=1e-12,max_nfev=300)
        if objective=="least-squares":
            return ls
        require(int(partition.sum())*observed.shape[1]*observed.shape[2]<=8192,
                "Minimax training capacity exceeded; use explicit narrower fit band or least-squares")
        def squared(x):
            r=fun(x)/limit
            a,b=np.split(r,2)
            return a*a+b*b
        t0=float(squared(ls.x).max())
        q=minimize(lambda v:float(v[-1]),np.r_[ls.x,t0],
                   method="SLSQP",jac=lambda v:np.r_[np.zeros(len(ls.x)),1.],
                   bounds=list(zip(lower,upper))+[(0.,None)],
                   constraints=[{"type":"ineq","fun":lambda v:v[-1]-squared(v[:-1])}],
                   options={"ftol":1e-10,"maxiter":300})
        require(np.isfinite(q.x).all(),"Nonfinite minimax solution")
        # Obtain the ordinary complex residual Jacobian at the candidate
        # using the public mature TRF API, without taking an optimization step.
        # TRF may move bound-active variables infinitesimally inside bounds;
        # use its returned x consistently for all diagnostics and export.
        probe=least_squares(fun,q.x[:-1],bounds=(lower,upper),method="trf",
                            jac="3-point",x_scale="jac",max_nfev=1)
        peak=float(squared(probe.x).max())
        feasible=peak<=float(q.x[-1])+1e-7*max(1.,abs(float(q.x[-1])))
        return SimpleNamespace(x=probe.x,jac=probe.jac,active_mask=probe.active_mask,
            success=bool(q.success and feasible and peak<=t0+1e-7*max(1.,t0)),
            message=str(q.message),nfev=int(ls.nfev+q.nfev+probe.nfev),
            minimax=dict(warm_start=bool(use_warm),least_squares_nfev=int(ls.nfev),initial_training_max=float(np.sqrt(t0)*limit),
                         final_training_max=float(np.sqrt(peak)*limit),
                         epigraph=float(q.x[-1]),feasible=bool(feasible),
                         slsqp_success=bool(q.success),iterations=int(q.nit),
                         scope="Training-only local constrained optimization; not global optimality"))
    primary_initial=warm.copy() if warm is not None else partition_seed(train)
    opt=None
    start_failures=[]
    if selection is None:
        opt=optimize_partition(train,primary_initial)
    # Optional deterministic multistart: choose on selection frequencies only.
    candidates=[]
    start_diagnostics=[]
    if selection is not None:
        starts=[primary_initial]
        if config.get('multistart',False):
            for factor in (0.5,2.0):
                seed=primary_initial.copy()
                if kind=='thru' or (len(free) and free[0]==0 and fixed_values is None):
                    seed[0]*=factor
                else:
                    seed*=factor
                starts.append(np.clip(seed,lower,upper))
            # Independently perturb offset loss and impedance, rather than
            # assuming all local minima differ only in electrical delay.
            # Use scaled coordinates and never move fixed parameters.
            for name in ("loss_gohm_s","offset_z0"):
                if name in parameter_names:
                    j=parameter_names.index(name)
                    for factor in (0.25,4.0) if name=="loss_gohm_s" else (0.7,1.4):
                        seed=primary_initial.copy()
                        seed[j]*=factor
                        starts.append(np.clip(seed,lower,upper))
            # Add independent interior delay seeds when multiplicative seeds
            # collapse near zero or fail to cover the permitted phase branch.
            # All candidates use the same training/selection partitions.
            if "delay_ps" in parameter_names:
                j=parameter_names.index("delay_ps")
                for fraction in (0.25,0.75):
                    seed=primary_initial.copy()
                    seed[j]=lower[j]+fraction*(upper[j]-lower[j])
                    if np.isfinite(seed[j]):
                        starts.append(np.clip(seed,lower,upper))
        unique=[]
        for seed in starts:
            if not any(np.array_equal(seed,previous) for previous in unique):
                unique.append(seed)
        starts=unique
        solutions=[]
        successful_starts=[]
        for seed in starts:
            try:
                solution=optimize_partition(train,seed)
                require(np.isfinite(solution.x).all() and np.isfinite(solution.jac).all(),"Nonfinite optimization result")
                delta=np.abs(model(solution.x,selection)-observed[selection])
                require(np.isfinite(delta).all(),"Nonfinite selection residual")
                solutions.append(solution)
                candidates.append(float(delta.max()))
                successful_starts.append(seed)
            except (ValueError,RuntimeError,np.linalg.LinAlgError,FloatingPointError) as exc:
                start_failures.append(dict(initial_scaled_variables=seed.tolist(),reason=str(exc)))
        require(bool(solutions),"All optimization starts refused: "+str(start_failures))
        starts=successful_starts
        # Reuse the already evaluated selection residual for each successful start.
        # A low selection residual cannot rescue an unidentifiable start.
        # Apply the same scaled Jacobian gate as final acceptance, without
        # consulting the final holdout.
        start_diagnostics=[]
        for candidate in solutions:
            singular=np.linalg.svd(candidate.jac,compute_uv=False)
            rank=int(np.sum(singular>singular[0]*max(candidate.jac.shape)*np.finfo(float).eps)) if len(singular) else 0
            rcond=float(singular[-1]/singular[0]) if len(singular) and singular[0]>0 else 0.
            start_diagnostics.append(dict(rank=rank,rcond=rcond,identifiable=bool(candidate.success and rank==len(candidate.x) and rcond>=np.sqrt(np.finfo(float).eps))))
        chosen=min(range(len(solutions)),key=lambda i:(not start_diagnostics[i]["identifiable"],not solutions[i].success,candidates[i],i))
        opt=solutions[chosen]
        primary_initial=starts[chosen]

    modeled=model(opt.x)
    require(np.isfinite(modeled).all(),"Nonfinite fitted response")
    errors=np.abs(modeled-observed)
    _,sv,vh=np.linalg.svd(opt.jac,full_matrices=False)
    # Numerical rank in scaled variables, not a physical uncertainty claim.
    rank=int(np.sum(sv>sv[0]*max(opt.jac.shape)*np.finfo(float).eps)) if len(sv) else 0
    rcond=float(sv[-1]/sv[0]) if len(sv) and sv[0]>0 else 0.
    if kind=="thru":
        offset=opt.x*scales; params={}
    else:
        offset,termination=unpack(expand(opt.x))
        if kind=="load":
            params=dict(loadRealOhm=float(z*termination[0]),loadImagOhm=float(z*termination[1]))
        else:
            p=np.polynomial.Polynomial(termination*unit,domain=[f[0],f[-1]]).convert().coef
            prefix=termination_names[0][0]
            params={prefix+str(i):float(p[i]) if i<len(p) else 0. for i in range(4)}
    instrument_rows=instrument_entry_rows(kind,offset,params,profile)
    rebuilt=reconstruct_instrument_entries(kind,freq,z,instrument_rows)
    require(np.array_equal(rebuilt.f,f) and np.array_equal(rebuilt.z0,n.z0[ix]),
            "Instrument entry reconstruction changed grid or reference")
    reconstruction_delta=np.abs(rebuilt.s-modeled)
    reconstruction_finite=bool(np.isfinite(reconstruction_delta).all())
    reconstruction_ok=bool(reconstruction_finite and
                           np.all(reconstruction_delta<=1e-14+1e-12*np.abs(modeled)))
    entry_check=dict(passed=reconstruction_ok,
        max_abs_delta=float(reconstruction_delta.max()) if reconstruction_finite else None,
        absolute_tolerance=1e-14,relative_tolerance=1e-12,
        max_observed_error=float(np.max(np.abs(rebuilt.s-observed))) if reconstruction_finite else None,
        scope="Numerical displayed-value round trip, not independent manufacturer or hardware validation")
    # Optional independent frequency-partition refit. Never choose the best
    # result or change the primary model using holdout data. Both fits use
    # the exact same predeclared starting values, bounds and solver options.
    stability=None
    if config.get("diagnose_parameter_stability",False):
        other_initial=partition_seed(hold)
        other=optimize_partition(hold,other_initial)
        other_model=model(other.x)
        require(np.isfinite(other_model).all(),"Nonfinite alternate partition model")
        other_sv=np.linalg.svd(other.jac,compute_uv=False)
        other_rank=int(np.sum(other_sv>other_sv[0]*max(other.jac.shape)*np.finfo(float).eps)) if len(other_sv) else 0
        other_rcond=float(other_sv[-1]/other_sv[0]) if len(other_sv) and other_sv[0]>0 else 0.
        # Convert both fits to the same instrument SI coefficient basis.
        # Centered polynomial coefficients are also retained, since raw SI
        # coefficient comparisons can be sensitive to extrapolation to DC.
        def instrument_values(x):
            if kind=="thru":return dict(zip(parameter_names,(x*scales).tolist()))
            o,termination=unpack(expand(x))
            v=dict(zip(offset_names,o.tolist())) if len(free) else {}
            if kind=="load":v.update(zip(termination_names,(z*termination).tolist()))
            else:
                p=np.polynomial.Polynomial(termination*unit,domain=[f[0],f[-1]]).convert().coef
                v.update({termination_names[0][0]+str(i):float(p[i]) if i<len(p) else 0. for i in range(4)})
            return v
        pa,pb=instrument_values(opt.x),instrument_values(other.x)
        cross=np.abs(other_model-observed)
        stability=dict(primary_parameters=pa,alternate_parameters=pb,
                       parameter_absolute_delta={k:abs(pa[k]-pb[k]) for k in pa},
                       primary_scaled_initial=primary_initial.tolist(),alternate_scaled_initial=other_initial.tolist(),
                       primary_scaled_variables=opt.x.tolist(),alternate_scaled_variables=other.x.tolist(),
                       alternate_success=bool(other.success),alternate_rank=other_rank,
                       alternate_rcond=other_rcond,alternate_active_mask=other.active_mask.tolist(),
                       alternate_fit_max=float(cross[hold].max()),
                       alternate_cross_validation_max=float(cross[train].max()),
                       max_model_difference=float(np.max(np.abs(other_model-modeled))),
                       scope="Frequency partition sensitivity; no alternate model selection, independent hardware or parameter uncertainty")
    # Column-normalized Jacobian reveals local parameter coupling separately
    # from differences in sensitivity magnitude. No covariance or uncertainty
    # is inferred from this deterministic frequency-domain fit.
    column_norm=np.linalg.norm(opt.jac,axis=0)
    normalized=np.divide(opt.jac,column_norm,
                         out=np.zeros_like(opt.jac),where=column_norm>0)
    coupling=normalized.T@normalized
    pairs=[]
    for i in range(len(parameter_names)):
        for j in range(i+1,len(parameter_names)):
            if column_norm[i]>0 and column_norm[j]>0:
                pairs.append(dict(first=parameter_names[i],second=parameter_names[j],
                                  cosine=float(np.clip(coupling[i,j],-1,1))))
    pairs.sort(key=lambda p:abs(p["cosine"]),reverse=True)
    # Singular-vector sensitivity in scaled optimization coordinates. This
    # is a numerical identifiability diagnostic, not covariance/uncertainty.
    # Reuse the primary SVD for the weakest direction; no second decomposition.
    weakest_direction=vh[-1].tolist() if len(vh) else []
    maximum=float(errors.max())
    rejection=[]
    if not opt.success:rejection.append("solver-not-converged")
    if rank!=len(opt.x):rejection.append("rank-deficient")
    if rcond<np.sqrt(np.finfo(float).eps):rejection.append("ill-conditioned-scaled-jacobian")
    if maximum>limit:rejection.append("complex-model-error-exceeds-tolerance")
    if not reconstruction_ok:rejection.append("instrument-entry-roundtrip-failed")
    if entry_check["max_observed_error"] is not None and entry_check["max_observed_error"]>limit:
        rejection.append("instrument-entry-observed-error-exceeds-tolerance")
    # Full rank and convergence are necessary, not sufficient, for identifying parameters.
    accepted=not rejection
    report=dict(kind=kind,engine="scipy.optimize.least_squares:trf" if objective=="least-squares" else "scipy.optimize.minimize:SLSQP",
                fit_objective=objective,minimax=getattr(opt,"minimax",None),
                scipy=scipy.__version__,skrf=rf.__version__,source_sha256=sha,
                characterization_evidence=proof,reference_plane_evidence=plane,
                fixed_offset_evidence=offset_proof,reflection_offset_fit_evidence=offset_fit_evidence,
                offset_fit_mode="bounded-joint" if len(free) else "thru" if kind=="thru" else "fixed",
                settings={"band_hz":[lo,hi],"polynomial_order":config.get("order"),"initial_offset":config["offset_ps_loss_gohm_s_z0"],"thru_bounds":config.get("thru_bounds"),"reflection_offset_fit":offset_fit,"initialization":initialization,"fit_objective":objective,"minimum_scaled_jacobian_rcond":float(np.sqrt(np.finfo(float).eps))},
                offset=dict(delayPs=float(offset[0]),lossGohmPerS=float(offset[1]),offsetZ0=float(offset[2])),
                referenceZ0=z,parametersSI=params,minHz=float(f[0]),maxHz=float(f[-1]),
                points=len(f),train_points=int(train.sum()),holdout_points=int(hold.sum()),
                partition_policy=partition_policy,selection_points=int(selection.sum()) if selection is not None else 0,
                selection_max=float(errors[selection].max()) if selection is not None else None,
                candidate_selection_max=candidates,candidate_start_diagnostics=start_diagnostics,candidate_start_failures=start_failures,
                train_max=float(errors[train].max()),holdout_max=float(errors[hold].max()),
                maxError=maximum,rmsError=float(np.sqrt(np.mean(errors**2))),maxAllowedError=limit,
                solver_success=bool(opt.success),solver_message=str(opt.message),nfev=int(opt.nfev),
                jacobian_rank=rank,parameter_count=len(opt.x),jacobian_rcond=rcond,
                jacobian_singular_values=sv.tolist(),active_mask=opt.active_mask.tolist(),
                scaled_variable_names=parameter_names,initial_scaled_variables=primary_initial.tolist(),optimized_scaled_variables=opt.x.tolist(),weakest_scaled_parameter_direction=weakest_direction,
                rejection_reasons=rejection,parameter_stability=stability,
                local_parameter_coupling=dict(column_norm=column_norm.tolist(),pairs=pairs,
                    scope="Local normalized residual Jacobian column cosine; not parameter covariance or physical uncertainty"),
                termination_scaled_bounds=termination_bounds,termination_bounds_evidence=termination_bounds_evidence,
                termination_scaled_basis=("centered polynomial on [-1,1], fF" if kind=="open" else "centered polynomial on [-1,1], pH" if kind=="short" else "load impedance divided by reference Z0" if kind=="load" else None),
                fixed_termination_scaled_values=fixed_values,fixed_termination_evidence=fixed_evidence,
                instrument_entry=dict(reference=PNA_REFERENCE,rows=instrument_rows,roundtrip=entry_check,
                    mapping_status=("DOCUMENTED_COMPLEX_ARBITRARY_IMPEDANCE" if profile==PXIE_LOAD_PROFILE else "RESEARCH_LOAD_MODEL") if kind=="load" else "DOCUMENTED_DISPLAY_MULTIPLIERS",
                    instrument_profile=profile,instrument_profile_evidence=profile_evidence,
                    instrument_standard_type="LOAD / Arbitrary Impedance" if profile==PXIE_LOAD_PROFILE else None,
                    field_labels={"loadRealOhm":"Real","loadImagOhm":"Imaginary"} if profile==PXIE_LOAD_PROFILE else {},
                    standards_reference=PXIE_STANDARDS_REFERENCE if profile==PXIE_LOAD_PROFILE else None,
                    firmware_compatibility="NOT_VERIFIED",scope="Candidate values only; no native kit file or instrument write"),
                physical_parameter_status="NOT_INDEPENDENTLY_VALIDATED",
                accepted=accepted,frequency_Hz=f.tolist(),original_indices=ix.tolist(),
                observed_ri=complex_json(observed),modeled_ri=complex_json(modeled),
                scope="Characterized standard fit; interleaved frequency holdout, NOT independent physical validation or uncertainty")
    if kind=="thru":
        report["thru_model_diagnostics"]=thru_model_diagnostics(observed,modeled,f,train,hold,limit)
    return rf.Network(frequency=freq,s=modeled,z0=z),report


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("manifest",type=Path);p.add_argument("output_directory",type=Path)
    a=p.parse_args()
    require(a.manifest.stat().st_size<=128*1024,"Manifest too large")
    model,report=fit(json.loads(a.manifest.read_text(encoding="utf-8")),a.manifest.resolve().parent)
    a.output_directory.mkdir(parents=True,exist_ok=False)
    (a.output_directory/"kit-fit.json").write_text(json.dumps(report,indent=2,allow_nan=False),encoding="utf-8")
    if report["accepted"]:
        write_verified_touchstone(model,a.output_directory,"fitted-model")
        with (a.output_directory/"candidate-instrument-entry.csv").open("x",encoding="utf-8",newline="") as stream:
            fields=["parameter","si_value","si_unit","display_multiplier_to_si","entry_value","entry_unit","mapping"]
            writer=csv.DictWriter(stream,fieldnames=fields)
            writer.writeheader()
            writer.writerows(report["instrument_entry"]["rows"])
    else:
        raise SystemExit("Model refused; preserve characterized data-based standard and inspect diagnostics.")


if __name__=="__main__":
    main()
