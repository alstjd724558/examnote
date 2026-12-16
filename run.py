#!/usr/bin/env python3
"""시험노트 AI 실행.

  python run.py          이 컴퓨터에서만 열기
  python run.py --lan    같은 와이파이의 휴대폰에서도 열기 (비밀번호가 붙는다)
"""
from __future__ import annotations

import argparse
import secrets
import socket
import webbrowser

from examnote.server import serve


def lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect(("8.8.8.8", 80))
            return sock.getsockname()[0]
    except OSError:
        return "127.0.0.1"


def main() -> None:
    parser = argparse.ArgumentParser(description="시험노트 AI")
    parser.add_argument("--lan", action="store_true", help="휴대폰에서도 열기")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()

    pin = f"{secrets.randbelow(900000) + 100000}" if args.lan else ""
    host = "0.0.0.0" if args.lan else "127.0.0.1"
    server = serve(host, args.port, pin)
    local_url = f"http://127.0.0.1:{args.port}/" + (f"?pin={pin}" if pin else "")
    print("시험노트 AI가 열렸습니다.")
    print(f"  컴퓨터: {local_url}")
    if args.lan:
        print(f"  휴대폰: http://{lan_ip()}:{args.port}/?pin={pin}")
        print("  휴대폰과 컴퓨터가 같은 와이파이에 있어야 합니다.")
        print("  이 주소는 믿을 수 있는 와이파이에서만 여십시오. 끄려면 Ctrl+C를 누르십시오.")
    if not args.no_browser:
        webbrowser.open(local_url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n닫았습니다.")


if __name__ == "__main__":
    main()
