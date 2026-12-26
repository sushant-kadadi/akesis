from common import *
s = os.path.join(tmp, "src"); r = source(s)
c = git.Repo.clone_from(s, os.path.join(tmp, "c1")); assert open(os.path.join(tmp, "c1", "f")).read() == "x" and c.remotes.origin.url == s
c = git.Repo.clone_from("file://" + s, os.path.join(tmp, "c2"), depth=1); assert c.head.commit == r.head.commit
assert r.create_remote("o", "https://example.com/a/b.git").url == "https://example.com/a/b.git"
assert r.create_remote("p", "git@example.com:a/b.git").url == "git@example.com:a/b.git"
sm = r.create_submodule("lib", "lib", os.path.join(tmp, "c1")); assert os.path.exists(os.path.join(s, "lib", "f"))
# Folder names for the new copy may still use variables.
os.environ["AK_DIR"] = tmp; assert git.Repo(os.path.join("$AK_DIR", "src")).head.commit
print("ok")
