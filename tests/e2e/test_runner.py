"""Unit tests for orchestration; these do not run the browser suites."""
import contextlib
import http.client
import http.server
import io
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
import run_regression as runner
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import public_data


class RunnerTests(unittest.TestCase):
    def test_inventory(self):
        self.assertEqual([len(runner.plan(g)) for g in ('pages', 'files', 'analysis')], [23, 10, 17])
        self.assertEqual(len(set(runner.plan("all"))), 50)
        # Every suite in the folder is registered, and every registered suite exists.
        helpers = {'product.cjs'}
        self.assertEqual({p.name for p in runner.HERE.glob('*.cjs')} - helpers, {name for name, _ in runner.plan('all')})

    def test_list_does_not_execute(self):
        with patch.object(runner, 'run_suite') as run, contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(runner.main(['--list']), 0)
            self.assertIn('bench-compat.cjs', out.getvalue())
            run.assert_not_called()

    def test_fail_and_blocked_are_not_success(self):
        states = [('FAIL', 'error', 'what went wrong'), ('BLOCKED', 'missing', ''), *[('PASS', '', '')] * (len(runner.plan('files')) - 2)]
        with patch.object(runner, 'run_suite', side_effect=states), contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(runner.main(['--group', 'files', '--jobs', '1']), 1)
            self.assertIn('8 PASS / 1 FAIL / 1 BLOCKED', out.getvalue())
            self.assertIn('what went wrong', out.getvalue())

    def test_pass_requires_all_selected_to_pass(self):
        with patch.object(runner, 'run_suite', return_value=('PASS', '', '')), contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(runner.main(['--group', 'pages']), 0)

    def test_missing_node_blocks_suite(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'suite.cjs'
            path.touch()
            with patch.object(runner, 'HTML', path), patch.object(runner, 'HERE', path.parent), patch.object(runner.shutil, 'which', return_value=None):
                self.assertEqual(runner.run_suite(path.name, {})[0], 'BLOCKED')

    def test_calculations_run_on_their_own_file(self):
        with patch.object(runner, 'run_suite', return_value=('PASS', '', '')) as run, contextlib.redirect_stdout(io.StringIO()):
            runner.main([])
        pages = {(call.args[0], call.args[2]) for call in run.call_args_list}
        self.assertIn(('bench-rf-tools.cjs', runner.ANALYSIS), pages)
        self.assertEqual({page for name, page in pages if name == 'bench.cjs'}, {runner.HTML, runner.ANALYSIS})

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


class DownloadTests(unittest.TestCase):
    def serve(self, broken):
        asked = []

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                asked.append(self.path)
                self.send_response(200)
                self.send_header('Content-Length', '10')
                self.end_headers()
                self.wfile.write(b'0123' if len(asked) <= broken else b'0123456789')

            def log_message(self, *_):
                pass

        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return f'http://127.0.0.1:{server.server_port}/data', asked

    def test_transfer_that_stops_half_way_is_tried_again(self):
        url, asked = self.serve(1)
        with tempfile.TemporaryDirectory() as kept, patch.object(public_data, 'KEPT', Path(kept)), patch.object(public_data, 'PAUSES', (0,)):
            self.assertEqual(public_data.urlopen(url).read(), b'0123456789')
        self.assertEqual(len(asked), 2)

    def test_partial_data_is_never_kept(self):
        url, asked = self.serve(9)
        with tempfile.TemporaryDirectory() as kept, patch.object(public_data, 'KEPT', Path(kept)), patch.object(public_data, 'PAUSES', (0,)):
            with self.assertRaises(http.client.IncompleteRead):
                public_data.urlopen(url)
            self.assertEqual(list(Path(kept).iterdir()), [])
        self.assertEqual(len(asked), 2)


if __name__ == '__main__':
    unittest.main()
