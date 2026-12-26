import os, pathlib, subprocess, sys, tempfile
ws = pathlib.Path(tempfile.mkdtemp()); trestle = os.path.join(os.path.dirname(sys.executable), "trestle")
def run(*a): return subprocess.run([trestle, *a], cwd=ws, capture_output=True, text=True)
assert run("init").returncode == 0
def render(template, lut="a: 1\n", files={}):
    """Run the real command. Returns the finished page, or an empty page if the command refused."""
    for n, t in {"in.md.jinja": template, "lut.yaml": lut, **files}.items(): (ws / n).write_text(t)
    out = ws / "out.md"; out.unlink(missing_ok=True)
    r = run("author", "jinja", "-i", "in.md.jinja", "-o", "out.md", "-lut", "lut.yaml", "-elp", "lut")
    page = out.read_text() if out.exists() else ""; print("exit", r.returncode, repr(page[:160]), r.stderr[-160:] if r.returncode else ""); return page
