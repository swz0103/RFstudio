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
        self.assertEqual([len(runner.plan(g)) for g in ('pages', 'files', 'panels')], [6, 3, 4])
        self.assertEqual(len(set(runner.plan('all'))), 13)
        # Every suite in the folder is registered, and every registered suite exists.
        helpers = {'product.cjs'}
        self.assertEqual({p.name for p in runner.HERE.glob('*.cjs')} - helpers, {name for name, _ in runner.plan('all')})

    def test_list_does_not_execute(self):
        with patch.object(runner, 'run_suite') as run, contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(runner.main(['--list']), 0)
            self.assertIn('bench-compat.cjs', out.getvalue())
            run.assert_not_called()

    def test_fail_and_blocked_are_not_success(self):
        states = [('FAIL', 'error', 'what went wrong'), ('BLOCKED', 'missing', ''), ('PASS', '', '')]
        with patch.object(runner, 'run_suite', side_effect=states), contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(runner.main(['--group', 'files', '--jobs', '1']), 1)
            self.assertIn('1 PASS / 1 FAIL / 1 BLOCKED', out.getvalue())
            self.assertIn('what went wrong', out.getvalue())

    def test_pass_requires_all_selected_to_pass(self):
        with patch.object(runner, 'run_suite', return_value=('PASS', '', '')), contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(runner.main(['--group', 'panels']), 0)

    def test_missing_node_blocks_suite(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'suite.cjs'
            path.touch()
            with patch.object(runner, 'HTML', path), patch.object(runner, 'HERE', path.parent), patch.object(runner.shutil, 'which', return_value=None):
                self.assertEqual(runner.run_suite(path.name, {})[0], 'BLOCKED')

    def test_command_failure_and_timeout(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'suite.cjs'
            path.touch()
            probe = subprocess.CompletedProcess([], 0)
            failure = subprocess.CompletedProcess([], 2, stdout='broken')
            with patch.object(runner, 'HTML', path), patch.object(runner, 'HERE', path.parent), patch.object(runner.shutil, 'which', return_value='node'):
                with patch.object(runner.subprocess, 'run', side_effect=[probe, failure]):
                    self.assertEqual(runner.run_suite(path.name, {}), ('FAIL', 'exit code 2', 'broken'))
                with patch.object(runner.subprocess, 'run', side_effect=[probe, subprocess.TimeoutExpired('node', 300)]):
                    self.assertEqual(runner.run_suite(path.name, {})[0], 'FAIL')

    def test_missing_product_blocks_suite(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(runner, 'HTML', Path(tmp) / 'missing.html'):
            self.assertEqual(runner.run_suite('bench.cjs', {})[0], 'BLOCKED')


if __name__ == '__main__':
    unittest.main()
