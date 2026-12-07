"""
安全数据周报看板 - 本地服务器
支持静态文件服务 + 一键同步到 GitHub
"""
import http.server
import json
import os
import subprocess
import sys
import socket
import time
import posixpath
import re as _re
import threading
from urllib.parse import urlparse, unquote

# 默认端口（冷门 8421，避开 8080/8899 被 WorkBuddy/Edge/企业微信等进程抢占或阻塞）
PORT = 8421
DATA_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")

# ===== 安全权益看板 只读暴露（2026-09-26 新增）=====
# 仅做「读取」：把交通安全分组里的安全权益看板及其 data.js 透出给周报看板 iframe，
# 绝不写入原工作台任何数据。带路径穿越防护。
TRAFFIC_BOARD_DIR = r"D:\兴达数据库\交通安全行为看板"
TRAFFIC_LIBS_DIR = r"D:\兴达数据库\_libs"

# 站维度精简版 data.js（2026-09-26）：周报板内嵌安全权益看板只展示站维度，
# 不加载全量骑手明细（RIDERS/SPEED_RIDER_ROWS 置空，体积 20MB -> <1MB）。
# 由 build_equity_slim.js 生成；data.js 每日更新后自动重新生成（按 mtime 判断）。
PROJECT_DIR = os.path.dirname(os.path.abspath(__file__))
TRAFFIC_DATA_JS = os.path.join(TRAFFIC_BOARD_DIR, "data.js")
EQUITY_SLIM_JS = os.path.join(DATA_DIR, "equity_slim_data.js")
EQUITY_SLIM_BUILDER = os.path.join(PROJECT_DIR, "build_equity_slim.js")

# 护航服装数据源（36MB data_excluded.js）：评级看板工装/美团工服列依赖它。
# 真实目录在 D:\兴达数据库\护航服装，不在交通安全看板目录下，单独映射只读透出并缓存。
HUHU_FU_DIR = r"D:\兴达数据库\护航服装"

# 保险赔付补贴监控（保险分组）只读暴露（2026-09-27 新增）
# 周报看板「保险赔付补贴监控」Tab 实时对接工作台保险分组真身 + 其最新数据文件。
# 仅只读：把 D:\兴达数据库\骑手保障补贴 透出到 /insurance-live/，绝不写入工作台任何数据。
INSURANCE_DIR = r"D:\兴达数据库\骑手保障补贴"
INSURANCE_V3 = "专送合作商骑手保障补贴考核看板_2026_V3.html"

# 交通安全四项内嵌筛选联动脚本（/four-board 注入，仅内存改写、不改工作台原文件）：
# 接收父页（保险V3）postMessage {type:'xd-four-filter', region:[], subregion:[], city:[]}
# 并套到四项看板的 sfState.four 上；值先与看板数据求交集，防口径不一致把表筛空。
# 同时支持 URL 参数初始过滤（?city=合肥,xx）。
_FOUR_FILTER_INJECT = (
    # 2026-10-19：保险页内嵌模式下隐藏顶部 KPI 卡片行和大区卡片行（用户要求去掉，只留表格）
    # 2026-10-19：同时隐藏「骑手明细」tab —— 内嵌/公网只保留站维度，骑手个人级明细不外露
    '<style>#panel-four .summary-row,#panel-four .region-cards-row{display:none!important}'
    '.tab-item[data-tab="rider"]{display:none!important}</style>'
    '<script>(function(){'
    'function dist(key,level){var rows=(typeof METRIC_CFG!=="undefined"&&METRIC_CFG.four)?METRIC_CFG.four.rows:[];'
    'var s={};rows.forEach(function(r){if(level&&r.level!==level)return;var v=r[key];if(v)s[v]=1;});'
    'return Object.keys(s);}'
    'function apply(f){try{'
    'if(typeof sfState==="undefined"||!sfState.four||typeof initStationFilters!=="function"||typeof applyFilter!=="function")return false;'
    '["region","subregion","city"].forEach(function(k){'
    'var opts=dist(k,k==="city"?"merchant":"subregion");'
    'sfState.four[k]=(f[k]||[]).filter(function(v){return opts.indexOf(v)>=0;});});'
    'initStationFilters("four");applyFilter("four");return true;}catch(e){return false;}}'
    'window.addEventListener("message",function(ev){var d=ev.data||{};'
    'if(d.type!=="xd-four-filter")return;'
    'var n=0;(function go(){if(apply(d)||n++>50)return;setTimeout(go,300);})();});'
    'try{var q=new URLSearchParams(location.search),f={};'
    '["region","subregion","city"].forEach(function(k){var v=q.get(k);if(v)f[k]=v.split(",").filter(Boolean);});'
    'if(Object.keys(f).length){var m=0;(function go(){if(apply(f)||m++>50)return;setTimeout(go,300);})();}}catch(e){}'
    '})();</script>'
)

# 履约达成处罚周度（履约项目看板）只读透出（2026-09-27 新增）
# 把 D:\兴达数据库\履约项目\penalty_weekly.js 透出给周报看板，绝不改写原工作台任何文件。
PENALTY_PROJECT_DIR = r"D:\兴达数据库\履约项目"
PENALTY_WEEKLY_JS = "penalty_weekly.js"
# 履约项目看板整页嵌入：页面 HTML + 其引用的数据 js 白名单（与 <script src> 一一对应）
PENALTY_BOARD_HTML = "兴达履约项目看板.html"
# 健康证一键清空：跨看板共享状态（2026-11-16）
# 工作台「履约达成处罚周度」点清空/恢复时 POST 到此，周报看板加载时 GET 读取并按同口径扣减。
# 只读透出的 penalty_weekly.js 源数据一律不改写；状态单独落在本文件，带生成戳，戳不匹配自动失效。
HC_CLEAR_STATE_FILE = os.path.join(DATA_DIR, "penalty_hc_clear_state.json")
# 履约分组表头日期（餐箱消毒/装备类/健康证）跨看板共享状态（2026-11-22）
# 工作台「履约达成处罚」点编辑分组日期时 POST 到此；周报公网版加载时 GET 读取，
# 使本地手动编辑的日期能同步到公网（localStorage 受 origin 隔离，本地改公网看不到）。
GROUP_DATES_STATE_FILE = os.path.join(DATA_DIR, "penalty_group_dates_state.json")

PENALTY_JS_WHITELIST = {
    "penalty_weekly.js", "penalty_monthly.js", "box_rider_data.js", "data.js",
    "inspection_data.js", "inspection_daily_data.js", "knife_rider_data.js",
    "morning_review_data.js", "充换电血压_data.js",
    # 2026-11-02 补：这两个此前被白名单漏掉，嵌入明细表里一直 404
    #   training_projects_config.js = 考培项目列配置（拿不到就回退 data.js/默认，列会不一致）
    #   morning_rej_m.js = M盘早会驳回清单（拿不到则早会明细缺 MR_REJ_M 合并行）
    #   morning_penalty_m.js = M盘早会罚款明细（缺了早会罚款弹窗少明细）
    #   血压审核_extra.js = 充换电血压审核 6 列数据（缺了充换电页那些列是空的）
    "training_projects_config.js", "morning_rej_m.js", "morning_penalty_m.js",
    "血压审核_extra.js",
}


def _find_node():
    import shutil
    p = shutil.which("node")
    if p:
        return p
    for cand in (
        r"C:\nodejs\node-v20.19.2-win-x64\node.exe",
        r"C:\Users\牛艳朝\.workbuddy\binaries\node\versions\22.22.2-3\node.exe",
    ):
        if os.path.isfile(cand):
            return cand
    return None


def _ensure_equity_slim():
    """保证站维度精简 data.js 存在且比源 data.js / 护航服装数据新；返回 True 表示可用。"""
    try:
        if not os.path.isfile(TRAFFIC_DATA_JS):
            return False
        src_mt = os.path.getmtime(TRAFFIC_DATA_JS)
        # 护航服装 data_excluded.js 也参与 RATING_CLOTHING_ROWS 聚合，mtime 一并纳入重建判断
        escort_js = os.path.join(HUHU_FU_DIR, "data_excluded.js")
        if os.path.isfile(escort_js):
            src_mt = max(src_mt, os.path.getmtime(escort_js))
        # 跨月日维度永久库（2026-11-01）：新日期入库后必须重建精简版，否则补数看不到
        hist_js = os.path.join(TRAFFIC_BOARD_DIR, "daily_history.js")
        if os.path.isfile(hist_js):
            src_mt = max(src_mt, os.path.getmtime(hist_js))
        if os.path.isfile(EQUITY_SLIM_JS) and os.path.getmtime(EQUITY_SLIM_JS) >= src_mt:
            return True
        node = _find_node()
        if not node or not os.path.isfile(EQUITY_SLIM_BUILDER):
            return False
        # 先写到临时文件再原子替换，避免生成中途被请求读到半截
        tmp = EQUITY_SLIM_JS + ".tmp"
        r = subprocess.run(
            [node, EQUITY_SLIM_BUILDER, TRAFFIC_DATA_JS, tmp, escort_js, hist_js],
            capture_output=True, timeout=120,
            creationflags=0x08000000,  # CREATE_NO_WINDOW：pythonw 环境下防止弹黑窗
        )
        if r.returncode != 0 or not os.path.isfile(tmp):
            return False
        os.replace(tmp, EQUITY_SLIM_JS)
        return True
    except Exception:
        return False


def get_local_ip():
    """获取本机局域网 IP"""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def find_git():
    """查找 Git 可执行文件路径"""
    candidates = [
        r"C:\Program Files\Git\bin\git.exe",
        r"C:\Program Files (x86)\Git\bin\git.exe",
        os.path.join(os.environ.get("LOCALAPPDATA", ""), r"Programs\Git\bin\git.exe"),
        "git"  # fallback to PATH
    ]
    for path in candidates:
        if os.path.isfile(path) or (path == "git" and shutil.which("git")):
            return path
    return None


def sync_to_github():
    """执行 git add / commit / push"""
    import shutil
    project_dir = os.path.dirname(os.path.abspath(__file__))
    git_exe = find_git()
    if not git_exe:
        return False, "未找到 Git，请确认 Git 已安装"

    # Ensure Git bin directory is in PATH for subprocess
    env = os.environ.copy()
    git_dir = os.path.dirname(git_exe)
    if git_dir and os.path.isdir(git_dir):
        env["PATH"] = git_dir + os.pathsep + env.get("PATH", "")

    import time
    # CREATE_NO_WINDOW：8421 由 pythonw（无控制台）启动时，子进程 git.exe 会被
    # Windows 分配新控制台并弹出黑窗口（Windows Terminal 接管）。必须显式禁止建窗。
    NO_WINDOW = 0x08000000
    try:
        subprocess.run([git_exe, "add", "-A"], cwd=project_dir, capture_output=True, timeout=10, env=env,
                       creationflags=NO_WINDOW)
        subprocess.run(
            [git_exe, "commit", "-m", f"数据同步 {__import__('datetime').datetime.now().strftime('%Y-%m-%d %H:%M:%S')}"],
            cwd=project_dir, capture_output=True, timeout=10, env=env, creationflags=NO_WINDOW
        )
        # 重试最多3次 push，GitHub 网络不稳定
        last_error = ""
        for attempt in range(3):
            try:
                result = subprocess.run(
                    [git_exe, "push", "origin", "main"],
                    cwd=project_dir, capture_output=True, timeout=60, text=True, env=env,
                    creationflags=NO_WINDOW
                )
                if result.returncode == 0:
                    return True, "同步成功"
                last_error = result.stderr.strip() or "推送失败"
            except subprocess.TimeoutExpired:
                last_error = "推送超时"
            if attempt < 2:
                time.sleep(5)
        return False, last_error
    except FileNotFoundError:
        return False, "未找到 Git，请确认 Git 已安装"


# ===== 完整周报 PDF 导出（2026-10-24 新增）=====
# 前端「导出完整周报PDF」按钮 → POST /export-pdf → 跑 _export_pdf.js（Playwright 打印）
# → 前端拿回文件名，再 GET /_exports/<文件名> 下载。
# 只读：脚本只读取各看板页面渲染结果，不写入任何业务数据。
EXPORT_SCRIPT = os.path.join(PROJECT_DIR, "_export_pdf.js")
EXPORT_DIR = os.path.join(PROJECT_DIR, "_exports")
EXPORT_KEEP = 5          # 只保留最近 5 份，避免 _exports 无限增长
EXPORT_TIMEOUT = 420     # 秒；实测一次约 60-120 秒
_EXPORT_LOCK = threading.Lock()

# node 与 playwright 依赖（Playwright 装在 WorkBuddy 的 node workspace 里）
# 注意：本文件后面另有一个 _find_node()（数据大屏用），这里必须换个名字，
# 否则同名函数后定义会覆盖前者（2026-10-24 踩过）。
_EXPORT_NODE_CANDIDATES = [
    r"C:\Users\牛艳朝\.workbuddy\binaries\node\versions\22.22.2-6\node.exe",
    r"C:\nodejs\node-v20.19.2-win-x64\node.exe",
]
_NODE_MODULES = r"C:\Users\牛艳朝\.workbuddy\binaries\node\workspace\node_modules"


def _find_export_node():
    for p in _EXPORT_NODE_CANDIDATES:
        if os.path.isfile(p):
            return p
    import shutil
    return shutil.which("node") or shutil.which("node.exe")


def _cleanup_exports():
    """只保留最近 EXPORT_KEEP 份 PDF"""
    try:
        files = [os.path.join(EXPORT_DIR, f) for f in os.listdir(EXPORT_DIR) if f.lower().endswith(".pdf")]
        files.sort(key=lambda p: os.path.getmtime(p), reverse=True)
        for p in files[EXPORT_KEEP:]:
            try:
                os.remove(p)
            except Exception:
                pass
    except Exception:
        pass


def run_pdf_export():
    """执行导出，返回 (ok, payload_dict)"""
    node = _find_export_node()
    if not node:
        return False, {"message": "未找到 node 可执行文件，无法导出 PDF"}
    if not os.path.isfile(EXPORT_SCRIPT):
        return False, {"message": "缺少导出脚本 _export_pdf.js"}

    env = os.environ.copy()
    env["NODE_PATH"] = _NODE_MODULES
    env.setdefault("EXPORT_BASE", f"http://127.0.0.1:{PORT}/")
    # 脚本里默认用 UTF-8 输出，防止中文文件名在管道里乱码
    env["PYTHONIOENCODING"] = "utf-8"

    NO_WINDOW = 0x08000000
    try:
        proc = subprocess.run(
            [node, EXPORT_SCRIPT, EXPORT_DIR],
            cwd=PROJECT_DIR, capture_output=True, timeout=EXPORT_TIMEOUT,
            env=env, creationflags=NO_WINDOW,
        )
    except subprocess.TimeoutExpired:
        return False, {"message": f"导出超时（>{EXPORT_TIMEOUT}s），请稍后重试"}
    except Exception as e:
        return False, {"message": f"启动导出进程失败：{e}"}

    out = (proc.stdout or b"").decode("utf-8", "replace")
    err = (proc.stderr or b"").decode("utf-8", "replace")
    payload = None
    for line in out.splitlines():
        if line.startswith("__RESULT__"):
            try:
                payload = json.loads(line[len("__RESULT__"):])
            except Exception:
                payload = None
    if not payload:
        tail = (err or out).strip().splitlines()[-6:]
        return False, {"message": "导出失败：" + (" / ".join(tail) or "未知错误")}
    if not payload.get("ok"):
        return False, {"message": payload.get("message") or "导出失败"}

    _cleanup_exports()
    name = payload.get("name") or os.path.basename(payload.get("file", ""))
    payload["url"] = "/_exports/" + name
    return True, payload


class SyncHandler(http.server.SimpleHTTPRequestHandler):
    """自定义 HTTP 请求处理器"""

    # ── 2026-09-27 新增：全站统一注入 Access-Control-Allow-Origin（去重，不会重复发两次）。
    #    用途：履约项目看板（8777/file:// 打开）点周度罚款/驳回数值时，跨域拉取本服务
    #    /data/*.json 源明细；嵌入 8421 的 iframe 走同源不受影响。只加响应头，不改任何业务逻辑。
    def send_response(self, code, message=None):
        self._acao_sent = False
        super().send_response(code, message)

    def send_header(self, keyword, value):
        if str(keyword).lower() == "access-control-allow-origin":
            if getattr(self, "_acao_sent", False):
                return
            self._acao_sent = True
        super().send_header(keyword, value)

    def end_headers(self):
        # 注意：这里不能提前置 _acao_sent=True，否则下方 send_header 会被去重判断当成
        # 「已发过」直接 return，导致头永远写不出去（2026-09-27 踩坑）。置位交给 send_header。
        if not getattr(self, "_acao_sent", False):
            self.send_header("Access-Control-Allow-Origin", "*")
        super().end_headers()

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=os.path.dirname(os.path.abspath(__file__)), **kwargs)

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path == "/sync":
            try:
                length = int(self.headers.get("Content-Length", 0))
                body = self.rfile.read(length)
                data = json.loads(body)

                count = 0
                for filename, content in data.items():
                    if filename.endswith(".json"):
                        filepath = os.path.join(DATA_DIR, filename)
                        with open(filepath, "w", encoding="utf-8") as f:
                            json.dump(content, f, ensure_ascii=False)
                        count += 1

                # 同步到 GitHub
                success, msg = sync_to_github()

                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                result = {
                    "status": "ok" if success else "error",
                    "message": f"已写入 {count} 个文件。" + msg,
                    "sync": msg
                }
                self.wfile.write(json.dumps(result, ensure_ascii=False).encode("utf-8"))

            except Exception as e:
                self.send_response(500)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                self.wfile.write(json.dumps({"status": "error", "message": str(e)}, ensure_ascii=False).encode("utf-8"))

        elif parsed.path == "/api/penalty-hc-clear":
            # 健康证清空共享状态写入（2026-11-16）
            # body: {cleared:bool, stamp:str, kind:'week'|'month', at:ISO}
            # 只写状态文件，绝不动 penalty_weekly.js 源数据。
            try:
                length = int(self.headers.get("Content-Length", 0))
                data = json.loads(self.rfile.read(length))
                state = {
                    "cleared": bool(data.get("cleared")),
                    "stamp": str(data.get("stamp") or ""),
                    "kind": str(data.get("kind") or "week"),
                    "at": str(data.get("at") or ""),
                }
                with open(HC_CLEAR_STATE_FILE, "w", encoding="utf-8") as f:
                    json.dump(state, f, ensure_ascii=False)
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(json.dumps({"ok": True, "state": state}, ensure_ascii=False).encode("utf-8"))
            except Exception as e:
                self.send_response(500)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.end_headers()
                self.wfile.write(json.dumps({"ok": False, "message": str(e)}, ensure_ascii=False).encode("utf-8"))

        elif parsed.path == "/api/penalty-group-dates":
            # 履约分组表头日期共享写入（2026-11-22）
            # body: {week:{box,eq,hc}, month:{box,eq,hc}, at:ISO}
            # 只写状态文件，绝不动 penalty_weekly.js 源数据。
            try:
                length = int(self.headers.get("Content-Length", 0))
                data = json.loads(self.rfile.read(length))
                def _clean(o):
                    o = o if isinstance(o, dict) else {}
                    return {k: str(o.get(k, "")) for k in ("box", "eq", "hc")}
                state = {
                    "week": _clean(data.get("week")),
                    "month": _clean(data.get("month")),
                    "at": str(data.get("at") or ""),
                }
                with open(GROUP_DATES_STATE_FILE, "w", encoding="utf-8") as f:
                    json.dump(state, f, ensure_ascii=False)
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(json.dumps({"ok": True, "state": state}, ensure_ascii=False).encode("utf-8"))
            except Exception as e:
                self.send_response(500)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.end_headers()
                self.wfile.write(json.dumps({"ok": False, "message": str(e)}, ensure_ascii=False).encode("utf-8"))

        elif parsed.path == "/export-pdf":
            # 同一时刻只允许一个导出任务（Playwright 起了浏览器，并发会互相拖慢/抢端口）
            if not _EXPORT_LOCK.acquire(blocking=False):
                self.send_response(429)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                self.wfile.write(json.dumps(
                    {"ok": False, "message": "已有一个导出任务在生成中，请稍等"},
                    ensure_ascii=False).encode("utf-8"))
                return
            try:
                ok, payload = run_pdf_export()
                self.send_response(200 if ok else 500)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                body = {"ok": ok}
                body.update(payload or {})
                self.wfile.write(json.dumps(body, ensure_ascii=False).encode("utf-8"))
            except Exception as e:
                try:
                    self.send_response(500)
                    self.send_header("Content-Type", "application/json; charset=utf-8")
                    self.send_header("Access-Control-Allow-Origin", "*")
                    self.end_headers()
                    self.wfile.write(json.dumps(
                        {"ok": False, "message": str(e)}, ensure_ascii=False).encode("utf-8"))
                except Exception:
                    pass
            finally:
                _EXPORT_LOCK.release()
        else:
            self.send_response(404)
            self.end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    # ===== 安全权益看板 只读暴露 =====
    def _serve_traffic_file(self, root, rel_path, extra_inject=""):
        """从 root 只读返回单个文件，带路径穿越防护；失败一律 404。"""
        rel = unquote(rel_path)  # 解码 %E5%AE%89... 之类的中文/特殊字符
        rel = rel.replace("\\", "/")
        rel = posixpath.normpath(rel)
        if rel.startswith("/") or ".." in rel.split("/") or rel in ("", "."):
            self.send_error(404, "Not Found")
            return
        full = os.path.normpath(os.path.join(root, rel))
        root_norm = os.path.normpath(root)
        if full != root_norm and not full.startswith(root_norm + os.sep):
            self.send_error(404, "Not Found")
            return
        if not os.path.isfile(full):
            self.send_error(404, "Not Found")
            return
        try:
            with open(full, "rb") as f:
                data = f.read()
        except Exception:
            self.send_error(404, "Not Found")
            return
        # 安全权益看板 HTML 内硬编码了 data.js?09-25-xxxx 版本串，浏览器会缓存导致拿不到最新数据。
        # 这里把版本串改写成带时间戳的 ?t=，配合下面的 no-store，保证每次都拉最新 data.js。
        # 同时修复两个问题：
        #   1) xlsx 库引用指向不存在的 兴达丨交通安全行为看板_files/ 文件夹（404）→ 改到真实存在的库；
        #   2) 注入 CSS 隐藏骑手维度 tab（内嵌场景只需站维度）。
        ctype = self.guess_type(full)
        if ctype == "text/html":
            ctype = "text/html; charset=utf-8"
        elif ctype in ("application/javascript", "text/javascript", None) or full.lower().endswith(".js"):
            ctype = "application/javascript; charset=utf-8"
        if full.lower().endswith(".html"):
            try:
                text = data.decode("utf-8")
                text = _re.sub(r"data\.js\?[^\"')\s>]+", "data.js?t=" + str(int(time.time())), text)
                text = _re.sub(
                    r"\.?/?兴达丨交通安全行为看板_files/xlsx\.full\.min\.js\.下载",
                    "/equity-board/xlsx.full.min.js",
                    text,
                )
                # 内嵌场景：隐藏骑手维度 tab + 标题头/tab栏/KPI卡片与大区卡片（只留筛选和站维度明细表）。
                # 注意：这是代理内存改写，D:\兴达数据库 原看板文件不受影响。
                # 同时隐藏站长评级看板的 #summary-cards-rating / #summary-cards-clothing（内嵌只看站维度明细表）。
                inject = ('<style>.tab-item[data-tab="rider"],'
                          '.tab-item[data-tab="speed-rider"]{display:none!important}'
                          '.header,.tab-bar,'
                          '#summary-cards-equity,#summary-cards-rating,#summary-cards-clothing'
                          '{display:none!important}</style>')
                if extra_inject:
                    inject += extra_inject
                if "<head>" in text:
                    text = text.replace("<head>", "<head>" + inject, 1)
                else:
                    text = inject + text
                data = text.encode("utf-8")
            except Exception:
                pass
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _serve_slim_data_js(self):
        """返回站维度精简版 data.js（no-store，保证数据更新后立即可见）。"""
        try:
            with open(EQUITY_SLIM_JS, "rb") as f:
                data = f.read()
        except Exception:
            self.send_error(404, "Not Found")
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/javascript; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _serve_cached_file(self, root, rel_path):
        """只读返回单个文件（不改写），带长缓存；用于体积大、几乎不变的文件（如 36MB 的 data_excluded.js）。"""
        rel = unquote(rel_path).replace("\\", "/")
        rel = posixpath.normpath(rel)
        if rel.startswith("/") or ".." in rel.split("/") or rel in ("", "."):
            self.send_error(404, "Not Found")
            return
        full = os.path.normpath(os.path.join(root, rel))
        root_norm = os.path.normpath(root)
        if full != root_norm and not full.startswith(root_norm + os.sep):
            self.send_error(404, "Not Found")
            return
        if not os.path.isfile(full):
            self.send_error(404, "Not Found")
            return
        try:
            with open(full, "rb") as f:
                data = f.read()
        except Exception:
            self.send_error(404, "Not Found")
            return
        ctype = self.guess_type(full)
        if full.lower().endswith(".js"):
            ctype = "application/javascript; charset=utf-8"
        elif ctype in (None,):
            ctype = "application/octet-stream"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "public, max-age=3600")
        self.end_headers()
        self.wfile.write(data)

    def _serve_nostore_file(self, root, rel_path):
        """只读返回单个文件，no-store（保证每次拉最新），带路径穿越防护；失败一律 404。"""
        rel = unquote(rel_path).replace("\\", "/")
        rel = posixpath.normpath(rel)
        if rel.startswith("/") or ".." in rel.split("/") or rel in ("", "."):
            self.send_error(404, "Not Found")
            return
        full = os.path.normpath(os.path.join(root, rel))
        root_norm = os.path.normpath(root)
        if full != root_norm and not full.startswith(root_norm + os.sep):
            self.send_error(404, "Not Found")
            return
        if not os.path.isfile(full):
            self.send_error(404, "Not Found")
            return
        try:
            with open(full, "rb") as f:
                data = f.read()
        except Exception:
            self.send_error(404, "Not Found")
            return
        ctype = self.guess_type(full)
        if full.lower().endswith(".js"):
            ctype = "application/javascript; charset=utf-8"
        elif full.lower().endswith(".html"):
            ctype = "text/html; charset=utf-8"
        elif ctype in (None,):
            ctype = "application/octet-stream"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _serve_penalty_board(self):
        """履约项目看板整页只读透出（内存改写，原文件不动）：
        1) 绝对路径资源改写到本服务路由（履约项目 js → /penalty-board/<name> 白名单；
           交通安全 data.js → /equity-board/data.js 站维度精简版；_libs → /_libs/）；
        2) 内嵌场景隐藏顶部导航/主tab栏/iframe内KPI卡片（周报看板 complianceTotal 已展示 KPI），
           并自动切到 履约安全检查 → 履约达成处罚-周度 子面板。"""
        full = os.path.join(PENALTY_PROJECT_DIR, PENALTY_BOARD_HTML)
        try:
            with open(full, "rb") as f:
                text = f.read().decode("utf-8")
        except Exception:
            self.send_error(404)
            return
        # 🔴 必须容忍 ?v=版本戳：2026-11-09 给 box_rider_data.js / penalty_weekly.js 加了
        #   ?v=YYYYMMDDHHMM，旧正则要求 .js 后紧跟引号 → 带戳的 src 原样留在页面里，
        #   在 http 语境下被解析成 /penalty-board/D:/兴达数据库/... → 404 → 处罚表整表空。
        text = _re.sub(r'src="D:/兴达数据库/履约项目/([^"?]+\.js)(\?[^"]*)?"',
                       lambda m: 'src="/penalty-board/%s%s"' % (m.group(1), m.group(2) or ''), text)
        # 交通安全站维度精简版：同样容忍 ?v= 版本戳
        text = _re.sub(r'src="D:/兴达数据库/交通安全行为看板/data\.js(\?[^"]*)?"',
                       r'src="/equity-board/data.js\1"', text)
        text = _re.sub(r'src="\.\./_libs/([^"]+)"', r'src="/_libs/\1"', text)
        inject = (
            '<style>.header,.tab-bar,#summary-cards-penalty-week,#summary-cards-penalty-month'
            '{display:none!important}'
            '#panel-safety > .sub-tab-bar{display:none!important}</style>'
            # 2026-10-11 加固：switchTab 与 switchSafetySub 拆成独立 try（此前 switchTab 渲染
            # 巡检子页读缺失数据抛错会把整个 try 块打断，导致永远停在默认的巡检平台子页）；
            # 并在切换后校验实际激活子页，未落到 penalty-week 则有限次重试。
            '<script>(function(){var n=0;function go(){n++;'
            'if(typeof switchTab!=="function"||typeof switchSafetySub!=="function"){'
            'if(n<40)setTimeout(go,300);return;}'
            'try{switchTab("safety");}catch(e){}'
            'try{switchSafetySub("penalty-week");}catch(e){}'
            'var act=document.querySelector(\'#panel-safety [data-csub].active\');'
            'var pnl=document.getElementById("sub-penalty-week");'
            'if(!act||act.getAttribute("data-csub")!=="penalty-week"'
            '||!pnl||!pnl.classList.contains("active")){'
            'if(n<40)setTimeout(go,500);}}'
            'if(document.readyState==="complete"){setTimeout(go,150);}'
            'else{window.addEventListener("load",function(){setTimeout(go,150);});}})();</script>'
        )
        if "<head>" in text:
            text = text.replace("<head>", "<head>" + inject, 1)
        else:
            text = inject + text
        data = text.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        # 健康证清空共享状态读取（2026-11-16）：周报看板加载履约数据时同步扣减口径
        if path == "/api/penalty-hc-clear":
            state = {"cleared": False, "stamp": "", "kind": "week", "at": ""}
            try:
                if os.path.isfile(HC_CLEAR_STATE_FILE):
                    with open(HC_CLEAR_STATE_FILE, "r", encoding="utf-8") as f:
                        state = json.load(f)
            except Exception:
                pass
            body = json.dumps(state, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
            return
        # 履约分组表头日期共享状态读取（2026-11-22）
        if path == "/api/penalty-group-dates":
            state = {"week": {}, "month": {}, "at": ""}
            try:
                if os.path.isfile(GROUP_DATES_STATE_FILE):
                    with open(GROUP_DATES_STATE_FILE, "r", encoding="utf-8") as f:
                        state = json.load(f)
            except Exception:
                pass
            body = json.dumps(state, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
            return
        # 安全权益看板（交通安全分组）只读透出
        if path in ("/equity-board", "/equity-board/"):
            self._serve_traffic_file(TRAFFIC_BOARD_DIR, "安全权益看板.html")
            return
        if path.startswith("/equity-board/"):
            rel = path[len("/equity-board/"):]
            rel_dec = unquote(rel).replace("\\", "/")
            # ASCII 别名（2026-09-27）：主页 iframe 改用 ASCII 文件名，公网静态托管直接命中同名文件；
            # 本地则映射回 D:\兴达数据库 原中文名文件，两边同路径、行为一致。
            if rel_dec == "index.html":
                self._serve_traffic_file(TRAFFIC_BOARD_DIR, "安全权益看板.html")
                return
            if rel_dec == "rating.html":
                self._serve_traffic_file(TRAFFIC_BOARD_DIR, "站长安全评级看板.html")
                return
            # 护航服装数据源（36MB），应从其真实目录透出（交通安全看板目录下无此子目录）
            if rel_dec.startswith("护航服装/"):
                self._serve_cached_file(HUHU_FU_DIR, rel[len("护航服装/"):])
                return
            # data.js 走站维度精简版（不含全量骑手明细）；生成失败则回退原版
            if rel_dec == "data.js":
                if _ensure_equity_slim() and os.path.isfile(EQUITY_SLIM_JS):
                    self._serve_slim_data_js()
                    return
            # 项目目录兜底：公网静态托管所需的 ASCII 落库文件（escort_slim.js / xlsx 等）
            # 本地也能直接命中，保证本地与公网看到的内容一致
            local_eq = os.path.join(PROJECT_DIR, "equity-board", rel_dec)
            if os.path.isfile(local_eq) and not rel_dec.endswith(".html"):
                self._serve_nostore_file(os.path.join(PROJECT_DIR, "equity-board"), rel_dec)
                return
            self._serve_traffic_file(TRAFFIC_BOARD_DIR, rel)
            return
        # 护航服装数据源（36MB data_excluded.js）：只读透出 + 缓存，避免每次重传
        if path.startswith("/护航服装/"):
            self._serve_cached_file(HUHU_FU_DIR, path[len("/护航服装/"):])
            return
        # 保险赔付补贴监控（保险分组）只读透出：实时加载工作台真身 + 最新数据
        if path in ("/insurance-live", "/insurance-live/"):
            self._serve_nostore_file(INSURANCE_DIR, INSURANCE_V3)
            return
        if path.startswith("/insurance-live/"):
            self._serve_nostore_file(INSURANCE_DIR, path[len("/insurance-live/"):])
            return
        # 交通安全四项-站维度（保险V3「交通安全四项」维度内嵌）：透出工作台真身看板。
        # 注意：这里 data.js 走全量真身（与工作台同一文件，数据天然同步），
        # 与 /equity-board/data.js 的站维度精简版不同——四项站维度表由全量骑手明细聚合，精简版会算不出。
        if path in ("/four-board", "/four-board/"):
            self._serve_traffic_file(TRAFFIC_BOARD_DIR, "骑手交通行为明细看板.html",
                                     extra_inject=_FOUR_FILTER_INJECT)
            return
        if path.startswith("/four-board/"):
            rel = unquote(path[len("/four-board/"):])
            if rel.replace("\\", "/") in ("骑手交通行为明细看板.html", "index.html"):
                self._serve_traffic_file(TRAFFIC_BOARD_DIR, rel,
                                         extra_inject=_FOUR_FILTER_INJECT)
            else:
                self._serve_traffic_file(TRAFFIC_BOARD_DIR, rel)
            return
        # 履约达成处罚周度（履约项目看板）只读透出：绝不改写原工作台任何文件
        if path in ("/penalty-board", "/penalty-board/"):
            self._serve_penalty_board()
            return
        if path.startswith("/penalty-board/"):
            rel = unquote(path[len("/penalty-board/"):])
            # 仅白名单数据 js 可透出，防目录穿越
            if rel in PENALTY_JS_WHITELIST:
                self._serve_nostore_file(PENALTY_PROJECT_DIR, rel)
                return
            self.send_error(404)
            return
        # 共享前端库（html2canvas 等导出用），只读透出
        if path.startswith("/_libs/"):
            self._serve_traffic_file(TRAFFIC_LIBS_DIR, path[len("/_libs/"):])
            return
        # 🔴 2026-12-07：首页固定读 index_local.html（干净的本地实时源）。
        # 根 index.html / 安全数据周报看板.html 是公网镜像/历史副本，被 publicize_index 注入
        # __PUBLIC_STATIC + 固定 __PUB_VER → 本地误走公网缓存链路，数据不实时。
        # 本地源走 ?t=Date.now() + no-store，每次读盘最新；公网仍从本地源生成静态版。
        if path in ('/', '/index.html', '/index_local.html', '/安全数据周报看板.html'):
            rel = 'index_local.html' if path != '/安全数据周报看板.html' else '安全数据周报看板.html'
            self._serve_nostore_file(PROJECT_DIR, rel)
            return
        # 其余走原有静态服务（本项目的 data/ 等）
        super().do_GET()


# ===== 8770 M盘BI注入服务看门狗（2026-10-06）=====
# 保险V3看板「从M盘更新BI数据」依赖 127.0.0.1:8770 注入服务。该服务此前仅靠
# HKCU Run/双击bat 拉起，掉线后无人兜底。8421 是开机自启的持久进程，由它每60s
# 探测 8770，掉线即以 DETACHED+DEVNULL 拉起（子进程随 8421 常驻，不被会话回收）。
_MBI_PYW = r"D:\兴达数据库\py_env\Scripts\pythonw.exe"
_MBI_SRV = r"D:\兴达数据库\bi_insurance\_bi_m_service.py"


def _mbi_alive():
    """探测 8770 是否有进程监听。"""
    try:
        s = socket.create_connection(("127.0.0.1", 8770), timeout=1.5)
        s.close()
        return True
    except OSError:
        return False


def _mbi_start():
    """拉起 8770 注入服务（DETACHED_PROCESS|NEW_GROUP|NO_WINDOW + DEVNULL 三件套）。"""
    if not (os.path.isfile(_MBI_PYW) and os.path.isfile(_MBI_SRV)):
        return
    try:
        flags = 0x00000008 | 0x00000200 | 0x08000000
        si = subprocess.STARTUPINFO()
        si.dwFlags = subprocess.STARTF_USESHOWWINDOW
        subprocess.Popen([_MBI_PYW, _MBI_SRV], cwd=os.path.dirname(_MBI_SRV),
                         creationflags=flags, startupinfo=si,
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL)
        print("[watchdog] 8770 掉线，已重新拉起 M盘BI注入服务")
    except Exception as e:
        print("[watchdog] 拉起 8770 失败: %r" % e)


def _mbi_watchdog():
    time.sleep(20)  # 等本服务先稳定
    while True:
        try:
            if not _mbi_alive():
                _mbi_start()
        except Exception:
            pass
        time.sleep(60)


# ===== 可视化大屏数据自动重建（2026-10-06 实时化）=====
# 上游任一源文件（交通安全/履约/护航/地图/理赔/BI latest/保费/data_center）更新后，
# 60 秒内自动跑 node build_screen_data.js 重建 _大屏数据.js；
# 大屏页面自身每 60s 轮询拉取新数据热渲染 → 形成实时闭环。
# 只读源文件 + 只写大屏自己的 _大屏数据.js，不碰 8768/定时任务/抓取链路。
_XD_ROOT     = r"D:\兴达数据库"
_SCREEN_DIR  = os.path.join(_XD_ROOT, "可视化大屏")
_SCREEN_OUT  = os.path.join(_SCREEN_DIR, "_大屏数据.js")
_SCREEN_SRCS = [
    os.path.join(_XD_ROOT, "交通安全行为看板", "data.js"),
    os.path.join(_XD_ROOT, "履约项目", "data.js"),
    os.path.join(_XD_ROOT, "护航服装", "data.js"),
    os.path.join(_XD_ROOT, "全国站点地图", "data.js"),
    os.path.join(_XD_ROOT, "美团保险", "insurance_data.js"),
    os.path.join(_XD_ROOT, "骑手保障补贴", "bi_data", "latest.json"),
    os.path.join(_XD_ROOT, "bi_insurance", "premium_latest.json"),
    os.path.join(_XD_ROOT, "data_center.json"),
    # ---- 第二屏（项目总览）新增源 ----
    os.path.join(_XD_ROOT, "在职骑手详情", "health_cert_data.js"),
    os.path.join(_XD_ROOT, "履约项目", "充换电血压_data.js"),
    os.path.join(_XD_ROOT, "履约项目", "box_rider_data.js"),
    os.path.join(_XD_ROOT, "履约项目", "knife_rider_data.js"),
    os.path.join(_XD_ROOT, "履约项目", "morning_review_data.js"),
    os.path.join(_XD_ROOT, "履约项目", "penalty_weekly.js"),
    os.path.join(_XD_ROOT, "110工单", "110_data.js"),
    os.path.join(_XD_ROOT, "考核文件库", "checkup_files_data.js"),
]
_SCREEN_STATE = {"fail_until": 0.0}
_NODE_CANDIDATES = [
    r"C:\nodejs\node-v20.19.2-win-x64\node.exe",
]


def _find_node():
    for p in _NODE_CANDIDATES:
        if os.path.isfile(p):
            return p
    try:
        import glob as _glob
        hits = _glob.glob(os.path.join(os.path.expanduser("~"), ".workbuddy",
                                       "binaries", "node", "versions", "*", "node.exe"))
        if hits:
            return sorted(hits)[-1]
    except Exception:
        pass
    return None


def _screen_srcs_fresh():
    """上游是否有比 _大屏数据.js 更新的源文件；返回 (bool, newest_mtime)。"""
    try:
        out_m = os.path.getmtime(_SCREEN_OUT)
    except OSError:
        return True, 0.0
    newest = 0.0
    for f in _SCREEN_SRCS:
        try:
            m = os.path.getmtime(f)
        except OSError:
            continue
        newest = max(newest, m)
    return newest > out_m + 2, newest  # 2s 容差


def _screen_rebuild():
    node = _find_node()
    if not node:
        return
    try:
        flags = 0x08000000  # CREATE_NO_WINDOW
        r = subprocess.run([node, "build_screen_data.js"], cwd=_SCREEN_DIR,
                           capture_output=True, text=True, timeout=180,
                           creationflags=flags)
        if r.returncode == 0:
            print("[screen] 大屏数据已自动重建: " + (r.stdout or "").strip().splitlines()[-1][:120])
        else:
            _SCREEN_STATE["fail_until"] = time.time() + 300
            print("[screen] 重建失败(退出码 %s)，5 分钟后再试: %s" % (r.returncode, (r.stderr or "")[:150]))
    except Exception as e:
        _SCREEN_STATE["fail_until"] = time.time() + 300
        print("[screen] 重建异常: %r" % e)


def _screen_watchdog():
    time.sleep(35)  # 错开 8770 看门狗首拍
    while True:
        try:
            if time.time() >= _SCREEN_STATE["fail_until"]:
                fresh, _ = _screen_srcs_fresh()
                if fresh:
                    _screen_rebuild()
        except Exception:
            pass
        time.sleep(60)


if __name__ == "__main__":
    # 端口可用参数覆盖：python server.py [lan] [端口]，默认 8421
    # 使用 ThreadingHTTPServer 支持多连接并发（避免被 WorkBuddy/Edge 等长连接阻塞）
    import threading
    threading.Thread(target=_mbi_watchdog, daemon=True).start()
    threading.Thread(target=_screen_watchdog, daemon=True).start()
    import re
    port = 8421
    bind_host = "127.0.0.1"
    for arg in sys.argv[1:]:
        if arg.lower() == "lan":
            bind_host = "0.0.0.0"
        elif re.fullmatch(r"\d+", arg):
            port = int(arg)
    PORT = port
    local_ip = get_local_ip()
    print(f"\n{'='*50}")
    print(f"  安全数据周报看板 - 本地服务器")
    print(f"{'='*50}")
    print(f"\n  本机访问:   http://localhost:{PORT}")
    if bind_host == "0.0.0.0":
        print(f"  局域网访问: http://{local_ip}:{PORT}")
    else:
        print(f"  (当前仅本机访问，局域网开放请运行: python server.py lan)")
    print(f"\n  [同步到公网] 按钮可一键推送 GitHub")
    print(f"  按 Ctrl+C 停止服务器")
    print(f"{'='*50}\n")

    # 使用 ThreadingHTTPServer 支持多连接并发（避免单线程被长连接阻塞导致其他浏览器被拒）
    server = http.server.ThreadingHTTPServer((bind_host, PORT), SyncHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n服务器已停止。")
        server.server_close()
