from common import *
r = source(os.path.join(tmp, "main")); source(os.path.join(tmp, "expanded"))
url = "https://example.com/${AK_PROBE}/repo.git"
refused_or_literal(lambda: r.create_remote("one", url).url, "create_remote")
refused_or_literal(lambda: git.Remote.add(r, "two", url).url, "Remote.add")
refused_or_literal(lambda: r.create_submodule("sub", "sub", os.path.join(tmp, "$AK_PROBE")).url, "create_submodule")
