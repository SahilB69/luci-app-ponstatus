#!/usr/bin/env python3
"""Mock ZTE F670L Telnet service for testing the ponstatus backend.

Usage:
  mock_ont.py MODE PORT CONNFILE

Modes: ok | badauth | nologin | nopass | passonly | silent | dark | cold | badoutput | negvolt
"""
import socketserver
import sys
import time

MODE, PORT, CONNFILE = sys.argv[1], int(sys.argv[2]), sys.argv[3]
IAC = b"\xff\xfd\x18\xff\xfd\x1f\xff\xfb\x01\xff\xfb\x03"

PARAM_TEMPLATE = (
    b" optical running parameters:\r\n\r\n"
    b" optical temp=%s\r\n\r\n"
    b" optical SupplyVoltage=%s\r\n\r\n"
    b" optical TXBiasCurrent=%s\r\n\r\n"
    b" optical TXPower=%s\r\n\r\n"
    b" optical RXPower=%s\r\n\r\n"
    b" optical VideoRXPower=0\r\n\r\n"
    b" optical RFTXPower=0\r\n"
    b"Close optical_dev success!\r\n"
)


def build_output():
    if MODE == "dark":
        return PARAM_TEMPLATE % (b"11477", b"32136", b"7400", b"17553", b"0")
    if MODE == "cold":
        return PARAM_TEMPLATE % (b"65280", b"32136", b"7400", b"0", b"19")
    if MODE == "badoutput":
        return PARAM_TEMPLATE % (b"NaN", b"32136", b"7400", b"17553", b"19")
    if MODE == "negvolt":
        return PARAM_TEMPLATE % (b"11477", b"-10", b"7400", b"17553", b"19")
    return PARAM_TEMPLATE % (b"11477", b"32136", b"7400", b"17553", b"19")


class Handler(socketserver.StreamRequestHandler):
    def handle(self):
        with open(CONNFILE, "a", encoding="utf-8") as f:
            f.write("x\n")
        w = self.wfile.write
        try:
            if MODE == "silent":
                time.sleep(30)
                return

            if MODE == "passonly":
                w(IAC + b"\r\nPassword:")
                while True:
                    pw = self.rfile.readline().strip()
                    if pw == b"secret":
                        break
                    w(b"\r\nLogin incorrect\r\nPassword:")
            elif MODE != "nologin":
                w(IAC + b"\r\nF670L\r\n\r\nLogin:")
                while True:
                    if not self.rfile.readline().strip():
                        return
                    if MODE == "nopass":
                        break
                    w(b"Password:")
                    pw = self.rfile.readline().strip()
                    if MODE != "badauth" and pw == b"secret":
                        break
                    w(b"\r\nLogin incorrect\r\n\r\nLogin:")

            w(b"\r\n/ # ")
            while True:
                line = self.rfile.readline()
                if not line:
                    return
                cmd = line.strip()
                if cmd == b"exit":
                    return
                w(cmd + b"\r\n")
                if cmd == b"opticaltst -getpara":
                    w(build_output())
                w(b"/ # ")
        except (BrokenPipeError, ConnectionResetError):
            return


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    Server(("127.0.0.1", PORT), Handler).serve_forever()
