# -*- coding: utf-8 -*-
"""把周报看板的最新数据推到公网（GitHub Pages）。

背景：本机每天会自动重算 _public\ 下的数据并 git commit，但没有自动 push，
公网看板就停在旧版本；工作台的「安全数据周报」是整页内嵌公网看板，所以必须有人推。
这个脚本只做 add/commit/push，不改任何数据逻辑，也不碰抓数链路。

没有变更时静默退出；失败只写日志，不弹窗。
"""
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LOG = ROOT / "_auto_sync.log"


def run(*args):
    return subprocess.run(args, cwd=ROOT, capture_output=True, text=True,
                          encoding="utf-8", errors="replace")


def log(text):
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    with LOG.open("a", encoding="utf-8") as fh:
        fh.write("[%s] %s\n" % (stamp, text))


def main():
    changed = run("git", "status", "--porcelain").stdout.strip()
    if not changed:
        return 0
    run("git", "add", "-A")
    commit = run("git", "-c", "user.name=niuda2026",
                 "-c", "user.email=niuda2026@users.noreply.github.com",
                 "commit", "-m", "数据同步 %s" % datetime.now().strftime("%Y-%m-%d %H:%M:%S"))
    if commit.returncode:
        log("commit 失败：%s" % (commit.stderr or commit.stdout).strip()[:400])
        return 1
    push = run("git", "push", "origin", "main")
    if push.returncode:
        log("push 失败：%s" % (push.stderr or push.stdout).strip()[:400])
        return 1
    log("已同步公网：%s 个文件" % len(changed.splitlines()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
