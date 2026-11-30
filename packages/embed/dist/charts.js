const SERIES_COLORS = ['#0f6b5f', '#b0802a', '#3b6ea5', '#b4441c', '#7a4b94', '#2e8540'];
const DARK_SERIES_COLORS = ['#57c0ac', '#e2b24c', '#6ea8e5', '#ef7c55', '#b88ad6', '#5dc476'];
const SVG_NS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
    }
    return el;
}
function formatAxisTime(ts, spanMs) {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime()))
        return '';
    if (spanMs > 365 * 86_400_000)
        return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    if (spanMs > 2 * 86_400_000)
        return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
    return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}
function formatNum(v) {
    if (!Number.isFinite(v))
        return '—';
    const abs = Math.abs(v);
    if (abs >= 1e6)
        return `${(v / 1e6).toFixed(2)}M`;
    if (abs >= 1e3)
        return `${(v / 1e3).toFixed(1)}k`;
    if (abs >= 100)
        return v.toFixed(1);
    if (abs >= 1)
        return v.toFixed(2);
    return v.toPrecision(3);
}
/**
 * Renders a WorldFrame (+ optional baselines and anomaly detections) as a
 * responsive, zero-dependency SVG time-series chart with legend.
 */
export function renderWorldFrameChart(frame, options = {}) {
    const bySeries = new Map();
    for (const row of frame.rows) {
        const t = typeof row.timestamp === 'number' ? row.timestamp : Number(row.timestamp);
        const v = typeof row.value === 'number' ? row.value : Number(row.value);
        if (!Number.isFinite(t) || !Number.isFinite(v))
            continue;
        const key = String(row.series_id ?? row.metric ?? 'series');
        let list = bySeries.get(key);
        if (!list) {
            list = [];
            bySeries.set(key, list);
        }
        list.push({ t, v });
    }
    if (bySeries.size === 0)
        return null;
    let minT = Infinity;
    let maxT = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const pts of bySeries.values()) {
        pts.sort((a, b) => a.t - b.t);
        for (const p of pts) {
            if (p.t < minT)
                minT = p.t;
            if (p.t > maxT)
                maxT = p.t;
            if (p.v < minV)
                minV = p.v;
            if (p.v > maxV)
                maxV = p.v;
        }
    }
    const baselines = options.baselines ?? [];
    for (const bl of baselines) {
        for (const b of bl.points) {
            if (Number.isFinite(b.lower95) && b.lower95 < minV)
                minV = b.lower95;
            if (Number.isFinite(b.upper95) && b.upper95 > maxV)
                maxV = b.upper95;
        }
    }
    if (!Number.isFinite(minT) || !Number.isFinite(minV))
        return null;
    if (maxT === minT)
        maxT = minT + 1;
    if (maxV === minV) {
        const pad = Math.abs(minV) * 0.1 || 1;
        minV -= pad;
        maxV += pad;
    }
    else {
        const pad = (maxV - minV) * 0.08;
        minV -= pad;
        maxV += pad;
    }
    const W = 720;
    const H = options.height ?? 240;
    const padL = 56;
    const padR = 16;
    const padT = 14;
    const padB = 28;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const xOf = (t) => padL + ((t - minT) / (maxT - minT)) * plotW;
    const yOf = (v) => padT + plotH - ((v - minV) / (maxV - minV)) * plotH;
    const dark = options.dark === true;
    const palette = dark ? DARK_SERIES_COLORS : SERIES_COLORS;
    const gridColor = dark ? '#2f2c38' : '#e0d7c7';
    const textColor = dark ? '#9c94a5' : '#706979';
    const wrapper = document.createElement('div');
    wrapper.className = 'rts-chart-wrap';
    const svg = svgEl('svg', {
        viewBox: `0 0 ${W} ${H}`,
        class: 'rts-chart-svg',
        role: 'img',
        'aria-label': `Time series chart (${bySeries.size} series)`,
    });
    // Horizontal grid + Y labels
    const yTicks = 4;
    for (let i = 0; i <= yTicks; i++) {
        const frac = i / yTicks;
        const val = minV + (maxV - minV) * (1 - frac);
        const y = padT + plotH * frac;
        svg.appendChild(svgEl('line', { x1: padL, x2: W - padR, y1: y, y2: y, stroke: gridColor, 'stroke-width': 1 }));
        const label = svgEl('text', {
            x: padL - 8,
            y: y + 4,
            'text-anchor': 'end',
            fill: textColor,
            'font-size': 11,
            'font-family': 'ui-monospace, Menlo, Consolas, monospace',
        });
        label.textContent = formatNum(val);
        svg.appendChild(label);
    }
    // X ticks
    const xTicks = 4;
    const spanMs = maxT - minT;
    for (let i = 0; i <= xTicks; i++) {
        const frac = i / xTicks;
        const ts = minT + spanMs * frac;
        const x = padL + plotW * frac;
        const label = svgEl('text', {
            x,
            y: H - 8,
            'text-anchor': i === 0 ? 'start' : i === xTicks ? 'end' : 'middle',
            fill: textColor,
            'font-size': 11,
            'font-family': 'ui-monospace, Menlo, Consolas, monospace',
        });
        label.textContent = formatAxisTime(ts, spanMs);
        svg.appendChild(label);
    }
    // Baseline 95% confidence band for the first baseline if available
    const firstBl = baselines[0];
    if (firstBl && firstBl.points.length > 1) {
        const upper = firstBl.points.map((b) => `${xOf(b.timestamp).toFixed(1)},${yOf(b.upper95).toFixed(1)}`);
        const lower = [...firstBl.points]
            .reverse()
            .map((b) => `${xOf(b.timestamp).toFixed(1)},${yOf(b.lower95).toFixed(1)}`);
        svg.appendChild(svgEl('polygon', {
            points: [...upper, ...lower].join(' '),
            fill: palette[0] ?? '#0f6b5f',
            'fill-opacity': dark ? 0.14 : 0.12,
        }));
    }
    // Series polylines
    const entries = [...bySeries.entries()];
    entries.forEach(([, pts], idx) => {
        const color = palette[idx % palette.length] ?? '#0f6b5f';
        const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.t).toFixed(1)},${yOf(p.v).toFixed(1)}`).join(' ');
        svg.appendChild(svgEl('path', {
            d,
            fill: 'none',
            stroke: color,
            'stroke-width': 2,
            'stroke-linejoin': 'round',
            'stroke-linecap': 'round',
        }));
    });
    // Detection markers (vertical bands/lines at anomaly timestamps)
    const detections = options.detections ?? [];
    for (const det of detections.slice(0, 60)) {
        const ts = Date.parse(det.start);
        if (!Number.isFinite(ts) || ts < minT || ts > maxT)
            continue;
        const x = xOf(ts).toFixed(1);
        svg.appendChild(svgEl('line', {
            x1: x,
            x2: x,
            y1: padT,
            y2: padT + plotH,
            stroke: dark ? '#ef7c55' : '#b4441c',
            'stroke-width': 1.5,
            'stroke-dasharray': '3 3',
            'stroke-opacity': 0.75,
        }));
    }
    wrapper.appendChild(svg);
    // Legend
    if (entries.length > 0) {
        const legend = document.createElement('div');
        legend.className = 'rts-chart-legend';
        entries.slice(0, 8).forEach(([name], idx) => {
            const item = document.createElement('span');
            item.className = 'rts-legend-item';
            const swatch = document.createElement('span');
            swatch.className = 'rts-legend-swatch';
            swatch.style.background = palette[idx % palette.length] ?? '#0f6b5f';
            const text = document.createElement('span');
            text.textContent = name;
            item.append(swatch, text);
            legend.appendChild(item);
        });
        if (detections.length > 0) {
            const detBadge = document.createElement('span');
            detBadge.className = 'rts-legend-item rts-legend-anomaly';
            detBadge.textContent = `● ${detections.length} anomal${detections.length === 1 ? 'y' : 'ies'}`;
            legend.appendChild(detBadge);
        }
        wrapper.appendChild(legend);
    }
    return wrapper;
}
/**
 * Renders a tabular data frame as a clean, scrollable HTML table (textContent only, XSS-safe).
 */
export function renderDataFrameTable(columns, rows, maxRows = 50) {
    const wrap = document.createElement('div');
    wrap.className = 'rts-table-wrap';
    const table = document.createElement('table');
    table.className = 'rts-table';
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    for (const col of columns) {
        const th = document.createElement('th');
        th.textContent = col;
        headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    table.appendChild(thead);
    const tbody = document.createElement('tbody');
    const shown = rows.slice(0, maxRows);
    for (const r of shown) {
        const tr = document.createElement('tr');
        for (const col of columns) {
            const td = document.createElement('td');
            const v = r[col];
            if (v === null || v === undefined) {
                td.textContent = 'NA';
                td.className = 'rts-na';
            }
            else if (typeof v === 'number') {
                td.textContent = Number.isInteger(v) ? String(v) : formatNum(v);
                td.className = 'rts-num';
            }
            else {
                td.textContent = String(v);
            }
            tr.appendChild(td);
        }
        tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);
    if (rows.length > maxRows) {
        const note = document.createElement('div');
        note.className = 'rts-table-note';
        note.textContent = `Showing ${maxRows} of ${rows.length} rows`;
        wrap.appendChild(note);
    }
    return wrap;
}
//# sourceMappingURL=charts.js.map