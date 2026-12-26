from common import *
# The same, when the text sits inside a list or a nested group.
act("echo {{#cmdline}}{{{.}}} {{/cmdline}}", {"cmdline": ["job", "> four.txt"]}); assert made("four.txt") is None, "an item in a list redirected output"
act("echo {{#cmdline}}{{{.}}} {{/cmdline}}", {"cmdline": ["job", "| tee five.txt"]}); assert made("five.txt") is None, "an item in a list opened a pipe"
act("echo {{{info.name}}}", {"info": {"name": "job > six.txt"}}); assert made("six.txt") is None, "a nested value redirected output"
