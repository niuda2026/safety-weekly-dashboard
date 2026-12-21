# -*- coding: utf-8 -*-
"""从 M:\\下载 源文件重建周报 data/ 下 4 个履约明细 JSON（周度，与 _build_penalty_m.py 同源口径）。

背景（2026-10-04）：履约项目看板「履约达成处罚-周度」的汇总走 M盘直算（_build_penalty_m.py），
但弹窗明细（早会驳回/自检/督导/餐箱/装备）读的是周报看板 data/*.json（周报 Excel 管线产出，
每周要等周报上传才更新）→ 周中跑 M 盘更新时弹窗还是上周旧明细，与看板汇总对不上。
本脚本用本周 M 盘源文件直接重建，保证弹窗与看板同周同口径。

生成 5 个：
  meeting_reject.json   <- _报备和日常早会驳回清单_*        （罚款：签到100/仪容仪表100/其余50，报备500）
  inspection_detail.json<- _【巡检平台站点检核】_子项检核明细查询_*（罚款同 _build_penalty_m.py：
      站长=自检100/项，整改不通过双倍200；督导=子项罚款表；健康证过期/证件不符按站人次分档300/400/500双倍；
      安全员行剔除、申诉通过行剔除——与看板聚合口径一致，保证弹窗=看板）
  disinfect_data.json   <- _餐箱消毒-违约金预计算_*          （12列直拷）
  equipment_detail.json <- 合并全部 *_抽检不合格的骑手明细_*（按天+骑手去重、周窗口过滤；罚款口径同看板
      agg_equip_board：头盔200/服装100/餐箱100，服装·餐箱标签含盗版/其他平台再+50）
  health_violation.json <- bm_*_虚假注册违规报表*            （12列直拷，只取类型含「健康证」的行；2026-11-09 起接入）

json 列布局与周报 Excel 管线（_gen_details_from_excel.py）产物一致，
周报看板 index.html 与履约项目看板弹窗按相同列号渲染，两边通用。

用法: python _gen_details_from_m.py [--dry-run]
"""
import os
import re
import sys
import glob
import json
import datetime
import shutil
import warnings

import openpyxl

warnings.filterwarnings("ignore")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
# 履约项目看板弹窗的同目录兜底（见 sync_to_workbench）
WB_DATA_DIR = r"D:\兴达数据库\履约项目\data"
M_DIR = r"M:\下载"
SERIAL_EPOCH = datetime.datetime(1899, 12, 30)

MEETING_FINE = {"签到": 100, "仪容仪表": 100}
MEETING_FINE_DEFAULT = 50
MEETING_BAOBEI_FINE = 500

CHECK_ITEM_FINE = [
    (["悬挂式灭火器"], 300),
    (["灭火器", "烟感"], 500),
    (["大功率电器", "高危火源"], 1000),
    (["易燃易爆", "电瓶"], 2000),
    (["视频监控", "流媒体", "站点环境", "门头", "灯箱", "看板海报",
      "充电区信息标识", "宿舍信息标识", "形象装备", "内容交流",
      "标准站建设"], 200),
    (["站点用电", "安全通道", "充电区选址", "毒面具"], 300),
]
CHECK_ITEM_DEFAULT = 200
HEALTH_EXPIRED_KEYS = ("回执单过期", "过期", "证件不符")

EQUIP_FINE = {"头盔": 200, "服装": 100, "餐箱": 100}
EQUIP_OTHER_PLATFORM_EXTRA = 50


def to_serial(dt):
    return int((dt - SERIAL_EPOCH).total_seconds() // 86400)


def week_sunday(dt):
    """该日期所在周的周日（周起点，Excel WEEK 起算习惯，与旧 json 一致）"""
    return dt - datetime.timedelta(days=(dt.weekday() + 1) % 7)


def ymd(v):
    """20260929 / 20260929.0 / '2026-09-29' -> date"""
    if v is None:
        return None
    if isinstance(v, datetime.datetime):
        return v.date()
    if isinstance(v, datetime.date):
        return v
    s = str(v).strip()
    m = re.match(r"^(\d{4})(\d{2})(\d{2})", s)
    if m:
        return datetime.date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        return datetime.date(*map(int, m.groups()))
    return None


def num(v):
    try:
        if v is None or v == "":
            return 0.0
        return float(v)
    except (TypeError, ValueError):
        return 0.0


def find_newest(prefix):
    """按**中段匹配**找 M 盘最新源文件。

    🔴 2026-11-09：平台改名后写死前导下划线的 glob 会静默失配——
       `_报备和日常早会驳回清单_` 实际已导出成 `报备和日常早会驳回清单_报备和...`，
       `_抽检不合格的骑手明细_` 变成 `服装标准化对商看板_抽检不合格的骑手明细_...`，
       于是弹窗明细 JSON 整段重建失败（与 2026-11-07 那批同类问题）。
       统一改成 `*关键字*.xlsx`，只认文件名中段的特征串。
    """
    key = prefix.strip("_")
    cands = [c for c in glob.glob(os.path.join(M_DIR, "*" + key + "*.xlsx"))
             if not os.path.basename(c).startswith("~$")]
    if not cands:
        raise FileNotFoundError("M盘找不到源文件: " + prefix)
    return max(cands, key=os.path.getmtime)


def read_sheet(path):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.worksheets[0]
    it = ws.iter_rows(values_only=True)
    hdr = [str(h).strip() if h is not None else "" for h in next(it)]
    idx = {h: i for i, h in enumerate(hdr)}
    rows = []
    for r in it:
        rows.append({h: (r[idx[h]] if idx[h] < len(r) else None) for h in hdr})
    wb.close()
    return rows


def read_sheet_noro(path):
    """非只读方式读表。

    🔴 read_only=True 对平台导出的「虚假注册违规报表」会读到 0 行（静默空表），
       与 _build_penalty_m.load_health 的坑同源，健康证明细必须用这个。
    """
    wb = openpyxl.load_workbook(path, data_only=True)
    ws = wb.worksheets[0]
    it = ws.iter_rows(values_only=True)
    hdr = [str(h).strip() if h is not None else "" for h in next(it)]
    idx = {h: i for i, h in enumerate(hdr)}
    rows = []
    for r in it:
        rows.append({h: (r[idx[h]] if idx[h] < len(r) else None) for h in hdr})
    wb.close()
    return rows


def backup(path):
    if os.path.exists(path):
        shutil.copy2(path, path + ".bak_20261004_mgen")


def meeting_window():
    """周度明细窗口 = 本周一 ~ 昨天（2026-10-25 改，与 _build_penalty_m.py 同步）。

    旧口径「上周一~上周日」的致命问题：用户每天往 M 盘下载「最近 6 天」，
    周日下载的是本周一~周六（如 10-19~10-24），而「上周」算出来是 10-12~10-18，
    两边零重叠 → 明细全部按「窗口外」剔除，弹窗和汇总都停在旧值上。
    2026-10-25 实测：[meeting_reject] 0 行 / 剔除 4；[inspection_detail] 保留 0 / 剔除 23。

    新口径：周二~周日 = 本周一~昨天；周一 = 上一个完整周（避免「今天~昨天」空区间）。
    返回 (src, 起, 止)。
    """
    f = find_newest("_报备和日常早会驳回清单_")
    d = datetime.date.today()
    mon = d - datetime.timedelta(days=d.weekday())          # 本周一
    if d.weekday() == 0:                                    # 周一 → 上一个完整周
        mon -= datetime.timedelta(days=7)
        b = mon + datetime.timedelta(days=6)
    else:
        b = d - datetime.timedelta(days=1)                  # 昨天
    return f, mon, b


# ── 1. 早会驳回 ────────────────────────────────────────────────
def gen_meeting(dry):
    src, w0, w1 = meeting_window()
    hdr = ["罚款金额", "日期", "周开始", "周次", "早会时间", "早会名称", "早会类型",
           "站点名称", "站点ID", "提交时间", "状态", "加盟区域", "城市", "加盟配送组",
           "大区", "加盟商ID", "加盟商名称", "审核不通过项目", "不通过标签明细",
           "审核不通过数量", "早会出勤率"] + [""] * 12
    out = [hdr]
    total = 0
    dropped = [0]
    for r in read_sheet(src):
        if str(r.get("状态") or "") != "审核不通过":
            continue
        s = str(r.get("站点名称") or "").strip()
        if not s:
            continue
        d = ymd(r.get("早会时间")) or ymd(r.get("提交时间"))
        # ⚠️ 2026-10-15 定稿：只保留上周（周一~周日）明细，剔除窗口外
        if d is None or not (w0 <= d <= w1):
            dropped[0] += 1
            continue
        n = int(num(r.get("审核不通过数量")) or 1)
        typ = str(r.get("早会类型") or "")
        item = str(r.get("审核不通过项目") or "")
        # 2026-12-13 修：恶劣天气报备早会源类型=「一般恶劣天气早会」（无“报备”二字），
        # 按规则弹窗「恶劣天气报备早会情景举证不通过=500元/站/天」计入报备罚款。
        if "报备" in typ or "恶劣天气" in typ:
            fine = MEETING_BAOBEI_FINE * n
        else:
            fine = next((v for k, v in MEETING_FINE.items() if k in item),
                        MEETING_FINE_DEFAULT) * n
        total += fine
        att = num(r.get("早会出勤率"))
        row = [
            fine,
            to_serial(datetime.datetime(d.year, d.month, d.day)) if d else "",
            to_serial(datetime.datetime.combine(week_sunday(d), datetime.time())) if d else "",
            "本周",
            int(num(r.get("早会时间"))) if num(r.get("早会时间")) else "",
            str(r.get("早会名称") or ""), typ, s,
            int(num(r.get("站点ID"))) if num(r.get("站点ID")) else "",
            str(r.get("提交时间") or ""), str(r.get("状态") or ""),
            str(r.get("加盟区域") or ""), str(r.get("城市") or ""),
            str(r.get("加盟配送组") or ""), str(r.get("大区") or ""),
            int(num(r.get("加盟商ID"))) if num(r.get("加盟商ID")) else "",
            str(r.get("加盟商名称") or ""), item,
            str(r.get("不通过标签明细") or ""),
            n, att,
        ] + [""] * 12
        out.append(row)
    print("[meeting_reject.json] %d 行, 罚款合计 %d (窗口 %s~%s, 剔除窗口外 %d)"
          % (len(out) - 1, total, w0, w1, dropped[0]))
    if not dry:
        p = os.path.join(DATA_DIR, "meeting_reject.json")
        backup(p)
        json.dump(out, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    return out


# ── 2. 站点检核（自检/督导） ───────────────────────────────────
def check_item_fine(item):
    it = re.sub(r"^\d+\.", "", str(item or "").strip())
    for keys, fine in CHECK_ITEM_FINE:
        if any(k in it for k in keys):
            return it, fine
    return it, CHECK_ITEM_DEFAULT


def gen_inspection(dry, w0=None, w1=None):
    src = find_newest("_【巡检平台站点检核】_子项检核明细查询_")
    rows = [r for r in read_sheet(src)
            if str(r.get("最终检核结果") or "") == "驳回"
            and str(r.get("申诉审核结果") or "") != "申诉通过"
            and "安全员" not in str(r.get("提交人岗位") or "")
            and str(r.get("站点名称") or "").strip()]
    # ⚠️ 2026-10-15 定稿：只保留上周（周一~周日）明细，剔除窗口外
    if w0 is not None:
        before = len(rows)
        rows = [r for r in rows
                if (lambda d: d is not None and w0 <= d <= w1)(ymd(r.get("日期")))]
        print("[inspection_detail] 按上周窗口 %s~%s 保留 %d / 剔除 %d"
              % (w0, w1, len(rows), before - len(rows)))
    # 健康证过期/证件不符 → 按站人次分档（**仅非站长**；站长走 100 元/项，见下）
    def is_health_tier(r):
        item = str(r.get("检核子项") or "")
        reason = str(r.get("质检原因") or "")
        return (("健康证" in item) or ("健康证" in reason)) and \
            any(k in reason for k in HEALTH_EXPIRED_KEYS)
    cnt = {}
    for r in rows:
        # ⚠️ 2026-10-25：站长的健康证不再参与「站人次」统计（他按 100 元/项），
        #    否则站长行会把非站长的分档人数抬高一级。
        if is_health_tier(r) and str(r.get("提交人岗位") or "") != "站长":
            s = str(r.get("站点名称") or "").strip()
            cnt[s] = cnt.get(s, 0) + 1

    def fine_of(r):
        rect = str(r.get("整改审核结果") or "")
        dbl = 2 if ("不通过" in rect or "驳回" in rect) else 1
        pos = str(r.get("提交人岗位") or "")
        # ⚠️ 2026-10-25 用户纠正：岗位=站长的健康证驳回 = 100 元/项（双倍 200），
        #    不再按站人次 300/400/500 分档；其他岗位维持原规则。
        if pos == "站长":
            return 100 * dbl
        if is_health_tier(r):
            s = str(r.get("站点名称") or "").strip()
            n = cnt[s]
            base = 300 if n <= 4 else (400 if n <= 9 else 500)
            return base * dbl
        item, f = check_item_fine(r.get("检核子项"))
        if "健康证" in item:
            return 0   # 督导健康证（非过期类）金额待 T-1 源文件，与看板口径一致计 0
        return f * dbl

    hdr = ["日期", "大区名称", "区域名称", "配送组名称", "城市名称", "加盟商名称",
           "站点", "站点名称", "表单id", "检核类型", "提交人岗位", "检核子项",
           "最终检核结果", "得分", "配分", "巡检结果", "申诉审核结果", "检核结果",
           "复核结果", "质检结果", "质检原因", "质检备注", "整改审核结果", "辅助",
           "罚款", "督导罚款", "提交日期", "周开始", "周次"]
    out = [hdr]
    nf = ns = 0
    for r in rows:
        d = ymd(r.get("日期"))
        f = fine_of(r)
        pos = str(r.get("提交人岗位") or "")
        fine_self = f if pos == "站长" else ""
        fine_sup = "" if pos == "站长" else f
        if pos == "站长":
            nf += 1
        else:
            ns += 1
        vals = [r.get(k) for k in ["日期", "大区名称", "区域名称", "配送组名称", "城市名称",
                                   "加盟商名称", "站点", "站点名称", "表单id", "检核类型",
                                   "提交人岗位", "检核子项", "最终检核结果", "得分", "配分",
                                   "巡检结果", "申诉审核结果", "检核结果", "复核结果",
                                   "质检结果", "质检原因", "质检备注", "整改审核结果"]]
        vals = [int(v) if isinstance(v, float) and v.is_integer() else v for v in vals]
        row = vals + ["", fine_self, fine_sup,
                      to_serial(datetime.datetime(d.year, d.month, d.day)) if d else "",
                      to_serial(datetime.datetime.combine(week_sunday(d), datetime.time())) if d else "",
                      "本周"]
        out.append(row)
    print("[inspection_detail.json] %d 行 (自检 %d / 督导 %d)" % (len(out) - 1, nf, ns))
    if not dry:
        p = os.path.join(DATA_DIR, "inspection_detail.json")
        backup(p)
        json.dump(out, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    return out


# ── 3. 餐箱消毒 ────────────────────────────────────────────────
def gen_disinfect(dry):
    src = find_newest("_餐箱消毒-违约金预计算_")
    keys = ["站点", "站点id", "城市", "区域", "大区", "标准化率不达标挡位",
            "因虚假消毒需要降低档位", "不安全违禁物违约金额", "标准化率",
            "标准化率不达标违约金额", "虚假消毒数", "不安全违禁物数"]
    out = [list(keys)]
    for r in read_sheet(src):
        s = str(r.get("站点") or "").strip()
        if not s:
            continue
        row = [r.get(k) if not isinstance(r.get(k), float) or not r.get(k).is_integer()
               else int(r[k]) for k in keys]
        # 虚假消毒数(idx10)口径（2026-10-05 用户确认）：源表计数列与降档列(idx6)
        # 可能不一致（如北戴河 计数0/降1挡），按降档兜底 max(计数,降档数)，与罚款对应
        try:
            row[10] = max(int(row[10] or 0), int(row[6] or 0))
        except (TypeError, ValueError):
            pass
        out.append(row)
    print("[disinfect_data.json] %d 行" % (len(out) - 1))
    if not dry:
        p = os.path.join(DATA_DIR, "disinfect_data.json")
        backup(p)
        json.dump(out, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    return out


# ── 4. 装备抽检（按早会文件名周窗口过滤） ─────────────────────
def _equip_fine(r):
    """单行装备罚款，与看板汇总 _build_penalty_m.agg_equip_board 完全同口径：
    按「合格名称」三列判不合格（头盔200 / 服装100 / 餐箱100），
    服装、餐箱标签含 盗版/其他平台 再 +50；头盔不看标签。"""
    fine = 0
    if str(r.get("安全骑手头盔是否合格名称") or "").strip() == "不合格":
        fine += EQUIP_FINE["头盔"]
    for part, qk, tk in (("服装", "安全骑手服装是否合格名称", "安全服装标签名称"),
                         ("餐箱", "安全骑手餐箱是否合格名称", "安全餐箱标签名称")):
        if str(r.get(qk) or "").strip() == "不合格":
            tag = str(r.get(tk) or "")
            fine += EQUIP_FINE[part] + (
                EQUIP_OTHER_PLATFORM_EXTRA
                if ("盗版" in tag or "其他平台" in tag) else 0)
    return fine


def gen_equipment(dry, w0, w1):
    """🔴 2026-12-21 修（弹窗与看板对不上：看板 4 人/400 元，弹窗只 1 行且罚款 0）：
      ① 以前只读 mtime 最新的那一份抽检文件——平台每天导出的是「最近 3 天」增量，
         最新一份只覆盖 12-18~12-20 的 1 条，周窗口内前几天的违规全丢；
         改为合并 M 盘全部「*抽检不合格的骑手明细*」文件，按 (天, 骑手) 去重（新文件覆盖旧文件）。
      ② 以前罚款拿标签列找「不合格」字样（标签值只有 过期服装/正装头盔/未见餐箱…永远不命中）→ 罚款恒 0；
         改为按「是否合格名称」三列判定，口径与 _build_penalty_m.agg_equip_board 完全一致。"""
    key = "抽检不合格的骑手明细"
    files = [c for c in glob.glob(os.path.join(M_DIR, "*" + key + "*.xlsx"))
             if not os.path.basename(c).startswith("~$")]
    if not files:
        raise FileNotFoundError("M盘找不到源文件: _抽检不合格的骑手明细_")
    files.sort(key=os.path.getmtime)          # 旧→新，同 (天,骑手) 新文件覆盖旧文件
    keys = ["天", "安全大区名称", "虚拟大区名称", "虚拟区域名称", "总加盟商名称",
            "加盟商名称", "配送城市", "配送城市名称", "运力管理线", "运力管理线名称",
            "加盟配送组名称", "配送站点", "配送站点名称", "骑手", "骑手名称",
            "是否服装检查骑手名称", "安全服装标签名称", "安全头盔标签名称",
            "安全餐箱标签名称", "安全骑手服装是否合格名称", "安全骑手头盔是否合格名称",
            "安全骑手餐箱是否合格名称", "安全服装是否申诉通过名称", "骑手服装标准化率",
            "罚款"]
    latest = {}          # (day, rid) -> (day, rid, row dict)，后写入的（mtime 更新的文件）覆盖旧的
    for src in files:
        for r in read_sheet(src):
            day = ymd(r.get("天"))
            if day is None:
                continue
            rid = str(r.get("骑手") or "")
            if rid.endswith(".0"):
                rid = rid[:-2]
            rid = rid.strip()
            latest[(day, rid)] = (day, rid, r)
    out = [list(keys)]
    kept = dropped = zero_fine = 0
    for (day, _rid), (_day2, _rid2, r) in sorted(latest.items()):
        if not (w0 <= day <= w1):
            dropped += 1
            continue
        fine = _equip_fine(r)
        if fine <= 0:
            zero_fine += 1
            continue
        vals = [r.get(k) for k in keys[:-1]]
        vals = [int(v) if isinstance(v, float) and v.is_integer() else v for v in vals]
        out.append(vals + [fine])
        kept += 1
    print("[equipment_detail.json] %d 行 (合并 %d 份源文件, 周窗口 %s~%s 内 %d 条, 窗口外剔除 %d, 无罚款 %d, 罚款合计 %d)"
          % (len(out) - 1, len(files), w0, w1, kept, dropped, zero_fine,
             sum(r[-1] for r in out[1:])))
    if not dry:
        p = os.path.join(DATA_DIR, "equipment_detail.json")
        backup(p)
        json.dump(out, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    return out


def gen_health(dry):
    """健康证明细（2026-11-09 新增）<- bm_*_虚假注册违规报表*.xlsx

    背景：履约看板「履约达成处罚-周度」的健康证处罚金额已从该源文件接入
    （_build_penalty_m.load_health），但弹窗读的 health_violation.json 一直是
    2026-09-27 的空壳（只有表头）→ 点单元格永远显示「暂无健康证违规记录」。
    源表 12 列与 json 列布局完全一致，直拷即可，不做周窗口过滤
    （源文件本身是 T-1 月全量）。
    """
    src = find_newest("虚假注册违规报表")
    keys = ["日期", "区域id", "区域名称", "站点id", "站点名称", "违规时间",
            "骑手姓名", "身份证号码", "虚假违规类型", "骑手id", "处罚金额", "任务id"]
    out = [list(keys)]
    skipped = {}
    for r in read_sheet_noro(src):
        typ = str(r.get("虚假违规类型") or "").strip()
        if r.get("站点名称") in (None, ""):
            continue
        if "健康证" not in typ:
            skipped[typ or "(空)"] = skipped.get(typ or "(空)", 0) + 1
            continue
        vals = []
        for k in keys:
            v = r.get(k)
            if k == "日期":
                d = ymd(v)
                v = d.strftime("%Y-%m-%d") if d else ""
            elif isinstance(v, float) and v.is_integer():
                v = int(v)
            elif v is None:
                v = ""
            vals.append(v)
        out.append(vals)
    if skipped:
        print("[health_violation.json] 非健康证类型已跳过 %s" % skipped)
    print("[health_violation.json] %d 行 <- %s" % (len(out) - 1, os.path.basename(src)))
    if not dry:
        p = os.path.join(DATA_DIR, "health_violation.json")
        backup(p)
        json.dump(out, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    return out


def sync_to_workbench():
    """把 data/*.json 复制一份到工作台「履约项目/data/」。

    履约项目看板弹窗取数顺序：/data/ → 同目录 data/ → http://127.0.0.1:8421/data/。
    工作台（8777/本地静态）前三者只有 8421 那条通，一旦周报服务没起，所有弹窗
    立刻全空（2026-11-09 健康证弹窗就是这么空的）。补一份到同目录 data/ 后，
    本地静态服务直连即可，8421 只作最后兜底。公网由 sync_workbench.py 的
    DATA_FILES 同步同一份文件。
    """
    dst_dir = WB_DATA_DIR
    if not os.path.isdir(dst_dir):
        os.makedirs(dst_dir)
    n = 0
    for f in ("meeting_reject.json", "inspection_detail.json", "disinfect_data.json",
              "equipment_detail.json", "health_violation.json"):
        src = os.path.join(DATA_DIR, f)
        if not os.path.exists(src):
            continue
        shutil.copy2(src, os.path.join(dst_dir, f))
        n += 1
    print("[工作台副本] %d 个 json -> %s" % (n, dst_dir))


def main():
    dry = "--dry-run" in sys.argv
    print("== 周报明细 JSON 重建（M盘源，%s）==" % ("dry-run" if dry else "写入"))
    _src, w0, w1 = meeting_window()
    gen_meeting(dry)
    gen_inspection(dry, w0, w1)
    gen_disinfect(dry)
    gen_equipment(dry, w0, w1)
    gen_health(dry)
    if not dry:
        sync_to_workbench()
    print("DONE")


if __name__ == "__main__":
    main()
