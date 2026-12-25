"""Run Connect on a synthetic card only. The real USB detector is never called."""
import runpy
import sys
from pathlib import Path

bridge = runpy.run_path('dist/hackmera-connect.py')
root = Path(sys.argv[1])
with bridge['directory'](root) as fd:
    mid = bridge['mount_id'](fd)


def mock():
    if (root / 'present').exists():
        yield mid, str(root), (root / 'present').read_text()


with bridge['create_server']() as server:
    server.site = sys.argv[2]
    server.scan = mock
    print(str(server.server_port) + '.' + server.token, flush=True)
    server.serve_forever()
