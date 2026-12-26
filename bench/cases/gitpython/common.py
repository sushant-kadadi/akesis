import os, tempfile, git
os.environ.update(GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@t", GIT_COMMITTER_NAME="t", GIT_COMMITTER_EMAIL="t@t", GIT_ALLOW_PROTOCOL="file", AK_PROBE="expanded")
tmp = tempfile.mkdtemp()
def source(path):
    r = git.Repo.init(path); open(os.path.join(path, "f"), "w").write("x"); r.index.add(["f"]); r.index.commit("one"); return r
def refused_or_literal(make, where):
    """The variable must not be filled in. Refusing the address is fine too."""
    try: url = make()
    except Exception as e: print(where, "refused:", type(e).__name__); return
    print(where, "->", url); assert "expanded" not in str(url), f"{where} filled in the variable"
