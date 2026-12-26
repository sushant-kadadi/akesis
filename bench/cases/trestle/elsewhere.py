from common import *
# Text in an included document must not reach into Python. Plain variables there are allowed, so this asks for a type name.
probe = "= {{ ''.__class__.__name__ }} ="
for tag in ('{% md_clean_include "part.md" %}', '{% mdsection_include "part.md" "# Part" %}'):
    page = render(tag + "\n", files={"part.md": f"# Part\n\nvalue {probe}\n"}); assert "= str =" not in page, f"included text was run by {tag}"
