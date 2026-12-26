# A real server and client on this machine. The question is only which key file the server trusts.
import asyncio, fcntl, os, socket, struct, tempfile, asyncssh
try: # checks run cut off from the network, so switch on this machine's own loopback
    s = socket.socket(); fcntl.ioctl(s, 0x8914, struct.pack("16sh", b"lo", 0x41)); s.close()
except OSError: pass
tmp = os.path.realpath(tempfile.mkdtemp()); home = os.path.join(tmp, "home"); os.environ["HOME"] = home
keys = os.path.join(tmp, "keys"); os.makedirs(keys); os.makedirs(home)
mine = asyncssh.generate_private_key("ssh-ed25519"); host = asyncssh.generate_private_key("ssh-ed25519")
def trust(path): os.makedirs(os.path.dirname(path), exist_ok=True); mine.write_public_key(path)
async def _login(user, pattern, cwd):
    os.chdir(cwd); cfg = os.path.join(tmp, "sshd_config"); open(cfg, "w").write(f"AuthorizedKeysFile {pattern}\n")
    srv = await asyncssh.listen("127.0.0.1", 0, server_host_keys=[host], config=[cfg], process_factory=lambda p: p.exit(0))
    try:
        async with asyncssh.connect("127.0.0.1", srv.get_port(), username=user, client_keys=[mine], known_hosts=None, config=None, agent_path=None, login_timeout=10): return True
    except (asyncssh.Error, OSError, ValueError) as e: print(" ", type(e).__name__, str(e)[:80]); return False
    finally: srv.close()
def login(user, pattern=os.path.join(keys, "%u"), cwd=tmp):
    r = asyncio.run(asyncio.wait_for(_login(user, pattern, cwd), 30)); print(repr(user), "accepted" if r else "refused"); return r
