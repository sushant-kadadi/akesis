# Runs the project's own sample site and asks for pages as different kinds of staff.
import os, runpy, sys
def go(which):
    import cms
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); os.environ["AK_CHECK"] = which
    root = os.path.dirname(os.path.dirname(cms.__file__)); sys.path.insert(0, root)
    sys.argv = ["manage.py", "test", f"site_checks.{which}", "--noinput"]; runpy.run_path(os.path.join(root, "manage.py"), run_name="__main__")
