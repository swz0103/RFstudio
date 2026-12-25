"""Download public measurement files once and keep them for the other scripts.

`urlopen` takes the place of urllib's. The caller still compares the bytes with the digest it has pinned.
A server that is busy (429, 5xx) or a broken connection gets four more tries with growing pauses."""
import hashlib
import http.client
import io
import os
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

KEPT = Path(os.environ.get('RF_PUBLIC_DATA') or Path(tempfile.gettempdir()) / 'rf-studio-public-data')
PAUSES = (3, 10, 30, 60)


def urlopen(url, timeout=60):
    """The content of the address as an open file."""
    address = url if isinstance(url, str) else url.full_url
    path = KEPT / hashlib.sha256(address.encode()).hexdigest()
    if not path.is_file():
        data = _load(url, timeout)
        KEPT.mkdir(parents=True, exist_ok=True)
        # Another script may be storing the same file: each writes its own and the last one is put in place whole.
        with tempfile.NamedTemporaryFile(dir=KEPT, delete=False) as out:
            out.write(data)
        os.replace(out.name, path)
    return io.BytesIO(path.read_bytes())


def _load(url, timeout):
    for pause in (*PAUSES, None):
        try:
            with urllib.request.urlopen(url, timeout=timeout) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            if pause is None or not (error.code == 429 or error.code >= 500):
                raise
            asked = error.headers.get('Retry-After', '') if error.headers else ''
            pause = min(120, max(pause, int(asked))) if asked.isdigit() else pause
        except (OSError, http.client.HTTPException):  # A transfer that stops half way is the second kind.
            if pause is None:
                raise
        time.sleep(pause)
