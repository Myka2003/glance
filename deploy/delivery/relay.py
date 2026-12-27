"""Unprivileged forced command. The socket name is fixed by a root-owned authorized_keys."""
import os
import socket
import sys

role = sys.argv[1]
if os.environ.get("SSH_ORIGINAL_COMMAND") != "release-v1" or role not in ("web", "query"):
    sys.exit(2)
with socket.socket(socket.AF_UNIX) as channel:
    channel.settimeout(1250)
    channel.connect("/run/glance-ship-" + role + ".sock")
    while chunk := sys.stdin.buffer.read1(65536):
        channel.sendall(chunk)
    channel.shutdown(socket.SHUT_WR)
    with channel.makefile("rb") as response:
        for line in response:
            sys.stdout.buffer.write(line)
            sys.stdout.buffer.flush()
