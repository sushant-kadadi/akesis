from common import *
source(os.path.join(tmp, "expanded"))
refused_or_literal(lambda: git.Repo.clone_from(os.path.join(tmp, "$AK_PROBE"), os.path.join(tmp, "a")).remotes.origin.url, "clone_from $X")
refused_or_literal(lambda: git.Repo.clone_from(os.path.join(tmp, "${AK_PROBE}"), os.path.join(tmp, "b")).remotes.origin.url, "clone_from ${X}")
assert not os.path.exists(os.path.join(tmp, "a", "f")), "it cloned the expanded address"
