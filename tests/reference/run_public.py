"""Run the comparisons with public measurements a few at a time, and show each one's output when it ends.

    python tests/reference/run_public.py            all of them
    python tests/reference/run_public.py tug pcb    those whose name contains one of the words

Every script stands alone: it downloads its pinned files into a folder of its own. All of them run even
when one fails, and the command fails if any did."""
import argparse
import os
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = (  # The long ones first, so that no single one is left running at the end.
    'reference/reference_kit_joint_fit.py',
    'reference/reference_mature_calibration.py',
    'reference/reference_nist_2970_mtrl.py',
    'reference/reference_coax_raw.py',
    'reference/reference_public_pcb.py',
    'reference/reference_cpw_thru.py',
    'reference/reference_public_wave_matrices.py',
    'reference/reference_stepped_impedance_models.py',
    'reference/reference_indirect_switch_terms.py',
    'reference/reference_twelve_term.py',
    'reference/reference_ieee370.py',
    'reference/reference_chosen_values.py',
    'reference/reference_standard_errors.py',
    'reference/reference_unknown_thru.py',
    'reference/reference_mixed_thru.py',
    'reference/reference_pair_join.py',
    'reference/reference_switch_sources.py',
    'reference/reference_lrm.py',
    'reference/reference_reconnections.py',
    'reference/reference_solt_range.py',
    'reference/reference_load_value.py',
    'reference/reference_loss_tangent.py',
    'reference/reference_waveguide.py',
    'reference/reference_definition_files.py',
    'reference/reference_pads.py',
    'reference/reference_one_port_pads.py',
    'reference/reference_worked.py',
    'reference/reference_matching.py',
    'reference/reference_amplifier.py',
    'reference/reference_adapter.py',
    'reference/reference_adapter_nist.py',
    'reference/reference_comparison.py',
    'reference/reference_nist_2808.py',
    'reference/reference_multiline_holdout.py',
    'reference/reference_multiline_robust.py',
    'reference/reference_line_design.py',
    'reference/reference_switch_missing.py',
    'reference/adapter_derivation.py',
    'reference/reference_public_trl.py',
    'reference/reference_tug_heldout.py',
    'reference/reference_tug_cascade.py',
    'reference/reference_tier2_triplets.py',
    'reference/reference_two_port_operations.py',
    'reference/reference_kit_closest.py',
    'reference/reference_kit_fit.py',
    'reference/reference_kit_broadband.py',
    'reference/reference_kit_batch_browser.py',
    'reference/public-coax-batch-reference.py',
    'reference/reference_nist_calnet.py',
    'reference/reference_measured_parts.py',
    'reference/reference_part_impedance.py',
    'reference/reference_resonance.py',
    'reference/reference_filter_band.py',
    'reference/reference_line_size.py',
    'reference/reference_line_extraction.py',
    'reference/reference_measured_active_analysis.py',
    'reference/reference_measured_equal_fixture.py',
    'reference/reference_measured_four_port.py',
    'reference/reference_vendor_s4p.py',
    'reference/reference_measured_time_domain.py',
    'e2e/public_rf_reference.py',
    'e2e/public_plot_reference.py',
    'e2e/public_one_port_reference.py',
    'e2e/public_solt_reference.py',
)

# The matrices are small: one thread each, or the scripts would get in each other's way.
ENV = {'OPENBLAS_NUM_THREADS': '1', 'PYTHONUNBUFFERED': '1', **os.environ}


def command(script):
    extra = [str(Path(tempfile.gettempdir()) / 'nist-2970'), 'release/public-solt/nist-2970', '--download'] if script.endswith('nist_2970_mtrl.py') else []
    return [sys.executable, str(ROOT / 'tests' / script), *extra]


def run(script):
    start = time.monotonic()
    done = subprocess.run(command(script), cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=ENV)
    return script, done.returncode, time.monotonic() - start, done.stdout


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('words', nargs='*')
    parser.add_argument('--jobs', type=int, default=min(4, os.cpu_count() or 1))
    args = parser.parse_args(argv)
    chosen = [s for s in SCRIPTS if not args.words or any(w in s for w in args.words)]
    if not chosen:
        parser.error('no script has such a name')
    failed = []
    with ThreadPoolExecutor(args.jobs) as pool:
        for job in as_completed([pool.submit(run, s) for s in chosen]):
            script, code, seconds, output = job.result()
            print(f'::group::{"PASS" if not code else "FAIL"} {script} {seconds:.0f} s\n{output[-20000:]}\n::endgroup::', flush=True)
            if code:
                failed.append(script)
    print(f'{len(chosen) - len(failed)} of {len(chosen)} comparisons passed' + (': failed ' + ', '.join(failed) if failed else ''))
    return bool(failed)


if __name__ == '__main__':
    sys.exit(main())
