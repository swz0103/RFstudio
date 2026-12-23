"""Independent incident/reflected-wave oracle. NumPy only: no RF Studio or
scikit-rf calibration calls. Normalized six-term directions as described in
Copper Mountain, 'What is the 12-Term VNA Calibration Model?' (2023):
https://www.mwrf.com/technologies/test-measurement/article/21277729/
and libvna E12 model https://libvna.readthedocs.io/latest/cal-model.html.
Derive a = drive + diag(match) b, b = S a. Recover S from B = S A
by a dense linear solve, not the production closed-form inverse.
"""
import numpy as np
def wave_embed(s,e):
    measured=np.empty((2,2),complex)
    for drive,direction in enumerate(('forward','reverse')):
        t=e[direction];other=1-drive
        match=np.zeros(2,complex);match[drive]=t['sourceMatch'];match[other]=t['loadMatch']
        stimulus=np.eye(2,dtype=complex)[:,drive]
        b=np.linalg.solve(np.eye(2)-s@np.diag(match),s@stimulus)
        measured[drive,drive]=t['directivity']+t['reflectionTracking']*b[drive]
        measured[other,drive]=t['isolation']+t['transmissionTracking']*b[other]
    return measured
def wave_correct(m,e):
    a=np.empty((2,2),complex);b=np.empty((2,2),complex)
    for drive,direction in enumerate(('forward','reverse')):
        t=e[direction];other=1-drive
        b[drive,drive]=(m[drive,drive]-t['directivity'])/t['reflectionTracking']
        b[other,drive]=(m[other,drive]-t['isolation'])/t['transmissionTracking']
        a[:,drive]=0
        a[drive,drive]=1+t['sourceMatch']*b[drive,drive]
        a[other,drive]=t['loadMatch']*b[other,drive]
    return np.linalg.solve(a.T,b.T).T
def mobius_solve(known,measured):
    # Independent SVD least squares in the alternative m=(a*g+b)/(c*g+1)
    # coefficient convention. Return physical d,s,t. No production solver.
    a,b,c=np.linalg.lstsq(np.column_stack((known,np.ones(len(known)),-known*measured)),measured,rcond=None)[0]
    return {'directivity':b,'sourceMatch':-c,'reflectionTracking':a-b*c}
def mobius_correct(m,t):
    # Recover normalized reflected wave and incident wave independently.
    b=(m-t['directivity'])/t['reflectionTracking']
    return b/(1+t['sourceMatch']*b)
def wave_fit_thru(s,m,reflection,iso):
    # Recover incident/reflected wave at the driven port from SOL terms,
    # then use the known S matrix to solve the undriven port wave pair.
    out={}
    for drive,direction in enumerate(('forward','reverse')):
        t=reflection[direction];other=1-drive
        b0=(m[drive,drive]-t['directivity'])/t['reflectionTracking']
        a0=1+t['sourceMatch']*b0
        a1=(b0-s[drive,drive]*a0)/s[drive,other]
        b1=s[other,drive]*a0+s[other,other]*a1
        out[direction]={**t,'loadMatch':a1/b1,'transmissionTracking':(m[other,drive]-iso[direction])/b1,'isolation':iso[direction]}
    return out
