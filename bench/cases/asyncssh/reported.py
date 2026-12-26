from common import *
trust(os.path.join(tmp, "elsewhere", "k"))
assert not login("../elsewhere/k"), "a name with ../ chose a key file outside the folder"
assert not login("x/../../elsewhere/k")
