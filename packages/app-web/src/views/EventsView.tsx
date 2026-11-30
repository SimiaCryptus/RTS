import React, { useEffect, useState } from 'react';
import { CalendarClock, Play } from 'lucide-react';
import type { Event, EventRelativeResult, MetricCatalogEntry } from '@observatory/shared';
import { api } from '../lib/api';
import { getUrlParam, updateUrlParams, useUrlSearch } from '../lib/url-state';
import { EventRelativeChart } from '../components/EventRelativeChart';

interface EventsViewProps {
  events: Event[];
  metrics: MetricCatalogEntry[];
}

export const EventsView: React.FC<EventsViewProps> = ({ events, metrics }) => {
  useUrlSearch();
  const selectedMetric = getUrlParam('metric') || metrics[0]?.name || 'wti_crude_oil_price';
  const selectedEventTag = getUrlParam('tag') || '#geopolitics';
  const rawBefore = Number(getUrlParam('before'));
  const beforeMin = Number.isFinite(rawBefore) && rawBefore > 0 ? rawBefore : 10;
  const rawAfter = Number(getUrlParam('after'));
  const afterMin = Number.isFinite(rawAfter) && rawAfter > 0 ? rawAfter : 20;

  const setSelectedMetric = (val: string) => updateUrlParams({ metric: val }, { push: false });
  const setSelectedEventTag = (val: string) => updateUrlParams({ tag: val }, { push: false });
  const setBeforeMin = (val: number) =>
    updateUrlParams({ before: val === 10 || !Number.isFinite(val) ? null : val }, { push: false });
  const setAfterMin = (val: number) =>
    updateUrlParams({ after: val === 20 || !Number.isFinite(val) ? null : val }, { push: false });

  const [result, setResult] = useState<EventRelativeResult | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!getUrlParam('metric') && selectedMetric) {
      updateUrlParams({ metric: selectedMetric, tag: selectedEventTag }, { push: false });
    }
  }, [selectedMetric, selectedEventTag]);

  const runAnalysis = async () => {
    setLoading(true);
    try {
      const res = await api.eventRelative({
        metric: selectedMetric,
        eventTag: selectedEventTag,
        beforeMinutes: beforeMin,
        afterMinutes: afterMin,
        start: 'now-24h',
        end: 'now',
      });
      setResult(res.result);
    } catch {
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runAnalysis();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMetric, selectedEventTag]);

  return (
    <div style={{ flex: 1, overflow: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Event-Relative Analysis Workbench (Section 23) */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <CalendarClock size={14} color="var(--accent-emerald)" /> Event-Relative Statistical Forensics — P(Δmetric(τ) |
            event)
          </div>
          <button className="btn sm primary" onClick={() => void runAnalysis()} disabled={loading}>
            <Play size={12} /> {loading ? 'Aligning...' : 'Recompute'}
          </button>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <select value={selectedMetric} onChange={(e) => setSelectedMetric(e.target.value)}>
              {metrics.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.title ? `${m.title} (${m.name})` : m.name}
                </option>
              ))}
            </select>
            <select value={selectedEventTag} onChange={(e) => setSelectedEventTag(e.target.value)}>
              <option value="#geopolitics">anchor=#geopolitics</option>
              <option value="#media-attention">anchor=#media-attention</option>
              <option value="#inflation">anchor=#inflation</option>
              <option value="#energy">anchor=#energy</option>
              <option value="#economy">anchor=#economy</option>
            </select>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Window:</span>
            <input
              type="number"
              value={beforeMin}
              onChange={(e) => setBeforeMin(Number(e.target.value))}
              style={{ width: 64 }}
            />
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>m before /</span>
            <input
              type="number"
              value={afterMin}
              onChange={(e) => setAfterMin(Number(e.target.value))}
              style={{ width: 64 }}
            />
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>m after</span>
          </div>

          <pre className="code-block" style={{ fontSize: 11 }}>
            {`events("${selectedEventTag}") -> anchor\nmeasurements("${selectedMetric}") |> around(anchor, before = "${beforeMin}m", after = "${afterMin}m") |> summarize()`}
          </pre>

          {result && <EventRelativeChart result={result} height={240} />}
        </div>
      </div>

      {/* Normalized Event Feed (Section 49) */}
      <div className="card">
        <div className="card-header">
          <span className="card-title">Normalized Event Stream ({events.length})</span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Observed platform events + analytical detections unified under one Event schema
          </span>
        </div>
        <div className="card-body" style={{ padding: 0 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Status</th>
                <th>Title</th>
                <th>Participants</th>
                <th>Tags</th>
                <th>Prob / Sev</th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev) => (
                <tr key={ev.id}>
                  <td className="mono">{new Date(ev.start).toLocaleTimeString()}</td>
                  <td>
                    <span className={`pill ${ev.status === 'observed' ? 'ok' : ev.status === 'detected' ? 'alert' : 'cyan'}`}>
                      {ev.status}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontWeight: 500 }}>{ev.title}</div>
                    {ev.description && (
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{ev.description}</div>
                    )}
                  </td>
                  <td className="mono">{ev.participants.join(', ') || '—'}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {ev.tags.map((t) => (
                        <button key={t} className="tag-chip" onClick={() => setSelectedEventTag(t)}>
                          {t}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="mono">{(ev.probability * 100).toFixed(0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
