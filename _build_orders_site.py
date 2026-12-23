# -*- coding: utf-8 -*-
r"""
安全事故看板「当月完成单量」站维度取数脚本
源：M:\下载\_数据明细_<当月1号>-<当月末>(日期)_*.xlsx（当月累计，用户每天落盘一份）
  - sheet 名任意（当前为 '0'），表头行含：配送站点名称 / 配送完成运单量（/ 加盟商名称 / 配送站点）
  - 配送站点名称 与 安全事故表站点行「区域」名一致（含 集约配送- 前缀变体）
  - 单元格可能出现字符串 'NULL' → 按 0 计
  - 🔴 2026-12-23 口径改定：只用「当月整月区间」的累计文件（start=当月1号），不再用 3 天滚动周文件；
    每天一版，取 mtime 最新；忽略 Excel 临时锁文件 `~$*`；源为空/0 单不覆盖旧 json。
产出：data/orders_site.json
  { meta: {source_file, date_range, period, month, generated_at, station_count, total_orders},
    sites: { 站点名: 完成单量, ... } }
用法：
  python _build_orders_site.py            # 扫 M 盘当月累计最新一份
  python _build_orders_site.py --src <xlsx路径>
"""
import glob
import json
import os
import re
import sys
from datetime import datetime, timedelta

import openpyxl


# ── watcher 管道编码加固（2026-10-25 统一加）──
# watcher 用管道拉起本脚本时 stdout 是 cp936，日志里出现 ▶ ⚠ 等符号会抛
# UnicodeEncodeError 把脚本打成 rc=1（表现：只写一行日志就静默退出 / 文件已写完却记 FAIL）。
import sys as _xd_sys
for _xd_s in ("stdout", "stderr"):
    try:
        getattr(_xd_sys, _xd_s).reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

PROJ = os.path.dirname(os.path.abspath(__file__))
M_DIR = r"M:\下载"
OUT = os.path.join(PROJ, "data", "orders_site.json")


def fv(x):
    """单元格数值化：'NULL'/空 → 0.0"""
    if x is None:
        return 0.0
    s = str(x).strip()
    if s in ("", "NULL", "null", "-"):
        return 0.0
    try:
        return float(s)
    except ValueError:
        return 0.0


def _month_bounds(now=None):
    """返回当月起止日 'YYYY-MM-DD'（含月末）"""
    now = now or datetime.now()
    first = datetime(now.year, now.month, 1)
    nxt = datetime(now.year + (1 if now.month == 12 else 0),
                   1 if now.month == 12 else now.month + 1, 1)
    last = nxt - timedelta(days=1)
    return first.strftime("%Y-%m-%d"), last.strftime("%Y-%m-%d")


def pick_source():
    """当月累计口径（2026-12-23 定）：扫 M 盘 *数据明细_*.xlsx，只认 start=当月1号 的文件；
    整月区间(start=月初,end=月末) 优先，其次同 start 的其他截止日；同类取 mtime 最新。
    忽略 `~$` Excel 锁文件。返回 (path, date_range)，没有则 (None, None)。"""
    cands = []
    for p in glob.glob(os.path.join(M_DIR, "*数据明细_*.xlsx")):
        bn = os.path.basename(p)
        if bn.startswith("~$"):
            continue
        m = re.search(r"(\d{4}-\d{2}-\d{2})-(\d{4}-\d{2}-\d{2})", bn)
        if not m:
            continue
        cands.append((p, m.group(1), m.group(2), os.path.getmtime(p)))
    if not cands:
        return None, None
    m_first, m_last = _month_bounds()
    cur = [c for c in cands if c[1] == m_first]
    if not cur:
        return None, None
    full = [c for c in cur if c[2] == m_last]
    pool = full or cur
    pool.sort(key=lambda c: c[3], reverse=True)
    p, s, e, _ = pool[0]
    return p, s + "~" + e


def build(src):
    wb = openpyxl.load_workbook(src, read_only=True, data_only=True)
    ws = wb[wb.sheetnames[0]]
    rows = list(ws.iter_rows(values_only=True))
    hdr = [str(c or "").strip() for c in rows[0]]
    try:
        i_site = hdr.index("配送站点名称")
        i_ord = hdr.index("配送完成运单量")
    except ValueError:
        raise SystemExit("表头缺「配送站点名称/配送完成运单量」列，实际表头：%s" % hdr)
    sites = {}
    null_rows = 0
    for r in rows[1:]:
        if not r or not r[i_site]:
            continue
        name = str(r[i_site]).strip()
        if str(r[i_ord]).strip() == "NULL":
            null_rows += 1
        sites[name] = sites.get(name, 0.0) + fv(r[i_ord])
    total = sum(sites.values())
    return sites, total, null_rows


def main():
    src = None
    if "--src" in sys.argv:
        src = sys.argv[sys.argv.index("--src") + 1]
        m = re.search(r"(\d{4}-\d{2}-\d{2})-(\d{4}-\d{2}-\d{2})", os.path.basename(src))
        rng = (m.group(1) + "~" + m.group(2)) if m else ""
    else:
        src, rng = pick_source()
    if not src or not os.path.isfile(src):
        if "--src" in sys.argv:
            raise SystemExit("指定的源文件不存在: %s" % src)
        mf, ml = _month_bounds()
        raise SystemExit("M 盘未找到当月累计文件 *_数据明细_%s-%s*.xlsx（保留现有 orders_site.json 不动）" % (mf, ml))
    sites, total, null_rows = build(src)
    if not sites or int(total) <= 0:
        raise SystemExit("源文件无有效单量（sites=%d total=%d），保留现有 orders_site.json 不动: %s"
                         % (len(sites), int(total), os.path.basename(src)))
    month = (rng[:7] if len(rng) >= 7 else datetime.now().strftime("%Y-%m"))
    data = {
        "meta": {
            "source_file": os.path.basename(src),
            "date_range": rng,
            "period": "month",
            "month": month,
            "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "station_count": len(sites),
            "total_orders": int(total),
            "null_order_rows": null_rows,
        },
        "sites": sites,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    print("OK %s" % OUT)
    print("  源文件: %s（%s）" % (os.path.basename(src), rng))
    print("  站点数: %d  总单量: %d  NULL行: %d" % (len(sites), int(total), null_rows))


if __name__ == "__main__":
    main()
