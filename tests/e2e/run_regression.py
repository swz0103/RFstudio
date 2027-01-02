"""Run the browser suites on the product file, and those of the calculations on the file that has them.
A missing prerequisite is BLOCKED, never PASS."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
HTML = ROOT / 'release/RF_Studio.html'
# The same program with 「計算」 in it; it is built with the other one and not delivered.
ANALYSIS = ROOT / 'build/RF_Studio_analysis.html'
SUITES = {
    # The pages of the program.
    'pages': ('bench.cjs', 'bench-frame.cjs', 'bench-chart.cjs', 'bench-settings.cjs', 'bench-data.cjs', 'bench-diagram.cjs', 'bench-diagram-shapes.cjs', 'bench-diagram-easy.cjs', 'bench-calibration.cjs', 'bench-cal-sol.cjs', 'bench-cal-waveguide.cjs', 'bench-cal-definitions.cjs', 'bench-cal-remembered.cjs', 'bench-cal-many.cjs', 'bench-cal-compare.cjs', 'bench-cal-match.cjs', 'bench-cal-repeats.cjs', 'bench-cal-state.cjs', 'bench-cal-switch.cjs', 'bench-plot-table.cjs', 'bench-mouse.cjs',
              'bench-pull.cjs', 'bench-cells.cjs', 'bench-diagram-change.cjs', 'bench-jobs.cjs'),
    # What comes in, what is kept and what goes out.
    'files': ('bench-import.cjs', 'bench-project.cjs', 'bench-safety.cjs', 'bench-compat.cjs', 'bench-untrusted.cjs', 'bench-about.cjs', 'bench-access.cjs', 'bench-help.cjs', 'bench-theory.cjs', 'bench-without-tools.cjs'),
    # The calculations, and the suites above that go on into them.
    'analysis': ('bench-rf-tools.cjs', 'bench-analyses.cjs', 'line-characterization.cjs', 'bench-follow.cjs', 'bench-shared-spec.cjs',
                 'bench.cjs', 'bench-chart.cjs', 'bench-settings.cjs', 'bench-data.cjs', 'bench-diagram.cjs', 'bench-calibration.cjs', 'bench-cal-many.cjs', 'bench-plot-table.cjs',
                 'bench-mouse.cjs', 'bench-jobs.cjs', 'bench-access.cjs', 'bench-help.cjs'),
}


def plan(group):
    return [(name, key) for key, names in SUITES.items() if group in ('all', key) for name in names]


def run_suite(name, env, page=None):
    """Returns the state, a detail and what the suite printed."""
    page = page or HTML
    env = {**env, 'RF_BENCH_HTML': str(page)}
    if not page.is_file():
        return 'BLOCKED', 'product file missing; run npm test or npm run build first', ''
    script = HERE / name
    if not script.is_file():
        return 'FAIL', 'registered test script missing', ''
    if not shutil.which('node'):
        return 'BLOCKED', 'Node.js not found', ''
    probe = "if(!require('node:fs').existsSync(require('./tests/support/browser.cjs').executablePath()))throw Error('Browser not found');"
    try:
        subprocess.run(['node', '-e', probe], cwd=ROOT, env=env, capture_output=True, check=True, timeout=15)
    except (OSError, subprocess.SubprocessError):
        return 'BLOCKED', 'Playwright or the browser unavailable; check RF_PLAYWRIGHT/RF_CHROMIUM/RF_BROWSER_PATH', ''
    try:
        result = subprocess.run(['node', str(script)], cwd=ROOT, env=env, timeout=300,
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8')
    except subprocess.TimeoutExpired as error:
        out = error.stdout or ''
        return 'FAIL', 'suite timed out (300 s)', out if isinstance(out, str) else out.decode('utf-8', 'replace')
    except OSError as error:
        return 'BLOCKED', str(error), ''
    return ('PASS', '', result.stdout) if result.returncode == 0 else ('FAIL', f'exit code {result.returncode}', result.stdout)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--group', choices=('all', *SUITES), default='all')
    parser.add_argument('--jobs', type=int, default=min(4, os.cpu_count() or 1), help='suites that run at the same time')
    parser.add_argument('--list', action='store_true', help='list suites without executing them')
    args = parser.parse_args(argv)
    suites = plan(args.group)
    if args.list:
        for name, group in suites:
            print(f'{group}: {name}')
        return 0
    counts = dict.fromkeys(('PASS', 'FAIL', 'BLOCKED'), 0)
    # Chromium writes downloads under their own names, and without UTF-8 it turns Chinese ones into underscores.
    env = {**os.environ, 'LC_ALL': 'C.UTF-8'}
    with ThreadPoolExecutor(max(1, args.jobs)) as pool:
        for (name, group), (state, detail, output) in zip(suites, pool.map(lambda s: run_suite(s[0], env, ANALYSIS if s[1] == 'analysis' else HTML), suites)):
            counts[state] += 1
            print(f'=== {group}: {name} ===\n{output.rstrip()}\n{state}: {name}' + (f' ({detail})' if detail else ''), flush=True)
    print(f"SUMMARY: {counts['PASS']} PASS / {counts['FAIL']} FAIL / "
          f"{counts['BLOCKED']} BLOCKED ({len(suites)} selected)", flush=True)
    return int(bool(counts['FAIL'] or counts['BLOCKED']))


if __name__ == '__main__':
    sys.exit(main())
