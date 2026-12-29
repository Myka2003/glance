// Page-local behavior: align the selected year's metrics and keep its last known day visible.
customElements.define('engineering-calendar', class extends HTMLElement {
  connectedCallback() {
    this.addEventListener('change', this.update);
    this.observer = new MutationObserver(() => {
      if (this.querySelector('.lifelog-heat-cell')) {
        this.observer.disconnect();
        this.update();
      }
    });
    this.observer.observe(this, {childList:true, subtree:true});
    this.update();
  }
  disconnectedCallback() {
    this.observer.disconnect();
    this.removeEventListener('change', this.update);
  }
  update() {
    const year = this.querySelector('.lifelog-years input:checked')?.value;
    const scroll = this.querySelector('.lifelog-heat-scroll');
    const cell = this.querySelector('.lifelog-heat-cell:last-child');
    if (!year || !scroll || !cell) return;
    for (const row of this.querySelectorAll('[data-activity-year]'))
      row.hidden = row.dataset.activityYear !== year;
    const rect = cell.getBoundingClientRect();
    scroll.scrollLeft += rect.right - scroll.getBoundingClientRect().right + rect.width;
  }
});
