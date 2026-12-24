"""Run named regression groups. Missing prerequisites are BLOCKED, never PASS."""
import argparse
import importlib.util
import os
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
HTML = ROOT / 'release/RF_Studio_R2_M1_preview.html'
BASELINE_COMMIT = '008b10d173a5c4f822aac70b0db510dc347c0fa2'
LEGACY = ('alpha04_content', 'alpha05', 'alpha06', 'alpha07', 'alpha08',
          'alpha09', 'alpha10', 'alpha11', 'alpha12', 'alpha13', 'alpha14',
          'alpha16', 'alpha17', 'alpha18', 'alpha19', 'alpha20',
          'alpha17_overflow', 'alpha21', 'alpha22', 'alpha23', 'alpha24',
          'alpha25', 'alpha26', 'alpha27', 'alpha28', 'alpha29')


def plan(group):
    suites = []
    if group in ('all', 'legacy'):
        suites.extend((name + '.py', 'legacy') for name in LEGACY)
    if group in ('all', 'native'):
        suites.extend((name, 'native') for name in
                      ('alpha30.cjs', 'scientific-plotting-compat.cjs', 'line-characterization.cjs', 'trl-research.cjs', 'three-track-interaction.cjs'))
    if group in ('all', 'storage'):
        suites.extend((name, 'storage') for name in ('storage.py', 'workspace_storage.py'))
    if group in ('all', 'interface'):
        suites.extend((name, 'interface') for name in
                      ('ui-shell.cjs', 'desktop-shell.cjs', 'local-file.cjs', 'calibration-schematic.cjs', 'origin-plot.py', 'bench.cjs', 'bench-calibration.cjs', 'bench-rf-tools.cjs', 'bench-data.cjs', 'bench-diagram.cjs', 'bench-chart.cjs', 'bench-project.cjs'))
    return suites


def baseline_path(env):
    value = env.get('RF_BASELINE_HTML')
    if not value:
        raise ValueError('RF_BASELINE_HTML must point to a clean Alpha 0.30 worktree build')
    path = Path(value).expanduser().resolve()
    if path == HTML.resolve() or not path.is_file():
        raise ValueError('baseline HTML is missing or points to the current build')
    if path.name != HTML.name or path.parent.name != 'release':
        raise ValueError('baseline must be release/' + HTML.name + ' in the baseline worktree')
    checkout = path.parent.parent
    head = subprocess.run(['git', '-C', str(checkout), 'rev-parse', 'HEAD'],
                          check=True, capture_output=True, text=True, timeout=15).stdout.strip()
    if head != BASELINE_COMMIT:
        raise ValueError('wrong baseline commit: ' + head)
    dirty = subprocess.run(['git', '-C', str(checkout), 'status', '--porcelain',
                            '--untracked-files=no'], check=True, capture_output=True,
                           text=True, timeout=15).stdout.strip()
    if dirty:
        raise ValueError('baseline checkout has tracked modifications')
    return path


def run_suite(name, group, env):
    if not HTML.is_file():
        return 'BLOCKED', 'current HTML missing; run npm test or npm run build first'
    script = HERE / name
    if not script.is_file():
        return 'FAIL', 'registered test script missing'
    python = script.suffix == '.py'
    if python and not Path('/usr/bin/chromium').is_file():
        return 'BLOCKED', 'existing Python browser scripts require Linux /usr/bin/chromium'
    child_env = dict(env)
    child_env['RF_HTML'] = str(HTML)
    if python:
        modules = ('playwright', 'PIL', 'openpyxl') if group == 'legacy' else ('playwright',)
        missing = [module for module in modules if importlib.util.find_spec(module) is None]
        if missing:
            return 'BLOCKED', 'missing Python dependencies: ' + ', '.join(missing)
    if not python:
        if not shutil.which('node'):
            return 'BLOCKED', 'Node.js not found'
        probe = ("const {chromium}=require(process.env.RF_PLAYWRIGHT||'playwright');"
                 "if(!require('node:fs').existsSync(process.env.RF_CHROMIUM||chromium.executablePath()))"
                 "throw Error('Chromium executable not found');")
        try:
            subprocess.run(['node', '-e', probe], cwd=ROOT, env=child_env,
                           capture_output=True, check=True, timeout=15)
        except (OSError, subprocess.SubprocessError):
            return 'BLOCKED', 'Node Playwright or Chromium unavailable; check RF_PLAYWRIGHT/RF_CHROMIUM'
    if name == 'scientific-plotting-compat.cjs':
        try:
            child_env['RF_BASELINE_HTML'] = str(baseline_path(child_env))
        except (ValueError, OSError, subprocess.SubprocessError) as error:
            return 'BLOCKED', str(error)
    command = [sys.executable if script.suffix == '.py' else 'node', str(script)]
    try:
        result = subprocess.run(command, cwd=ROOT, env=child_env, timeout=300)
    except subprocess.TimeoutExpired:
        return 'FAIL', 'suite timed out (300 s)'
    except OSError as error:
        return 'BLOCKED', str(error)
    return ('PASS', '') if result.returncode == 0 else ('FAIL', f'exit code {result.returncode}')


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--group', choices=('all', 'legacy', 'native', 'storage', 'interface'), default='all')
    parser.add_argument('--list', action='store_true', help='list suites without executing them')
    args = parser.parse_args(argv)
    suites = plan(args.group)
    if args.list:
        for name, group in suites:
            print(f'{group}: {name}')
        return 0
    counts = dict.fromkeys(('PASS', 'FAIL', 'BLOCKED'), 0)
    for name, group in suites:
        print(f'=== {group}: {name} ===', flush=True)
        state, detail = run_suite(name, group, os.environ)
        counts[state] += 1
        print(f'{state}: {name}' + (f' ({detail})' if detail else ''), flush=True)
    print(f"SUMMARY: {counts['PASS']} PASS / {counts['FAIL']} FAIL / "
          f"{counts['BLOCKED']} BLOCKED ({len(suites)} selected)", flush=True)
    return int(bool(counts['FAIL'] or counts['BLOCKED']))


if __name__ == '__main__':
    sys.exit(main())
