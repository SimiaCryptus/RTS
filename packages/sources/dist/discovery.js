import { buildProvenance, buildSeriesFrame, parseIsoOrPeriodTimestamp, } from './helpers.js';
import { fetchKalshiHistory, fetchManifoldHistory, fetchPolymarketHistory, } from './markets.js';
import { customEntryToDataset } from './metric-sets.js';
import { fetchLiveStockHistory } from './stocks.js';
export const PROVIDER_CATALOG_INFO = {
    dbnomics: {
        adapter: 'dbnomics',
        name: 'DBnomics',
        shortName: 'DBnomics',
        tagline: 'Aggregated macro & official statistics (BLS, FED, WB, IMF, ECB, EIA, OECD, Eurostat)',
        homepageUrl: 'https://db.nomics.world/',
        explorerUrl: 'https://db.nomics.world/providers',
        explorerLabel: 'Browse Providers',
        docsUrl: 'https://api.db.nomics.world/v22/apidocs',
        docsLabel: 'API v22 Docs',
    },
    owid: {
        adapter: 'owid',
        name: 'Our World in Data',
        shortName: 'OWID',
        tagline: 'Open global datasets & Grapher CSV charts across energy, climate, economy, and health',
        homepageUrl: 'https://ourworldindata.org/',
        explorerUrl: 'https://ourworldindata.org/charts',
        explorerLabel: 'All Charts',
        docsUrl: 'https://docs.owid.io/projects/etl/api/',
        docsLabel: 'Data API Docs',
    },
    gdelt: {
        adapter: 'gdelt',
        name: 'GDELT 2.0 DOC API',
        shortName: 'GDELT',
        tagline: 'Real-time global news attention volume & media tone timelines (keyless)',
        homepageUrl: 'https://www.gdeltproject.org/',
        explorerUrl: 'https://api.gdeltproject.org/api/v2/summary/summary',
        explorerLabel: 'GDELT Summary',
        docsUrl: 'https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/',
        docsLabel: 'DOC 2.0 Guide',
    },
    stocks: {
        adapter: 'stocks',
        name: 'Stocks, ETFs & Indices',
        shortName: 'Stocks',
        tagline: 'Daily equity, ETF, volatility, bond & commodity prices via Yahoo Finance & Stooq',
        homepageUrl: 'https://finance.yahoo.com/',
        explorerUrl: 'https://finance.yahoo.com/markets/',
        explorerLabel: 'Markets Explorer',
        docsUrl: 'https://stooq.com/',
        docsLabel: 'Stooq CSV',
    },
    manifold: {
        adapter: 'manifold',
        name: 'Manifold Markets',
        shortName: 'Manifold',
        tagline: 'Open crowd-forecasting confidence markets with full probability history (CORS-native)',
        homepageUrl: 'https://manifold.markets/',
        explorerUrl: 'https://manifold.markets/browse',
        explorerLabel: 'Browse Markets',
        docsUrl: 'https://docs.manifold.markets/api',
        docsLabel: 'API v0 Docs',
    },
    polymarket: {
        adapter: 'polymarket',
        name: 'Polymarket',
        shortName: 'Polymarket',
        tagline: 'High-liquidity real-money prediction markets & CLOB probability histories',
        homepageUrl: 'https://polymarket.com/',
        explorerUrl: 'https://polymarket.com/markets',
        explorerLabel: 'All Markets',
        docsUrl: 'https://docs.polymarket.com/',
        docsLabel: 'Gamma / CLOB Docs',
    },
    kalshi: {
        adapter: 'kalshi',
        name: 'Kalshi',
        shortName: 'Kalshi',
        tagline: 'CFTC-regulated US event contracts for macro, inflation, Fed rates & elections',
        homepageUrl: 'https://kalshi.com/',
        explorerUrl: 'https://kalshi.com/markets',
        explorerLabel: 'Explore Markets',
        docsUrl: 'https://trading-api.readme.io/reference/getting-started',
        docsLabel: 'Trade API v2',
    },
};
export function getEntryWebUrl(entry) {
    if (entry.adapter === 'dbnomics') {
        const p = encodeURIComponent((entry.provider || '').trim());
        const d = encodeURIComponent((entry.dataset || '').trim());
        const s = encodeURIComponent((entry.series || '').trim());
        if (p && d && s)
            return `https://db.nomics.world/${p}/${d}/${s}`;
        if (p && d)
            return `https://db.nomics.world/${p}/${d}`;
        if (p)
            return `https://db.nomics.world/${p}`;
        return PROVIDER_CATALOG_INFO.dbnomics.homepageUrl;
    }
    if (entry.adapter === 'owid') {
        const slug = (entry.dataset || '').trim().replace(/\.csv$/i, '');
        return slug ? `https://ourworldindata.org/grapher/${encodeURIComponent(slug)}` : PROVIDER_CATALOG_INFO.owid.explorerUrl;
    }
    if (entry.adapter === 'stocks') {
        const sym = (entry.series || entry.dataset || '').trim().toUpperCase();
        return sym && sym !== 'EQUITIES'
            ? `https://finance.yahoo.com/quote/${encodeURIComponent(sym)}`
            : PROVIDER_CATALOG_INFO.stocks.homepageUrl;
    }
    if (entry.adapter === 'manifold') {
        const slug = (entry.series || entry.dataset || '').trim();
        return slug && slug !== 'manifold-markets'
            ? `https://manifold.markets/${encodeURIComponent(slug)}`
            : PROVIDER_CATALOG_INFO.manifold.explorerUrl;
    }
    if (entry.adapter === 'polymarket') {
        const slug = (entry.series || entry.dataset || '').trim();
        return slug && slug !== 'polymarket' && !/^\d{20,}$/.test(slug)
            ? `https://polymarket.com/event/${encodeURIComponent(slug)}`
            : PROVIDER_CATALOG_INFO.polymarket.explorerUrl;
    }
    if (entry.adapter === 'kalshi') {
        const ticker = (entry.series || entry.dataset || '').trim().toUpperCase();
        return ticker && ticker !== 'ECONOMICS'
            ? `https://kalshi.com/markets/${encodeURIComponent(ticker)}`
            : PROVIDER_CATALOG_INFO.kalshi.explorerUrl;
    }
    const q = (entry.series || entry.dataset || '').trim();
    return q
        ? `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(q)}&mode=artlist&format=html&timespan=7d`
        : PROVIDER_CATALOG_INFO.gdelt.homepageUrl;
}
export const CURATED_DBNOMICS_PROVIDERS = [
    { code: 'BLS', name: 'U.S. Bureau of Labor Statistics', website: 'https://www.bls.gov/', description: 'CPI, unemployment, payrolls, wages, PPI' },
    { code: 'FED', name: 'Federal Reserve Board', website: 'https://www.federalreserve.gov/', description: 'Interest rates (H.15), industrial production (G.17), money supply' },
    { code: 'WB', name: 'World Bank', website: 'https://data.worldbank.org/', description: 'World Development Indicators (WDI), global GDP, trade, debt' },
    { code: 'IMF', name: 'International Monetary Fund', website: 'https://www.imf.org/en/Data', description: 'WEO, IFS, exchange rates, fiscal & macro series' },
    { code: 'ECB', name: 'European Central Bank', website: 'https://data.ecb.europa.eu/', description: 'Euro area HICP inflation, policy rates, FX, credit' },
    { code: 'EIA', name: 'U.S. Energy Information Administration', website: 'https://www.eia.gov/', description: 'Crude oil, natural gas, gasoline, electricity generation' },
    { code: 'OECD', name: 'OECD', website: 'https://data-explorer.oecd.org/', description: 'MEI, CLI leading indicators, quarterly national accounts' },
    { code: 'Eurostat', name: 'Eurostat', website: 'https://ec.europa.eu/eurostat', description: 'EU inflation, GDP, labor market, energy statistics' },
    { code: 'BEA', name: 'U.S. Bureau of Economic Analysis', website: 'https://www.bea.gov/', description: 'GDP, PCE inflation, personal income, trade balance' },
    { code: 'BIS', name: 'Bank for International Settlements', website: 'https://data.bis.org/', description: 'Central bank policy rates, credit-to-GDP, property prices' },
];
export const CURATED_DBNOMICS_SERIES = [
    {
        id: 'dir_db_bls_cpi',
        adapter: 'dbnomics',
        title: 'US CPI All Urban Consumers (SA)',
        description: 'Consumer Price Index for All Urban Consumers, U.S. city average, all items',
        category: 'Inflation',
        provider: 'BLS',
        dataset: 'cu',
        series: 'CUSR0000SA0',
        unit: 'index',
        frequency: 'monthly',
        tags: ['#inflation', '#macro', '#us'],
        webUrl: 'https://db.nomics.world/BLS/cu/CUSR0000SA0',
        source: 'directory',
    },
    {
        id: 'dir_db_bls_unemp',
        adapter: 'dbnomics',
        title: 'US Unemployment Rate (U-3)',
        description: 'Civilian unemployment rate, seasonally adjusted',
        category: 'Labor',
        provider: 'BLS',
        dataset: 'ln',
        series: 'LNS14000000',
        unit: 'percent',
        frequency: 'monthly',
        tags: ['#labor', '#unemployment', '#us'],
        webUrl: 'https://db.nomics.world/BLS/ln/LNS14000000',
        source: 'directory',
    },
    {
        id: 'dir_db_bls_payrolls',
        adapter: 'dbnomics',
        title: 'US Total Nonfarm Payrolls',
        description: 'All employees, thousands, total nonfarm, seasonally adjusted',
        category: 'Labor',
        provider: 'BLS',
        dataset: 'ce',
        series: 'CES0000000001',
        unit: 'count',
        frequency: 'monthly',
        tags: ['#labor', '#employment', '#us'],
        webUrl: 'https://db.nomics.world/BLS/ce/CES0000000001',
        source: 'directory',
    },
    {
        id: 'dir_db_fed_10y',
        adapter: 'dbnomics',
        title: 'US 10-Year Treasury Constant Maturity Yield',
        description: 'Federal Reserve H.15 market yield on U.S. Treasury securities at 10-year constant maturity',
        category: 'Rates',
        provider: 'FED',
        dataset: 'H15',
        series: 'H15.RIFLGFCY10_N.M',
        unit: 'percent',
        frequency: 'monthly',
        tags: ['#rates', '#treasury', '#macro'],
        webUrl: 'https://db.nomics.world/FED/H15/H15.RIFLGFCY10_N.M',
        source: 'directory',
    },
    {
        id: 'dir_db_fed_2y',
        adapter: 'dbnomics',
        title: 'US 2-Year Treasury Constant Maturity Yield',
        description: 'Federal Reserve H.15 market yield on U.S. Treasury securities at 2-year constant maturity',
        category: 'Rates',
        provider: 'FED',
        dataset: 'H15',
        series: 'H15.RIFLGFCY02_N.M',
        unit: 'percent',
        frequency: 'monthly',
        tags: ['#rates', '#treasury', '#macro'],
        webUrl: 'https://db.nomics.world/FED/H15/H15.RIFLGFCY02_N.M',
        source: 'directory',
    },
    {
        id: 'dir_db_fed_ffr',
        adapter: 'dbnomics',
        title: 'Federal Funds Effective Rate',
        description: 'Federal Reserve H.15 monthly effective federal funds rate',
        category: 'Rates',
        provider: 'FED',
        dataset: 'H15',
        series: 'H15.RIFSPFF_N.M',
        unit: 'percent',
        frequency: 'monthly',
        tags: ['#rates', '#fed', '#monetary'],
        webUrl: 'https://db.nomics.world/FED/H15/H15.RIFSPFF_N.M',
        source: 'directory',
    },
    {
        id: 'dir_db_ecb_hicp',
        adapter: 'dbnomics',
        title: 'Euro Area HICP Inflation (Annual Rate)',
        description: 'ECB Harmonised Index of Consumer Prices — overall index, annual rate of change',
        category: 'Inflation',
        provider: 'ECB',
        dataset: 'ICP',
        series: 'M.U2.N.000000.4.ANR',
        unit: 'percent',
        frequency: 'monthly',
        tags: ['#inflation', '#euro-area', '#ecb'],
        webUrl: 'https://db.nomics.world/ECB/ICP/M.U2.N.000000.4.ANR',
        source: 'directory',
    },
    {
        id: 'dir_db_ecb_eurusd',
        adapter: 'dbnomics',
        title: 'EUR / USD Reference Exchange Rate',
        description: 'ECB monthly average US dollar per Euro exchange rate',
        category: 'FX',
        provider: 'ECB',
        dataset: 'EXR',
        series: 'M.USD.EUR.SP00.A',
        unit: 'index',
        frequency: 'monthly',
        tags: ['#fx', '#euro', '#usd'],
        webUrl: 'https://db.nomics.world/ECB/EXR/M.USD.EUR.SP00.A',
        source: 'directory',
    },
    {
        id: 'dir_db_eia_wti',
        adapter: 'dbnomics',
        title: 'WTI Crude Oil Spot Price (Cushing, OK)',
        description: 'EIA monthly West Texas Intermediate crude oil spot price ($/bbl)',
        category: 'Energy',
        provider: 'EIA',
        dataset: 'PET',
        series: 'RWTC.M',
        unit: 'usd',
        frequency: 'monthly',
        tags: ['#energy', '#oil', '#commodities'],
        webUrl: 'https://db.nomics.world/EIA/PET/RWTC.M',
        source: 'directory',
    },
    {
        id: 'dir_db_eia_brent',
        adapter: 'dbnomics',
        title: 'Brent Crude Oil Spot Price (Europe)',
        description: 'EIA monthly Europe Brent spot price FOB ($/bbl)',
        category: 'Energy',
        provider: 'EIA',
        dataset: 'PET',
        series: 'RBRTE.M',
        unit: 'usd',
        frequency: 'monthly',
        tags: ['#energy', '#oil', '#commodities'],
        webUrl: 'https://db.nomics.world/EIA/PET/RBRTE.M',
        source: 'directory',
    },
    {
        id: 'dir_db_wb_gdp_usa',
        adapter: 'dbnomics',
        title: 'US GDP Growth (Annual %)',
        description: 'World Bank WDI annual percentage growth rate of GDP at market prices',
        category: 'GDP',
        provider: 'WB',
        dataset: 'WDI',
        series: 'A-NY.GDP.MKTP.KD.ZG-USA',
        unit: 'percent',
        frequency: 'annual',
        tags: ['#gdp', '#growth', '#us'],
        webUrl: 'https://db.nomics.world/WB/WDI/A-NY.GDP.MKTP.KD.ZG-USA',
        source: 'directory',
    },
    {
        id: 'dir_db_wb_gdp_chn',
        adapter: 'dbnomics',
        title: 'China GDP Growth (Annual %)',
        description: 'World Bank WDI annual percentage growth rate of GDP for China',
        category: 'GDP',
        provider: 'WB',
        dataset: 'WDI',
        series: 'A-NY.GDP.MKTP.KD.ZG-CHN',
        unit: 'percent',
        frequency: 'annual',
        tags: ['#gdp', '#growth', '#china'],
        webUrl: 'https://db.nomics.world/WB/WDI/A-NY.GDP.MKTP.KD.ZG-CHN',
        source: 'directory',
    },
    {
        id: 'dir_db_bis_policy_us',
        adapter: 'dbnomics',
        title: 'BIS Central Bank Policy Rate — United States',
        description: 'Bank for International Settlements monthly policy rate for the US',
        category: 'Rates',
        provider: 'BIS',
        dataset: 'WS_CBPOL',
        series: 'M.US',
        unit: 'percent',
        frequency: 'monthly',
        tags: ['#rates', '#central-bank', '#bis'],
        webUrl: 'https://db.nomics.world/BIS/WS_CBPOL/M.US',
        source: 'directory',
    },
    {
        id: 'dir_db_bis_policy_jp',
        adapter: 'dbnomics',
        title: 'BIS Central Bank Policy Rate — Japan',
        description: 'Bank for International Settlements monthly policy rate for Japan',
        category: 'Rates',
        provider: 'BIS',
        dataset: 'WS_CBPOL',
        series: 'M.JP',
        unit: 'percent',
        frequency: 'monthly',
        tags: ['#rates', '#central-bank', '#japan'],
        webUrl: 'https://db.nomics.world/BIS/WS_CBPOL/M.JP',
        source: 'directory',
    },
];
export const CURATED_OWID_SERIES = [
    {
        id: 'dir_owid_solar',
        adapter: 'owid',
        title: 'Solar Energy Generation (TWh)',
        description: 'Annual electricity generation from solar energy by country',
        category: 'Energy',
        provider: 'OWID',
        dataset: 'solar-energy-consumption',
        countries: ['World', 'United States', 'China', 'Germany'],
        unit: 'index',
        frequency: 'annual',
        tags: ['#energy', '#solar', '#renewables'],
        webUrl: 'https://ourworldindata.org/grapher/solar-energy-consumption',
        source: 'directory',
    },
    {
        id: 'dir_owid_wind',
        adapter: 'owid',
        title: 'Wind Power Generation (TWh)',
        description: 'Annual electricity generation from wind power by country',
        category: 'Energy',
        provider: 'OWID',
        dataset: 'wind-generation',
        countries: ['World', 'United States', 'China', 'Germany'],
        unit: 'index',
        frequency: 'annual',
        tags: ['#energy', '#wind', '#renewables'],
        webUrl: 'https://ourworldindata.org/grapher/wind-generation',
        source: 'directory',
    },
    {
        id: 'dir_owid_nuclear',
        adapter: 'owid',
        title: 'Nuclear Energy Generation (TWh)',
        description: 'Annual electricity generation from nuclear power',
        category: 'Energy',
        provider: 'OWID',
        dataset: 'nuclear-energy-generation',
        countries: ['World', 'United States', 'France', 'China'],
        unit: 'index',
        frequency: 'annual',
        tags: ['#energy', '#nuclear'],
        webUrl: 'https://ourworldindata.org/grapher/nuclear-energy-generation',
        source: 'directory',
    },
    {
        id: 'dir_owid_renewables_share',
        adapter: 'owid',
        title: 'Share of Electricity from Renewables (%)',
        description: 'Percentage of total electricity generated from renewable sources',
        category: 'Energy',
        provider: 'OWID',
        dataset: 'share-electricity-renewables',
        countries: ['World', 'United States', 'China', 'Germany', 'Brazil'],
        unit: 'percent',
        frequency: 'annual',
        tags: ['#energy', '#renewables', '#electricity'],
        webUrl: 'https://ourworldindata.org/grapher/share-electricity-renewables',
        source: 'directory',
    },
    {
        id: 'dir_owid_elec_demand',
        adapter: 'owid',
        title: 'Electricity Demand (TWh)',
        description: 'Total annual electricity demand by country and region',
        category: 'Energy',
        provider: 'OWID',
        dataset: 'electricity-demand',
        countries: ['World', 'United States', 'China', 'India'],
        unit: 'index',
        frequency: 'annual',
        tags: ['#energy', '#electricity'],
        webUrl: 'https://ourworldindata.org/grapher/electricity-demand',
        source: 'directory',
    },
    {
        id: 'dir_owid_co2_pc',
        adapter: 'owid',
        title: 'CO2 Emissions per Capita (tonnes)',
        description: 'Annual carbon dioxide emissions per person from fossil fuels and industry',
        category: 'Climate',
        provider: 'OWID',
        dataset: 'co-emissions-per-capita',
        countries: ['World', 'United States', 'China', 'Germany', 'India'],
        unit: 'tonnes',
        frequency: 'annual',
        tags: ['#climate', '#emissions', '#co2'],
        webUrl: 'https://ourworldindata.org/grapher/co-emissions-per-capita',
        source: 'directory',
    },
    {
        id: 'dir_owid_annual_co2',
        adapter: 'owid',
        title: 'Annual CO2 Emissions (tonnes)',
        description: 'Total annual carbon dioxide emissions by country',
        category: 'Climate',
        provider: 'OWID',
        dataset: 'annual-co2-emissions-per-country',
        countries: ['World', 'United States', 'China', 'India', 'European Union (27)'],
        unit: 'tonnes',
        frequency: 'annual',
        tags: ['#climate', '#emissions', '#co2'],
        webUrl: 'https://ourworldindata.org/grapher/annual-co2-emissions-per-country',
        source: 'directory',
    },
    {
        id: 'dir_owid_temp_anomaly',
        adapter: 'owid',
        title: 'Global Temperature Anomaly (°C)',
        description: 'Global average surface temperature anomaly relative to 1961–1990 baseline',
        category: 'Climate',
        provider: 'OWID',
        dataset: 'temperature-anomaly',
        countries: ['Global', 'Northern Hemisphere', 'Southern Hemisphere'],
        unit: 'index',
        frequency: 'annual',
        tags: ['#climate', '#temperature'],
        webUrl: 'https://ourworldindata.org/grapher/temperature-anomaly',
        source: 'directory',
    },
    {
        id: 'dir_owid_gdp_pc',
        adapter: 'owid',
        title: 'GDP per Capita (PPP, International-$)',
        description: 'Gross domestic product per person adjusted for inflation and purchasing power',
        category: 'Economy',
        provider: 'OWID',
        dataset: 'gdp-per-capita-worldbank',
        countries: ['World', 'United States', 'China', 'Germany', 'India'],
        unit: 'usd',
        frequency: 'annual',
        tags: ['#economy', '#gdp'],
        webUrl: 'https://ourworldindata.org/grapher/gdp-per-capita-worldbank',
        source: 'directory',
    },
    {
        id: 'dir_owid_inflation',
        adapter: 'owid',
        title: 'Annual Consumer Price Inflation (%)',
        description: 'World Bank consumer price inflation rate by country',
        category: 'Economy',
        provider: 'OWID',
        dataset: 'inflation-of-consumer-prices',
        countries: ['United States', 'Germany', 'United Kingdom', 'Japan', 'Brazil'],
        unit: 'percent',
        frequency: 'annual',
        tags: ['#economy', '#inflation'],
        webUrl: 'https://ourworldindata.org/grapher/inflation-of-consumer-prices',
        source: 'directory',
    },
    {
        id: 'dir_owid_trade_gdp',
        adapter: 'owid',
        title: 'Trade as a Share of GDP (%)',
        description: 'Sum of exports and imports of goods and services measured as a share of GDP',
        category: 'Economy',
        provider: 'OWID',
        dataset: 'trade-as-share-of-gdp',
        countries: ['World', 'United States', 'China', 'Germany'],
        unit: 'percent',
        frequency: 'annual',
        tags: ['#economy', '#trade'],
        webUrl: 'https://ourworldindata.org/grapher/trade-as-share-of-gdp',
        source: 'directory',
    },
    {
        id: 'dir_owid_life_exp',
        adapter: 'owid',
        title: 'Life Expectancy at Birth (years)',
        description: 'Period life expectancy at birth by country',
        category: 'Health',
        provider: 'OWID',
        dataset: 'life-expectancy',
        countries: ['World', 'United States', 'China', 'Japan', 'Germany'],
        unit: 'index',
        frequency: 'annual',
        tags: ['#health', '#demographics'],
        webUrl: 'https://ourworldindata.org/grapher/life-expectancy',
        source: 'directory',
    },
    {
        id: 'dir_owid_child_mortality',
        adapter: 'owid',
        title: 'Child Mortality Rate (%)',
        description: 'Share of newborns who die before reaching age 5',
        category: 'Health',
        provider: 'OWID',
        dataset: 'child-mortality',
        countries: ['World', 'United States', 'India', 'Nigeria'],
        unit: 'percent',
        frequency: 'annual',
        tags: ['#health', '#demographics'],
        webUrl: 'https://ourworldindata.org/grapher/child-mortality',
        source: 'directory',
    },
    {
        id: 'dir_owid_population',
        adapter: 'owid',
        title: 'Population by Country',
        description: 'Long-run historical and UN population estimates',
        category: 'Demographics',
        provider: 'OWID',
        dataset: 'population',
        countries: ['World', 'China', 'India', 'United States', 'Nigeria'],
        unit: 'count',
        frequency: 'annual',
        tags: ['#demographics', '#population'],
        webUrl: 'https://ourworldindata.org/grapher/population',
        source: 'directory',
    },
    {
        id: 'dir_owid_fertility',
        adapter: 'owid',
        title: 'Total Fertility Rate (births per woman)',
        description: 'Average number of live births per woman',
        category: 'Demographics',
        provider: 'OWID',
        dataset: 'children-per-woman-un',
        countries: ['World', 'United States', 'China', 'South Korea', 'India'],
        unit: 'index',
        frequency: 'annual',
        tags: ['#demographics', '#fertility'],
        webUrl: 'https://ourworldindata.org/grapher/children-per-woman-un',
        source: 'directory',
    },
    {
        id: 'dir_owid_internet',
        adapter: 'owid',
        title: 'Share of Population Using the Internet (%)',
        description: 'Individuals using the internet as a percentage of total population',
        category: 'Technology',
        provider: 'OWID',
        dataset: 'share-of-individuals-using-the-internet',
        countries: ['World', 'United States', 'China', 'India', 'Brazil'],
        unit: 'percent',
        frequency: 'annual',
        tags: ['#technology', '#internet'],
        webUrl: 'https://ourworldindata.org/grapher/share-of-individuals-using-the-internet',
        source: 'directory',
    },
    {
        id: 'dir_owid_ev_share',
        adapter: 'owid',
        title: 'Electric Car Share of New Sales (%)',
        description: 'Share of new car sales that are battery-electric or plug-in hybrid',
        category: 'Technology',
        provider: 'OWID',
        dataset: 'electric-car-sales-share',
        countries: ['World', 'Norway', 'China', 'United States', 'Germany'],
        unit: 'percent',
        frequency: 'annual',
        tags: ['#technology', '#ev', '#energy'],
        webUrl: 'https://ourworldindata.org/grapher/electric-car-sales-share',
        source: 'directory',
    },
    {
        id: 'dir_owid_rd_gdp',
        adapter: 'owid',
        title: 'R&D Expenditure as Share of GDP (%)',
        description: 'Gross domestic spending on research and development as a share of GDP',
        category: 'Technology',
        provider: 'OWID',
        dataset: 'research-spending-gdp',
        countries: ['United States', 'China', 'South Korea', 'Germany', 'Japan'],
        unit: 'percent',
        frequency: 'annual',
        tags: ['#technology', '#economy', '#rd'],
        webUrl: 'https://ourworldindata.org/grapher/research-spending-gdp',
        source: 'directory',
    },
];
export const CURATED_GDELT_TOPICS = [
    {
        id: 'dir_gdelt_inflation',
        adapter: 'gdelt',
        title: 'Global Media Attention: Inflation & Recession',
        description: 'Daily article volume matching inflation or recession coverage',
        category: 'Macro',
        provider: 'GDELT',
        dataset: 'doc-v2',
        series: 'inflation OR recession',
        unit: 'articles',
        frequency: 'daily',
        tags: ['#media-attention', '#inflation', '#macro'],
        webUrl: getEntryWebUrl({ adapter: 'gdelt', series: 'inflation OR recession' }),
        source: 'directory',
    },
    {
        id: 'dir_gdelt_central_bank',
        adapter: 'gdelt',
        title: 'Global Media Attention: Central Banks & Rates',
        description: 'Daily article volume covering central bank policy and interest rates',
        category: 'Macro',
        provider: 'GDELT',
        dataset: 'doc-v2',
        series: '"central bank" OR "interest rate"',
        unit: 'articles',
        frequency: 'daily',
        tags: ['#media-attention', '#rates', '#macro'],
        webUrl: getEntryWebUrl({ adapter: 'gdelt', series: '"central bank" OR "interest rate"' }),
        source: 'directory',
    },
    {
        id: 'dir_gdelt_ai_chips',
        adapter: 'gdelt',
        title: 'AI & Semiconductor Supply Attention',
        description: 'Daily news volume on semiconductors, foundries, and AI chips',
        category: 'Tech & AI',
        provider: 'GDELT',
        dataset: 'doc-v2',
        series: 'semiconductor OR foundry OR "AI chip"',
        unit: 'articles',
        frequency: 'daily',
        tags: ['#media-attention', '#ai', '#semiconductors'],
        webUrl: getEntryWebUrl({ adapter: 'gdelt', series: 'semiconductor OR foundry OR "AI chip"' }),
        source: 'directory',
    },
    {
        id: 'dir_gdelt_ai_tone',
        adapter: 'gdelt',
        title: 'Media Sentiment Tone: Artificial Intelligence',
        description: 'Average GDELT news tone (negative to positive) for artificial intelligence articles',
        category: 'Tech & AI',
        provider: 'GDELT',
        dataset: 'doc-v2',
        series: '"artificial intelligence" OR "generative AI"',
        unit: 'tone',
        frequency: 'daily',
        tags: ['#media-tone', '#ai', '#sentiment'],
        webUrl: getEntryWebUrl({ adapter: 'gdelt', series: '"artificial intelligence" OR "generative AI"' }),
        source: 'directory',
    },
    {
        id: 'dir_gdelt_energy_shipping',
        adapter: 'gdelt',
        title: 'Oil & Maritime Shipping Disruption',
        description: 'Global news volume covering oil supply, tankers, and shipping lanes',
        category: 'Energy',
        provider: 'GDELT',
        dataset: 'doc-v2',
        series: '"crude oil" OR "shipping lane" OR tanker',
        unit: 'articles',
        frequency: 'daily',
        tags: ['#media-attention', '#energy', '#shipping'],
        webUrl: getEntryWebUrl({ adapter: 'gdelt', series: '"crude oil" OR "shipping lane" OR tanker' }),
        source: 'directory',
    },
    {
        id: 'dir_gdelt_tariffs',
        adapter: 'gdelt',
        title: 'Trade Tariffs & Export Controls',
        description: 'Daily news coverage of tariffs, sanctions, and export controls',
        category: 'Geopolitics',
        provider: 'GDELT',
        dataset: 'doc-v2',
        series: 'tariff OR "export control" OR "trade war"',
        unit: 'articles',
        frequency: 'daily',
        tags: ['#media-attention', '#trade', '#geopolitics'],
        webUrl: getEntryWebUrl({ adapter: 'gdelt', series: 'tariff OR "export control" OR "trade war"' }),
        source: 'directory',
    },
    {
        id: 'dir_gdelt_grid_power',
        adapter: 'gdelt',
        title: 'Power Grid & Data Center Energy Demand',
        description: 'Daily news attention on electrical grids, blackouts, and data center power',
        category: 'Energy',
        provider: 'GDELT',
        dataset: 'doc-v2',
        series: '"power grid" OR "data center" electricity',
        unit: 'articles',
        frequency: 'daily',
        tags: ['#media-attention', '#energy', '#infrastructure'],
        webUrl: getEntryWebUrl({ adapter: 'gdelt', series: '"power grid" OR "data center" electricity' }),
        source: 'directory',
    },
    {
        id: 'dir_gdelt_climate_extreme',
        adapter: 'gdelt',
        title: 'Extreme Weather & Climate Events',
        description: 'Daily coverage of heatwaves, wildfires, floods, and droughts',
        category: 'Climate',
        provider: 'GDELT',
        dataset: 'doc-v2',
        series: 'heatwave OR wildfire OR drought OR flood',
        unit: 'articles',
        frequency: 'daily',
        tags: ['#media-attention', '#climate', '#weather'],
        webUrl: getEntryWebUrl({ adapter: 'gdelt', series: 'heatwave OR wildfire OR drought OR flood' }),
        source: 'directory',
    },
    {
        id: 'dir_gdelt_cyber',
        adapter: 'gdelt',
        title: 'Cyberattacks & Ransomware Incidents',
        description: 'Global media volume covering ransomware and major cyber incidents',
        category: 'Geopolitics',
        provider: 'GDELT',
        dataset: 'doc-v2',
        series: 'ransomware OR cyberattack OR "data breach"',
        unit: 'articles',
        frequency: 'daily',
        tags: ['#media-attention', '#security', '#cyber'],
        webUrl: getEntryWebUrl({ adapter: 'gdelt', series: 'ransomware OR cyberattack OR "data breach"' }),
        source: 'directory',
    },
    {
        id: 'dir_gdelt_markets_tone',
        adapter: 'gdelt',
        title: 'Media Sentiment Tone: Financial Markets',
        description: 'Average news sentiment tone around stock market and bond market coverage',
        category: 'Markets',
        provider: 'GDELT',
        dataset: 'doc-v2',
        series: '"stock market" OR "bond market"',
        unit: 'tone',
        frequency: 'daily',
        tags: ['#media-tone', '#markets', '#sentiment'],
        webUrl: getEntryWebUrl({ adapter: 'gdelt', series: '"stock market" OR "bond market"' }),
        source: 'directory',
    },
];
export const CURATED_STOCK_SERIES = [
    {
        id: 'dir_stk_spy',
        adapter: 'stocks',
        title: 'SPDR S&P 500 ETF Trust (SPY)',
        description: 'US large-cap equity benchmark ETF',
        category: 'Indices & ETFs',
        provider: 'Yahoo Finance',
        dataset: 'equities',
        series: 'SPY',
        unit: 'usd',
        frequency: 'daily',
        tags: ['#equities', '#markets', '#us'],
        webUrl: 'https://finance.yahoo.com/quote/SPY',
        source: 'directory',
    },
    {
        id: 'dir_stk_qqq',
        adapter: 'stocks',
        title: 'Invesco QQQ Trust (QQQ)',
        description: 'Nasdaq-100 large-cap growth & technology ETF',
        category: 'Indices & ETFs',
        provider: 'Yahoo Finance',
        dataset: 'equities',
        series: 'QQQ',
        unit: 'usd',
        frequency: 'daily',
        tags: ['#equities', '#tech', '#markets'],
        webUrl: 'https://finance.yahoo.com/quote/QQQ',
        source: 'directory',
    },
    {
        id: 'dir_stk_iwm',
        adapter: 'stocks',
        title: 'iShares Russell 2000 ETF (IWM)',
        description: 'US small-cap equities benchmark ETF',
        category: 'Indices & ETFs',
        provider: 'Yahoo Finance',
        dataset: 'equities',
        series: 'IWM',
        unit: 'usd',
        frequency: 'daily',
        tags: ['#equities', '#small-cap', '#us'],
        webUrl: 'https://finance.yahoo.com/quote/IWM',
        source: 'directory',
    },
    {
        id: 'dir_stk_vix',
        adapter: 'stocks',
        title: 'CBOE Volatility Index (^VIX)',
        description: '30-day implied volatility of S&P 500 index options',
        category: 'Indices & ETFs',
        provider: 'Yahoo Finance',
        dataset: 'equities',
        series: '^VIX',
        unit: 'index',
        frequency: 'daily',
        tags: ['#volatility', '#risk', '#markets'],
        webUrl: 'https://finance.yahoo.com/quote/%5EVIX',
        source: 'directory',
    },
    {
        id: 'dir_stk_nvda',
        adapter: 'stocks',
        title: 'NVIDIA Corporation (NVDA)',
        description: 'GPUs, AI data center accelerators, and accelerated computing',
        category: 'Tech & AI',
        provider: 'Yahoo Finance',
        dataset: 'equities',
        series: 'NVDA',
        unit: 'usd',
        frequency: 'daily',
        tags: ['#equities', '#semiconductors', '#ai'],
        webUrl: 'https://finance.yahoo.com/quote/NVDA',
        source: 'directory',
    },
    {
        id: 'dir_stk_tsm',
        adapter: 'stocks',
        title: 'Taiwan Semiconductor Manufacturing (TSM)',
        description: 'Leading global semiconductor foundry ADR',
        category: 'Tech & AI',
        provider: 'Yahoo Finance',
        dataset: 'equities',
        series: 'TSM',
        unit: 'usd',
        frequency: 'daily',
        tags: ['#equities', '#semiconductors', '#supply-chain'],
        webUrl: 'https://finance.yahoo.com/quote/TSM',
        source: 'directory',
    },
    {
        id: 'dir_stk_msft',
        adapter: 'stocks',
        title: 'Microsoft Corporation (MSFT)',
        description: 'Cloud infrastructure, enterprise software, and AI platforms',
        category: 'Tech & AI',
        provider: 'Yahoo Finance',
        dataset: 'equities',
        series: 'MSFT',
        unit: 'usd',
        frequency: 'daily',
        tags: ['#equities', '#tech', '#ai'],
        webUrl: 'https://finance.yahoo.com/quote/MSFT',
        source: 'directory',
    },
    {
        id: 'dir_stk_aapl',
        adapter: 'stocks',
        title: 'Apple Inc. (AAPL)',
        description: 'Consumer hardware, silicon, and services',
        category: 'Tech & AI',
        provider: 'Yahoo Finance',
        dataset: 'equities',
        series: 'AAPL',
        unit: 'usd',
        frequency: 'daily',
        tags: ['#equities', '#tech'],
        webUrl: 'https://finance.yahoo.com/quote/AAPL',
        source: 'directory',
    },
    {
        id: 'dir_stk_googl',
        adapter: 'stocks',
        title: 'Alphabet Inc. (GOOGL)',
        description: 'Search, cloud computing, and AI research',
        category: 'Tech & AI',
        provider: 'Yahoo Finance',
        dataset: 'equities',
        series: 'GOOGL',
        unit: 'usd',
        frequency: 'daily',
        tags: ['#equities', '#tech', '#ai'],
        webUrl: 'https://finance.yahoo.com/quote/GOOGL',
        source: 'directory',
    },
    {
        id: 'dir_stk_tlt',
        adapter: 'stocks',
        title: 'iShares 20+ Year Treasury Bond ETF (TLT)',
        description: 'Long-duration US Treasury bond price proxy',
        category: 'Bonds & Commodities',
        provider: 'Yahoo Finance',
        dataset: 'equities',
        series: 'TLT',
        unit: 'usd',
        frequency: 'daily',
        tags: ['#bonds', '#rates', '#markets'],
        webUrl: 'https://finance.yahoo.com/quote/TLT',
        source: 'directory',
    },
    {
        id: 'dir_stk_gld',
        adapter: 'stocks',
        title: 'SPDR Gold Shares (GLD)',
        description: 'Physical gold bullion ETF',
        category: 'Bonds & Commodities',
        provider: 'Yahoo Finance',
        dataset: 'equities',
        series: 'GLD',
        unit: 'usd',
        frequency: 'daily',
        tags: ['#gold', '#commodities', '#markets'],
        webUrl: 'https://finance.yahoo.com/quote/GLD',
        source: 'directory',
    },
    {
        id: 'dir_stk_xom',
        adapter: 'stocks',
        title: 'Exxon Mobil Corp. (XOM)',
        description: 'Integrated oil, gas, and energy producer',
        category: 'Energy & Macro',
        provider: 'Yahoo Finance',
        dataset: 'equities',
        series: 'XOM',
        unit: 'usd',
        frequency: 'daily',
        tags: ['#equities', '#energy', '#oil'],
        webUrl: 'https://finance.yahoo.com/quote/XOM',
        source: 'directory',
    },
    {
        id: 'dir_stk_jpm',
        adapter: 'stocks',
        title: 'JPMorgan Chase & Co. (JPM)',
        description: 'US money-center banking & financial services',
        category: 'Financials',
        provider: 'Yahoo Finance',
        dataset: 'equities',
        series: 'JPM',
        unit: 'usd',
        frequency: 'daily',
        tags: ['#equities', '#financials', '#macro'],
        webUrl: 'https://finance.yahoo.com/quote/JPM',
        source: 'directory',
    },
    {
        id: 'dir_stk_btc',
        adapter: 'stocks',
        title: 'Bitcoin USD (BTC-USD)',
        description: 'Bitcoin spot market price in USD',
        category: 'Crypto',
        provider: 'Yahoo Finance',
        dataset: 'equities',
        series: 'BTC-USD',
        unit: 'usd',
        frequency: 'daily',
        tags: ['#crypto', '#markets'],
        webUrl: 'https://finance.yahoo.com/quote/BTC-USD',
        source: 'directory',
    },
];
export const CURATED_CONFIDENCE_MARKETS = [
    {
        id: 'dir_cm_manifold_agi',
        adapter: 'manifold',
        title: 'Manifold: Will we get AGI before 2030?',
        description: 'Crowd-implied probability on Manifold Markets (CORS-native)',
        category: 'Tech & AI',
        provider: 'Manifold',
        dataset: 'manifold-markets',
        series: 'will-we-get-agi-before-2030',
        unit: 'probability',
        frequency: 'hourly',
        tags: ['#confidence', '#prediction-market', '#ai', '#manifold'],
        webUrl: 'https://manifold.markets/will-we-get-agi-before-2030',
        source: 'directory',
    },
    {
        id: 'dir_cm_poly_recession',
        adapter: 'polymarket',
        title: 'Polymarket: US Recession Implied Probability',
        description: 'Market-implied probability for US recession contract on Polymarket',
        category: 'Macro',
        provider: 'Polymarket',
        dataset: 'polymarket',
        series: 'us-recession-in-2026',
        unit: 'probability',
        frequency: 'hourly',
        tags: ['#confidence', '#prediction-market', '#recession', '#polymarket'],
        webUrl: 'https://polymarket.com/event/us-recession-in-2026',
        source: 'directory',
    },
    {
        id: 'dir_cm_kalshi_recession',
        adapter: 'kalshi',
        title: 'Kalshi: US Recession Contract (KXRECESSION-27)',
        description: 'CFTC-regulated exchange contract on US recession',
        category: 'Macro',
        provider: 'Kalshi',
        dataset: 'economics',
        series: 'KXRECESSION-27',
        unit: 'probability',
        frequency: 'hourly',
        tags: ['#confidence', '#prediction-market', '#recession', '#kalshi'],
        webUrl: 'https://kalshi.com/markets/KXRECESSION-27',
        source: 'directory',
    },
    {
        id: 'dir_cm_kalshi_cpi',
        adapter: 'kalshi',
        title: 'Kalshi: US CPI Above 3.0% (KXCPI-26DEC-T3.0)',
        description: 'CFTC-regulated contract on next headline US CPI release',
        category: 'Inflation',
        provider: 'Kalshi',
        dataset: 'economics',
        series: 'KXCPI-26DEC-T3.0',
        unit: 'probability',
        frequency: 'hourly',
        tags: ['#confidence', '#prediction-market', '#inflation', '#kalshi'],
        webUrl: 'https://kalshi.com/markets/KXCPI-26DEC-T3.0',
        source: 'directory',
    },
];
function inferDbnomicsFrequency(raw) {
    const f = (raw || '').toLowerCase();
    if (f.includes('day') || f === 'd' || f === 'daily' || f === 'b')
        return 'daily';
    if (f.includes('quarter') || f === 'q' || f === 'quarterly')
        return 'quarterly';
    if (f.includes('annual') || f === 'a' || f === 'y' || f === 'yearly')
        return 'annual';
    return 'monthly';
}
function parseSimpleCsv(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2)
        return [];
    const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',');
        if (cols.length < headers.length)
            continue;
        const row = {};
        for (let j = 0; j < headers.length; j++) {
            row[headers[j]] = (cols[j] ?? '').trim().replace(/^"|"$/g, '');
        }
        rows.push(row);
    }
    return rows;
}
export async function listDbnomicsProviders(fetchImpl = globalThis.fetch.bind(globalThis), signal) {
    try {
        const res = await fetchImpl('https://api.db.nomics.world/v22/providers', { signal });
        if (!res.ok)
            throw new Error(`HTTP ${res.status}`);
        const json = (await res.json());
        const docs = json.providers?.docs ?? [];
        if (docs.length === 0)
            throw new Error('Empty providers list');
        const providers = docs
            .filter((d) => Boolean(d.code))
            .map((d) => ({
            code: String(d.code),
            name: d.name || String(d.code),
            website: d.website,
            description: d.description,
        }));
        return { providers, source: 'live' };
    }
    catch {
        return { providers: CURATED_DBNOMICS_PROVIDERS, source: 'directory' };
    }
}
export async function listDbnomicsDatasets(provider, query = '', fetchImpl = globalThis.fetch.bind(globalThis), signal) {
    const cleanProvider = provider.trim();
    const q = query.trim();
    try {
        const url = q
            ? `https://api.db.nomics.world/v22/datasets/${encodeURIComponent(cleanProvider)}?q=${encodeURIComponent(q)}&limit=40`
            : `https://api.db.nomics.world/v22/datasets/${encodeURIComponent(cleanProvider)}?limit=40`;
        const res = await fetchImpl(url, { signal });
        if (!res.ok)
            throw new Error(`HTTP ${res.status}`);
        const json = (await res.json());
        const docs = json.datasets?.docs ?? [];
        const datasets = docs
            .filter((d) => Boolean(d.code))
            .map((d) => ({
            provider: cleanProvider,
            code: String(d.code),
            name: d.name || String(d.code),
            nbSeries: typeof d.nb_series === 'number' ? d.nb_series : undefined,
            webUrl: `https://db.nomics.world/${encodeURIComponent(cleanProvider)}/${encodeURIComponent(String(d.code))}`,
        }));
        return { datasets, source: 'live' };
    }
    catch {
        const seen = new Map();
        for (const item of CURATED_DBNOMICS_SERIES) {
            if (cleanProvider && item.provider.toLowerCase() !== cleanProvider.toLowerCase())
                continue;
            if (q && !`${item.dataset} ${item.title} ${item.description ?? ''}`.toLowerCase().includes(q.toLowerCase())) {
                continue;
            }
            const key = `${item.provider}/${item.dataset}`;
            if (!seen.has(key)) {
                seen.set(key, {
                    provider: item.provider,
                    code: item.dataset,
                    name: `${item.provider} ${item.dataset} (${item.category})`,
                    webUrl: `https://db.nomics.world/${encodeURIComponent(item.provider)}/${encodeURIComponent(item.dataset)}`,
                });
            }
        }
        return {
            datasets: Array.from(seen.values()),
            source: 'directory',
            notice: 'Live DBnomics dataset listing unavailable — showing built-in directory.',
        };
    }
}
export async function listDbnomicsSeries(provider, dataset, query = '', fetchImpl = globalThis.fetch.bind(globalThis), signal) {
    const cleanProvider = provider.trim();
    const cleanDataset = dataset.trim();
    const q = query.trim();
    try {
        const params = new URLSearchParams({ limit: '30', observations: '0' });
        if (q)
            params.set('q', q);
        const url = `https://api.db.nomics.world/v22/series/${encodeURIComponent(cleanProvider)}/${encodeURIComponent(cleanDataset)}?${params.toString()}`;
        const res = await fetchImpl(url, { signal });
        if (!res.ok)
            throw new Error(`HTTP ${res.status}`);
        const json = (await res.json());
        const docs = json.series?.docs ?? [];
        const items = docs
            .filter((d) => Boolean(d.series_code))
            .map((d) => {
            const p = d.provider_code || cleanProvider;
            const ds = d.dataset_code || cleanDataset;
            const sc = String(d.series_code);
            return {
                id: `live_db_${p}_${ds}_${sc}`,
                adapter: 'dbnomics',
                title: d.series_name || `${p}/${ds}/${sc}`,
                description: `${p} · ${ds} · ${sc}`,
                category: p,
                provider: p,
                dataset: ds,
                series: sc,
                unit: 'index',
                frequency: inferDbnomicsFrequency(d['@frequency']),
                tags: [`#${p.toLowerCase()}`, '#dbnomics', '#custom'],
                webUrl: getEntryWebUrl({ adapter: 'dbnomics', provider: p, dataset: ds, series: sc }),
                source: 'live',
            };
        });
        return {
            items,
            source: 'live',
            total: json.series?.num_found ?? items.length,
        };
    }
    catch {
        const filtered = CURATED_DBNOMICS_SERIES.filter((item) => {
            if (cleanProvider && item.provider.toLowerCase() !== cleanProvider.toLowerCase())
                return false;
            if (cleanDataset && item.dataset.toLowerCase() !== cleanDataset.toLowerCase())
                return false;
            if (q) {
                const hay = `${item.title} ${item.description ?? ''} ${item.series ?? ''} ${item.tags.join(' ')}`.toLowerCase();
                if (!hay.includes(q.toLowerCase()))
                    return false;
            }
            return true;
        });
        return {
            items: filtered,
            source: 'directory',
            total: filtered.length,
            notice: 'Live DBnomics series listing unavailable — showing built-in directory.',
        };
    }
}
export async function discoverSeries(opts, fetchImpl = globalThis.fetch.bind(globalThis), signal) {
    const q = (opts.query ?? '').trim();
    const cat = (opts.category ?? '').trim();
    if (opts.adapter === 'dbnomics') {
        // If both provider & dataset are specified, list/search series within that dataset
        if (opts.provider?.trim() && opts.dataset?.trim()) {
            return listDbnomicsSeries(opts.provider, opts.dataset, q, fetchImpl, signal);
        }
        // If a search query is given, hit DBnomics live search endpoint
        if (q) {
            try {
                const providerFilter = opts.provider?.trim();
                const url = `https://api.db.nomics.world/v22/search?q=${encodeURIComponent(providerFilter ? `${providerFilter} ${q}` : q)}&limit=25`;
                const res = await fetchImpl(url, { signal });
                if (!res.ok)
                    throw new Error(`HTTP ${res.status}`);
                const json = (await res.json());
                const docs = (json.results?.docs ?? []).filter((d) => d.provider_code && d.code);
                // For dataset search hits, fetch top 2 series from top datasets or return dataset-level items
                const topDatasets = docs.slice(0, 6);
                const seriesBatches = await Promise.all(topDatasets.map(async (d) => {
                    const p = String(d.provider_code);
                    const ds = String(d.code);
                    try {
                        const sRes = await listDbnomicsSeries(p, ds, q, fetchImpl, signal);
                        if (sRes.source === 'live' && sRes.items.length > 0) {
                            return sRes.items.slice(0, 4);
                        }
                    }
                    catch {
                        // ignore individual dataset failures
                    }
                    return [
                        {
                            id: `live_db_ds_${p}_${ds}`,
                            adapter: 'dbnomics',
                            title: d.name || `${p}/${ds}`,
                            description: `Dataset ${p}/${ds}${d.nb_series ? ` · ${d.nb_series.toLocaleString()} series` : ''} — click Browse to pick a series`,
                            category: p,
                            provider: p,
                            dataset: ds,
                            series: '',
                            unit: 'index',
                            frequency: 'monthly',
                            tags: [`#${p.toLowerCase()}`, '#dbnomics'],
                            webUrl: getEntryWebUrl({ adapter: 'dbnomics', provider: p, dataset: ds }),
                            source: 'live',
                        },
                    ];
                }));
                const items = seriesBatches.flat();
                if (items.length > 0) {
                    return {
                        items,
                        source: 'live',
                        total: json.results?.num_found ?? items.length,
                    };
                }
            }
            catch {
                // Fall through to curated directory
            }
        }
        const filtered = CURATED_DBNOMICS_SERIES.filter((item) => {
            if (opts.provider?.trim() && item.provider.toLowerCase() !== opts.provider.trim().toLowerCase())
                return false;
            if (cat && cat !== 'All' && item.category.toLowerCase() !== cat.toLowerCase())
                return false;
            if (q) {
                const hay = `${item.title} ${item.description ?? ''} ${item.provider} ${item.dataset} ${item.series ?? ''} ${item.tags.join(' ')}`.toLowerCase();
                if (!hay.includes(q.toLowerCase()))
                    return false;
            }
            return true;
        });
        return {
            items: filtered,
            source: 'directory',
            total: filtered.length,
            notice: q ? 'Showing matching entries from built-in DBnomics directory.' : undefined,
        };
    }
    if (opts.adapter === 'owid') {
        const dirFiltered = CURATED_OWID_SERIES.filter((item) => {
            if (cat && cat !== 'All' && item.category.toLowerCase() !== cat.toLowerCase())
                return false;
            if (q) {
                const hay = `${item.title} ${item.description ?? ''} ${item.dataset} ${item.category} ${item.tags.join(' ')}`.toLowerCase();
                if (!hay.includes(q.toLowerCase()))
                    return false;
            }
            return true;
        });
        if (q) {
            try {
                const url = `https://ourworldindata.org/api/search?q=${encodeURIComponent(q)}&type=charts&hitsPerPage=15`;
                const res = await fetchImpl(url, { signal });
                if (res.ok) {
                    const json = (await res.json());
                    const hits = json.results ?? json.hits ?? [];
                    const liveItems = hits
                        .filter((h) => Boolean(h.slug))
                        .map((h) => {
                        const slug = String(h.slug);
                        return {
                            id: `live_owid_${slug}`,
                            adapter: 'owid',
                            title: h.title || slug,
                            description: h.subtitle || `OWID Grapher chart (${slug})`,
                            category: 'Live Search',
                            provider: 'OWID',
                            dataset: slug,
                            countries: ['World', 'United States', 'China', 'Germany'],
                            unit: 'index',
                            frequency: 'annual',
                            tags: ['#owid', '#custom'],
                            webUrl: getEntryWebUrl({ adapter: 'owid', dataset: slug }),
                            source: 'live',
                        };
                    });
                    if (liveItems.length > 0) {
                        const seenSlugs = new Set(liveItems.map((i) => i.dataset));
                        const merged = [...liveItems, ...dirFiltered.filter((i) => !seenSlugs.has(i.dataset))];
                        return {
                            items: merged,
                            source: dirFiltered.length > 0 ? 'mixed' : 'live',
                            total: merged.length,
                        };
                    }
                }
            }
            catch {
                // OWID search endpoint may block CORS in browser; fall back seamlessly to curated directory
            }
        }
        return {
            items: dirFiltered,
            source: 'directory',
            total: dirFiltered.length,
            notice: q && dirFiltered.length === 0
                ? `No built-in OWID chart matched "${q}". You can still paste any Grapher slug directly from ourworldindata.org/charts and preview it.`
                : undefined,
        };
    }
    if (opts.adapter === 'stocks') {
        const dirFiltered = CURATED_STOCK_SERIES.filter((item) => {
            if (cat && cat !== 'All' && item.category.toLowerCase() !== cat.toLowerCase())
                return false;
            if (q) {
                const hay = `${item.title} ${item.description ?? ''} ${item.series ?? ''} ${item.category} ${item.tags.join(' ')}`.toLowerCase();
                if (!hay.includes(q.toLowerCase()))
                    return false;
            }
            return true;
        });
        if (q) {
            try {
                const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=15&newsCount=0`;
                const res = await fetchImpl(url, { signal });
                if (res.ok) {
                    const json = (await res.json());
                    const liveItems = (json.quotes ?? [])
                        .filter((qt) => Boolean(qt.symbol))
                        .map((qt) => {
                        const sym = String(qt.symbol).toUpperCase();
                        const isIndex = qt.quoteType === 'INDEX' || sym.startsWith('^');
                        return {
                            id: `live_stk_${sym}`,
                            adapter: 'stocks',
                            title: `${qt.longname || qt.shortname || sym} (${sym})`,
                            description: `${qt.quoteType || 'EQUITY'}${qt.exchDisp ? ` · ${qt.exchDisp}` : ''}`,
                            category: qt.quoteType || 'Equity',
                            provider: 'Yahoo Finance',
                            dataset: 'equities',
                            series: sym,
                            unit: isIndex ? 'index' : 'usd',
                            frequency: 'daily',
                            tags: ['#equities', '#markets', `#${sym.toLowerCase().replace(/[^a-z0-9]/g, '')}`],
                            webUrl: getEntryWebUrl({ adapter: 'stocks', series: sym }),
                            source: 'live',
                        };
                    });
                    if (liveItems.length > 0) {
                        const seen = new Set(liveItems.map((i) => i.series));
                        const merged = [...liveItems, ...dirFiltered.filter((i) => !seen.has(i.series))];
                        return {
                            items: merged,
                            source: dirFiltered.length > 0 ? 'mixed' : 'live',
                            total: merged.length,
                        };
                    }
                }
            }
            catch {
                // Fall back to curated directory + direct symbol entry
            }
            // If user typed a ticker-like string not in directory, offer it directly for preview
            if (/^[A-Za-z^][A-Za-z0-9.\-^]{0,11}$/.test(q) && !dirFiltered.some((i) => i.series?.toUpperCase() === q.toUpperCase())) {
                const sym = q.toUpperCase();
                const directItem = {
                    id: `dir_stk_direct_${sym}`,
                    adapter: 'stocks',
                    title: `${sym} Market Price`,
                    description: `Custom ticker lookup (${sym}) via Yahoo Finance / Stooq`,
                    category: 'Direct Ticker',
                    provider: 'Yahoo Finance',
                    dataset: 'equities',
                    series: sym,
                    unit: sym.startsWith('^') ? 'index' : 'usd',
                    frequency: 'daily',
                    tags: ['#equities', '#markets'],
                    webUrl: getEntryWebUrl({ adapter: 'stocks', series: sym }),
                    source: 'directory',
                };
                return {
                    items: [directItem, ...dirFiltered],
                    source: 'directory',
                    total: dirFiltered.length + 1,
                };
            }
        }
        return {
            items: dirFiltered,
            source: 'directory',
            total: dirFiltered.length,
        };
    }
    if (opts.adapter === 'manifold') {
        try {
            const url = q
                ? `https://api.manifold.markets/v0/search-markets?term=${encodeURIComponent(q)}&filter=open&contractType=BINARY&sort=liquidity&limit=20`
                : `https://api.manifold.markets/v0/search-markets?filter=open&contractType=BINARY&sort=liquidity&limit=20`;
            const res = await fetchImpl(url, { signal });
            if (res.ok) {
                const markets = (await res.json());
                const liveItems = markets
                    .filter((m) => Boolean(m.slug || m.id) && typeof m.probability === 'number')
                    .map((m) => {
                    const slug = String(m.slug || m.id);
                    const pct = `${Math.round((m.probability ?? 0) * 100)}%`;
                    return {
                        id: `live_manifold_${slug}`,
                        adapter: 'manifold',
                        title: m.question || slug,
                        description: `Current probability: ${pct} · Liquidity: ${Math.round(m.totalLiquidity ?? 0).toLocaleString()} · Vol: ${Math.round(m.volume ?? 0).toLocaleString()}`,
                        category: 'Manifold',
                        provider: 'Manifold',
                        dataset: 'manifold-markets',
                        series: slug,
                        unit: 'probability',
                        frequency: 'hourly',
                        tags: ['#confidence', '#prediction-market', '#manifold'],
                        webUrl: m.url || getEntryWebUrl({ adapter: 'manifold', series: slug }),
                        source: 'live',
                    };
                });
                if (liveItems.length > 0) {
                    return {
                        items: liveItems,
                        source: 'live',
                        total: liveItems.length,
                    };
                }
            }
        }
        catch {
            // Fall back to curated directory
        }
        const filtered = CURATED_CONFIDENCE_MARKETS.filter((item) => {
            if (item.adapter !== 'manifold')
                return false;
            if (q && !`${item.title} ${item.description ?? ''} ${item.series ?? ''}`.toLowerCase().includes(q.toLowerCase())) {
                return false;
            }
            return true;
        });
        return {
            items: filtered,
            source: 'directory',
            total: filtered.length,
            notice: 'Manifold live search unavailable — showing built-in directory.',
        };
    }
    if (opts.adapter === 'polymarket') {
        try {
            const url = 'https://gamma-api.polymarket.com/markets?limit=40&active=true&closed=false&order=volumeNum&ascending=false';
            const res = await fetchImpl(url, { signal });
            if (res.ok) {
                const markets = (await res.json());
                const filteredMarkets = markets.filter((m) => {
                    if (!m.slug || !m.question)
                        return false;
                    if (!q)
                        return true;
                    return `${m.question} ${m.slug}`.toLowerCase().includes(q.toLowerCase());
                });
                const liveItems = filteredMarkets.slice(0, 20).map((m) => {
                    let pct = '';
                    try {
                        const arr = Array.isArray(m.outcomePrices) ? m.outcomePrices : JSON.parse(String(m.outcomePrices ?? '[]'));
                        const p = Number(arr[0]);
                        if (Number.isFinite(p))
                            pct = `Yes: ${Math.round(p * 100)}% · `;
                    }
                    catch {
                        // ignore
                    }
                    const slug = String(m.slug);
                    return {
                        id: `live_poly_${slug}`,
                        adapter: 'polymarket',
                        title: String(m.question),
                        description: `${pct}Vol: $${Math.round(m.volumeNum ?? 0).toLocaleString()} · Liq: $${Math.round(m.liquidityNum ?? 0).toLocaleString()}`,
                        category: 'Polymarket',
                        provider: 'Polymarket',
                        dataset: 'polymarket',
                        series: slug,
                        unit: 'probability',
                        frequency: 'hourly',
                        tags: ['#confidence', '#prediction-market', '#polymarket'],
                        webUrl: getEntryWebUrl({ adapter: 'polymarket', series: slug }),
                        source: 'live',
                    };
                });
                if (liveItems.length > 0) {
                    return {
                        items: liveItems,
                        source: 'live',
                        total: liveItems.length,
                    };
                }
            }
        }
        catch {
            // Fall back to curated directory
        }
        const filtered = CURATED_CONFIDENCE_MARKETS.filter((item) => {
            if (item.adapter !== 'polymarket')
                return false;
            if (q && !`${item.title} ${item.description ?? ''} ${item.series ?? ''}`.toLowerCase().includes(q.toLowerCase())) {
                return false;
            }
            return true;
        });
        return {
            items: filtered,
            source: 'directory',
            total: filtered.length,
            notice: 'Polymarket live listing unavailable (requires /proxy/polymarket) — showing built-in directory.',
        };
    }
    if (opts.adapter === 'kalshi') {
        try {
            const url = 'https://api.elections.kalshi.com/trade-api/v2/markets?limit=40&status=open';
            const res = await fetchImpl(url, { signal });
            if (res.ok) {
                const json = (await res.json());
                const filteredMarkets = (json.markets ?? []).filter((m) => {
                    if (!m.ticker)
                        return false;
                    if (!q)
                        return true;
                    return `${m.title ?? ''} ${m.ticker}`.toLowerCase().includes(q.toLowerCase());
                });
                const liveItems = filteredMarkets.slice(0, 20).map((m) => {
                    const ticker = String(m.ticker);
                    const pct = typeof m.last_price === 'number' ? `Last: ${m.last_price}% · ` : '';
                    return {
                        id: `live_kalshi_${ticker}`,
                        adapter: 'kalshi',
                        title: m.title || ticker,
                        description: `${pct}Vol: ${(m.volume ?? 0).toLocaleString()} · OI: ${(m.open_interest ?? 0).toLocaleString()}`,
                        category: 'Kalshi',
                        provider: 'Kalshi',
                        dataset: 'economics',
                        series: ticker,
                        unit: 'probability',
                        frequency: 'hourly',
                        tags: ['#confidence', '#prediction-market', '#kalshi'],
                        webUrl: getEntryWebUrl({ adapter: 'kalshi', series: ticker }),
                        source: 'live',
                    };
                });
                if (liveItems.length > 0) {
                    return {
                        items: liveItems,
                        source: 'live',
                        total: liveItems.length,
                    };
                }
            }
        }
        catch {
            // Fall back to curated directory
        }
        const filtered = CURATED_CONFIDENCE_MARKETS.filter((item) => {
            if (item.adapter !== 'kalshi')
                return false;
            if (q && !`${item.title} ${item.description ?? ''} ${item.series ?? ''}`.toLowerCase().includes(q.toLowerCase())) {
                return false;
            }
            return true;
        });
        return {
            items: filtered,
            source: 'directory',
            total: filtered.length,
            notice: 'Kalshi live listing unavailable (requires /proxy/kalshi) — showing built-in directory.',
        };
    }
    // GDELT
    const dirFiltered = CURATED_GDELT_TOPICS.filter((item) => {
        if (cat && cat !== 'All' && item.category.toLowerCase() !== cat.toLowerCase())
            return false;
        if (q) {
            const hay = `${item.title} ${item.description ?? ''} ${item.series ?? ''} ${item.category} ${item.tags.join(' ')}`.toLowerCase();
            if (!hay.includes(q.toLowerCase()))
                return false;
        }
        return true;
    });
    if (q) {
        let sampleArticles;
        try {
            const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(q)}&mode=artlist&maxrecords=6&format=json&timespan=7d`;
            const res = await fetchImpl(url, { signal });
            if (res.ok) {
                const json = (await res.json());
                sampleArticles = (json.articles ?? [])
                    .filter((a) => Boolean(a.title))
                    .slice(0, 6)
                    .map((a) => ({
                    title: String(a.title),
                    domain: a.domain || 'news',
                    date: a.seendate || '',
                    url: a.url || '',
                    country: a.sourcecountry,
                }));
            }
        }
        catch {
            // ignore live artlist error
        }
        const dynamicItems = [
            {
                id: `live_gdelt_vol_${q}`,
                adapter: 'gdelt',
                title: `Media Attention: ${q}`,
                description: sampleArticles?.length
                    ? `${sampleArticles.length}+ recent articles found in last 7d — daily coverage volume`
                    : `Custom GDELT 2.0 daily article volume timeline for "${q}"`,
                category: 'Custom Query',
                provider: 'GDELT',
                dataset: 'doc-v2',
                series: q,
                unit: 'articles',
                frequency: 'daily',
                tags: ['#media-attention', '#gdelt', '#custom'],
                webUrl: getEntryWebUrl({ adapter: 'gdelt', series: q }),
                source: sampleArticles?.length ? 'live' : 'directory',
            },
            {
                id: `live_gdelt_tone_${q}`,
                adapter: 'gdelt',
                title: `Media Tone: ${q}`,
                description: `Custom GDELT 2.0 daily average sentiment tone for "${q}"`,
                category: 'Custom Query',
                provider: 'GDELT',
                dataset: 'doc-v2',
                series: q,
                unit: 'tone',
                frequency: 'daily',
                tags: ['#media-tone', '#gdelt', '#sentiment'],
                webUrl: getEntryWebUrl({ adapter: 'gdelt', series: q }),
                source: sampleArticles?.length ? 'live' : 'directory',
            },
        ];
        return {
            items: [...dynamicItems, ...dirFiltered],
            source: sampleArticles?.length ? 'mixed' : 'directory',
            total: dynamicItems.length + dirFiltered.length,
            sampleArticles,
        };
    }
    return {
        items: dirFiltered,
        source: 'directory',
        total: dirFiltered.length,
    };
}
function computePreviewStats(series) {
    let sampleCount = 0;
    let startTs = null;
    let endTs = null;
    let latestValue = null;
    let latestTs = -Infinity;
    let minValue = null;
    let maxValue = null;
    for (const s of series) {
        sampleCount += s.samples.length;
        for (const pt of s.samples) {
            if (startTs === null || pt.timestamp < startTs)
                startTs = pt.timestamp;
            if (endTs === null || pt.timestamp > endTs)
                endTs = pt.timestamp;
            if (pt.timestamp >= latestTs) {
                latestTs = pt.timestamp;
                latestValue = pt.value;
            }
            if (minValue === null || pt.value < minValue)
                minValue = pt.value;
            if (maxValue === null || pt.value > maxValue)
                maxValue = pt.value;
        }
    }
    return {
        seriesCount: series.length,
        sampleCount,
        startTs,
        endTs,
        latestValue,
        minValue,
        maxValue,
    };
}
/**
 * Fetches a live preview of a custom series configuration before adding it to the catalog.
 * Unlike regular catalog queries, preview never silently substitutes synthetic fallback data;
 * if the live endpoint fails or returns empty observations, `isLive` is false and `error` explains why.
 */
export async function previewCustomEntry(entry, fetchImpl = globalThis.fetch.bind(globalThis), signal) {
    const ds = customEntryToDataset(entry);
    const webUrl = getEntryWebUrl(entry);
    if (entry.adapter === 'dbnomics') {
        const provider = (entry.provider || '').trim();
        const dataset = (entry.dataset || '').trim();
        const seriesCode = (entry.series || '').trim();
        const sourceUrl = `https://api.db.nomics.world/v22/series/${encodeURIComponent(provider)}/${encodeURIComponent(dataset)}/${encodeURIComponent(seriesCode)}?observations=1&format=json`;
        if (!provider || !dataset || !seriesCode) {
            const emptyProv = buildProvenance([{ kind: 'dbnomics', datasource: provider || 'DBnomics', query: `${provider}/${dataset}/${seriesCode}`, sourceUrl }], ds.id, { preview: true });
            const frame = buildSeriesFrame([], emptyProv, 2_592_000);
            return {
                entry,
                dataset: ds,
                frame,
                isLive: false,
                error: 'DBnomics preview requires Provider Code, Dataset Code, and Series Code.',
                sourceUrl,
                webUrl,
                stats: computePreviewStats([]),
            };
        }
        try {
            const res = await fetchImpl(sourceUrl, { signal });
            if (!res.ok) {
                throw new Error(`DBnomics API returned HTTP ${res.status} for ${provider}/${dataset}/${seriesCode}`);
            }
            const json = (await res.json());
            const doc = json.series?.docs?.[0];
            const samples = [];
            if (doc && Array.isArray(doc.period) && Array.isArray(doc.value)) {
                for (let i = 0; i < Math.min(doc.period.length, doc.value.length); i++) {
                    const v = Number(doc.value[i]);
                    if (!Number.isFinite(v))
                        continue;
                    const ts = parseIsoOrPeriodTimestamp(String(doc.period[i]));
                    if (ts !== null)
                        samples.push({ timestamp: ts, value: v });
                }
                samples.sort((a, b) => a.timestamp - b.timestamp);
            }
            if (samples.length === 0) {
                throw new Error(`No numeric observations returned for ${provider}/${dataset}/${seriesCode}.`);
            }
            const provenance = buildProvenance([{ kind: 'dbnomics', datasource: provider, query: `${provider}/${dataset}/${seriesCode}`, sourceUrl }], ds.id, { preview: true, fallback: false });
            const metricSeries = {
                id: ds.id,
                name: entry.title || doc?.series_name || seriesCode,
                samples,
                labels: { provider, dataset, series: seriesCode, frequency: ds.frequency },
                tags: ds.tags,
                unit: ds.unit,
                metricType: 'gauge',
                scope: { provider, country: ds.geography },
                provenance,
            };
            const stepSec = ds.frequency === 'annual' ? 31_536_000 : ds.frequency === 'monthly' ? 2_592_000 : 86_400;
            const frame = buildSeriesFrame([metricSeries], provenance, stepSec);
            return {
                entry,
                dataset: ds,
                frame,
                isLive: true,
                sourceUrl,
                webUrl,
                officialTitle: doc?.series_name,
                stats: computePreviewStats(frame.series),
            };
        }
        catch (err) {
            const provenance = buildProvenance([{ kind: 'dbnomics', datasource: provider, query: `${provider}/${dataset}/${seriesCode}`, sourceUrl }], ds.id, { preview: true, error: true });
            return {
                entry,
                dataset: ds,
                frame: buildSeriesFrame([], provenance, 2_592_000),
                isLive: false,
                error: err instanceof Error ? err.message : String(err),
                sourceUrl,
                webUrl,
                stats: computePreviewStats([]),
            };
        }
    }
    if (entry.adapter === 'owid') {
        const slug = (entry.dataset || '').trim().replace(/\.csv$/i, '');
        const sourceUrl = `https://ourworldindata.org/grapher/${encodeURIComponent(slug)}.csv`;
        const requestedCountries = (entry.countries && entry.countries.length > 0 ? entry.countries : ['World', 'United States', 'China'])
            .map((c) => c.trim())
            .filter(Boolean);
        if (!slug) {
            const provenance = buildProvenance([{ kind: 'owid-parquet', datasource: 'OWID', query: slug, sourceUrl }], ds.id, { preview: true });
            return {
                entry,
                dataset: ds,
                frame: buildSeriesFrame([], provenance, 31_536_000),
                isLive: false,
                error: 'OWID preview requires a Grapher slug (e.g. solar-energy-consumption).',
                sourceUrl,
                webUrl,
                stats: computePreviewStats([]),
            };
        }
        try {
            const res = await fetchImpl(sourceUrl, { signal });
            if (!res.ok) {
                throw new Error(`OWID Grapher CSV returned HTTP ${res.status} for slug "${slug}"`);
            }
            const csv = await res.text();
            const rows = parseSimpleCsv(csv);
            if (rows.length === 0) {
                throw new Error(`OWID CSV for "${slug}" had no parseable rows.`);
            }
            const headers = Object.keys(rows[0]);
            const valueCol = entry.series && rows[0][entry.series] !== undefined
                ? entry.series
                : headers[headers.length - 1];
            const entityCounts = new Map();
            for (const r of rows) {
                const entity = r.Entity ?? r.country ?? r.Code ?? '';
                if (entity)
                    entityCounts.set(entity, (entityCounts.get(entity) ?? 0) + 1);
            }
            const availableEntities = Array.from(entityCounts.keys()).sort((a, b) => a.localeCompare(b));
            let targetCountries = [...requestedCountries];
            let notice;
            const buildMap = (targets) => {
                const map = new Map();
                for (const t of targets)
                    map.set(t, []);
                for (const r of rows) {
                    const entity = r.Entity ?? r.country ?? r.Code ?? 'World';
                    const code = r.Code ?? '';
                    const el = entity.toLowerCase();
                    const cl = code.toLowerCase();
                    const matched = targets.find((tc) => tc.toLowerCase() === el || tc.toLowerCase() === cl);
                    if (!matched)
                        continue;
                    const ts = parseIsoOrPeriodTimestamp(r.Year ?? r.Day ?? r.Date ?? '');
                    const val = Number(r[valueCol]);
                    if (ts !== null && Number.isFinite(val)) {
                        map.get(matched).push({ timestamp: ts, value: val });
                    }
                }
                return map;
            };
            let seriesMap = buildMap(targetCountries);
            let totalLoaded = Array.from(seriesMap.values()).reduce((a, arr) => a + arr.length, 0);
            if (totalLoaded === 0 && availableEntities.length > 0) {
                targetCountries = availableEntities.slice(0, 4);
                seriesMap = buildMap(targetCountries);
                totalLoaded = Array.from(seriesMap.values()).reduce((a, arr) => a + arr.length, 0);
                notice = `Requested countries not found in this CSV — previewing available entities: ${targetCountries.join(', ')}.`;
            }
            if (totalLoaded === 0) {
                throw new Error(`No numeric values found in column "${valueCol}" for "${slug}".`);
            }
            const provenance = buildProvenance([{ kind: 'owid-parquet', datasource: 'OWID', query: `${slug} (${targetCountries.join(', ')})`, sourceUrl }], ds.id, { preview: true, countries: targetCountries, fallback: false });
            const seriesList = [];
            for (const country of targetCountries) {
                const pts = (seriesMap.get(country) ?? []).sort((a, b) => a.timestamp - b.timestamp);
                if (pts.length === 0)
                    continue;
                seriesList.push({
                    id: `${ds.id}:${country}`,
                    name: targetCountries.length > 1 ? `${entry.title || slug} (${country})` : entry.title || slug,
                    samples: pts,
                    labels: { provider: 'OWID', dataset: slug, country },
                    tags: ds.tags,
                    unit: ds.unit,
                    metricType: 'gauge',
                    scope: { provider: 'OWID', country, region: country },
                    provenance,
                });
            }
            const frame = buildSeriesFrame(seriesList, provenance, 31_536_000);
            return {
                entry,
                dataset: ds,
                frame,
                isLive: true,
                notice,
                sourceUrl,
                webUrl,
                officialTitle: valueCol && valueCol !== 'Value' ? valueCol : undefined,
                availableEntities,
                stats: computePreviewStats(frame.series),
            };
        }
        catch (err) {
            const provenance = buildProvenance([{ kind: 'owid-parquet', datasource: 'OWID', query: slug, sourceUrl }], ds.id, { preview: true, error: true });
            return {
                entry,
                dataset: ds,
                frame: buildSeriesFrame([], provenance, 31_536_000),
                isLive: false,
                error: err instanceof Error ? err.message : String(err),
                sourceUrl,
                webUrl,
                stats: computePreviewStats([]),
            };
        }
    }
    if (entry.adapter === 'stocks') {
        const symbol = (entry.series || entry.dataset || '').trim().toUpperCase();
        const fallbackUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1y&interval=1d`;
        if (!symbol || symbol === 'EQUITIES') {
            const provenance = buildProvenance([{ kind: 'stocks', datasource: 'Yahoo Finance', query: '', sourceUrl: fallbackUrl }], ds.id, { preview: true });
            return {
                entry,
                dataset: ds,
                frame: buildSeriesFrame([], provenance, 86_400),
                isLive: false,
                error: 'Stocks preview requires a Ticker Symbol (e.g. SPY, NVDA, ^VIX, BTC-USD).',
                sourceUrl: fallbackUrl,
                webUrl,
                stats: computePreviewStats([]),
            };
        }
        try {
            const res = await fetchLiveStockHistory(symbol, entry.frequency, fetchImpl, signal);
            const provenance = buildProvenance([{ kind: 'stocks', datasource: res.provider, query: symbol, sourceUrl: res.sourceUrl }], ds.id, { preview: true, symbol, fallback: false });
            const metricSeries = {
                id: ds.id,
                name: entry.title || res.officialName || symbol,
                samples: res.samples,
                labels: { provider: res.provider, symbol, currency: res.currency ?? 'USD' },
                tags: ds.tags,
                unit: ds.unit,
                metricType: 'gauge',
                scope: { provider: res.provider, market: symbol, country: 'USA' },
                provenance,
            };
            const stepSec = entry.frequency === 'monthly' ? 2_592_000 : entry.frequency === 'weekly' ? 604_800 : 86_400;
            const frame = buildSeriesFrame([metricSeries], provenance, stepSec);
            return {
                entry,
                dataset: ds,
                frame,
                isLive: true,
                sourceUrl: res.sourceUrl,
                webUrl,
                officialTitle: res.officialName ? `${res.officialName} (${symbol})` : undefined,
                stats: computePreviewStats(frame.series),
            };
        }
        catch (err) {
            const provenance = buildProvenance([{ kind: 'stocks', datasource: 'Yahoo Finance', query: symbol, sourceUrl: fallbackUrl }], ds.id, { preview: true, error: true });
            return {
                entry,
                dataset: ds,
                frame: buildSeriesFrame([], provenance, 86_400),
                isLive: false,
                error: err instanceof Error ? err.message : String(err),
                sourceUrl: fallbackUrl,
                webUrl,
                stats: computePreviewStats([]),
            };
        }
    }
    if (entry.adapter === 'manifold' || entry.adapter === 'polymarket' || entry.adapter === 'kalshi') {
        const key = (entry.series || entry.dataset || '').trim();
        const providerLabel = entry.adapter === 'manifold' ? 'Manifold' : entry.adapter === 'polymarket' ? 'Polymarket' : 'Kalshi';
        if (!key) {
            const provenance = buildProvenance([{ kind: entry.adapter, datasource: providerLabel, query: '', sourceUrl: ds.sourceUrl }], ds.id, { preview: true });
            return {
                entry,
                dataset: ds,
                frame: buildSeriesFrame([], provenance, 3600),
                isLive: false,
                error: `${providerLabel} preview requires a market slug, ticker, or token ID.`,
                sourceUrl: ds.sourceUrl,
                webUrl,
                stats: computePreviewStats([]),
            };
        }
        try {
            const res = entry.adapter === 'manifold'
                ? await fetchManifoldHistory(key, fetchImpl, signal)
                : entry.adapter === 'polymarket'
                    ? await fetchPolymarketHistory(key, fetchImpl, signal)
                    : await fetchKalshiHistory(key, fetchImpl, signal);
            const provenance = buildProvenance([{ kind: entry.adapter, datasource: providerLabel, query: key, sourceUrl: res.sourceUrl }], ds.id, { preview: true, market: key, fallback: false });
            const metricSeries = {
                id: ds.id,
                name: entry.title || res.officialTitle || key,
                samples: res.samples,
                labels: { provider: providerLabel, market: key },
                tags: ds.tags,
                unit: 'probability',
                metricType: 'gauge',
                scope: { provider: providerLabel, market: key },
                provenance,
            };
            const frame = buildSeriesFrame([metricSeries], provenance, 3600);
            return {
                entry,
                dataset: ds,
                frame,
                isLive: true,
                sourceUrl: res.sourceUrl,
                webUrl: res.webUrl,
                officialTitle: res.officialTitle,
                stats: computePreviewStats(frame.series),
            };
        }
        catch (err) {
            const provenance = buildProvenance([{ kind: entry.adapter, datasource: providerLabel, query: key, sourceUrl: ds.sourceUrl }], ds.id, { preview: true, error: true });
            return {
                entry,
                dataset: ds,
                frame: buildSeriesFrame([], provenance, 3600),
                isLive: false,
                error: err instanceof Error ? err.message : String(err),
                sourceUrl: ds.sourceUrl,
                webUrl,
                stats: computePreviewStats([]),
            };
        }
    }
    // GDELT
    const queryTerm = (entry.series || entry.dataset || '').trim();
    const mode = entry.unit === 'tone' ? 'timelinetone' : 'timelinevolraw';
    const sourceUrl = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(queryTerm)}&mode=${mode}&format=json&timespan=3m`;
    const artlistUrl = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(queryTerm)}&mode=artlist&maxrecords=5&format=json&timespan=7d`;
    if (!queryTerm) {
        const provenance = buildProvenance([{ kind: 'gdelt-doc', datasource: 'GDELT', query: '', sourceUrl }], ds.id, { preview: true });
        return {
            entry,
            dataset: ds,
            frame: buildSeriesFrame([], provenance, 86_400),
            isLive: false,
            error: 'GDELT preview requires a Search Query (e.g. semiconductor OR foundry).',
            sourceUrl,
            webUrl,
            stats: computePreviewStats([]),
        };
    }
    try {
        const [timelineRes, artRes] = await Promise.all([
            fetchImpl(sourceUrl, { signal }),
            fetchImpl(artlistUrl, { signal }).catch(() => null),
        ]);
        if (!timelineRes.ok) {
            throw new Error(`GDELT DOC API returned HTTP ${timelineRes.status}`);
        }
        const json = (await timelineRes.json());
        const pts = json.timeline?.[0]?.data ?? [];
        const samples = [];
        for (const p of pts) {
            const ts = p.date ? parseIsoOrPeriodTimestamp(p.date) : null;
            const v = Number(p.value);
            if (ts !== null && Number.isFinite(v)) {
                samples.push({ timestamp: ts, value: v });
            }
        }
        samples.sort((a, b) => a.timestamp - b.timestamp);
        let sampleArticles;
        if (artRes && artRes.ok) {
            try {
                const artJson = (await artRes.json());
                sampleArticles = (artJson.articles ?? [])
                    .filter((a) => Boolean(a.title))
                    .slice(0, 5)
                    .map((a) => ({
                    title: String(a.title),
                    domain: a.domain || 'news',
                    date: a.seendate || '',
                    url: a.url || '',
                    country: a.sourcecountry,
                }));
            }
            catch {
                // ignore artlist parse error
            }
        }
        if (samples.length === 0) {
            throw new Error(`GDELT returned no timeline points for query "${queryTerm}".`);
        }
        const provenance = buildProvenance([{ kind: 'gdelt-doc', datasource: 'GDELT', query: `${mode}(${queryTerm})`, sourceUrl }], ds.id, { preview: true, mode, fallback: false });
        const metricSeries = {
            id: ds.id,
            name: entry.title || `GDELT: ${queryTerm}`,
            samples,
            labels: { provider: 'GDELT', mode, country: ds.geography ?? 'GLOBAL' },
            tags: ds.tags,
            unit: ds.unit,
            metricType: 'gauge',
            scope: { provider: 'GDELT', country: ds.geography },
            provenance,
        };
        const frame = buildSeriesFrame([metricSeries], provenance, 86_400);
        return {
            entry,
            dataset: ds,
            frame,
            isLive: true,
            sourceUrl,
            webUrl,
            sampleArticles,
            stats: computePreviewStats(frame.series),
        };
    }
    catch (err) {
        const provenance = buildProvenance([{ kind: 'gdelt-doc', datasource: 'GDELT', query: `${mode}(${queryTerm})`, sourceUrl }], ds.id, { preview: true, error: true });
        return {
            entry,
            dataset: ds,
            frame: buildSeriesFrame([], provenance, 86_400),
            isLive: false,
            error: err instanceof Error ? err.message : String(err),
            sourceUrl,
            webUrl,
            stats: computePreviewStats([]),
        };
    }
}
//# sourceMappingURL=discovery.js.map