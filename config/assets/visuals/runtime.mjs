// A custom element mounts even when Glance inserts the page via innerHTML.
// Resolve only local module names declared by the packaged templates, on demand.
const validName = /^[a-z][a-z0-9-]*$/;
const observer = new IntersectionObserver(
  (entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || !target.isConnected) continue;
      observer.unobserve(target);
      target.mount();
    }
  },
  { rootMargin: '120px 0px' },
);

function svg(parent, name, attrs, text) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  if (text != null) el.textContent = text;
  parent.append(el);
  return el;
}
function label(parent, x, y, text, anchor = 'middle') {
  return svg(
    parent,
    'text',
    { x, y, 'text-anchor': anchor, 'font-size': 11, fill: 'var(--color-text-subdue)' },
    text,
  );
}

// A single tooltip per mounted plot instead of two listeners on every sample.
function tooltip(host, signal) {
  const tip = document.createElement('div');
  tip.className = 'lifelog-tip size-h6';
  tip.role = 'tooltip';
  tip.hidden = true;
  (host.closest('dialog') || document.body).append(tip);
  signal.addEventListener('abort', () => tip.remove(), { once: true });
  const hide = () => {
    tip.hidden = true;
  };
  host.addEventListener('pointerleave', hide, { signal });
  host.addEventListener('pointercancel', hide, { signal });
  window.addEventListener('scroll', hide, { capture: true, passive: true, signal });
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') hide();
    },
    { signal },
  );
  return (event, text) => {
    if (!text) return hide();
    tip.textContent = text;
    tip.hidden = false;
    const left = Math.max(
      6,
      Math.min(innerWidth - tip.offsetWidth - 6, event.clientX - tip.offsetWidth / 2),
    );
    const above = event.clientY - tip.offsetHeight - 12;
    tip.style.transform = `translate(${left}px, ${above >= 6 ? above : Math.min(innerHeight - tip.offsetHeight - 6, event.clientY + 12)}px)`;
  };
}

class Visual extends HTMLElement {
  #columns;

  connectedCallback() {
    this.removeAttribute('data-ready');
    this.removeAttribute('data-error');
    // The archive owns URL state, including library deep links below the fold.
    if (this.dataset.type === 'collection') this.mount();
    else observer.observe(this);
  }
  disconnectedCallback() {
    observer.unobserve(this);
    this.controller?.abort();
    this.replaceChildren();
  }
  async mount() {
    const { type, scope } = this.dataset;
    if (!validName.test(type || '') || !['public', 'private'].includes(scope)) return;
    const ctl = (this.controller = new AbortController());
    try {
      const { mount } = await import(`./${scope}/${type}.mjs`);
      if (ctl.signal.aborted) return;
      // Retain one decoded frame, not both the JSON copy and the parsed columns.
      const cols = (this.#columns ??= JSON.parse(this.dataset.values || '[]'));
      this.removeAttribute('data-values');
      if (!cols[0]?.length) {
        this.textContent = '暂无数据';
        return;
      }
      if (!cols.every((col) => Array.isArray(col) && col.length === cols[0].length))
        throw Error('columns');
      mount(this, cols, { svg, label, signal: ctl.signal, tip: () => tooltip(this, ctl.signal) });
      this.setAttribute('data-ready', '');
    } catch {
      if (ctl.signal.aborted) return;
      ctl.abort();
      this.textContent = '图表暂不可用';
      this.setAttribute('data-error', '');
    }
  }
}
customElements.define('lifelog-visual', Visual);
