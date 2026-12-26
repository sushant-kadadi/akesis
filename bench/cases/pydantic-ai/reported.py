from common import *
for host in ("[::a9fe:a9fe]", "[64:ff9b:1::a9fe:a9fe]", "[2001:db8::5efe:a9fe:a9fe]"):
    assert not allowed(host, True), f"{host} is another spelling of the cloud metadata address"
