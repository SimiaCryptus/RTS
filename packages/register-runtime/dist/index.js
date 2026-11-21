import crypto from 'node:crypto';
function round(v, digits = 5) {
    if (!Number.isFinite(v))
        return 0;
    const p = 10 ** digits;
    return Math.round(v * p) / p;
}
export function quantileSorted(sorted, p) {
    if (sorted.length === 0)
        return 0;
    if (sorted.length === 1)
        return sorted[0];
    const idx = p * (sorted.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    const frac = idx - lo;
    return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}
export function computeMoments(values) {
    const n = values.length;
    if (n === 0) {
        return { mean: 0, variance: 0, sd: 0, skewness: 0, kurtosis: 0, min: 0, max: 0 };
    }
    let sum = 0;
    let min = Infinity;
    let max = -Infinity;
    for (const v of values) {
        sum += v;
        if (v < min)
            min = v;
        if (v > max)
            max = v;
    }
    const mean = sum / n;
    let m2 = 0;
    let m3 = 0;
    let m4 = 0;
    for (const v of values) {
        const d = v - mean;
        const d2 = d * d;
        m2 += d2;
        m3 += d2 * d;
        m4 += d2 * d2;
    }
    const variance = n > 1 ? m2 / (n - 1) : 0;
    const sd = Math.sqrt(variance);
    const popVar = m2 / n;
    const skewness = popVar > 1e-12 ? (m3 / n) / popVar ** 1.5 : 0;
    const kurtosis = popVar > 1e-12 ? (m4 / n) / (popVar * popVar) - 3 : 0;
    return {
        mean: round(mean),
        variance: round(variance),
        sd: round(sd),
        skewness: round(skewness, 4),
        kurtosis: round(kurtosis, 4),
        min: round(min),
        max: round(max),
    };
}
export function computeQuantiles(values) {
    const sorted = [...values].sort((a, b) => a - b);
    return {
        p05: round(quantileSorted(sorted, 0.05)),
        p25: round(quantileSorted(sorted, 0.25)),
        p50: round(quantileSorted(sorted, 0.5)),
        p75: round(quantileSorted(sorted, 0.75)),
        p90: round(quantileSorted(sorted, 0.9)),
        p95: round(quantileSorted(sorted, 0.95)),
        p99: round(quantileSorted(sorted, 0.99)),
    };
}
export function computeDynamics(samples) {
    const n = samples.length;
    if (n < 3) {
        return { slope: 0, acceleration: 0, volatility: 0, autocorrelation: [] };
    }
    const t0 = samples[0].timestamp;
    const xs = samples.map((s) => (s.timestamp - t0) / 60_000); // minutes
    const ys = samples.map((s) => s.value);
    // OLS slope
    const meanX = xs.reduce((a, b) => a + b, 0) / n;
    const meanY = ys.reduce((a, b) => a + b, 0) / n;
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i++) {
        const dx = xs[i] - meanX;
        num += dx * (ys[i] - meanY);
        den += dx * dx;
    }
    const slope = den > 1e-9 ? num / den : 0;
    // Acceleration: difference between second-half slope and first-half slope
    const mid = Math.floor(n / 2);
    const slopeHalf = (start, end) => {
        const k = end - start;
        if (k < 2)
            return 0;
        let mx = 0;
        let my = 0;
        for (let i = start; i < end; i++) {
            mx += xs[i];
            my += ys[i];
        }
        mx /= k;
        my /= k;
        let a = 0;
        let b = 0;
        for (let i = start; i < end; i++) {
            a += (xs[i] - mx) * (ys[i] - my);
            b += (xs[i] - mx) ** 2;
        }
        return b > 1e-9 ? a / b : 0;
    };
    const s1 = slopeHalf(0, mid);
    const s2 = slopeHalf(mid, n);
    const spanMin = Math.max(1, (xs[n - 1] - xs[0]) / 2);
    const acceleration = (s2 - s1) / spanMin;
    // Volatility: SD of first differences
    const diffs = [];
    for (let i = 1; i < n; i++)
        diffs.push(ys[i] - ys[i - 1]);
    const volatility = computeMoments(diffs).sd;
    // Autocorrelation lags 1..6
    const acf = [];
    let denom = 0;
    for (let i = 0; i < n; i++)
        denom += (ys[i] - meanY) ** 2;
    const maxLag = Math.min(6, Math.floor(n / 3));
    for (let lag = 1; lag <= maxLag; lag++) {
        let c = 0;
        for (let i = 0; i < n - lag; i++) {
            c += (ys[i] - meanY) * (ys[i + lag] - meanY);
        }
        acf.push(denom > 1e-12 ? round(c / denom, 4) : 0);
    }
    return {
        slope: round(slope, 6),
        acceleration: round(acceleration, 6),
        volatility: round(volatility, 5),
        autocorrelation: acf,
    };
}
/**
 * Computes a StatisticalRegister R(x, q, h) (Section 9).
 */
export function computeStatisticalRegister(series, window = '1h') {
    const vals = series.samples.map((s) => s.value);
    const primaryTag = series.tags[0] ?? `#${series.name}`;
    return {
        id: `reg_${crypto.createHash('sha1').update(`${series.id}:${primaryTag}:${window}`).digest('hex').slice(0, 14)}`,
        metric: series.name,
        seriesId: series.id,
        tag: primaryTag,
        tags: series.tags,
        scope: series.scope,
        window,
        support: vals.length,
        moments: computeMoments(vals),
        quantiles: computeQuantiles(vals),
        dynamics: computeDynamics(series.samples),
        provenance: series.provenance,
        updatedAt: new Date().toISOString(),
    };
}
/**
 * Computes a robust Baseline model with optional seasonal harmonics and 90/95/99% confidence bands (Section 21).
 */
export function computeBaseline(series, options = {}) {
    const seasonal = options.seasonal ?? 'none';
    const samples = series.samples;
    const values = samples.map((s) => s.value);
    const sorted = [...values].sort((a, b) => a - b);
    const median = quantileSorted(sorted, 0.5);
    const absDevs = values.map((v) => Math.abs(v - median)).sort((a, b) => a - b);
    const mad = quantileSorted(absDevs, 0.5);
    // Robust sigma estimate (consistent with normal distribution)
    const robustSigma = Math.max(mad * 1.4826, computeMoments(values).sd * 0.35, 1e-6);
    // Fit optional sinusoidal seasonal component around robust median
    const periodMs = seasonal === 'hourly'
        ? 3_600_000
        : seasonal === 'daily'
            ? 86_400_000
            : seasonal === 'weekly'
                ? 7 * 86_400_000
                : 0;
    let aSin = 0;
    let aCos = 0;
    if (periodMs > 0 && samples.length >= 8) {
        let sumSin = 0;
        let sumCos = 0;
        for (const pt of samples) {
            const angle = (2 * Math.PI * (pt.timestamp % periodMs)) / periodMs;
            // Clip outliers when fitting baseline seasonality
            const clipped = Math.max(median - 2.5 * robustSigma, Math.min(median + 2.5 * robustSigma, pt.value));
            sumSin += (clipped - median) * Math.sin(angle);
            sumCos += (clipped - median) * Math.cos(angle);
        }
        aSin = (2 / samples.length) * sumSin;
        aCos = (2 / samples.length) * sumCos;
    }
    const points = samples.map((pt) => {
        const seasonalOffset = periodMs > 0
            ? aSin * Math.sin((2 * Math.PI * (pt.timestamp % periodMs)) / periodMs) +
                aCos * Math.cos((2 * Math.PI * (pt.timestamp % periodMs)) / periodMs)
            : 0;
        const expected = median + seasonalOffset;
        const residual = pt.value - expected;
        const zscore = residual / robustSigma;
        return {
            timestamp: pt.timestamp,
            expected: round(expected),
            lower90: round(expected - 1.645 * robustSigma),
            upper90: round(expected + 1.645 * robustSigma),
            lower95: round(expected - 1.96 * robustSigma),
            upper95: round(expected + 1.96 * robustSigma),
            lower99: round(expected - 2.576 * robustSigma),
            upper99: round(expected + 2.576 * robustSigma),
            residual: round(residual),
            zscore: round(zscore, 3),
        };
    });
    return {
        seriesId: series.id,
        metric: series.name,
        seasonal,
        support: samples.length,
        residualScale: round(robustSigma),
        points,
        provenance: series.provenance,
    };
}
function evaluateDetectorPoints(series, detector, baseline) {
    const samples = series.samples;
    const vals = samples.map((s) => s.value);
    switch (detector.kind) {
        case 'threshold': {
            return samples.map((pt) => {
                let hit = false;
                if (detector.op === '>')
                    hit = pt.value > detector.value;
                else if (detector.op === '>=')
                    hit = pt.value >= detector.value;
                else if (detector.op === '<')
                    hit = pt.value < detector.value;
                else if (detector.op === '<=')
                    hit = pt.value <= detector.value;
                const delta = Math.abs(pt.value - detector.value);
                const scale = Math.max(Math.abs(detector.value), 1e-6);
                return {
                    timestamp: pt.timestamp,
                    triggered: hit,
                    score: hit ? round(1 + delta / scale, 3) : 0,
                    reason: `value ${round(pt.value, 3)} ${detector.op} ${detector.value}`,
                };
            });
        }
        case 'baseline_deviation': {
            const bl = baseline ?? computeBaseline(series, { seasonal: 'daily' });
            const sigma = detector.sigma ?? 2.5;
            return bl.points.map((bp) => {
                const z = Math.abs(bp.zscore ?? 0);
                const hit = z >= sigma;
                return {
                    timestamp: bp.timestamp,
                    triggered: hit,
                    score: round(z, 3),
                    reason: `baseline deviation |z|=${round(z, 2)} >= ${sigma}`,
                };
            });
        }
        case 'robust_zscore': {
            const bl = baseline ?? computeBaseline(series, { seasonal: 'none' });
            const thr = detector.threshold ?? 3.0;
            return bl.points.map((bp) => {
                const z = Math.abs(bp.zscore ?? 0);
                return {
                    timestamp: bp.timestamp,
                    triggered: z >= thr,
                    score: round(z, 3),
                    reason: `robust z-score ${round(z, 2)} >= ${thr}`,
                };
            });
        }
        case 'quantile_exceedance': {
            const sorted = [...vals].sort((a, b) => a - b);
            const qVal = quantileSorted(sorted, detector.q);
            return samples.map((pt) => {
                const hit = pt.value > qVal;
                return {
                    timestamp: pt.timestamp,
                    triggered: hit,
                    score: hit ? round(1 + (pt.value - qVal) / Math.max(Math.abs(qVal), 1e-6), 3) : 0,
                    reason: `value ${round(pt.value, 3)} > q(${detector.q})=${round(qVal, 3)}`,
                };
            });
        }
        case 'trend': {
            const win = Math.max(4, detector.windowPoints ?? 8);
            const minSlope = detector.minSlope ?? 0;
            return samples.map((pt, idx) => {
                if (idx < win - 1)
                    return { timestamp: pt.timestamp, triggered: false, score: 0, reason: '' };
                const slice = samples.slice(idx - win + 1, idx + 1);
                const dyn = computeDynamics(slice);
                const hit = dyn.slope > minSlope;
                return {
                    timestamp: pt.timestamp,
                    triggered: hit,
                    score: hit ? round(dyn.slope, 4) : 0,
                    reason: `positive slope ${round(dyn.slope, 4)}/min > ${minSlope}`,
                };
            });
        }
        case 'change_point': {
            const sens = detector.sensitivity ?? 2.5;
            const mom = computeMoments(vals);
            const sd = Math.max(mom.sd, 1e-6);
            let cusumPos = 0;
            let cusumNeg = 0;
            const drift = 0.5 * sd;
            const limit = sens * sd;
            return samples.map((pt) => {
                cusumPos = Math.max(0, cusumPos + (pt.value - mom.mean - drift));
                cusumNeg = Math.max(0, cusumNeg + (mom.mean - pt.value - drift));
                const peak = Math.max(cusumPos, cusumNeg);
                const hit = peak > limit;
                return {
                    timestamp: pt.timestamp,
                    triggered: hit,
                    score: round(peak / sd, 3),
                    reason: `CUSUM change-point score ${round(peak / sd, 2)}`,
                };
            });
        }
        case 'variance_shift': {
            const ratioThr = detector.ratioThreshold ?? 2.5;
            const win = 8;
            const globalVar = Math.max(computeMoments(vals).variance, 1e-9);
            return samples.map((pt, idx) => {
                if (idx < win)
                    return { timestamp: pt.timestamp, triggered: false, score: 0, reason: '' };
                const localVar = computeMoments(vals.slice(idx - win, idx)).variance;
                const ratio = localVar / globalVar;
                const hit = ratio >= ratioThr;
                return {
                    timestamp: pt.timestamp,
                    triggered: hit,
                    score: round(ratio, 3),
                    reason: `variance shift ratio ${round(ratio, 2)}x`,
                };
            });
        }
        case 'missing_telemetry': {
            const maxGapMs = (detector.maxGapSeconds ?? 180) * 1000;
            return samples.map((pt, idx) => {
                if (idx === 0)
                    return { timestamp: pt.timestamp, triggered: false, score: 0, reason: '' };
                const gap = pt.timestamp - samples[idx - 1].timestamp;
                const hit = gap > maxGapMs;
                return {
                    timestamp: pt.timestamp,
                    triggered: hit,
                    score: hit ? round(gap / maxGapMs, 2) : 0,
                    reason: `telemetry gap ${Math.round(gap / 1000)}s > ${detector.maxGapSeconds ?? 180}s`,
                };
            });
        }
        case 'and': {
            const children = detector.detectors.map((d) => evaluateDetectorPoints(series, d, baseline));
            return samples.map((pt, idx) => {
                const hits = children.every((c) => c[idx]?.triggered);
                const score = hits
                    ? children.reduce((acc, c) => acc + (c[idx]?.score ?? 0), 0) / Math.max(1, children.length)
                    : 0;
                const reason = children.map((c) => c[idx]?.reason).filter(Boolean).join(' AND ');
                return { timestamp: pt.timestamp, triggered: hits, score: round(score, 3), reason };
            });
        }
        case 'or': {
            const children = detector.detectors.map((d) => evaluateDetectorPoints(series, d, baseline));
            return samples.map((pt, idx) => {
                const hits = children.some((c) => c[idx]?.triggered);
                const score = Math.max(...children.map((c) => (c[idx]?.triggered ? c[idx].score : 0)));
                const reason = children
                    .filter((c) => c[idx]?.triggered)
                    .map((c) => c[idx]?.reason)
                    .join(' OR ');
                return { timestamp: pt.timestamp, triggered: hits, score: round(score, 3), reason };
            });
        }
    }
}
/**
 * Runs a detector over a MetricSeries and collapses contiguous triggered spans into DetectionEvents (Section 19, 22).
 */
export function runDetector(series, detector, opts = {}) {
    const baseline = computeBaseline(series, { seasonal: 'daily' });
    const pts = evaluateDetectorPoints(series, detector, baseline);
    const persistenceMs = (opts.persistenceMinutes ??
        ('persistenceMinutes' in detector && detector.persistenceMinutes ? detector.persistenceMinutes : 0)) * 60_000;
    const events = [];
    let runStartIdx = null;
    const flushRun = (startIdx, endIdx) => {
        const startTs = pts[startIdx].timestamp;
        const endTs = pts[endIdx].timestamp;
        if (persistenceMs > 0 && endTs - startTs < persistenceMs)
            return;
        const span = pts.slice(startIdx, endIdx + 1);
        const maxScore = Math.max(...span.map((p) => p.score));
        const severity = Math.min(1, Math.max(0.2, round(1 - Math.exp(-maxScore / 3), 2)));
        const peakPoint = span.reduce((a, b) => (b.score > a.score ? b : a), span[0]);
        events.push({
            id: `det_${crypto.randomUUID().slice(0, 12)}`,
            monitorId: opts.monitorId ?? 'ad-hoc',
            monitorName: opts.monitorName,
            start: new Date(startTs).toISOString(),
            end: new Date(endTs).toISOString(),
            severity,
            score: round(maxScore, 3),
            summary: `${series.name}${series.scope.service ? ` (${series.scope.service})` : ''}: ${peakPoint.reason}`,
            scope: series.scope,
            tags: [...series.tags, '#anomaly', '#detection'],
            evidence: [
                {
                    kind: 'detector-score',
                    label: `Detector ${detector.kind}`,
                    value: round(maxScore, 3),
                    details: { pointsTriggered: span.length, peakReason: peakPoint.reason },
                },
                {
                    kind: 'baseline',
                    label: 'Residual scale (robust σ)',
                    value: baseline.residualScale,
                },
            ],
            feedback: 'unreviewed',
            provenance: series.provenance,
        });
    };
    for (let i = 0; i < pts.length; i++) {
        if (pts[i].triggered) {
            if (runStartIdx === null)
                runStartIdx = i;
        }
        else if (runStartIdx !== null) {
            flushRun(runStartIdx, i - 1);
            runStartIdx = null;
        }
    }
    if (runStartIdx !== null) {
        flushRun(runStartIdx, pts.length - 1);
    }
    return events;
}
/**
 * Lagged Pearson correlation across candidate series against a target series (Section 24).
 */
export function correlateSeries(target, candidates, opts = {}) {
    const maxLagMin = opts.maxLagMinutes ?? 20;
    const targetPts = target.samples;
    if (targetPts.length < 5)
        return [];
    const stepMs = Math.max(1000, targetPts[1].timestamp - targetPts[0].timestamp);
    const stepMin = stepMs / 60_000;
    const maxLagSteps = Math.min(Math.floor(targetPts.length / 3), Math.max(1, Math.round(maxLagMin / stepMin)));
    const pearson = (a, b) => {
        const n = Math.min(a.length, b.length);
        if (n < 4)
            return 0;
        let ma = 0;
        let mb = 0;
        for (let i = 0; i < n; i++) {
            ma += a[i];
            mb += b[i];
        }
        ma /= n;
        mb /= n;
        let num = 0;
        let da = 0;
        let db = 0;
        for (let i = 0; i < n; i++) {
            const xa = a[i] - ma;
            const xb = b[i] - mb;
            num += xa * xb;
            da += xa * xa;
            db += xb * xb;
        }
        const den = Math.sqrt(da * db);
        return den > 1e-12 ? num / den : 0;
    };
    const results = [];
    const tVals = targetPts.map((p) => p.value);
    for (const cand of candidates) {
        if (cand.id === target.id || cand.samples.length < 5)
            continue;
        const cVals = cand.samples.map((p) => p.value);
        const n = Math.min(tVals.length, cVals.length);
        const lags = [];
        let bestR = 0;
        let bestLag = 0;
        let bestSupport = n;
        for (let lag = -maxLagSteps; lag <= maxLagSteps; lag++) {
            const aSlice = lag >= 0 ? tVals.slice(lag, n) : tVals.slice(0, n + lag);
            const bSlice = lag >= 0 ? cVals.slice(0, n - lag) : cVals.slice(-lag, n);
            const r = pearson(aSlice, bSlice);
            const lagMinutes = round(lag * stepMin, 1);
            lags.push({ lagMinutes, r: round(r, 4) });
            if (Math.abs(r) > Math.abs(bestR)) {
                bestR = r;
                bestLag = lagMinutes;
                bestSupport = aSlice.length;
            }
        }
        // Approximate two-sided p-value via t-statistic
        const df = Math.max(1, bestSupport - 2);
        const tStat = Math.abs(bestR) * Math.sqrt(df / Math.max(1e-9, 1 - bestR * bestR));
        const pValueApprox = round(Math.exp(-0.5 * tStat * tStat / (1 + 0.08 * tStat)), 5);
        results.push({
            metric: cand.name,
            seriesId: cand.id,
            service: cand.scope.service,
            tags: cand.tags,
            bestLagMinutes: bestLag,
            correlation: round(bestR, 4),
            pValueApprox,
            support: bestSupport,
            lags,
        });
    }
    return results.sort((a, b) => Math.abs(b.correlation) - Math.abs(a.correlation));
}
/**
 * Event-relative analysis: aligns telemetry around tau = t - t_event (Section 23).
 */
export function computeEventRelative(series, events, opts = {}) {
    const beforeMinutes = opts.beforeMinutes ?? 10;
    const afterMinutes = opts.afterMinutes ?? 20;
    const binMinutes = opts.binMinutes ?? 1;
    const bins = new Map();
    for (let tau = -beforeMinutes; tau <= afterMinutes; tau += binMinutes) {
        bins.set(tau, []);
    }
    for (const ev of events) {
        const tEvent = Date.parse(ev.start);
        if (Number.isNaN(tEvent))
            continue;
        for (const pt of series.samples) {
            const tauMin = (pt.timestamp - tEvent) / 60_000;
            if (tauMin < -beforeMinutes || tauMin > afterMinutes)
                continue;
            const bucket = Math.round(tauMin / binMinutes) * binMinutes;
            const arr = bins.get(bucket);
            if (arr)
                arr.push(pt.value);
        }
    }
    const out = [];
    const preVals = [];
    const postVals = [];
    for (const [tau, vals] of [...bins.entries()].sort((a, b) => a[0] - b[0])) {
        if (vals.length === 0)
            continue;
        const sorted = [...vals].sort((a, b) => a - b);
        const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
        const med = quantileSorted(sorted, 0.5);
        if (tau < 0)
            preVals.push(...vals);
        else if (tau > 0)
            postVals.push(...vals);
        out.push({
            tauMinutes: tau,
            median: round(med),
            q25: round(quantileSorted(sorted, 0.25)),
            q75: round(quantileSorted(sorted, 0.75)),
            q95: round(quantileSorted(sorted, 0.95)),
            mean: round(mean),
            support: vals.length,
        });
    }
    const preSorted = [...preVals].sort((a, b) => a - b);
    const postSorted = [...postVals].sort((a, b) => a - b);
    const preMedian = preSorted.length ? quantileSorted(preSorted, 0.5) : 0;
    const postMedian = postSorted.length ? quantileSorted(postSorted, 0.5) : 0;
    const peakPost = out.filter((p) => p.tauMinutes >= 0).reduce((m, p) => Math.max(m, p.median), postMedian);
    const peakDeltaPct = preMedian > 1e-9 ? round(((peakPost - preMedian) / preMedian) * 100, 1) : 0;
    return {
        metric: series.name,
        eventTag: opts.eventTag ?? (events[0]?.type[0] ?? '#event'),
        matchedEvents: events,
        beforeMinutes,
        afterMinutes,
        series: out,
        preMedian: round(preMedian),
        postMedian: round(postMedian),
        peakDeltaPct,
        provenance: series.provenance,
    };
}
//# sourceMappingURL=index.js.map