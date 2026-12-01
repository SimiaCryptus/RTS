function fmtNum(n) {
    if (n === undefined || n === null || !Number.isFinite(n))
        return 'n/a';
    const abs = Math.abs(n);
    if (abs === 0)
        return '0';
    if (abs >= 1e9)
        return `${(n / 1e9).toFixed(2)}B`;
    if (abs >= 1e6)
        return `${(n / 1e6).toFixed(2)}M`;
    if (abs >= 1e4)
        return `${(n / 1e3).toFixed(2)}K`;
    if (abs >= 100)
        return n.toFixed(1);
    if (abs >= 1)
        return n.toFixed(3);
    return n.toPrecision(3);
}
function escHtml(s) {
    return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
function seriesLabel(s) {
    const labels = Object.entries(s.labels)
        .filter(([k]) => k !== '__name__')
        .map(([k, v]) => `${k}=${v}`)
        .join(', ');
    return labels ? `${s.name} (${labels})` : s.name;
}
function registerSummaryRow(r) {
    return {
        metric: r.metric,
        seriesId: r.seriesId,
        support: r.support,
        mean: r.moments.mean,
        sd: r.moments.sd,
        min: r.moments.min,
        p50: r.quantiles.p50,
        p95: r.quantiles.p95,
        max: r.moments.max,
        slope: r.dynamics.slope,
    };
}
function buildSparklineSvg(seriesList, width = 560, height = 110) {
    const valid = seriesList.filter((s) => s.samples.length >= 2);
    if (valid.length === 0)
        return '';
    let minT = Infinity;
    let maxT = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const s of valid) {
        for (const pt of s.samples) {
            if (!Number.isFinite(pt.value))
                continue;
            if (pt.timestamp < minT)
                minT = pt.timestamp;
            if (pt.timestamp > maxT)
                maxT = pt.timestamp;
            if (pt.value < minV)
                minV = pt.value;
            if (pt.value > maxV)
                maxV = pt.value;
        }
    }
    if (!Number.isFinite(minT) || !Number.isFinite(minV))
        return '';
    const dt = Math.max(1, maxT - minT);
    const dv = maxV - minV || 1;
    const pad = 8;
    const colors = ['#2563eb', '#0d9488', '#d97706', '#dc2626', '#7c3aed', '#059669'];
    const paths = valid.slice(0, 6).map((s, idx) => {
        // Downsample to <= 160 points for compact SVG
        const step = Math.max(1, Math.floor(s.samples.length / 160));
        const pts = [];
        for (let i = 0; i < s.samples.length; i += step) {
            const pt = s.samples[i];
            if (!Number.isFinite(pt.value))
                continue;
            const x = pad + ((pt.timestamp - minT) / dt) * (width - pad * 2);
            const y = height - pad - ((pt.value - minV) / dv) * (height - pad * 2);
            pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
        }
        const color = colors[idx % colors.length];
        return `<polyline fill="none" stroke="${color}" stroke-width="1.8" points="${pts.join(' ')}" />`;
    });
    return `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="max-width:100%;height:auto;background:#fafafa;border:1px solid #e5e7eb;border-radius:6px">${paths.join('')}</svg>`;
}
// --- R Script Formatters ---
export function formatRScriptResult(result, format, opts = {}) {
    if (format === 'json') {
        const payload = {
            ok: result.ok,
            source: result.source,
            durationMs: result.durationMs,
            error: result.error,
            stdout: result.stdout,
            stderr: result.stderr,
            loadLogs: opts.verbose ? result.loadLogs : undefined,
            plots: result.plots.map((p) => ({
                index: p.index,
                format: p.format,
                byteLength: p.byteLength,
                filePath: p.filePath,
                dataUrl: p.dataUrl,
            })),
            dataframe: result.dataframe
                ? {
                    columns: result.dataframe.columns,
                    rowCount: result.dataframe.rows.length,
                    rows: opts.includeSeries ? result.dataframe.rows : result.dataframe.rows.slice(0, 50),
                    tags: result.dataframe.tags,
                    semanticType: result.dataframe.semanticType,
                }
                : undefined,
            registers: result.registers.map(registerSummaryRow),
            detections: result.detections.map((d) => ({
                id: d.id,
                start: d.start,
                severity: d.severity,
                score: d.score,
                summary: d.summary,
            })),
        };
        return JSON.stringify(payload, null, 2);
    }
    if (format === 'markdown') {
        const lines = [];
        lines.push(`# Observatory R Report${result.source ? `: \`${result.source}\`` : ''}`);
        lines.push('');
        lines.push(`- **Status:** ${result.ok ? 'OK' : 'FAILED'}  `, `- **Duration:** ${result.durationMs}ms  `, `- **Frames:** ${result.worldFrames.length} | **Registers:** ${result.registers.length} | **Detections:** ${result.detections.length} | **Plots:** ${result.plots.length}`);
        if (result.error) {
            lines.push('', '## Error', '', '```', result.error, '```');
        }
        if (result.stdout) {
            lines.push('', '## Output', '', '```', result.stdout, '```');
        }
        if (result.stderr) {
            lines.push('', '## Stderr', '', '```', result.stderr, '```');
        }
        if (result.registers.length > 0) {
            lines.push('', '## Statistical Registers', '');
            lines.push('| Metric | Support | Mean | SD | Min | Median (p50) | p95 | Max |');
            lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
            for (const r of result.registers) {
                lines.push(`| \`${r.metric}\` | ${r.support} | ${fmtNum(r.moments.mean)} | ${fmtNum(r.moments.sd)} | ${fmtNum(r.moments.min)} | ${fmtNum(r.quantiles.p50)} | ${fmtNum(r.quantiles.p95)} | ${fmtNum(r.moments.max)} |`);
            }
        }
        if (result.detections.length > 0) {
            lines.push('', '## Detections', '');
            for (const d of result.detections) {
                lines.push(`- **[sev=${d.severity.toFixed(2)}]** ${d.start}: ${d.summary}`);
            }
        }
        if (result.plots.length > 0) {
            lines.push('', '## Plots', '');
            for (const p of result.plots) {
                if (p.filePath) {
                    lines.push(`![Plot ${p.index}](${p.filePath})`);
                }
                else {
                    lines.push(`- Plot ${p.index} (${p.format}, ${p.byteLength} bytes)`);
                }
            }
        }
        return lines.join('\n');
    }
    if (format === 'html') {
        const regsHtml = result.registers.length > 0
            ? `<h2>Statistical Registers</h2><table><thead><tr><th>Metric</th><th>Support</th><th>Mean</th><th>SD</th><th>Min</th><th>p50</th><th>p95</th><th>Max</th></tr></thead><tbody>${result.registers
                .map((r) => `<tr><td><code>${escHtml(r.metric)}</code></td><td>${r.support}</td><td>${fmtNum(r.moments.mean)}</td><td>${fmtNum(r.moments.sd)}</td><td>${fmtNum(r.moments.min)}</td><td>${fmtNum(r.quantiles.p50)}</td><td>${fmtNum(r.quantiles.p95)}</td><td>${fmtNum(r.moments.max)}</td></tr>`)
                .join('')}</tbody></table>`
            : '';
        const plotsHtml = result.plots.length > 0
            ? `<h2>Plots</h2>${result.plots
                .map((p) => p.dataUrl
                ? `<figure><img src="${p.dataUrl}" alt="Plot ${p.index}" style="max-width:100%;border:1px solid #e5e7eb;border-radius:6px" /></figure>`
                : `<p>Plot ${p.index}: ${escHtml(p.filePath ?? `${p.byteLength} bytes`)}</p>`)
                .join('')}`
            : '';
        return wrapHtmlDocument(`Observatory R Report${result.source ? ` - ${result.source}` : ''}`, `
      <h1>Observatory R Report${result.source ? `: <code>${escHtml(result.source)}</code>` : ''}</h1>
      <p class="meta">Status: <strong class="${result.ok ? 'ok' : 'err'}">${result.ok ? 'OK' : 'FAILED'}</strong> &middot; Duration: ${result.durationMs}ms &middot; Registers: ${result.registers.length} &middot; Detections: ${result.detections.length} &middot; Plots: ${result.plots.length}</p>
      ${result.error ? `<h2>Error</h2><pre class="err-box">${escHtml(result.error)}</pre>` : ''}
      ${result.stdout ? `<h2>Output</h2><pre>${escHtml(result.stdout)}</pre>` : ''}
      ${result.stderr ? `<h2>Stderr</h2><pre>${escHtml(result.stderr)}</pre>` : ''}
      ${regsHtml}
      ${plotsHtml}
      `);
    }
    // Default: text
    const out = [];
    if (opts.verbose && result.loadLogs.length > 0) {
        out.push(...result.loadLogs, '');
    }
    if (result.stdout) {
        out.push(result.stdout);
    }
    if (result.stderr) {
        out.push(`[stderr]\n${result.stderr}`);
    }
    if (result.error) {
        out.push(`[error] ${result.error}`);
    }
    if (result.plots.length > 0) {
        out.push('');
        for (const p of result.plots) {
            out.push(p.filePath
                ? `[plot ${p.index}] ${p.filePath} (${p.byteLength} bytes)`
                : `[plot ${p.index}] ${p.format} (${p.byteLength} bytes; pass --plot-dir to save)`);
        }
    }
    if (opts.verbose) {
        out.push(`\n[summary] ok=${result.ok} duration=${result.durationMs}ms frames=${result.worldFrames.length} registers=${result.registers.length} detections=${result.detections.length} plots=${result.plots.length}`);
    }
    return out.join('\n');
}
// --- Dashboard Formatters ---
function panelToJson(p, includeSeries) {
    return {
        id: p.id,
        title: p.title,
        expressionId: p.expressionId,
        sourceFile: p.sourceFile,
        ok: p.ok,
        error: p.error,
        durationMs: p.durationMs,
        unit: p.unit,
        seriesCount: p.seriesCount,
        sampleCount: p.sampleCount,
        latest: p.series.map((s) => {
            const last = s.samples[s.samples.length - 1];
            return {
                series: seriesLabel(s),
                timestamp: last ? new Date(last.timestamp).toISOString() : null,
                value: last?.value ?? null,
            };
        }),
        registers: p.registers.map(registerSummaryRow),
        detections: p.detections.map((d) => ({
            start: d.start,
            severity: d.severity,
            score: d.score,
            summary: d.summary,
        })),
        diagnostics: p.diagnostics,
        series: includeSeries ? p.series : undefined,
    };
}
export function formatDashboardResults(results, format, opts = {}) {
    const single = results.length === 1 ? results[0] : null;
    if (format === 'json') {
        const serialize = (d) => ({
            ok: d.ok,
            id: d.id,
            title: d.title,
            description: d.description,
            sourceFile: d.sourceFile,
            tags: d.tags,
            range: d.range,
            durationMs: d.durationMs,
            panelCount: d.panelCount,
            okPanelCount: d.okPanelCount,
            failedPanelCount: d.failedPanelCount,
            totalDetections: d.totalDetections,
            panels: d.panels.map((p) => panelToJson(p, Boolean(opts.includeSeries))),
        });
        return JSON.stringify(single ? serialize(single) : { ok: results.every((r) => r.ok), dashboards: results.map(serialize) }, null, 2);
    }
    if (format === 'markdown') {
        const sections = results.map((d) => {
            const lines = [];
            lines.push(`# ${d.title} (\`${d.id}\`)`);
            if (d.description)
                lines.push('', d.description);
            lines.push('', `- **Status:** ${d.ok ? 'OK' : 'FAILED'} (${d.okPanelCount}/${d.panelCount} panels)  `, `- **Range:** \`${d.range.start}\` → \`${d.range.end}\`  `, `- **Detections:** ${d.totalDetections} | **Duration:** ${d.durationMs}ms`);
            lines.push('', '| Panel | Status | Series | Samples | Mean | p50 | p95 | Anomalies |');
            lines.push('| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |');
            for (const p of d.panels) {
                const reg = p.registers[0];
                lines.push(`| ${p.title} | ${p.ok ? 'OK' : `ERR: ${p.error}`} | ${p.seriesCount} | ${p.sampleCount} | ${fmtNum(reg?.moments.mean)} | ${fmtNum(reg?.quantiles.p50)} | ${fmtNum(reg?.quantiles.p95)} | ${p.detections.length} |`);
            }
            const allDets = d.panels.flatMap((p) => p.detections.map((det) => ({ panel: p.title, det })));
            if (allDets.length > 0) {
                lines.push('', '## Anomalies & Detections', '');
                for (const { panel, det } of allDets.slice(0, 25)) {
                    lines.push(`- **${panel}** [${det.start}, sev=${det.severity.toFixed(2)}]: ${det.summary}`);
                }
            }
            return lines.join('\n');
        });
        return sections.join('\n\n---\n\n');
    }
    if (format === 'html') {
        const body = results
            .map((d) => {
            const panelsHtml = d.panels
                .map((p) => {
                const spark = buildSparklineSvg(p.series);
                const regRows = p.registers
                    .map((r) => `<tr><td><code>${escHtml(r.metric)}</code></td><td>${r.support}</td><td>${fmtNum(r.moments.mean)}</td><td>${fmtNum(r.quantiles.p50)}</td><td>${fmtNum(r.quantiles.p95)}</td><td>${fmtNum(r.moments.max)}</td></tr>`)
                    .join('');
                return `
            <section class="panel">
              <h3>${escHtml(p.title)} <span class="badge ${p.ok ? 'ok' : 'err'}">${p.ok ? 'OK' : 'ERROR'}</span></h3>
              <p class="meta"><code>${escHtml(p.expressionId)}</code> &middot; ${p.seriesCount} series &middot; ${p.sampleCount} samples &middot; ${p.detections.length} detections &middot; ${p.durationMs}ms</p>
              ${p.error ? `<pre class="err-box">${escHtml(p.error)}</pre>` : ''}
              ${spark}
              ${regRows
                    ? `<table><thead><tr><th>Metric</th><th>Samples</th><th>Mean</th><th>p50</th><th>p95</th><th>Max</th></tr></thead><tbody>${regRows}</tbody></table>`
                    : ''}
            </section>`;
            })
                .join('');
            return `
        <article>
          <h1>${escHtml(d.title)} <code>${escHtml(d.id)}</code></h1>
          ${d.description ? `<p>${escHtml(d.description)}</p>` : ''}
          <p class="meta">Status: <strong class="${d.ok ? 'ok' : 'err'}">${d.ok ? 'OK' : 'FAILED'}</strong> (${d.okPanelCount}/${d.panelCount} panels) &middot; Range: <code>${escHtml(d.range.start)}</code> &rarr; <code>${escHtml(d.range.end)}</code> &middot; Detections: ${d.totalDetections} &middot; ${d.durationMs}ms</p>
          ${panelsHtml}
        </article>`;
        })
            .join('<hr />');
        return wrapHtmlDocument(single ? `Observatory Dashboard - ${single.title}` : 'Observatory Dashboards Report', body);
    }
    // Default: text
    const blocks = results.map((d) => {
        const lines = [];
        lines.push(`${d.title} (${d.id})`);
        lines.push(`  status=${d.ok ? 'OK' : 'FAILED'} panels=${d.okPanelCount}/${d.panelCount} range=${d.range.start}..${d.range.end} detections=${d.totalDetections} (${d.durationMs}ms)`);
        for (const p of d.panels) {
            if (!p.ok) {
                lines.push(`  [FAIL] ${p.title} (${p.id}): ${p.error}`);
                continue;
            }
            const reg = p.registers[0];
            const stats = reg
                ? `mean=${fmtNum(reg.moments.mean)} p50=${fmtNum(reg.quantiles.p50)} p95=${fmtNum(reg.quantiles.p95)}`
                : 'no-stats';
            lines.push(`  [OK]   ${p.title} | series=${p.seriesCount} samples=${p.sampleCount} | ${stats} | detections=${p.detections.length} (${p.durationMs}ms)`);
            if (opts.verbose && p.diagnostics.length > 0) {
                for (const diag of p.diagnostics) {
                    lines.push(`         [${diag.severity}] ${diag.message}`);
                }
            }
        }
        return lines.join('\n');
    });
    return blocks.join('\n\n');
}
function wrapHtmlDocument(title, body) {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escHtml(title)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 960px; margin: 2rem auto; padding: 0 1.25rem; color: #18181b; line-height: 1.5; }
    h1, h2, h3 { line-height: 1.25; }
    code { background: #f4f4f5; padding: 0.12rem 0.35rem; border-radius: 4px; font-size: 0.9em; }
    pre { background: #f4f4f5; padding: 0.85rem 1rem; border-radius: 6px; overflow-x: auto; font-size: 0.88em; }
    .err-box { background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; }
    .meta { color: #52525b; font-size: 0.9em; }
    .ok { color: #15803d; }
    .err { color: #b91c1c; }
    .badge { font-size: 0.72em; padding: 0.15rem 0.45rem; border-radius: 999px; background: #f4f4f5; vertical-align: middle; }
    .panel { border: 1px solid #e4e4e7; border-radius: 8px; padding: 1rem 1.25rem; margin: 1rem 0; }
    table { width: 100%; border-collapse: collapse; margin-top: 0.75rem; font-size: 0.88em; }
    th, td { text-align: left; padding: 0.4rem 0.6rem; border-bottom: 1px solid #e4e4e7; }
    th { background: #fafafa; font-weight: 600; }
  </style>
</head>
<body>
${body}
</body>
</html>`;
}
//# sourceMappingURL=formatters.js.map