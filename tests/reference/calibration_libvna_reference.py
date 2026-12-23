"""External libvna E12 solver, pinned 0.2.5. No RF Studio coefficients supplied.
Standards and DUT measurements enter as raw complex ratios on the exact grid.
The same input and held-out DUT are compared with the production and other
reference implementations. libvna is a CI-only dependency.
"""
from importlib.metadata import version
import numpy as np
from libvna.cal import Calset,CalType,Solver
assert version('libvna')=='0.2.5'
def solve_one(f,known,measured,dut,z0):
    calset=Calset()
    solver=Solver(calset,CalType.E12,rows=1,columns=1,frequency_vector=f,z0=z0)
    for k,m in zip(known,measured):
        solver.add_single_reflect(np.asarray(m).reshape(-1,1,1),s11=(f,np.asarray(k)))
    solver.solve();solver.add_to_calset('sol')
    return np.asarray(calset.calibrations['sol'].apply(f,np.asarray(dut).reshape(-1,1,1)).data_array)[:,0,0]
def solve_two(f,standards,measured,thru,measured_thru,dut,z0):
    calset=Calset()
    solver=Solver(calset,CalType.E12,rows=2,columns=2,frequency_vector=f,z0=z0)
    for (a,b),m in zip(standards,measured):
        solver.add_double_reflect(m,s11=a,s22=b)
    solver.add_line(measured_thru,[[(f,thru[:,i,j]) for j in range(2)] for i in range(2)])
    solver.solve();solver.add_to_calset('solt')
    return np.asarray(calset.calibrations['solt'].apply(f,dut).data_array)
