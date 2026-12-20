# -*- coding: utf-8 -*-
"""_publish_root.py —— 把 _public 产物镜像到仓库根（GitHub Pages 的站点根）。

背景（2026-12-06 定位）：
  GitHub Pages 的站点根 = 仓库根（https://niuda2026.github.io/safety-weekly-dashboard/）。
  但真正的构建产物一直只落在 `_public/` 里，仓库根停留在一次性手拷的旧版本：
    · 根缺 `penalty-board/`  → 履约数据明细表 iframe 404
    · 根 `bi_data/latest.json` 还是 20260927 → 保险补贴监控停在 9 月
    · 根缺 `_libs/`、`four-board/`、`premium_history.json`、`weekly-report.pdf`
  所以刷新了 _public 也看不到新数据：**少一步"镜像到根"**。

本脚本只做两件事，不改任何取数逻辑：
  1) 把 `_public` 里站点必需的条目覆盖到仓库根；
  2) 把产物里的站点绝对路径（`/penalty-board/`、`/_libs/`、`/equity-board/`）
     改成相对路径 —— 项目站点带 `/safety-weekly-dashboard/` 前缀，绝对路径会 404。

用法：
  python _publish_root.py            # 只镜像，打印改动
  python _publish_root.py --push     # 镜像 + git add/commit/push
"""
import os
import re
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PUB = ROOT / "_public_v2"  # 2026-12-20 跟随公网发布目录
LOG = ROOT / "_publish_root.log"

FILES = [
    "index.html",
    "insurance_rate_analysis.html",
    "insurance_subsidy_monitor.html",
    "insurance_subsidy_v2.html",
    "insurance_subsidy_v3.html",
    "latest.json",
    "monthly_summary.js",
    "rate_latest.json",
    "v3_data.js",
    "premium_latest.json",
    "premium_history.json",
    "weekly-report.pdf",
    "cloud_config.js",
    "cloud_integration.js",
]
DIRS = ["_libs", "assets", "bi_data", "data", "equity-board", "four-board", "penalty-board"]

# 站点根前缀不存在，绝对路径必须在落根时降级成相对路径。
# 顺序敏感：更具体的先替换。
REWRITES = {
    "index.html": [
        ('"/_libs/', '"_libs/'),
        ("'/_libs/", "'_libs/"),
        ('"/equity-board/', '"equity-board/'),
        ("'/equity-board/", "'equity-board/"),
        ('"/penalty-board/', '"penalty-board/'),
        ("'/penalty-board/", "'penalty-board/"),
        ('"/data/', '"data/'),
        ("'/data/", "'data/"),
    ],
    "penalty-board/index.html": [
        ('"/_libs/', '"../_libs/'),
        ("'/_libs/", "'../_libs/"),
        ('"/equity-board/', '"../equity-board/'),
        ("'/equity-board/", "'../equity-board/"),
        ('"/penalty-board/', '"'),
        ("'/penalty-board/", "'"),
        ('"/data/', '"../data/'),
        ("'/data/", "'../data/"),
    ],
}

ABS_LEFT = re.compile(r"""["'(]/(?![/*])[A-Za-z0-9_]""")


def clean_env():
    env = dict(os.environ)
    for k in ("http_proxy", "https_proxy", "all_proxy",
              "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"):
        env.pop(k, None)
    env["GIT_TERMINAL_PROMPT"] = "0"
    return env


def log(text):
    line = "[%s] %s" % (datetime.now().strftime("%Y-%m-%d %H:%M:%S"), text)
    print(line, flush=True)
    with LOG.open("a", encoding="utf-8") as fh:
        fh.write(line + "\n")


def _no_window():
    if os.name == "nt":
        return {"creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0)}
    return {}


def run(*args, timeout=180):
    try:
        return subprocess.run(args, cwd=ROOT, capture_output=True, text=True,
                              encoding="utf-8", errors="replace", env=clean_env(),
                              timeout=timeout, **_no_window())
    except subprocess.TimeoutExpired:
        return subprocess.CompletedProcess(args, -1, "", "timeout")


def mirror():
    if not (PUB / "index.html").is_file():
        raise SystemExit("_public/index.html 不存在，先跑 _refresh_public.py")
    # 站点根必须关掉 Jekyll：Jekyll 会跳过一切以 _ 开头的目录，
    # 而共享库正好在 `_libs/`（chart.js / xlsx / html2canvas / echarts）——
    # 2026-12-06 实测公网 /_libs/chart.umd-4.4.7.min.js 直接 404，图表只能靠异步 CDN 兜底。
    (ROOT / ".nojekyll").write_bytes(b"")
    copied = 0
    for name in FILES:
        src = PUB / name
        if not src.is_file():
            log("  跳过（源缺）%s" % name)
            continue
        shutil.copy2(src, ROOT / name)
        copied += 1
    for name in DIRS:
        src = PUB / name
        if not src.is_dir():
            log("  跳过（源缺）%s/" % name)
            continue
        dst = ROOT / name
        if src.resolve() == dst.resolve():
            continue
        shutil.copytree(src, dst, dirs_exist_ok=True, copy_function=shutil.copy2)
        copied += 1
    log("镜像完成：%d 个条目（_public/index.html 修改时间 %s）"
        % (copied, datetime.fromtimestamp((PUB / "index.html").stat().st_mtime).strftime("%Y-%m-%d %H:%M")))


def rewrite():
    for rel, pairs in REWRITES.items():
        path = ROOT / rel
        if not path.is_file():
            log("  跳过改写（缺文件）%s" % rel)
            continue
        text = path.read_text(encoding="utf-8")
        before = text
        for old, new in pairs:
            text = text.replace(old, new)
        if text != before:
            path.write_text(text, encoding="utf-8", newline="")
            log("  路径改写 %s（%d 组规则）" % (rel, len(pairs)))
        left = ABS_LEFT.findall(text)
        if left:
            log("  ⚠ %s 仍有 %d 处站点绝对路径，需人工确认：%s"
                % (rel, len(left), sorted(set(left))[:6]))


def git_publish():
    status = run("git", "status", "--porcelain").stdout.strip()
    if not status:
        log("无变更，跳过提交")
        return 0
    log("变更 %d 行，准备提交" % len(status.splitlines()))
    run("git", "add", "-A")
    commit = run("git", "-c", "user.name=niuda2026",
                 "-c", "user.email=niuda2026@users.noreply.github.com",
                 "commit", "-m", "发布镜像 %s" % datetime.now().strftime("%Y-%m-%d %H:%M:%S"))
    if commit.returncode:
        log("commit 失败：%s" % (commit.stderr or commit.stdout).strip()[:400])
        return 1
    push = run("git", "-c", "http.proxy=", "-c", "https.proxy=", "push", "origin", "main")
    if push.returncode:
        log("push 失败：%s" % (push.stderr or push.stdout).strip()[:400])
        return 1
    log("已推送公网（Pages 约 1 分钟生效）")
    return 0


def main():
    t0 = datetime.now()
    log("=== 镜像 _public → 仓库根 开始 ===")
    mirror()
    rewrite()
    rc = 0
    if "--push" in sys.argv:
        rc = git_publish()
    log("=== 结束，耗时 %.1fs%s ===" % (
        (datetime.now() - t0).total_seconds(), "" if "--push" in sys.argv else "（未推送）"))
    return rc


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
