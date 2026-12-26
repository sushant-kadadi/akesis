from common import *
page = render("Title: {{ lut.title }}\n", 'title: "{{ 1200 + 34 }}"\n'); assert "1234" not in page, "text from the data file was run as a template"
page = render("Title: {{ lut.title }}\n", 'title: "{% for i in range(3) %}ha{% endfor %}"\n'); assert "hahaha" not in page
