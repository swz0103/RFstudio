"""Unit tests for orchestration; these do not run the browser suites."""
import contextlib
import io
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import run_regression as runner


class RunnerTests(unittest.TestCase):
    def test_inventory(self):
        self.assertEqual(len(runner.plan('legacy')), 26)
        self.assertEqual(len(runner.plan('native')), 5)
        self.assertEqual(len(runner.plan('storage')), 2)
        self.assertEqual(len(runner.plan('interface')), 11)
        self.assertEqual(len(set(runner.plan('all'))), 44)
        for name, _ in runner.plan('all'):
            self.assertTrue((Path(runner.__file__).parent / name).is_file(), name)

    def test_list_does_not_execute(self):
        with patch.object(runner, 'run_suite') as run, contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(runner.main(['--list']), 0)
            self.assertIn('scientific-plotting-compat.cjs', out.getvalue())
            run.assert_not_called()

    def test_fail_and_blocked_are_not_success(self):
        with patch.object(runner, 'run_suite', side_effect=[('FAIL', 'error'), ('BLOCKED', 'missing'), ('PASS', ''), ('PASS', ''), ('PASS', '')]), contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(runner.main(['--group', 'native']), 1)
            self.assertIn('3 PASS / 1 FAIL / 1 BLOCKED', out.getvalue())

    def test_pass_requires_all_selected_to_pass(self):
        with patch.object(runner, 'run_suite', return_value=('PASS', '')), contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(runner.main(['--group', 'native']), 0)

    def test_baseline_requires_fixed_clean_checkout(self):
        with tempfile.TemporaryDirectory() as tmp:
            baseline = Path(tmp) / 'release' / runner.HTML.name
            baseline.parent.mkdir()
            baseline.write_text('fixture')
            env = {'RF_BASELINE_HTML': str(baseline)}
            good = subprocess.CompletedProcess([], 0, stdout=runner.BASELINE_COMMIT + '\n')
            clean = subprocess.CompletedProcess([], 0, stdout='')
            dirty = subprocess.CompletedProcess([], 0, stdout=' M package.json\n')
            wrong = subprocess.CompletedProcess([], 0, stdout='other\n')
            with patch.object(runner.subprocess, 'run', side_effect=[good, clean]):
                self.assertEqual(runner.baseline_path(env), baseline.resolve())
            with patch.object(runner.subprocess, 'run', return_value=wrong):
                with self.assertRaisesRegex(ValueError, 'wrong baseline commit'):
                    runner.baseline_path(env)
            with patch.object(runner.subprocess, 'run', side_effect=[good, dirty]):
                with self.assertRaisesRegex(ValueError, 'tracked modifications'):
                    runner.baseline_path(env)
            with self.assertRaises(ValueError):
                runner.baseline_path({})

    def test_current_html_cannot_be_its_own_baseline(self):
        with self.assertRaises(ValueError):
            runner.baseline_path({'RF_BASELINE_HTML': str(runner.HTML)})

    def test_missing_node_blocks_suite(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'alpha30.cjs'
            path.touch()
            with patch.object(runner, 'HTML', path), patch.object(runner, 'HERE', path.parent), patch.object(runner.shutil, 'which', return_value=None):
                self.assertEqual(runner.run_suite(path.name, 'native', {})[0], 'BLOCKED')

    def test_native_command_failure_and_timeout(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'alpha30.cjs'
            path.touch()
            probe = subprocess.CompletedProcess([], 0)
            failure = subprocess.CompletedProcess([], 2)
            with patch.object(runner, 'HTML', path), patch.object(runner, 'HERE', path.parent), patch.object(runner.shutil, 'which', return_value='node'):
                with patch.object(runner.subprocess, 'run', side_effect=[probe, failure]):
                    self.assertEqual(runner.run_suite(path.name, 'native', {})[0], 'FAIL')
                with patch.object(runner.subprocess, 'run', side_effect=[probe, subprocess.TimeoutExpired('node', 300)]):
                    self.assertEqual(runner.run_suite(path.name, 'native', {})[0], 'FAIL')

    def test_missing_current_artifact_blocks_suite(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(runner, 'HTML', Path(tmp) / 'missing.html'):
            self.assertEqual(runner.run_suite('alpha30.cjs', 'native', {})[0], 'BLOCKED')


if __name__ == '__main__':
    unittest.main()
