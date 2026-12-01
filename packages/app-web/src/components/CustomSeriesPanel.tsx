import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  ExternalLink,
  Eye,
  FolderOpen,
  Globe,
  Loader2,
  Newspaper,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  CustomCatalogEntry,
  DatasetFrequency,
  Unit,
} from '@observatory/shared';
import {
  CURATED_DBNOMICS_PROVIDERS,
  PROVIDER_CATALOG_INFO,
  getEntryWebUrl,
  type CustomAdapterKind,
  type CustomSeriesPreviewResult,
  type DiscoveredDataset,
  type DiscoveredProvider,
  type DiscoveredSeriesItem,
  type DiscoveryResult,
} from '@observatory/sources';
import { api } from '../lib/api';
import { TimeSeriesChart } from './TimeSeriesChart';

interface CustomSeriesPanelProps {
  onAddEntry: (entry: CustomCatalogEntry) => Promise<void>;
  onNotice: (message: string) => void;
}

type SourceFamily = 'dbnomics' | 'owid' | 'gdelt' | 'stocks' | 'confidence';
type ConfidenceVenue = 'manifold' | 'polymarket' | 'kalshi';

const CONFIDENCE_VENUES: ConfidenceVenue[] = ['manifold', 'polymarket', 'kalshi'];

const TOP_ADAPTER_CARDS: Array<{
  family: SourceFamily;
  defaultAdapter: CustomAdapterKind;
  label: string;
  tagline: string;
}> = [
  {
    family: 'dbnomics',
    defaultAdapter: 'dbnomics',
    label: 'DBnomics',
    tagline: 'Official macro stats (BLS, FED, WB, IMF, ECB, EIA)',
  },
  {
    family: 'owid',
    defaultAdapter: 'owid',
    label: 'Our World in Data',
    tagline: 'Open global datasets & Grapher CSV charts',
  },
  {
    family: 'gdelt',
    defaultAdapter: 'gdelt',
    label: 'GDELT 2.0',
    tagline: 'Global news coverage volume & sentiment tone',
  },
  {
    family: 'stocks',
    defaultAdapter: 'stocks',
    label: 'Stocks & ETFs',
    tagline: 'Equities, ETFs, volatility & crypto (Yahoo / Stooq)',
  },
  {
    family: 'confidence',
    defaultAdapter: 'manifold',
    label: 'Confidence Markets',
    tagline: 'Live probabilities from Manifold, Polymarket & Kalshi',
  },
];

const CATEGORIES_BY_ADAPTER: Record<CustomAdapterKind, string[]> = {
  dbnomics: ['All', 'Inflation', 'Labor', 'Rates', 'Energy', 'GDP', 'FX'],
  owid: ['All', 'Energy', 'Climate', 'Economy', 'Health', 'Technology', 'Demographics'],
  gdelt: ['All', 'Macro', 'Tech & AI', 'Energy', 'Geopolitics', 'Markets', 'Climate'],
  stocks: ['All', 'Indices & ETFs', 'Tech & AI', 'Bonds & Commodities', 'Energy & Macro', 'Financials', 'Crypto'],
  manifold: [],
  polymarket: [],
  kalshi: [],
};

function formatDateShort(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '—';
  return new Date(ms).toISOString().slice(0, 10);
}

function formatStatNum(v: number | null, unit?: Unit): string {
  if (v === null || !Number.isFinite(v)) return '—';
  if (unit === 'probability') return `${(v * 100).toFixed(1)}%`;
  const abs = Math.abs(v);
  if (abs >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(v / 1e3).toFixed(2)}k`;
  if (abs < 0.01 && abs > 0) return v.toExponential(2);
  return v.toFixed(abs < 1 ? 3 : 2);
}

function isConfidenceAdapter(a: CustomAdapterKind): a is ConfidenceVenue {
  return a === 'manifold' || a === 'polymarket' || a === 'kalshi';
}

export const CustomSeriesPanel: React.FC<CustomSeriesPanelProps> = ({ onAddEntry, onNotice }) => {
  // Adapter & form state
  const [adapter, setAdapter] = useState<CustomAdapterKind>('dbnomics');
  const [lastConfidenceVenue, setLastConfidenceVenue] = useState<ConfidenceVenue>('manifold');
  const [title, setTitle] = useState('');
  const [provider, setProvider] = useState('BLS');
  const [dataset, setDataset] = useState('');
  const [series, setSeries] = useState('');
  const [countries, setCountries] = useState('World, United States, China');
  const [unit, setUnit] = useState<Unit>('index');
  const [freq, setFreq] = useState<DatasetFrequency>('monthly');
  const [tags, setTags] = useState('#economy, #custom');

  // Discovery state
  const [discoveryMode, setDiscoveryMode] = useState<'search' | 'browse'>('search');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [discoveryLoading, setDiscoveryLoading] = useState(false);
  const [discoveryResult, setDiscoveryResult] = useState<DiscoveryResult | null>(null);

  // DBnomics browse hierarchy state
  const [dbProviders, setDbProviders] = useState<DiscoveredProvider[]>(CURATED_DBNOMICS_PROVIDERS);
  const [dbProviderFilter, setDbProviderFilter] = useState('');
  const [browseProvider, setBrowseProvider] = useState<string>('BLS');
  const [browseDatasets, setBrowseDatasets] = useState<DiscoveredDataset[]>([]);
  const [browseDatasetFilter, setBrowseDatasetFilter] = useState('');
  const [browseDataset, setBrowseDataset] = useState<string>('');
  const [browseLoading, setBrowseLoading] = useState(false);
  const [browseNotice, setBrowseNotice] = useState<string | null>(null);

  // Preview state
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewResult, setPreviewResult] = useState<CustomSeriesPreviewResult | null>(null);
  const [adding, setAdding] = useState(false);

  const activeProviderInfo = PROVIDER_CATALOG_INFO[adapter];
  const activeFamily: SourceFamily = isConfidenceAdapter(adapter) ? 'confidence' : adapter;

  const resolvedWebUrl = useMemo(
    () =>
      getEntryWebUrl({
        adapter,
        provider: adapter === 'dbnomics' ? provider : activeProviderInfo.shortName,
        dataset,
        series,
      }),
    [adapter, provider, dataset, series, activeProviderInfo.shortName],
  );

  // Load initial directory / listing whenever adapter changes
  useEffect(() => {
    let cancelled = false;
    setSelectedCategory('All');
    setSearchQuery('');
    setPreviewResult(null);

    if (adapter === 'owid') {
      setFreq('annual');
      setUnit('index');
      setDataset('');
      setSeries('');
    } else if (adapter === 'gdelt') {
      setFreq('daily');
      setUnit('articles');
      setDataset('doc-v2');
      setSeries('');
    } else if (adapter === 'stocks') {
      setFreq('daily');
      setUnit('usd');
      setDataset('equities');
      setSeries('');
      setTags('#equities, #markets');
    } else if (isConfidenceAdapter(adapter)) {
      setLastConfidenceVenue(adapter);
      setFreq('hourly');
      setUnit('probability');
      setDataset(adapter === 'kalshi' ? 'economics' : adapter === 'manifold' ? 'manifold-markets' : 'polymarket');
      setSeries('');
      setTags(`#confidence, #prediction-market, #${adapter}`);
    } else {
      setFreq('monthly');
      setUnit('index');
      setDataset('');
      setSeries('');
    }

    const loadInitial = async () => {
      if (!api.discoverSeries) return;
      setDiscoveryLoading(true);
      try {
        const res = await api.discoverSeries({ adapter, category: 'All' });
        if (!cancelled) setDiscoveryResult(res);
      } finally {
        if (!cancelled) setDiscoveryLoading(false);
      }
    };
    void loadInitial();

    return () => {
      cancelled = true;
    };
  }, [adapter]);

  // Load DBnomics providers when switching to browse mode
  useEffect(() => {
    if (adapter !== 'dbnomics' || discoveryMode !== 'browse') return;
    let cancelled = false;
    const loadProviders = async () => {
      if (!api.listDbnomicsProviders) return;
      const res = await api.listDbnomicsProviders();
      if (!cancelled && res.providers.length > 0) {
        setDbProviders(res.providers);
      }
    };
    void loadProviders();
    return () => {
      cancelled = true;
    };
  }, [adapter, discoveryMode]);

  // Load DBnomics datasets when browseProvider changes
  useEffect(() => {
    if (adapter !== 'dbnomics' || discoveryMode !== 'browse' || !browseProvider) return;
    let cancelled = false;
    const loadDatasets = async () => {
      if (!api.listDbnomicsDatasets) return;
      setBrowseLoading(true);
      setBrowseNotice(null);
      try {
        const res = await api.listDbnomicsDatasets(browseProvider, browseDatasetFilter);
        if (!cancelled) {
          setBrowseDatasets(res.datasets);
          setBrowseNotice(res.notice ?? null);
        }
      } finally {
        if (!cancelled) setBrowseLoading(false);
      }
    };
    void loadDatasets();
    return () => {
      cancelled = true;
    };
  }, [adapter, discoveryMode, browseProvider]);

  const runSearch = async (queryOverride?: string, categoryOverride?: string) => {
    if (!api.discoverSeries) return;
    const q = queryOverride !== undefined ? queryOverride : searchQuery;
    const cat = categoryOverride !== undefined ? categoryOverride : selectedCategory;
    setDiscoveryLoading(true);
    try {
      const res = await api.discoverSeries({
        adapter,
        query: q,
        category: cat,
      });
      setDiscoveryResult(res);
    } finally {
      setDiscoveryLoading(false);
    }
  };

  const handleLoadDbnomicsDatasets = async (provCode: string, filterText = '') => {
    setBrowseProvider(provCode);
    setBrowseDataset('');
    if (!api.listDbnomicsDatasets) return;
    setBrowseLoading(true);
    setBrowseNotice(null);
    try {
      const res = await api.listDbnomicsDatasets(provCode, filterText);
      setBrowseDatasets(res.datasets);
      setBrowseNotice(res.notice ?? null);
    } finally {
      setBrowseLoading(false);
    }
  };

  const handleBrowseDatasetSeries = async (provCode: string, dsCode: string, filterText = '') => {
    setBrowseProvider(provCode);
    setBrowseDataset(dsCode);
    setProvider(provCode);
    setDataset(dsCode);
    if (!api.listDbnomicsSeries) return;
    setDiscoveryLoading(true);
    try {
      const res = await api.listDbnomicsSeries(provCode, dsCode, filterText);
      setDiscoveryResult(res);
    } finally {
      setDiscoveryLoading(false);
    }
  };

  const buildDraftEntry = (overrides?: Partial<CustomCatalogEntry>): CustomCatalogEntry => {
    const entryAdapter = overrides?.adapter ?? adapter;
    const cleanTitle =
      (overrides?.title ?? title).trim() ||
      `${PROVIDER_CATALOG_INFO[entryAdapter].shortName} ${(overrides?.series ?? series) || (overrides?.dataset ?? dataset)}`;
    const id = `custom_${cleanTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 36) || 'series'}`;

    const entryCountries =
      overrides?.countries ??
      (entryAdapter === 'owid'
        ? countries
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined);

    const defaultDataset =
      entryAdapter === 'gdelt'
        ? 'doc-v2'
        : entryAdapter === 'stocks'
          ? 'equities'
          : entryAdapter === 'manifold'
            ? 'manifold-markets'
            : entryAdapter === 'polymarket'
              ? 'polymarket'
              : entryAdapter === 'kalshi'
                ? 'economics'
                : '';

    const defaultProvider =
      entryAdapter === 'dbnomics'
        ? provider.trim() || 'DBnomics'
        : PROVIDER_CATALOG_INFO[entryAdapter].shortName;

    return {
      id,
      title: cleanTitle,
      adapter: entryAdapter,
      provider: overrides?.provider ?? defaultProvider,
      dataset: (overrides?.dataset ?? dataset).trim() || defaultDataset,
      series: (overrides?.series ?? series).trim() || undefined,
      countries: entryCountries,
      unit: overrides?.unit ?? unit,
      frequency: overrides?.frequency ?? freq,
      tags:
        overrides?.tags ??
        tags
          .split(/[,\s]+/)
          .map((t) => t.trim())
          .filter(Boolean)
          .map((t) => (t.startsWith('#') ? t : `#${t}`)),
    };
  };

  const runPreview = async (entryOverride?: CustomCatalogEntry) => {
    if (!api.previewCustomEntry) return;
    const draft = entryOverride ?? buildDraftEntry();
    setPreviewLoading(true);
    try {
      const res = await api.previewCustomEntry(draft);
      setPreviewResult(res);
    } finally {
      setPreviewLoading(false);
    }
  };

  const applyDiscoveredItem = (item: DiscoveredSeriesItem, alsoPreview: boolean) => {
    if (item.adapter === 'dbnomics' && !item.series) {
      setProvider(item.provider);
      setDataset(item.dataset);
      setDiscoveryMode('browse');
      void handleBrowseDatasetSeries(item.provider, item.dataset, searchQuery);
      return;
    }

    setTitle(item.title);
    if (item.adapter === 'dbnomics') {
      setProvider(item.provider);
    }
    setDataset(item.dataset);
    setSeries(item.series ?? '');
    if (item.countries && item.countries.length > 0) {
      setCountries(item.countries.join(', '));
    }
    setUnit(item.unit);
    setFreq(item.frequency);
    setTags(item.tags.join(', '));

    if (alsoPreview) {
      const draft = buildDraftEntry({
        adapter: item.adapter,
        title: item.title,
        provider: item.provider,
        dataset: item.dataset,
        series: item.series,
        countries: item.countries,
        unit: item.unit,
        frequency: item.frequency,
        tags: item.tags,
      });
      void runPreview(draft);
    }
  };

  const handleTogglePreviewEntity = (entity: string) => {
    const current = countries
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const exists = current.some((c) => c.toLowerCase() === entity.toLowerCase());
    const next = exists
      ? current.filter((c) => c.toLowerCase() !== entity.toLowerCase())
      : [...current, entity];
    const nextList = next.length > 0 ? next : [entity];
    setCountries(nextList.join(', '));
    const draft = buildDraftEntry({ countries: nextList });
    void runPreview(draft);
  };

  const handleSubmit = async () => {
    const cleanTitle = title.trim();
    const draft = buildDraftEntry({ title: cleanTitle });
    if (!cleanTitle) {
      onNotice('Please provide a Display Title.');
      return;
    }
    if (adapter === 'dbnomics' && (!draft.dataset || !draft.series)) {
      onNotice('Please provide both a DBnomics Dataset Code and Series Code.');
      return;
    }
    if (adapter === 'owid' && !draft.dataset) {
      onNotice('Please provide an OWID Grapher Slug.');
      return;
    }
    if (adapter === 'gdelt' && !draft.series) {
      onNotice('Please provide a GDELT Search Query.');
      return;
    }
    if (adapter === 'stocks' && !draft.series) {
      onNotice('Please provide a Stock / ETF Ticker Symbol (e.g. SPY, NVDA, ^VIX).');
      return;
    }
    if (isConfidenceAdapter(adapter) && !draft.series) {
      onNotice(`Please provide a ${activeProviderInfo.name} market slug or ticker.`);
      return;
    }

    setAdding(true);
    try {
      await onAddEntry(draft);
      setTitle('');
      setSeries('');
      if (adapter === 'dbnomics' || adapter === 'owid') {
        setDataset('');
      }
      setPreviewResult(null);
    } finally {
      setAdding(false);
    }
  };

  const filteredDbProviders = useMemo(() => {
    const q = dbProviderFilter.trim().toLowerCase();
    const list = q
      ? dbProviders.filter((p) => `${p.code} ${p.name} ${p.description ?? ''}`.toLowerCase().includes(q))
      : dbProviders;
    return list.slice(0, 24);
  }, [dbProviders, dbProviderFilter]);

  const currentCountriesList = useMemo(
    () =>
      countries
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    [countries],
  );

  const headerProviders: CustomAdapterKind[] = ['dbnomics', 'owid', 'gdelt', 'stocks', 'manifold', 'polymarket', 'kalshi'];

  return (
    <div className="card" style={{ flexShrink: 0 }}>
      {/* Header with Provider Homepage Pills */}
      <div className="card-header" style={{ flexWrap: 'wrap', gap: 8 }}>
        <span className="card-title">
          <Plus size={14} color="var(--accent-emerald)" /> Add Custom Series to Catalog
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {headerProviders.map((kind) => {
            const info = PROVIDER_CATALOG_INFO[kind];
            return (
              <a
                key={kind}
                href={info.homepageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="pill"
                style={{
                  textDecoration: 'none',
                  fontSize: 10.5,
                  color: adapter === kind ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                }}
                title={`Open ${info.name} homepage`}
              >
                <Globe size={10} />
                {info.shortName}
                <ExternalLink size={9} />
              </a>
            );
          })}
        </div>
      </div>

      <div className="card-body" style={{ overflow: 'visible', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* 5 Source Family Selector Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 10 }}>
          {TOP_ADAPTER_CARDS.map((card) => {
            const isActive = activeFamily === card.family;
            const info = PROVIDER_CATALOG_INFO[card.family === 'confidence' ? lastConfidenceVenue : card.defaultAdapter];
            return (
              <div
                key={card.family}
                onClick={() => setAdapter(card.family === 'confidence' ? lastConfidenceVenue : card.defaultAdapter)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setAdapter(card.family === 'confidence' ? lastConfidenceVenue : card.defaultAdapter);
                  }
                }}
                style={{
                  padding: '10px 11px',
                  borderRadius: 8,
                  border: `1px solid ${isActive ? 'color-mix(in oklab, var(--color-accent) 55%, transparent)' : 'var(--border-subtle)'}`,
                  background: isActive ? 'color-mix(in oklab, var(--color-accent) 8%, transparent)' : 'var(--bg-elevated)',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontWeight: 600, fontSize: 12, color: isActive ? 'var(--accent-cyan)' : 'var(--text-primary)' }}>
                    {card.label}
                  </span>
                  {isActive && <span className="pill cyan" style={{ fontSize: 9, padding: '1px 5px' }}>Active</span>}
                </div>
                <div style={{ fontSize: 10.5, color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                  {card.tagline}
                </div>
                <div
                  style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 'auto', paddingTop: 2 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <a
                    href={info.homepageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: 10.5, color: 'var(--accent-cyan)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                  >
                    Homepage <ExternalLink size={9} />
                  </a>
                  <a
                    href={info.explorerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: 10.5, color: 'var(--text-secondary)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                  >
                    {info.explorerLabel} <ExternalLink size={9} />
                  </a>
                </div>
              </div>
            );
          })}
        </div>

        {/* Confidence Market Venue Switcher (Manifold / Polymarket / Kalshi) */}
        {activeFamily === 'confidence' && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-elevated)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)', marginRight: 4 }}>
                Confidence Venue:
              </span>
              {CONFIDENCE_VENUES.map((v) => {
                const vInfo = PROVIDER_CATALOG_INFO[v];
                return (
                  <button
                    key={v}
                    className={`btn sm ${adapter === v ? 'primary' : ''}`}
                    onClick={() => setAdapter(v)}
                  >
                    {vInfo.name}
                    {v === 'manifold' && (
                      <span style={{ fontSize: 9.5, opacity: 0.85, marginLeft: 3 }}>(CORS-Native)</span>
                    )}
                  </button>
                );
              })}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <a
                href={activeProviderInfo.homepageUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ fontSize: 11, color: 'var(--accent-cyan)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 3 }}
              >
                {activeProviderInfo.name} Home <ExternalLink size={10} />
              </a>
              <a
                href={activeProviderInfo.docsUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ fontSize: 11, color: 'var(--text-muted)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 3 }}
              >
                {activeProviderInfo.docsLabel} <ExternalLink size={10} />
              </a>
            </div>
          </div>
        )}

        {/* Built-in Search & Listing Discovery Panel */}
        <div
          style={{
            border: '1px solid var(--border-subtle)',
            borderRadius: 8,
            background: 'var(--bg-surface)',
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Compass size={14} color="var(--accent-cyan)" />
              <span style={{ fontWeight: 600, fontSize: 12.5 }}>
                Discover &amp; Browse {activeProviderInfo.name}
              </span>
              {discoveryResult && (
                <span className={`pill ${discoveryResult.source === 'live' ? 'ok' : 'cyan'}`} style={{ fontSize: 10 }}>
                  {discoveryResult.source === 'live'
                    ? 'Live API'
                    : discoveryResult.source === 'mixed'
                      ? 'Live + Directory'
                      : 'Built-in Directory'}
                  {discoveryResult.total !== undefined ? ` · ${discoveryResult.total.toLocaleString()} matches` : ''}
                </span>
              )}
            </div>

            {adapter === 'dbnomics' && (
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  className={`btn sm ${discoveryMode === 'search' ? 'primary' : ''}`}
                  onClick={() => setDiscoveryMode('search')}
                >
                  <Search size={11} /> Search &amp; Popular
                </button>
                <button
                  className={`btn sm ${discoveryMode === 'browse' ? 'primary' : ''}`}
                  onClick={() => setDiscoveryMode('browse')}
                >
                  <FolderOpen size={11} /> Browse Providers → Datasets
                </button>
              </div>
            )}
          </div>

          {/* Search Bar */}
          {(adapter !== 'dbnomics' || discoveryMode === 'search') && (
            <>
              <div style={{ display: 'flex', gap: 8 }}>
                <div style={{ position: 'relative', flex: 1 }}>
                  <input
                    type="text"
                    placeholder={
                      adapter === 'dbnomics'
                        ? 'Search DBnomics (e.g. CPI, unemployment, treasury yield, ECB HICP, crude oil)...'
                        : adapter === 'owid'
                          ? 'Search OWID charts (e.g. solar, CO2, GDP, life expectancy, EV, nuclear)...'
                          : adapter === 'stocks'
                            ? 'Search stocks, ETFs, or indices (e.g. SPY, NVDA, TSLA, ^VIX, gold, semiconductor)...'
                            : isConfidenceAdapter(adapter)
                              ? `Search ${activeProviderInfo.name} confidence markets (e.g. recession, Fed rate, AI, inflation, election)...`
                              : 'Search or test a GDELT topic query (e.g. semiconductor OR tariff, oil shipping)...'
                    }
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void runSearch();
                      }
                    }}
                    style={{ width: '100%', paddingRight: searchQuery ? 28 : 10 }}
                  />
                  {searchQuery && (
                    <button
                      onClick={() => {
                        setSearchQuery('');
                        void runSearch('', selectedCategory);
                      }}
                      title="Clear search"
                      style={{
                        position: 'absolute',
                        right: 6,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--text-muted)',
                        cursor: 'pointer',
                        padding: 2,
                      }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
                <button className="btn primary" onClick={() => void runSearch()} disabled={discoveryLoading}>
                  {discoveryLoading ? <Loader2 size={12} /> : <Search size={12} />}
                  Search
                </button>
              </div>

              {/* Category Filter Chips */}
              {CATEGORIES_BY_ADAPTER[adapter].length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {CATEGORIES_BY_ADAPTER[adapter].map((cat) => (
                    <button
                      key={cat}
                      className={`btn sm ${selectedCategory === cat ? 'primary' : ''}`}
                      onClick={() => {
                        setSelectedCategory(cat);
                        void runSearch(searchQuery, cat);
                      }}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          {/* DBnomics Hierarchical Browser: Provider -> Dataset -> Series */}
          {adapter === 'dbnomics' && discoveryMode === 'browse' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8 }}>
                  <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)' }}>
                    1. Select Provider ({dbProviders.length} available)
                  </span>
                  <input
                    type="text"
                    placeholder="Filter providers (e.g. BLS, FED, ECB, IMF)..."
                    value={dbProviderFilter}
                    onChange={(e) => setDbProviderFilter(e.target.value)}
                    style={{ width: 240, fontSize: 11.5, padding: '3px 8px' }}
                  />
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, maxHeight: 82, overflowY: 'auto' }}>
                  {filteredDbProviders.map((p) => (
                    <button
                      key={p.code}
                      className={`btn sm ${browseProvider === p.code ? 'primary' : ''}`}
                      onClick={() => void handleLoadDbnomicsDatasets(p.code, '')}
                      title={`${p.name}${p.description ? ` — ${p.description}` : ''}`}
                    >
                      <span className="mono" style={{ fontWeight: 600 }}>{p.code}</span>
                      <span style={{ fontSize: 10.5, opacity: 0.8, maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8 }}>
                  <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)' }}>
                    2. Datasets in <span className="mono">{browseProvider}</span> ({browseDatasets.length})
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="text"
                      placeholder={`Filter ${browseProvider} datasets...`}
                      value={browseDatasetFilter}
                      onChange={(e) => setBrowseDatasetFilter(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleLoadDbnomicsDatasets(browseProvider, browseDatasetFilter);
                        }
                      }}
                      style={{ width: 200, fontSize: 11.5, padding: '3px 8px' }}
                    />
                    <button
                      className="btn sm"
                      onClick={() => void handleLoadDbnomicsDatasets(browseProvider, browseDatasetFilter)}
                      disabled={browseLoading}
                    >
                      Filter
                    </button>
                  </div>
                </div>

                {browseNotice && (
                  <div style={{ fontSize: 11, color: 'var(--accent-amber)', marginBottom: 4 }}>{browseNotice}</div>
                )}

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                    gap: 6,
                    maxHeight: 132,
                    overflowY: 'auto',
                  }}
                >
                  {browseLoading ? (
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', padding: 6 }}>Loading datasets...</div>
                  ) : browseDatasets.length === 0 ? (
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', padding: 6 }}>
                      No datasets found for {browseProvider}.
                    </div>
                  ) : (
                    browseDatasets.map((ds) => (
                      <button
                        key={`${ds.provider}/${ds.code}`}
                        className={`btn sm ${browseDataset === ds.code ? 'primary' : ''}`}
                        style={{ justifyContent: 'space-between', textAlign: 'left', padding: '5px 8px' }}
                        onClick={() => void handleBrowseDatasetSeries(ds.provider, ds.code)}
                        title={ds.name}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          <strong className="mono">{ds.code}</strong> · {ds.name}
                        </span>
                        {ds.nbSeries !== undefined && (
                          <span className="mono" style={{ fontSize: 10, opacity: 0.7, flexShrink: 0 }}>
                            {ds.nbSeries.toLocaleString()}
                          </span>
                        )}
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {discoveryResult?.notice && (
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{discoveryResult.notice}</div>
          )}

          {/* Discovered Series Listing */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              maxHeight: 240,
              overflowY: 'auto',
              paddingRight: 2,
            }}
          >
            {discoveryLoading ? (
              <div style={{ padding: 14, fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Loader2 size={14} /> Searching {activeProviderInfo.name}...
              </div>
            ) : !discoveryResult || discoveryResult.items.length === 0 ? (
              <div style={{ padding: 12, fontSize: 12, color: 'var(--text-muted)' }}>
                No matching series listed. Try a different search term or enter codes manually below.
              </div>
            ) : (
              discoveryResult.items.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    padding: '7px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-elevated)',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-primary)' }}>
                        {item.title}
                      </span>
                      <span className="pill" style={{ fontSize: 9.5, padding: '1px 6px' }}>
                        {item.category}
                      </span>
                      <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                        {item.adapter === 'dbnomics'
                          ? `${item.provider}/${item.dataset}${item.series ? `/${item.series}` : ''}`
                          : item.adapter === 'owid'
                            ? item.dataset
                            : item.adapter === 'gdelt'
                              ? `${item.unit === 'tone' ? 'tone' : 'vol'}: ${item.series ?? ''}`
                              : item.series ?? item.dataset}
                      </span>
                    </div>
                    {item.description && (
                      <div
                        style={{
                          fontSize: 11,
                          color: 'var(--text-secondary)',
                          marginTop: 2,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.description}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                    <a
                      href={item.webUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn sm"
                      title={`View on ${activeProviderInfo.name}`}
                      style={{ textDecoration: 'none', padding: '4px 6px' }}
                    >
                      <ExternalLink size={11} />
                    </a>
                    <button
                      className="btn sm"
                      onClick={() => applyDiscoveredItem(item, false)}
                      title="Fill form with this series"
                    >
                      {item.adapter === 'dbnomics' && !item.series ? 'Browse' : 'Use'}
                    </button>
                    {!(item.adapter === 'dbnomics' && !item.series) && (
                      <button
                        className="btn sm primary"
                        onClick={() => applyDiscoveredItem(item, true)}
                        title="Fill form and load live preview"
                      >
                        <Eye size={11} /> Preview
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* GDELT Live Article Hits during search */}
          {adapter === 'gdelt' && discoveryResult?.sampleArticles && discoveryResult.sampleArticles.length > 0 && (
            <div
              style={{
                borderTop: '1px solid var(--border-subtle)',
                paddingTop: 8,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                <Newspaper size={11} /> Recent Matching GDELT Headlines (7d)
              </div>
              {discoveryResult.sampleArticles.slice(0, 4).map((art, idx) => (
                <a
                  key={`${art.url}-${idx}`}
                  href={art.url || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    fontSize: 11,
                    color: 'var(--text-secondary)',
                    textDecoration: 'none',
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {art.title}
                  </span>
                  <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', flexShrink: 0 }}>
                    {art.domain}
                  </span>
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Series Configuration Form */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
          <div>
            <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
              Display Title
            </label>
            <input
              type="text"
              placeholder={
                adapter === 'dbnomics'
                  ? 'e.g. Euro Area HICP Inflation'
                  : adapter === 'owid'
                    ? 'e.g. Solar Energy Generation'
                    : adapter === 'stocks'
                      ? 'e.g. NVIDIA Corp. (NVDA)'
                      : isConfidenceAdapter(adapter)
                        ? 'e.g. US Recession Implied Probability'
                        : 'e.g. AI Chip Supply Attention'
              }
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              style={{ width: '100%' }}
            />
          </div>

          {adapter === 'dbnomics' ? (
            <div>
              <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                DBnomics Provider Code
              </label>
              <input
                type="text"
                placeholder="e.g. BLS, FED, WB, IMF, ECB, EIA"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                style={{ width: '100%' }}
              />
            </div>
          ) : (
            <div>
              <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                Unit / Mode
              </label>
              <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)} style={{ width: '100%' }}>
                {adapter === 'gdelt' ? (
                  <>
                    <option value="articles">articles (coverage volume)</option>
                    <option value="tone">tone (media sentiment)</option>
                  </>
                ) : isConfidenceAdapter(adapter) ? (
                  <option value="probability">probability (0–100%)</option>
                ) : adapter === 'stocks' ? (
                  <>
                    <option value="usd">usd (price)</option>
                    <option value="index">index (points)</option>
                  </>
                ) : (
                  <>
                    <option value="index">index</option>
                    <option value="percent">percent</option>
                    <option value="usd">usd</option>
                    <option value="count">count</option>
                    <option value="tonnes">tonnes</option>
                  </>
                )}
              </select>
            </div>
          )}

          <div>
            <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
              {adapter === 'dbnomics'
                ? 'Dataset Code'
                : adapter === 'owid'
                  ? 'OWID Grapher Slug'
                  : adapter === 'stocks'
                    ? 'Ticker Symbol'
                    : adapter === 'kalshi'
                      ? 'Kalshi Market Ticker'
                      : adapter === 'polymarket'
                        ? 'Polymarket Event Slug or Token ID'
                        : adapter === 'manifold'
                          ? 'Manifold Market Slug or ID'
                          : 'GDELT Search Query'}
            </label>
            {adapter === 'dbnomics' || adapter === 'owid' ? (
              <input
                type="text"
                placeholder={adapter === 'dbnomics' ? 'e.g. H15 or WDI' : 'e.g. solar-energy-consumption'}
                value={dataset}
                onChange={(e) => setDataset(e.target.value)}
                style={{ width: '100%' }}
              />
            ) : (
              <input
                type="text"
                placeholder={
                  adapter === 'stocks'
                    ? 'e.g. SPY, NVDA, ^VIX, BTC-USD'
                    : adapter === 'kalshi'
                      ? 'e.g. KXRECESSION-27'
                      : adapter === 'polymarket'
                        ? 'e.g. us-recession-in-2026'
                        : adapter === 'manifold'
                          ? 'e.g. will-we-get-agi-before-2030'
                          : 'e.g. semiconductor OR foundry'
                }
                value={series}
                onChange={(e) => setSeries(e.target.value)}
                style={{ width: '100%' }}
              />
            )}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
          {adapter === 'dbnomics' ? (
            <div>
              <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                Series Code
              </label>
              <input
                type="text"
                placeholder="e.g. H15.RIFLGFCY10_N.M"
                value={series}
                onChange={(e) => setSeries(e.target.value)}
                style={{ width: '100%' }}
              />
            </div>
          ) : adapter === 'owid' ? (
            <div>
              <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                Countries (comma-separated)
              </label>
              <input
                type="text"
                value={countries}
                onChange={(e) => setCountries(e.target.value)}
                style={{ width: '100%' }}
              />
            </div>
          ) : (
            <div>
              <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                Frequency
              </label>
              <select value={freq} onChange={(e) => setFreq(e.target.value as DatasetFrequency)} style={{ width: '100%' }}>
                <option value="hourly">hourly</option>
                <option value="daily">daily</option>
                <option value="weekly">weekly</option>
                <option value="monthly">monthly</option>
              </select>
            </div>
          )}

          <div>
            <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
              Semantic #Tags
            </label>
            <input
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              style={{ width: '100%' }}
            />
          </div>

          {adapter === 'dbnomics' || adapter === 'owid' ? (
            <div style={{ display: 'grid', gridTemplateColumns: adapter === 'dbnomics' ? '1fr 1fr' : '1fr', gap: 8 }}>
              <div>
                <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                  Frequency
                </label>
                <select value={freq} onChange={(e) => setFreq(e.target.value as DatasetFrequency)} style={{ width: '100%' }}>
                  <option value="daily">daily</option>
                  <option value="monthly">monthly</option>
                  <option value="quarterly">quarterly</option>
                  <option value="annual">annual</option>
                </select>
              </div>
              {adapter === 'dbnomics' && (
                <div>
                  <label style={{ fontSize: 11, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>
                    Unit
                  </label>
                  <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)} style={{ width: '100%' }}>
                    <option value="index">index</option>
                    <option value="percent">percent</option>
                    <option value="usd">usd</option>
                    <option value="count">count</option>
                    <option value="tonnes">tonnes</option>
                  </select>
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <a
                href={resolvedWebUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn"
                style={{ width: '100%', justifyContent: 'center', textDecoration: 'none' }}
              >
                <ExternalLink size={12} /> Open on {activeProviderInfo.shortName}
              </a>
            </div>
          )}
        </div>

        {/* Action Bar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <a
            href={resolvedWebUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              fontSize: 11.5,
              color: 'var(--accent-cyan)',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <ExternalLink size={12} /> Open current target on {activeProviderInfo.name}
          </a>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              className="btn"
              onClick={() => void runPreview()}
              disabled={previewLoading}
              title="Fetch live observations and inspect chart before adding"
            >
              {previewLoading ? <Loader2 size={13} /> : <Eye size={13} />}
              {previewLoading ? 'Loading Preview...' : 'Preview Series'}
            </button>
            <button className="btn primary" onClick={() => void handleSubmit()} disabled={adding}>
              <Plus size={13} /> {adding ? 'Adding...' : 'Add Series to Catalog'}
            </button>
          </div>
        </div>

        {/* Live Series Preview Panel */}
        {previewResult && (
          <div
            style={{
              border: `1px solid ${
                previewResult.isLive
                  ? 'color-mix(in oklab, var(--color-emerald) 35%, transparent)'
                  : 'color-mix(in oklab, var(--color-rose) 40%, transparent)'
              }`,
              borderRadius: 8,
              background: 'var(--bg-surface)',
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className={`pill ${previewResult.isLive ? 'ok' : 'alert'}`}>
                  {previewResult.isLive ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}
                  {previewResult.isLive ? 'Live Series Preview' : 'Preview Unavailable'}
                </span>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                  {previewResult.entry.title}
                </span>
                {previewResult.officialTitle && previewResult.officialTitle !== title && (
                  <button
                    className="btn sm"
                    onClick={() => setTitle(previewResult.officialTitle!)}
                    title={`Use official title: ${previewResult.officialTitle}`}
                  >
                    <Sparkles size={11} /> Use official title
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <a
                  href={previewResult.webUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn sm"
                  style={{ textDecoration: 'none' }}
                >
                  Provider Page <ExternalLink size={10} />
                </a>
                <a
                  href={previewResult.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn sm"
                  style={{ textDecoration: 'none' }}
                >
                  Raw Data <ExternalLink size={10} />
                </a>
                <button
                  className="btn sm"
                  onClick={() => setPreviewResult(null)}
                  title="Close preview"
                  style={{ padding: '4px 6px' }}
                >
                  <X size={11} />
                </button>
              </div>
            </div>

            {previewResult.error && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: 6,
                  background: 'color-mix(in oklab, var(--color-rose) 10%, transparent)',
                  border: '1px solid color-mix(in oklab, var(--color-rose) 30%, transparent)',
                  color: 'var(--accent-rose)',
                  fontSize: 12,
                }}
              >
                {previewResult.error}
              </div>
            )}

            {previewResult.notice && (
              <div style={{ fontSize: 11.5, color: 'var(--accent-amber)' }}>{previewResult.notice}</div>
            )}

            {previewResult.isLive && previewResult.frame.series.length > 0 && (
              <>
                <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
                  <div className="stat-box">
                    <div className="stat-label">Observations</div>
                    <div className="stat-val" style={{ fontSize: 14 }}>
                      {previewResult.stats.sampleCount.toLocaleString()}
                      <span style={{ fontSize: 10.5, color: 'var(--text-muted)', fontWeight: 400, marginLeft: 5 }}>
                        ({previewResult.stats.seriesCount} series)
                      </span>
                    </div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-label">Time Span</div>
                    <div className="stat-val mono" style={{ fontSize: 12 }}>
                      {formatDateShort(previewResult.stats.startTs)} → {formatDateShort(previewResult.stats.endTs)}
                    </div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-label">Latest Value</div>
                    <div className="stat-val mono" style={{ fontSize: 14 }}>
                      {formatStatNum(previewResult.stats.latestValue, previewResult.entry.unit)}
                    </div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-label">Min / Max</div>
                    <div className="stat-val mono" style={{ fontSize: 12 }}>
                      {formatStatNum(previewResult.stats.minValue, previewResult.entry.unit)} / {formatStatNum(previewResult.stats.maxValue, previewResult.entry.unit)}
                    </div>
                  </div>
                </div>

                <TimeSeriesChart
                  series={previewResult.frame.series}
                  height={200}
                  yLabel={previewResult.entry.unit}
                  showBaseline={false}
                  showAnomalies={false}
                  showEvents={false}
                />

                {/* OWID Detected Countries Chips */}
                {previewResult.availableEntities && previewResult.availableEntities.length > 0 && (
                  <div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginBottom: 5 }}>
                      Detected Entities in CSV ({previewResult.availableEntities.length} total — click to toggle in preview):
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, maxHeight: 72, overflowY: 'auto' }}>
                      {previewResult.availableEntities.slice(0, 32).map((ent) => {
                        const active = currentCountriesList.includes(ent.toLowerCase());
                        return (
                          <button
                            key={ent}
                            className={`btn sm ${active ? 'primary' : ''}`}
                            onClick={() => handleTogglePreviewEntity(ent)}
                            style={{ fontSize: 10.5, padding: '2px 7px' }}
                          >
                            {active ? '✓ ' : '+ '}
                            {ent}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* GDELT Recent Matching Headlines */}
                {previewResult.sampleArticles && previewResult.sampleArticles.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Newspaper size={11} /> Sample Matching Articles (7d)
                    </div>
                    {previewResult.sampleArticles.map((art, idx) => (
                      <a
                        key={`${art.url}-${idx}`}
                        href={art.url || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          fontSize: 11,
                          color: 'var(--text-secondary)',
                          textDecoration: 'none',
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {art.title}
                        </span>
                        <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', flexShrink: 0 }}>
                          {art.domain}
                        </span>
                      </a>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 2 }}>
                  <button className="btn emerald" onClick={() => void handleSubmit()} disabled={adding}>
                    <Plus size={13} /> Add Previewed Series to Catalog
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
