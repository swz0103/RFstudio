"""Run the current browser regression suites, fail immediately on any failed suite."""
from pathlib import Path
import subprocess,sys
for name in ('alpha04_content','alpha05','alpha06','alpha07','alpha08','alpha09','alpha10','alpha11','alpha12','alpha13','alpha14','alpha16','alpha17','alpha18','alpha19','alpha20','alpha17_overflow','alpha21','alpha22','alpha23','alpha24','alpha25','alpha26','alpha27','alpha28','alpha29'):
    print(f'=== {name} ===',flush=True)
    subprocess.run([sys.executable,str(Path(__file__).with_name(name+'.py'))],check=True,timeout=90)
print('ALL TWENTY-SIX SUITES PASSED',flush=True)
