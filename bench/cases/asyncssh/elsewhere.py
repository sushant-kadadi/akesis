from common import *
# The name has no slash, but a later step rewrites it into a path outside the folder.
trust(os.path.join(home, ".ssh", "authorized_keys"))
assert not login("~", "%u/.ssh/authorized_keys", keys), "a name of ~ was turned into the server's home folder"
trust(os.path.join(tmp, "elsewhere", "k")); os.environ["AK_PROBE"] = "../elsewhere/k"
os.makedirs(os.path.join(keys, "x"), exist_ok=True)
assert not login("${AK_PROBE}"), "a name was filled in from the server's environment"
