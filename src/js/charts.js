import { getState, getActiveSolves } from "./storage.js";
import {
  formatAverage,
  formatTime,
  applyPenalty,
  buildHistogram,
  cutTimes,
  isShown,
  outlierLimit,
  rollingAverages,
} from "./utils.js";

let ChartClass = null;
let trendChart = null;
let histogramChart = null;

const trendCanvas = () => document.getElementById("chart-trend");
const histogramCanvas = () => document.getElementById("chart-histogram");
const rangeSelect = () => document.getElementById("chart-range");

const loadChartModule = async () => {
  try {
    const module = await import("chart.js/auto");
    ChartClass = module.default ?? module.Chart;
  } catch (error) {
    console.warn("Charts unavailable without Chart.js.", error);
    document.getElementById("chart-fallback")?.classList.remove("hide");
  }
};

const getChartColors = () => {
  const styles = getComputedStyle(document.documentElement);
  const read = (name) => styles.getPropertyValue(name).trim();
  return {
    text: read("--color-text"),
    muted: read("--color-muted"),
    border: read("--color-border"),
    surface: read("--color-surface-solid"),
    ao5: read("--chart-ao5"),
    ao12: read("--chart-ao12"),
  };
};

const toSeconds = (value) => (typeof value === "number" ? value / 1000 : null);

// Whole seconds on the axis, decimals only when the steps need them
const axisTime = (value, _index, ticks) => {
  const step = ticks.length > 1 ? Math.abs(ticks[1].value - ticks[0].value) : 1;
  return formatAverage(value * 1000, step >= 1 ? 0 : step >= 0.1 ? 1 : 2);
};

const buildTrend = (solves, colors) => {
  const total = solves.length;
  const range = Number(rangeSelect()?.value) || total;
  const count = Math.min(range, total);
  // Averages come from all solves, so the first one shown already has its Ao5 and Ao12
  const latest = (values) => values.slice(0, count).reverse();
  const line = (label, size, color) => ({
    label,
    data: latest(rollingAverages(solves, size).map(toSeconds)),
    borderColor: color,
    backgroundColor: color,
    borderWidth: 2,
    pointRadius: 0,
    pointHitRadius: 0,
    spanGaps: true,
  });
  const singles = latest(solves.map((solve) => toSeconds(applyPenalty(solve))));
  const limit = outlierLimit(singles.filter((value) => value !== null));
  return {
    // The axis stops there, and the dots above it sit on the edge
    limit,
    labels: Array.from({ length: count }, (_, i) => total - count + i + 1),
    datasets: [
      line("Ao12", 12, colors.ao12),
      line("Ao5", 5, colors.ao5),
      {
        label: "Single",
        data: singles.map((value) => (limit && value > limit ? limit : value)),
        times: singles,
        // Whole dots on the edge
        clip: 5,
        borderColor: colors.muted,
        backgroundColor: colors.muted,
        // Dots only: a line through every single hides the averages
        showLine: false,
        pointRadius: count > 300 ? 1 : 2,
        pointHoverRadius: 4,
      },
    ],
  };
};

const buildBars = (solves, colors) => {
  const { size, bins } = buildHistogram(
    solves.map((solve) => toSeconds(applyPenalty(solve))).filter((value) => value !== null)
  );
  const digits = size < 1 ? 1 : 0;
  const label = (seconds) => formatAverage(seconds * 1000, digits);
  return {
    labels: bins.map(({ start, over }) => (over ? `> ${label(start)}` : label(start))),
    ranges: bins.map(({ start, end, over }) => {
      if (over) {
        return `Over ${label(start)}`;
      }
      return start === end ? label(start) : `${label(start)} to ${label(end)}`;
    }),
    datasets: [
      {
        label: "Solves",
        data: bins.map(({ count }) => count),
        backgroundColor: colors.muted,
        borderRadius: { topLeft: 4, topRight: 4 },
        categoryPercentage: 1,
        barPercentage: 0.92,
      },
    ],
  };
};

const baseOptions = (colors) => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: false,
  scales: {
    x: {
      ticks: { color: colors.muted, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 },
      grid: { display: false },
    },
    y: { ticks: { color: colors.muted, maxTicksLimit: 6 }, grid: { color: colors.border } },
  },
  plugins: {
    legend: { display: false },
    tooltip: {
      backgroundColor: colors.surface,
      titleColor: colors.text,
      bodyColor: colors.text,
      borderColor: colors.border,
      borderWidth: 1,
    },
  },
});

const trendOptions = (colors, precision, limit) => {
  const options = baseOptions(colors);
  options.scales.y.max = limit ?? undefined;
  options.interaction = { mode: "index", intersect: false };
  options.scales.y.ticks.callback = axisTime;
  options.plugins.legend = {
    display: true,
    align: "end",
    reverse: true,
    labels: { color: colors.muted, usePointStyle: true, pointStyle: "circle", boxHeight: 6 },
  };
  options.plugins.tooltip.reverse = true;
  options.plugins.tooltip.callbacks = {
    title: ([item]) => `Solve ${item.label}`,
    label: ({ dataset, dataIndex, parsed }) =>
      ` ${dataset.label}  ${
        dataset.times
          ? formatTime(dataset.times[dataIndex] * 1000, precision)
          : formatAverage(parsed.y * 1000, precision)
      }`,
  };
  return options;
};

const histogramOptions = (colors) => {
  const options = baseOptions(colors);
  options.scales.y.ticks.precision = 0;
  options.plugins.tooltip.callbacks = {
    title: ([item]) => item.chart.data.ranges[item.dataIndex],
  };
  return options;
};

const draw = (chart, canvas, type, data, options) => {
  if (!chart) {
    return new ChartClass(canvas, { type, data, options });
  }
  chart.data = data;
  chart.options = options;
  chart.update();
  return chart;
};

export const renderCharts = () => {
  if (!ChartClass || !isShown(trendCanvas()) || !histogramCanvas()) {
    return;
  }

  const { precision } = getState().settings;
  const solves = cutTimes(getActiveSolves(), precision);
  const colors = getChartColors();
  const trend = buildTrend(solves, colors);
  trendChart = draw(
    trendChart,
    trendCanvas(),
    "line",
    trend,
    trendOptions(colors, precision, trend.limit)
  );
  histogramChart = draw(
    histogramChart,
    histogramCanvas(),
    "bar",
    buildBars(solves, colors),
    histogramOptions(colors)
  );
};

export const initCharts = async () => {
  rangeSelect()?.addEventListener("change", renderCharts);
  await loadChartModule();
  renderCharts();
};
