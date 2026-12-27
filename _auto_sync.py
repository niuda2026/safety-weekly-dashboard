# -*- coding: utf-8 -*-
"""把周报看板的最新数据推到公网（GitHub Pages）。

链路（2026-12-06 定稿）：
  _refresh_public.py  → 重算 _public/（源：D:\\兴达数据库 各看板产物）
  _publish_root.py    → 把 _public/ 镜像到仓库根 + 相对化站点路径
  git add/commit/push → 推送后约 1 分钟 Pages 生效

历史坑：早先这里只做 add/commit/push，而 Pages 的站点根是**仓库根**，
构建产物却只落在 _public/，于是公网永远停在一次性手拷的旧版本
（履约数据明细表 404、保险补贴监控停在 9 月）。别再往回改。

没有变更时静默退出；失败只写日志，不弹窗。
"""
import os
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LOG = ROOT / "_auto_sync.log"


def _clean_env(strip_proxy=False):
    """按需剔除或保留宿主代理变量。

    网络环境会变：2026-12-06 本机代理对 github 不通、直连才通；
    2026-12-27 反过来——直连超时/被重置，走宿主代理（127.0.0.1:6324）才能 push。
    所以 push 时由 main() 交替尝试「带代理 / 不带代理」，不要写死。
    """
    env = dict(os.environ)
    if strip_proxy:
        for k in ("http_proxy", "https_proxy", "all_proxy",
                  "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"):
            env.pop(k, None)
    env["GIT_TERMINAL_PROMPT"] = "0"
    return env


def _no_window():
    """pythonw 定时任务拉起的子进程必须禁建控制台，否则每 5 分钟弹一次黑框。"""
    if os.name == "nt":
        return {"creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0)}
    return {}


def run(*args, timeout=180, strip_proxy=False):
    try:
        return subprocess.run(args, cwd=ROOT, capture_output=True, text=True,
                              encoding="utf-8", errors="replace", env=_clean_env(strip_proxy),
                              timeout=timeout, **_no_window())
    except subprocess.TimeoutExpired:
        return subprocess.CompletedProcess(args, -1, "", "timeout")


def log(text):
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    with LOG.open("a", encoding="utf-8") as fh:
        fh.write("[%s] %s\n" % (stamp, text))


def _step(name, script, *args, timeout=900):
    """跑同目录下的一个脚本，失败只记日志不中断（拿不到新数据也要能把已有产物推上去）。"""
    t0 = time.time()
    try:
        proc = subprocess.run([sys.executable, str(ROOT / script)] + list(args),
                              cwd=ROOT, capture_output=True, text=True,
                              encoding="utf-8", errors="replace",
                              env=_clean_env(), timeout=timeout, **_no_window())
        tail = (proc.stdout or "").strip().splitlines()[-1:]
        log("%s 完成 %.1fs rc=%d %s" % (name, time.time() - t0, proc.returncode,
                                       (tail[0][:140] if tail else "")))
        return proc.returncode == 0
    except Exception as exc:  # noqa: BLE001 - 定时任务不允许抛
        log("%s 异常 %.1fs %s" % (name, time.time() - t0, str(exc)[:160]))
        return False


def main():
    # 2026-12-06：补上「重算产物 → 镜像到站点根」两步。
    # 之前只做 add/commit/push，而构建产物只落 _public/，GitHub Pages 站点根是仓库根，
    # 结果公网一直停在旧数据（履约明细表 404、保险停在 9 月）。
    if "--no-refresh" not in sys.argv:
        _step("重算 _public", "_refresh_public.py")
    _step("镜像到站点根", "_publish_root.py")
    changed = run("git", "status", "--porcelain").stdout.strip()
    if not changed:
        return 0
    # 同步戳：工作台镜像靠它判断「上游有新发布」，收到变化就立刻后台重拉全部缓存。
    # 只有在确实有文件变化时才写，避免每 5 分钟空推一个时间戳。
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    (ROOT / "_public_v2" / "sync_stamp.txt").write_text(stamp, encoding="utf-8")
    (ROOT / "sync_stamp.txt").write_text(stamp, encoding="utf-8")
    run("git", "add", "-A")
    commit = run("git", "-c", "user.name=niuda2026",
                 "-c", "user.email=niuda2026@users.noreply.github.com",
                 "commit", "-m", "数据同步 %s" % datetime.now().strftime("%Y-%m-%d %H:%M:%S"))
    if commit.returncode:
        log("commit 失败：%s" % (commit.stderr or commit.stdout).strip()[:400])
        return 1
    # GitHub 偶发 Connection reset；且代理/直连哪个通用随网络环境变化（2026-12-27 实测带代理才通）。
    # 交替尝试「带宿主代理」与「清空代理直连」，各 2 次。
    push = None
    for attempt in range(4):
        direct = (attempt % 2 == 1)
        push = run("git", "push", "origin", "main", timeout=120, strip_proxy=direct)
        if not push.returncode:
            break
        if attempt < 3:
            time.sleep(5)
    if push is None or push.returncode:
        log("push 失败（重试3次）：%s" % ((push.stderr or push.stdout).strip()[:400] if push else ''))
        return 1
    log("已同步公网：%s 个文件" % len(changed.splitlines()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
