// Charts (Chart.js, loaded only when a page needs it).
// Colours are checked for colour-blind safety and contrast; every chart also
// has labels or a table so no value depends on colour alone.

let loading = null;

export function ensureCharts() {
  if (window.Chart) return Promise.resolve(window.Chart);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/vendor/chart.umd.min.js';
      s.onload = () => { setDefaults(window.Chart); resolve(window.Chart); };
      s.onerror = () => { loading = null; reject(new Error('Could not load the charts.')); };
      document.head.appendChild(s);
    });
  }
  return loading;
}

function dark() {
  return document.documentElement.dataset.theme === 'dark';
}

export function palette() {
  const d = dark();
  return {
    ink: d ? '#F8EEDF' : '#2B2118',
    muted: d ? '#A8957F' : '#8D7A66',
    grid: d ? '#46382B' : '#E9D9C1',
    surface: d ? '#2A211B' : '#FFFBF4',
    // Result bands: Distinction, First class, Pass, Below pass
    bands: d ? ['#22C59A', '#3BA7FF', '#FFC83D', '#F2547D'] : ['#16A37F', '#2B8FE6', '#E59F00', '#E0446C'],
    absent: d ? '#7C6D5D' : '#B5A38D',
    series1: '#FF6B4A',
    series2: '#7B61FF',
    aqua: d ? '#22C59A' : '#16A37F',
    violet: '#7B61FF'
  };
}

export const BANDS = [
  { key: 'distinction', label: 'Distinction', range: '80% and above', min: 80 },
  { key: 'first', label: 'First class', range: '60-79%', min: 60 },
  { key: 'pass', label: 'Pass', range: '33-59%', min: 33 },
  { key: 'below', label: 'Below pass', range: 'under 33%', min: -Infinity }
];

export function bandIndex(pct) {
  return BANDS.findIndex(b => pct >= b.min);
}

function setDefaults(Chart) {
  const p = palette();
  Chart.defaults.font.family = "'Lexend', 'Plus Jakarta Sans', system-ui, sans-serif";
  Chart.defaults.font.size = 12;
  Chart.defaults.color = p.muted;
  Chart.defaults.borderColor = p.grid;
  Chart.defaults.plugins.tooltip.backgroundColor = '#2B2118';
  Chart.defaults.plugins.tooltip.titleColor = '#FFFBF4';
  Chart.defaults.plugins.tooltip.bodyColor = '#F5EAD8';
  Chart.defaults.plugins.tooltip.padding = 11;
  Chart.defaults.plugins.tooltip.cornerRadius = 12;
  Chart.defaults.maintainAspectRatio = false;
  Chart.defaults.animation.duration = 400;
}

// Writes each bar's value at its tip (skips empty bars).
export const valueLabels = {
  id: 'valueLabels',
  afterDatasetsDraw(chart, args, opts) {
    const { ctx } = chart;
    const p = palette();
    ctx.save();
    ctx.font = `600 11px 'Lexend', 'Plus Jakarta Sans', system-ui, sans-serif`;
    ctx.fillStyle = p.ink;
    ctx.textAlign = 'center';
    chart.data.datasets.forEach((ds, i) => {
      const meta = chart.getDatasetMeta(i);
      if (meta.hidden) return;
      meta.data.forEach((bar, j) => {
        const v = ds.data[j];
        if (v === null || v === undefined) return;
        const text = `${Math.round(v * 10) / 10}${opts && opts.suffix !== undefined ? opts.suffix : '%'}`;
        ctx.fillText(text, bar.x, bar.y - 6);
      });
    });
    ctx.restore();
  }
};

export function makeChart(canvas, config) {
  if (!canvas || !window.Chart || !canvas.isConnected) return null;
  setDefaults(window.Chart);
  // Pages are redrawn often; free charts whose canvas has left the page.
  Object.values(window.Chart.instances).forEach(c => { if (!c.canvas || !c.canvas.isConnected) c.destroy(); });
  const existing = window.Chart.getChart(canvas);
  if (existing) existing.destroy();
  return new window.Chart(canvas, config);
}

export function percentAxis(p) {
  return {
    min: 0,
    max: 100,
    grid: { color: p.grid },
    border: { display: false },
    ticks: { stepSize: 25, callback: v => `${v}%` }
  };
}
