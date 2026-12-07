
// ===== Zoom Controls =====
let currentZoom = 1;
const ZOOM_STEP = 0.1;
const ZOOM_MIN = 0.3;
const ZOOM_MAX = 2;

function updateZoom() {
    const wrapper = document.getElementById('pageWrapper');
    if (wrapper) {
        wrapper.style.transform = 'scale(' + currentZoom + ')';
    }
    document.getElementById('zoomLevel').textContent = Math.round(currentZoom * 100) + '%';
}

function zoomIn() {
    if (currentZoom < ZOOM_MAX) {
        currentZoom = Math.min(ZOOM_MAX, currentZoom + ZOOM_STEP);
        updateZoom();
    }
}

function zoomOut() {
    if (currentZoom > ZOOM_MIN) {
        currentZoom = Math.max(ZOOM_MIN, currentZoom - ZOOM_STEP);
        updateZoom();
    }
}

function zoomReset() {
    currentZoom = 1;
    updateZoom();
}

// Ctrl+Scroll to zoom
document.addEventListener('wheel', function(e) {
    if (e.ctrlKey) {
        e.preventDefault();
        if (e.deltaY < 0) {
            zoomIn();
        } else {
            zoomOut();
        }
    }
}, { passive: false });

// ===== Screenshot =====
function takeScreenshot() {
    const btn = document.getElementById('screenshotBtn');
    btn.disabled = true;
    btn.textContent = '截图中...';
    
    // Get the active tab panel for the screenshot
    const activePanel = document.querySelector('.tab-panel.active');
    const target = activePanel || document.getElementById('pageWrapper');
    
    html2canvas(target, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#f0f4f8',
        logging: false
    }).then(function(canvas) {
        // Convert to blob and download
        canvas.toBlob(function(blob) {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const activeTab = document.querySelector('.tab-btn.active');
            const tabName = activeTab ? activeTab.textContent : '看板';
            a.download = '安全权益周报_' + tabName + '_' + new Date().toISOString().slice(0,10) + '.png';
            a.href = url;
            a.click();
            URL.revokeObjectURL(url);
            btn.disabled = false;
            btn.textContent = '截图';
            showToast('截图已保存', 'success');
        }, 'image/png');
    }).catch(function(err) {
        console.error('Screenshot failed:', err);
        btn.disabled = false;
        btn.textContent = '截图';
        showToast('截图失败，请重试', 'error');
    });
}

// ===== Data Store =====
const store = { safety: [], rating: [], compliance: [], accident: [], detailData: {} };

// ===== Utility =====
function pct(v) {
    if (v === '' || v === '-' || v === undefined || v === null) return '-';
    const n = parseFloat(v);
    if (isNaN(n)) return '-';
    return n <= 1 ? (n * 100).toFixed(2) + '%' : n.toFixed(2) + '%';
}
function pctShort(v) {
    if (v === '' || v === '-' || v === undefined || v === null) return '-';
    const n = parseFloat(v);
    if (isNaN(n)) return '-';
    return n <= 1 ? (n * 100).toFixed(1) + '%' : n.toFixed(1) + '%';
}
function num(v, d) {
    if (v === '' || v === '-' || v === undefined || v === null) return '-';
    const n = parseFloat(v);
    if (isNaN(n)) return '-';
    return d !== undefined ? n.toFixed(d) : n.toLocaleString();
}
function money(v) {
    if (v === '' || v === '-' || v === undefined || v === null) return '-';
    const n = parseFloat(v);
    if (isNaN(n) || n === 0) return '-';
    return '¥' + n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function rateBadge(rate, target, direction) {
    if (rate === '' || rate === '-' || rate === undefined) return '<span class="badge badge-info">-</span>';
    const r = parseFloat(rate);
    if (isNaN(r)) return '<span class="badge badge-info">-</span>';
    const norm = r > 1 ? r / 100 : r;
    let cls;
    if (direction === 'higher') cls = norm >= target ? 'badge-good' : norm >= target * 0.95 ? 'badge-warn' : 'badge-bad';
    else cls = norm <= target ? 'badge-good' : norm <= target * 1.1 ? 'badge-warn' : 'badge-bad';
    return '<span class="badge ' + cls + '">' + pct(rate) + '</span>';
}
function weekCell(v, target, direction) {
    if (v === '' || v === '-' || v === undefined || v === null) return '<span style="color:var(--text-lighter)">-</span>';
    const n = parseFloat(v);
    if (isNaN(n)) return '<span style="color:var(--text-lighter)">-</span>';
    // If target/direction provided, apply color coding same as rateBadge
    if (target !== undefined && direction !== undefined) {
        const norm = n > 1 ? n / 100 : n;
        let cls;
        if (direction === 'higher') cls = norm >= target ? 'badge-good' : norm >= target * 0.95 ? 'badge-warn' : 'badge-bad';
        else cls = norm <= target ? 'badge-good' : norm <= target * 1.1 ? 'badge-warn' : 'badge-bad';
        return '<span class="badge ' + cls + '">' + pctShort(v) + '</span>';
    }
    return '<span class="week-cell">' + pctShort(v) + '</span>';
}
function esc(s) { return s === undefined || s === null ? '' : String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function toast(msg, type) {
    const el = document.createElement('div');
    el.className = 'toast toast-' + (type || 'success');
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity 0.3s'; setTimeout(() => el.remove(), 300); }, 3000);
}

// ===== Column Filter System =====
const colFilterState = {}; // { tableId: { colIdx: Set(allowedValues) } }

function initColFilters(tableId) {
    const table = document.getElementById(tableId);
    if (!table) return;
    const ths = table.querySelectorAll('thead th');
    colFilterState[tableId] = {};
    ths.forEach((th, colIdx) => {
        const wrap = document.createElement('span');
        wrap.className = 'col-filter-wrap';
        const btn = document.createElement('button');
        btn.className = 'col-filter-btn';
        btn.innerHTML = '▼';
        btn.title = '筛选';
        wrap.appendChild(btn);
        th.appendChild(wrap);
        btn.addEventListener('click', function(e) {
            e.stopPropagation();
            showColFilterDropdown(tableId, colIdx, btn);
        });
    });
}

function showColFilterDropdown(tableId, colIdx, btn) {
    // Close any existing dropdown
    document.querySelectorAll('.col-filter-dropdown').forEach(d => d.remove());
    const table = document.getElementById(tableId);
    const rows = table.querySelectorAll('tbody tr');
    // Collect unique values
    const values = new Set();
    rows.forEach(r => {
        if (r.style.display === 'none') return; // skip hidden rows from other filters
        const td = r.children[colIdx];
        if (td) {
            const txt = td.textContent.trim();
            if (txt) values.add(txt);
        }
    });
    const sorted = [...values].sort();
    const current = colFilterState[tableId][colIdx] || null;
    const isFiltered = current !== null;

    const dropdown = document.createElement('div');
    dropdown.className = 'col-filter-dropdown';

    // Define close handler early so it can be referenced in button handlers
    let closeHandler = null;

    // All option
    const allItem = document.createElement('div');
    allItem.className = 'cf-item all-item' + (!isFiltered ? ' checked' : '');
    allItem.innerHTML = '<span class="cf-check">☑</span> 全部';
    allItem.addEventListener('click', function(e) {
        e.stopPropagation();
        e.preventDefault();
        // Clear filter for this column
        if (colFilterState[tableId]) {
            delete colFilterState[tableId][colIdx];
        }
        // Apply filters
        applyColFilters(tableId);
        // Update button state
        btn.classList.remove('active');
        // Close dropdown
        if (dropdown && dropdown.parentNode) {
            dropdown.remove();
        }
        // Remove close handler
        if (closeHandler) {
            document.removeEventListener('click', closeHandler);
        }
    });
    dropdown.appendChild(allItem);

    // Individual values
    sorted.forEach(v => {
        const item = document.createElement('div');
        const checked = !isFiltered || current.has(v);
        item.className = 'cf-item' + (checked ? ' checked' : '');
        item.innerHTML = '<span class="cf-check">' + (checked ? '☑' : '☐') + '</span> ' + esc(v);
        item.dataset.value = v;
        item.addEventListener('click', () => {
            const check = item.querySelector('.cf-check');
            if (check.textContent === '☑') {
                check.textContent = '☐';
                item.classList.remove('checked');
            } else {
                check.textContent = '☑';
                item.classList.add('checked');
            }
        });
        dropdown.appendChild(item);
    });

    // Actions
    const actions = document.createElement('div');
    actions.className = 'cf-actions';
    const okBtn = document.createElement('button');
    okBtn.className = 'cf-ok';
    okBtn.textContent = '确定';
    okBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const checkedItems = dropdown.querySelectorAll('.cf-item:not(.all-item).checked');
        if (checkedItems.length === sorted.length || checkedItems.length === 0) {
            delete colFilterState[tableId][colIdx];
            btn.classList.remove('active');
        } else {
            const allowed = new Set();
            checkedItems.forEach(ci => { allowed.add(ci.dataset.value); });
            colFilterState[tableId][colIdx] = allowed;
            btn.classList.add('active');
        }
        applyColFilters(tableId);
        dropdown.remove();
    });
    const clearBtn = document.createElement('button');
    clearBtn.className = 'cf-clear';
    clearBtn.textContent = '清除';
    clearBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        e.preventDefault();
        // Clear filter for this column
        if (colFilterState[tableId]) {
            delete colFilterState[tableId][colIdx];
        }
        // Update button state
        btn.classList.remove('active');
        // Apply filters
        applyColFilters(tableId);
        // Close dropdown
        if (dropdown && dropdown.parentNode) {
            dropdown.remove();
        }
        // Remove close handler
        if (closeHandler) {
            document.removeEventListener('click', closeHandler);
        }
    });
    actions.appendChild(okBtn);
    actions.appendChild(clearBtn);
    dropdown.appendChild(actions);

    // Append to body and position at button
    document.body.appendChild(dropdown);
    const rect = btn.getBoundingClientRect();
    const ddRect = dropdown.getBoundingClientRect();
    const ddWidth = ddRect.width || 160;
    const ddHeight = ddRect.height || 360;
    
    let top = rect.bottom + 4;
    let left = rect.left;
    
    // Adjust horizontal position
    if (left + ddWidth > window.innerWidth) left = window.innerWidth - ddWidth - 8;
    if (left < 0) left = 4;
    
    // Adjust vertical position - if not enough space below, show above
    if (top + ddHeight > window.innerHeight) {
        top = rect.top - ddHeight - 4;
        // If still not enough space, clamp to viewport
        if (top < 8) top = 8;
    }
    
    dropdown.style.top = top + 'px';
    dropdown.style.left = left + 'px';

    // Close on outside click
    closeHandler = function(e) {
        if (!dropdown.contains(e.target) && e.target !== btn) {
            dropdown.remove();
            document.removeEventListener('click', closeHandler);
        }
    };
    setTimeout(() => document.addEventListener('click', closeHandler), 0);
}

function updateStickyLeft(tableId) {
    const table = document.getElementById(tableId);
    if (!table) return;
    const ths = table.querySelectorAll('thead .sticky-col');
    let offset = 0;
    ths.forEach(th => {
        th.style.left = offset + 'px';
        // Set same left on corresponding tbody cells
        const colIdx = [...th.parentElement.children].indexOf(th);
        table.querySelectorAll('tbody tr').forEach(tr => {
            const td = tr.children[colIdx];
            if (td) td.style.left = offset + 'px';
        });
        offset += th.offsetWidth;
    });
}

function applyColFilters(tableId) {
    const table = document.getElementById(tableId);
    const rows = table.querySelectorAll('tbody tr');
    const filters = colFilterState[tableId] || {};
    const filterCols = Object.keys(filters).map(Number);
    rows.forEach(r => {
        if (!filterCols.length) { r.style.display = ''; return; }
        let show = true;
        filterCols.forEach(colIdx => {
            const allowed = filters[colIdx];
            const td = r.children[colIdx];
            if (td && !allowed.has(td.textContent.trim())) show = false;
        });
        r.style.display = show ? '' : 'none';
    });
}

// Close dropdowns on scroll within table-wrap
document.addEventListener('scroll', function(e) {
    if (e.target.classList && e.target.classList.contains('table-wrap')) {
        document.querySelectorAll('.col-filter-dropdown').forEach(d => d.remove());
    }
}, true);

// ===== Data Processing =====
// Convert Excel serial number to date string (M/D format)
function excelSerialToDate(serial) {
    if (!serial || typeof serial !== 'number' || serial < 40000) return '';
    // Use UTC to avoid timezone issues
    const base = new Date(Date.UTC(1899, 11, 30)); // Excel epoch
    const d = new Date(base.getTime() + serial * 86400000);
    return (d.getUTCMonth() + 1) + '/' + d.getUTCDate();
}

// Extract day labels from raw data header row
function extractDayLabels(raw, colIndices) {
    if (!raw || raw.length < 2) return [];
    const subHeader = raw[1]; // Row 1 contains the date serial numbers
    return colIndices.map(i => {
        const val = subHeader[i];
        if (typeof val === 'number' && val > 40000) {
            return excelSerialToDate(val);
        }
        return '';
    });
}

// Get dynamic last 7 days labels (TODAY()-7 to TODAY()-1)
function getLast7DaysLabels() {
    const labels = [];
    const today = new Date();
    for (let i = 7; i >= 1; i--) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        labels.push((d.getMonth() + 1) + '/' + d.getDate());
    }
    return labels;
}

// Extract day labels from JSON header row (row index 1), so labels always align with actual data columns
function extractDayLabelsFromHeader(raw, start, count) {
    const header = (raw && raw[1]) ? raw[1] : [];
    const labels = [];
    for (let i = 0; i < count; i++) {
        let v = header[start + i];
        if (v === undefined || v === null || v === '') { labels.push(''); continue; }
        if (typeof v === 'number' && v > 20000 && v < 60000) {
            const d = new Date(Math.round((v - 25569) * 86400 * 1000));
            labels.push((d.getMonth() + 1) + '/' + d.getDate());
        } else {
            labels.push(String(v).trim());
        }
    }
    // If header has no usable labels, fall back to dynamic last-7-days
    if (labels.every(l => l === '')) return getLast7DaysLabels();
    return labels;
}

// Safety: cols 0-3=region, 4=score, 5=helmet rate, 7-11=helmet weeks, 13-19=helmet days, 21=speed rate, 23-27=speed weeks, 29-35=speed days
// 戴盔系带率得分：=IF(rate>=0.97,0,IF(rate>0.92,(rate-0.92)*10-0.5,-0.5))
function calcHelmetScore(rate) {
    if (rate === '' || rate === '-' || rate === undefined || rate === null) return undefined;
    const v = parseFloat(rate);
    if (isNaN(v)) return undefined;
    if (v >= 0.97) return 0;
    if (v > 0.92) return (v - 0.92) * 10 - 0.5;
    return -0.5;
}
// 有灯路口超速率得分：=IF(rate<=0.04,0,IF(rate<0.05,(rate-0.04)*(-20),IF(rate=0.05,-0.2,IF(rate<0.075,(rate-0.05)*(-32)-0.2,-1))))
function calcSpeedScore(rate) {
    if (rate === '' || rate === '-' || rate === undefined || rate === null) return undefined;
    const v = parseFloat(rate);
    if (isNaN(v)) return undefined;
    if (v <= 0.04) return 0;
    if (v < 0.05) return (v - 0.04) * (-20);
    if (v === 0.05) return -0.2;
    if (v < 0.075) return (v - 0.05) * (-32) - 0.2;
    return -1;
}
function processSafety(raw) {
    const result = [];
    // Use day labels from header row (raw[1]) so labels match actual data columns
    const dayLabels = extractDayLabelsFromHeader(raw, 13, 7);
    for (let i = 2; i < raw.length; i++) {
        const r = raw[i];
        if (!r[0] && !r[1] && !r[2] && !r[3]) continue;
        result.push({
            大区: r[0] || '', 分区: r[1] || '', 城市: r[2] || '', 站点: r[3] || '',
            权益得分: r[4], 戴盔系带率: r[5], 戴盔得分: calcHelmetScore(r[5]),
            戴盔周: [r[7], r[8], r[9], r[10], r[11]],
            戴盔日: [r[13], r[14], r[15], r[16], r[17], r[18], r[19]],
            超速率: r[21], 超速得分: calcSpeedScore(r[21]),
            超速周: [r[23], r[24], r[25], r[26], r[27]],
            超速日: [r[29], r[30], r[31], r[32], r[33], r[34], r[35]],
            日标签: dayLabels
        });
    }
    return result;
}

// Rating: 0-3=region, 4=redlight, 5=score, 6-10=rl weeks, 12-18=rl days, 20=reverse, 21=score, 22-26=rv weeks, 28-34=rv days, 36=工装检核率, 37=美团工服率, 38=得分
function processRating(raw) {
    const result = [];
    // Use day labels from header row (raw[1]) so labels match actual data columns
    const dayLabels = extractDayLabelsFromHeader(raw, 12, 7);
    for (let i = 2; i < raw.length; i++) {
        const r = raw[i];
        if (!r[0] && !r[1] && !r[2] && !r[3]) continue;
        result.push({
            大区: r[0] || '', 分区: r[1] || '', 城市: r[2] || '', 站点: r[3] || '',
            闯红灯率: r[4], 闯红灯得分: r[5],
            闯红灯周: [r[6], r[7], r[8], r[9], r[10]],
            闯红灯日: [r[12], r[13], r[14], r[15], r[16], r[17], r[18]],
            里程逆行率: r[20], 逆行得分: r[21],
            逆行周: [r[22], r[23], r[24], r[25], r[26]],
            逆行日: [r[28], r[29], r[30], r[31], r[32], r[33], r[34]],
            工装检核率: r[36], 美团工服率: r[37], 服装得分: r[38],
            日标签: dayLabels
        });
    }
    return result;
}

// Compliance: 0-2=region, 3=total penalty, 4-5=meeting, 6-9=self/supervision, 10-13=disinfect, 14-17=equipment
function processCompliance(raw) {
    const result = [];
    // 定位列名行（大区/分区/区域），兼容单行与双行表头；从列名行下一行开始解析
    let start = 0;
    for (let i = 0; i < raw.length; i++) {
        const r0 = raw[i];
        if (!r0) continue;
        const t0 = String(r0[0] || '').trim(), t2 = String(r0[2] || '').trim();
        if (t0 === '大区' && t2 === '区域') { start = i + 1; break; }
    }
    for (let i = start; i < raw.length; i++) {
        const r = raw[i];
        if (!r) continue;
        if (!r[0] && !r[1] && !r[2]) continue;
        // 兜底跳过残留表头行（含列名：大区/分区/区域 或 大标题）
        const h0 = String(r[0]).trim(), h1 = String(r[1] || '').trim(), h2 = String(r[2] || '').trim();
        if (h0 === '大区' || h2 === '区域' || h1 === '分区' || h0 === '区域' || h0 === '安全事故') continue;
        result.push({
            大区: r[0] || '', 分区: r[1] || '', 区域: r[2] || '',
            甲方预计总罚款: r[3],
            早会驳回数: r[4], 早会罚款: r[5],
            自检驳回: r[6], 自检罚款: r[7],
            督导驳回: r[8], 督导罚款: r[9],
            标准化率: r[10], 标准化不达标罚款: r[11],
            虚假消毒数: r[12], 虚假消毒罚款: r[13],
            装备不合格数: r[14], 装备罚款: r[15],
            装备合规率: r[16], 健康证处罚金额: r[17]
        });
    }
    return result;
}

function processAccident(raw) {
    const result = [];
    // 定位列名行（大区/分区/区域），兼容单行与双行表头；从列名行下一行开始解析
    let start = 0;
    for (let i = 0; i < raw.length; i++) {
        const r0 = raw[i];
        if (!r0) continue;
        const t0 = String(r0[0] || '').trim(), t2 = String(r0[2] || '').trim();
        if (t0 === '大区' && t2 === '区域') { start = i + 1; break; }
    }
    for (let i = start; i < raw.length; i++) {
        const r = raw[i];
        if (!r) continue;
        if (!r[0] && !r[1] && !r[2]) continue;
        // 兜底跳过残留表头行（含列名：大区/分区/区域 或 大标题）
        const h0 = String(r[0]).trim(), h1 = String(r[1] || '').trim(), h2 = String(r[2] || '').trim();
        if (h0 === '大区' || h2 === '区域' || h1 === '分区' || h0 === '区域' || h0 === '安全事故') continue;
        result.push({
            大区: r[0] || '', 分区: r[1] || '', 区域: r[2] || '',
            上报保险数: r[3], 小额事故数: r[4],
            公司承担: r[5], 骑手承担: r[6],
            工单迟报数: r[7], 迟报罚款: r[8],
            保险超时数: r[9], 超时罚款: r[10],
            上周完成单量: r[11], 百万单事故数: r[12],
            小额赔付单均: r[13]
        });
    }
    return result;
}

// ===== Fill hierarchy: Excel has merged cells so child rows inherit parent values =====
function fillHierarchy(data, keys) {
    let prev = {};
    for (const row of data) {
        for (const k of keys) {
            if (row[k] && row[k].trim()) prev[k] = row[k];
            else row[k] = prev[k] || '';
        }
    }
    return data;
}

// 装备不合格数 = 装备不合规明细记录条数（按站点/城市/大区/总公司逐级聚合）
function applyEquipmentDetailCount(compliance, detailRaw) {
    if (!compliance || !Array.isArray(detailRaw) || !detailRaw.length) return;
    // 1) 定位明细表头行（配送站点名称 所在行），从下一行统计每个站点的不合格记录条数
    let start = 0;
    for (let i = 0; i < detailRaw.length; i++) {
        const r = detailRaw[i];
        if (r && String(r[12] || '').trim() === '配送站点名称') { start = i + 1; break; }
    }
    const cnt = {};
    for (let i = start; i < detailRaw.length; i++) {
        const r = detailRaw[i];
        if (!r) continue;
        const site = String(r[12] || '').trim();
        if (!site || site === '配送站点名称') continue;
        cnt[site] = (cnt[site] || 0) + 1;
    }
    const sites = Object.keys(cnt);
    if (!sites.length) return;
    // 2) 建立站点 -> 大区/城市 归属（从履约数据站点行读取，含 fillHierarchy 继承值）
    const siteArea = {}, siteCity = {};
    for (const row of compliance) {
        const name = String(row.区域 || '').trim();
        if (cnt[name] !== undefined) {
            siteArea[name] = String(row.大区 || '').trim();
            const m = name.match(/【(.+?)】/);
            siteCity[name] = m ? m[1] : '';
        }
    }
    const grandTotal = sites.reduce((s, k) => s + cnt[k], 0);
    for (const row of compliance) {
        const area = String(row.区域 || '').trim();
        // 站点行：直接使用该站点的明细条数
        if (cnt[area] !== undefined) { row.装备不合格数 = cnt[area]; continue; }
        // 总公司行：全量明细条数
        if (area === '兴必达（江苏）网络科技有限公司') { row.装备不合格数 = grandTotal; continue; }
        // 城市行（如 西安/洛阳）：该城市下所有站点明细条数合计
        if (sites.some(s => siteCity[s] === area)) {
            let s = 0;
            sites.forEach(k => { if (siteCity[k] === area) s += cnt[k]; });
            row.装备不合格数 = s; continue;
        }
        // 大区/分区小计行（区域===分区）：该大区下所有站点明细条数合计
        if (area && String(row.分区 || '').trim() === area) {
            const a = String(row.大区 || '').trim();
            let s = 0;
            sites.forEach(k => { if (siteArea[k] === a) s += cnt[k]; });
            row.装备不合格数 = s;
        }
    }
}

// ===== Attention Analysis =====
// ===== Safety Score Attention (by city, deduction sites) =====
function renderSafetyScoreAttention(data) {
    const el = document.getElementById('safetyAttention');
    if (!data.length) { el.innerHTML = ''; return; }

    // 站点级行（排除城市汇总行：城市 === 站点）
    const siteRows = data.filter(r => {
        const city = (r.城市 || '').trim();
        const station = (r.站点 || '').trim();
        return station && !(city && station && city === station);
    });

    // 戴盔系带率扣分站：戴盔得分<0 或 戴盔系带率<0.97
    const helmetWarnings = [];
    // 灯路口超速率扣分站：超速得分<0 或 超速率>0.04
    const speedWarnings = [];

    siteRows.forEach(r => {
        const name = (r.站点 || '').trim();
        if (!name) return;
        const hScore = parseFloat(r.戴盔得分);
        const hRate = parseFloat(r.戴盔系带率);
        const sScore = parseFloat(r.超速得分);
        const sRate = parseFloat(r.超速率);
        const hBad = (!isNaN(hScore) && hScore < 0) || (!isNaN(hRate) && hRate < 0.97);
        const sBad = (!isNaN(sScore) && sScore < 0) || (!isNaN(sRate) && sRate > 0.04);
        if (hBad) {
            helmetWarnings.push({
                name: name,
                city: (r.城市 || '').trim(),
                region: (r.大区 || '').trim(),
                zone: (r.分区 || '').trim(),
                value: (isNaN(hScore) ? 0 : Math.round(hScore * 100) / 100).toFixed(2),
                rate: hRate,
                weeklyData: r.戴盔周 || []
            });
        }
        if (sBad) {
            speedWarnings.push({
                name: name,
                city: (r.城市 || '').trim(),
                region: (r.大区 || '').trim(),
                zone: (r.分区 || '').trim(),
                value: (isNaN(sScore) ? 0 : Math.round(sScore * 100) / 100).toFixed(2),
                rate: sRate,
                weeklyData: r.超速周 || []
            });
        }
    });

    helmetWarnings.sort((a, b) => parseFloat(a.value) - parseFloat(b.value));
    speedWarnings.sort((a, b) => parseFloat(a.value) - parseFloat(b.value));

    if (!helmetWarnings.length && !speedWarnings.length) {
        el.innerHTML = '<div class="attention-box"><h4>⚠ 重点关注（戴盔系带率扣分站 | 有灯路口超速率扣分站）</h4><div class="no-deduction-tip">✅ 无扣分站点</div></div>';
        return;
    }

    // 大区统计（基于全量数据，不受筛选影响）：平均戴盔系带率/平均超速率 + 对应扣分站点数
    const allSiteRows = getSafetyAttentionRows().filter(r => {
        const city = (r.城市 || '').trim();
        const station = (r.站点 || '').trim();
        return station && !(city && station && city === station);
    });
    const regionStats = { helmet: {}, speed: {} };
    allSiteRows.forEach(r => {
        const area = (r.大区 || '未知').trim();
        const hRate = parseFloat(r.戴盔系带率);
        const sRate = parseFloat(r.超速率);
        if (!isNaN(hRate)) {
            if (!regionStats.helmet[area]) regionStats.helmet[area] = { sum: 0, cnt: 0, deduct: 0 };
            regionStats.helmet[area].sum += hRate;
            regionStats.helmet[area].cnt++;
            if (hRate < 0.97) regionStats.helmet[area].deduct++;
        }
        if (!isNaN(sRate)) {
            if (!regionStats.speed[area]) regionStats.speed[area] = { sum: 0, cnt: 0, deduct: 0 };
            regionStats.speed[area].sum += sRate;
            regionStats.speed[area].cnt++;
            if (sRate > 0.04) regionStats.speed[area].deduct++;
        }
    });

    const areaOrder = ['华北一区', '华北二区', '华北三区', '华东大区', '中南大区'];

    let html = '<div class="attention-box"><h4>⚠ 重点关注（戴盔系带率扣分站 | 有灯路口超速率扣分站）</h4>';

    // 分类 Tab
    html += '<div class="attention-category-tabs">';
    html += '<button class="attention-category-tab active" onclick="switchAttentionCategory(\'safetyAttention\', 0)">🪖 戴盔系带率扣分站 (' + helmetWarnings.length + ')</button>';
    html += '<button class="attention-category-tab" onclick="switchAttentionCategory(\'safetyAttention\', 1)">🚦 有灯路口超速率扣分站 (' + speedWarnings.length + ')</button>';
    html += '</div>';

    // Tab 0: 戴盔系带率扣分站
    html += '<div id="attentionCategory_0_safetyAttention" class="attention-category-content active">';
    if (helmetWarnings.length > 0) {
        // 5大区统计卡（数字=全量口径；点击卡片联动大区筛选）
        html += '<div class="attention-stats" style="grid-template-columns:repeat(5,1fr);">';
        areaOrder.forEach(area => {
            const s = regionStats.helmet[area] || { sum: 0, cnt: 0, deduct: 0 };
            html += renderRegionStatCard(area, s.deduct, '权益扣分站', attentionCurRegion('safety'), 'safety');
        });
        html += '</div>';

        const grouped = groupByRegionCity(helmetWarnings);
        html += '<div class="attention-category-header"><div class="attention-category-title">戴盔系带率 < 97% 的站点（按大区/城市分组）<span class="attention-target-tip">戴盔系带率目标≥97%</span></div><div class="attention-category-count">' + helmetWarnings.length + ' 个站点</div></div>';
        html += '<div class="attention-site-grid">';
        html += renderGroupedSafetySites(grouped, 'hl', 'safetyAttention');
        html += '</div>';
    } else {
        html += '<div class="no-deduction-tip">✅ 无戴盔系带率扣分站</div>';
    }
    html += '</div>';

    // Tab 1: 灯路口超速率扣分站
    html += '<div id="attentionCategory_1_safetyAttention" class="attention-category-content">';
    if (speedWarnings.length > 0) {
        html += '<div class="attention-stats" style="grid-template-columns:repeat(5,1fr);">';
        areaOrder.forEach(area => {
            const s = regionStats.speed[area] || { sum: 0, cnt: 0, deduct: 0 };
            html += renderRegionStatCard(area, s.deduct, '超速扣分站', attentionCurRegion('safety'), 'safety');
        });
        html += '</div>';

        const grouped = groupByRegionCity(speedWarnings);
        html += '<div class="attention-category-header"><div class="attention-category-title">有灯路口超速率 > 4% 的站点（按大区/城市分组）<span class="attention-target-tip">有灯路口超速率目标≤4%</span></div><div class="attention-category-count">' + speedWarnings.length + ' 个站点</div></div>';
        html += '<div class="attention-site-grid">';
        html += renderGroupedSafetySites(grouped, 'sp', 'safetyAttention');
        html += '</div>';
    } else {
        html += '<div class="no-deduction-tip">✅ 无有灯路口超速率扣分站</div>';
    }
    html += '</div>';

    html += '</div>';
    el.innerHTML = html;

    // 渲染周维度折线图（懒渲染：激活tab立即分批画，非激活tab切过去再画）
    queueSiteCharts('safetyAttention', 0, helmetWarnings, '戴盔系带率', 0.97, '%');
    queueSiteCharts('safetyAttention', 1, speedWarnings, '灯路口超速率', 0.04, '%');
}

// ===== 安全权益「重点关注」数据源切换（2026-09-26）=====
// 优先取交通安全安全权益看板站维度明细(TAB1_ROWS)，随源 data.js 自动更新；
// 未加载时回退原 store.safety(safety_rights.json)，保证任何时刻都有数据。
// 周维度折线图：由 dayNumDen 日分子/分母按「本月第几周」(周一起始，1日~首个周日为第1周)分组，
// 每周 Σnum/Σden —— 绝不对日率求均值（口径红线）。
function _wdYear(mm) {
    // MM-DD 没有年份，按运行日推断：数据月份比当前月大 6 个月以上 = 去年 12 月的跨年数据
    var now = new Date();
    var y = now.getFullYear();
    if (parseInt(mm, 10) - (now.getMonth() + 1) > 6) y -= 1;
    return y;
}
function weekOfMonth(dateStr) {
    // 【2026-11-01 改口径】自然周（周一~周日）分组键：返回该日所在周的周一 "MM-DD"。
    // 原口径是「本月第几周」，跨月周会被劈成两段（10/26~10/31 归 10 月第 5 周、
    // 11/01 单独成 11 月第 1 周），周报永远看不到完整的一周。改为自然周后跨月自动合并。
    var parts = String(dateStr).split('-');
    var m = parseInt(parts[0], 10), d = parseInt(parts[1], 10);
    if (isNaN(m) || isNaN(d)) return null;
    var dt = new Date(_wdYear(m), m - 1, d);   // 必须用真实年份，否则星期几会算错
    var dow = dt.getDay();                     // 0=周日
    dt.setDate(dt.getDate() - (dow === 0 ? 6 : dow - 1));   // 回退到本周一
    var mm = ('0' + (dt.getMonth() + 1)).slice(-2);
    var dd = ('0' + dt.getDate()).slice(-2);
    return mm + '-' + dd;
}
function aggregateWeekly(dayNumDen) {
    var weeks = {};
    Object.keys(dayNumDen || {}).forEach(function (k) {
        var w = weekOfMonth(k);
        var nd = dayNumDen[k];
        if (!w || !nd || nd.length < 2) return;
        var num = parseFloat(nd[0]), den = parseFloat(nd[1]);
        if (isNaN(num) || isNaN(den) || den <= 0) return;
        if (!weeks[w]) weeks[w] = { num: 0, den: 0 };
        weeks[w].num += num;
        weeks[w].den += den;
    });
    var keys = Object.keys(weeks).sort();      // "MM-DD" 字符串排序即时间排序
    var CN = ['第一周', '第二周', '第三周', '第四周', '第五周', '第六周'];
    return {
        labels: keys.map(function (k, i) { return CN[i] || ('第' + (i + 1) + '周'); }),
        values: keys.map(function (k) { return weeks[k].den > 0 ? weeks[k].num / weeks[k].den : null; })
    };
}
// 与交通安全「安全权益看板」明细表同口径的得分公式（入参为百分数，如 96.97 表示 96.97%）
// scoreHelmet: r>=0.97→0；r>0.95→(r-0.95)*25-0.5；否则 -0.5（与旧 calcHelmetScore 的 (r-0.92)*10-0.5 不同！）
function scoreHelmetEquity(ratePct) {
    if (ratePct === null || ratePct === undefined || isNaN(ratePct)) return null;
    var r = ratePct / 100;
    if (r >= 0.97) return 0;
    if (r > 0.95) return (r - 0.95) * 25 - 0.5;
    return -0.5;
}
function scoreSpeedEquity(ratePct) {
    if (ratePct === null || ratePct === undefined || isNaN(ratePct)) return null;
    var r = ratePct / 100;
    if (r <= 0.04) return 0;
    if (r < 0.05) return (r - 0.04) * (-20);
    if (r === 0.05) return -0.2;
    if (r < 0.075) return (r - 0.05) * (-32) - 0.2;
    return -1;
}
function getSafetyAttentionRows() {
    if (window.TAB1_ROWS && Array.isArray(window.TAB1_ROWS)) {
        return window.TAB1_ROWS
            .filter(function (r) { return r.level === 'site'; })
            .map(function (r) {
                return {
                    站点: r.name,
                    城市: r.city,
                    大区: r.region,
                    分区: r.subregion,
                    戴盔系带率: r.helmet_rate / 100,
                    超速率: r.speed_rate / 100,
                    戴盔得分: scoreHelmetEquity(r.helmet_rate),
                    超速得分: scoreSpeedEquity(r.speed_rate),
                    戴盔周: aggregateWeekly(r.helmet_dayNumDen),
                    超速周: aggregateWeekly(r.speed_dayNumDen)
                };
            });
    }
    return (window.store && window.store.safety) || [];
}

// 动态加载站维度数据（带时间戳 + no-store，确保拿到最新 slim 版）
function loadEquityDataScript() {
    return new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = '/equity-board/data.js?t=' + Date.now();
        s.onload = function () { try { s.remove(); } catch (e) {} resolve(); };
        s.onerror = function () { try { s.remove(); } catch (e) {} reject(); };
        document.head.appendChild(s);
    });
}

// 刷新安全权益「重点关注」模块（取值成功后自动更新）
function refreshSafetyAttention() {
    return loadEquityDataScript()
        .then(function () { applySafetyTabFilter(); })
        .catch(function () { applySafetyTabFilter(); });
}

// ===== 重点关注「大区汇总卡」点击联动筛选栏（2026-10-19）=====
// 点击大区卡 = 把该大区写进对应 tab 的「大区」下拉并触发筛选
// （模块内问题站点列表 + iframe 明细表一起联动）；再点同一个卡取消筛选。
// 统计口径不变：卡片数字始终基于全量数据（不受筛选影响），只联动不高亮数据源。
function attentionRegionCardClick(tabPrefix, region) {
    const sel = document.getElementById(tabPrefix + 'Region');
    if (!sel) return;
    sel.value = (sel.value === region) ? '' : region;  // 再点同一个 = 取消
    if (tabPrefix === 'rating') { if (typeof applyRatingTabFilter === 'function') applyRatingTabFilter(); }
    else { if (typeof applySafetyTabFilter === 'function') applySafetyTabFilter(); }
}
function renderRegionStatCard(area, cnt, cntLabel, curRegion, tabPrefix) {
    const active = curRegion === area;
    const cls = 'attention-stat-card region-clickable' + (active ? ' region-active' : '');
    return '<div class="' + cls + '" title="点击按' + area + '筛选问题数据与明细表（再点一次取消）"' +
        ' onclick="attentionRegionCardClick(\'' + tabPrefix + '\', \'' + area + '\')"' +
        ' style="display:flex;align-items:center;justify-content:space-between;text-align:left;padding:10px 12px;' +
        (active ? 'background:#eff6ff;border-color:#3b82f6;' : '') + '">' +
        '<span style="font-weight:700;color:#1e3a5f;font-size:0.88rem;">' + area + (active ? ' <span style="color:#3b82f6;" title="点击取消筛选">✕</span>' : '') + '</span>' +
        '<span style="font-size:0.78rem;color:#64748b;">' + cntLabel + ' <b style="color:#ef4444;font-size:0.95rem;">' + cnt + '</b> 个</span>' +
        '</div>';
}
// 当前大区筛选值（tabPrefix = safety | rating）
function attentionCurRegion(tabPrefix) {
    const el = document.getElementById(tabPrefix + 'Region');
    return el ? (el.value || '').trim() : '';
}

// ===== 安全权益tab筛选栏（2026-09-26）：联动「重点关注」模块 + iframe明细表 =====
function getSafetyFilterValues() {
    const g = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
    return {
        search: g('safetySearch').toLowerCase(),
        region: g('safetyRegion'),
        zone: g('safetyZone'),
        city: g('safetyCity'),
        station: g('safetyStation')
    };
}
// 筛选「重点关注」模块数据 + 同步到 iframe 明细表
function applySafetyTabFilter() {
    populateSafetyCascade();
    const f = getSafetyFilterValues();
    let rows = getSafetyAttentionRows();
    if (f.region) rows = rows.filter(r => (r.大区 || '') === f.region);
    if (f.zone) rows = rows.filter(r => (r.分区 || '') === f.zone);
    if (f.city) rows = rows.filter(r => (r.城市 || '') === f.city);
    if (f.station) rows = rows.filter(r => (r.站点 || '') === f.station);
    if (f.search) rows = rows.filter(r =>
        [r.大区, r.分区, r.城市, r.站点].filter(Boolean).join(' ').toLowerCase().includes(f.search));
    renderSafetyScoreAttention(rows);
    pushSafetyFilterToFrame(f);
}
// 把筛选条件写进同源 iframe（安全权益看板）的 sfState.equity 并触发它的筛选
function pushSafetyFilterToFrame(f) {
    const frame = document.getElementById('equityFrame');
    const w = frame && frame.contentWindow;
    // 🔴 2026-12-07 懒加载后 iframe 可能尚未就绪：轮询等待，就绪后再推当前筛选。
    if (!w || !w.sfState || !w.sfState.equity || typeof w.applyFilter !== 'function') {
        if (frame && !frame._equityPushTimer) {
            frame._equityPushTimer = setInterval(function () {
                if (frame.contentWindow && frame.contentWindow.sfState &&
                    frame.contentWindow.sfState.equity && typeof frame.contentWindow.applyFilter === 'function') {
                    clearInterval(frame._equityPushTimer); frame._equityPushTimer = null;
                    applySafetyTabFilter();
                }
            }, 300);
            setTimeout(function () { if (frame._equityPushTimer) { clearInterval(frame._equityPushTimer); frame._equityPushTimer = null; } }, 20000);
        }
        return;
    }
    let site = f.station ? [f.station] : [];
    let city = f.city ? [f.city] : [];
    // 搜索框：优先匹配站点名；无匹配时回退匹配城市名（明细表本身无搜索框，映射到多选条件）
    if (f.search && !site.length) {
        const siteRows = (w.METRIC_CFG && w.METRIC_CFG.equity && w.METRIC_CFG.equity.rows || []).filter(r => r.level === 'site');
        const matchedSites = [...new Set(siteRows.map(r => r.name).filter(n => n && n.toLowerCase().indexOf(f.search) >= 0))];
        if (matchedSites.length) { site = matchedSites; }
        else {
            const matchedCities = [...new Set(siteRows.map(r => r.city).filter(c => c && c.toLowerCase().indexOf(f.search) >= 0))];
            if (matchedCities.length && !city.length) city = matchedCities;
        }
    }
    w.sfState.equity = {
        region: f.region ? [f.region] : [],
        subregion: f.zone ? [f.zone] : [],
        city: city,
        site: site,
        date: []
    };
    try { w.initStationFilters('equity'); } catch (e) { }
    try { w.applyFilter('equity'); } catch (e) { }
}
// 级联下拉选项：从站维度 TAB1_ROWS 填充（大区→分区→城市→站点），保留当前已选值
function fillSafetySelect(sel, opts, keep, placeholder) {
    if (!sel) return;
    sel.innerHTML = '<option value="">' + placeholder + '</option>' +
        opts.map(o => '<option value="' + o + '"' + (o === keep ? ' selected' : '') + '>' + o + '</option>').join('');
}
function populateSafetyCascade() {
    const rows = getSafetyAttentionRows();
    const regionEl = document.getElementById('safetyRegion');
    if (!regionEl) return;
    const zoneEl = document.getElementById('safetyZone');
    const cityEl = document.getElementById('safetyCity');
    const stationEl = document.getElementById('safetyStation');
    const region = regionEl.value, zone = zoneEl ? zoneEl.value : '', city = cityEl ? cityEl.value : '';
    const uniq = arr => [...new Set(arr)].filter(Boolean).sort((a, b) => a.localeCompare(b, 'zh'));
    fillSafetySelect(regionEl, sortRegionOrder([...new Set(rows.map(r => r.大区))].filter(Boolean)), region, '全部大区');
    let sub = region ? rows.filter(r => r.大区 === region) : rows;
    fillSafetySelect(zoneEl, uniq(sub.map(r => r.分区)), zone, '全部分区');
    let ct = zone ? sub.filter(r => r.分区 === zone) : sub;
    fillSafetySelect(cityEl, uniq(ct.map(r => r.城市)), city, '全部城市');
    let st = city ? ct.filter(r => r.城市 === city) : ct;
    fillSafetySelect(stationEl, uniq(st.map(r => r.站点)), stationEl ? stationEl.value : '', '全部站点');
}

// ===== 站长评级tab筛选栏（2026-09-27）：联动「重点关注」模块 + iframe明细表（数据源 TAB2_ROWS 站维度）=====
function getRatingAttentionRows() {
    if (window.TAB2_ROWS && Array.isArray(window.TAB2_ROWS)) {
        // 美团工服率/工装检核率：来自 slim data.js 的 RATING_CLOTHING_ROWS（护航服装 ESCORT_DATA 站级聚合，口径同源评级看板 buildClothingRows）
        const clothMap = {};
        if (window.RATING_CLOTHING_ROWS && Array.isArray(window.RATING_CLOTHING_ROWS)) {
            window.RATING_CLOTHING_ROWS.forEach(function (c) {
                if (c && c.level === 'site' && c.name) clothMap[c.name] = c;
            });
        }
        return window.TAB2_ROWS
            .filter(function (r) { return r.level === 'site'; })
            .map(function (r) {
                const c = clothMap[r.name] || null;
                const row = {
                    站点: r.name,
                    城市: r.city,
                    大区: r.region,
                    分区: r.subregion,
                    闯红灯率: r.redlight_rate / 100,
                    里程逆行率: r.reverse_rate / 100,
                    闯红灯周: aggregateWeekly(r.redlight_dayNumDen).values,
                    逆行周: aggregateWeekly(r.reverse_dayNumDen).values
                };
                if (c) {
                    row.工装检核率 = (c.cloth_den > 0 && c.cloth_rate !== null && c.cloth_rate !== undefined) ? c.cloth_rate / 100 : null;
                    row.美团工服率 = (c.vis_den > 0 && c.vis_rate !== null && c.vis_rate !== undefined) ? c.vis_rate / 100 : null;
                    row.美团工服周 = (c.vis_dayNumDen && Object.keys(c.vis_dayNumDen).length) ? aggregateWeekly(c.vis_dayNumDen).values : [];
                }
                return row;
            });
    }
    return (window.store && window.store.rating) || [];
}
function getRatingFilterValues() {
    const g = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
    return {
        search: g('ratingSearch').toLowerCase(),
        region: g('ratingRegion'),
        zone: g('ratingZone'),
        city: g('ratingCity'),
        station: g('ratingStation')
    };
}
function applyRatingTabFilter() {
    populateRatingCascade();
    const f = getRatingFilterValues();
    let rows = getRatingAttentionRows();
    if (f.region) rows = rows.filter(r => (r.大区 || '') === f.region);
    if (f.zone) rows = rows.filter(r => (r.分区 || '') === f.zone);
    if (f.city) rows = rows.filter(r => (r.城市 || '') === f.city);
    if (f.station) rows = rows.filter(r => (r.站点 || '') === f.station);
    if (f.search) rows = rows.filter(r =>
        [r.大区, r.分区, r.城市, r.站点].filter(Boolean).join(' ').toLowerCase().includes(f.search));
    renderRatingAttention(rows);
    pushRatingFilterToFrame(f);
}
function renderRatingAttention(rows) {
    const all = getRatingAttentionRows();
    renderAttention('ratingAttention', rows, [
        { key: '闯红灯率', target: 0.23, direction: 'lower', label: '闯红灯率', color: 'red' },
        { key: '里程逆行率', target: 0.03, direction: 'lower', label: '里程逆行率', color: 'yellow' },
        { key: '美团工服率', target: 0.92, direction: 'higher', label: '美团工服率', color: 'blue' }
    ], '重点关注（闯红灯率尾部站 | 里程逆行率尾部站 | 美团工服率扣分站）', all, 'rating');
}
// 把筛选条件写进同源 iframe（站长安全评级看板）的 sfState.rating 并触发它的筛选
// 关键：源看板 onload 末尾有 renderStation('equity')（无 equity-tbody，是失效调用），
// 真正能让 iframe 显示「闯红灯率/逆行率」明细表的是 applyFilter('rating')。
// 因此这里必须：(1) 等 iframe 自身脚本就绪；(2) 强制切到 main（闯红灯/逆行）视图；(3) 调 applyFilter('rating')。
function pushRatingFilterToFrame(f) {
    const frame = document.getElementById('ratingFrame');
    const w = frame && frame.contentWindow;
    if (!w) return;
    const doPush = function () {
        try { if (typeof w.switchClothingView === 'function') w.switchClothingView('main'); } catch (e) { }
        if (!w.sfState || !w.sfState.rating || typeof w.applyFilter !== 'function') return;
        let site = f.station ? [f.station] : [];
        let city = f.city ? [f.city] : [];
        // 搜索框：优先匹配站点名；无匹配时回退匹配城市名（明细表本身无搜索框，映射到多选条件）
        if (f.search && !site.length) {
            const siteRows = ((w.METRIC_CFG && w.METRIC_CFG.rating && w.METRIC_CFG.rating.rows) || []).filter(r => r.level === 'site');
            const matchedSites = [...new Set(siteRows.map(r => r.name).filter(n => n && n.toLowerCase().indexOf(f.search) >= 0))];
            if (matchedSites.length) { site = matchedSites; }
            else {
                const matchedCities = [...new Set(siteRows.map(r => r.city).filter(c => c && c.toLowerCase().indexOf(f.search) >= 0))];
                if (matchedCities.length && !city.length) city = matchedCities;
            }
        }
        w.sfState.rating = {
            region: f.region ? [f.region] : [],
            subregion: f.zone ? [f.zone] : [],
            city: city,
            site: site,
            date: []
        };
        try { w.initStationFilters('rating'); } catch (e) { }
        try { w.applyFilter('rating'); } catch (e) { }
    };
    const ready = function () {
        return !!(w && w.sfState && w.sfState.rating && typeof w.applyFilter === 'function'
            && w.METRIC_CFG && w.METRIC_CFG.rating && w.METRIC_CFG.rating.rows);
    };
    if (ready()) { doPush(); return; }
    // iframe 尚未完成自身 onload：轮询等待就绪后再推，避免首屏空表
    if (frame._ratingPushTimer) return;
    frame._ratingPushTimer = setInterval(function () {
        if (ready()) {
            clearInterval(frame._ratingPushTimer); frame._ratingPushTimer = null; doPush();
        }
    }, 250);
    setTimeout(function () {
        if (frame._ratingPushTimer) { clearInterval(frame._ratingPushTimer); frame._ratingPushTimer = null; }
    }, 20000);
}
// 级联下拉选项：从站维度 TAB2_ROWS 填充（大区→分区→城市→站点），保留当前已选值
function populateRatingCascade() {
    const rows = getRatingAttentionRows();
    const regionEl = document.getElementById('ratingRegion');
    if (!regionEl) return;
    const zoneEl = document.getElementById('ratingZone');
    const cityEl = document.getElementById('ratingCity');
    const stationEl = document.getElementById('ratingStation');
    const region = regionEl.value, zone = zoneEl ? zoneEl.value : '', city = cityEl ? cityEl.value : '';
    const uniq = arr => [...new Set(arr)].filter(Boolean).sort((a, b) => a.localeCompare(b, 'zh'));
    fillSafetySelect(regionEl, sortRegionOrder([...new Set(rows.map(r => r.大区))].filter(Boolean)), region, '全部大区');
    let sub = region ? rows.filter(r => r.大区 === region) : rows;
    fillSafetySelect(zoneEl, uniq(sub.map(r => r.分区)), zone, '全部分区');
    let ct = zone ? sub.filter(r => r.分区 === zone) : sub;
    fillSafetySelect(cityEl, uniq(ct.map(r => r.城市)), city, '全部城市');
    let st = city ? ct.filter(r => r.城市 === city) : ct;
    fillSafetySelect(stationEl, uniq(st.map(r => r.站点)), stationEl ? stationEl.value : '', '全部站点');
}
// 刷新站长评级「重点关注」模块（取值成功后自动更新）
function refreshRatingAttention() {
    return loadEquityDataScript()
        .then(function () { applyRatingTabFilter(); })
        .catch(function () { applyRatingTabFilter(); });
}

// 渲染分组站点（安全权益戴盔/超速）- 大区卡片横向排列，站点行带周维度折线图
function renderGroupedSafetySites(grouped, prefix, containerId) {
    let html = '';
    let siteIndex = 0;
    const regionOrder = ['华北一区', '华北二区', '华北三区', '华东大区', '中南大区'];
    const allRegions = Object.keys(grouped).sort();
    const orderedRegions = [...regionOrder.filter(r => grouped[r]), ...allRegions.filter(r => !regionOrder.includes(r))];

    orderedRegions.forEach(region => {
        const cities = grouped[region];
        const regionTotal = Object.values(cities).reduce((sum, sites) => sum + sites.length, 0);

        html += '<div class="attention-region-card">';
        html += '<div class="attention-region-header">' + region + '<span class="attention-region-count">' + regionTotal + '个站点</span></div>';
        html += '<div class="attention-region-content">';

        Object.keys(cities).sort((a, b) => String(a).localeCompare(String(b), 'zh-Hans-CN')).forEach(city => {
            const sites = cities[city];
            html += '<div class="attention-city-block">';
            html += '<div class="attention-city-title">' + city + ' (' + sites.length + ')</div>';
            html += '<div class="attention-city-sites">';
            sites.forEach(site => {
                const siteId = containerId + '_' + prefix + '_' + siteIndex++;
                const isDanger = parseFloat(site.value) < -3;
                const cls = isDanger ? 'red' : 'orange';
                html += '<div class="attention-site-row" onclick="filterTableBySite(\'' + site.name.replace(/'/g, "\\'") + '\')">';
                html += '<div class="attention-site-info">';
                html += '<div class="attention-site-name">' + site.name + '</div>';
                html += '<div class="attention-site-value ' + cls + '">' + site.value + '分</div>';
                html += '<div class="attention-site-detail">' + (prefix === 'hl' ? '戴盔系带率:' : '有灯路口超速率:') + (function (v) { var n = parseFloat(v); return isNaN(n) ? '-' : (n <= 1 ? (n * 100).toFixed(2) : n.toFixed(2)) + '%'; })(site.rate) + '</div>';
                html += '</div>';
                html += '<div class="attention-site-chart"><canvas id="siteChart_' + siteId + '" width="140" height="60"></canvas></div>';
                html += '</div>';
            });
            html += '</div></div>';
        });

        html += '</div></div>';
    });

    return html;
}

// 从明细表(redlight_data.json)按站点聚合周维度闯红灯率：Σ闯红灯次数/Σ遇到红灯次数，按"本月第几周"分组
// 2026-11-02：闯红灯/逆行两张明细表（公网约 1.4MB）改为首屏后台加载，
// 只服务「站点明细弹窗趋势图」和「导出 Excel」，不参与首屏渲染。
let _trafficDetailPromise = null;
function loadTrafficDetailInBackground() {
    if (_trafficDetailPromise) return _trafficDetailPromise;
    const files = { redlight: 'data/redlight_data.json', reverse: 'data/reverse_data.json' };
    _trafficDetailPromise = Promise.all(Object.entries(files).map(async ([key, path]) => {
        try {
            const resp = await fetch(path + '?t=' + Date.now(), { cache: 'no-store' });
            if (resp.ok) {
                const parsed = await resp.json();
                if (Array.isArray(parsed) && parsed.length) store.detailData[key] = parsed;
            }
        } catch (e) {}
    }));
    return _trafficDetailPromise;
}

function getDetailWeeklyRedlight(siteName) {
    const detail = store.detailData && store.detailData.redlight;
    if (!detail || detail.length < 2) return { labels: [], values: [] };
    const headers = detail[0];
    const nameIdx = headers.indexOf('配送站点名称');
    const weekIdx = headers.indexOf('本月第几周');
    const cntIdx = headers.indexOf('闯红灯次数');
    const totalIdx = headers.indexOf('遇到红灯次数');
    if (nameIdx < 0 || weekIdx < 0 || cntIdx < 0 || totalIdx < 0) return { labels: [], values: [] };
    // 站点名规范化：去除"集约配送-"前缀便于匹配明细
    const normName = String(siteName).replace(/^集约配送[-—]/, '');
    const weeks = {};
    for (let i = 1; i < detail.length; i++) {
        const r = detail[i];
        const dName = String(r[nameIdx]);
        if (dName !== siteName && dName !== normName) continue;
        const w = r[weekIdx];
        if (w === undefined || w === null || w === '') continue;
        const cnt = parseFloat(r[cntIdx]);
        const total = parseFloat(r[totalIdx]);
        if (isNaN(cnt) || isNaN(total) || total <= 0) continue;
        if (!weeks[w]) weeks[w] = { cnt: 0, total: 0 };
        weeks[w].cnt += cnt;
        weeks[w].total += total;
    }
    const keys = Object.keys(weeks).sort((a, b) => Number(a) - Number(b));
    const labels = keys.map(k => '第' + k + '周');
    const values = keys.map(k => (weeks[k].total > 0 ? weeks[k].cnt / weeks[k].total : null));
    return { labels: labels, values: values };
}

function getDetailWeeklyReverse(siteName) {
    const detail = store.detailData && store.detailData.reverse;
    if (!detail || detail.length < 2) return { labels: [], values: [] };
    const headers = detail[0];
    const nameIdx = headers.indexOf('配送站点名称');
    const weekIdx = headers.indexOf('本月第几周');
    const cntIdx = headers.indexOf('考核逆行里程');
    const totalIdx = headers.indexOf('行驶里程');
    if (nameIdx < 0 || weekIdx < 0 || cntIdx < 0 || totalIdx < 0) return { labels: [], values: [] };
    // 站点名规范化：去除"集约配送-"前缀便于匹配明细
    const normName = String(siteName).replace(/^集约配送[-—]/, '');
    const weeks = {};
    for (let i = 1; i < detail.length; i++) {
        const r = detail[i];
        const dName = String(r[nameIdx]);
        if (dName !== siteName && dName !== normName) continue;
        const w = r[weekIdx];
        if (w === undefined || w === null || w === '') continue;
        const cnt = parseFloat(r[cntIdx]);
        const total = parseFloat(r[totalIdx]);
        if (isNaN(cnt) || isNaN(total) || total <= 0) continue;
        if (!weeks[w]) weeks[w] = { cnt: 0, total: 0 };
        weeks[w].cnt += cnt;
        weeks[w].total += total;
    }
    const keys = Object.keys(weeks).sort((a, b) => Number(a) - Number(b));
    const labels = keys.map(k => '第' + k + '周');
    const values = keys.map(k => (weeks[k].total > 0 ? weeks[k].cnt / weeks[k].total : null));
    return { labels: labels, values: values };
}

function renderAttention(containerId, data, metrics, customTitle, allData, regionTabPrefix) {
    // regionTabPrefix（'rating' 等）：传入则大区汇总卡可点击联动对应 tab 的大区筛选下拉
    const curRegion = regionTabPrefix ? attentionCurRegion(regionTabPrefix) : '';
    const el = document.getElementById(containerId);
    if (!data.length) { el.innerHTML = ''; return; }

    // Determine the name key: 站点 for safety/rating, 区域 for compliance/accident
    const nameKey = data[0].站点 !== undefined ? '站点' : (data[0].区域 !== undefined ? '区域' : null);
    // Only look at site-level rows (rows that have a specific name and are not aggregation rows)
    // 保护站点（集约/蓝海/兼职/瑞晨南郊/当月新接站）不参与考核 → 不进重点关注（口径同源评级看板 isProtectedSite）
    const siteRows = data.filter(r => {
        if (!nameKey) return false;
        const name = r[nameKey];
        if (!name || name.trim() === '' || name.trim() === (r.城市 || '') || name.trim() === (r.分区 || '') || name.trim() === (r.大区 || '')) return false;
        return !isProtectedSite(name);
    });
    // 大区卡统计基于全量数据（与安全权益联动逻辑一致：大区卡不受筛选影响，下方明细随筛选联动）
    const statsRows = allData ? allData.filter(r => {
        if (!nameKey) return false;
        const name = r[nameKey];
        if (!name || name.trim() === '' || name.trim() === (r.城市 || '') || name.trim() === (r.分区 || '') || name.trim() === (r.大区 || '')) return false;
        return !isProtectedSite(name);
    }) : siteRows;

    // 分类收集问题站点
    const redLightWarnings = [];  // 闯红灯率尾部站
    const reverseWarnings = [];   // 逆行尾部站
    const clothingWarnings = [];  // 美团工服率扣分站

    for (const m of metrics) {
        const items = siteRows.filter(r => {
            const v = parseFloat(r[m.key]);
            if (isNaN(v)) return false;
            const norm = v > 1 ? v / 100 : v;
            return m.direction === 'higher' ? norm < m.target : norm > m.target;
        }).sort((a, b) => {
            const va = parseFloat(a[m.key]), vb = parseFloat(b[m.key]);
            const na = va > 1 ? va/100 : va, nb = vb > 1 ? vb/100 : vb;
            return m.direction === 'higher' ? na - nb : nb - na;
        });

        // 分类存储（显示所有数据，不限制数量）
        for (const item of items) {
            const v = parseFloat(item[m.key]);
            const name = item.站点 || item.区域 || '';
            const city = item.城市 || '';
            const region = item.大区 || '';
            const zone = item.分区 || '';
            
            if (m.key === '闯红灯率') {
                // 周维度数据（数组）：优先用明细表聚合的周累计；无效时回退详情
                const rw = item.闯红灯周 && item.闯红灯周.some(v => v !== null && v !== undefined && v !== '' && v !== '-')
                    ? item.闯红灯周
                    : getDetailWeeklyRedlight(name);
                redLightWarnings.push({ name, city, region, zone, value: pct(item[m.key]), weeklyData: rw });
            } else if (m.key === '里程逆行率') {
                reverseWarnings.push({ name, city, region, zone, value: pct(item[m.key]), weeklyData: item.逆行周 || [] });
            } else if (m.key === '美团工服率') {
                // 美团工服率扣分站：显示工装检核率和美团工服率（口径：护航服装 ESCORT_DATA 聚合，目标 ≥92%）
                const cr = item.工装检核率;
                const mr = item.美团工服率;
                const fmtRate = v => {
                    if (v === null || v === undefined || v === '' || v === '-') return '-';
                    const n = parseFloat(v);
                    return isNaN(n) ? '-' : (n > 1 ? n : n * 100).toFixed(2) + '%';
                };
                // 得分：与源评级看板 scoreVisRule 同口径（工装<80%→-5；工服≥92%→0；>90→-2；>88→-3；>85→-4；否则-5）
                const _c = (cr === null || cr === undefined || cr === '') ? NaN : parseFloat(cr);
                const _m = (mr === null || mr === undefined || mr === '') ? NaN : parseFloat(mr);
                clothingWarnings.push({
                    name, city, region, zone,
                    value: fmtRate(mr),
                    工装检核率: fmtRate(cr),
                    美团工服率: fmtRate(mr),
                    得分: scoreVisRule(isNaN(_c) ? null : (_c > 1 ? _c : _c * 100), isNaN(_m) ? null : (_m > 1 ? _m : _m * 100))
                });
            }
        }
    }

    // 如果没有任何问题站点，显示无扣分提示
    if (!redLightWarnings.length && !reverseWarnings.length && !clothingWarnings.length) {
        el.innerHTML = '<div class="attention-box"><h4> ' + (customTitle || '重点关注（未达标站点）') + '</h4><div class="no-warning">✅ 无扣分站点</div></div>';
        return;
    }

    // 计算统计数据
    const totalWarnings = redLightWarnings.length + reverseWarnings.length + clothingWarnings.length;
    const uniqueSites = new Set([...redLightWarnings, ...reverseWarnings, ...clothingWarnings].map(w => w.name));

    const title = customTitle || '重点关注（未达标站点）';
    let html = '<div class="attention-analysis">';
    
    // 标题
    html += '<div class="attention-analysis-title"> ' + title + '</div>';
    
    // 分类 Tab（放在标题下方第一排）
    html += '<div class="attention-category-tabs">';
    html += '<button class="attention-category-tab active" onclick="switchAttentionCategory(\'' + containerId + '\', 0)">🚦 闯红灯率尾部站 (' + redLightWarnings.length + ')</button>';
    html += '<button class="attention-category-tab" onclick="switchAttentionCategory(\'' + containerId + '\', 1)">🔄 里程逆行率尾部站 (' + reverseWarnings.length + ')</button>';
    html += '<button class="attention-category-tab" onclick="switchAttentionCategory(\'' + containerId + '\', 2)">👔 美团工服率扣分站 (' + clothingWarnings.length + ')</button>';
    html += '</div>';
    
    // Tab 0: 闯红灯率尾部站
    html += '<div id="attentionCategory_0_' + containerId + '" class="attention-category-content active">';
    if (redLightWarnings.length > 0) {
        // 5大区统计卡（基于全量数据，不受筛选影响）
        const rlRegionCnt = {};
        statsRows.forEach(r => {
            const v = parseFloat(r['闯红灯率']);
            if (isNaN(v)) return;
            const norm = v > 1 ? v / 100 : v;
            if (norm > 0.23) {
                const region = r.大区 || '';
                rlRegionCnt[region] = (rlRegionCnt[region] || 0) + 1;
            }
        });
        html += '<div class="attention-stats" style="grid-template-columns:repeat(5,1fr);">';
        ['华北一区', '华北二区', '华北三区', '华东大区', '中南大区'].forEach(region => {
            const cnt = rlRegionCnt[region] || 0;
            html += renderRegionStatCard(region, cnt, '尾部站', curRegion, regionTabPrefix);
        });
        html += '</div>';
        // 按大区、城市分组排序站点
        const grouped = groupByRegionCity(redLightWarnings);
        html += '<div class="attention-category-header"><div class="attention-category-title">闯红灯率 > 23% 的站点（按大区/城市分组）</div><div class="attention-category-count">' + redLightWarnings.length + ' 个站点</div></div>';
        html += '<div class="attention-site-grid">';
        html += renderGroupedSitesWithChart(grouped, 'red', '闯红灯率', 23, '%', containerId);
        html += '</div>';
    } else {
        html += '<div class="no-deduction-tip">✅ 无闯红灯率尾部站</div>';
    }
    html += '</div>';
    
    // Tab 1: 里程逆行率尾部站
    html += '<div id="attentionCategory_1_' + containerId + '" class="attention-category-content">';
    if (reverseWarnings.length > 0) {
        // 5大区统计卡（基于全量数据，不受筛选影响）
        const rvRegionCnt = {};
        statsRows.forEach(r => {
            const v = parseFloat(r['里程逆行率']);
            if (isNaN(v)) return;
            const norm = v > 1 ? v / 100 : v;
            if (norm > 0.03) {
                const region = r.大区 || '';
                rvRegionCnt[region] = (rvRegionCnt[region] || 0) + 1;
            }
        });
        html += '<div class="attention-stats" style="grid-template-columns:repeat(5,1fr);">';
        ['华北一区', '华北二区', '华北三区', '华东大区', '中南大区'].forEach(region => {
            const cnt = rvRegionCnt[region] || 0;
            html += renderRegionStatCard(region, cnt, '尾部站', curRegion, regionTabPrefix);
        });
        html += '</div>';
        // 按大区、城市分组排序站点
        const grouped = groupByRegionCity(reverseWarnings);
        html += '<div class="attention-category-header"><div class="attention-category-title">里程逆行率 > 3% 的站点（按大区/城市分组）</div><div class="attention-category-count">' + reverseWarnings.length + ' 个站点</div></div>';
        html += '<div class="attention-site-grid">';
        html += renderGroupedSitesWithChart(grouped, 'orange', '里程逆行率', 3, '%', containerId);
        html += '</div>';
    } else {
        html += '<div class="no-deduction-tip">✅ 无里程逆行率尾部站</div>';
    }
    html += '</div>';

    // Tab 2: 美团工服率扣分站
    html += '<div id="attentionCategory_2_' + containerId + '" class="attention-category-content">';
    if (clothingWarnings.length > 0) {
        // 5大区扣分站点统计卡（美团工服率<92% 计为扣分；基于全量数据，不受筛选影响）
        const clRegionCnt = {};
        statsRows.forEach(r => {
            const v = parseFloat(r['美团工服率']);
            if (isNaN(v)) return;
            const norm = v > 1 ? v / 100 : v;
            if (norm < 0.92) {
                const region = r.大区 || '';
                clRegionCnt[region] = (clRegionCnt[region] || 0) + 1;
            }
        });
        html += '<div class="attention-stats" style="grid-template-columns:repeat(5,1fr);">';
        ['华北一区', '华北二区', '华北三区', '华东大区', '中南大区'].forEach(region => {
            const cnt = clRegionCnt[region] || 0;
            html += renderRegionStatCard(region, cnt, '扣分站点', curRegion, regionTabPrefix);
        });
        html += '</div>';
        // 按大区、城市分组排序站点
        const grouped = groupByRegionCity(clothingWarnings);
        html += '<div class="attention-category-header"><div class="attention-category-title">美团工服率 &lt; 92% 的站点（按大区/城市分组）<span class="attention-target-tip">工装检核率目标≥80% | 美团工服率目标≥92%</span></div><div class="attention-category-count">' + clothingWarnings.length + ' 个站点</div></div>';
        html += '<div class="attention-site-grid">';
        html += renderGroupedClothingSites(grouped);
        html += '</div>';
    } else {
        html += '<div class="no-deduction-tip">✅ 无美团工服率扣分站</div>';
    }
    html += '</div>';

    html += '</div>';
    el.innerHTML = html;
    
    // 渲染每个站点的周维度小图表（懒渲染：激活tab立即分批画，非激活tab切过去再画）
    queueSiteCharts(containerId, 0, redLightWarnings, '闯红灯率', 23, '%');
    queueSiteCharts(containerId, 1, reverseWarnings, '里程逆行率', 3, '%');
}

// 按大区、城市分组
function groupByRegionCity(warnings) {
    const grouped = {};
    warnings.forEach(w => {
        const region = w.region || '未知';
        const city = w.city || '未知';
        if (!grouped[region]) grouped[region] = {};
        if (!grouped[region][city]) grouped[region][city] = [];
        grouped[region][city].push(w);
    });
    return grouped;
}

// 美团工服率得分（口径与源「站长安全评级看板」scoreVisRule 完全一致，入参为百分数）
// 工装检核率<80% → -5；工服率≥92% → 0；>90 → -2；>88 → -3；>85 → -4；否则 -5
// 保护规则（与源「站长安全评级看板」逐字同口径）：当月新接站（以系统首单日期为准）、蓝海拓展站、集约站、兼职站及新疆瑞晨【乌鲁木齐】南郊站不参与评价
// 自动识别：站名以"集约配送"开头=集约站；站名含"蓝海"=蓝海拓展站；站名含"兼职"=兼职站；站名含"瑞晨"且含"南郊"=新疆瑞晨南郊站
// 名单补充：PROTECTED_SITES 可手动维护无法按站名自动识别的受保护站点（如当月新接站，按首单日期名单填入）
var PROTECTED_SITES = [];
function isProtectedSite(siteName) {
    if (!siteName) return false;
    if (PROTECTED_SITES.indexOf(siteName) >= 0) return true;
    if (siteName.indexOf('集约配送') === 0) return true;
    if (siteName.indexOf('蓝海') >= 0) return true;
    if (siteName.indexOf('兼职') >= 0) return true;
    if (siteName.indexOf('瑞晨') >= 0 && siteName.indexOf('南郊') >= 0) return true;
    return false;
}

function scoreVisRule(clothRate, visRate) {
    if (clothRate === null || clothRate === undefined || isNaN(clothRate)) return null;
    if (visRate === null || visRate === undefined || isNaN(visRate)) return null;
    if (clothRate < 80) return -5;
    if (visRate >= 92) return 0;
    if (visRate > 90) return -2;
    if (visRate > 88) return -3;
    if (visRate > 85) return -4;
    return -5;
}

// 渲染分组站点（美团工服率扣分站）- 大区卡片横向排列，内部横向流动（无周图表，仅工装/工服两率明细）
function renderGroupedClothingSites(grouped) {
    let html = '';
    // 固定大区排序
    const regionOrder = ['华北一区', '华北二区', '华北三区', '华东大区', '中南大区'];
    const allRegions = Object.keys(grouped).sort();
    const orderedRegions = [...regionOrder.filter(r => grouped[r]), ...allRegions.filter(r => !regionOrder.includes(r))];

    orderedRegions.forEach(region => {
        const cities = grouped[region];
        const regionTotal = Object.values(cities).reduce((sum, sites) => sum + sites.length, 0);

        html += '<div class="attention-region-card">';
        html += '<div class="attention-region-header">' + region + '<span class="attention-region-count">' + regionTotal + '个站点</span></div>';
        html += '<div class="attention-region-content">';

        Object.keys(cities).sort((a, b) => String(a).localeCompare(String(b), 'zh-Hans-CN')).forEach(city => {
            const sites = cities[city];
            html += '<div class="attention-city-block">';
            html += '<div class="attention-city-title">' + city + ' (' + sites.length + ')</div>';
            html += '<div class="attention-city-sites clothing-city-sites">';
            sites.forEach(site => {
                // 美团工服率越低扣分越多：<80% 标红
                const vNum = parseFloat(site.value);
                const isDanger = !isNaN(vNum) && vNum < 80;
                const cls = isDanger ? 'red' : 'orange';
                html += '<div class="attention-site-row clothing-site-row" onclick="filterTableBySite(\'' + site.name.replace(/'/g, "\\'") + '\')">';
                html += '<div class="attention-site-name">' + site.name + '</div>';
                html += '<div class="attention-site-value ' + cls + '">' + site.value + '</div>';
                // 得分徽标（同源评级看板评分口径：负分红、0分绿）
                const _sc = (site.得分 === null || site.得分 === undefined || isNaN(site.得分)) ? null : site.得分;
                html += '<div class="clothing-score-badge ' + (_sc === null ? 'na' : (_sc < 0 ? 'neg' : 'zero')) + '" title="评分规则：工装检核率<80%记-5分；工服率≥92%记0分，90%~92%记-2分，88%~90%记-3分，85%~88%记-4分，<85%记-5分">' + (_sc === null ? '-' : (_sc > 0 ? '+' : '') + _sc.toFixed(2) + '分') + '</div>';
                html += '<div class="attention-site-detail">工装检核率:' + site.工装检核率 + ' 美团工服率:' + site.美团工服率 + '</div>';
                html += '</div>';
            });
            html += '</div></div>';
        });

        html += '</div></div>';
    });

    return html;
}

// 渲染分组站点（闯红灯率/里程逆行率）- 大区卡片横向排列，内部横向流动
function renderGroupedSitesWithChart(grouped, colorClass, metricName, target, unit, containerId) {
    let html = '';
    let siteIndex = 0;
    // 固定大区排序
    const regionOrder = ['华北一区', '华北二区', '华北三区', '华东大区', '中南大区'];
    const allRegions = Object.keys(grouped).sort();
    const orderedRegions = [...regionOrder.filter(r => grouped[r]), ...allRegions.filter(r => !regionOrder.includes(r))];
    
    orderedRegions.forEach(region => {
        const cities = grouped[region];
        const regionTotal = Object.values(cities).reduce((sum, sites) => sum + sites.length, 0);
        
        html += '<div class="attention-region-card">';
        html += '<div class="attention-region-header">' + region + '<span class="attention-region-count">' + regionTotal + '个站点</span></div>';
        html += '<div class="attention-region-content">';
        
        Object.keys(cities).sort((a, b) => String(a).localeCompare(String(b), 'zh-Hans-CN')).forEach(city => {
            const sites = cities[city];
            html += '<div class="attention-city-block">';
            html += '<div class="attention-city-title">' + city + ' (' + sites.length + ')</div>';
            html += '<div class="attention-city-sites">';
            sites.forEach(site => {
                const siteId = containerId + '_' + (metricName === '闯红灯率' ? 'rl' : 'rv') + '_' + siteIndex++;
                html += '<div class="attention-site-row" onclick="filterTableBySite(\'' + site.name.replace(/'/g, "\\'") + '\')">';
                html += '<div class="attention-site-info">';
                html += '<div class="attention-site-name">' + site.name + '</div>';
                if (metricName === '闯红灯率' || metricName === '里程逆行率') {
                    const _isRl = metricName === '闯红灯率';
                    // 优先取 station_rating.json 周维度修正值（闯红灯周/逆行周，数组形式）最后一个非空值
                    let _src = null;
                    if (Array.isArray(site.weeklyData)) {
                        _src = site.weeklyData.filter(v => v !== null && v !== undefined && v !== '' && v !== '-');
                    }
                    // 无有效值时回退明细表聚合
                    if (!_src || _src.length === 0) {
                        const _agg = _isRl ? getDetailWeeklyRedlight(site.name) : getDetailWeeklyReverse(site.name);
                        _src = _agg.values.filter(v => v !== null && v !== undefined && v !== '' && v !== '-');
                    }
                    const _last = _src.length ? _src[_src.length - 1] : null;
                    let _pct = '-';
                    if (_last !== null) {
                        const _v = parseFloat(_last);
                        if (!isNaN(_v)) _pct = (_v > 1 ? _v : _v * 100).toFixed(2) + '%';
                    }
                    html += '<div class="attention-site-weekly">上周达成率：' + _pct + '</div>';
                }
                html += '</div>';
                html += '<div class="attention-site-chart"><canvas id="siteChart_' + siteId + '" width="140" height="60"></canvas></div>';
                html += '</div>';
            });
            html += '</div></div>';
        });
        
        html += '</div></div>';
    });
    
    return html;
}

// 渲染每个站点的周维度小图表
// chunkFrom/chunkTo（可选）：只渲染 sorted 数组的 [chunkFrom, chunkTo) 区间，供分批渲染用（canvas 编号与全量一致）
function renderSiteCharts(containerId, tabIndex, warnings, metricName, target, unit, chunkFrom, chunkTo) {
    const weekLabels = ['第一周', '第二周', '第三周', '第四周', '第五周'];

    // 按大区→城市排序，与renderGroupedSitesWithChart中的顺序一致（固定大区序 + 中文城市名拼音序）
    const regionOrder = ['华北一区', '华北二区', '华北三区', '华东大区', '中南大区'];
    const sorted = [...warnings].sort((a, b) => {
        const ra = regionOrder.indexOf(a.region || '');
        const rb = regionOrder.indexOf(b.region || '');
        const ia = ra === -1 ? 99 : ra;
        const ib = rb === -1 ? 99 : rb;
        if (ia !== ib) return ia - ib;
        return String(a.city || '').localeCompare(String(b.city || ''), 'zh-Hans-CN');
    });
    const startI = (typeof chunkFrom === 'number') ? chunkFrom : 0;
    const endI = (typeof chunkTo === 'number') ? Math.min(chunkTo, sorted.length) : sorted.length;

    for (let ci = startI; ci < endI; ci++) {
        const w = sorted[ci];
        const canvasId = 'siteChart_' + containerId + '_' + (metricName === '闯红灯率' ? 'rl' : metricName === '里程逆行率' ? 'rv' : metricName === '戴盔系带率' ? 'hl' : metricName === '灯路口超速率' ? 'sp' : 'rv') + '_' + ci;
        const canvas = document.getElementById(canvasId);
        if (!canvas) continue;
        
        // 销毁旧图表实例
        const existingChart = Chart.getChart(canvas);
        if (existingChart) {
            existingChart.destroy();
        }
        
        const ctx = canvas.getContext('2d');
        const hasDetailLabels = w.weeklyData && Array.isArray(w.weeklyData.labels);
        const data = (hasDetailLabels ? w.weeklyData.values : w.weeklyData).map(v => {
            const num = parseFloat(v);
            return isNaN(num) ? null : (num > 1 ? num : num * 100);
        });
        const labels = hasDetailLabels ? w.weeklyData.labels : weekLabels.slice(0, data.length || weekLabels.length);
        
        const isRed = metricName === '闯红灯率' || metricName === '戴盔系带率';
        const lineColor = isRed ? 'rgba(220, 38, 38, 0.8)' : 'rgba(234, 88, 12, 0.8)';
        const bgColor = isRed ? 'rgba(220, 38, 38, 0.1)' : 'rgba(234, 88, 12, 0.1)';
        
        new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [{
                    data: data,
                    borderColor: lineColor,
                    backgroundColor: bgColor,
                    borderWidth: 2.5,
                    tension: 0.3,
                    pointRadius: 4,
                    pointHoverRadius: 6,
                    pointBackgroundColor: '#fff',
                    pointBorderWidth: 2,
                    fill: true
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        enabled: false,
                        position: 'nearest',
                        callbacks: {
                            label: function(context) {
                                return context.parsed.y.toFixed(2) + unit;
                            }
                        },
                        external: function(context) {
                            const tooltip = context.tooltip;
                            const chart = context.chart;
                            let tooltipEl = chart.canvas.parentElement.querySelector('.site-chart-tooltip');
                            if (!tooltipEl) {
                                tooltipEl = document.createElement('div');
                                tooltipEl.className = 'site-chart-tooltip';
                                chart.canvas.parentElement.appendChild(tooltipEl);
                            }
                            if (tooltip.opacity === 0) {
                                tooltipEl.style.opacity = '0';
                                return;
                            }
                            const title = tooltip.title && tooltip.title.length ? tooltip.title[0] : '';
                            const body = tooltip.body && tooltip.body.length ? tooltip.body[0].lines[0] : '';
                            tooltipEl.innerHTML = (title ? '<div>' + title + '</div>' : '') + (body ? '<div>' + body + '</div>' : '');
                            tooltipEl.style.opacity = '1';
                        }
                    }
                },
                scales: {
                    x: {
                        display: true,
                        ticks: { font: { size: 9 } },
                        grid: { display: false }
                    },
                    y: {
                        display: true,
                        ticks: { 
                            font: { size: 9 },
                            callback: function(value) { return value.toFixed(1) + unit; }
                        },
                        grid: { color: 'rgba(0,0,0,0.05)' }
                    }
                }
            }
        });
    }
}

// ===== 重点关注图表懒渲染 + 分批渲染（2026-09-27）=====
// 问题：首屏对全部 tab 的全部站点一次性 new Chart（几十上百个实例），阻塞主线程 20 秒+，
//       且隐藏 tab 里的 canvas 尺寸为 0，画了也白画。
// 方案：只有当前激活 tab 的图表立即分批渲染（每批 3 个，让出主线程）；
//       非激活 tab 的图表先入队，switchAttentionCategory 切到时再画。
var _pendingAttentionCharts = {};
function queueSiteCharts(containerId, tabIndex, warnings, metricName, target, unit) {
    var key = containerId + '_' + tabIndex;
    _pendingAttentionCharts[key] = { containerId: containerId, tabIndex: tabIndex, warnings: warnings, metricName: metricName, target: target, unit: unit };
    var content = document.getElementById('attentionCategory_' + tabIndex + '_' + containerId);
    if (content && content.classList.contains('active')) _renderAttentionTabCharts(key);
    // 非激活 tab：等 switchAttentionCategory 切换时再画
}
function _renderAttentionTabCharts(key) {
    var job = _pendingAttentionCharts[key];
    if (!job || !job.warnings || !job.warnings.length) { delete _pendingAttentionCharts[key]; return; }
    delete _pendingAttentionCharts[key];
    var BATCH = 3;
    var i = 0;
    (function batch() {
        if (i >= job.warnings.length) return;
        var to = Math.min(i + BATCH, job.warnings.length);
        renderSiteCharts(job.containerId, job.tabIndex, job.warnings, job.metricName, job.target, job.unit, i, to);
        i = to;
        setTimeout(batch, 0);
    })();
}

// 切换重点关注分类
function switchAttentionCategory(containerId, index) {
    const container = document.getElementById(containerId);
    if (!container) return;
    
    const tabs = container.querySelectorAll('.attention-category-tab');
    const contents = container.querySelectorAll('.attention-category-content');
    
    tabs.forEach((tab, i) => {
        tab.classList.toggle('active', i === index);
    });
    contents.forEach((content, i) => {
        content.classList.toggle('active', i === index);
    });

    // 懒渲染：切到的 tab 若有排队图表则立即分批渲染
    var key = containerId + '_' + index;
    if (_pendingAttentionCharts[key]) _renderAttentionTabCharts(key);
}

// 点击重点关注标签时筛选明细表
function filterBySite(siteName, cityName) {
    // 设置站点筛选下拉框
    const siteSelect = document.getElementById('ratingSite');
    if (siteSelect) {
        // 查找匹配的选项
        const options = siteSelect.options;
        for (let i = 0; i < options.length; i++) {
            if (options[i].text === siteName) {
                siteSelect.selectedIndex = i;
                break;
            }
        }
    }
    
    // 如果有城市名，也设置城市筛选
    if (cityName) {
        const citySelect = document.getElementById('ratingCity');
        if (citySelect) {
            const options = citySelect.options;
            for (let i = 0; i < options.length; i++) {
                if (options[i].text === cityName) {
                    citySelect.selectedIndex = i;
                    break;
                }
            }
        }
    }
    
    // 触发筛选
    applyFilter('rating');
    
    // 滚动到明细表
    const table = document.getElementById('ratingTable');
    if (table) {
        table.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

function renderComplianceFineAttention(data) {
    const el = document.getElementById('complianceAttention');
    if (!data.length) { el.innerHTML = ''; return; }

    // Filter to site-level rows only (not area/city aggregation)
    const siteRows = data.filter(r => {
        const name = r.区域 || '';
        return name.trim() !== '' && !name.includes('兴必达（') && !name.includes('兴必达( ') && name.trim() !== (r.分区 || '') && name.trim() !== (r.大区 || '');
    });

    if (!siteRows.length) { el.innerHTML = ''; return; }

    // Fine items to display
    const fineItems = [
        { key: '早会罚款', label: '早会罚款' },
        { key: '自检罚款', label: '自检罚款' },
        { key: '督导罚款', label: '督导罚款' },
        { key: '标准化不达标罚款', label: '标准化罚款' },
        { key: '虚假消毒罚款', label: '消毒罚款' },
        { key: '装备罚款', label: '装备罚款' },
        { key: '健康证处罚金额', label: '健康证罚款' }
    ];

    // Group by 大区
    const regionOrder = ['华北一区','华北二区','华北三区','华东大区','中南大区'];
    const grouped = {};
    for (const r of siteRows) {
        const rg = r.大区 || '未知';
        if (!grouped[rg]) grouped[rg] = [];
        grouped[rg].push(r);
    }

    // Sort regions by regionOrder
    const sortedRegions = Object.keys(grouped).sort((a, b) => {
        const ia = regionOrder.indexOf(a), ib = regionOrder.indexOf(b);
        if (ia === -1 && ib === -1) return a.localeCompare(b);
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
    });

    let html = '<div class="attention-box"><h4>⚠ 重点关注（城市罚款合计）</h4>';

    for (const region of sortedRegions) {
        const rows = grouped[region];
        // 只保留城市汇总行（区域为纯城市名，不含"兴必达"等站点标识）
        const topCities = rows.filter(r => {
            const area = r.区域 || '';
            const isCityRow = area && !area.includes('兴必达') && !area.includes('网络') && !area.includes('站');
            return isCityRow && (parseFloat(r.甲方预计总罚款) || 0) > 0;
        });
        if (!topCities.length) continue;

        html += '<div class="fine-area-group">';
        html += '<div class="fine-area-title">' + esc(region) + '</div>';
        for (const city of topCities) {
            const cityName = city.区域 || '未知';
            const cityTotal = parseFloat(city.甲方预计总罚款) || 0;
            const cityCls = cityTotal >= 5000 ? 'red' : (cityTotal >= 2000 ? 'yellow' : 'green');
            const fineDetails = fineItems
                .filter(f => (parseFloat(city[f.key]) || 0) > 0)
                .map(f => '<span class="fine-item">' + f.label + ' ' + money(parseFloat(city[f.key]) || 0) + '</span>')
                .join('');
            html += '<div class="score-region-block"><div style="display:flex;align-items:baseline;gap:10px;margin:8px 0 2px 0;"><span class="score-city-name" style="color:#1e293b;font-weight:700;font-size:0.92rem;">' + esc(cityName) + '</span><span class="attention-tag ' + cityCls + '" style="font-weight:700;font-size:0.95rem;">合计 ' + money(cityTotal) + '</span></div>';
            if (fineDetails) {
                html += '<div class="fine-items-row" style="margin-bottom:4px;">' + fineDetails + '</div>';
            }
            html += '</div>';
        }
        html += '</div>';
    }

    html += '</div>';
    el.innerHTML = html;
}

// ===== Render Tables =====
function renderSafetyTable(data) {
    const tbody = document.querySelector('#safetyTable tbody');
    const info = document.getElementById('safetyInfo');
    if (!data.length) { tbody.innerHTML = '<tr class="empty-row"><td colspan="33">暂无数据</td></tr>'; info.textContent = '暂无数据'; return; }
    info.innerHTML = '共 <strong>' + data.length + '</strong> 条记录';
    
    // Update day headers dynamically from data
    const dayLabels = data[0]?.日标签 || [];
    const safetyHeader = document.getElementById('safetyTableHeader');
    if (safetyHeader && dayLabels.length) {
        const helmetHeaders = safetyHeader.querySelectorAll('.day-header-helmet');
        const speedHeaders = safetyHeader.querySelectorAll('.day-header-speed');
        helmetHeaders.forEach((th, i) => {
            if (i < dayLabels.length && dayLabels[i]) th.textContent = dayLabels[i];
        });
        speedHeaders.forEach((th, i) => {
            if (i < dayLabels.length && dayLabels[i]) th.textContent = dayLabels[i];
        });
    }
    
    tbody.innerHTML = data.map(r => {
        const isCity = (!r.站点 || r.站点.trim() === '') || (r.城市 && r.站点 && r.城市.trim() === r.站点.trim());
        const isArea = (!r.站点 || r.站点.trim() === '');
        const rowClass = isCity ? ('city-row' + (isArea ? ' area-row' : ' real-city')) : '';
        const hScoreValid = r.戴盔得分 !== undefined && r.戴盔得分 !== null && r.戴盔得分 !== '' && r.戴盔得分 !== '-';
        const sScoreValid = r.超速得分 !== undefined && r.超速得分 !== null && r.超速得分 !== '' && r.超速得分 !== '-';
        const helmetScore = hScoreValid ? r.戴盔得分 : calcHelmetScore(r.戴盔系带率);
        const speedScore = sScoreValid ? r.超速得分 : calcSpeedScore(r.超速率);
        return '<tr' + (rowClass ? ' class="' + rowClass + '"' : '') + '>' +
        '<td>' + esc(r.大区) + '</td><td>' + esc(r.分区) + '</td><td>' + esc(r.城市) + '</td><td class="name-cell">' + esc(r.站点) + '</td>' +
        '<td>' + num(r.权益得分, 2) + '</td>' +
        '<td>' + rateBadge(r.戴盔系带率, 0.97, 'higher') + '</td>' +
        '<td>' + num(helmetScore, 2) + '</td>' +
        r.戴盔周.map(w => '<td>' + weekCell(w, 0.97, 'higher') + '</td>').join('') +
        r.戴盔日.map(d => '<td>' + weekCell(d, 0.97, 'higher') + '</td>').join('') +
        '<td>' + rateBadge(r.超速率, 0.04, 'lower') + '</td>' +
        '<td>' + num(speedScore, 2) + '</td>' +
        r.超速周.map(w => '<td>' + weekCell(w, 0.04, 'lower') + '</td>').join('') +
        r.超速日.map(d => '<td>' + weekCell(d, 0.04, 'lower') + '</td>').join('') +
    '</tr>';
    }).join('');
}

function renderRatingTable(data) {
    const tbody = document.querySelector('#ratingTable tbody');
    const info = document.getElementById('ratingInfo');
    if (!data.length) { tbody.innerHTML = '<tr class="empty-row"><td colspan="34">暂无数据</td></tr>'; info.textContent = '暂无数据'; return; }
    info.innerHTML = '共 <strong>' + data.length + '</strong> 条记录';
    
    // Update day headers dynamically from data
    const dayLabels = data[0]?.日标签 || [];
    const ratingHeader = document.getElementById('ratingTableHeader');
    if (ratingHeader && dayLabels.length) {
        const redlightHeaders = ratingHeader.querySelectorAll('.day-header-redlight');
        const reverseHeaders = ratingHeader.querySelectorAll('.day-header-reverse');
        redlightHeaders.forEach((th, i) => {
            if (i < dayLabels.length && dayLabels[i]) th.textContent = dayLabels[i];
        });
        reverseHeaders.forEach((th, i) => {
            if (i < dayLabels.length && dayLabels[i]) th.textContent = dayLabels[i];
        });
    }
    
    tbody.innerHTML = data.map(r => {
        const isCity = (!r.站点 || r.站点.trim() === '') || (r.城市 && r.站点 && r.城市.trim() === r.站点.trim());
        const isArea = (!r.站点 || r.站点.trim() === '');
        const rowClass = isCity ? ('city-row' + (isArea ? ' area-row' : ' real-city')) : '';
        return '<tr' + (rowClass ? ' class="' + rowClass + '"' : '') + '>' +
        '<td>' + esc(r.大区) + '</td><td>' + esc(r.分区) + '</td><td>' + esc(r.城市) + '</td><td class="name-cell">' + esc(r.站点) + '</td>' +
        '<td>' + rateBadge(r.闯红灯率, 0.23, 'lower') + '</td><td>' + num(r.闯红灯得分, 2) + '</td>' +
        r.闯红灯周.map(w => '<td>' + weekCell(w, 0.23, 'lower') + '</td>').join('') +
        r.闯红灯日.map(d => '<td>' + weekCell(d, 0.23, 'lower') + '</td>').join('') +
        '<td>' + rateBadge(r.里程逆行率, 0.03, 'lower') + '</td><td>' + num(r.逆行得分, 2) + '</td>' +
        r.逆行周.map(w => '<td>' + weekCell(w, 0.03, 'lower') + '</td>').join('') +
        r.逆行日.map(d => '<td>' + weekCell(d, 0.03, 'lower') + '</td>').join('') +
        '<td>' + rateBadge(r.工装检核率, 0.8, 'higher') + '</td><td>' + rateBadge(r.美团工服率, 0.92, 'higher') + '</td><td>' + num(r.服装得分, 1) + '</td>' +
    '</tr>';
    }).join('');
}

function renderComplianceTable(data) {
    const tbody = document.querySelector('#complianceTable tbody');
    const info = document.getElementById('complianceInfo');
    if (!data.length) { tbody.innerHTML = '<tr class="empty-row"><td colspan="18">暂无数据</td></tr>'; info.textContent = '暂无数据'; return; }
    info.innerHTML = '共 <strong>' + data.length + '</strong> 条记录';

    // Render total company box
    const totalEl = document.getElementById('complianceTotal');
    const totalRow = store.compliance.find(r => r.区域 === '兴必达（江苏）网络科技有限公司' && !r.大区 && !r.分区);
    if (totalRow) {
        totalEl.innerHTML = '<div class="total-company-box"><h4>总公司汇总 - 兴必达（江苏）网络科技有限公司</h4><div class="total-company-grid">' +
            '<div class="total-item"><div class="val">' + money(totalRow.甲方预计总罚款) + '</div><div class="lbl">甲方预计总罚款</div></div>' +
            '<div class="total-item"><div class="val">' + num(totalRow.早会驳回数) + '</div><div class="lbl">早会驳回数</div></div>' +
            '<div class="total-item"><div class="val">' + money(totalRow.早会罚款) + '</div><div class="lbl">早会罚款</div></div>' +
            '<div class="total-item"><div class="val">' + num(totalRow.自检驳回) + '</div><div class="lbl">自检驳回</div></div>' +
            '<div class="total-item"><div class="val">' + money(totalRow.自检罚款) + '</div><div class="lbl">自检罚款</div></div>' +
            '<div class="total-item"><div class="val">' + num(totalRow.督导驳回) + '</div><div class="lbl">督导驳回</div></div>' +
            '<div class="total-item"><div class="val">' + money(totalRow.督导罚款) + '</div><div class="lbl">督导罚款</div></div>' +
            '<div class="total-item"><div class="val">' + rateBadge(totalRow.标准化率, 0.95, 'higher') + '</div><div class="lbl">餐箱标准化率</div></div>' +
            '<div class="total-item"><div class="val">' + money(totalRow.标准化不达标罚款) + '</div><div class="lbl">不达标罚款</div></div>' +
            '<div class="total-item"><div class="val">' + num(totalRow.虚假消毒数) + '</div><div class="lbl">虚假消毒数</div></div>' +
            '<div class="total-item"><div class="val">' + money(totalRow.虚假消毒罚款) + '</div><div class="lbl">虚假消毒罚款</div></div>' +
            '<div class="total-item"><div class="val">' + num(totalRow.装备不合格数) + '</div><div class="lbl">装备不合格数</div></div>' +
            '<div class="total-item"><div class="val">' + money(totalRow.装备罚款) + '</div><div class="lbl">装备罚款合计</div></div>' +
            '<div class="total-item"><div class="val">' + money(totalRow.健康证处罚金额) + '</div><div class="lbl">健康证处罚金额</div></div>' +
        '</div></div>';

        // 大区维度汇总 - responsive to filters
        const curCompRegion = document.getElementById('complianceRegion')?.value || '';
        const curCompZone = document.getElementById('complianceZone')?.value || '';
        const curCompArea = document.getElementById('complianceArea')?.value || '';
        const fullCompData = store.compliance;

        const fields = [
            {key:'甲方预计总罚款', label:'甲方预计总罚款', fmt: money},
            {key:'早会驳回数', label:'早会驳回数', fmt: num},
            {key:'早会罚款', label:'早会罚款', fmt: money},
            {key:'自检驳回', label:'自检驳回', fmt: num},
            {key:'自检罚款', label:'自检罚款', fmt: money},
            {key:'督导驳回', label:'督导驳回', fmt: num},
            {key:'督导罚款', label:'督导罚款', fmt: money},
            {key:'标准化率', label:'餐箱标准化率', fmt: v => rateBadge(v, 0.95, 'higher')},
            {key:'标准化不达标罚款', label:'不达标罚款', fmt: money},
            {key:'虚假消毒数', label:'虚假消毒数', fmt: num},
            {key:'虚假消毒罚款', label:'虚假消毒罚款', fmt: money},
            {key:'装备不合格数', label:'装备不合格数', fmt: num},
            {key:'装备罚款', label:'装备罚款', fmt: money},
            {key:'健康证处罚金额', label:'健康证处罚金额', fmt: money},
        ];

        // Build list of cards to show
        let compCards = [];
        if (curCompArea) {
            // 区域 selected: show one card for that 区域
            const aggRows = fullCompData.filter(r => r.区域 === curCompArea && r.区域 !== '兴必达（江苏）网络科技有限公司');
            compCards.push({title: '区域汇总 - ' + curCompArea, rows: aggRows});
        } else if (curCompZone) {
            // 分区 selected: show one card for that 分区
            const aggRows = fullCompData.filter(r => r.分区 === curCompZone && r.区域 !== '兴必达（江苏）网络科技有限公司');
            compCards.push({title: '分区汇总 - ' + curCompZone, rows: aggRows});
        } else if (curCompRegion) {
            // 大区 selected: show that 大区 card using sub-total rows
            const aggRows = fullCompData.filter(r => r.大区 === curCompRegion && r.区域 === r.分区);
            compCards.push({title: '大区汇总 - ' + curCompRegion, rows: aggRows});
        } else {
            // No filter: show all 大区 cards
            const areaOrder = ['华北一区','华北二区','华北三区','华东大区','中南大区'];
            let allAreas = [...new Set(fullCompData.filter(r => r.大区 && r.大区.trim()).map(r => r.大区))];
            allAreas.sort((a,b) => {
                const ia = areaOrder.indexOf(a), ib = areaOrder.indexOf(b);
                if (ia === -1 && ib === -1) return a.localeCompare(b);
                if (ia === -1) return 1;
                if (ib === -1) return -1;
                return ia - ib;
            });
            allAreas.forEach(area => {
                const aggRows = fullCompData.filter(r => r.大区 === area && r.区域 === r.分区);
                compCards.push({title: '大区汇总 - ' + area, rows: aggRows});
            });
        }

        let areaHtml = '';
        compCards.forEach(card => {
            if (!card.rows.length) return;
            const agg = {};
            fields.forEach(f => {
                if (f.key === '标准化率') {
                    const vals = card.rows.map(r => parseFloat(r[f.key])).filter(v => !isNaN(v));
                    agg[f.key] = vals.length ? vals.reduce((a,b)=>a+b,0)/vals.length : 0;
                } else {
                    agg[f.key] = card.rows.reduce((s,r) => s + (parseFloat(r[f.key])||0), 0);
                }
            });
            areaHtml += '<div class="total-company-box" style="background:linear-gradient(135deg,#f0f9ff,#e0f2fe);border-color:#7dd3fc;margin-top:10px"><h4>' + card.title + '</h4><div class="total-company-grid">' +
                fields.map(f => '<div class="total-item"><div class="val">' + f.fmt(agg[f.key]) + '</div><div class="lbl">' + f.label + '</div></div>').join('') +
            '</div></div>';
        });
        totalEl.innerHTML += areaHtml;
    } else {
        totalEl.innerHTML = '';
    }

    // Filter out the total company row from the table
    const displayData = data.filter(r => r.区域 !== '兴必达（江苏）网络科技有限公司' || r.大区 || r.分区);

    tbody.innerHTML = displayData.map(r => {
        const areaKey = esc(r.区域 || '');
        // Identify row level（注意：此时大区/分区已被 fillHierarchy 填充，不能再依赖 !r.大区/!r.分区，
        // 改按名称形态判定：城市行不含"兴必达"/"站"，且不是大区/分区汇总行本身）
        const isAreaSum = r.大区 && r.区域 === r.分区;
        const isCitySum = !isAreaSum && r.区域 && r.区域 !== r.分区 && r.区域 !== '兴必达（江苏）网络科技有限公司' && !r.区域.includes('兴必达') && !r.区域.includes('站');
        const rowClass = isAreaSum ? 'city-row area-row' : isCitySum ? 'city-row real-city' : '';
        const rowLevel = isAreaSum ? 'area' : isCitySum ? 'city' : 'station';
        return '<tr' + (rowClass ? ' class="' + rowClass + '"' : '') + '>' +
            '<td class="sticky-col col-0">' + esc(r.大区) + '</td><td class="sticky-col col-1">' + esc(r.分区) + '</td><td class="sticky-col col-2 name-cell">' + esc(r.区域) + '</td>' +
            '<td class="sticky-col col-3">' + totalFineLink(r) + '</td>' +
            '<td>' + num(r.早会驳回数) + '</td>' +
            '<td>' + penaltyLink(r.早会罚款, areaKey, 'meeting', rowLevel) + '</td>' +
            '<td>' + num(r.自检驳回) + '</td>' +
            '<td>' + penaltyLink(r.自检罚款, areaKey, 'inspection_self', rowLevel) + '</td>' +
            '<td>' + num(r.督导驳回) + '</td>' +
            '<td>' + penaltyLink(r.督导罚款, areaKey, 'inspection_supervise', rowLevel) + '</td>' +
            '<td>' + rateBadge(r.标准化率, 0.95, 'higher') + '</td>' +
            '<td>' + penaltyLink(r.标准化不达标罚款, areaKey, 'disinfect', rowLevel) + '</td>' +
            '<td>' + num(r.虚假消毒数) + '</td>' +
            '<td>' + penaltyLink(r.虚假消毒罚款, areaKey, 'disinfect', rowLevel) + '</td>' +
            '<td>' + num(r.装备不合格数) + '</td>' +
            '<td>' + penaltyLink(r.装备罚款, areaKey, 'equipment', rowLevel) + '</td>' +
            '<td>' + pct(r.装备合规率) + '</td>' +
            '<td>' + penaltyLink(r.健康证处罚金额, areaKey, 'health', rowLevel) + '</td>' +
        '</tr>';
    }).join('');
}

function totalFineLink(r) {
    const val = r.甲方预计总罚款;
    if (val === '' || val === '-' || val === undefined) return '-';
    const n = parseFloat(val);
    if (isNaN(n) || n === 0) return '-';
    const amount = '¥' + n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const areaKey = (r.区域 || '').toString().trim();
    const dataStr = encodeURIComponent(JSON.stringify({
        早会罚款: r.早会罚款, 自检罚款: r.自检罚款, 督导罚款: r.督导罚款,
        标准化不达标罚款: r.标准化不达标罚款, 虚假消毒罚款: r.虚假消毒罚款,
        装备罚款: r.装备罚款, 健康证处罚金额: r.健康证处罚金额
    }));
    return '<span class="penalty-link" onclick="showTotalFineDetail(\'' + esc(areaKey).replace(/'/g, "\\'") + '\',\'' + dataStr + '\')">' + amount + '</span>';
}

function penaltyLink(val, areaKey, type, level) {
    if (val === '' || val === '-' || val === undefined) return '-';
    const n = parseFloat(val);
    if (isNaN(n) || n === 0) return '-';
    const amount = '¥' + n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return '<span class="penalty-link" onclick="showDetail(\'' + esc(areaKey).replace(/'/g, "\\'") + '\',\'' + type + '\',\'' + (level || '') + '\')">' + amount + '</span>';
}

// ===== 安全事故明细表（组织层级版，2026-09-27）=====
// 对齐履约达成处罚-周度表样式：4 冻结列（大区/区域/城市/站点名称）+ 级联多选筛选 +
// 显示层级按钮 + 列筛选三角；KPI 汇总卡逻辑沿用旧 renderAccidentTable（计数/金额求和、百万单事故数取平均）。
// 上周完成单量：站维度取 data/orders_site.json（M盘 _数据明细_*(日期)*.xlsx 每周更新，_build_orders_site.py 生成）：
//   站点行=文件值（站点名精确匹配 → 「集约配送-」前缀兜底）；城市/区域/总公司行=表内子行求和；
//   源里有而表里没有的站（如 天津金光/张家口金悦）按站点名【城市】自动补行到对应城市下。
// 手填列（上报保险数/小额事故数/公司承担/骑手承担/工单迟报数/保险超时数）：点击单元格编辑，
//   Enter 保存 / Esc 取消，经 POST /sync 持久化到 data/accident_manual.json（行键=大区|分区|区域）。
//   上层行=子行求和，该行手填过则优先用手填值。
// 迟报罚款/超时罚款/百万单事故数：用户公式（2026-09-27）见 ACC_COMPUTED 注释，仅站点行按公式算，上层行由聚合得出。
//   小额赔付单均：用户要求移除该列（2026-09-27）。
var ACC_COMPANY = '兴必达（江苏）网络科技有限公司';
var ACC_REGION_ORDER = ['华北一区','华北二区','华北三区','华东大区','中南大区'];
var ACC_COLS = [
    {key:'上报保险数', label:'上报保险数', fmt:'num', edit:true},
    {key:'小额事故数', label:'小额事故数', fmt:'num', edit:true},
    {key:'公司承担', label:'公司承担', fmt:'money', edit:true},
    {key:'骑手承担', label:'骑手承担', fmt:'money', edit:true},
    {key:'工单迟报数', label:'工单迟报数', fmt:'num', edit:true},
    {key:'迟报罚款', label:'迟报罚款', fmt:'money', computed:true},
    {key:'保险超时数', label:'保险超时数', fmt:'num', edit:true},
    {key:'超时罚款', label:'超时罚款', fmt:'money', computed:true},
    {key:'上周完成单量', label:'上周完成单量', fmt:'num'},
    {key:'百万单事故数', label:'百万单事故数', fmt:'badge', computed:true}
];
// 计算列（用户公式 2026-09-27）：覆盖 Excel 原值，仅站点行按公式算，上层行由聚合得出
//   迟报罚款 = 工单迟报数 * 1000 元
//   超时罚款 = 保险超时数 * 1000 元
//   百万单事故数 = 上报保险数 / 上周完成单量 * 1000000（分母缺失/为0则记空）
var ACC_COMPUTED = ['迟报罚款', '超时罚款', '百万单事故数'];
var ACC_SUM_COLS = ['上报保险数','小额事故数','公司承担','骑手承担','工单迟报数','迟报罚款','保险超时数','超时罚款','上周完成单量'];
var accState = { region: [], subregion: [], city: [], site: [] };
var ACC_SEARCH = '';      // 面板头部搜索框（与 KPI 卡 + 明细表联动）
var ACC_HDR_IDS = ['accidentSearch','accidentRegion','accidentZone','accidentCity','accidentStation'];
var ACC_COL_FILTER = {};
var accView = { subregion: true, merchant: true, site: true };
var ACC_VIEWROWS = [];
var ACC_MANUAL = {};   // data/accident_manual.json（手填单元格持久化）
var ORDERS_SITE = null; // data/orders_site.json（M盘站维度完成单量）

function accNum(v) {
    if (v === '' || v === null || v === undefined || v === '-' || v === 'NULL') return null;
    var n = parseFloat(v);
    return isNaN(n) ? null : n;
}
function accRowKey(dq, fq, area) { return dq + '|' + fq + '|' + area; }
function accFmt(fmt, v) {
    if (fmt === 'badge') {
        if (v === null || v === undefined) return '<span class="badge badge-good">-</span>';
        var n = v > 100 ? v / 100 : v;
        var cls = n <= 5 ? 'badge-good' : n <= 6 ? 'badge-warn' : 'badge-bad';
        return '<span class="badge ' + cls + '">' + v.toFixed(2) + '</span>';
    }
    if (v === null || v === undefined) return '-';
    if (fmt === 'money') return money(v);
    return num(v);
}
function accSortRegions(opts) {
    return opts.slice().sort(function(a, b) {
        var ia = ACC_REGION_ORDER.indexOf(a), ib = ACC_REGION_ORDER.indexOf(b);
        if (ia === -1 && ib === -1) return a.localeCompare(b, 'zh');
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
    });
}

// ---------- 视图模型：层级推导 + 单量 overlay + 手填合并 + 自底向上聚合 ----------
function accidentPrepare() {
    var src = store.accident || [];
    var rows = [];
    var lastArea = null, lastCity = null, companyRow = null;
    src.forEach(function(r0) {
        var area = String(r0.区域 || '').trim();
        var dq = String(r0.大区 || '').trim(), fq = String(r0.分区 || '').trim();
        if (!area && !dq && !fq) return;
        var lv;
        if (area === ACC_COMPANY && !dq && !fq) lv = 'company';
        else if (area && area === fq) lv = 'area';
        else if (area && area.indexOf('站') < 0 && area.indexOf('兴必达') < 0) lv = 'city';
        else lv = 'site';
        var m = lv === 'site' ? area.match(/【(.+?)】/) : null;
        var row = {
            __level: lv,
            __站点: lv === 'site' ? area : '',
            __城市: lv === 'city' ? area : (m ? m[1] : ''),
            大区: dq, 分区: fq, 区域: area,
            key: accRowKey(dq, fq, area),
            base: {}, eff: {}, man: {}, _kids: [], _parent: null, _new: false
        };
        ACC_COLS.forEach(function(c) { row.base[c.key] = accNum(r0[c.key]); });
        if (lv === 'company') companyRow = row;
        if (lv === 'area') { lastArea = row; lastCity = null; }
        if (lv === 'city') { lastCity = row; }
        row._parent = lv === 'site' ? (lastCity || lastArea) : (lv === 'city' ? (lastArea || companyRow) : (lv === 'area' ? companyRow : null));
        rows.push(row);
    });
    rows.forEach(function(r) { if (r._parent && r._parent !== r) r._parent._kids.push(r); });

    // 上周完成单量 overlay（站点行）：精确名 → 「集约配送-」前缀兜底
    var consumed = {};
    if (ORDERS_SITE && ORDERS_SITE.sites) {
        rows.forEach(function(row) {
            if (row.__level !== 'site') return;
            if (ORDERS_SITE.sites[row.区域] !== undefined) {
                row.base['上周完成单量'] = ORDERS_SITE.sites[row.区域];
                consumed[row.区域] = true;
            } else if (ORDERS_SITE.sites['集约配送-' + row.区域] !== undefined) {
                row.base['上周完成单量'] = ORDERS_SITE.sites['集约配送-' + row.区域];
                consumed['集约配送-' + row.区域] = true;
            }
        });
        // 源里新增站点自动补行（按站点名【城市】挂到对应城市行下）
        var inserts = [];
        Object.keys(ORDERS_SITE.sites).forEach(function(name) {
            if (consumed[name]) return;
            var bare = name.replace(/^集约配送-/, '');
            if (bare !== name && (consumed[bare] || rows.some(function(r) { return r.区域 === bare; }))) { consumed[name] = true; return; }
            var m = name.match(/【(.+?)】/);
            if (!m) return;
            var cityRow = null;
            for (var i = 0; i < rows.length; i++) {
                if (rows[i].__level === 'city' && rows[i].区域 === m[1]) { cityRow = rows[i]; break; }
            }
            if (!cityRow) return;
            inserts.push({ city: cityRow, name: name, v: ORDERS_SITE.sites[name] });
            consumed[name] = true;
        });
        inserts.forEach(function(ins) {
            var idx = -1;
            for (var i = rows.length - 1; i >= 0; i--) {
                if (rows[i] === ins.city) { idx = i; break; }
                if (rows[i].__level === 'site' && rows[i]._parent === ins.city) { idx = i; break; }
            }
            var dq = ins.city.大区, fq = ins.city.分区;
            var nr = {
                __level: 'site', __站点: ins.name, __城市: ins.city.区域,
                大区: dq, 分区: fq, 区域: ins.name,
                key: accRowKey(dq, fq, ins.name),
                base: {}, eff: {}, man: {}, _kids: [], _parent: ins.city, _new: true
            };
            ACC_COLS.forEach(function(c) { nr.base[c.key] = null; });
            nr.base['上周完成单量'] = ins.v;
            rows.splice(idx + 1, 0, nr);
            ins.city._kids.push(nr);
        });
    }

    // 手填数据合并（行键=大区|分区|区域）
    rows.forEach(function(row) {
        var me = ACC_MANUAL[row.key];
        if (me) ACC_COLS.forEach(function(c) {
            if (ACC_COMPUTED.indexOf(c.key) >= 0) return; // 计算列不接收手填，一律以公式为准
            if (me[c.key] !== undefined && me[c.key] !== null) {
                row.base[c.key] = accNum(me[c.key]);
                row.man[c.key] = true;
            }
        });
    });

    // 计算列（用户公式 2026-09-27）：仅站点行按公式覆盖 Excel 原值；上层行由下方聚合得出
    //   迟报罚款 = 工单迟报数 × 1000 元；超时罚款 = 保险超时数 × 1000 元；
    //   百万单事故数 = 上报保险数 ÷ 上周完成单量 × 1,000,000（分母缺失/为0记空）
    rows.forEach(function(r) {
        if (r.__level !== 'site') return;
        var lateCnt = accNum(r.base['工单迟报数']);
        r.base['迟报罚款'] = (lateCnt != null) ? lateCnt * 1000 : null;
        var timeoutCnt = accNum(r.base['保险超时数']);
        r.base['超时罚款'] = (timeoutCnt != null) ? timeoutCnt * 1000 : null;
        var insCnt = accNum(r.base['上报保险数']);
        var orders = accNum(r.base['上周完成单量']);
        if (insCnt != null && orders != null && orders !== 0) {
            r.base['百万单事故数'] = insCnt / orders * 1000000;
        } else {
            r.base['百万单事故数'] = null;
        }
    });

    // 自底向上聚合：站点=原值；上层=手填过用手填值，否则 Σ子行（百万单事故数取平均），无子行值回退原值
    for (var i = rows.length - 1; i >= 0; i--) {
        (function(r) {
            ACC_COLS.forEach(function(c) {
                var k = c.key;
                if (r.__level === 'site') { r.eff[k] = r.base[k]; return; }
                if (r.man[k]) { r.eff[k] = r.base[k]; return; }
                var vals = [], sum = 0;
                r._kids.forEach(function(kid) {
                    var v = kid.eff[k];
                    if (v !== null && v !== undefined) { vals.push(v); sum += v; }
                });
                if (!vals.length) { r.eff[k] = r.base[k]; return; }
                r.eff[k] = (k === '百万单事故数') ? sum / vals.length : sum;
            });
        })(rows[i]);
    }
    // 大区排序（用户固定规则，长期有效）：总商汇总恒最前 → 华北一区→华北二区→华北三区→华东大区→中南大区；
    // 未收录的大区排最后（zh 拼音序）；同一大区内保持原相对层级顺序（稳定排序，不打散 区域→城市→站点）
    rows.sort(function(a, b) {
        if (a.__level === 'company') return -1;
        if (b.__level === 'company') return 1;
        var ia = ACC_REGION_ORDER.indexOf(a.大区), ib = ACC_REGION_ORDER.indexOf(b.大区);
        if (ia === ib) return 0;
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
    });
    ACC_VIEWROWS = rows;
    return rows;
}

// ---------- 级联多选筛选（大区/区域/城市/站点） ----------
function accidentOptions(dim) {
    var rs = accState.region, ss = accState.subregion, cs = accState.city;
    var set = {}, opts = [];
    ACC_VIEWROWS.forEach(function(r) {
        var v = null;
        if (dim === 'region') v = r.大区;
        else if (dim === 'subregion') { if (rs.length && rs.indexOf(r.大区) < 0) return; v = r.分区; }
        else if (dim === 'city') {
            if (rs.length && rs.indexOf(r.大区) < 0) return;
            if (ss.length && ss.indexOf(r.分区) < 0) return;
            v = r.__城市;
        } else if (dim === 'site') {
            if (rs.length && rs.indexOf(r.大区) < 0) return;
            if (ss.length && ss.indexOf(r.分区) < 0) return;
            if (cs.length && cs.indexOf(r.__城市) < 0) return;
            v = r.__站点;
        }
        if (!v) return;
        if (!set[v]) { set[v] = 1; opts.push(v); }
    });
    if (dim === 'region') return accSortRegions(opts);
    return opts.sort(function(a, b) { return a.localeCompare(b, 'zh'); });
}
function accBuildDrop(key, options, state) {
    var wrap = document.getElementById('ms-acc-' + key);
    if (!wrap) return;
    var drop = wrap.querySelector('.ms-drop');
    var html = '';
    options.forEach(function(opt) {
        var checked = state.indexOf(opt) >= 0;
        html += '<div class="ms-item' + (checked ? ' checked' : '') + '" onclick="accMsItemClick(\'' + key + '\',\'' + esc(opt) + '\')"><input type="checkbox" value="' + esc(opt) + '"' + (checked ? ' checked' : '') + ' onchange="accMsCheck(\'' + key + '\',\'' + esc(opt) + '\')">' + esc(opt) + '</div>';
    });
    drop.innerHTML = html || '<div class="ms-item">无可选项</div>';
    // 下拉内部点击不冒泡到 document，保证勾选多项时下拉保持张开（多选）
    drop.onclick = function(e) { e.stopPropagation(); };
    var lbl = wrap.querySelector('.ms-label');
    if (state.length === 0) lbl.textContent = '全部';
    else if (state.length <= 2) lbl.textContent = state.join(',');
    else lbl.textContent = state.length + '项';
}
function accMsItemClick(key, val) {
    if (event && event.target && event.target.tagName === 'INPUT') return;
    accMsCheck(key, val);
}
function accMsCheck(key, val) {
    var st = accState[key];
    var idx = st.indexOf(val);
    if (idx >= 0) st.splice(idx, 1); else st.push(val);
    // 级联：剔除在最新选项集中已无效的已选值，再重建下拉
    ['region', 'subregion', 'city', 'site'].forEach(function(d) {
        var opts = accidentOptions(d);
        accState[d] = accState[d].filter(function(v) { return opts.indexOf(v) >= 0; });
    });
    renderAccidentTab();
}
function accToggleMs(key) {
    // 阻止冒泡：否则 document 级「点击空白处收起」会把刚张开的下拉立刻关掉
    if (typeof event !== 'undefined' && event && event.stopPropagation) event.stopPropagation();
    var wrap = document.getElementById('ms-acc-' + key);
    if (!wrap) return;
    var wasOpen = wrap.classList.contains('open');
    document.querySelectorAll('.ms-wrap.open').forEach(function(w) { w.classList.remove('open'); });
    if (!wasOpen) wrap.classList.add('open');
}
// ---------- 明细表筛选行内搜索框（2026-09-28 新增：站点下拉后、清除筛选前） ----------
// 与面板头部搜索框共用同一 ACC_SEARCH：任一处输入，两框同步，KPI 卡 + 明细表一起联动。
function accDtSearchInput(v) {
    ACC_SEARCH = v || '';
    accSyncSearchInputs();
    renderAccidentTab();
}
function accSyncSearchInputs() {
    // 双向同步两个搜索框；跳过正在输入的框，避免光标跳动
    ['accidentSearch', 'accDtSearch'].forEach(function(id) {
        var el = document.getElementById(id);
        if (el && document.activeElement !== el && el.value !== ACC_SEARCH) el.value = ACC_SEARCH;
    });
}
function accClearAll() {
    ['region', 'subregion', 'city', 'site'].forEach(function(d) { accState[d] = []; });
    ACC_COL_FILTER = {};
    ACC_SEARCH = '';
    ACC_HDR_IDS.forEach(function(id) { var el = document.getElementById(id); if (el) el.value = ''; });
    var dt = document.getElementById('accDtSearch');
    if (dt) dt.value = '';
    renderAccidentTab();
}

// ---------- 面板头部筛选（与其他页面一致：搜索 + 大区/区域/城市/站点 级联下拉） ----------
// 头部筛选与明细表筛选**共用同一份 accState**：改任一处，KPI 汇总卡与明细表同步联动。
function accHeaderVals() {
    function v(id) { var el = document.getElementById(id); return el ? (el.value || '') : ''; }
    return { search: v('accidentSearch'), region: v('accidentRegion'), zone: v('accidentZone'), city: v('accidentCity'), station: v('accidentStation') };
}
function accFillSelect(id, options, placeholder, cur) {
    var sel = document.getElementById(id);
    if (!sel) return;
    sel.innerHTML = '<option value="">' + placeholder + '</option>' +
        options.map(function(o) { return '<option value="' + esc(o) + '">' + esc(o) + '</option>'; }).join('');
    sel.value = (cur && options.indexOf(cur) >= 0) ? cur : '';
}
// forceVals 省略时读取 DOM 当前值；renderAccidentTab 会传入由 accState 推导的值，保证两处筛选始终一致
function accFillHeaderSelects(forceVals) {
    var v = forceVals || accHeaderVals();
    var rows = ACC_VIEWROWS || [];
    var regions = [], zones = [], cities = [], stations = [];
    function uniq(arr, val) { if (val && arr.indexOf(val) < 0) arr.push(val); }
    rows.forEach(function(r) { uniq(regions, r.大区); });
    rows.forEach(function(r) {
        if (v.region && r.大区 !== v.region) return;
        uniq(zones, r.分区);
    });
    rows.forEach(function(r) {
        if (v.region && r.大区 !== v.region) return;
        if (v.zone && r.分区 !== v.zone) return;
        uniq(cities, r.__城市);
    });
    rows.forEach(function(r) {
        if (v.region && r.大区 !== v.region) return;
        if (v.zone && r.分区 !== v.zone) return;
        if (v.city && r.__城市 !== v.city) return;
        uniq(stations, r.__站点);
    });
    var byZh = function(a, b) { return a.localeCompare(b, 'zh'); };
    accFillSelect('accidentRegion', accSortRegions(regions), '全部大区', v.region);
    accFillSelect('accidentZone', zones.sort(byZh), '全部区域', v.zone);
    accFillSelect('accidentCity', cities.sort(byZh), '全部城市', v.city);
    accFillSelect('accidentStation', stations.sort(byZh), '全部站点', v.station);
}
// 头部下拉/搜索框变更 → 写入 accState → 重渲染（KPI 卡 + 明细表一起联动）
function accHeaderFilter() {
    var v = accHeaderVals();
    ACC_SEARCH = v.search || '';
    accSyncSearchInputs();   // 头部输入 → 同步明细筛选行搜索框
    accState.region = v.region ? [v.region] : [];
    accState.subregion = v.zone ? [v.zone] : [];
    accState.city = v.city ? [v.city] : [];
    accState.site = v.station ? [v.station] : [];
    renderAccidentTab();
}

// ---------- 显示层级 ----------
function accToggleView(k) {
    accView[k] = !accView[k];
    var b = document.getElementById('acc-lv-' + k);
    if (b) b.classList.toggle('active', accView[k]);
    renderAccidentTab();
}
function accResetView() {
    accView = { subregion: true, merchant: true, site: true };
    ['subregion', 'merchant', 'site'].forEach(function(k) {
        var b = document.getElementById('acc-lv-' + k);
        if (b) b.classList.add('active');
    });
    renderAccidentTab();
}

// ---------- 列筛选三角（口径同履约板 penaltyColFilter） ----------
function accColDisp(key, v) { return (v === null || v === undefined) ? '-' : String(v); }
function accTri(key) {
    var f = ACC_COL_FILTER[key];
    return '<span class="cft' + (f && f.length ? ' on' : '') + '" title="点击筛选该列数值" onclick="accColFilterClick(event,\'' + key + '\')">▼</span>';
}
function accColFilterClick(ev, key) {
    if (ev) ev.stopPropagation();
    var old = document.getElementById('accColDD');
    if (old) { var same = old.dataset.key === key; old.remove(); if (same) return; }
    var rows = ACC_VIEWROWS.filter(function(r) { return r.__level !== 'company'; });
    var cntMap = {};
    rows.forEach(function(r) { var d = accColDisp(key, r.eff[key]); cntMap[d] = (cntMap[d] || 0) + 1; });
    var list = Object.keys(cntMap).sort(function(a, b) {
        var na = parseFloat(a), nb = parseFloat(b);
        if (isNaN(na) && isNaN(nb)) return a.localeCompare(b, 'zh');
        if (isNaN(na)) return 1;
        if (isNaN(nb)) return -1;
        return nb - na;
    });
    var sel = ACC_COL_FILTER[key] || [];
    var col = null;
    ACC_COLS.forEach(function(c) { if (c.key === key) col = c; });
    var html = '<div class="pdd-title"><span>筛选 · ' + esc(col ? col.label : key) + '</span><span class="pdd-close" title="关闭" onclick="document.getElementById(\'accColDD\').remove()">×</span></div>' +
        '<div class="pdd-search"><span>🔍</span><input type="text" placeholder="搜索本列取值..." oninput="accColDdSearch(this.value)"></div>' +
        '<div class="pdd-bar"><span class="pdd-all" onclick="accColDdAll(event,\'' + key + '\')">全选(不限)</span><span class="pdd-count" id="accPddCount"></span></div><div class="pdd-list">';
    list.forEach(function(d) {
        html += '<label data-v="' + esc(d) + '"><input type="checkbox" ' + (sel.indexOf(d) >= 0 ? 'checked' : '') + ' onchange="accColDdChange(\'' + key + '\',\'' + esc(d) + '\',this.checked)"> ' + esc(d) + '<span class="pdd-num">' + cntMap[d] + '</span></label>';
    });
    if (!list.length) html += '<div class="pdd-empty">无可筛选项</div>';
    html += '</div><div class="pdd-foot">勾选即生效；点「全选(不限)」清除本列筛选</div>';
    var dd = document.createElement('div');
    dd.id = 'accColDD';
    dd.className = 'acc-col-dd';
    dd.dataset.key = key;
    dd.innerHTML = html;
    dd.onclick = function(e) { e.stopPropagation(); };
    document.body.appendChild(dd);
    accColDdCount(key);
    var rect = (ev.currentTarget || ev.target).getBoundingClientRect();
    var left = Math.max(8, rect.left - 40);
    if (left + 260 > window.innerWidth) left = window.innerWidth - 268;
    dd.style.left = left + 'px';
    var top = rect.bottom + 4;
    if (top + dd.offsetHeight > window.innerHeight - 8) top = Math.max(8, rect.top - dd.offsetHeight - 4);
    dd.style.top = top + 'px';
    var inp = dd.querySelector('.pdd-search input');
    if (inp) inp.focus();
}
function accColDdCount(key) {
    var el = document.getElementById('accPddCount');
    var dd = document.getElementById('accColDD');
    var total = dd ? dd.querySelectorAll('.pdd-list label').length : 0;
    var st = ACC_COL_FILTER[key] || [];
    if (el) el.textContent = '已选 ' + st.length + ' 项 / 共 ' + total + ' 项';
}
function accColDdSearch(q) {
    var dd = document.getElementById('accColDD');
    if (!dd) return;
    q = String(q || '').trim().toLowerCase();
    var visible = 0;
    dd.querySelectorAll('.pdd-list label').forEach(function(lb) {
        var hit = !q || lb.textContent.toLowerCase().indexOf(q) >= 0;
        lb.style.display = hit ? '' : 'none';
        if (hit) visible++;
    });
    var empty = dd.querySelector('.pdd-empty');
    if (empty) empty.style.display = visible ? 'none' : '';
}
function accColDdAll(ev, key) {
    if (ev) ev.stopPropagation();
    ACC_COL_FILTER[key] = [];
    var dd = document.getElementById('accColDD');
    if (dd) dd.querySelectorAll('.pdd-list input[type=checkbox]').forEach(function(c) { c.checked = false; });
    accColDdCount(key);
    renderAccidentTab();
}
function accColDdChange(key, val, checked) {
    var st = ACC_COL_FILTER[key];
    if (!st) st = ACC_COL_FILTER[key] = [];
    var i = st.indexOf(val);
    if (checked && i < 0) st.push(val);
    if (!checked && i >= 0) st.splice(i, 1);
    accColDdCount(key);
    renderAccidentTab();
}
document.addEventListener('click', function() {
    var dd = document.getElementById('accColDD');
    if (dd) dd.remove();
    // 点击空白处收起所有张开的筛选下拉
    document.querySelectorAll('.ms-wrap.open').forEach(function(w) { w.classList.remove('open'); });
});

// ---------- 行过滤（口径同履约板 passFilter：大区/区域作用于所有行，公司行始终展示） ----------
function accPass(r) {
    var rs = accState.region, ss = accState.subregion, cs = accState.city, sts = accState.site;
    if (rs.length && rs.indexOf(r.大区) < 0) return false;
    if (ss.length && ss.indexOf(r.分区) < 0) return false;
    if (r.__level === 'company') return true;
    if (r._match === false) return false;   // 头部搜索框未命中（命中行的祖先链已一并保留）
    for (var ck in ACC_COL_FILTER) {
        var sel = ACC_COL_FILTER[ck];
        if (sel && sel.length && sel.indexOf(accColDisp(ck, r.eff[ck])) < 0) return false;
    }
    if (r.__level === 'area') return true;
    if (cs.length && cs.indexOf(r.__城市) < 0) return false;
    if (sts.length && sts.indexOf(r.__站点) < 0) return false;
    return true;
}

// ---------- KPI 汇总卡（沿用旧逻辑：计数/金额求和、百万单事故数取平均；随筛选联动） ----------
function accAgg(rs) {
    var out = {};
    ACC_SUM_COLS.forEach(function(c) {
        out[c] = rs.reduce(function(s, r) { return s + (r.eff[c] || 0); }, 0);
    });
    var vals = rs.map(function(r) { return r.eff['百万单事故数']; }).filter(function(v) { return v !== null && v !== undefined; });
    out['百万单事故数'] = vals.length ? vals.reduce(function(a, b) { return a + b; }, 0) / vals.length : 0;
    return out;
}
function accKpiBox(title, agg, highlight) {
    var accRate = agg['百万单事故数'] || 0;
    var normRate = accRate > 100 ? accRate / 100 : accRate;
    var accCls = normRate <= 5 ? 'badge-good' : normRate <= 6 ? 'badge-warn' : 'badge-bad';
    var style = highlight ? ' style="background:linear-gradient(135deg,#f0f9ff,#e0f2fe);border-color:#7dd3fc;margin-top:10px"' : '';
    var inner = '';
    ACC_COLS.forEach(function(c) {
        var label = c.fmt === 'badge' ? c.label + '<span class="target">≤5</span>' : c.label;
        inner += '<div class="total-item"><div class="val">' + accFmt(c.fmt, agg[c.key]) + '</div><div class="lbl">' + label + '</div></div>';
    });
    return '<div class="total-company-box"' + style + '><h4>' + esc(title) + '</h4><div class="total-company-grid">' + inner + '</div></div>';
}
function accidentSummaryHtml() {
    var rows = ACC_VIEWROWS;
    var company = null;
    rows.forEach(function(r) { if (r.__level === 'company') company = r; });
    if (!company) return '';
    var html = accKpiBox('总公司汇总 - ' + ACC_COMPANY, company.eff, false);
    var rs = accState.region, ss = accState.subregion, cs = accState.city, sts = accState.site;
    // KPI 与明细表同口径：统一叠加 accPass（头部下拉 + 搜索框 + 列筛选）
    function f(level, extra) {
        return rows.filter(function(r) { return r.__level === level && extra(r) && accPass(r); });
    }
    if (sts.length) {
        html += accKpiBox('站点汇总（' + sts.length + ' 站）', accAgg(f('site', function(r) { return sts.indexOf(r.__站点) >= 0; })), true);
    } else if (cs.length) {
        html += accKpiBox('城市汇总（' + esc(cs.join('、')) + '）', accAgg(f('city', function(r) { return cs.indexOf(r.__城市) >= 0; })), true);
    } else if (ss.length) {
        html += accKpiBox('区域汇总（' + esc(ss.join('、')) + '）', accAgg(f('area', function(r) { return ss.indexOf(r.分区) >= 0; })), true);
    } else if (rs.length) {
        html += accKpiBox('大区汇总（' + esc(rs.join('、')) + '）', accAgg(f('area', function(r) { return rs.indexOf(r.大区) >= 0; })), true);
    } else {
        var seen = {}, order = [];
        f('area', function(r) { return !!r.大区; }).forEach(function(r) { if (!seen[r.大区]) { seen[r.大区] = 1; order.push(r.大区); } });
        accSortRegions(order).forEach(function(rg) {
            html += accKpiBox('大区汇总 - ' + rg, accAgg(f('area', function(r) { return r.大区 === rg; })), true);
        });
    }
    return html;
}

// ---------- 手填单元格编辑 + 持久化（POST /sync → data/accident_manual.json） ----------
function accCellEdit(ev, key, colKey) {
    ev.stopPropagation();
    var td = ev.currentTarget;
    if (td.querySelector('input')) return;
    var row = null;
    ACC_VIEWROWS.forEach(function(r) { if (r.key === key) row = r; });
    if (!row) return;
    var oldVal = row.base[colKey];
    td.setAttribute('data-old', td.innerHTML);
    td.innerHTML = '<input class="acc-cell-input" value="' + (oldVal === null || oldVal === undefined ? '' : oldVal) + '">';
    var inp = td.querySelector('input');
    inp.focus();
    inp.select();
    var cancelled = false;
    inp.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') { inp.blur(); }
        else if (e.key === 'Escape') { cancelled = true; td.innerHTML = td.getAttribute('data-old'); }
    });
    inp.addEventListener('blur', function() {
        if (cancelled) return;
        var v = inp.value.trim();
        var numV = (v === '') ? '' : (isNaN(parseFloat(v)) ? '' : parseFloat(v));
        if (!ACC_MANUAL[key]) ACC_MANUAL[key] = {};
        ACC_MANUAL[key][colKey] = numV;
        accSaveManual();
        accidentPrepare();
        renderAccidentTab();
    });
}
function accSaveManual() {
    try {
        fetch('/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 'accident_manual.json': ACC_MANUAL })
        }).then(function(r) { return r.json(); }).then(function(j) {
            if (j && j.status !== 'ok') console.warn('手填数据保存告警:', j.message);
        }).catch(function(e) { console.warn('手填数据保存失败（当前页面已生效，刷新可能回退）:', e); });
    } catch (e) { console.warn('accSaveManual异常', e); }
}

// ---------- 一键清空本周手填事故数/金额（2026-10-05 新增，新周填写前用） ----------
// 清空 ACC_MANUAL（上报保险数/小额事故数/公司承担/骑手承担/工单迟报数/保险超时数），
// 计算列（迟报罚款/超时罚款/百万单事故数）随之归零；上周完成单量取 orders_site.json 不受影响。
// 清空前自动把当前数据备份到 data/accident_manual_backup_<YYYY-MM-DD>.json（经 /sync）。
function accWipeManual() {
    var n = 0;
    Object.keys(ACC_MANUAL).forEach(function(k) {
        Object.keys(ACC_MANUAL[k] || {}).forEach(function(c) { if (ACC_MANUAL[k][c] !== null) n++; });
    });
    if (!n) { alert('明细表当前没有已填写的事故数/金额，无需清理。'); return; }
    if (!confirm('确定清空明细表里全部手填的事故数和金额吗？\n\n共 ' + n + ' 项（上报保险数 / 小额事故数 / 公司承担 / 骑手承担 / 工单迟报数 / 保险超时数，迟报/超时罚款随之归零）。\n\n清空前会自动备份当前数据到 data/accident_manual_backup_<日期>.json。')) return;
    try {
        var d = new Date();
        var bakName = 'accident_manual_backup_' + d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) + '.json';
        var bak = {};
        bak[bakName] = ACC_MANUAL;
        fetch('/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bak) })
            .then(function(r) { return r.json(); })
            .then(function(j) { console.log('清理前备份完成:', bakName, j && j.message); })
            .catch(function(e) { console.warn('备份失败（清空继续）:', e); });
    } catch (e) { console.warn('备份异常（清空继续）', e); }
    ACC_MANUAL = {};
    accSaveManual();
    accidentPrepare();
    renderAccidentTab();
    alert('已清空 ' + n + ' 项手填数据（原数据已备份），现在可以开始填写新一周的数据了。');
}

// ---------- 主渲染 ----------
function renderAccidentTab() {
    var tbody = document.getElementById('accTbody');
    var thead = document.getElementById('accThead');
    var info = document.getElementById('accidentInfo');
    var summaryEl = document.getElementById('accidentSummaryCards');
    if (!tbody || !thead) return;
    accidentPrepare();

    var theadHtml = '<tr>' +
        '<th class="sticky-col col-0" style="left:0;min-width:80px">大区</th>' +
        '<th class="sticky-col col-1" style="left:80px;min-width:90px">区域</th>' +
        '<th class="sticky-col col-2" style="left:170px;min-width:70px">城市</th>' +
        '<th class="sticky-col col-3" style="left:240px;min-width:150px">站点名称</th>';
    ACC_COLS.forEach(function(c) {
        theadHtml += '<th style="white-space:nowrap">' + esc(c.label) + (c.fmt === 'badge' ? '<span class="target">≤5</span>' : '') + accTri(c.key) + '</th>';
    });
    theadHtml += '</tr>';
    thead.innerHTML = theadHtml;

    // 头部搜索框命中判定：命中行的整条祖先链一并保留，保证层级完整（公司行恒显示）
    var q = String(ACC_SEARCH || '').trim().toLowerCase();
    if (q) {
        ACC_VIEWROWS.forEach(function(r) { r._match = false; });
        ACC_VIEWROWS.forEach(function(r) {
            var txt = [r.大区, r.分区, r.区域, r.__城市, r.__站点].filter(Boolean).join(' ').toLowerCase();
            if (txt.indexOf(q) < 0) return;
            var cur = r;
            while (cur) { cur._match = true; cur = cur._parent; }
        });
    } else {
        ACC_VIEWROWS.forEach(function(r) { r._match = true; });
    }

    if (!ACC_VIEWROWS.length) {
        tbody.innerHTML = '<tr class="empty-row"><td colspan="15">暂无数据</td></tr>';
        info.textContent = '暂无数据';
        summaryEl.innerHTML = '';
        return;
    }

    var html = '';
    var siteCount = 0, visible = 0;
    ACC_VIEWROWS.forEach(function(r) {
        if (!accPass(r)) return;
        var hide = '';
        if (r.__level === 'area' && !accView.subregion) hide = 'none';
        if (r.__level === 'city' && !accView.merchant) hide = 'none';
        if (r.__level === 'site' && !accView.site) hide = 'none';
        var cls = r.__level === 'company' ? 'acc-total' : r.__level === 'area' ? 'acc-area' : r.__level === 'city' ? 'acc-city' : 'acc-site';
        if (r._new) cls += ' acc-new';
        if (r.__level === 'site') siteCount++;
        visible++;
        html += '<tr class="' + cls + '"' + (hide ? ' style="display:none"' : '') + '>';
        html += '<td class="sticky-col col-0" style="left:0;min-width:80px">' + esc(r.大区 || '') + '</td>';
        html += '<td class="sticky-col col-1" style="left:80px;min-width:90px">' + esc(r.分区 || '') + '</td>';
        html += '<td class="sticky-col col-2" style="left:170px;min-width:70px">' + esc(r.__城市 || '') + '</td>';
        html += '<td class="sticky-col col-3" style="left:240px;min-width:150px">' + (r.__level === 'company' ? '总商汇总' : esc(r.区域)) + '</td>';
        ACC_COLS.forEach(function(c) {
            var v = r.eff[c.key];
            if (c.edit) {
                html += '<td class="rn acc-edit-cell" title="点击填写" onclick="accCellEdit(event,\'' + r.key + '\',\'' + c.key + '\')">' + accFmt(c.fmt, v) + '<span class="acc-pencil">✏</span></td>';
            } else {
                html += '<td class="rn">' + accFmt(c.fmt, v) + '</td>';
            }
        });
        html += '</tr>';
    });
    tbody.innerHTML = html;
    summaryEl.innerHTML = accidentSummaryHtml();
    info.innerHTML = '共 <strong>' + visible + '</strong> 条记录（站点 ' + siteCount + ' 个）';

    // 筛选下拉重建（放在表格渲染后，选项随 ACC_VIEWROWS 变化）
    ['region', 'subregion', 'city', 'site'].forEach(function(d) {
        accBuildDrop(d, accidentOptions(d), accState[d]);
    });

    // 面板头部下拉与明细表筛选同源：由 accState 反推头部选中值并级联重建选项
    accFillHeaderSelects({
        search: ACC_SEARCH,
        region: accState.region.length === 1 ? accState.region[0] : '',
        zone: accState.subregion.length === 1 ? accState.subregion[0] : '',
        city: accState.city.length === 1 ? accState.city[0] : '',
        station: accState.site.length === 1 ? accState.site[0] : ''
    });
    accSyncSearchInputs();   // 任何筛选变化后，两个搜索框与 ACC_SEARCH 保持一致
}

// 兼容旧调用点（renderAll / applyFilter）：新模块主函数为 renderAccidentTab，这里做透传别名
function renderAccidentTable(data) { renderAccidentTab(); }


// ===== Detail Modal =====
function showTotalFineDetail(areaKey, dataStr) {
    const overlay = document.getElementById('modalOverlay');
    const title = document.getElementById('modalTitle');
    const body = document.getElementById('modalBody');
    const fines = JSON.parse(decodeURIComponent(dataStr));
    const items = [
        { label: '早会罚款', val: fines.早会罚款 },
        { label: '自检罚款', val: fines.自检罚款 },
        { label: '督导罚款', val: fines.督导罚款 },
        { label: '标准化不达标罚款', val: fines.标准化不达标罚款 },
        { label: '虚假消毒罚款', val: fines.虚假消毒罚款 },
        { label: '装备罚款', val: fines.装备罚款 },
        { label: '健康证处罚金额', val: fines.健康证处罚金额 }
    ];
    let total = 0;
    let html = '<div style="margin-bottom:12px;font-size:1rem;font-weight:600;color:#1e293b;">' + esc(areaKey) + ' 处罚总明细</div>';
    html += '<table style="width:100%;border-collapse:collapse;font-size:0.9rem;">';
    html += '<thead><tr><th style="text-align:left;padding:8px 12px;border-bottom:2px solid #e2e8f0;color:#475569;">罚款项目</th><th style="text-align:right;padding:8px 12px;border-bottom:2px solid #e2e8f0;color:#475569;">金额</th></tr></thead><tbody>';
    items.forEach(function(item) {
        const n = parseFloat(item.val) || 0;
        total += n;
        const color = n > 0 ? (n >= 2000 ? '#dc2626' : n >= 500 ? '#d97706' : '#059669') : '#94a3b8';
        html += '<tr><td style="padding:8px 12px;border-bottom:1px solid #f1f5f9;">' + item.label + '</td>';
        html += '<td style="text-align:right;padding:8px 12px;border-bottom:1px solid #f1f5f9;font-weight:600;color:' + color + ';">' + (n > 0 ? money(item.val) : '-') + '</td></tr>';
    });
    html += '<tr style="background:#f8fafc;font-weight:700;"><td style="padding:10px 12px;border-top:2px solid #e2e8f0;">合计</td>';
    html += '<td style="text-align:right;padding:10px 12px;border-top:2px solid #e2e8f0;color:#dc2626;">' + money(total) + '</td></tr>';
    html += '</tbody></table>';
    title.textContent = '甲方预计总罚款明细';
    body.innerHTML = html;
    overlay.style.display = 'flex';
}

function showDetail(areaKey, type, level) {
    const overlay = document.getElementById('modalOverlay');
    const title = document.getElementById('modalTitle');
    const body = document.getElementById('modalBody');
    let html = '';

    const titles = {
        meeting: '早会驳回明细',
        inspection_self: '自检驳回明细',
        inspection_supervise: '督导驳回明细',
        disinfect: '餐箱消毒违约明细',
        equipment: '装备违规明细',
        health: '健康证违规报表（T-1月）'
    };
    title.textContent = titles[type] || '明细数据';

    // 空值安全工具：S=去空格字符串；eqOrContains=双方非空且相等/包含（同组织层级匹配）
    const S = v => String(v == null ? '' : v).trim();
    const eqOrContains = (a, b) => { a = S(a); b = S(b); return !!a && !!b && (a === b || a.indexOf(b) !== -1 || b.indexOf(a) !== -1); };

    if (type === 'meeting') {
        const data = store.detailData.meeting || [];
        // Filter by area/city matching（严格按行层级过滤，跳过关键字段全空的幻影行）
        const filtered = data.filter((r, i) => {
            if (i === 0) return false;
            const station = S(r[7]);
            const region = S(r[11]);
            const city = S(r[12]);
            if (!station && !region && !city) return false;
            // 根据行级别匹配
            if (level === 'station') {
                return !!station && eqOrContains(station, areaKey);
            } else if (level === 'city') {
                return !!city && eqOrContains(city, areaKey);
            } else if (level === 'area') {
                return !!region && eqOrContains(region, areaKey);
            }
            // 无层级时兜底：任一字段命中
            return eqOrContains(station, areaKey) || eqOrContains(region, areaKey) || eqOrContains(city, areaKey);
        });
        if (!filtered.length) { html = '<div class="modal-empty">该区域暂无早会驳回记录</div>'; }
        else {
            html = '<table><thead><tr><th>站点</th><th>城市</th><th>区域</th><th>早会时间</th><th>不通过项目</th><th>不通过标签</th><th>罚款</th><th>出勤率</th></tr></thead><tbody>' +
                filtered.map(r => '<tr><td>' + esc(r[7]) + '</td><td>' + esc(r[12]) + '</td><td>' + esc(r[11]) + '</td><td>' + esc(r[4]) + '</td><td>' + esc(r[17]) + '</td><td>' + esc(r[18]) + '</td><td>¥' + (r[0]||0) + '</td><td>' + esc(r[20]) + '</td></tr>').join('') +
            '</tbody></table>';
        }
    } else if (type === 'inspection_self' || type === 'inspection_supervise') {
        const data = store.detailData.inspection || [];
        const filtered = data.filter((r, i) => {
            if (i === 0) return false;
            const station = S(r[7]);
            const region = S(r[2]);
            const city = S(r[4]);
            const role = S(r[10]);
            const result = S(r[12]);
            if (!station && !region && !city) return false;
            // 根据行级别严格匹配（站点行只看站点列、城市行只看城市列、区域行只看区域列）
            let matchArea = false;
            if (level === 'station') {
                matchArea = !!station && eqOrContains(station, areaKey);
            } else if (level === 'city') {
                matchArea = !!city && eqOrContains(city, areaKey);
            } else if (level === 'area') {
                matchArea = !!region && eqOrContains(region, areaKey);
            } else {
                matchArea = eqOrContains(station, areaKey) || eqOrContains(region, areaKey) || eqOrContains(city, areaKey);
            }
            if (type === 'inspection_self') return matchArea && role === '站长' && result === '驳回';
            return matchArea && (role === '区域督导' || role === '总部员工') && result === '驳回';
        });
        if (!filtered.length) { html = '<div class="modal-empty">该区域暂无' + (type === 'inspection_self' ? '自检' : '督导') + '驳回记录</div>'; }
        else {
            html = '<table><thead><tr><th>站点</th><th>城市</th><th>区域</th><th>岗位</th><th>检核子项</th><th>结果</th><th>质检原因</th><th>罚款</th></tr></thead><tbody>' +
                filtered.map(r => '<tr><td>' + esc(r[7]) + '</td><td>' + esc(r[4]) + '</td><td>' + esc(r[2]) + '</td><td>' + esc(r[10]) + '</td><td>' + esc(r[11]) + '</td><td>' + esc(r[12]) + '</td><td>' + esc(r[20]) + (r[21] ? '（' + esc(r[21]) + '）' : '') + '</td><td>' + money(type === 'inspection_self' ? r[24] : r[25]) + '</td></tr>').join('') +
            '</tbody></table>';
        }
    } else if (type === 'disinfect') {
        const data = store.detailData.disinfect || [];
        const filtered = data.filter((r, i) => {
            if (i === 0) return false;
            const station = S(r[0]);
            const region = S(r[3]);
            const city = S(r[2]);
            if (!station && !region && !city) return false;
            // 根据行级别匹配
            if (level === 'station') {
                return !!station && eqOrContains(station, areaKey);
            } else if (level === 'city') {
                return !!city && eqOrContains(city, areaKey);
            } else if (level === 'area') {
                return !!region && eqOrContains(region, areaKey);
            }
            // 兜底：任一字段命中
            return eqOrContains(station, areaKey) || eqOrContains(region, areaKey) || eqOrContains(city, areaKey);
        });
        if (!filtered.length) { html = '<div class="modal-empty">该区域暂无餐箱消毒违约记录</div>'; }
        else {
            html = '<table><thead><tr><th>站点</th><th>城市</th><th>区域</th><th>标准化率</th><th>不达标档位</th><th>不达标罚款</th><th>虚假消毒数</th><th>虚假消毒罚款</th></tr></thead><tbody>' +
                filtered.map(r => '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[2]) + '</td><td>' + esc(r[3]) + '</td><td>' + pct(r[8]) + '</td><td>' + esc(r[5]) + '</td><td>' + money(r[10]) + '</td><td>' + num(r[10]) + '</td><td>' + money(r[13]) + '</td></tr>').join('') +
            '</tbody></table>';
        }
    } else if (type === 'equipment') {
        const data = store.detailData.equipmentDetail || [];
        const filtered = data.filter((r, i) => {
            if (i === 0) return false; // Skip header row
            const virtualRegion = S(r[3]); // D列虚拟区域名称
            const cityName = S(r[7]); // H列配送城市名称
            const stationName = S(r[12]); // M列配送站点名称
            if (!stationName && !virtualRegion && !cityName) return false;
            // 根据行级别匹配
            if (level === 'station') {
                return !!stationName && eqOrContains(stationName, areaKey);
            } else if (level === 'city') {
                return !!cityName && eqOrContains(cityName, areaKey);
            } else if (level === 'area') {
                return !!virtualRegion && eqOrContains(virtualRegion, areaKey);
            }
            // 兜底：任一字段命中
            return eqOrContains(stationName, areaKey) || eqOrContains(virtualRegion, areaKey) || eqOrContains(cityName, areaKey);
        });
        if (!filtered.length) { html = '<div class="modal-empty">该区域暂无装备不合规明细记录</div>'; }
        else {
            html = '<table><thead><tr><th>天</th><th>安全大区名称</th><th>虚拟大区名称</th><th>虚拟区域名称</th><th>总加盟商名称</th><th>加盟商名称</th><th>配送城市</th><th>配送城市名称</th><th>运力管理线</th><th>运力管理线名称</th><th>加盟配送组名称</th><th>配送站点</th><th>配送站点名称</th><th>骑手</th><th>骑手名称</th><th>是否服装检查骑手名称</th><th>安全服装标签名称</th><th>安全头盔标签名称</th><th>安全餐箱标签名称</th><th>安全骑手服装是否合格名称</th><th>安全骑手头盔是否合格名称</th><th>安全骑手餐箱是否合格名称</th><th>安全服装是否申诉通过名称</th><th>骑手服装标准化率</th><th>罚款</th></tr></thead><tbody>' +
                filtered.map(r => '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td><td>' + esc(r[2]) + '</td><td>' + esc(r[3]) + '</td><td>' + esc(r[4]) + '</td><td>' + esc(r[5]) + '</td><td>' + esc(r[6]) + '</td><td>' + esc(r[7]) + '</td><td>' + esc(r[8]) + '</td><td>' + esc(r[9]) + '</td><td>' + esc(r[10]) + '</td><td>' + esc(r[11]) + '</td><td>' + esc(r[12]) + '</td><td>' + esc(r[13]) + '</td><td>' + esc(r[14]) + '</td><td>' + esc(r[15]) + '</td><td>' + esc(r[16]) + '</td><td>' + esc(r[17]) + '</td><td>' + esc(r[18]) + '</td><td>' + esc(r[19]) + '</td><td>' + esc(r[20]) + '</td><td>' + esc(r[21]) + '</td><td>' + esc(r[22]) + '</td><td>' + esc(r[23]) + '</td><td>' + money(r[24]) + '</td></tr>').join('') +
            '</tbody></table>';
        }
    } else if (type === 'health') {
        const data = store.detailData.health || [];
        const filtered = data.filter((r, i) => {
            if (i === 0) return false;
            const regionName = S(r[2]);
            const stationName = S(r[4]);
            if (!regionName && !stationName) return false;
            // 根据行级别匹配
            if (level === 'station') {
                return !!stationName && eqOrContains(stationName, areaKey);
            } else if (level === 'city') {
                // 健康证数据没有城市列，用区域名称匹配
                return !!regionName && eqOrContains(regionName, areaKey);
            } else if (level === 'area') {
                return !!regionName && eqOrContains(regionName, areaKey);
            }
            // 兜底：任一字段命中
            return eqOrContains(regionName, areaKey) || eqOrContains(stationName, areaKey);
        });
        if (!filtered.length) {
            html = '<div class="modal-empty">该区域暂无健康证违规记录</div>';
        } else {
            html = '<table><thead><tr><th>日期</th><th>区域名称</th><th>站点名称</th><th>骑手姓名</th><th>违规类型</th><th>处罚金额</th></tr></thead><tbody>' +
                filtered.map(r => '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[2]) + '</td><td>' + esc(r[4]) + '</td><td>' + esc(r[6]) + '</td><td>' + esc(r[8]) + '</td><td>' + money(r[10]) + '</td></tr>').join('') +
            '</tbody></table>';
        }
    }

    body.innerHTML = html;
    overlay.style.display = 'flex';
}

function closeModal() { document.getElementById('modalOverlay').style.display = 'none'; }
document.getElementById('modalOverlay').addEventListener('click', function(e) { if (e.target === this) closeModal(); });

// ===== Stats =====
function renderStats() {
    const grid = document.getElementById('statsGrid');
    grid.innerHTML = `
        <div class="stat-card mod-hidden"><div class="head"><div class="icon" style="background:#dbeafe">🛡️</div><div class="label">安全权益</div></div><div class="sub">戴盔系带目标值≥97%</div><div class="sub">路口超速率目标值≤4%</div></div>
        <div class="stat-card mod-hidden"><div class="head"><div class="icon" style="background:#fef3c7">⭐</div><div class="label">站长评级</div></div><div class="sub">闯红灯率目标值≤23%</div><div class="sub">里程逆行率目标值≤3%</div></div>
        <div class="stat-card"><div class="head"><div class="icon" style="background:#cffafe">📋</div><div class="label">履约数据</div></div><div class="sub">餐箱标准化率目标值≥95%</div><div class="sub">各项健康证处罚金额点击可查明细</div></div>
        <div class="stat-card"><div class="head"><div class="icon" style="background:#fee2e2">🚨</div><div class="label">安全事故</div></div><div class="sub">百万单事故数目标值≤5</div><div class="sub">保险/赔付/迟报数据</div></div>
    `;
}

// ===== Insurance Stats（按考核方案：赔付率/补贴/瞒报/安全）=====
// 保险 KPI 卡片：展示考核方案的重点与目标（不再渲染当期测算数值）
// - 4 张说明卡：赔付率得分口径 / 综合得分公式 / 最终补贴公式 / 结算周期
// - 纯静态、不发起 fetch，切到保险 Tab 时立刻渲染
function renderInsuranceStats() {
    const grid = document.getElementById('statsGridInsurance');
    grid.innerHTML = [
        // 1. 安全过程指标（综合得分 40% 部分的 4 项满分目标）
        '<div class="stat-card">',
            '<div class="head"><div class="icon" style="background:#f3e8ff">📊</div><div class="label">安全过程指标</div></div>',
            '<div class="sub" style="font-size:0.95rem;font-weight:600;color:#7c3aed">综合得分权重 40%</div>',
            '<div class="sub" style="margin-top:2px;line-height:1.45">戴盔 ≥ <b>99.2%</b></div>',
            '<div class="sub" style="margin-top:2px;line-height:1.45">超速 ≤ <b>2.5%</b></div>',
            '<div class="sub" style="margin-top:2px;line-height:1.45">闯红灯 ≤ <b>15%</b></div>',
            '<div class="sub" style="margin-top:2px;line-height:1.45">逆行 ≤ <b>2.3%</b></div>',
        '</div>',
        // 2. 赔付率得分口径
        '<div class="stat-card">',
            '<div class="head"><div class="icon" style="background:#dbeafe">🛡️</div><div class="label">赔付率得分口径</div></div>',
            '<div class="sub" style="font-size:0.95rem;font-weight:600;color:#1e40af">达成率 ≤ 目标 = 100 分</div>',
            '<div class="sub">超过目标按 <code style="background:#eff6ff;padding:1px 4px;border-radius:3px">min(max((目标−(达成+1))×100, 60), 100)</code> 线性降至最低 60 分</div>',
            '<div class="sub" style="color:#64748b">赔付率指标按区域下发 · 口径可校订</div>',
        '</div>',
        // 3. 综合得分公式
        '<div class="stat-card">',
            '<div class="head"><div class="icon" style="background:#dcfce7">⚖️</div><div class="label">综合得分公式</div></div>',
            '<div class="sub" style="font-size:0.95rem;font-weight:600;color:#15803d">综合得分率 = 赔付率得分×60% + 安全加权得分×40%</div>',
            '<div class="sub">赔付率按区域下发，安全加权取自上方监控表当月</div>',
            '<div class="sub" style="color:#64748b">各加盟区域先按指标算安全得分，再按区域保费加权</div>',
        '</div>',
        // 4. 最终补贴公式
        '<div class="stat-card">',
            '<div class="head"><div class="icon" style="background:#fef3c7">💰</div><div class="label">最终补贴公式</div></div>',
            '<div class="sub" style="font-size:0.95rem;font-weight:600;color:#b45309">补贴 = 综合得分率 × 100 × 含税保费（各区域）</div>',
            '<div class="sub">大区 = Σ 成员区域补贴 · 总商 = Σ 各区域补贴</div>',
            '<div class="sub">城市行补贴 = 区域补贴 × 城市保费占比（四维度合十一致）</div>',
        '</div>'
    ].join('');
}

// SAFE_ORDER 在主页面也用到
var SAFE_ORDER = ['redlight','speed','helmet','reverse'];

// ===== Filters =====
function getUnique(data, key) { return [...new Set(data.map(r => r[key]).filter(v => v && v.trim()))].sort(); }
function sortRegionOrder(arr) {
    const areaOrder = ['华北一区','华北二区','华北三区','华东大区','中南大区'];
    return arr.sort((a, b) => {
        const ia = areaOrder.indexOf(a), ib = areaOrder.indexOf(b);
        if (ia === -1 && ib === -1) return a.localeCompare(b);
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
    });
}

function populateSelect(id, options) {
    const sel = document.getElementById(id);
    const cur = sel.value;
    let label = '全部';
    if (id.includes('Region')) { label = '全部大区'; sortRegionOrder(options); }
    else if (id.includes('Zone')) label = '全部分区';
    else if (id.includes('City')) label = '全部城市';
    else if (id.includes('Station')) label = '全部站点';
    else if (id.includes('Area')) label = '全部区域';
    sel.innerHTML = '<option value="">' + label + '</option>' +
        options.map(v => '<option value="' + esc(v) + '">' + esc(v) + '</option>').join('');
    sel.value = cur;
}

function updateCascadingFilters(type) {
    // 安全权益tab：级联选项从站维度 TAB1_ROWS 填充（非旧 store.safety）
    if (type === 'safety') { populateSafetyCascade(); return; }
    // 站长评级tab：级联选项从站维度 TAB2_ROWS 填充（非旧 store.rating）
    if (type === 'rating') { populateRatingCascade(); return; }
    const regionEl = document.getElementById(type + 'Region');
    const zoneEl = document.getElementById(type + 'Zone');
    const cityEl = document.getElementById(type + 'City');
    const stationEl = document.getElementById(type + 'Station');
    const areaEl = document.getElementById(type + 'Area');
    const data = store[type];
    const region = regionEl ? regionEl.value : '';
    const zone = zoneEl ? zoneEl.value : '';

    let filtered = data;
    if (region) filtered = filtered.filter(r => r.大区 === region);
    if (zone) filtered = filtered.filter(r => r.分区 === zone);

    if (zoneEl) populateSelect(type + 'Zone', getUnique(filtered, '分区'));

    // City filter: exclude region-level rows (where 城市 === 分区, or 城市 is empty but 分区 exists)
    if (cityEl) {
        const cityFiltered = filtered.filter(r => !zone || r.分区 === zone);
        // Only include cities that are actual cities (not equal to their partition/region name)
        const cities = getUnique(cityFiltered, '城市').filter(c => {
            // Exclude city values that are the same as partition names (these are region-level aggregation rows)
            const isRegionName = cityFiltered.some(r => r.城市 === c && r.分区 === c);
            return !isRegionName;
        });
        populateSelect(type + 'City', cities);
    }

    // Station filter for safety/rating
    if (stationEl) {
        let stationFiltered = filtered;
        if (cityEl && cityEl.value) stationFiltered = stationFiltered.filter(r => r.城市 === cityEl.value);
        // Only include rows that have actual station names (not city-level aggregation)
        const stations = getUnique(stationFiltered.filter(r => r.站点 && r.站点.trim() && r.站点 !== r.城市), '站点');
        populateSelect(type + 'Station', stations);
    }

    // Area filter for compliance/accident
    if (areaEl) {
        // Exclude the total company row and region-level aggregation rows
        const areas = getUnique(filtered.filter(r => r.区域 && r.区域 !== '兴必达（江苏）网络科技有限公司' && r.区域 !== r.分区), '区域');
        populateSelect(type + 'Area', areas);
    }
}

function getFilteredData(type) {
    const searchEl = document.getElementById(type + 'Search');
    const regionEl = document.getElementById(type + 'Region');
    const zoneEl = document.getElementById(type + 'Zone');
    const cityEl = document.getElementById(type + 'City');
    const stationEl = document.getElementById(type + 'Station');
    const areaEl = document.getElementById(type + 'Area');
    const search = (searchEl?.value || '').toLowerCase();
    const region = regionEl?.value || '';
    const zone = zoneEl?.value || '';
    const city = cityEl?.value || '';
    const station = stationEl?.value || '';
    const area = areaEl?.value || '';

    let data = store[type];
    if (region) data = data.filter(r => r.大区 === region);
    if (zone) data = data.filter(r => r.分区 === zone);
    if (city) data = data.filter(r => (r.城市 || '') === city);
    if (station) data = data.filter(r => (r.站点 || '') === station);
    if (area) data = data.filter(r => (r.区域 || '') === area);
    if (search) data = data.filter(r => {
        const text = [r.大区, r.分区, r.城市 || r.区域, r.站点].filter(Boolean).join(' ').toLowerCase();
        return text.includes(search);
    });
    return data;
}

function applyFilter(type) {
    // 安全权益/站长评级 tab：本地大表已隐藏，改由 iframe 明细表 + 重点关注模块驱动
    if (type === 'safety') { applySafetyTabFilter(); return; }
    if (type === 'rating') { applyRatingTabFilter(); return; }
    const data = getFilteredData(type);
    const renderMap = { compliance: renderComplianceTable, accident: renderAccidentTable };
    const tableMap = { compliance: 'complianceTable', accident: 'accidentTable' };
    renderMap[type](data);
    if (type === 'compliance') renderComplianceFineAttention(data);
    // Re-apply column filters and sticky layout after table re-render
    applyColFilters(tableMap[type]);
    if (type === 'compliance') setTimeout(() => updateStickyLeft('complianceTable'), 0);
    if (type === 'accident') setTimeout(() => updateStickyLeft('accidentTable'), 0);
    // 把周报履约类 KPI 筛选（大区/分区）同步推送到嵌入的周度明细表 iframe，保证联动
    if (type === 'compliance') syncPenaltyIframe();
}

// 跨 frame 联动：周报「履约类数据看板」的 KPI 筛选（大区/分区）推送到嵌入的周度明细表 iframe，
// 使 KPI 卡片与嵌入明细表按同一筛选条件同步过滤。双方均来自 8421 同源，可直接访问 contentWindow。
function syncPenaltyIframe() {
    const frame = document.getElementById('framePenalty');
    if (!frame || !frame.contentWindow) return;
    try {
        const win = frame.contentWindow;
        if (typeof win.penaltyInitFilters !== 'function' || typeof win.renderPenaltyTab !== 'function') return;
        const region = (document.getElementById('complianceRegion')?.value || '').trim();
        const zone = (document.getElementById('complianceZone')?.value || '').trim();
        // 周报「大区」→ 周度明细表「大区」；周报「分区」→ 周度明细表「区域（分区）」
        // 周报「区域」在周度明细表无对应筛选维度，仅驱动隐藏的原周报表，此处忽略以免误清空
        win.sfState['region-penalty-week'] = region ? [region] : [];
        win.sfState['subregion-penalty-week'] = zone ? [zone] : [];
        win.penaltyInitFilters('week');
        win.renderPenaltyTab('week');
    } catch (e) { /* 跨 frame 尚未就绪时静默跳过，下次筛选/iframe 加载会再触发 */ }
}

function clearFilter(type) {
    // 安全事故 tab：筛选/层级/列筛选均由新模块自管，直接走 accClearAll（旧 accidentRegion 等下拉已移除）
    if (type === 'accident') { accClearAll(); return; }
    // Clear search box
    const searchEl = document.getElementById(type + 'Search');
    if (searchEl) searchEl.value = '';
    
    // Clear all dropdown filters
    const regionEl = document.getElementById(type + 'Region');
    const zoneEl = document.getElementById(type + 'Zone');
    const cityEl = document.getElementById(type + 'City');
    const stationEl = document.getElementById(type + 'Station');
    const areaEl = document.getElementById(type + 'Area');
    
    if (regionEl) regionEl.value = '';
    if (zoneEl) zoneEl.value = '';
    if (cityEl) cityEl.value = '';
    if (stationEl) stationEl.value = '';
    if (areaEl) areaEl.value = '';
    
    // Clear column filter state
    const tableMap = { safety: 'safetyTable', rating: 'ratingTable', compliance: 'complianceTable', accident: 'accidentTable' };
    const tableId = tableMap[type];
    if (colFilterState[tableId]) {
        colFilterState[tableId] = {};
    }
    
    // Reset column filter button styles
    const table = document.getElementById(tableId);
    if (table) {
        const filterBtns = table.querySelectorAll('.col-filter-btn');
        filterBtns.forEach(btn => btn.classList.remove('active'));
    }
    
    // Re-apply filter to show all data
    applyFilter(type);
}

// Tab switching
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', function() {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
        this.classList.add('active');
        document.getElementById('panel-' + this.dataset.tab).classList.add('active');
        // 🔴 2026-12-07 懒加载：safety/rating 两个 300KB+ 大表 iframe 仅在切到该 tab 时才加载，
        // 不再首屏并发抢占主线程（原来导致遮罩 30~50 秒才撤）。
        if (this.dataset.tab === 'safety' || this.dataset.tab === 'rating') {
            var lazy = document.getElementById(this.dataset.tab === 'safety' ? 'equityFrame' : 'ratingFrame');
            if (lazy && lazy.getAttribute('src') === 'about:blank' && lazy.dataset.src) {
                lazy.src = lazy.dataset.src + '?t=' + Date.now();
            }
        }
        loadInsuranceFrame(this.dataset.tab);
        // 顶部说明卡（2026-11-07 按需求精简）：
        //   履约数据 / 安全事故        → 不再显示卡片
        //   保险赔付补贴监控           → 不再显示卡片
        //   保险赔付率解读             → 仅此处保留 4 张口径说明卡
        document.getElementById('statsGrid').style.display = 'none';
        const isRate = this.dataset.tab === 'insurance-rate';
        document.getElementById('statsGridInsurance').style.display = isRate ? '' : 'none';
        if (isRate) renderInsuranceStats();
    });
});

// 保险/履约看板 iframe 懒加载：切到该 Tab 时才真正加载，避免拖慢首屏
// 2026-11-02 修复「进去以后不更新或者很慢」：
//   ① 之前只在 click 时设 src → 直接打开页面（默认 Tab 就是履约数据）时明细表永远是 about:blank，
//      看到条数但没有表体；现在首屏也会加载默认 Tab 的 iframe（见文件末尾 initActiveTabFrame）。
//   ② 之前 dataset.loaded='1' 后永不重载 → 源数据更新后切回来还是旧表；现在按 FRAME_TTL_MS 判过期，
//      过期切回即带新 ?t= 重新加载。
//   ③ 加载期间显示遮罩（frame-loading），避免被误判成"空白/没数据"。
var FRAME_TTL_MS = 120000;
function loadInsuranceFrame(tab, force) {
    const panel = document.getElementById('panel-' + tab);
    if (!panel) return;
    const frame = panel.querySelector('iframe[data-src]');
    if (!frame) return;
    const now = Date.now();
    const loadedAt = parseInt(frame.dataset.loadedAt || '0', 10);
    const stale = !loadedAt || (now - loadedAt > FRAME_TTL_MS);
    if (frame.dataset.loaded === '1' && !force && !stale) return;   // 未过期，复用当前内容
    const mask = frame.parentElement ? frame.parentElement.querySelector('.frame-loading') : null;
    if (mask) mask.classList.add('show');
    frame.dataset.loaded = '1';
    frame.dataset.loadedAt = String(now);
    frame.onload = function () {
        if (mask) mask.classList.remove('show');
        // 履约类明细表 iframe 加载完成后，按当前周报筛选条件同步一次
        if (tab === 'compliance') setTimeout(syncPenaltyIframe, 300);
    };
    frame.onerror = function () { if (mask) mask.classList.remove('show'); };
    // 公网静态托管（WorkBuddy sites）对带 query 的子路径返回 403 空页 → iframe 必须用裸路径；
    // 本地 8421 则靠 ?t= 破缓存。标志由 _refresh_public.py 写入 window.__PUBLIC_STATIC。
    var isStatic = !!window.__PUBLIC_STATIC;
    var firstLoad = (frame.getAttribute('src') || 'about:blank') === 'about:blank';
    if (isStatic) {
        if (firstLoad) frame.src = frame.dataset.src;
        else { try { frame.contentWindow.location.reload(); } catch (e) { frame.src = frame.dataset.src; } }
    } else {
        frame.src = frame.dataset.src + '?t=' + now;
    }
}
// 首屏：默认激活的 Tab（通常是「履约数据」）也立即加载，不能等用户点击
(function initActiveTabFrame() {
    function run() {
        try {
            const btn = document.querySelector('.tab-btn.active');
            if (btn && btn.dataset.tab && (btn.dataset.tab === 'compliance' || btn.dataset.tab.indexOf('insurance') === 0)) {
                loadInsuranceFrame(btn.dataset.tab);
            }
        } catch (e) {}
    }
    if (document.readyState === 'complete' || document.readyState === 'interactive') setTimeout(run, 200);
    else document.addEventListener('DOMContentLoaded', function () { setTimeout(run, 200); });
})();

// Filter events
// 注：accident 不走这里——它用面板头部下拉（accHeaderFilter）与明细表多选筛选（accMsCheck）
//     共用 accState 的专用链路，套用通用级联会按 store.accident 的 城市/站点 字段把下拉清空。
['safety','rating','compliance'].forEach(type => {
    const searchEl = document.getElementById(type + 'Search');
    const regionEl = document.getElementById(type + 'Region');
    const zoneEl = document.getElementById(type + 'Zone');
    const cityEl = document.getElementById(type + 'City');
    const stationEl = document.getElementById(type + 'Station');
    const areaEl = document.getElementById(type + 'Area');
    if (searchEl) searchEl.addEventListener('input', () => applyFilter(type));
    if (regionEl) regionEl.addEventListener('change', () => {
        // Reset downstream filters when region changes
        if (zoneEl) zoneEl.value = '';
        if (cityEl) cityEl.value = '';
        if (stationEl) stationEl.value = '';
        if (areaEl) areaEl.value = '';
        updateCascadingFilters(type); applyFilter(type);
    });
    if (zoneEl) zoneEl.addEventListener('change', () => {
        if (cityEl) cityEl.value = '';
        if (stationEl) stationEl.value = '';
        if (areaEl) areaEl.value = '';
        updateCascadingFilters(type); applyFilter(type);
    });
    if (cityEl) cityEl.addEventListener('change', () => {
        if (stationEl) stationEl.value = '';
        updateCascadingFilters(type); applyFilter(type);
    });
    if (stationEl) stationEl.addEventListener('change', () => applyFilter(type));
    if (areaEl) areaEl.addEventListener('change', () => applyFilter(type));
});

// 安全事故 Tab：面板头部筛选（搜索 + 大区→区域→城市→站点 级联）+ 清除筛选，
// 与下方 KPI 汇总卡、明细表共用 accState，任一处改动三方同步联动。
(function bindAccidentHeaderFilters() {
    var chain = ['accidentRegion', 'accidentZone', 'accidentCity', 'accidentStation'];
    var searchEl = document.getElementById('accidentSearch');
    if (searchEl) searchEl.addEventListener('input', accHeaderFilter);
    chain.forEach(function(id, i) {
        var el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('change', function() {
            // 上级变更后清空所有下级，避免出现「大区已换、城市还是旧大区下的」空结果
            for (var j = i + 1; j < chain.length; j++) {
                var down = document.getElementById(chain[j]);
                if (down) down.value = '';
            }
            accHeaderFilter();
        });
    });
})();

// ===== File Upload =====
function setUploadProgress(pct, text, busy) {
    var bar = document.getElementById('uploadProgressBar');
    var txt = document.getElementById('uploadProgressText');
    if (!bar || !txt) return;
    bar.style.width = pct + '%';
    txt.textContent = text || pct + '%';
    txt.classList.toggle('busy', !!busy);
}
function showUploadProgress(pct, text, busy) {
    document.getElementById('uploadProgress').style.display = 'flex';
    setUploadProgress(pct, text, busy);
}
function hideUploadProgress() {
    document.getElementById('uploadProgress').style.display = 'none';
}
document.getElementById('excelFile').addEventListener('change', function(e) {
    const file = e.target.files[0];
    if (!file) return;
    showUploadProgress(2, '0%');
    const reader = new FileReader();
    reader.onprogress = function(ev) {
        if (ev.lengthComputable) {
            var pct = Math.min(90, Math.round(ev.loaded / ev.total * 90));
            showUploadProgress(pct, pct + '%');
        }
    };
    reader.onload = function(e) {
        try {
            const data = new Uint8Array(e.target.result);
            showUploadProgress(90, '解析中...', true);
            setTimeout(function() {
                try {
                    const wb = XLSX.read(data, { type: 'array' });
                    processWorkbook(wb);
                    showUploadProgress(100, '100%');
                    setTimeout(hideUploadProgress, 700);
                    toast('文件上传成功，数据已更新', 'success');
                } catch (err) {
                    hideUploadProgress();
                    toast('文件解析失败: ' + err.message, 'error');
                }
            }, 30);
        } catch (err) {
            hideUploadProgress();
            toast('文件解析失败: ' + err.message, 'error');
        }
    };
    reader.readAsArrayBuffer(file);
});

function processWorkbook(wb) {
    // 清空所有旧数据，确保只保存最新的上传数据
    store.safety = [];
    store.rating = [];
    store.compliance = [];
    store.accident = [];
    store.detailData = {
        meeting: [],
        inspection: [],
        disinfect: [],
        equipment: [],
        health: [],
        equipmentDetail: []
    };
    // 清空 localStorage 中的旧数据
    localStorage.removeItem('dashboardData');
    localStorage.removeItem('dashboardDetail');
    localStorage.removeItem('dashboardDataTime');

    const sheetProcessors = {
        '权益类数据看板': { key: 'safety', fn: processSafety, fillH: ['大区','分区','城市'] },
        '站长安全评级看板': { key: 'rating', fn: processRating, fillH: ['大区','分区','城市'] },
        '履约类数据看板': { key: 'compliance', fn: processCompliance, fillH: ['大区','分区'] },
        '安全事故看板': { key: 'accident', fn: processAccident, fillH: ['大区','分区'] }
    };

    for (const [name, cfg] of Object.entries(sheetProcessors)) {
        for (const sheetName of wb.SheetNames) {
            if (sheetName.includes(name.replace('看板','')) || sheetName === name) {
                const ws = wb.Sheets[sheetName];
                const raw = XLSX.utils.sheet_to_json(ws, {header:1, defval:'', raw:true});
                let processed = cfg.fn(raw);
                if (cfg.fillH) processed = fillHierarchy(processed, cfg.fillH);
                store[cfg.key] = processed;
                break;
            }
        }
    }

    // Process detail sheets
    for (const sheetName of wb.SheetNames) {
        if (sheetName.includes('早会') || sheetName.includes('驳回')) {
            const ws = wb.Sheets[sheetName];
            store.detailData.meeting = XLSX.utils.sheet_to_json(ws, {header:1, defval:'', raw:true});
        }
        if (sheetName.includes('子项检核') || sheetName.includes('检核明细')) {
            const ws = wb.Sheets[sheetName];
            store.detailData.inspection = XLSX.utils.sheet_to_json(ws, {header:1, defval:'', raw:true});
        }
        if (sheetName.includes('餐箱消毒') || sheetName.includes('消毒违约')) {
            const ws = wb.Sheets[sheetName];
            store.detailData.disinfect = XLSX.utils.sheet_to_json(ws, {header:1, defval:'', raw:true});
        }
        if (sheetName.includes('装备合规') || sheetName.includes('服装标准')) {
            const ws = wb.Sheets[sheetName];
            store.detailData.equipment = XLSX.utils.sheet_to_json(ws, {header:1, defval:'', raw:true});
        }
        if (sheetName.includes('装备不合格') || sheetName.includes('装备不合规')) {
            const ws = wb.Sheets[sheetName];
            store.detailData.equipmentDetail = XLSX.utils.sheet_to_json(ws, {header:1, defval:'', raw:true});
        }
        if (sheetName.includes('健康证')) {
            const ws = wb.Sheets[sheetName];
            store.detailData.health = XLSX.utils.sheet_to_json(ws, {header:1, defval:'', raw:true});
        }
    }

    // 装备不合格数按装备不合规明细记录条数修正（透传列 r[14] 与明细口径不符）
    applyEquipmentDetailCount(store.compliance, store.detailData.equipmentDetail);

    // Save to localStorage so data persists after page refresh
    try {
        localStorage.setItem('dashboardData', JSON.stringify({
            safety: store.safety,
            rating: store.rating,
            compliance: store.compliance,
            accident: store.accident
        }));
        localStorage.setItem('dashboardDetail', JSON.stringify(store.detailData));
        localStorage.setItem('dashboardDataTime', new Date().toISOString());
    } catch(e) {
        console.warn('localStorage保存失败，数据仅在当前会话有效', e);
    }

    // Update date display after upload
    function updateDataDateDisplay(dateStr) {
        const date = dateStr ? new Date(dateStr) : new Date();
        const formatted = date.getFullYear() + '年' + (date.getMonth() + 1) + '月' + date.getDate() + '日';
        const monthStr = (date.getMonth() + 1) + '月';
        const headerBadge = document.getElementById('headerDataDate');
        if (headerBadge) headerBadge.textContent = formatted + '数据';
        document.title = '履约安全周报看板 - ' + monthStr;
    }
    updateDataDateDisplay(new Date().toISOString());

    renderAll();
}

function renderAll() {
    renderStats();
    renderSafetyTable(store.safety);
    renderComplianceTable(store.compliance);
    renderAccidentTable(store.accident);

    // Attention（权益/评级均来自站维度明细表，数据加载后由 refresh 定时拉取最新）
    applySafetyTabFilter();
    applyRatingTabFilter();
    renderComplianceFineAttention(getFilteredData('compliance'));
    // 安全事故 Tab 的「重点关注（未达标站点）」卡片已按用户要求移除

    // Populate filters
    populateSafetyCascade();
    populateRatingCascade();
    // 安全事故 tab 用自管多级筛选（accBuildDrop），不再走 compliance 的级联下拉体系
    populateSelect('complianceRegion', getUnique(store.compliance, '大区'));
    updateCascadingFilters('compliance');

    // Init column filters（安全事故表由新模块自带 ACC_COL_FILTER 列筛选，不纳入通用体系）
    ['safetyTable','ratingTable','complianceTable'].forEach(initColFilters);
    // Re-apply any active column filters after render
    ['safetyTable','ratingTable','complianceTable'].forEach(applyColFilters);
    // Update sticky column positions for compliance and accident tables
    setTimeout(() => { updateStickyLeft('complianceTable'); updateStickyLeft('accidentTable'); }, 0);
}

// ===== Load Data =====
function clearSavedData() {
    if (!confirm('确定要清除已上传的数据，恢复为默认数据吗？')) return;
    localStorage.removeItem('dashboardData');
    localStorage.removeItem('dashboardDetail');
    localStorage.removeItem('dashboardDataTime');
    location.reload();
}

// 「导出完整周报PDF」：交给本地 8421 服务用 Playwright 把看板按原样式打印成矢量 PDF
// （文字可搜索、配色/卡片/徽标全保留）。失败时降级成 Excel 纯数据导出。
async function downloadAllData() {
    const btn = document.querySelector('[onclick="downloadAllData()"]');
    const oldText = btn ? btn.textContent : '';
    const setBtn = (t, dis) => { if (btn) { btn.textContent = t; btn.disabled = !!dis; } };
    setBtn('正在生成…（约1分钟）', true);
    try {
        const res = await fetch('/export-pdf', { method: 'POST' });
        let data = {};
        try { data = await res.json(); } catch (e) { /* 非 JSON（如 404 页面） */ }
        if (!res.ok || !data.ok) throw new Error(data.message || ('导出失败 HTTP ' + res.status));
        const a = document.createElement('a');
        a.href = data.url + '?t=' + Date.now();
        a.download = data.name || '履约安全周报.pdf';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setBtn('已生成（' + (data.pages || '') + '页），下载中…', true);
        setTimeout(() => setBtn(oldText, false), 3000);
    } catch (e) {
        console.error('PDF 导出失败:', e);
        setBtn(oldText, false);
        if (confirm('完整 PDF 导出失败：' + e.message +
            '\n\n是否改为导出 Excel（只有数据表，不含看板样式）？')) {
            downloadAllDataExcel();
        }
    }
}

// 原「下载所有数据」逻辑：XLSX 多 sheet 纯数据导出，PDF 不可用时的降级方案
function downloadAllDataExcel() {
    try {
        // 检查XLSX库是否加载
        if (typeof XLSX === 'undefined') {
            alert('XLSX库未加载，请刷新页面后重试');
            return;
        }
        
        // 检查是否有数据
        if (!store.safety && !store.rating && !store.compliance && !store.accident) {
            alert('暂无数据可下载，请先上传数据');
            return;
        }
        
        // 使用xlsx库导出Excel文件
        const wb = XLSX.utils.book_new();
        
        // 获取日期作为文件名
        const savedTime = localStorage.getItem('dashboardDataTime') || new Date().toISOString();
        const date = new Date(savedTime);
        const fileName = `看板数据_${date.getFullYear()}${(date.getMonth()+1).toString().padStart(2,'0')}${date.getDate().toString().padStart(2,'0')}.xlsx`;
        
        // 辅助函数：将对象数组转换为二维数组
        function objectToArray(objArray, headers) {
            if (!objArray || objArray.length === 0) return [];
            const result = [headers];
            objArray.forEach(obj => {
                const row = headers.map(h => obj[h] || '');
                result.push(row);
            });
            return result;
        }
        
        // 安全权益数据 - 定义列头
        const safetyHeaders = ['大区', '分区', '区域', '站点', '权益得分', '戴盔累计达成', '权益得分2', '戴盔第1周', '戴盔第2周', '戴盔第3周', '戴盔第4周', '戴盔第5周', '戴盔趋势', '戴盔日1', '戴盔日2', '戴盔日3', '戴盔日4', '戴盔日5', '戴盔日6', '戴盔日7', '戴盔趋势2', '超速累计达成', '超速权益得分', '超速第1周', '超速第2周', '超速第3周', '超速第4周', '超速第5周', '超速趋势', '超速日1', '超速日2', '超速日3', '超速日4', '超速日5', '超速日6', '超速日7', '超速趋势2'];
        if (store.safety && store.safety.length > 0) {
            const safetyArray = objectToArray(store.safety, safetyHeaders);
            const wsSafety = XLSX.utils.aoa_to_sheet(safetyArray);
            XLSX.utils.book_append_sheet(wb, wsSafety, '安全权益看板');
        }
        
        // 站长评级数据 - 定义列头
        const ratingHeaders = ['大区', '分区', '区域', '站点', '闯红灯率达成', '闯红灯得分', '闯红灯第1周', '闯红灯第2周', '闯红灯第3周', '闯红灯第4周', '闯红灯第5周', '闯红灯趋势', '闯红灯日1', '闯红灯日2', '闯红灯日3', '闯红灯日4', '闯红灯日5', '闯红灯日6', '闯红灯日7', '闯红灯趋势2', '逆行率达成', '逆行得分', '逆行第1周', '逆行第2周', '逆行第3周', '逆行第4周', '逆行第5周', '逆行趋势', '逆行日1', '逆行日2', '逆行日3', '逆行日4', '逆行日5', '逆行日6', '逆行日7', '逆行趋势2', '工装检核率', '美团工服率', '服装得分'];
        if (store.rating && store.rating.length > 0) {
            const ratingArray = objectToArray(store.rating, ratingHeaders);
            const wsRating = XLSX.utils.aoa_to_sheet(ratingArray);
            XLSX.utils.book_append_sheet(wb, wsRating, '站长评级看板');
        }
        
        // 履约数据 - 定义列头
        const complianceHeaders = ['大区', '分区', '区域', '早会驳回数', '早会罚款', '自检罚款', '督导罚款', '餐箱标准化率', '虚假消毒罚款', '装备罚款', '健康证罚款', '合计罚款'];
        if (store.compliance && store.compliance.length > 0) {
            const complianceArray = objectToArray(store.compliance, complianceHeaders);
            const wsCompliance = XLSX.utils.aoa_to_sheet(complianceArray);
            XLSX.utils.book_append_sheet(wb, wsCompliance, '履约数据看板');
        }
        
        // 安全事故数据 - 定义列头
        const accidentHeaders = ['大区', '分区', '区域', '保险数', '事故数', '赔付金额', '上周完成单量', '百万单事故数'];
        if (store.accident && store.accident.length > 0) {
            const accidentArray = objectToArray(store.accident, accidentHeaders);
            const wsAccident = XLSX.utils.aoa_to_sheet(accidentArray);
            XLSX.utils.book_append_sheet(wb, wsAccident, '安全事故看板');
        }
        
        // 导出明细数据
        const detailData = store.detailData || {};
        
        // 早会明细
        if (detailData.meeting && detailData.meeting.length > 0) {
            const wsMeeting = XLSX.utils.aoa_to_sheet(detailData.meeting);
            XLSX.utils.book_append_sheet(wb, wsMeeting, '早会驳回明细');
        }
        
        // 自检/督导明细
        if (detailData.inspection && detailData.inspection.length > 0) {
            const wsInspection = XLSX.utils.aoa_to_sheet(detailData.inspection);
            XLSX.utils.book_append_sheet(wb, wsInspection, '自检督导明细');
        }
        
        // 消毒明细
        if (detailData.disinfect && detailData.disinfect.length > 0) {
            const wsDisinfect = XLSX.utils.aoa_to_sheet(detailData.disinfect);
            XLSX.utils.book_append_sheet(wb, wsDisinfect, '虚假消毒明细');
        }
        
        // 装备明细
        if (detailData.equipmentDetail && detailData.equipmentDetail.length > 0) {
            const wsEquipment = XLSX.utils.aoa_to_sheet(detailData.equipmentDetail);
            XLSX.utils.book_append_sheet(wb, wsEquipment, '装备不合规明细');
        }
    
        // 健康证明细
        if (detailData.health && detailData.health.length > 0) {
            const wsHealth = XLSX.utils.aoa_to_sheet(detailData.health);
            XLSX.utils.book_append_sheet(wb, wsHealth, '健康证违规明细');
        }
        
        // 戴盔系带明细
        if (detailData.helmet && detailData.helmet.length > 0) {
            const wsHelmet = XLSX.utils.aoa_to_sheet(detailData.helmet);
            XLSX.utils.book_append_sheet(wb, wsHelmet, '戴盔系带明细');
        }
        
        // 超速明细
        if (detailData.speeding && detailData.speeding.length > 0) {
            const wsSpeeding = XLSX.utils.aoa_to_sheet(detailData.speeding);
            XLSX.utils.book_append_sheet(wb, wsSpeeding, '超速明细');
        }
        
        // 闯红灯明细
        if (detailData.redlight && detailData.redlight.length > 0) {
            const wsRedlight = XLSX.utils.aoa_to_sheet(detailData.redlight);
            XLSX.utils.book_append_sheet(wb, wsRedlight, '闯红灯明细');
        }
        
        // 逆行明细
        if (detailData.reverse && detailData.reverse.length > 0) {
            const wsReverse = XLSX.utils.aoa_to_sheet(detailData.reverse);
            XLSX.utils.book_append_sheet(wb, wsReverse, '逆行明细');
        }
        
        // 检查是否有sheet
        if (wb.SheetNames.length === 0) {
            alert('暂无数据可下载，请先上传数据');
            return;
        }
        
        // 下载Excel文件
        XLSX.writeFile(wb, fileName);
    } catch (error) {
        console.error('下载失败:', error);
        alert('下载失败: ' + error.message);
    }
}

async function syncToPublic() {
    const btn = document.querySelector('[onclick="syncToPublic()"]');
    const savedData = localStorage.getItem('dashboardData');
    const savedDetail = localStorage.getItem('dashboardDetail');

    if (!savedData && !savedDetail) {
        alert('当前无新数据需要同步，请先上传Excel');
        return;
    }

    btn.textContent = '同步中...';
    btn.disabled = true;

    const payload = {};
    const coreNames = {
        safety: 'safety_rights',
        rating: 'station_rating',
        compliance: 'compliance',
        accident: 'accident'
    };
    const detailNames = {
        meeting: 'meeting_reject',
        inspection: 'inspection_detail',
        disinfect: 'disinfect_data',
        equipment: 'equipment_rate',
        equipmentDetail: 'equipment_detail',
        health: 'health_violation',
        helmet: 'helmet_data',
        clothing: 'clothing_data',
        redlight: 'redlight_data',
        reverse: 'reverse_data',
        speeding: 'speeding_data',
        equipmentCheck: 'equipment_check',
        dataTreasure: 'data_treasure'
    };

    if (savedData) {
        const data = JSON.parse(savedData);
        for (const [key, filename] of Object.entries(coreNames)) {
            const arr = data[key];
            if (arr && arr.length > 0) {
                const headers = Object.keys(arr[0]);
                const rows = arr.map(obj => headers.map(h => (obj[h] !== undefined && obj[h] !== null) ? obj[h] : ''));
                payload[filename + '.json'] = [headers, ...rows];
            }
        }
    }

    if (savedDetail) {
        const detail = JSON.parse(savedDetail);
        for (const [key, filename] of Object.entries(detailNames)) {
            const arr = detail[key];
            if (arr && arr.length > 0) {
                payload[filename + '.json'] = arr;
            }
        }
    }

    if (Object.keys(payload).length === 0) {
        alert('当前无新数据需要同步，请先上传Excel');
        btn.textContent = '同步到公网';
        btn.disabled = false;
        return;
    }

    try {
        const resp = await fetch('/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const result = await resp.json();
        if (result.status === 'ok') {
            alert('同步成功！' + Object.keys(payload).length + ' 个文件已更新并推送到公网。\n1-2 分钟后刷新 https://niuda2026.github.io/safety-weekly-dashboard/ 即可看到最新数据。');
        } else {
            alert('同步失败：' + result.message);
        }
    } catch (e) {
        alert('同步请求失败，请确认本地服务器已启动（双击 start_server.bat）：' + e.message);
    }

    btn.textContent = '同步到公网';
    btn.disabled = false;
}

async function loadData() {
    // 🔴 2026-12-07：处罚周度数据（penalty_weekly.js + 健康证清空状态）与下方 JSON 并发拉取。
    // 只预取数据，不在这里渲染；renderAll 之后再用预取结果覆盖合规面板，避免重复渲染。
    var penaltyPromise = (typeof fetchPenaltyComplianceData === 'function') ? fetchPenaltyComplianceData() : null;
    if (penaltyPromise && typeof penaltyPromise.catch === 'function') penaltyPromise.catch(function () {});
    try {
        // Check localStorage for uploaded data first
        const savedData = localStorage.getItem('dashboardData');
        const savedDetail = localStorage.getItem('dashboardDetail');
        const savedTime = localStorage.getItem('dashboardDataTime');

        // Update data date display
        function updateDataDateDisplay(dateStr) {
            const date = dateStr ? new Date(dateStr) : new Date();
            const formatted = date.getFullYear() + '年' + (date.getMonth() + 1) + '月' + date.getDate() + '日';
            const monthStr = (date.getMonth() + 1) + '月';
            const headerBadge = document.getElementById('headerDataDate');
            const loginDate = document.getElementById('loginDataDate');
            if (headerBadge) headerBadge.textContent = formatted + '数据';
            if (loginDate) loginDate.textContent = formatted + '数据 · 请登录查看';
            document.title = '履约安全周报看板 - ' + monthStr;
        }
        updateDataDateDisplay(savedTime);

        // Restore detail data from localStorage if available
        if (savedDetail) {
            try {
                const detailParsed = JSON.parse(savedDetail);
                store.detailData = detailParsed;
            } catch(e) {}
        }

        // Always ensure detail data is available (may be missing from old localStorage)
        const detailFiles = {
            meeting: 'data/meeting_reject.json',
            inspection: 'data/inspection_detail.json',
            disinfect: 'data/disinfect_data.json',
            equipment: 'data/equipment_rate.json',
            equipmentDetail: 'data/equipment_detail.json',
            health: 'data/health_violation.json'
        };
        // 🔴 2026-12-07 提速：原 3 组串行 Promise.all（明细6 + 主4 + 可选2）合并为一次并发拉取。
        // 本地 8421 每个 JSON <20ms，串行 3 轮 + 浏览器往返是首屏主要等待；并发后只等 1 轮。
        // 2026-11-02 闯红灯/逆行明细（约1.4MB）不参与首屏，仍后台加载。
        loadTrafficDetailInBackground();
        const files = {
            safety: 'data/safety_rights.json',
            rating: 'data/station_rating.json',
            compliance: 'data/compliance.json',
            accident: 'data/accident.json'
        };
        const processors = { safety: processSafety, rating: processRating, compliance: processCompliance, accident: processAccident };
        const fillH = { safety: ['大区','分区','城市'], rating: ['大区','分区','城市'], compliance: ['大区','分区'], accident: ['大区','分区'] };

        // 明细数据 + 主表数据 + 可选数据，全部并发拉取；处理仍在结果返回后按原口径执行。
        const allPaths = {};
        Object.entries(detailFiles).forEach(([key, path]) => { allPaths['detail:' + key] = path; });
        Object.entries(files).forEach(([key, path]) => { allPaths['main:' + key] = path; });
        allPaths['opt:orders'] = 'data/orders_site.json';
        allPaths['opt:accidentManual'] = 'data/accident_manual.json';
        const fetched = {};
        await Promise.all(Object.entries(allPaths).map(async ([tag, path]) => {
            try {
                const resp = await fetch(path + '?t=' + Date.now(), { cache: 'no-store' });
                fetched[tag] = resp.ok ? await resp.json() : null;
            } catch (e) { fetched[tag] = null; }
        }));

        // 明细（原逻辑：仅在返回非空数组时覆盖）
        Object.entries(detailFiles).forEach(([key]) => {
            const v = fetched['detail:' + key];
            if (Array.isArray(v) && v.length) store.detailData[key] = v;
        });

        // 主表（原逻辑：任一失败即回退 localStorage）
        let diskLoaded = true;
        Object.entries(files).forEach(([key]) => {
            const raw = fetched['main:' + key];
            if (raw === null) { diskLoaded = false; return; }
            try {
                let processed = processors[key](raw);
                processed = fillHierarchy(processed, fillH[key]);
                store[key] = processed;
            } catch (e) { diskLoaded = false; console.warn('处理 ' + key + ' 失败:', e); }
        });
        if (!diskLoaded) console.warn('磁盘 JSON 加载不完整，检查本地缓存回退');

        // 可选数据（缺失不阻断）
        try {
            const osRaw = fetched['opt:orders'];
            if (osRaw) ORDERS_SITE = osRaw;
            const amRaw = fetched['opt:accidentManual'];
            ACC_MANUAL = (amRaw && typeof amRaw === 'object') ? amRaw : {};
        } catch (e) { /* 可选数据缺失，忽略 */ }

        // 仅当磁盘 JSON 加载失败时，才回退到 localStorage 旧数据
        if (!diskLoaded && savedData) {
            const parsed = JSON.parse(savedData);
            store.safety = parsed.safety || [];
            store.rating = parsed.rating || [];
            store.compliance = parsed.compliance || [];
            store.accident = parsed.accident || [];
            // 兼容旧缓存：确保 safety 每行得分字段存在（缺失或无效时按源表公式实时补算）
            if (Array.isArray(store.safety)) {
                store.safety.forEach(r => {
                    if (r.戴盔得分 === undefined || r.戴盔得分 === null || r.戴盔得分 === '' || r.戴盔得分 === '-') r.戴盔得分 = calcHelmetScore(r.戴盔系带率);
                    if (r.超速得分 === undefined || r.超速得分 === null || r.超速得分 === '' || r.超速得分 === '-') r.超速得分 = calcSpeedScore(r.超速率);
                });
            }
            renderAll();
            document.getElementById('loadingOverlay').classList.add('hidden');
            const timeStr = savedTime ? new Date(savedTime).toLocaleString() : '未知';
            toast('已加载本地缓存数据 (' + timeStr + ')', 'success');
            return;
        }

        // 磁盘 JSON 加载成功后，同步写回 localStorage，供离线回退与一键同步公网使用
        try {
            localStorage.setItem('dashboardData', JSON.stringify(store));
            localStorage.setItem('dashboardDataTime', new Date().toISOString());
        } catch (e) {}

        // 兼容旧缓存/旧数据：确保 safety 每行得分字段存在（缺失或无效时按源表公式实时补算）
        if (Array.isArray(store.safety)) {
            store.safety.forEach(r => {
                if (r.戴盔得分 === undefined || r.戴盔得分 === null || r.戴盔得分 === '' || r.戴盔得分 === '-') r.戴盔得分 = calcHelmetScore(r.戴盔系带率);
                if (r.超速得分 === undefined || r.超速得分 === null || r.超速得分 === '' || r.超速得分 === '-') r.超速得分 = calcSpeedScore(r.超速率);
            });
        }

        renderAll();
        // 履约达成处罚周度：从只读透出的 penalty_weekly.js 覆盖合规面板数据。
        // 🔴 2026-12-07：处罚加载与主表 fetch 并行发起（见 loadData 开头 penaltyPromise），
        // 这里只 await 已在进行中的 promise —— 本地 <50ms，不再是串行 6 秒等待。
        // 保留「覆盖完成后撤遮罩」避免闪旧罚款数。
        var penaltyData = null;
        if (typeof penaltyPromise !== 'undefined' && penaltyPromise) {
            penaltyData = await Promise.race([
                penaltyPromise,
                new Promise(function (r) { setTimeout(r, 3000); r(null); })
            ]);
        }
        await Promise.race([
            loadPenaltyCompliance(penaltyData),
            new Promise(function (r) { setTimeout(r, 3000); })
        ]);
        document.getElementById('loadingOverlay').classList.add('hidden');
        // Update date display for default data (use current date)
        updateDataDateDisplay(null);
        toast('数据加载完成', 'success');
    } catch (err) {
        console.error(err);
        document.getElementById('loadingOverlay').classList.add('hidden');
        toast('数据加载失败: ' + err.message, 'error');
    }
}

// 子tab行吸顶：动态计算 header 高度作为 top 偏移
function updateTabsStickyTop() {
    var header = document.querySelector('.header');
    if (header) {
        document.documentElement.style.setProperty('--tabs-sticky-top', header.offsetHeight + 'px');
    }
}
window.addEventListener('load', updateTabsStickyTop);
window.addEventListener('resize', updateTabsStickyTop);
updateTabsStickyTop();

loadData();

// 安全权益「重点关注」模块：从明细表(TAB1_ROWS)取值，并定时自动更新
// 2026-09-27 提速：不再挂 window.load——主页 load 会被 iframe 内 225 行大表的重渲染拖住 7~20 秒；
// 重点关注的数据来自主页自己加载的 /equity-board/data.js（毫秒级就绪），与 iframe 无关，直接立即渲染。
refreshSafetyAttention();
refreshRatingAttention();
setInterval(refreshSafetyAttention, 5 * 60 * 1000);
setInterval(refreshRatingAttention, 5 * 60 * 1000);

// ===== 履约达成处罚周度（只读透出 D:\兴达数据库\履约项目\penalty_weekly.js）=====
// 周报看板「履约数据」面板（明细表 + 总公司/大区 KPI 卡片 + 重点关注）直接从此数据取值（2026-09-27 新增）。
// 仅读取，绝不改写履约工作台任何文件。
// 🔴 2026-12-07 拆分：fetch 与渲染分离，fetch 可与主表 JSON 并发发起。
async function fetchPenaltyComplianceData() {
    try {
        const resp = await fetch('penalty-board/penalty_weekly.js?t=' + Date.now(), { cache: 'no-store' });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const text = await resp.text();
        const rows = (new Function(text + '\n;return PENALTY_WEEKLY_ROWS;'))();
        if (!Array.isArray(rows) || !rows.length) throw new Error('空数据');
        let hcClear = null;
        try {
            const hcResp = await fetch('/api/penalty-hc-clear', { cache: 'no-store' });
            if (hcResp.ok) hcClear = await hcResp.json();
        } catch (e) {}
        if (!hcClear) {
            try {
                const hcResp2 = await fetch('data/penalty_hc_clear_state.json?t=' + Date.now(), { cache: 'no-store' });
                if (hcResp2.ok) hcClear = await hcResp2.json();
            } catch (e) {}
        }
        const hcCleared = !!(hcClear && hcClear.cleared === true);
        const F = (v) => (v === undefined || v === '' || v === null) ? 0 : v;
        const blankRate = (v) => (v === '' || v === undefined || v === null) ? '' : v;
        const mapped = rows.map(r => ({
            大区: r['大区'] || '', 分区: r['分区'] || '', 区域: r['区域'] || '',
            甲方预计总罚款: F(r['上周预计总罚款']) - (hcCleared ? F(r['健康证处罚金额']) : 0),
            早会驳回数: F(r['上周驳回数']), 早会罚款: F(r['上周罚款']),
            自检驳回: F(r['上周自检驳回']), 自检罚款: F(r['上周自检罚款']),
            督导驳回: F(r['上周督导履约驳回']), 督导罚款: F(r['上周督导履约罚款']),
            标准化率: blankRate(r['标准化率']),
            标准化不达标罚款: F(r['标准化率不达标违约金额']),
            虚假消毒数: F(r['虚假消毒数']), 虚假消毒罚款: F(r['虚假消毒罚款']),
            装备不合格数: F(r['装备不合格数']), 装备罚款: F(r['装备罚款']),
            装备合规率: blankRate(r['装备标准化合规率']),
            健康证处罚金额: hcCleared ? 0 : F(r['健康证处罚金额'])
        }));
        fillHierarchy(mapped, ['大区', '分区']);
        return mapped;
    } catch (e) {
        console.warn('[履约处罚周度] 预取失败，沿用 compliance.json 数据:', e);
        return null;
    }
}

async function loadPenaltyCompliance(prefetched) {
    try {
        const mapped = (prefetched && prefetched.length) ? prefetched : await fetchPenaltyComplianceData();
        if (!mapped || !mapped.length) return;
        store.compliance = mapped;
        renderComplianceTable(store.compliance);
        renderComplianceFineAttention(getFilteredData('compliance'));
        if (typeof populateSelect === 'function') {
            populateSelect('complianceRegion', getUnique(store.compliance, '大区'));
            updateCascadingFilters('compliance');
        }
        console.log('[履约处罚周度] 已覆盖合规面板', mapped.length, '行');
    } catch (e) {
        console.warn('[履约处罚周度] 覆盖失败，沿用 compliance.json 数据:', e);
    }
}
