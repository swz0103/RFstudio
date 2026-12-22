"""Run the current browser regression suites, fail immediately on any failed suite."""
from pathlib import Path
import subprocess,sys
for name in ('alpha04_content','alpha05','alpha06','alpha07','alpha08','alpha09','alpha10','alpha11','alpha12','alpha13','alpha14','alpha16','alpha17','alpha18','alpha19','alpha20','alpha17_overflow','alpha21','alpha22','alpha23','alpha24','alpha25','alpha26','alpha27','alpha28','alpha29','origin-plot','calibration','diagram'):
    print(f'=== {name} ===',flush=True)
    subprocess.run([sys.executable,str(Path(__file__).with_name(name+'.py'))],check=True,timeout=90)
for name in ('alpha30','storage-persistence','workspace-persistence','local-file','ui-shell','desktop-shell'):
    print(f'=== {name} ===',flush=True)
    subprocess.run(['node',str(Path(__file__).with_name(name+'.cjs'))],check=True,timeout=180)
print('ALL THIRTY-FIVE SUITES PASSED',flush=True)
