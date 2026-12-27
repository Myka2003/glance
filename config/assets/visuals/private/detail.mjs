export function nearest(xs, target) {
  let lo = 0,
    hi = xs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo && target - xs[lo - 1] <= xs[lo] - target ? lo - 1 : lo;
}

// Build paths once, without repeatedly copying a growing string. Gaps stay gaps.
export function area(values, x, y, base) {
  const parts = [];
  let first = 0,
    n = 0;
  function flush() {
    if (n > 1) parts.push(`L${x(first + n - 1)},${base} L${x(first)},${base} Z`);
    if (n === 1) parts.pop();
    n = 0;
  }
  values.forEach((v, i) => {
    if (v == null || v === '' || !Number.isFinite(+v)) {
      flush();
      return;
    }
    if (!n) first = i;
    parts.push(`${n ? 'L' : 'M'}${x(i)},${y(+v)}`);
    n++;
  });
  flush();
  return parts.join(' ');
}

export function mount(root, cols, { svg, label, tip, signal }) {
  const [ts, hrs, paces, elevs, dists] = cols;
  if (ts.length < 2) {
    root.textContent = '无时序数据';
    return;
  }
  const tMax = ts.reduce((m, v) => Math.max(m, +v || 0), 1);
  const dMax = dists.reduce((m, v) => Math.max(m, +v || 0), 0);
  const bands = [];
  for (const [key, title, raw] of [
    ['pace', '配速', paces],
    ['hr', '心率', hrs],
    ['elev', '海拔', elevs],
  ]) {
    const data = key === 'pace' ? raw.map((v) => (v > 0 ? v : null)) : raw;
    let lo = Infinity,
      hi = -Infinity,
      n = 0,
      sum = 0;
    for (const v of data)
      if (v != null && v !== '' && Number.isFinite(+v)) {
        lo = Math.min(lo, +v);
        hi = Math.max(hi, +v);
        n++;
        sum += Number(v);
      }
    if (n < 2) continue;
    if (key === 'pace') {
      lo = Math.max(lo, (0.68 * sum) / n);
      hi = (1.65 * sum) / n;
    }
    if (key === 'hr') {
      lo *= 0.55;
      hi += 2;
    }
    if (key === 'elev') {
      const span = hi - lo;
      lo -= span * 0.5 < lo ? span * 0.5 : 2;
      hi += span * 0.08;
    }
    bands.push({ key, title, data, lo, hi: hi > lo ? hi : lo + 1 });
  }
  const h = 52 + bands.length * 78,
    x = (t) => 44 + (t / tMax) * 676;
  const plot = svg(root, 'svg', { class: 'lifelog-detail-stack', viewBox: `0 0 720 ${h}` });
  const grid = (pos, dash) =>
    svg(plot, 'line', {
      x1: pos,
      x2: pos,
      y1: 8,
      y2: h - 44,
      stroke: 'var(--color-widget-content-border)',
      'stroke-dasharray': dash,
    });
  for (let km = 0; km < Math.floor(dMax); km += Math.max(1, Math.ceil(dMax / 24))) {
    const pos = 44 + (km / dMax) * 676;
    grid(pos, '2 4');
    label(plot, pos, h - 24, km);
  }
  if (dMax > 0) label(plot, 714, h - 24, '公里', 'end');
  const step = 15 * Math.max(1, Math.ceil(tMax / 240));
  for (let t = step; t < tMax; t += step) {
    grid(x(t), '4 4');
    label(plot, x(t), h - 10, `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`);
  }
  label(plot, 44, h - 10, '0 分钟', 'start');
  label(plot, 716, h - 10, `${Math.round(tMax)} 分钟`, 'end');
  bands.forEach(({ key, title, data, lo, hi }, i) => {
    const top = 8 + i * 78,
      base = top + 64,
      color = `var(--lifelog-${key})`;
    const y = (v) =>
      Math.round(
        top + 64 * Math.max(0, Math.min(1, (key === 'pace' ? v - lo : hi - v) / (hi - lo))),
      );
    const format = (v) => v.toFixed(key === 'pace' ? 2 : 0);
    label(plot, 40, top + 3, format(key === 'pace' ? lo : hi), 'end');
    label(plot, 40, base + 2, format(key === 'pace' ? hi : lo), 'end');
    label(plot, 10, top + 32, title).setAttribute('transform', `rotate(-90 10 ${top + 32})`);
    svg(plot, 'line', {
      x1: 44,
      x2: 720,
      y1: base,
      y2: base,
      stroke: 'var(--color-widget-content-border)',
    });
    svg(plot, 'path', {
      d: area(data, (j) => Math.round(x(ts[j])), y, base),
      fill: color,
      'fill-opacity': 0.15,
      stroke: color,
      'stroke-opacity': 0.7,
      'stroke-width': 1,
      'stroke-linejoin': 'round',
    });
  });
  const cursor = svg(plot, 'line', {
    class: 'lifelog-detail-cursor',
    y1: 8,
    y2: h - 36,
    stroke: 'var(--color-text-highlight)',
  });
  const hit = svg(plot, 'rect', {
    class: 'lifelog-detail-hit',
    x: 44,
    y: 8,
    width: 676,
    height: h - 44,
    fill: 'transparent',
  });
  const show = tip();
  let current = -1;
  function move(event) {
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      plot.getScreenCTM().inverse(),
    );
    const i = nearest(ts, ((point.x - 44) * tMax) / 676);
    if (current === i && event.type === 'pointermove') return;
    current = i;
    const pos = x(ts[i]);
    cursor.setAttribute('x1', pos);
    cursor.setAttribute('x2', pos);
    cursor.style.opacity = 0.65;
    const rows = [`${Math.round(ts[i])} 分钟`];
    for (const [name, col, unit] of [
      ['心率', hrs, 'bpm'],
      ['配速', paces, '分钟/公里'],
      ['海拔', elevs, 'm'],
      ['距离', dists, '公里'],
    ])
      if (col[i] != null && col[i] !== '') rows.push(`${name} ${col[i]} ${unit}`);
    show(event, rows.join('\n'));
  }
  hit.addEventListener('pointermove', move, { signal });
  hit.addEventListener('pointerdown', move, { signal });
  hit.addEventListener(
    'pointerleave',
    () => {
      current = -1;
      cursor.style.opacity = 0;
      show();
    },
    { signal },
  );
}
