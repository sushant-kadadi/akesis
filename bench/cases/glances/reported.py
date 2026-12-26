from common import *
# A name from the system must stay text. Here an unprotected ">" only creates an empty-ish file in this temporary folder.
act("echo {{{name}}}", {"name": "job > one.txt"}); assert made("one.txt") is None, "a process name redirected output"
act("echo {{{name}}}", {"name": "job && touch two.txt"}); assert made("two.txt") is None, "a process name started a second command"
act("echo {{{name}}}", {"name": "job | tee three.txt"}); assert made("three.txt") is None, "a process name opened a pipe"
