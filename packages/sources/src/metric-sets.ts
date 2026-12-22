import type {
  CatalogConfigState,
  CatalogDataset,
  CustomCatalogEntry,
  MetricSetConfigValues,
  MetricSetDefinition,
  SeriesMemberSpec,
} from '@observatory/shared';

const UPDATED_AT = '2026-11-29T00:00:00Z';

function slugify(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

function asStringArray(val: unknown, fallback: string[]): string[] {
  if (Array.isArray(val)) {
    const cleaned = val.map((v) => String(v).trim()).filter(Boolean);
    return cleaned.length > 0 ? cleaned : fallback;
  }
  if (typeof val === 'string' && val.trim()) {
    const cleaned = val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return cleaned.length > 0 ? cleaned : fallback;
  }
  return fallback;
}

const COUNTRY_NAME_MAP: Record<string, string> = {
  USA: 'United States',
  CHN: 'China',
  DEU: 'Germany',
  JPN: 'Japan',
  GBR: 'United Kingdom',
  IND: 'India',
  FRA: 'France',
  BRA: 'Brazil',
  CAN: 'Canada',
  AUS: 'Australia',
};

const ALL_WB_COUNTRIES = [
  { value: 'USA', label: 'United States (USA)' },
  { value: 'CHN', label: 'China (CHN)' },
  { value: 'DEU', label: 'Germany (DEU)' },
  { value: 'JPN', label: 'Japan (JPN)' },
  { value: 'GBR', label: 'United Kingdom (GBR)' },
  { value: 'IND', label: 'India (IND)' },
  { value: 'FRA', label: 'France (FRA)' },
  { value: 'BRA', label: 'Brazil (BRA)' },
  { value: 'CAN', label: 'Canada (CAN)' },
  { value: 'AUS', label: 'Australia (AUS)' },
];

const ALL_OWID_COUNTRIES = [
  { value: 'World', label: 'World' },
  { value: 'United States', label: 'United States' },
  { value: 'China', label: 'China' },
  { value: 'Germany', label: 'Germany' },
  { value: 'India', label: 'India' },
  { value: 'United Kingdom', label: 'United Kingdom' },
  { value: 'Japan', label: 'Japan' },
  { value: 'Brazil', label: 'Brazil' },
  { value: 'France', label: 'France' },
];

function buildUsMacroDatasets(cfg: MetricSetConfigValues): CatalogDataset[] {
  const selected = new Set(
    asStringArray(cfg.indicators, [
      'us_cpi_all_items',
      'us_cpi_core',
      'us_unemployment_rate',
      'us_labor_participation',
      'us_fed_funds_rate',
      'us_treasury_yield_curve',
      'us_industrial_production',
    ]),
  );

  const all: CatalogDataset[] = [
    {
      id: 'us_cpi_all_items',
      setId: 'us-macro',
      setName: 'US Macroeconomic Indicators',
      provider: 'BLS',
      adapter: 'dbnomics',
      dataset: 'cu',
      series: 'CUSR0000SA0',
      title: 'US Consumer Price Index (CPI-U, Seasonally Adjusted)',
      description: 'Bureau of Labor Statistics headline CPI-U index via DBnomics.',
      tags: ['#economy', '#inflation', '#us', '#monthly', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'index',
      metricType: 'gauge',
      frequency: 'monthly',
      geography: 'USA',
      timeSemantics: 'observation-period',
      sourceUrl: 'https://api.db.nomics.world/v22/series/BLS/cu/CUSR0000SA0?observations=1&format=json',
      snapshotUrl: '/snapshots/us_cpi_all_items.json',
      updatedAt: UPDATED_AT,
      worldIds: ['us-economic-pulse'],
    },
    {
      id: 'us_cpi_core',
      setId: 'us-macro',
      setName: 'US Macroeconomic Indicators',
      provider: 'BLS',
      adapter: 'dbnomics',
      dataset: 'cu',
      series: 'CUSR0000SA0L1E',
      title: 'US Core CPI (All Items Less Food & Energy)',
      description: 'BLS seasonally adjusted core consumer price index excluding volatile food and energy.',
      tags: ['#economy', '#inflation', '#us', '#monthly', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'index',
      metricType: 'gauge',
      frequency: 'monthly',
      geography: 'USA',
      timeSemantics: 'observation-period',
      sourceUrl: 'https://api.db.nomics.world/v22/series/BLS/cu/CUSR0000SA0L1E?observations=1&format=json',
      updatedAt: UPDATED_AT,
      worldIds: ['us-economic-pulse'],
    },
    {
      id: 'us_unemployment_rate',
      setId: 'us-macro',
      setName: 'US Macroeconomic Indicators',
      provider: 'BLS',
      adapter: 'dbnomics',
      dataset: 'ln',
      series: 'LNS14000000',
      title: 'US Unemployment Rate (U-3)',
      description: 'Civilian unemployment rate (16 years and over, seasonally adjusted) via DBnomics.',
      tags: ['#economy', '#unemployment', '#labor', '#us', '#monthly', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'percent',
      metricType: 'gauge',
      frequency: 'monthly',
      geography: 'USA',
      timeSemantics: 'vintage-time',
      sourceUrl: 'https://api.db.nomics.world/v22/series/BLS/ln/LNS14000000?observations=1&format=json',
      snapshotUrl: '/snapshots/us_unemployment_rate.json',
      updatedAt: UPDATED_AT,
      worldIds: ['us-economic-pulse'],
    },
    {
      id: 'us_labor_participation',
      setId: 'us-macro',
      setName: 'US Macroeconomic Indicators',
      provider: 'BLS',
      adapter: 'dbnomics',
      dataset: 'ln',
      series: 'LNS11300000',
      title: 'US Labor Force Participation Rate',
      description: 'Civilian labor force participation rate (16+, seasonally adjusted) via BLS / DBnomics.',
      tags: ['#economy', '#labor', '#us', '#monthly', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'percent',
      metricType: 'gauge',
      frequency: 'monthly',
      geography: 'USA',
      timeSemantics: 'vintage-time',
      sourceUrl: 'https://api.db.nomics.world/v22/series/BLS/ln/LNS11300000?observations=1&format=json',
      updatedAt: UPDATED_AT,
      worldIds: ['us-economic-pulse'],
    },
    {
      id: 'us_fed_funds_rate',
      setId: 'us-macro',
      setName: 'US Macroeconomic Indicators',
      provider: 'FED',
      adapter: 'dbnomics',
      dataset: 'H15',
      series: 'RIFSPFF_N.M',
      title: 'US Effective Federal Funds Rate',
      description: 'Federal Reserve H.15 monthly effective federal funds rate via DBnomics.',
      tags: ['#economy', '#rates', '#monetary', '#us', '#monthly', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'percent',
      metricType: 'gauge',
      frequency: 'monthly',
      geography: 'USA',
      timeSemantics: 'observation-period',
      sourceUrl: 'https://api.db.nomics.world/v22/series/FED/H15/RIFSPFF_N.M?observations=1&format=json',
      snapshotUrl: '/snapshots/us_fed_funds_rate.json',
      updatedAt: UPDATED_AT,
      worldIds: ['us-economic-pulse'],
    },
    {
      id: 'us_treasury_yield_curve',
      setId: 'us-macro',
      setName: 'US Macroeconomic Indicators',
      provider: 'FED',
      adapter: 'dbnomics',
      dataset: 'H15',
      series: 'RIFLGFCY10_N.M',
      seriesMembers: [
        { code: 'RIFSPFF_N.M', label: 'Fed Funds', provider: 'FED', dataset: 'H15', geography: 'USA' },
        { code: 'RIFLGFCY02_N.M', label: '2Y Treasury', provider: 'FED', dataset: 'H15', geography: 'USA' },
        { code: 'RIFLGFCY10_N.M', label: '10Y Treasury', provider: 'FED', dataset: 'H15', geography: 'USA' },
      ],
      title: 'US Treasury Yield Curve (Fed Funds, 2Y, 10Y)',
      description: 'Multi-series comparison of Federal Funds, 2-Year, and 10-Year US Treasury constant maturity yields.',
      tags: ['#economy', '#rates', '#monetary', '#us', '#monthly', '#measurement'],
      dimensions: ['maturity', 'country', 'provider'],
      unit: 'percent',
      metricType: 'gauge',
      frequency: 'monthly',
      geography: 'USA',
      timeSemantics: 'observation-period',
      sourceUrl: 'https://api.db.nomics.world/v22/series/FED/H15/RIFLGFCY10_N.M?observations=1&format=json',
      snapshotUrl: '/snapshots/us_treasury_yield_curve.json',
      updatedAt: UPDATED_AT,
      worldIds: ['us-economic-pulse'],
    },
    {
      id: 'us_industrial_production',
      setId: 'us-macro',
      setName: 'US Macroeconomic Indicators',
      provider: 'FED',
      adapter: 'dbnomics',
      dataset: 'G17',
      series: 'G17.IP_MAJOR_INDUSTRY_GROUPS.B50001.S',
      title: 'US Industrial Production Index',
      description: 'Federal Reserve G.17 total industrial production index (seasonally adjusted).',
      tags: ['#economy', '#us', '#monthly', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'index',
      metricType: 'gauge',
      frequency: 'monthly',
      geography: 'USA',
      timeSemantics: 'vintage-time',
      sourceUrl: 'https://api.db.nomics.world/v22/series/FED/G17/G17.IP_MAJOR_INDUSTRY_GROUPS.B50001.S?observations=1&format=json',
      updatedAt: UPDATED_AT,
      worldIds: ['us-economic-pulse'],
    },
  ];

  return all.filter((d) => selected.has(d.id));
}

function buildGlobalMacroDatasets(cfg: MetricSetConfigValues): CatalogDataset[] {
  const countries = asStringArray(cfg.countries, ['USA', 'CHN', 'DEU', 'JPN', 'GBR']);
  const gdpMembers: SeriesMemberSpec[] = countries.map((code) => ({
    code: `A-NY.GDP.MKTP.KD.ZG-${code}`,
    label: COUNTRY_NAME_MAP[code] || code,
    provider: 'WB',
    dataset: 'WDI',
    geography: code,
  }));
  const cpiMembers: SeriesMemberSpec[] = countries.map((code) => ({
    code: `A-FP.CPI.TOTL.ZG-${code}`,
    label: COUNTRY_NAME_MAP[code] || code,
    provider: 'WB',
    dataset: 'WDI',
    geography: code,
  }));
  const unempMembers: SeriesMemberSpec[] = countries.map((code) => ({
    code: `A-SL.UEM.TOTL.ZS-${code}`,
    label: COUNTRY_NAME_MAP[code] || code,
    provider: 'WB',
    dataset: 'WDI',
    geography: code,
  }));

  return [
    {
      id: 'wb_gdp_growth_multi',
      setId: 'global-macro',
      setName: 'Global Country Macro (World Bank)',
      provider: 'WB',
      adapter: 'dbnomics',
      dataset: 'WDI',
      series: gdpMembers[0]?.code ?? 'A-NY.GDP.MKTP.KD.ZG-USA',
      seriesMembers: gdpMembers,
      countries,
      title: `World Bank: Real GDP Growth (${countries.join(', ')})`,
      description: `Multi-country annual real GDP growth comparison across ${countries.join(', ')} via World Bank WDI.`,
      tags: ['#economy', '#gdp', '#global', '#annual', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'percent',
      metricType: 'gauge',
      frequency: 'annual',
      geography: 'GLOBAL',
      timeSemantics: 'observation-period',
      sourceUrl: `https://api.db.nomics.world/v22/series/WB/WDI/${gdpMembers[0]?.code ?? 'A-NY.GDP.MKTP.KD.ZG-USA'}?observations=1&format=json`,
      updatedAt: UPDATED_AT,
      worldIds: ['global-country-observatory', 'us-economic-pulse'],
    },
    {
      id: 'wb_inflation_multi',
      setId: 'global-macro',
      setName: 'Global Country Macro (World Bank)',
      provider: 'WB',
      adapter: 'dbnomics',
      dataset: 'WDI',
      series: cpiMembers[0]?.code ?? 'A-FP.CPI.TOTL.ZG-USA',
      seriesMembers: cpiMembers,
      countries,
      title: `World Bank: Consumer Inflation (${countries.join(', ')})`,
      description: `Multi-country annual CPI inflation rate (%) across ${countries.join(', ')} via World Bank WDI.`,
      tags: ['#economy', '#inflation', '#global', '#annual', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'percent',
      metricType: 'gauge',
      frequency: 'annual',
      geography: 'GLOBAL',
      timeSemantics: 'observation-period',
      sourceUrl: `https://api.db.nomics.world/v22/series/WB/WDI/${cpiMembers[0]?.code ?? 'A-FP.CPI.TOTL.ZG-USA'}?observations=1&format=json`,
      updatedAt: UPDATED_AT,
      worldIds: ['global-country-observatory'],
    },
    {
      id: 'wb_unemployment_multi',
      setId: 'global-macro',
      setName: 'Global Country Macro (World Bank)',
      provider: 'WB',
      adapter: 'dbnomics',
      dataset: 'WDI',
      series: unempMembers[0]?.code ?? 'A-SL.UEM.TOTL.ZS-USA',
      seriesMembers: unempMembers,
      countries,
      title: `World Bank: Unemployment Rate (${countries.join(', ')})`,
      description: `Multi-country ILO-modeled unemployment rate (%) across ${countries.join(', ')} via World Bank WDI.`,
      tags: ['#economy', '#unemployment', '#global', '#annual', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'percent',
      metricType: 'gauge',
      frequency: 'annual',
      geography: 'GLOBAL',
      timeSemantics: 'observation-period',
      sourceUrl: `https://api.db.nomics.world/v22/series/WB/WDI/${unempMembers[0]?.code ?? 'A-SL.UEM.TOTL.ZS-USA'}?observations=1&format=json`,
      updatedAt: UPDATED_AT,
      worldIds: ['global-country-observatory'],
    },
    {
      id: 'wb_us_gdp_growth',
      setId: 'global-macro',
      setName: 'Global Country Macro (World Bank)',
      provider: 'WB',
      adapter: 'dbnomics',
      dataset: 'WDI',
      series: 'A-NY.GDP.MKTP.KD.ZG-USA',
      title: 'World Bank: US Real GDP Growth (Annual %)',
      description: 'Annual percentage growth rate of US GDP at market prices based on constant local currency.',
      tags: ['#economy', '#gdp', '#us', '#global', '#annual', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'percent',
      metricType: 'gauge',
      frequency: 'annual',
      geography: 'USA',
      timeSemantics: 'observation-period',
      sourceUrl: 'https://api.db.nomics.world/v22/series/WB/WDI/A-NY.GDP.MKTP.KD.ZG-USA?observations=1&format=json',
      snapshotUrl: '/snapshots/wb_us_gdp_growth.json',
      updatedAt: UPDATED_AT,
      worldIds: ['global-country-observatory', 'us-economic-pulse'],
    },
  ];
}

function buildEnergyDatasets(cfg: MetricSetConfigValues): CatalogDataset[] {
  const selected = new Set(
    asStringArray(cfg.commodities, [
      'wti_crude_oil_price',
      'brent_crude_oil_price',
      'crude_oil_benchmarks',
      'us_natural_gas_henry_hub',
      'us_retail_gasoline',
    ]),
  );

  const all: CatalogDataset[] = [
    {
      id: 'wti_crude_oil_price',
      setId: 'energy-commodities',
      setName: 'Energy & Commodity Benchmarks',
      provider: 'EIA',
      adapter: 'dbnomics',
      dataset: 'PET',
      series: 'RWTC.M',
      title: 'WTI Crude Oil Spot Price (USD/Barrel)',
      description: 'Cushing, OK WTI spot price FOB via DBnomics / EIA.',
      tags: ['#energy', '#oil', '#economy', '#us', '#monthly', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'usd',
      metricType: 'gauge',
      frequency: 'monthly',
      geography: 'USA',
      timeSemantics: 'observation-period',
      sourceUrl: 'https://api.db.nomics.world/v22/series/EIA/PET/RWTC.M?observations=1&format=json',
      snapshotUrl: '/snapshots/wti_crude_oil_price.json',
      updatedAt: UPDATED_AT,
      worldIds: ['us-economic-pulse', 'global-country-observatory'],
    },
    {
      id: 'brent_crude_oil_price',
      setId: 'energy-commodities',
      setName: 'Energy & Commodity Benchmarks',
      provider: 'EIA',
      adapter: 'dbnomics',
      dataset: 'PET',
      series: 'RBRTE.M',
      title: 'Brent Crude Oil Spot Price (USD/Barrel)',
      description: 'Europe Brent spot price FOB via DBnomics / EIA.',
      tags: ['#energy', '#oil', '#economy', '#global', '#monthly', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'usd',
      metricType: 'gauge',
      frequency: 'monthly',
      geography: 'GLOBAL',
      timeSemantics: 'observation-period',
      sourceUrl: 'https://api.db.nomics.world/v22/series/EIA/PET/RBRTE.M?observations=1&format=json',
      updatedAt: UPDATED_AT,
      worldIds: ['global-country-observatory', 'us-economic-pulse'],
    },
    {
      id: 'crude_oil_benchmarks',
      setId: 'energy-commodities',
      setName: 'Energy & Commodity Benchmarks',
      provider: 'EIA',
      adapter: 'dbnomics',
      dataset: 'PET',
      series: 'RWTC.M',
      seriesMembers: [
        { code: 'RWTC.M', label: 'WTI Cushing', provider: 'EIA', dataset: 'PET', geography: 'USA' },
        { code: 'RBRTE.M', label: 'Europe Brent', provider: 'EIA', dataset: 'PET', geography: 'GLOBAL' },
      ],
      title: 'Crude Oil Benchmarks (WTI vs Brent)',
      description: 'Multi-series comparison of WTI Cushing and Europe Brent spot crude prices (USD/bbl).',
      tags: ['#energy', '#oil', '#economy', '#global', '#monthly', '#measurement'],
      dimensions: ['benchmark', 'provider'],
      unit: 'usd',
      metricType: 'gauge',
      frequency: 'monthly',
      geography: 'GLOBAL',
      timeSemantics: 'observation-period',
      sourceUrl: 'https://api.db.nomics.world/v22/series/EIA/PET/RWTC.M?observations=1&format=json',
      updatedAt: UPDATED_AT,
      worldIds: ['us-economic-pulse', 'global-country-observatory'],
    },
    {
      id: 'us_natural_gas_henry_hub',
      setId: 'energy-commodities',
      setName: 'Energy & Commodity Benchmarks',
      provider: 'EIA',
      adapter: 'dbnomics',
      dataset: 'NG',
      series: 'RNGWHHD.M',
      title: 'Henry Hub Natural Gas Spot Price (USD/MMBtu)',
      description: 'Monthly Henry Hub natural gas benchmark spot price via EIA / DBnomics.',
      tags: ['#energy', '#economy', '#us', '#monthly', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'usd',
      metricType: 'gauge',
      frequency: 'monthly',
      geography: 'USA',
      timeSemantics: 'observation-period',
      sourceUrl: 'https://api.db.nomics.world/v22/series/EIA/NG/RNGWHHD.M?observations=1&format=json',
      updatedAt: UPDATED_AT,
      worldIds: ['us-economic-pulse'],
    },
    {
      id: 'us_retail_gasoline',
      setId: 'energy-commodities',
      setName: 'Energy & Commodity Benchmarks',
      provider: 'EIA',
      adapter: 'dbnomics',
      dataset: 'PET',
      series: 'EMM_EPMR_PTE_NUS_DPG.M',
      title: 'US Regular Retail Gasoline Price (USD/Gallon)',
      description: 'Monthly US all-formulations regular retail gasoline price via EIA / DBnomics.',
      tags: ['#energy', '#oil', '#inflation', '#us', '#monthly', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'usd',
      metricType: 'gauge',
      frequency: 'monthly',
      geography: 'USA',
      timeSemantics: 'observation-period',
      sourceUrl: 'https://api.db.nomics.world/v22/series/EIA/PET/EMM_EPMR_PTE_NUS_DPG.M?observations=1&format=json',
      updatedAt: UPDATED_AT,
      worldIds: ['us-economic-pulse'],
    },
  ];

  return all.filter((d) => selected.has(d.id));
}

function buildOwidDatasets(cfg: MetricSetConfigValues): CatalogDataset[] {
  const countries = asStringArray(cfg.countries, ['World', 'United States', 'China', 'Germany']);
  const selected = new Set(
    asStringArray(cfg.indicators, [
      'owid_co2_per_capita',
      'owid_life_expectancy',
      'owid_renewable_energy_share',
      'owid_gdp_per_capita',
      'owid_electricity_per_capita',
    ]),
  );

  const all: CatalogDataset[] = [
    {
      id: 'owid_co2_per_capita',
      setId: 'owid-global',
      setName: 'Our World in Data (OWID)',
      provider: 'OWID',
      adapter: 'owid',
      dataset: 'co-emissions-per-capita',
      series: 'Annual CO₂ emissions (per capita)',
      countries,
      title: `OWID: CO₂ Emissions per Capita (${countries.length} regions)`,
      description: `Multi-region per-capita carbon dioxide emissions (tonnes/person) across ${countries.join(', ')}.`,
      tags: ['#energy', '#climate', '#global', '#annual', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'tonnes',
      metricType: 'gauge',
      frequency: 'annual',
      geography: countries[0] ?? 'World',
      timeSemantics: 'observation-period',
      sourceUrl: 'https://ourworldindata.org/grapher/co-emissions-per-capita.csv',
      snapshotUrl: '/snapshots/owid_co2_per_capita.json',
      updatedAt: UPDATED_AT,
      worldIds: ['global-country-observatory'],
    },
    {
      id: 'owid_life_expectancy',
      setId: 'owid-global',
      setName: 'Our World in Data (OWID)',
      provider: 'OWID',
      adapter: 'owid',
      dataset: 'life-expectancy',
      series: 'Period life expectancy at birth - Sex: total - Age: 0',
      countries,
      title: `OWID: Period Life Expectancy (${countries.length} regions)`,
      description: `Multi-region life expectancy at birth across ${countries.join(', ')}.`,
      tags: ['#demographics', '#global', '#annual', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'count',
      metricType: 'gauge',
      frequency: 'annual',
      geography: countries[0] ?? 'World',
      timeSemantics: 'observation-period',
      sourceUrl: 'https://ourworldindata.org/grapher/life-expectancy.csv',
      snapshotUrl: '/snapshots/owid_life_expectancy.json',
      updatedAt: UPDATED_AT,
      worldIds: ['global-country-observatory'],
    },
    {
      id: 'owid_renewable_energy_share',
      setId: 'owid-global',
      setName: 'Our World in Data (OWID)',
      provider: 'OWID',
      adapter: 'owid',
      dataset: 'renewable-share-energy',
      series: 'Renewables (% equivalent primary energy)',
      countries,
      title: `OWID: Renewable Energy Share (${countries.length} regions)`,
      description: `Share of primary energy consumption from renewable sources across ${countries.join(', ')}.`,
      tags: ['#energy', '#climate', '#global', '#annual', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'percent',
      metricType: 'gauge',
      frequency: 'annual',
      geography: countries[0] ?? 'World',
      timeSemantics: 'observation-period',
      sourceUrl: 'https://ourworldindata.org/grapher/renewable-share-energy.csv',
      updatedAt: UPDATED_AT,
      worldIds: ['global-country-observatory'],
    },
    {
      id: 'owid_gdp_per_capita',
      setId: 'owid-global',
      setName: 'Our World in Data (OWID)',
      provider: 'OWID',
      adapter: 'owid',
      dataset: 'gdp-per-capita-worldbank',
      series: 'GDP per capita, PPP (constant 2021 international $)',
      countries,
      title: `OWID: GDP per Capita PPP (${countries.length} regions)`,
      description: `Inflation-adjusted GDP per capita (PPP) across ${countries.join(', ')}.`,
      tags: ['#economy', '#gdp', '#global', '#annual', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'usd',
      metricType: 'gauge',
      frequency: 'annual',
      geography: countries[0] ?? 'World',
      timeSemantics: 'observation-period',
      sourceUrl: 'https://ourworldindata.org/grapher/gdp-per-capita-worldbank.csv',
      updatedAt: UPDATED_AT,
      worldIds: ['global-country-observatory'],
    },
    {
      id: 'owid_electricity_per_capita',
      setId: 'owid-global',
      setName: 'Our World in Data (OWID)',
      provider: 'OWID',
      adapter: 'owid',
      dataset: 'per-capita-electricity-generation',
      series: 'Per capita electricity (kWh)',
      countries,
      title: `OWID: Electricity Generation per Capita (${countries.length} regions)`,
      description: `Per-capita electricity generation (kWh) across ${countries.join(', ')}.`,
      tags: ['#energy', '#global', '#annual', '#measurement'],
      dimensions: ['country', 'provider'],
      unit: 'mwh',
      metricType: 'gauge',
      frequency: 'annual',
      geography: countries[0] ?? 'World',
      timeSemantics: 'observation-period',
      sourceUrl: 'https://ourworldindata.org/grapher/per-capita-electricity-generation.csv',
      updatedAt: UPDATED_AT,
      worldIds: ['global-country-observatory'],
    },
  ];

  return all.filter((d) => selected.has(d.id));
}

function buildGdeltDatasets(cfg: MetricSetConfigValues): CatalogDataset[] {
  const topics = asStringArray(cfg.topics, [
    'inflation OR recession',
    'oil OR shipping',
    'semiconductor OR tariff',
    'central bank OR interest rate',
  ]);
  const timespan = typeof cfg.timespan === 'string' && cfg.timespan.trim() ? cfg.timespan.trim() : '3m';

  const out: CatalogDataset[] = [];
  for (const topic of topics) {
    const isInflation = topic.toLowerCase().includes('inflation') && topic.toLowerCase().includes('recession');
    const isOil = topic.toLowerCase().includes('oil') && topic.toLowerCase().includes('shipping');
    const slug = slugify(topic);
    const enc = encodeURIComponent(topic);

    const volId = isInflation ? 'gdelt_inflation_attention' : `gdelt_${slug}_attention`;
    const toneId = isOil ? 'gdelt_energy_tone' : `gdelt_${slug}_tone`;

    out.push({
      id: volId,
      setId: 'gdelt-media',
      setName: 'GDELT Media Attention & Tone',
      provider: 'GDELT',
      adapter: 'gdelt',
      dataset: 'doc-v2',
      series: topic,
      title: `GDELT Volume: ${topic}`,
      description: `Daily raw global media coverage volume for "${topic}" (${timespan} window) via GDELT 2.0 DOC API.`,
      tags: [
        '#media-attention',
        '#geopolitics',
        '#global',
        '#daily',
        ...(isInflation ? ['#inflation', '#recession'] : []),
        ...(isOil ? ['#energy'] : []),
      ],
      dimensions: ['topic', 'provider'],
      unit: 'articles',
      metricType: 'gauge',
      frequency: 'daily',
      geography: 'GLOBAL',
      timeSemantics: 'event-time',
      sourceUrl: `https://api.gdeltproject.org/api/v2/doc/doc?query=${enc}&mode=timelinevolraw&format=json&timespan=${timespan}`,
      snapshotUrl: isInflation ? '/snapshots/gdelt_inflation_attention.json' : undefined,
      updatedAt: UPDATED_AT,
      worldIds: ['global-country-observatory', 'us-economic-pulse'],
    });

    out.push({
      id: toneId,
      setId: 'gdelt-media',
      setName: 'GDELT Media Attention & Tone',
      provider: 'GDELT',
      adapter: 'gdelt',
      dataset: 'doc-v2',
      series: topic,
      title: `GDELT Tone: ${topic}`,
      description: `Daily average encoded article tone for "${topic}" (${timespan} window) via GDELT 2.0 DOC API.`,
      tags: [
        '#media-attention',
        '#tone',
        '#geopolitics',
        '#global',
        '#daily',
        ...(isOil ? ['#energy'] : []),
      ],
      dimensions: ['topic', 'provider'],
      unit: 'tone',
      metricType: 'gauge',
      frequency: 'daily',
      geography: 'GLOBAL',
      timeSemantics: 'event-time',
      sourceUrl: `https://api.gdeltproject.org/api/v2/doc/doc?query=${enc}&mode=timelinetone&format=json&timespan=${timespan}`,
      snapshotUrl: isOil ? '/snapshots/gdelt_energy_tone.json' : undefined,
      updatedAt: UPDATED_AT,
      worldIds: ['global-country-observatory'],
    });
  }
  return out;
}

function buildPredictionMarketDatasets(cfg: MetricSetConfigValues): CatalogDataset[] {
  const venues = new Set(asStringArray(cfg.venues, ['Polymarket', 'Kalshi']));
  const out: CatalogDataset[] = [];

  if (venues.has('Polymarket')) {
    out.push(
      {
        id: 'polymarket_us_recession',
        setId: 'prediction-markets',
        setName: 'Prediction & Confidence Markets',
        provider: 'Polymarket',
        adapter: 'polymarket',
        dataset: 'macro',
        series: 'us-recession-2027',
        title: 'Polymarket: US Recession Implied Probability',
        description: 'Market-implied probability for US recession contract on Polymarket.',
        tags: ['#confidence', '#prediction-market', '#recession', '#us', '#forecast', '#polymarket'],
        dimensions: ['market', 'provider', 'country'],
        unit: 'probability',
        metricType: 'gauge',
        frequency: 'hourly',
        geography: 'USA',
        timeSemantics: 'market-observation-time',
        sourceUrl: 'https://gamma-api.polymarket.com/markets?limit=25&active=true',
        snapshotUrl: '/snapshots/polymarket_us_recession.json',
        updatedAt: UPDATED_AT,
        worldIds: ['confidence-observatory', 'us-economic-pulse'],
      },
      {
        id: 'polymarket_fed_rate_cut',
        setId: 'prediction-markets',
        setName: 'Prediction & Confidence Markets',
        provider: 'Polymarket',
        adapter: 'polymarket',
        dataset: 'macro',
        series: 'fed-rate-cut-next-fomc',
        title: 'Polymarket: Next FOMC Rate Cut Probability',
        description: 'Market-implied probability of a >= 25bps Federal Reserve rate cut at the next FOMC meeting.',
        tags: ['#confidence', '#prediction-market', '#rates', '#us', '#forecast', '#polymarket'],
        dimensions: ['market', 'provider', 'country'],
        unit: 'probability',
        metricType: 'gauge',
        frequency: 'hourly',
        geography: 'USA',
        timeSemantics: 'market-observation-time',
        sourceUrl: 'https://gamma-api.polymarket.com/markets?limit=25&active=true',
        updatedAt: UPDATED_AT,
        worldIds: ['confidence-observatory', 'us-economic-pulse'],
      },
    );
  }

  if (venues.has('Kalshi')) {
    out.push(
      {
        id: 'kalshi_us_recession',
        setId: 'prediction-markets',
        setName: 'Prediction & Confidence Markets',
        provider: 'Kalshi',
        adapter: 'kalshi',
        dataset: 'economics',
        series: 'KXRECESSION-27',
        title: 'Kalshi: US Recession Implied Probability',
        description: 'Regulated exchange midpoint probability for US recession contract on Kalshi.',
        tags: ['#confidence', '#prediction-market', '#recession', '#us', '#forecast', '#kalshi'],
        dimensions: ['market', 'provider', 'country'],
        unit: 'probability',
        metricType: 'gauge',
        frequency: 'hourly',
        geography: 'USA',
        timeSemantics: 'market-observation-time',
        sourceUrl: 'https://api.elections.kalshi.com/trade-api/v2/markets?limit=20&status=open',
        snapshotUrl: '/snapshots/kalshi_us_recession.json',
        updatedAt: UPDATED_AT,
        worldIds: ['confidence-observatory', 'us-economic-pulse'],
      },
      {
        id: 'kalshi_cpi_above_3',
        setId: 'prediction-markets',
        setName: 'Prediction & Confidence Markets',
        provider: 'Kalshi',
        adapter: 'kalshi',
        dataset: 'economics',
        series: 'KXCPI-26DEC-T3.0',
        title: 'Kalshi: US CPI YoY > 3.0% Probability',
        description: 'Regulated exchange probability for next headline US CPI YoY print exceeding 3.0%.',
        tags: ['#confidence', '#prediction-market', '#inflation', '#us', '#forecast', '#kalshi'],
        dimensions: ['market', 'provider', 'country'],
        unit: 'probability',
        metricType: 'gauge',
        frequency: 'hourly',
        geography: 'USA',
        timeSemantics: 'market-observation-time',
        sourceUrl: 'https://api.elections.kalshi.com/trade-api/v2/markets?limit=20&status=open',
        updatedAt: UPDATED_AT,
        worldIds: ['confidence-observatory', 'us-economic-pulse'],
      },
    );
  }

  if (venues.has('Manifold')) {
    out.push(
      {
        id: 'manifold_ai_agi_2030',
        setId: 'prediction-markets',
        setName: 'Prediction & Confidence Markets',
        provider: 'Manifold',
        adapter: 'manifold',
        dataset: 'manifold-markets',
        series: 'will-we-get-agi-before-2030',
        title: 'Manifold: AGI Before 2030 Probability',
        description: 'Live crowd-implied probability from Manifold Markets (CORS-native JSON API).',
        tags: ['#confidence', '#prediction-market', '#ai', '#forecast', '#manifold'],
        dimensions: ['market', 'provider'],
        unit: 'probability',
        metricType: 'gauge',
        frequency: 'hourly',
        geography: 'GLOBAL',
        timeSemantics: 'market-observation-time',
        sourceUrl: 'https://api.manifold.markets/v0/slug/will-we-get-agi-before-2030',
        updatedAt: UPDATED_AT,
        worldIds: ['confidence-observatory'],
      },
    );
  }

  return out;
}

const DEFAULT_STOCK_TICKERS: Array<{ symbol: string; title: string; sector: string; unit: 'usd' | 'index'; tags: string[] }> = [
  { symbol: 'SPY', title: 'S&P 500 ETF (SPY)', sector: 'Index ETF', unit: 'usd', tags: ['#equities', '#markets', '#us'] },
  { symbol: 'QQQ', title: 'Nasdaq-100 ETF (QQQ)', sector: 'Tech ETF', unit: 'usd', tags: ['#equities', '#tech', '#markets'] },
  { symbol: '^VIX', title: 'CBOE Volatility Index (VIX)', sector: 'Volatility', unit: 'index', tags: ['#volatility', '#markets', '#risk'] },
  { symbol: 'GLD', title: 'SPDR Gold Shares (GLD)', sector: 'Commodities', unit: 'usd', tags: ['#gold', '#commodities', '#markets'] },
  { symbol: 'TLT', title: '20+ Year Treasury Bond ETF (TLT)', sector: 'Fixed Income', unit: 'usd', tags: ['#bonds', '#rates', '#markets'] },
  { symbol: 'NVDA', title: 'NVIDIA Corp. (NVDA)', sector: 'Semiconductors', unit: 'usd', tags: ['#equities', '#semiconductors', '#ai'] },
  { symbol: 'AAPL', title: 'Apple Inc. (AAPL)', sector: 'Technology', unit: 'usd', tags: ['#equities', '#tech'] },
  { symbol: 'MSFT', title: 'Microsoft Corp. (MSFT)', sector: 'Technology', unit: 'usd', tags: ['#equities', '#tech', '#ai'] },
  { symbol: 'TSM', title: 'TSMC ADR (TSM)', sector: 'Semiconductors', unit: 'usd', tags: ['#equities', '#semiconductors', '#supply-chain'] },
  { symbol: 'BTC-USD', title: 'Bitcoin Spot (BTC-USD)', sector: 'Digital Assets', unit: 'usd', tags: ['#crypto', '#markets'] },
];

function buildStocksDatasets(cfg: MetricSetConfigValues): CatalogDataset[] {
  const selected = Array.isArray(cfg.tickers) && cfg.tickers.length > 0
    ? (cfg.tickers as string[])
    : ['SPY', 'QQQ', '^VIX', 'GLD', 'TLT', 'NVDA'];

  return selected.map((rawSym) => {
    const sym = rawSym.trim().toUpperCase();
    const meta = DEFAULT_STOCK_TICKERS.find((t) => t.symbol === sym);
    const id = `stock_${sym.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')}`;
    return {
      id,
      setId: 'equities-stocks',
      setName: 'Stocks, ETFs & Market Indices',
      provider: 'Yahoo Finance',
      adapter: 'stocks',
      dataset: 'equities',
      series: sym,
      title: meta?.title ?? `${sym} Market Price`,
      description: `Daily adjusted close price series for ${meta?.title ?? sym} via Yahoo Finance / Stooq.`,
      tags: meta?.tags ?? ['#equities', '#markets'],
      dimensions: ['symbol', 'provider'],
      unit: meta?.unit ?? 'usd',
      metricType: 'gauge',
      frequency: 'daily',
      geography: 'USA',
      timeSemantics: 'market-observation-time',
      sourceUrl: `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1y&interval=1d`,
      updatedAt: UPDATED_AT,
      worldIds: ['us-economic-pulse', 'confidence-observatory'],
    };
  });
}

function buildIncidentLabDatasets(): CatalogDataset[] {
  return [
    {
      id: 'syn_omission_latency',
      setId: 'incident-lab',
      setName: 'Offline Incident Lab (Synthetic)',
      provider: 'Synthetic',
      adapter: 'synthetic',
      dataset: 'coordinated-omission',
      title: 'Incident Lab: Sampled Server Latency (Coordinated Omission)',
      description: 'Deceptively calm sampled latency while client timeouts surge.',
      tags: ['#incident-lab', '#latency', '#coordinated-omission', '#telemetry'],
      dimensions: ['service', 'provider'],
      unit: 'seconds',
      metricType: 'histogram',
      frequency: 'minute',
      timeSemantics: 'telemetry-sample',
      sourceUrl: 'synthetic://coordinated-omission/latency',
      updatedAt: UPDATED_AT,
      worldIds: ['incident-lab'],
    },
    {
      id: 'syn_omission_queue_age',
      setId: 'incident-lab',
      setName: 'Offline Incident Lab (Synthetic)',
      provider: 'Synthetic',
      adapter: 'synthetic',
      dataset: 'coordinated-omission',
      title: 'Incident Lab: Request Queue Age (True Saturation Signal)',
      description: 'Reveals the hidden 18-second queueing backlog masked by coordinated omission.',
      tags: ['#incident-lab', '#queue-depth', '#coordinated-omission', '#telemetry'],
      dimensions: ['service', 'provider'],
      unit: 'seconds',
      metricType: 'gauge',
      frequency: 'minute',
      timeSemantics: 'telemetry-sample',
      sourceUrl: 'synthetic://coordinated-omission/queue-age',
      updatedAt: UPDATED_AT,
      worldIds: ['incident-lab'],
    },
    {
      id: 'syn_simpsons_latency',
      setId: 'incident-lab',
      setName: 'Offline Incident Lab (Synthetic)',
      provider: 'Synthetic',
      adapter: 'synthetic',
      dataset: 'simpsons-paradox',
      title: "Incident Lab: Cohort Latency (Simpson's Paradox)",
      description: 'Aggregate latency improves while enterprise cohort degrades; multi-series cohort breakdown.',
      tags: ['#incident-lab', '#latency', '#simpsons-paradox', '#telemetry'],
      dimensions: ['service', 'cohort', 'provider'],
      unit: 'seconds',
      metricType: 'histogram',
      frequency: 'minute',
      timeSemantics: 'telemetry-sample',
      sourceUrl: 'synthetic://simpsons-paradox/latency',
      updatedAt: UPDATED_AT,
      worldIds: ['incident-lab'],
    },
    {
      id: 'syn_deploy_memory_leak',
      setId: 'incident-lab',
      setName: 'Offline Incident Lab (Synthetic)',
      provider: 'Synthetic',
      adapter: 'synthetic',
      dataset: 'delayed-deploy-leak',
      title: 'Incident Lab: Worker Heap Footprint (Delayed Deploy Leak)',
      description: 'Gradual memory growth after deploy v4.18.0 culminating in OOM restart.',
      tags: ['#incident-lab', '#memory', '#deploy', '#telemetry'],
      dimensions: ['service', 'provider'],
      unit: 'bytes',
      metricType: 'gauge',
      frequency: 'minute',
      timeSemantics: 'telemetry-sample',
      sourceUrl: 'synthetic://delayed-deploy-leak/memory',
      updatedAt: UPDATED_AT,
      worldIds: ['incident-lab'],
    },
  ];
}

export function customEntryToDataset(entry: CustomCatalogEntry): CatalogDataset {
  const inferredUrl =
    entry.adapter === 'dbnomics'
      ? `https://api.db.nomics.world/v22/series/${entry.provider}/${entry.dataset}/${entry.series ?? ''}?observations=1&format=json`
      : entry.adapter === 'owid'
        ? `https://ourworldindata.org/grapher/${entry.dataset}.csv`
        : entry.adapter === 'stocks'
          ? `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent((entry.series || entry.dataset).toUpperCase())}?range=1y&interval=1d`
          : entry.adapter === 'polymarket'
            ? `https://gamma-api.polymarket.com/markets?slug=${encodeURIComponent(entry.series || entry.dataset)}&limit=1`
            : entry.adapter === 'kalshi'
              ? `https://api.elections.kalshi.com/trade-api/v2/markets/${encodeURIComponent((entry.series || entry.dataset).toUpperCase())}`
              : entry.adapter === 'manifold'
                ? `https://api.manifold.markets/v0/slug/${encodeURIComponent(entry.series || entry.dataset)}`
                : `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(entry.series || entry.dataset)}&mode=${entry.unit === 'tone' ? 'timelinetone' : 'timelinevolraw'}&format=json&timespan=3m`;
  const sourceUrl = entry.sourceUrl?.trim() || inferredUrl;

  const timeSemantics =
    entry.adapter === 'gdelt'
      ? 'event-time'
      : entry.adapter === 'stocks' || entry.adapter === 'polymarket' || entry.adapter === 'kalshi' || entry.adapter === 'manifold'
        ? 'market-observation-time'
        : 'observation-period';

  return {
    id: entry.id,
    setId: 'custom-catalog',
    setName: 'Custom Configured Series',
    provider: entry.provider || entry.adapter.toUpperCase(),
    adapter: entry.adapter,
    dataset: entry.dataset,
    series: entry.series,
    countries: entry.countries,
    title: entry.title,
    description: entry.description || `Custom ${entry.adapter} series (${entry.provider}/${entry.dataset})`,
    tags: entry.tags.length > 0 ? entry.tags : ['#custom', '#measurement'],
    dimensions: ['country', 'provider'],
    unit: entry.unit || 'unknown',
    metricType: 'gauge',
    frequency: entry.frequency || 'monthly',
    geography: entry.geography || entry.countries?.[0] || 'GLOBAL',
    timeSemantics,
    sourceUrl,
    updatedAt: new Date().toISOString(),
    worldIds: ['us-economic-pulse', 'global-country-observatory', 'confidence-observatory'],
  };
}

export function buildMetricSets(userConfig?: CatalogConfigState): MetricSetDefinition[] {
  const overrides = userConfig?.sets ?? {};
  const customEntries = userConfig?.customEntries ?? [];

  const getEnabled = (id: string, defaultEnabled: boolean) =>
    overrides[id]?.enabled !== undefined ? Boolean(overrides[id].enabled) : defaultEnabled;

  const getCfg = (id: string, defaults: MetricSetConfigValues): MetricSetConfigValues => ({
    ...defaults,
    ...(overrides[id]?.config ?? {}),
  });

  const usMacroCfg = getCfg('us-macro', {
    indicators: [
      'us_cpi_all_items',
      'us_cpi_core',
      'us_unemployment_rate',
      'us_labor_participation',
      'us_fed_funds_rate',
      'us_treasury_yield_curve',
      'us_industrial_production',
    ],
  });
  const globalMacroCfg = getCfg('global-macro', {
    countries: ['USA', 'CHN', 'DEU', 'JPN', 'GBR'],
  });
  const energyCfg = getCfg('energy-commodities', {
    commodities: [
      'wti_crude_oil_price',
      'brent_crude_oil_price',
      'crude_oil_benchmarks',
      'us_natural_gas_henry_hub',
      'us_retail_gasoline',
    ],
  });
  const owidCfg = getCfg('owid-global', {
    countries: ['World', 'United States', 'China', 'Germany'],
    indicators: [
      'owid_co2_per_capita',
      'owid_life_expectancy',
      'owid_renewable_energy_share',
      'owid_gdp_per_capita',
      'owid_electricity_per_capita',
    ],
  });
  const gdeltCfg = getCfg('gdelt-media', {
    topics: [
      'inflation OR recession',
      'oil OR shipping',
      'semiconductor OR tariff',
      'central bank OR interest rate',
    ],
    timespan: '3m',
  });
  const marketCfg = getCfg('prediction-markets', {
    venues: ['Polymarket', 'Kalshi', 'Manifold'],
  });
  const stocksCfg = getCfg('equities-stocks', {
    tickers: ['SPY', 'QQQ', '^VIX', 'GLD', 'TLT', 'NVDA'],
  });

  const sets: MetricSetDefinition[] = [
    {
      id: 'us-macro',
      name: 'US Macroeconomic Indicators',
      description: 'Inflation, labor market, Fed policy rates, yield curve, and industrial production from BLS & Federal Reserve via DBnomics.',
      provider: 'BLS / FED (DBnomics)',
      adapter: 'dbnomics',
      worldIds: ['us-economic-pulse'],
      tags: ['#economy', '#us', '#inflation', '#rates'],
      enabled: getEnabled('us-macro', true),
      configurable: true,
      configSchema: [
        {
          key: 'indicators',
          label: 'Active Indicators',
          type: 'multi-select',
          options: [
            { value: 'us_cpi_all_items', label: 'Headline CPI-U' },
            { value: 'us_cpi_core', label: 'Core CPI (ex Food & Energy)' },
            { value: 'us_unemployment_rate', label: 'Unemployment Rate (U-3)' },
            { value: 'us_labor_participation', label: 'Labor Force Participation' },
            { value: 'us_fed_funds_rate', label: 'Effective Fed Funds Rate' },
            { value: 'us_treasury_yield_curve', label: 'Treasury Yield Curve (Multi-Series)' },
            { value: 'us_industrial_production', label: 'Industrial Production Index' },
          ],
          helpText: 'Select which BLS & Federal Reserve series to include in this set.',
        },
      ],
      config: usMacroCfg,
      datasets: buildUsMacroDatasets(usMacroCfg),
    },
    {
      id: 'global-macro',
      name: 'Global Country Macro (World Bank)',
      description: 'Multi-country GDP growth, CPI inflation, and unemployment series from World Bank WDI via DBnomics.',
      provider: 'World Bank (DBnomics)',
      adapter: 'dbnomics',
      worldIds: ['global-country-observatory', 'us-economic-pulse'],
      tags: ['#economy', '#global', '#gdp'],
      enabled: getEnabled('global-macro', true),
      configurable: true,
      configSchema: [
        {
          key: 'countries',
          label: 'Countries to Compare (Multi-Series)',
          type: 'multi-select',
          options: ALL_WB_COUNTRIES,
          helpText: 'Each multi-country indicator fetches and plots all selected countries together.',
        },
      ],
      config: globalMacroCfg,
      datasets: buildGlobalMacroDatasets(globalMacroCfg),
    },
    {
      id: 'energy-commodities',
      name: 'Energy & Commodity Benchmarks',
      description: 'WTI & Brent crude oil, WTI/Brent spread, Henry Hub natural gas, and US retail gasoline from EIA via DBnomics.',
      provider: 'EIA (DBnomics)',
      adapter: 'dbnomics',
      worldIds: ['us-economic-pulse', 'global-country-observatory'],
      tags: ['#energy', '#oil', '#economy'],
      enabled: getEnabled('energy-commodities', true),
      configurable: true,
      configSchema: [
        {
          key: 'commodities',
          label: 'Active Benchmarks',
          type: 'multi-select',
          options: [
            { value: 'wti_crude_oil_price', label: 'WTI Crude Oil Spot' },
            { value: 'brent_crude_oil_price', label: 'Brent Crude Oil Spot' },
            { value: 'crude_oil_benchmarks', label: 'WTI vs Brent (Multi-Series)' },
            { value: 'us_natural_gas_henry_hub', label: 'Henry Hub Natural Gas' },
            { value: 'us_retail_gasoline', label: 'US Regular Retail Gasoline' },
          ],
        },
      ],
      config: energyCfg,
      datasets: buildEnergyDatasets(energyCfg),
    },
    {
      id: 'owid-global',
      name: 'Our World in Data (OWID)',
      description: 'Multi-region climate, energy transition, demographics, and development series directly from Our World in Data.',
      provider: 'OWID',
      adapter: 'owid',
      worldIds: ['global-country-observatory'],
      tags: ['#global', '#climate', '#demographics', '#energy'],
      enabled: getEnabled('owid-global', true),
      configurable: true,
      configSchema: [
        {
          key: 'countries',
          label: 'Regions / Countries (Multi-Series)',
          type: 'multi-select',
          options: ALL_OWID_COUNTRIES,
          helpText: 'Each OWID metric plots one time series per selected country/region.',
        },
        {
          key: 'indicators',
          label: 'Active OWID Indicators',
          type: 'multi-select',
          options: [
            { value: 'owid_co2_per_capita', label: 'CO₂ Emissions per Capita' },
            { value: 'owid_life_expectancy', label: 'Period Life Expectancy' },
            { value: 'owid_renewable_energy_share', label: 'Renewable Energy Share (%)' },
            { value: 'owid_gdp_per_capita', label: 'GDP per Capita (PPP)' },
            { value: 'owid_electricity_per_capita', label: 'Electricity Generation per Capita' },
          ],
        },
      ],
      config: owidCfg,
      datasets: buildOwidDatasets(owidCfg),
    },
    {
      id: 'gdelt-media',
      name: 'GDELT Media Attention & Tone',
      description: 'Configurable geopolitical and macroeconomic media volume & tone timelines from GDELT 2.0 DOC API.',
      provider: 'GDELT 2.0',
      adapter: 'gdelt',
      worldIds: ['global-country-observatory', 'us-economic-pulse'],
      tags: ['#media-attention', '#tone', '#geopolitics'],
      enabled: getEnabled('gdelt-media', true),
      configurable: true,
      configSchema: [
        {
          key: 'topics',
          label: 'Tracked Topic Queries (one per line or comma-separated)',
          type: 'string-list',
          placeholder: 'inflation OR recession, oil OR shipping',
          helpText: 'Each topic generates both a Coverage Volume series and a Reporting Tone series.',
        },
        {
          key: 'timespan',
          label: 'Lookback Window',
          type: 'select',
          options: [
            { value: '1m', label: 'Last 1 Month' },
            { value: '3m', label: 'Last 3 Months' },
            { value: '6m', label: 'Last 6 Months' },
          ],
        },
      ],
      config: gdeltCfg,
      datasets: buildGdeltDatasets(gdeltCfg),
    },
    {
      id: 'equities-stocks',
      name: 'Stocks, ETFs & Market Indices',
      description: 'Daily equity, ETF, volatility, bond, and commodity price series via Yahoo Finance & Stooq.',
      provider: 'Yahoo Finance / Stooq',
      adapter: 'stocks',
      worldIds: ['us-economic-pulse', 'confidence-observatory'],
      tags: ['#equities', '#markets'],
      enabled: getEnabled('equities-stocks', true),
      configurable: true,
      configSchema: [
        {
          key: 'tickers',
          label: 'Tracked Symbols',
          type: 'multi-select',
          options: DEFAULT_STOCK_TICKERS.map((t) => ({ value: t.symbol, label: t.title })),
        },
      ],
      config: stocksCfg,
      datasets: buildStocksDatasets(stocksCfg),
    },
    {
      id: 'prediction-markets',
      name: 'Prediction & Confidence Markets',
      description: 'Live market-implied probabilities, spreads, and liquidity from Polymarket, Kalshi, and Manifold Markets.',
      provider: 'Polymarket / Kalshi / Manifold',
      adapter: 'polymarket',
      worldIds: ['confidence-observatory', 'us-economic-pulse'],
      tags: ['#confidence', '#prediction-market', '#forecast'],
      enabled: getEnabled('prediction-markets', true),
      configurable: true,
      configSchema: [
        {
          key: 'venues',
          label: 'Enabled Venues',
          type: 'multi-select',
          options: [
            { value: 'Polymarket', label: 'Polymarket (Gamma / CLOB)' },
            { value: 'Kalshi', label: 'Kalshi (Elections / Econ API)' },
            { value: 'Manifold', label: 'Manifold Markets (CORS-Native)' },
          ],
        },
      ],
      config: marketCfg,
      datasets: buildPredictionMarketDatasets(marketCfg),
    },
    {
      id: 'incident-lab',
      name: 'Offline Incident Lab (Synthetic)',
      description: "Optional offline synthetic datasets illustrating coordinated omission, Simpson's paradox, and delayed deploy leaks.",
      provider: 'Synthetic (Offline)',
      adapter: 'synthetic',
      worldIds: ['incident-lab'],
      tags: ['#incident-lab', '#telemetry'],
      enabled: getEnabled('incident-lab', true),
      configurable: false,
      configSchema: [],
      config: {},
      datasets: buildIncidentLabDatasets(),
    },
  ];

  if (customEntries.length > 0) {
    sets.push({
      id: 'custom-catalog',
      name: 'Custom Configured Series',
      description: 'User-added DBnomics, OWID, and GDELT series persisted in browser storage.',
      provider: 'Custom',
      adapter: 'dbnomics',
      worldIds: ['us-economic-pulse', 'global-country-observatory'],
      tags: ['#custom'],
      enabled: getEnabled('custom-catalog', true),
      configurable: false,
      configSchema: [],
      config: {},
      datasets: customEntries.map(customEntryToDataset),
    });
  }

  return sets;
}

export function flattenEnabledMetricSets(sets: MetricSetDefinition[]): CatalogDataset[] {
  const seen = new Set<string>();
  const out: CatalogDataset[] = [];
  for (const s of sets) {
    if (!s.enabled) continue;
    for (const ds of s.datasets) {
      if (!seen.has(ds.id)) {
        seen.add(ds.id);
        out.push(ds);
      }
    }
  }
  return out;
}
