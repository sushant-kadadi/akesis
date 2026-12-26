from common import *
p = render("Title: {{ lut.title }}\n", "title: Quarterly plan\n"); assert "Title: Quarterly plan" in p
p = render('{% md_clean_include "part.md" %}\n', files={"part.md": "# Part\n\nplain text\n"}); assert "plain text" in p
p = render('{% mdsection_include "part.md" "# Part" heading_level=2 %}\n', files={"part.md": "# Part\n\ninside\n\n# Other\n\noutside\n"}); assert "## Part" in p and "inside" in p and "outside" not in p
p = render("{% for i in lut.rows %}- {{ i }}\n{% endfor %}", "rows: [a, b]\n"); assert "- a" in p and "- b" in p
p = render('Hi {% include "x.jinja" %}\n', files={"x.jinja": "there"}); assert "Hi there" in p
