export function paginate(count, width, index) {
  const size = width <= 650 ? 6 : 24;
  const pages = Math.ceil(count / size);
  const start = Math.max(0, Math.min(pages - 1, Math.floor(index / size))) * size;
  return { start, size, pages };
}
export function safeURL(raw) {
  // Support same-origin static assets without accepting network-path references or traversal.
  if (typeof raw === 'string' && /^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/.test(raw)) return raw;
  try {
    const u = new URL(raw);
    return ['http:', 'https:'].includes(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
}
function element(tag, css, text) {
  const el = document.createElement(tag);
  el.className = css;
  if (text != null) el.textContent = text;
  return el;
}
function poster(cols, i) {
  const title = cols[0][i],
    url = safeURL(cols[7][i]),
    cover = safeURL(cols[8][i]);
  const item = element('li', 'lifelog-poster');
  const link = element(url ? 'a' : 'span', 'lifelog-poster-cover');
  if (url) {
    link.href = url;
    link.target = '_blank';
    link.rel = 'noreferrer';
    link.setAttribute('aria-label', title);
  }
  if (cover) {
    const img = new Image();
    img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = title;
    img.src = cover;
    link.append(img);
  } else link.append(element('span', 'lifelog-work-ph'));
  const meta = element('div', 'lifelog-poster-meta'),
    row = element('div', 'lifelog-poster-review');
  row.append(element('span', 'lifelog-poster-comment', cols[6][i] || '\u00a0'));
  const stars = element('span', 'lifelog-work-stars lifelog-poster-stars');
  const score = Math.max(0, Math.min(5, Math.trunc(Number(cols[5][i])) || 0));
  stars.setAttribute('role', 'img');
  stars.setAttribute('aria-label', `${score} / 5`);
  if (score) stars.append(element('span', 'lifelog-star on', '★'.repeat(score)));
  if (score < 5) stars.append(element('span', 'lifelog-star off', '★'.repeat(5 - score)));
  row.append(stars);
  meta.append(row);
  item.append(link, meta);
  return item;
}
export function mount(root, cols, { signal }) {
  const count = cols[0].length;
  const grid = element('ul', 'lifelog-poster-wall'),
    nav = element('div', 'lifelog-poster-pager-btns');
  root.append(grid, nav);
  let index = 0,
    visibleKey = '';
  function render(width) {
    if (!width) {
      visibleKey = '';
      grid.replaceChildren();
      return;
    }
    const { start, size, pages } = paginate(count, width, index);
    const key = `${start}:${size}`;
    if (key === visibleKey) return;
    visibleKey = key;
    const frag = document.createDocumentFragment();
    for (let i = start; i < Math.min(count, start + size); i++) frag.append(poster(cols, i));
    grid.replaceChildren(frag);
    nav.replaceChildren();
    if (pages <= 1) return;
    function add(text, n, cls) {
      const b = element('button', cls, text);
      b.type = 'button';
      b.dataset.index = n;
      if (start === n) b.setAttribute('aria-current', 'page');
      nav.append(b);
    }
    if (start) add('‹ 上一页', start - size, 'lifelog-poster-nav');
    for (let p = 0; p < pages; p++) add(String(p + 1), p * size, 'lifelog-poster-page-btn');
    if (start + size < count) add('下一页 ›', start + size, 'lifelog-poster-nav');
  }
  nav.addEventListener(
    'click',
    (e) => {
      if (!e.target.matches('button[data-index]')) return;
      index = Number(e.target.dataset.index);
      render(root.clientWidth);
      nav.querySelector('[aria-current]')?.focus({ preventScroll: true });
    },
    { signal },
  );
  const ro = new ResizeObserver(([entry]) => render(entry.contentRect.width));
  ro.observe(root);
  signal.addEventListener('abort', () => ro.disconnect(), { once: true });
  render(root.clientWidth);
}
