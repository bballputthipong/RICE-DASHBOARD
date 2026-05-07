import fs from "node:fs";
import path from "node:path";

const SOURCE_FILES = [
  "/Users/ed/Downloads/TradeData (1).json",
  "/Users/ed/Downloads/TradeData (2).json",
  "/Users/ed/Downloads/TradeData (3).json",
  "/Users/ed/Downloads/TradeData (4).json",
  "/Users/ed/Downloads/TradeData (5).json",
];
const RICE_PRICES = path.resolve("data/worldbank_rice_prices.json");
const EXCHANGE_RATES = path.resolve("data/worldbank_exchange_rates.json");
const OUT_DIR = path.resolve("output");
const DATA_OUT = path.join(OUT_DIR, "rice_dashboard_data.json");
const HTML_OUT = path.join(OUT_DIR, "rice_export_dashboard.html");

const raw = SOURCE_FILES.flatMap((file) => JSON.parse(fs.readFileSync(file, "utf8")));
const ricePrices = JSON.parse(fs.readFileSync(RICE_PRICES, "utf8"));
const exchangeRatePayload = JSON.parse(fs.readFileSync(EXCHANGE_RATES, "utf8"));

const years = Array.from({ length: 12 }, (_, i) => 2013 + i);
const latestComparableYear = 2023;
const latestTradeYear = 2024;
const exporters = ["India", "Thailand", "Viet Nam", "Pakistan", "USA", "Myanmar", "Cambodia"];
const focusExporters = ["Thailand", "India", "Viet Nam", "Pakistan"];
const indonesiaSuppliers = ["Thailand", "India", "Viet Nam", "Pakistan", "Myanmar"];
const subCodes = ["100610", "100620", "100630", "100640"];
const subCodeLabels = {
  "100610": "Paddy / rough",
  "100620": "Husked brown",
  "100630": "Milled / semi-milled",
  "100640": "Broken",
};

const palette = {
  navy: "#071c2b",
  royal: "#2857f5",
  aqua: "#9edee8",
  teal: "#3f9bb0",
  gray: "#bdbdbd",
  cyan: "#16a6df",
  deepBlue: "#122aa8",
  darkTeal: "#255d6a",
  blueGray: "#6f7780",
  ink: "#141414",
};

const colors = {
  India: palette.navy,
  Thailand: palette.royal,
  "Viet Nam": palette.cyan,
  Pakistan: palette.teal,
  USA: palette.gray,
  Myanmar: palette.darkTeal,
  Cambodia: palette.aqua,
  Other: palette.blueGray,
  Indonesia: palette.deepBlue,
  "100610": palette.aqua,
  "100620": palette.teal,
  "100630": palette.navy,
  "100640": palette.royal,
  "Thai 5%": palette.royal,
  "Thai 25%": palette.teal,
  "Viet Nam 5%": palette.cyan,
};

const isoToReporter = {
  THA: "Thailand",
  IND: "India",
  VNM: "Viet Nam",
  PAK: "Pakistan",
  MMR: "Myanmar",
  KHM: "Cambodia",
  USA: "USA",
};

const policyEvents = [
  {
    date: "2022-09-08",
    year: 2022,
    title: "India broken rice export ban",
    source: "Global Trade Alert",
  },
  {
    date: "2023-07-20",
    year: 2023,
    title: "India non-basmati white rice export ban",
    source: "USDA FAS / Global Trade Alert",
  },
  {
    date: "2024-09-27",
    year: 2024,
    title: "Non-basmati white rice ban revoked",
    source: "Global Trade Alert",
  },
];

function valueOf(d) {
  return Number(d.primaryValue || d.fobvalue || d.cifvalue || 0);
}

function kgOf(d) {
  if (Number(d.netWgt) > 0) return Number(d.netWgt);
  if (d.qtyUnitAbbr === "kg" && Number(d.qty) > 0) return Number(d.qty);
  if (d.altQtyUnitAbbr === "kg" && Number(d.altQty) > 0) return Number(d.altQty);
  if (d.altQtyUnitAbbr === "1000 KG" && Number(d.altQty) > 0) return Number(d.altQty) * 1000;
  return 0;
}

function sumRows(rows) {
  return rows.reduce(
    (acc, d) => {
      acc.value += valueOf(d);
      acc.kg += kgOf(d);
      return acc;
    },
    { value: 0, kg: 0 },
  );
}

function rowsWhere(predicate) {
  return raw.filter(predicate);
}

function worldExportRows({ year, reporter, cmdCode = "1006" }) {
  return rowsWhere(
    (d) =>
      d.refYear === year &&
      d.flowDesc === "Export" &&
      d.partnerDesc === "World" &&
      d.cmdCode === cmdCode &&
      (!reporter || d.reporterDesc === reporter),
  );
}

function partnerRows({ year, reporter, partner, flow = "Export", cmdCode = "1006" }) {
  return rowsWhere(
    (d) =>
      d.refYear === year &&
      d.flowDesc === flow &&
      d.reporterDesc === reporter &&
      d.cmdCode === cmdCode &&
      d.partnerDesc !== "World" &&
      (!partner || d.partnerDesc === partner),
  );
}

function groupSum(rows, keyFn) {
  const map = new Map();
  for (const row of rows) {
    const key = keyFn(row);
    const curr = map.get(key) || { value: 0, kg: 0 };
    curr.value += valueOf(row);
    curr.kg += kgOf(row);
    map.set(key, curr);
  }
  return map;
}

function unitValue(point) {
  return point.kg > 0 ? point.value / point.kg : null;
}

function worldExportTotals({ year, reporter, cmdCode = "1006" }) {
  const totals = sumRows(worldExportRows({ year, reporter, cmdCode }));
  if (cmdCode === "1006" && reporter && totals.value > 0 && totals.kg === 0) {
    const subTotals = subCodes.reduce(
      (acc, code) => {
        const t = sumRows(worldExportRows({ year, reporter, cmdCode: code }));
        acc.value += t.value;
        acc.kg += t.kg;
        return acc;
      },
      { value: 0, kg: 0 },
    );
    if (subTotals.kg > 0) return { value: totals.value, kg: subTotals.kg };
  }
  return totals;
}

function asValueOrNull(totals) {
  return totals.value > 0 || totals.kg > 0
    ? { value: totals.value, kg: totals.kg, unitValue: unitValue(totals) }
    : { value: null, kg: null, unitValue: null };
}

const globalComparableRows = worldExportRows({ year: latestComparableYear, cmdCode: "1006" });
const globalComparableTotal = sumRows(globalComparableRows).value;
const globalExporterShare = [...groupSum(globalComparableRows, (d) => d.reporterDesc).entries()]
  .map(([reporter, totals]) => ({
    reporter,
    value: totals.value,
    kg: totals.kg,
    share: globalComparableTotal ? totals.value / globalComparableTotal : 0,
    unitValue: unitValue(totals),
  }))
  .sort((a, b) => b.value - a.value);

const topShareRows = globalExporterShare.slice(0, 7);
const otherShare = globalExporterShare.slice(7).reduce((sum, d) => sum + d.value, 0);
const marketShare = [
  ...topShareRows,
  {
    reporter: "Other",
    value: otherShare,
    kg: 0,
    share: globalComparableTotal ? otherShare / globalComparableTotal : 0,
    unitValue: null,
  },
];

const thailandTrend = years.map((year) => {
  const totals = worldExportTotals({ year, reporter: "Thailand" });
  return {
    year,
    ...asValueOrNull(totals),
  };
});

const thailandAllDestinationRows = years.flatMap((year) =>
  partnerRows({ year, reporter: "Thailand" }).map((d) => ({ ...d, year })),
);
const thailandTopDestinations = [...groupSum(thailandAllDestinationRows, (d) => d.partnerDesc).entries()]
  .map(([partner, totals]) => ({ partner, value: totals.value }))
  .sort((a, b) => b.value - a.value)
  .slice(0, 6)
  .map((d) => d.partner);

const thailandDestinations = years.map((year) => {
  const rows = partnerRows({ year, reporter: "Thailand" });
  const byPartner = groupSum(rows, (d) => d.partnerDesc);
  const base = { year };
  let topSum = 0;
  for (const partner of thailandTopDestinations) {
    const value = byPartner.get(partner)?.value || 0;
    base[partner] = value;
    topSum += value;
  }
  base.Other = Math.max(0, sumRows(rows).value - topSum);
  return base;
});

const indonesiaImports = years.map((year) => {
  const totals = sumRows(
    rowsWhere(
      (d) =>
        d.refYear === year &&
        d.reporterDesc === "Indonesia" &&
        d.flowDesc === "Import" &&
        d.partnerDesc === "World" &&
        d.cmdCode === "1006",
    ),
  );
  const point = { year, totalValue: totals.value, kg: totals.kg, unitValue: unitValue(totals) };
  for (const supplier of indonesiaSuppliers) {
    const supplierTotals = sumRows(
      rowsWhere(
        (d) =>
          d.refYear === year &&
          d.reporterDesc === "Indonesia" &&
          d.flowDesc === "Import" &&
          d.partnerDesc === supplier &&
          d.cmdCode === "1006",
      ),
    );
    point[supplier] = supplierTotals.value;
  }
  return point;
});

const exporterTrends = exporters.map((reporter) => ({
  reporter,
  values: years.map((year) => {
    const totals = worldExportTotals({ year, reporter });
    return { year, ...asValueOrNull(totals) };
  }),
}));

const valueIndex = ["India", "Thailand", "Viet Nam"].map((reporter) => {
  const series = exporterTrends.find((d) => d.reporter === reporter).values;
  const base = series.find((d) => d.year === 2013)?.value || 1;
  return {
    reporter,
    values: series.map((d) => ({ year: d.year, index: d.value && base ? (d.value / base) * 100 : null })),
  };
});

const priceComparison = ["Thailand", "India", "Viet Nam", "Pakistan"].map((reporter) => ({
  reporter,
  values: exporterTrends.find((d) => d.reporter === reporter).values.map((d) => ({
    year: d.year,
    unitValue: d.unitValue,
  })),
}));

const commodityBreakdown = focusExporters.map((reporter) => {
  const point = { reporter };
  for (const code of subCodes) {
    const totals = sumRows(worldExportRows({ year: latestComparableYear, reporter, cmdCode: code }));
    point[code] = totals.value;
    point[`${code}Kg`] = totals.kg;
    point[`${code}UnitValue`] = unitValue(totals);
  }
  return point;
});

const premiumStrategy = [];
for (const reporter of ["Thailand", "India", "Viet Nam"]) {
  for (const code of subCodes) {
    const totals = sumRows(worldExportRows({ year: latestComparableYear, reporter, cmdCode: code }));
    if (totals.value > 0 && totals.kg > 0) {
      premiumStrategy.push({
        reporter,
        code,
        label: subCodeLabels[code],
        value: totals.value,
        kg: totals.kg,
        unitValue: unitValue(totals),
      });
    }
  }
}

function concentrationFor(reporter) {
  const rows = partnerRows({ year: latestComparableYear, reporter });
  const byPartner = [...groupSum(rows, (d) => d.partnerDesc).entries()]
    .map(([partner, totals]) => ({ partner, value: totals.value }))
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);
  const total = byPartner.reduce((sum, d) => sum + d.value, 0);
  const hhi = total ? byPartner.reduce((sum, d) => sum + (d.value / total) ** 2, 0) : 0;
  const top5Share = total ? byPartner.slice(0, 5).reduce((sum, d) => sum + d.value, 0) / total : 0;
  return { reporter, hhi, top5Share, topMarkets: byPartner.slice(0, 5) };
}

const concentration = ["Thailand", "India", "Viet Nam", "Pakistan", "USA"].map(concentrationFor);

const competitiveness = globalExporterShare
  .filter((d) => exporters.includes(d.reporter) && d.unitValue)
  .map((d) => ({
    reporter: d.reporter,
    value: d.value,
    kg: d.kg,
    share: d.share,
    unitValue: d.unitValue,
  }));

const benchmarkPrices = years.map((year) => ({
  year,
  thai5: ricePrices.annual[String(year)]?.["Thai 5%"] ?? null,
  thai25: ricePrices.annual[String(year)]?.["Thai 25%"] ?? null,
  vietnam5: ricePrices.annual[String(year)]?.["Viet Nam 5%"] ?? null,
}));

const exchangeRates = (exchangeRatePayload[1] || [])
  .map((d) => ({
    reporter: isoToReporter[d.countryiso3code] || d.country.value,
    iso: d.countryiso3code,
    year: Number(d.date),
    exchangeRate: d.value,
  }))
  .filter((d) => years.includes(d.year));

const thailandExchangeRate = years.map((year) => {
  const fx = exchangeRates.find((d) => d.reporter === "Thailand" && d.year === year)?.exchangeRate ?? null;
  const trade = thailandTrend.find((d) => d.year === year);
  return {
    year,
    exchangeRate: fx,
    unitValue: trade?.unitValue ?? null,
    value: trade?.value ?? null,
  };
});

const data = {
  meta: {
    sourceFiles: SOURCE_FILES,
    supplementalFiles: [RICE_PRICES, EXCHANGE_RATES],
    rows: raw.length,
    years,
    latestComparableYear,
    latestTradeYear,
    notes: [
      "Values use primaryValue in current USD from the input JSON.",
      "Weight uses netWgt where available, otherwise kg quantity/alternate kg quantity.",
      "The new TradeData files cover 2013-2024; 2024 is used in country trend charts where present.",
      "Global share and competitor cross-sections use 2023 because Viet Nam total export-to-World is missing for 2024 in the provided files.",
      "Benchmark rice prices and exchange rates are supplemental World Bank data, not from TradeData.",
    ],
    webSources: [
      {
        name: "World Bank Commodity Price Data (Pink Sheet)",
        url: "https://thedocs.worldbank.org/en/doc/5d903e848db1d1b83e0ec8f744e55570-0350012021/related/CMO-Historical-Data-Monthly.xlsx",
      },
      {
        name: "World Bank WDI official exchange rate PA.NUS.FCRF",
        url: "https://data.worldbank.org/indicator/PA.NUS.FCRF",
      },
      {
        name: "FAO Rice Price Update metadata",
        url: "https://www.fao.org/markets-and-trade/commodities/rice/fao-rice-price-update/metadata/en",
      },
      {
        name: "USDA FAS India non-basmati white rice export ban report",
        url: "https://www.fas.usda.gov/data/india-india-bans-export-non-basmati-white-rice",
      },
      {
        name: "Global Trade Alert India rice export restriction timeline",
        url: "https://globaltradealert.org/state-act/76513",
      },
    ],
  },
  colors,
  subCodeLabels,
  marketShare,
  thailandTrend,
  thailandTopDestinations,
  thailandDestinations,
  indonesiaSuppliers,
  indonesiaImports,
  exporterTrends,
  valueIndex,
  priceComparison,
  commodityBreakdown,
  premiumStrategy,
  concentration,
  competitiveness,
  benchmarkPrices,
  exchangeRates,
  thailandExchangeRate,
  policyEvents,
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(DATA_OUT, `${JSON.stringify(data, null, 2)}\n`);
fs.writeFileSync(HTML_OUT, buildHtml(data));

console.log(`Wrote ${DATA_OUT}`);
console.log(`Wrote ${HTML_OUT}`);

function buildHtml(dashboardData) {
  const embedded = JSON.stringify(dashboardData).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Thailand Rice Export Dashboard</title>
  <style>
    :root {
      --ink: #141414;
      --muted: #6f7780;
      --grid: #d9d9d9;
      --panel: #ffffff;
      --paper: #f7f7f4;
      --navy: #071c2b;
      --royal: #2857f5;
      --aqua: #9edee8;
      --teal: #3f9bb0;
      --gray: #bdbdbd;
      --cyan: #16a6df;
    }

    * { box-sizing: border-box; }

    body {
      margin: 0;
      font-family: Inter, Arial, Helvetica, sans-serif;
      color: var(--ink);
      background: var(--paper);
    }

    main {
      max-width: 1360px;
      margin: 0 auto;
      padding: 28px 28px 42px;
    }

    .hero {
      display: grid;
      grid-template-columns: minmax(0, 1.5fr) minmax(320px, 0.8fr);
      gap: 28px;
      align-items: end;
      border-bottom: 1px solid #cfcfcf;
      padding-bottom: 18px;
      margin-bottom: 22px;
    }

    h1 {
      margin: 0;
      max-width: 980px;
      font-size: clamp(30px, 4vw, 58px);
      line-height: 1.03;
      letter-spacing: 0;
      font-weight: 760;
    }

    .hero p {
      margin: 0;
      color: var(--muted);
      font-size: 14px;
      line-height: 1.45;
    }

    .meta {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 12px;
      margin: 18px 0 22px;
    }

    .metric {
      border-top: 4px solid var(--navy);
      background: #fff;
      padding: 12px 14px;
      min-height: 92px;
    }

    .metric:nth-child(2) { border-color: var(--royal); }
    .metric:nth-child(3) { border-color: var(--cyan); }
    .metric:nth-child(4) { border-color: var(--teal); }

    .metric .label {
      color: var(--muted);
      font-size: 12px;
      line-height: 1.25;
      margin-bottom: 8px;
    }

    .metric .value {
      font-size: 26px;
      font-weight: 760;
      letter-spacing: 0;
    }

    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 22px;
    }

    section.chart {
      background: var(--panel);
      padding: 18px 20px 16px;
      min-height: 430px;
      border: 1px solid #e4e4e4;
    }

    section.chart.wide {
      grid-column: 1 / -1;
      min-height: 500px;
    }

    h2 {
      margin: 0 0 4px;
      font-size: 21px;
      line-height: 1.12;
      letter-spacing: 0;
      font-weight: 720;
    }

    .subtitle {
      margin: 0 0 12px;
      color: var(--muted);
      font-size: 12px;
      line-height: 1.35;
      min-height: 32px;
    }

    .chart-body {
      width: 100%;
      height: 330px;
    }

    .chart.wide .chart-body {
      height: 380px;
    }

    svg {
      display: block;
      width: 100%;
      height: 100%;
      overflow: visible;
    }

    .axis,
    .axis text {
      font-size: 11px;
      fill: #111;
    }

    .axis line, .axis path {
      stroke: #c7c7c7;
      shape-rendering: crispEdges;
    }

    .gridline {
      stroke: var(--grid);
      stroke-width: 1;
      shape-rendering: crispEdges;
    }

    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 14px;
      margin: 2px 0 10px;
      font-size: 12px;
      line-height: 1;
    }

    .legend span {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      white-space: nowrap;
    }

    .swatch {
      width: 10px;
      height: 10px;
      display: inline-block;
    }

    .note {
      margin: 12px 0 0;
      color: var(--muted);
      font-size: 11px;
      line-height: 1.35;
    }

    .annotation {
      fill: #424242;
      font-size: 11px;
    }

    .tooltip {
      position: fixed;
      pointer-events: none;
      opacity: 0;
      transform: translate(-50%, calc(-100% - 12px));
      background: #101820;
      color: white;
      padding: 7px 9px;
      font-size: 12px;
      line-height: 1.35;
      max-width: 260px;
      z-index: 10;
    }

    footer {
      margin-top: 22px;
      color: var(--muted);
      font-size: 12px;
      line-height: 1.45;
    }

    @media (max-width: 920px) {
      main { padding: 22px 16px 34px; }
      .hero, .grid, .meta { grid-template-columns: 1fr; }
      section.chart, section.chart.wide { min-height: 420px; }
      .chart-body, .chart.wide .chart-body { height: 310px; }
    }
  </style>
</head>
<body>
  <main>
    <div class="hero">
      <h1>Thailand’s rice exports are value-stable, but India’s scale reshapes global market share.</h1>
      <p>Dashboard generated from the five new TradeData files plus clearly labeled World Bank / FAO / policy context. Trade charts use 2013-2024 where available; global cross-sections use ${latestComparableYear} because Viet Nam’s 2024 total export-to-World record is missing in the provided data.</p>
    </div>

    <div class="meta" id="metrics"></div>

    <div class="grid">
      <section class="chart">
        <h2>Global Rice Export Market Share</h2>
        <p class="subtitle">Reporter exports to World, HS 1006, ${latestComparableYear}; share by export value.</p>
        <div id="market-share-legend" class="legend"></div>
        <div id="market-share" class="chart-body"></div>
        <p class="note">Note: “Other” aggregates remaining reporters with positive export value.</p>
      </section>

      <section class="chart">
        <h2>Thailand Rice Export Trend</h2>
        <p class="subtitle">Export value and implied average USD/kg from total Thailand exports to World.</p>
        <div id="thai-trend-legend" class="legend"></div>
        <div id="thai-trend" class="chart-body"></div>
        <p class="note">Price/kg = primaryValue divided by net weight where available.</p>
      </section>

      <section class="chart wide">
        <h2>Thailand Rice Exports by Key Importing Markets</h2>
        <p class="subtitle">Stacked export value by destination; top markets are selected by 2013-2024 total value.</p>
        <div id="thai-destination-legend" class="legend"></div>
        <div id="thai-destination" class="chart-body"></div>
      </section>

      <section class="chart">
        <h2>Indonesia Import Volatility</h2>
        <p class="subtitle">Indonesia rice imports by supplier, HS 1006, import flow.</p>
        <div id="indonesia-legend" class="legend"></div>
        <div id="indonesia-imports" class="chart-body"></div>
        <p class="note">Supplier values may not sum exactly to World total because reporter/partner coverage can differ.</p>
      </section>

      <section class="chart">
        <h2>India Export Ban vs Thailand Export Surge</h2>
        <p class="subtitle">Export value index, 2013 = 100. Policy markers: India broken-rice ban in 2022 and non-basmati white-rice ban from July 2023 to September 2024.</p>
        <div id="index-legend" class="legend"></div>
        <div id="value-index" class="chart-body"></div>
        <p class="note">Trade series are from the provided JSON. Policy timing is from USDA FAS and Global Trade Alert.</p>
      </section>

      <section class="chart">
        <h2>Thai Rice Price vs Vietnam / India</h2>
        <p class="subtitle">Implied average export unit value, total HS 1006 exports to World.</p>
        <div id="price-legend" class="legend"></div>
        <div id="price-comparison" class="chart-body"></div>
      </section>

      <section class="chart">
        <h2>World Bank Benchmark Rice Prices</h2>
        <p class="subtitle">Annual averages from World Bank Pink Sheet monthly export quotations, USD per metric ton.</p>
        <div id="benchmark-legend" class="legend"></div>
        <div id="benchmark-prices" class="chart-body"></div>
        <p class="note">Supplemental benchmark data; not calculated from TradeData.</p>
      </section>

      <section class="chart">
        <h2>Exchange Rate vs Export Competitiveness</h2>
        <p class="subtitle">Thailand official exchange rate from World Bank WDI against Thailand implied export USD/kg.</p>
        <div id="fx-legend" class="legend"></div>
        <div id="fx-competitiveness" class="chart-body"></div>
        <p class="note">Higher THB per USD indicates a weaker baht. Unit value remains from TradeData.</p>
      </section>

      <section class="chart">
        <h2>Commodity vs Premium Strategy</h2>
        <p class="subtitle">HS sub-code unit value and volume; bubble size shows export value in ${latestComparableYear}.</p>
        <div id="premium-legend" class="legend"></div>
        <div id="premium-strategy" class="chart-body"></div>
      </section>

      <section class="chart">
        <h2>Export Concentration Risk</h2>
        <p class="subtitle">Destination concentration by exporter, ${latestComparableYear}; HHI and top-5 destination share.</p>
        <div id="concentration-legend" class="legend"></div>
        <div id="concentration-risk" class="chart-body"></div>
      </section>

      <section class="chart">
        <h2>Commodity Code Breakdown</h2>
        <p class="subtitle">Export value by HS rice sub-code, selected competitors, ${latestComparableYear}.</p>
        <div id="commodity-legend" class="legend"></div>
        <div id="commodity-breakdown" class="chart-body"></div>
      </section>

      <section class="chart">
        <h2>Export Competitiveness Proxy</h2>
        <p class="subtitle">Unit value vs global share for major exporters in ${latestComparableYear}; exchange-rate data is shown separately with World Bank WDI.</p>
        <div id="competitiveness-legend" class="legend"></div>
        <div id="competitiveness" class="chart-body"></div>
        <p class="note">This chart uses only TradeData: USD/kg and global export share.</p>
      </section>
    </div>

    <footer>
      TradeData fields: primaryValue, netWgt, qty, altQty, reporterDesc, partnerDesc, flowDesc, cmdCode, refYear. Supplemental sources: World Bank Pink Sheet, World Bank WDI PA.NUS.FCRF, FAO Rice Price Update metadata, USDA FAS, and Global Trade Alert.
    </footer>
  </main>
  <div id="tooltip" class="tooltip"></div>
  <script>
    const DATA = ${embedded};

    const fmt = {
      usdB: (v) => "$" + (v / 1e9).toFixed(v >= 10e9 ? 1 : 2) + "B",
      usdM: (v) => "$" + (v / 1e6).toFixed(0) + "M",
      kgM: (v) => (v / 1e6).toFixed(0) + "M kg",
      pct: (v) => (v * 100).toFixed(1) + "%",
      price: (v) => "$" + Number(v || 0).toFixed(2) + "/kg",
      mt: (v) => "$" + Number(v || 0).toFixed(0) + "/mt",
      fx: (v) => Number(v || 0).toFixed(1),
      index: (v) => Number(v || 0).toFixed(0),
    };

    const tooltip = document.getElementById("tooltip");

    function showTip(html, event) {
      tooltip.innerHTML = html;
      tooltip.style.left = event.clientX + "px";
      tooltip.style.top = event.clientY + "px";
      tooltip.style.opacity = 1;
    }

    function hideTip() {
      tooltip.style.opacity = 0;
    }

    function el(name, attrs = {}, children = []) {
      const node = document.createElementNS("http://www.w3.org/2000/svg", name);
      for (const [key, value] of Object.entries(attrs)) {
        if (value !== null && value !== undefined) node.setAttribute(key, value);
      }
      for (const child of children) node.appendChild(child);
      return node;
    }

    function textNode(x, y, text, attrs = {}) {
      const defaults = attrs.class === "axis"
        ? { "font-size": 11, fill: "#111111" }
        : attrs.class === "annotation"
          ? { "font-size": 11, fill: "#424242" }
          : {};
      const node = el("text", { x, y, ...defaults, ...attrs });
      node.textContent = text;
      return node;
    }

    function makeSvg(containerId, margin = { top: 12, right: 18, bottom: 36, left: 58 }) {
      const container = document.getElementById(containerId);
      container.innerHTML = "";
      const rect = container.getBoundingClientRect();
      const width = Math.max(rect.width, 320);
      const height = Math.max(rect.height, 260);
      const svg = el("svg", { viewBox: \`0 0 \${width} \${height}\`, role: "img" });
      container.appendChild(svg);
      const inner = {
        x: margin.left,
        y: margin.top,
        width: width - margin.left - margin.right,
        height: height - margin.top - margin.bottom,
      };
      return { svg, width, height, inner };
    }

    function scaleLinear(domainMin, domainMax, rangeMin, rangeMax) {
      const d = domainMax - domainMin || 1;
      return (value) => rangeMin + ((value - domainMin) / d) * (rangeMax - rangeMin);
    }

    function niceMax(value) {
      if (!value) return 1;
      const pow = Math.pow(10, Math.floor(Math.log10(value)));
      const n = value / pow;
      const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
      return nice * pow;
    }

    function drawYAxis(svg, inner, max, formatter, ticks = 5) {
      for (let i = 0; i <= ticks; i++) {
        const v = (max / ticks) * i;
        const y = inner.y + inner.height - (inner.height * i) / ticks;
        svg.appendChild(el("line", { class: "gridline", x1: inner.x, x2: inner.x + inner.width, y1: y, y2: y }));
        svg.appendChild(textNode(inner.x - 8, y + 4, formatter(v), { "text-anchor": "end", class: "axis" }));
      }
    }

    function drawXAxis(svg, inner, labels) {
      const step = inner.width / labels.length;
      labels.forEach((label, i) => {
        svg.appendChild(textNode(inner.x + step * i + step / 2, inner.y + inner.height + 23, label, {
          "text-anchor": "middle",
          class: "axis",
        }));
      });
    }

    function setLegend(containerId, items) {
      const container = document.getElementById(containerId);
      container.innerHTML = items
        .map((item) => \`<span><i class="swatch" style="background:\${item.color}"></i>\${item.label}</span>\`)
        .join("");
    }

    function addHover(node, htmlFn) {
      node.addEventListener("mousemove", (event) => showTip(htmlFn(), event));
      node.addEventListener("mouseleave", hideTip);
      return node;
    }

    function renderMetrics() {
      const india = DATA.marketShare.find((d) => d.reporter === "India");
      const thaiLatest = DATA.thailandTrend.find((d) => d.year === DATA.meta.latestTradeYear);
      const thaiBase = DATA.thailandTrend.find((d) => d.year === 2013);
      const thaiPrice2024 = DATA.benchmarkPrices.find((d) => d.year === 2024);
      const concentration = DATA.concentration.find((d) => d.reporter === "Thailand");
      const metrics = [
        { label: \`India global rice export share, \${DATA.meta.latestComparableYear}\`, value: fmt.pct(india.share) },
        { label: \`Thailand export value, \${DATA.meta.latestTradeYear}\`, value: fmt.usdB(thaiLatest.value) },
        { label: "Thailand value change vs 2013", value: fmt.pct(thaiLatest.value / thaiBase.value - 1) },
        { label: "Thai 5% benchmark price, 2024", value: fmt.mt(thaiPrice2024.thai5) },
      ];
      document.getElementById("metrics").innerHTML = metrics.map((d) => \`
        <div class="metric">
          <div class="label">\${d.label}</div>
          <div class="value">\${d.value}</div>
        </div>\`).join("");
    }

    function renderMarketShare() {
      setLegend("market-share-legend", DATA.marketShare.map((d) => ({ label: d.reporter, color: DATA.colors[d.reporter] || "#777" })));
      const { svg, inner } = makeSvg("market-share", { top: 18, right: 62, bottom: 42, left: 96 });
      const rows = DATA.marketShare;
      const max = niceMax(Math.max(...rows.map((d) => d.value)));
      for (let i = 0; i <= 4; i++) {
        const value = (max / 4) * i;
        const x = inner.x + (inner.width * i) / 4;
        svg.appendChild(el("line", {
          class: "gridline",
          x1: x,
          x2: x,
          y1: inner.y,
          y2: inner.y + inner.height,
        }));
        svg.appendChild(textNode(x, inner.y + inner.height + 24, fmt.usdB(value), {
          "text-anchor": "middle",
          class: "axis",
        }));
      }
      const rowH = inner.height / rows.length;
      rows.forEach((d, i) => {
        const y = inner.y + i * rowH + 5;
        const width = (d.value / max) * inner.width;
        svg.appendChild(textNode(inner.x - 9, y + rowH / 2 + 4, d.reporter, { "text-anchor": "end", class: "axis" }));
        const rect = addHover(el("rect", {
          x: inner.x,
          y,
          width,
          height: Math.max(10, rowH - 9),
          fill: DATA.colors[d.reporter] || "#777",
        }), () => \`<strong>\${d.reporter}</strong><br>\${fmt.usdB(d.value)}<br>Share: \${fmt.pct(d.share)}\`);
        svg.appendChild(rect);
        svg.appendChild(textNode(inner.x + width + 6, y + rowH / 2 + 4, fmt.pct(d.share), { class: "axis" }));
      });
    }

    function renderComboTrend() {
      setLegend("thai-trend-legend", [
        { label: "Export value", color: DATA.colors.Thailand },
        { label: "Average USD/kg", color: DATA.colors.Other },
      ]);
      const { svg, inner } = makeSvg("thai-trend", { top: 14, right: 58, bottom: 36, left: 58 });
      const rows = DATA.thailandTrend;
      const maxValue = niceMax(Math.max(...rows.map((d) => d.value)));
      const maxPrice = Math.max(...rows.map((d) => d.unitValue)) * 1.18;
      const xStep = inner.width / rows.length;
      const yValue = scaleLinear(0, maxValue, inner.y + inner.height, inner.y);
      const yPrice = scaleLinear(0, maxPrice, inner.y + inner.height, inner.y);
      drawYAxis(svg, inner, maxValue, fmt.usdB);
      for (let i = 0; i <= 4; i++) {
        const v = (maxPrice / 4) * i;
        const y = yPrice(v);
        svg.appendChild(textNode(inner.x + inner.width + 10, y + 4, fmt.price(v).replace("/kg", ""), { class: "axis" }));
      }
      rows.forEach((d, i) => {
        const bw = xStep * 0.55;
        const x = inner.x + i * xStep + (xStep - bw) / 2;
        const y = yValue(d.value);
        const rect = addHover(el("rect", {
          x,
          y,
          width: bw,
          height: inner.y + inner.height - y,
          fill: DATA.colors.Thailand,
        }), () => \`<strong>\${d.year}</strong><br>Value: \${fmt.usdB(d.value)}<br>Weight: \${fmt.kgM(d.kg)}<br>Unit value: \${fmt.price(d.unitValue)}\`);
        svg.appendChild(rect);
        svg.appendChild(textNode(inner.x + i * xStep + xStep / 2, inner.y + inner.height + 23, String(d.year).slice(2), {
          "text-anchor": "middle",
          class: "axis",
        }));
      });
      const pts = rows.map((d, i) => [inner.x + i * xStep + xStep / 2, yPrice(d.unitValue), d]);
      svg.appendChild(el("polyline", {
        points: pts.map((p) => p[0] + "," + p[1]).join(" "),
        fill: "none",
        stroke: DATA.colors.Other,
        "stroke-width": 2.4,
      }));
      pts.forEach(([x, y, d]) => {
        svg.appendChild(addHover(el("circle", { cx: x, cy: y, r: 4.8, fill: DATA.colors.Other }), () => \`<strong>\${d.year}</strong><br>\${fmt.price(d.unitValue)}\`));
      });
    }

    function renderStacked(containerId, legendId, rows, keys, colorFn, formatter, tooltipTitle) {
      setLegend(legendId, keys.map((key) => ({ label: key, color: colorFn(key) })));
      const { svg, inner } = makeSvg(containerId, { top: 14, right: 24, bottom: 36, left: 62 });
      const totals = rows.map((row) => keys.reduce((sum, key) => sum + (row[key] || 0), 0));
      const max = niceMax(Math.max(...totals));
      const y = scaleLinear(0, max, inner.y + inner.height, inner.y);
      const xStep = inner.width / rows.length;
      drawYAxis(svg, inner, max, formatter);
      drawXAxis(svg, inner, rows.map((d) => String(d.year).slice(2)));
      rows.forEach((row, i) => {
        let acc = 0;
        const bw = xStep * 0.58;
        const x = inner.x + i * xStep + (xStep - bw) / 2;
        for (const key of keys) {
          const value = row[key] || 0;
          const y0 = y(acc);
          const y1 = y(acc + value);
          acc += value;
          if (!value) continue;
          svg.appendChild(addHover(el("rect", {
            x,
            y: y1,
            width: bw,
            height: Math.max(0, y0 - y1),
            fill: colorFn(key),
          }), () => \`<strong>\${tooltipTitle} \${row.year}</strong><br>\${key}: \${formatter(value)}\`));
        }
      });
    }

    function renderThailandDestinations() {
      const keys = [...DATA.thailandTopDestinations, "Other"];
      renderStacked("thai-destination", "thai-destination-legend", DATA.thailandDestinations, keys, (key) => DATA.colors[key] || {
        USA: DATA.colors.India,
        "South Africa": DATA.colors.Pakistan,
        China: DATA.colors["Viet Nam"],
        Benin: DATA.colors.USA,
        Iraq: DATA.colors.Myanmar,
        "China, Hong Kong SAR": DATA.colors.Cambodia,
      }[key] || DATA.colors.Other, fmt.usdB, "Thailand exports");
    }

    function renderIndonesiaImports() {
      const keys = DATA.indonesiaSuppliers;
      renderStacked("indonesia-imports", "indonesia-legend", DATA.indonesiaImports, keys, (key) => DATA.colors[key] || "#777", fmt.usdM, "Indonesia imports");
    }

    function renderMultiLine(containerId, legendId, series, valueKey, formatter, domainMaxPad = 1.12) {
      setLegend(legendId, series.map((s) => ({ label: s.reporter, color: DATA.colors[s.reporter] || "#777" })));
      const { svg, inner } = makeSvg(containerId, { top: 14, right: 24, bottom: 36, left: 58 });
      const all = series.flatMap((s) => s.values.map((d) => d[valueKey]).filter((v) => v !== null && v !== undefined));
      const max = niceMax(Math.max(...all) * domainMaxPad);
      const y = scaleLinear(0, max, inner.y + inner.height, inner.y);
      const years = DATA.meta.years;
      const x = (year) => inner.x + ((year - years[0]) / (years[years.length - 1] - years[0])) * inner.width;
      drawYAxis(svg, inner, max, formatter);
      years.forEach((year) => {
        svg.appendChild(textNode(x(year), inner.y + inner.height + 23, String(year).slice(2), {
          "text-anchor": "middle",
          class: "axis",
        }));
      });
      series.forEach((s) => {
        const pts = s.values
          .filter((d) => d[valueKey] !== null && d[valueKey] !== undefined)
          .map((d) => [x(d.year), y(d[valueKey]), d]);
        if (pts.length > 1) {
          svg.appendChild(el("polyline", {
            points: pts.map((p) => p[0] + "," + p[1]).join(" "),
            fill: "none",
            stroke: DATA.colors[s.reporter] || "#777",
            "stroke-width": s.reporter === "Thailand" ? 3 : 2,
          }));
        }
        pts.forEach(([cx, cy, d]) => {
          svg.appendChild(addHover(el("circle", {
            cx,
            cy,
            r: s.reporter === "Thailand" ? 4.8 : 4,
            fill: DATA.colors[s.reporter] || "#777",
          }), () => \`<strong>\${s.reporter} \${d.year}</strong><br>\${formatter(d[valueKey])}\`));
        });
      });
      if (containerId === "value-index") {
        DATA.policyEvents.forEach((event) => {
          const px = x(event.year);
          svg.appendChild(el("line", {
            x1: px,
            x2: px,
            y1: inner.y,
            y2: inner.y + inner.height,
            stroke: "#777",
            "stroke-dasharray": "3 3",
          }));
          svg.appendChild(textNode(px + 4, inner.y + 12, event.year, { class: "annotation" }));
        });
      }
    }

    function renderBenchmarkPrices() {
      renderMultiLine("benchmark-prices", "benchmark-legend", [
        { reporter: "Thai 5%", values: DATA.benchmarkPrices.map((d) => ({ year: d.year, price: d.thai5 })) },
        { reporter: "Thai 25%", values: DATA.benchmarkPrices.map((d) => ({ year: d.year, price: d.thai25 })) },
        { reporter: "Viet Nam 5%", values: DATA.benchmarkPrices.map((d) => ({ year: d.year, price: d.vietnam5 })) },
      ], "price", fmt.mt, 1.08);
    }

    function renderFxCompetitiveness() {
      setLegend("fx-legend", [
        { label: "THB per USD", color: DATA.colors.Thailand },
        { label: "Thailand USD/kg", color: DATA.colors.Other },
      ]);
      const { svg, inner } = makeSvg("fx-competitiveness", { top: 14, right: 58, bottom: 36, left: 58 });
      const rows = DATA.thailandExchangeRate.filter((d) => d.exchangeRate && d.unitValue);
      const maxFx = Math.max(...rows.map((d) => d.exchangeRate)) * 1.08;
      const maxPrice = Math.max(...rows.map((d) => d.unitValue)) * 1.18;
      const xStep = inner.width / DATA.meta.years.length;
      const x = (year) => inner.x + (DATA.meta.years.indexOf(year) + 0.5) * xStep;
      const yFx = scaleLinear(0, maxFx, inner.y + inner.height, inner.y);
      const yPrice = scaleLinear(0, maxPrice, inner.y + inner.height, inner.y);
      drawYAxis(svg, inner, maxFx, fmt.fx);
      for (let i = 0; i <= 4; i++) {
        const v = (maxPrice / 4) * i;
        svg.appendChild(textNode(inner.x + inner.width + 10, yPrice(v) + 4, fmt.price(v).replace("/kg", ""), { class: "axis" }));
      }
      DATA.meta.years.forEach((year, i) => {
        if (i % 2 === 0 || year === DATA.meta.latestTradeYear) {
          svg.appendChild(textNode(x(year), inner.y + inner.height + 23, String(year).slice(2), {
            "text-anchor": "middle",
            class: "axis",
          }));
        }
      });
      const fxPts = rows.map((d) => [x(d.year), yFx(d.exchangeRate), d]);
      const pricePts = rows.map((d) => [x(d.year), yPrice(d.unitValue), d]);
      svg.appendChild(el("polyline", {
        points: fxPts.map((p) => p[0] + "," + p[1]).join(" "),
        fill: "none",
        stroke: DATA.colors.Thailand,
        "stroke-width": 2.6,
      }));
      svg.appendChild(el("polyline", {
        points: pricePts.map((p) => p[0] + "," + p[1]).join(" "),
        fill: "none",
        stroke: DATA.colors.Other,
        "stroke-width": 2.2,
      }));
      fxPts.forEach(([cx, cy, d]) => {
        svg.appendChild(addHover(el("circle", { cx, cy, r: 4.4, fill: DATA.colors.Thailand }), () => \`<strong>\${d.year}</strong><br>FX: \${fmt.fx(d.exchangeRate)} THB/USD<br>Thai unit value: \${fmt.price(d.unitValue)}\`));
      });
      pricePts.forEach(([cx, cy, d]) => {
        svg.appendChild(addHover(el("circle", { cx, cy, r: 4, fill: DATA.colors.Other }), () => \`<strong>\${d.year}</strong><br>Thai unit value: \${fmt.price(d.unitValue)}<br>FX: \${fmt.fx(d.exchangeRate)} THB/USD\`));
      });
    }

    function renderCommodityBreakdown() {
      const keys = ["100610", "100620", "100630", "100640"];
      setLegend("commodity-legend", keys.map((key) => ({ label: DATA.subCodeLabels[key], color: DATA.colors[key] })));
      const { svg, inner } = makeSvg("commodity-breakdown", { top: 14, right: 18, bottom: 48, left: 58 });
      const rows = DATA.commodityBreakdown;
      const totals = rows.map((row) => keys.reduce((sum, key) => sum + (row[key] || 0), 0));
      const max = niceMax(Math.max(...totals));
      const y = scaleLinear(0, max, inner.y + inner.height, inner.y);
      const xStep = inner.width / rows.length;
      drawYAxis(svg, inner, max, fmt.usdB);
      rows.forEach((row, i) => {
        let acc = 0;
        const bw = xStep * 0.55;
        const x = inner.x + i * xStep + (xStep - bw) / 2;
        for (const key of keys) {
          const value = row[key] || 0;
          const y0 = y(acc);
          const y1 = y(acc + value);
          acc += value;
          if (!value) continue;
          svg.appendChild(addHover(el("rect", {
            x,
            y: y1,
            width: bw,
            height: Math.max(0, y0 - y1),
            fill: DATA.colors[key],
          }), () => \`<strong>\${row.reporter}</strong><br>\${DATA.subCodeLabels[key]}: \${fmt.usdB(value)}\`));
        }
        svg.appendChild(textNode(inner.x + i * xStep + xStep / 2, inner.y + inner.height + 23, row.reporter, {
          "text-anchor": "middle",
          class: "axis",
        }));
      });
    }

    function renderPremiumStrategy() {
      setLegend("premium-legend", ["Thailand", "India", "Viet Nam"].map((name) => ({ label: name, color: DATA.colors[name] })));
      const { svg, inner } = makeSvg("premium-strategy", { top: 14, right: 28, bottom: 44, left: 62 });
      const rows = DATA.premiumStrategy;
      const maxKg = niceMax(Math.max(...rows.map((d) => d.kg)));
      const maxPrice = Math.max(...rows.map((d) => d.unitValue)) * 1.18;
      const x = scaleLinear(0, maxKg, inner.x, inner.x + inner.width);
      const y = scaleLinear(0, maxPrice, inner.y + inner.height, inner.y);
      drawYAxis(svg, inner, maxPrice, fmt.price);
      for (let i = 0; i <= 4; i++) {
        const v = (maxKg / 4) * i;
        const px = x(v);
        svg.appendChild(el("line", { x1: px, x2: px, y1: inner.y, y2: inner.y + inner.height, stroke: "#eeeeee" }));
        svg.appendChild(textNode(px, inner.y + inner.height + 23, (v / 1e9).toFixed(1) + "B kg", {
          "text-anchor": "middle",
          class: "axis",
        }));
      }
      rows.forEach((d) => {
        const r = Math.max(5, Math.sqrt(d.value / 1e9) * 8);
        svg.appendChild(addHover(el("circle", {
          cx: x(d.kg),
          cy: y(d.unitValue),
          r,
          fill: DATA.colors[d.reporter],
          opacity: 0.78,
          stroke: "#ffffff",
          "stroke-width": 1.5,
        }), () => \`<strong>\${d.reporter}</strong><br>\${d.label}<br>Value: \${fmt.usdB(d.value)}<br>Volume: \${fmt.kgM(d.kg)}<br>Unit value: \${fmt.price(d.unitValue)}\`));
      });
    }

    function renderConcentrationRisk() {
      setLegend("concentration-legend", [
        { label: "HHI", color: DATA.colors.Thailand },
        { label: "Top-5 share", color: DATA.colors.Other },
      ]);
      const { svg, inner } = makeSvg("concentration-risk", { top: 14, right: 30, bottom: 46, left: 58 });
      const rows = DATA.concentration;
      const xStep = inner.width / rows.length;
      drawYAxis(svg, inner, 1, fmt.pct);
      rows.forEach((d, i) => {
        const groupX = inner.x + i * xStep + xStep * 0.18;
        const bw = xStep * 0.24;
        const hhiH = d.hhi * inner.height;
        const topH = d.top5Share * inner.height;
        const r1 = addHover(el("rect", {
          x: groupX,
          y: inner.y + inner.height - hhiH,
          width: bw,
          height: hhiH,
          fill: DATA.colors.Thailand,
        }), () => \`<strong>\${d.reporter}</strong><br>HHI: \${d.hhi.toFixed(3)}\`);
        const r2 = addHover(el("rect", {
          x: groupX + bw + 5,
          y: inner.y + inner.height - topH,
          width: bw,
          height: topH,
          fill: DATA.colors.Other,
        }), () => \`<strong>\${d.reporter}</strong><br>Top-5 share: \${fmt.pct(d.top5Share)}<br>\${d.topMarkets.map((m) => m.partner).join(", ")}\`);
        svg.appendChild(r1);
        svg.appendChild(r2);
        svg.appendChild(textNode(inner.x + i * xStep + xStep / 2, inner.y + inner.height + 23, d.reporter, {
          "text-anchor": "middle",
          class: "axis",
        }));
      });
    }

    function renderCompetitiveness() {
      setLegend("competitiveness-legend", DATA.competitiveness.map((d) => ({ label: d.reporter, color: DATA.colors[d.reporter] || "#777" })));
      const { svg, inner } = makeSvg("competitiveness", { top: 14, right: 28, bottom: 44, left: 62 });
      const rows = DATA.competitiveness;
      const maxShare = Math.max(...rows.map((d) => d.share)) * 1.12;
      const maxPrice = Math.max(...rows.map((d) => d.unitValue)) * 1.15;
      const x = scaleLinear(0, maxShare, inner.x, inner.x + inner.width);
      const y = scaleLinear(0, maxPrice, inner.y + inner.height, inner.y);
      drawYAxis(svg, inner, maxPrice, fmt.price);
      for (let i = 0; i <= 4; i++) {
        const v = (maxShare / 4) * i;
        const px = x(v);
        svg.appendChild(el("line", { x1: px, x2: px, y1: inner.y, y2: inner.y + inner.height, stroke: "#eeeeee" }));
        svg.appendChild(textNode(px, inner.y + inner.height + 23, fmt.pct(v), {
          "text-anchor": "middle",
          class: "axis",
        }));
      }
      rows.forEach((d) => {
        const r = Math.max(6, Math.sqrt(d.value / 1e9) * 5);
        svg.appendChild(addHover(el("circle", {
          cx: x(d.share),
          cy: y(d.unitValue),
          r,
          fill: DATA.colors[d.reporter] || "#777",
          opacity: 0.82,
          stroke: "#fff",
          "stroke-width": 1.5,
        }), () => \`<strong>\${d.reporter}</strong><br>Global share: \${fmt.pct(d.share)}<br>Unit value: \${fmt.price(d.unitValue)}<br>Export value: \${fmt.usdB(d.value)}\`));
        svg.appendChild(textNode(x(d.share) + r + 4, y(d.unitValue) + 4, d.reporter, { class: "axis" }));
      });
    }

    function renderAll() {
      renderMetrics();
      renderMarketShare();
      renderComboTrend();
      renderThailandDestinations();
      renderIndonesiaImports();
      renderMultiLine("value-index", "index-legend", DATA.valueIndex.map((d) => ({
        reporter: d.reporter,
        values: d.values.map((v) => ({ year: v.year, index: v.index })),
      })), "index", fmt.index, 1.05);
      renderMultiLine("price-comparison", "price-legend", DATA.priceComparison, "unitValue", fmt.price, 1.05);
      renderBenchmarkPrices();
      renderFxCompetitiveness();
      renderPremiumStrategy();
      renderConcentrationRisk();
      renderCommodityBreakdown();
      renderCompetitiveness();
    }

    renderAll();
    window.addEventListener("resize", () => {
      window.clearTimeout(window.__riceResize);
      window.__riceResize = window.setTimeout(renderAll, 120);
    });
  </script>
</body>
</html>`;
}
