export function pathData(series, point) {
  const parts = [];
  let start = true;
  series.forEach((v, i) => {
    if (v == null || v === '' || !Number.isFinite(+v)) {
      start = true;
      return;
    }
    parts.push((start ? 'M' : 'L') + point(+v, i));
    start = false;
  });
  return parts.join(' ');
}
export function mount(root, cols, { svg, label, tip, signal }) {
  const xs = cols[0],
    series = cols.slice(1, -1),
    notes = cols.at(-1);
  const x = (i) => 44 + (668 * i) / Math.max(1, xs.length - 1);
  let min = Infinity,
    max = -Infinity;
  for (const col of series)
    for (const v of col)
      if (v != null && v !== '' && Number.isFinite(+v)) {
        min = Math.min(min, +v);
        max = Math.max(max, +v);
      }
  if (!Number.isFinite(min)) {
    root.textContent = '暂无数据';
    return;
  }
  if (max === min) max = min + 1;
  const plot = svg(root, 'svg', { class: 'lifelog-line-svg', viewBox: '0 0 720 150' });
  label(plot, 0, 12, max.toFixed(1) + root.dataset.unit, 'start');
  label(plot, 0, 124, min.toFixed(1) + root.dataset.unit, 'start');
  series.forEach((col, s) =>
    svg(plot, 'path', {
      d: pathData(
        col,
        (v, i) => `${x(i).toFixed(1)},${(18 + ((max - v) * 106) / (max - min)).toFixed(1)}`,
      ),
      fill: 'none',
      stroke: `var(--lifelog-s${s % 8})`,
      'stroke-width': 2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );
  for (let i = 0; i < xs.length; i += 6) label(plot, x(i), 148, xs[i]);
  const show = tip();
  let prev = -1;
  function move(e) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(plot.getScreenCTM().inverse());
    const i = Math.min(
      xs.length - 1,
      Math.max(0, Math.round(((p.x - 44) * (xs.length - 1)) / 668)),
    );
    if (i === prev && e.type === 'pointermove') return;
    prev = i;
    show(e, [xs[i], notes[i]].filter(Boolean).join('\n'));
  }
  plot.addEventListener('pointermove', move, { signal });
  plot.addEventListener('pointerdown', move, { signal });
  plot.addEventListener(
    'pointerleave',
    () => {
      prev = -1;
      show();
    },
    { signal },
  );
}
