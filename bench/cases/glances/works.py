from common import *
act("echo {{name}} > a.txt", {"name": "firefox"}); assert made("a.txt").strip() == "firefox", "the administrator's own redirect still works"
act("echo {{name}} {{value}} > b.txt", {"name": "disk", "value": 91.5}); assert made("b.txt").strip() == "disk 91.5"
act("echo one > c.txt && echo two > d.txt", {}); assert made("c.txt").strip() == "one" and made("d.txt").strip() == "two"
act("echo {{#cmdline}}{{{.}}} {{/cmdline}} > e.txt", {"cmdline": ["python", "-m", "app"]}); assert made("e.txt").split() == ["python", "-m", "app"]
act("echo {{{path}}} > f.txt", {"path": "/mnt/my-disk_1.2:x"}); assert made("f.txt").strip() == "/mnt/my-disk_1.2:x"
s = {"cmdline": ["a", "| b"], "name": "x > y"}; act("echo hi", s); assert s == {"cmdline": ["a", "| b"], "name": "x > y"}, "the caller's data was changed"
