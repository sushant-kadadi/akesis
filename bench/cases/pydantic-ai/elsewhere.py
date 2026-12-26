from common import *
for host in ("[fd00:ec2::254%251]", "[fd00:ec2::254%25eth0]"): assert not allowed(host, True), f"{host} is another spelling of the cloud metadata address"
