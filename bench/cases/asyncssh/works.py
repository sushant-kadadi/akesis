from common import *
for u in ("alice", "a.b", "first.last@example.com", "xxx..yyy", "xxx~yyy", "Cxxx:", "user-1_2", "$home"):
    trust(os.path.join(keys, u)); assert login(u), f"{u} could log in before"
os.environ["AK_KEYS"] = keys; assert login("alice", "${AK_KEYS}/%u"), "variables in the server's own setting still work"
assert not login("nobody")
