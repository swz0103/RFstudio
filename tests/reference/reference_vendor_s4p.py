"""Measured Mini-Circuits hybrid: RF Studio import → export → re-import.

This is format and port-order evidence, not calibration qualification.
Fetch the public upstream bytes instead of redistributing the vendor fixture.
"""
import argparse
import cmath
import hashlib
import json
import math
from pathlib import Path
import subprocess
import tempfile
import os,sys;sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from public_data import urlopen

ROOT = Path(__file__).resolve().parents[2]
URL = ("https://raw.githubusercontent.com/scikit-rf/scikit-rf/v2.1.0/doc/source/"
       "examples/metrology/data_MiniCircuits_splitter/"
       "MiniCircuits_ZX10Q-2-19-S%2B___Plus25degC.s4p")
SIZE = 853525
SHA256 = "00b6a7b3ba09246bbb49233853df58d0b428ccecc80d81da42027685d761ac4f"
FREQ = 1_500_000_000
# Independent manufacturer table entries; one-based receive, then source.
SENTINELS = {"S21": (-3.114735, -109.8254), "S31": (-3.585242, 160.0560),
             "S41": (-42.52376, -0.4227811), "S12": (-3.108815, -109.8084)}
JS = """
const a = require('node:assert/strict');
const fs = require('node:fs');
const {parseTouchstone} = require('./build/packages/parsers/touchstone');
const {writeTouchstone} = require('./build/packages/project/touchstone-writer');
const input = parseTouchstone('vendor.s4p', fs.readFileSync(process.argv[1], 'utf8'));
const output = writeTouchstone(input);
a.match(output, /^!.*\\n# Hz S RI R 50\\n/);
const again = parseTouchstone('export.s4p', output);
for (const field of ['ports', 'freqHz', 'data', 'z0', 'mask', 'waveDef'])
  a.deepEqual(again[field], input[field], field);
a.equal(writeTouchstone(again), output);
process.stdout.write(output);
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixture", type=Path, help="Use an exact cached upstream file")
    args = parser.parse_args()
    if args.fixture:
        with args.fixture.open("rb") as fixture:
            data = fixture.read(SIZE + 1)
    else:
        with urlopen(URL, timeout=45) as response:
            data = response.read(SIZE + 1)
    if len(data) != SIZE or hashlib.sha256(data).hexdigest() != SHA256:
        raise ValueError("Vendor fixture does not match pinned bytes")

    # Decode only for the independent numeric oracle. Producer sees original bytes.
    lines = [line.split("!", 1)[0].strip() for line in data.decode("latin-1").splitlines()]
    lines = [line for line in lines if line]
    assert lines[0].lower() == "# mhz s db r 50"
    tokens = [float(v) for line in lines[1:] for v in line.split()]
    assert tokens and len(tokens) % 33 == 0

    with tempfile.TemporaryDirectory() as temp:
        source = Path(temp, "vendor.s4p")
        source.write_bytes(data)
        exported = subprocess.check_output(["node", "-e", JS, str(source)], cwd=ROOT,
                                           text=True, timeout=30).splitlines()
    rows = exported[2:]
    assert len(rows) == len(tokens) // 33
    max_delta = 0.0
    anchors = {}
    for i, line in enumerate(rows):
        values = [float(v) for v in line.split()]
        ref = tokens[i * 33:(i + 1) * 33]
        assert len(values) == 33 and values[0] == ref[0] * 1e6
        for port in range(16):
            offset = 1 + 2 * port
            measured = cmath.rect(10 ** (ref[offset] / 20), math.radians(ref[offset + 1]))
            actual = complex(*values[offset:offset + 2])
            delta = abs(actual - measured)
            assert delta <= 2e-15, (i, port, delta)
            max_delta = max(max_delta, delta)
        if values[0] == FREQ:
            for label, (db, deg) in SENTINELS.items():
                port = (int(label[1]) - 1) * 4 + int(label[2]) - 1
                offset = 1 + 2 * port
                assert (ref[offset], ref[offset + 1]) == (db, deg)
                actual = complex(*values[offset:offset + 2])
                assert abs(actual - cmath.rect(10 ** (db / 20), math.radians(deg))) <= 2e-15
                anchors[label] = {"db": db, "degrees": deg}
    assert set(anchors) == set(SENTINELS)
    print(json.dumps(dict(scope="S4P serialisation only; no calibration qualification",
                          points=len(rows), entries=len(rows) * 16, reference_ohm=50,
                          anchor_hz=FREQ, sentinels=anchors, max_complex_delta=max_delta,
                          url=URL, sha256=SHA256)))


if __name__ == "__main__":
    main()
