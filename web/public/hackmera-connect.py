#!/usr/bin/env python3
"""Hackmera Connect for Linux. Run as your desktop user. No installation."""
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import stat
import struct
import sys
import threading
import time
import webbrowser
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

SITE = 'https://charmera.jakub.computer'
MODULES = {
    'v008': '3f172d64dc226db7dc8967cd0276f0c2caf524d03170f47e45722379bf804d60',
    'v012': 'c1a630e442bc5a8d5e3724894c830a5433692f5027c9b1290e6be5c198892bf8',
}
ROOT = re.compile(r'HACK\.BIN|HACKMERA\.DAT|HMST[01]\.DAT|HACKLOG\.TXT|HMVOL\.TXT|HMXFER\.DAT|JH_[A-Z0-9_.-]*', re.I | re.ASCII)
MEDIA = re.compile(r'DCIM/PICT[0-9]{4}\.JPE?G|(?:DCIM|VIDEO)/[A-Z0-9_-]+\.(?:MOV|MP4|AVI)|RAW/PICT[0-9]{4}\.(?:DNG|R10|RF16|RAW|BIN)|HMETA/PICT[0-9]{4}\.HMR', re.I | re.ASCII)
MAX_BYTES = 30_000_000


class Check(Exception):
    pass


def require(ok, message='Invalid request.'):
    if not ok:
        raise Check(message)


def devices():
    # Only a whole, mounted FAT volume directly below the Charmera USB device.
    for line in Path('/proc/self/mountinfo').read_text().splitlines():
        left, right = line.split(' - ', 1)
        mid, _, dev, root, path, *_ = left.split()
        if root != '/' or not right.startswith('vfat '):
            continue
        try:
            part = Path('/sys/dev/block', dev).resolve(strict=True)
            disk = part.parent if (part / 'partition').exists() else part
            usb = next(p for p in disk.parents if (p / 'idVendor').exists())
            if ((usb / 'idVendor').read_text().strip(), (usb / 'idProduct').read_text().strip()) != ('1b3f', '8301'):
                continue
            model = (disk / 'device/model').read_text().strip()
            path = re.sub(r'\\([0-7]{3})', lambda m: chr(int(m[1], 8)), path)
            # Mount IDs may be recycled before the next browser poll. Include
            # the USB connection number so a quick replug also expires access.
            yield mid + '-' + (usb / 'devnum').read_text().strip(), path, model
        except (OSError, StopIteration):
            continue


def mount_id(fd):
    return re.search(r'^mnt_id:\s+(\d+)$', Path(f'/proc/self/fdinfo/{fd}').read_text(), re.M)[1]


@contextmanager
def directory(path, parent=None):
    fd = os.open(path, os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)
    try:
        if parent is not None:
            require(mount_id(fd) == mount_id(parent))
        yield fd
    finally:
        os.close(fd)


def read(fd, name, limit):
    with os.fdopen(os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd), 'rb') as f:
        require(stat.S_ISREG(os.fstat(f.fileno()).st_mode) and mount_id(f.fileno()) == mount_id(fd))
        return f.read(limit)


def entries(fd):
    for folder in ('', 'DCIM', 'RAW', 'HMETA', 'VIDEO'):
        try:
            with directory(folder or '.', fd) as base, os.scandir(base) as items:
                for f in items:
                    name = folder + '/' + f.name if folder else f.name
                    if (MEDIA if folder else ROOT).fullmatch(name) and f.is_file(follow_symlinks=False):
                        st = f.stat(follow_symlinks=False)
                        yield [name, st.st_size, int(st.st_mtime * 1000)]
        except FileNotFoundError:
            if folder == 'DCIM':
                raise Check('Open the camera drive in Files and check for the DCIM folder.')


def version(fd, model):
    # A card can travel between cameras. Match the running module, log and settings.
    usb = re.fullmatch(r'Hackmera (v008|v012) B([0-3-])', model)
    snapshot = hashlib.sha256()
    data = {}
    for name, size in [('HACKLOG.TXT', 4096), ('HACKMERA.DAT', 9504), ('HMST0.DAT', 28), ('HMST1.DAT', 28), ('HACK.BIN', 65536)]:
        try:
            data[name] = read(fd, name, size + 1)
        except FileNotFoundError:
            data[name] = b''
        snapshot.update(hashlib.sha256(data[name]).digest())
    log = data['HACKLOG.TXT'].decode('ascii', 'replace')
    target = usb[1] if usb else None
    ready = bool(target and re.match(r'^Hackmera [\w.-]+ ' + target + ' at ', log)
                 and re.search(r'\bReady\. Films \d+\.', log) and len(data['HACK.BIN']) == 65536
                 and valid_config(data['HACKMERA.DAT'], target)
                 and not any(n.upper().startswith('JH_') or n.upper() == 'HMXFER.DAT' for n in os.listdir(fd)))
    return dict(target=target, bars=int(usb[2]) if usb and usb[2].isdigit() else None,
                writable=ready, revision=snapshot.hexdigest())


def valid_config(b, target):
    if (b[:4], len(b)) not in ((b'HMF1', 8864), (b'HMF2', 9504)):
        return False
    h = 2166136261
    for v in b[8:]:
        h = ((h ^ v) * 16777619) & 0xffffffff
    return (h == int.from_bytes(b[4:8], 'little') and b[19] == int(target[1:])
            and b[8] <= 16 and b[9] <= 2 and b[10] <= 2 and b[11] <= 1 and b[12] <= 1
            and b[14] & 1 and b[16] <= 1 and b[17] <= 1 and b[20] <= 1
            and (target == 'v008' or not (b[12] or b[17]))
            and all(b[35 + i*552] >= 128 and b[55 + i*552] == 0 and 1 <= b[67 + i*552] <= 4 for i in range(b[8])))


def sync(fd, model, packet):
    info = version(fd, model)
    require(info['writable'] and packet['revision'] == info['revision'] and packet['target'] == info['target'],
            'The camera changed or is read-only. Reconnect and review the settings.')
    target = info['target']
    files = packet['files']
    require(isinstance(files, dict) and 'HACKMERA.DAT' in files and set(files) <= {'HACKMERA.DAT', 'HACK.BIN', 'HMINTRO.DAT'})
    data = {n: base64.b64decode(value, validate=True) for n, value in files.items()}
    require(valid_config(data['HACKMERA.DAT'], target), 'Invalid camera settings.')
    if 'HACK.BIN' in data:
        require(hashlib.sha256(data['HACK.BIN']).hexdigest() == MODULES[target],
                'Camera module mismatch. Download the latest Hackmera Connect and reopen it.')
    if 'HMINTRO.DAT' in data:
        intro = data['HMINTRO.DAT']
        count = int.from_bytes(intro[4:8], 'little')
        require(2 <= count <= 8 and intro[:12] == struct.pack('<4sII', b'HMA1', count, 12) and len(intro) == 12+25600*count)
    # Stage and check all bytes first. Publish settings last. Never touch photos
    # or the factory updater, even if a different website submits a file name.
    pending = {}
    try:
        for name in ('HACK.BIN', 'HMINTRO.DAT', 'HACKMERA.DAT'):
            if name not in data:
                continue
            b = data[name]
            try:
                if read(fd, name, len(b)+1) == b:
                    continue
            except FileNotFoundError:
                pass
            temp = 'HM' + secrets.token_hex(3).upper() + '.TMP'
            with os.fdopen(os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600, dir_fd=fd), 'wb') as f:
                pending[name] = temp
                f.write(b)
                f.flush()
                os.fsync(f.fileno())
            require(read(fd, temp, len(b)+1) == b, 'The temporary copy did not verify.')
        require(version(fd, model) == info, 'The card changed before sync. Refresh the card.')
        for name in list(pending):
            os.replace(pending[name], name, src_dir_fd=fd, dst_dir_fd=fd)
            del pending[name]
            os.fsync(fd)
            require(read(fd, name, len(data[name])+1) == data[name], 'Read-back failed. Check the card before restarting.')
    finally:
        for temp in pending.values():
            os.unlink(temp, dir_fd=fd)
    return {name: hashlib.sha256(b).hexdigest() for name, b in data.items()}


class Request(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass  # Keep photo names and session details out of logs.

    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def serve(self):
        s = self.server
        if self.headers.get('Host') != f'127.0.0.1:{s.server_port}' or self.headers.get('Origin') != s.site:
            self.send_error(403)
            return
        try:
            if self.command == 'OPTIONS':
                self.reply(204, b'')
                return
            require(hmac.compare_digest(self.headers.get('X-Hackmera', ''), s.token), 'Start Hackmera Connect again.')
            s.active = time.monotonic()
            packet = None
            if self.command == 'POST':
                size = int(self.headers.get('Content-Length', 0))
                require(self.path == '/sync' and 0 < size <= 380000 and self.headers.get_content_type() == 'application/json')
                packet = json.loads(self.rfile.read(size))
            with s.lock:
                result = self.handle_camera(packet)
            self.reply(200, result)
        except Check as e:
            self.reply(409, {'error': str(e)})
        except (TypeError, ValueError, KeyError, AttributeError, RecursionError):
            self.reply(400, {'error': 'Invalid Hackmera request.'})
        except OSError:
            self.reply(409, {'error': 'Camera drive unavailable. Check the USB cable, free space and write access.'})

    def handle_camera(self, packet):
        mounts = list(self.server.scan())
        require(len(mounts) <= 1, 'Connect only one Charmera at a time.')
        mid, path, model = mounts[0] if mounts else (None, '', '')
        if self.path == '/status':
            return {'id': mid}
        require(mid and self.headers.get('X-Card') == mid, 'Camera disconnected. Reconnect and check the drive.')
        with directory(path) as fd:
            require(mount_id(fd) == mid.split('-')[0], 'The mounted card changed.')
            if self.command == 'POST':
                return sync(fd, model, packet)
            if self.path == '/files':
                st = os.fstatvfs(fd)
                return dict(version(fd, model), files=list(entries(fd)),
                            volume=dict(capacity=st.f_blocks*st.f_frsize, free=st.f_bavail*st.f_frsize, cluster=st.f_frsize))
            url = urlsplit(self.path)
            require(url.path.startswith('/read/') and url.query.isdigit())
            name, size = url.path[6:], int(url.query)
            require(0 < size <= MAX_BYTES)
            if ROOT.fullmatch(name):
                require(name.upper() in {'HACKLOG.TXT', 'HACKMERA.DAT', 'HMST0.DAT', 'HMST1.DAT', 'HMVOL.TXT'} and size <= 9505)
                return read(fd, name, size)
            require(MEDIA.fullmatch(name) and not name.upper().endswith(('.AVI', '.MOV', '.MP4')))
            folder, file = name.split('/')
            with directory(folder, fd) as child:
                return read(child, file, size)

    def reply(self, status, result):
        binary = isinstance(result, bytes)
        body = result if binary else json.dumps(result, separators=(',', ':')).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/octet-stream' if binary else 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Access-Control-Allow-Origin', self.server.site)
        self.send_header('Access-Control-Allow-Headers', 'X-Hackmera, X-Card, Content-Type')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Private-Network', 'true')
        self.send_header('Access-Control-Max-Age', '300')
        self.end_headers()
        self.wfile.write(body)

    do_GET = do_POST = do_OPTIONS = serve


def create_server():
    server = ThreadingHTTPServer(('127.0.0.1', 0), Request)
    server.token = secrets.token_urlsafe(32)
    server.site = SITE
    server.lock = threading.Lock()
    server.scan = devices
    server.timeout = 1
    server.active = time.monotonic()
    return server


if __name__ == '__main__':
    if not sys.platform.startswith('linux') or os.geteuid() == 0:
        sys.exit('Run Hackmera Connect on Linux as your normal desktop user.')
    with create_server() as server:
        url = f'{SITE}/#connect={server.server_port}.{server.token}'
        print('Hackmera Connect is running on this computer. Press Ctrl+C to stop.')
        print('If the app did not open, paste this private session link into your browser. Do not share it.\n' + url)
        webbrowser.open(url)
        try:
            while time.monotonic() - server.active < 900:
                server.handle_request()
        except KeyboardInterrupt:
            pass
