// Column contract: ISO day, week number, weekday, count, weights..., label.
export function yearModel(columns) {
  const [dates = [], weeks = []] = columns;
  const series = columns.slice(4, -1),
    max = series.map(() => 0),
    years = new Map();
  const byWeek = new Map();
  for (let i = 0; i < dates.length; i++) {
    const year = dates[i].slice(0, 4),
      week = Number(weeks[i]);
    if (!years.has(year)) years.set(year, { start: week, weeks: 53 });
    const record = years.get(year);
    record.weeks = Math.max(record.weeks, week - record.start + 1);
    if (!byWeek.has(week)) byWeek.set(week, []);
    byWeek.get(week).push(i);
    series.forEach((col, s) => {
      max[s] = Math.max(max[s], Number(col[i]) || 0);
    });
  }
  return { series, max, years, byWeek };
}
let sequence = 0;
export function mount(root, columns, { svg, signal, tip }) {
  const [dates, weeks, wd, counts] = columns,
    labels = columns.at(-1);
  const { series, max, years, byWeek } = yearModel(columns);
  const choices = JSON.parse(root.dataset.years || '[]')
    .map(String)
    .filter((y) => years.has(y));
  const id = `cal-${++sequence}`,
    show = tip();
  root.classList.add('lifelog-years');
  const scroll = document.createElement('div'),
    wrap = document.createElement('div');
  scroll.className = 'lifelog-heat-scroll';
  wrap.className = 'lifelog-heat-wrap';
  scroll.append(wrap);
  function draw(year) {
    const { start, weeks: count } = years.get(year);
    wrap.replaceChildren();
    const plot = svg(wrap, 'svg', {
      class: 'lifelog-heat-svg',
      viewBox: `0 0 ${count * 14 + 33} 120`,
    });
    const text = (x, y, t, anchor = 'start') =>
      svg(
        plot,
        'text',
        { x, y, 'text-anchor': anchor, 'font-size': 9, fill: 'var(--color-text-base)' },
        t,
      );
    ['一', '三', '五'].forEach((t, i) => text(26, 30 + 28 * i, t, 'end'));
    for (let w = start; w < start + count; w++)
      for (const i of byWeek.get(w) || []) {
        const x = 30 + (weeks[i] - start) * 14,
          y = 20 + 14 * wd[i];
        if (dates[i].endsWith('-01') && dates[i].startsWith(year))
          text(x, 15, `${Number(dates[i].slice(5, 7))}月`);
        const attrs = { x, y, width: 12, height: 12, rx: 2, ry: 2 };
        const hit = { class: 'lifelog-heat-cell', 'data-i': i };
        const parts = [];
        let total = 0;
        if (counts[i] > 0)
          series.forEach((col, s) => {
            const weight = Number(col[i]);
            if (!(weight > 0)) return;
            total += weight;
            parts.push({
              weight,
              fill: `var(--lifelog-s${s % 8})`,
              opacity: Math.min(1, Math.max(0.3, (3 * weight + 1) / (max[s] + 3))),
            });
          });
        // Only split cells require a clip path. Most cells are just one rect.
        if (parts.length <= 1) {
          const p = parts[0];
          svg(plot, 'rect', {
            ...attrs,
            ...hit,
            fill: p?.fill || 'var(--lifelog-empty)',
            'fill-opacity': p?.opacity ?? 1,
          });
        } else {
          const clip = `${id}-${i}`;
          svg(svg(plot, 'clipPath', { id: clip }), 'rect', attrs);
          const g = svg(plot, 'g', { ...hit, 'clip-path': `url(#${clip})` });
          let cursor = x;
          for (const p of parts) {
            const width = (12 * p.weight) / total;
            svg(g, 'rect', {
              x: cursor,
              y,
              width,
              height: 12,
              fill: p.fill,
              'fill-opacity': p.opacity,
            });
            cursor += width;
          }
        }
      }
    // The current year can be partial. Reveal the last available date, not a blank December.
    const last=plot.querySelector('.lifelog-heat-cell:last-child');
    if(last && scroll.scrollWidth>scroll.clientWidth) {
      const box=last.getBoundingClientRect();
      scroll.scrollLeft+=box.right-scroll.getBoundingClientRect().right+box.width;
    }
  }
  if (!choices.length) {
    root.textContent = '暂无数据';
    return;
  }
  for (const year of choices) {
    const input = document.createElement('input'),
      label = document.createElement('label');
    input.type = 'radio';
    input.name = id;
    input.id = `${id}-${year}`;
    input.value = year;
    input.checked = year === choices[0];
    label.className = 'lifelog-year-btn';
    label.htmlFor = input.id;
    label.textContent = year + '年';
    root.append(input, label);
  }
  root.append(scroll);
  draw(choices[0]);
  root.addEventListener(
    'change',
    (e) => {
      if (e.target.name === id) {
        show();
        draw(e.target.value);
      }
    },
    { signal },
  );
  function describe(e) {
    const cell = e.target.closest('[data-i]');
    if (!cell) return show();
    const i = Number(cell.dataset.i);
    show(e, `${dates[i]} · ${counts[i]}${labels[i] ? '\n' + labels[i] : ''}`);
  }
  scroll.addEventListener('pointerover', describe, { signal });
  scroll.addEventListener('pointerdown', describe, { signal });
  scroll.addEventListener('pointerleave', () => show(), { signal });
}
