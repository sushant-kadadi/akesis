import os, sys, tempfile, time
sys.argv = ["glances"]
from glances.actions import GlancesActions
class Args: time = 0
tmp = tempfile.mkdtemp(); os.chdir(tmp)
def act(command, stats):
    a = GlancesActions(Args()); time.sleep(0.05); assert a.run("cpu", "CRITICAL", [command], False, mustache_dict=stats), "the action didn't run"
def made(name): return open(name).read() if os.path.exists(name) else None
