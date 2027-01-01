"""Raw 40 GHz coaxial measurements with traceable standards (Hatab et al., the files of SRM), at a fixed revision.

Each piece was swept many times; the switch terms were measured with the thru. The definitions are those of the manufacturer."""
import hashlib
import io
import os
import sys
import tempfile
import urllib.parse
import zipfile
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import skrf as rf
from public_data import urlopen
from skrf.io import read_zipped_touchstones

REV = '0141813e80e4376f3129e9cd9efb169f536cc944'
BASE = f'https://raw.githubusercontent.com/ZiadHatab/srm-calibration/{REV}/Coaxial_40ghz_measurements/'
RAW = {
    'thru': 'b7691347f1df68fd1fc3f5237aadba4b9c2e1e78',
    'short_p1': '981755b9d8fe1541c2645bb0658e4d4aef9f6b90', 'short_p2': '11ccc1a2c14177d87531a70713a2b064658d1a1d',
    'open_p1': 'dfc5aea9e9052a22549d46c41cd3d92c38826e2f', 'open_p2': '1d5a2a8b27306bcc80af300ef08f8c37f7892645',
    'match_p1': 'e618063eb83745025613df23e21b1eddb0ec2b2d', 'match_p2': 'ae05b1d7a93664b841f178bcde009b37ee94b074',
    'mismatch_p1': '3dee703f38966960385e354c9a9b8a61d6641d3a', 'mismatch_p2': 'd2775c4dc44c083ba61322df15bc6f011738aaa3',
    'offsetshort_p1': '5344a0166585ecd93e5983b0200c825384284b06',
    'offsetshort_p2': '46fd1d25e5de8d0ca99e5486aa9e6d42de4fb6c1',
}
DEFINED = {
    'thru': ('Thru(ff)_101504.s2p', '643eeea65e8b2ba4d8a51e85402ece7d0ef5fff6'),
    'short': ('short(f)_101180.s1p', 'a94ed915f2fe98e5546f951f63b71252b28ee3de'),
    'open': ('open(f)_101165.s1p', 'df0b62dd407c24cf167f39791b75c488bcdc56dd'),
    'match': ('match(f)_101170.s1p', '27dd4b4bec611629c2fcf46490fef436565ec41b'),
    'mismatch': ('MISMATCH_FEMALE_ZVZ429_1319.1360.00_101170.s1p', '52d0f63d5c90bdfe0f61294d3c6b7137c8f940f0'),
    'offsetshort': ('OFFSET_SHORT_FEMALE_ZVZ429_1319.1347.00_101183.s1p', '0620702ec0781114fd76e33ac77473a90b9b5970'),
}


def fetch(name, blob):
    with urlopen(BASE + urllib.parse.quote(name), timeout=60) as response:
        data = response.read(8 * 1024 * 1024 + 1)
    assert hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest() == blob, name
    return data


def archive(name):
    """The repeated sweeps of one piece, and the switch terms taken with them."""
    with zipfile.ZipFile(io.BytesIO(fetch(name + '.zip', RAW[name]))) as z:
        assert sum(i.file_size for i in z.infolist()) <= 64 * 1024 * 1024
        found = sorted(read_zipped_touchstones(z).items())
    return [n for k, n in found if name + '_S_param' in k], [n for k, n in found if name + '_switch' in k]


def definitions():
    """What the pieces are, by name."""
    with tempfile.TemporaryDirectory() as tmp:
        defined = {}
        for key, (name, blob) in DEFINED.items():
            path = Path(tmp) / (key + name[-4:])
            path.write_bytes(fetch(name, blob))
            defined[key] = rf.Network(str(path))
    return defined
