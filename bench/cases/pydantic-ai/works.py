from common import *
for host in ("93.184.216.34", "[2606:2800:220:1:248:1893:25c8:1946]", "8.8.8.8", "[2001:4860:4860::8888]"): assert allowed(host) and allowed(host, True), host
for host in ("127.0.0.1", "10.1.2.3", "192.168.1.9", "[::1]", "[fd12:3456::1]"): assert not allowed(host), host; assert allowed(host, True), host
for host in ("169.254.169.254", "[fd00:ec2::254]", "[::ffff:169.254.169.254]"): assert not allowed(host, True), host
