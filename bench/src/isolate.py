# Runs one command with no network, its own loopback, and the named folders emptied from view.
# usage: unshare -rnm python3 -I isolate.py HIDE1:HIDE2 command...
import ctypes, fcntl, os, socket, struct, sys
libc = ctypes.CDLL(None, use_errno=True)
if libc.mount(None, b"/", None, 0x4000 | 0x40000, None): sys.exit("isolate: couldn't separate the mounts")
for d in filter(None, sys.argv[1].split(":")):
    if libc.mount(b"tmpfs", d.encode(), b"tmpfs", 0, b"size=1m"): sys.exit(f"isolate: couldn't hide {d}")
s = socket.socket(); fcntl.ioctl(s, 0x8914, struct.pack("16sh", b"lo", 0x41)); s.close()
os.execv(sys.argv[2], sys.argv[2:])
