export function totals(columns, count) {
  const sums = Array(count).fill(0);
  for (const col of columns)
    for (let i = 0; i < count; i++) sums[i] += Math.max(0, Number(col[i]) || 0);
  return sums;
}
export function mount(root, cols, { svg, label, tip, signal }) {
  const xs = cols[0],
    series = cols.slice(1, -1),
    notes = cols.at(-1);
  const sum = totals(series, xs.length),
    max = sum.reduce((a, b) => Math.max(a, b), 0) || 1;
  const plot = svg(root, 'svg', { class: 'lifelog-stack-svg', viewBox: '0 0 720 150' });
  label(plot, 0, 12, max.toFixed(0) + root.dataset.unit, 'start');
  const step = 668 / xs.length,
    width = step * 0.72;
  xs.forEach((day, i) => {
    const x = 44 + step * i + step * 0.14;
    let y = 124;
    const bar = svg(plot, 'g', { class: 'lifelog-stack-hit', 'data-i': i });
    if (!sum[i]) svg(bar, 'rect', { x, width, y: 123, height: 1, fill: 'var(--lifelog-empty)' });
    else
      series.forEach((col, s) => {
        if (!(col[i] > 0)) return;
        const height = (col[i] * 106) / max;
        y -= height;
        svg(bar, 'rect', { x, y, width, height, fill: `var(--lifelog-s${s % 8})` });
      });
    if (i % 6 === 0) label(plot, x + width / 2, 148, day);
  });
  const show = tip();
  function describe(e) {
    const bar = e.target.closest('[data-i]');
    if (!bar) return show();
    const i = Number(bar.dataset.i);
    show(e, [xs[i], notes[i]].filter(Boolean).join('\n'));
  }
  plot.addEventListener('pointerover', describe, { signal });
  plot.addEventListener('pointerdown', describe, { signal });
}
