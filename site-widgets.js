(function () {
  'use strict';
  const path = window.location.pathname;
  if (/^\/(?:admin(?:\.html)?(?:\/|$)|api(?:\/|$)|cdn-cgi(?:\/|$))/.test(path)) return;
  if (document.documentElement.dataset.youngskylarkWidgets === 'ready') return;
  document.documentElement.dataset.youngskylarkWidgets = 'ready';

  const numberFormat = new Intl.NumberFormat('en-US');
  const rateFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const clockFormatters = {
    newYork: {
      time: new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: true, timeZoneName: 'short' }),
      date: new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric' })
    },
    seoul: {
      time: new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: true, timeZoneName: 'short' }),
      date: new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', weekday: 'short', month: 'short', day: 'numeric' })
    }
  };
  const targets = [];
  let clockTimer = null;
  let dataRequest = null;
  let lastRefresh = 0;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function heading(text) {
    return element('h2', 'widget-heading', text);
  }
  function makeWidgets() {
    const stack = element('div', 'widget-stack');
    const views = element('section', 'live-widget widget-views');
    views.setAttribute('aria-label', 'Page views');
    views.append(heading('Views'));
    const viewGrid = element('div', 'widget-view-grid');
    const todayGroup = element('div', 'widget-view-item');
    const today = element('strong', 'widget-value', '—');
    todayGroup.append(today, element('span', 'widget-label', 'Today (KST)'));
    const totalGroup = element('div', 'widget-view-item');
    const total = element('strong', 'widget-value', '—');
    totalGroup.append(total, element('span', 'widget-label', 'Total'));
    viewGrid.append(todayGroup, totalGroup);
    const chart = element('figure', 'views-chart');
    chart.append(element('figcaption', 'views-chart-empty', 'Loading daily history…'));
    views.append(viewGrid, chart, element('p', 'widget-source', 'Filtered page views · since launch.'));

    const clock = element('section', 'live-widget widget-clocks');
    clock.setAttribute('aria-label', 'Current local times');
    clock.setAttribute('aria-live', 'off');
    clock.append(heading('Local time'));
    const clockTargets = {};
    [
      ['newYork', 'New York · ET'],
      ['seoul', 'Seoul · KST']
    ].forEach(([key, label]) => {
      const row = element('div', 'widget-clock-row');
      const labelNode = element('span', 'widget-clock-place', label);
      const time = element('time', 'widget-clock-time', '—');
      const date = element('span', 'widget-clock-date', '—');
      const reading = element('span', 'widget-clock-reading');
      reading.append(time, date);
      row.append(labelNode, reading);
      clock.append(row);
      clockTargets[key] = { time, date };
    });

    const exchange = element('section', 'live-widget widget-exchange');
    exchange.setAttribute('aria-label', 'US dollar to Korean won reference exchange rate');
    exchange.append(heading('USD / KRW'));
    const rate = element('p', 'widget-fx-rate', '1 USD = — KRW');
    const source = element('p', 'widget-source', 'Reference rate unavailable.');
    exchange.append(rate, source);
    stack.append(views, clock, exchange);
    targets.push({ today, total, chart, clock: clockTargets, rate, source });
    return stack;
  }

  function install() {
    document.querySelectorAll('.right-rail').forEach(rail => {
      const utilities = makeWidgets();
      const slots = rail.querySelectorAll('.portal-live-widgets[data-widget]');
      if(slots.length){slots.forEach(host=>{const widget=utilities.querySelector('.widget-'+host.dataset.widget);if(widget)host.append(widget);});return;}
      const paperIndex = rail.querySelector('.publication-index');
      if (paperIndex && /^\/research(?:\.html)?\/?$/.test(path)) {
        rail.classList.add('research-rail');
        rail.prepend(paperIndex);
        paperIndex.insertAdjacentElement('afterend', utilities);
      } else { const host=rail.querySelector('.portal-live-widgets'); if(host)host.append(utilities);else {const search=rail.querySelector('.site-search');if(search)search.insertAdjacentElement('afterend',utilities);else rail.prepend(utilities);} }
    });
    const mobile = element('details', 'widget-mobile');
    const summary = element('summary', '', 'Live widgets');
    mobile.append(summary, makeWidgets());
    const mobileToc = document.querySelector('.mobile-toc');
    const topbar = document.querySelector('.topbar') || document.querySelector('header');
    if (mobileToc) mobileToc.insertAdjacentElement('afterend', mobile);
    else if (topbar) topbar.insertAdjacentElement('afterend', mobile);
    else document.body.prepend(mobile);
    if (!document.querySelector('.right-rail')) mobile.classList.add('widget-mobile-only');
    applyVisibility();
    updateClocks();
    scheduleClock();
    loadData(true);
    document.addEventListener('visibilitychange', () => {
      if (clockTimer !== null) { clearTimeout(clockTimer); clockTimer = null; }
      if (!document.hidden) {
        updateClocks();
        scheduleClock();
        if (Date.now() - lastRefresh > 300000) loadData(false);
      }
    });
  }

  function applyVisibility(event) {
    const host=document.querySelector('.portal-live-widgets[data-widgets]');
    const configured=event?.detail?.config?.sidebarWidgets;
    let order=Array.isArray(configured)?configured:document.documentElement.hasAttribute('data-sidebar-widgets')?document.documentElement.dataset.sidebarWidgets.split(','):host?host.dataset.widgets.split(','):null;
    if(!order)return;
    const enabled=new Set(order);
    const selectors={views:'.widget-views',clocks:'.widget-clocks',exchange:'.widget-exchange'};
    Object.entries(selectors).forEach(([key,selector])=>document.querySelectorAll(selector).forEach(el=>el.hidden=!enabled.has(key)));
    document.querySelectorAll('.widget-stack').forEach(stack=>{stack.hidden=!['views','clocks','exchange'].some(key=>enabled.has(key));order.forEach(key=>{const selector=selectors[key];if(selector){const section=stack.querySelector(selector);if(section)stack.append(section);}});});
    document.querySelectorAll('.widget-mobile').forEach(el=>el.hidden=!['views','clocks','exchange'].some(key=>enabled.has(key)));
  }
  document.addEventListener('portal:updated',applyVisibility);
  function updateClocks() {
    const now = new Date();
    targets.forEach(target => {
      Object.entries(clockFormatters).forEach(([key, formatter]) => {
        target.clock[key].time.textContent = formatter.time.format(now);
        target.clock[key].time.dateTime = now.toISOString();
        target.clock[key].date.textContent = formatter.date.format(now);
      });
    });
  }

  function scheduleClock() {
    if (document.hidden) return;
    clockTimer = setTimeout(() => {
      clockTimer = null;
      updateClocks();
      scheduleClock();
    }, 60000 - (Date.now() % 60000) + 30);
  }

  async function request(url, options) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      return await fetch(url, { credentials: 'omit', cache: 'no-store', ...options, signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }
  }

  async function registerView() {
    const key = 'youngskylark:view:' + path;
    const now = Date.now();
    try {
      const previous = Number(sessionStorage.getItem(key));
      if (Number.isFinite(previous) && previous > 0 && now >= previous && now - previous < 30000) return;
    } catch (_) {
      // Storage can be disabled. A page view can still be counted.
    }
    try {
      const response = await request('/api/views', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ path, referrer: (()=>{try{return document.referrer?new URL(document.referrer).origin:'';}catch{return '';}})() }),
        keepalive: true
      });
      if (response.ok) {
        try { sessionStorage.setItem(key, String(now)); } catch (_) { /* Optional duplicate suppression. */ }
      }
    } catch (_) {
      // A counter error must never interrupt the page.
    }
  }

  function validCount(value) {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  }

  function renderHistory(container, raw) {
    container.replaceChildren();
    const valid = Array.isArray(raw) && raw.length <= 30 && raw.every((point, i) =>
      point && /^\d{4}-\d{2}-\d{2}$/.test(point.date) && validCount(point.total) &&
      (i === 0 || (point.date > raw[i - 1].date && point.total >= raw[i - 1].total)));
    if (!valid || !raw.length) {
      container.append(element('figcaption', 'views-chart-empty', valid ? 'Daily history will appear as views are recorded.' : 'Daily history unavailable.'));
      return;
    }
    const series = raw;
    const label = element('p', 'views-chart-heading', 'Cumulative views');
    const NS = 'http://www.w3.org/2000/svg';
    function svgNode(tag, attrs) {
      const node = document.createElementNS(NS, tag);
      Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, String(value)));
      return node;
    }
    const svg = svgNode('svg', { viewBox: '0 0 240 132', role: 'img', 'aria-label': 'Daily cumulative page views in Korea Standard Time', class: 'views-chart-svg' });
    const title = svgNode('title', {});
    title.textContent = 'Cumulative views, ' + series[0].date + ' to ' + series[series.length - 1].date;
    svg.append(title);
    const left = 34, right = 230, top = 13, bottom = 103;
    const max = Math.max(1, series[series.length - 1].total);
    const x = i => series.length === 1 ? (left + right) / 2 : left + i / (series.length - 1) * (right - left);
    const y = total => bottom - total / max * (bottom - top);
    [0, max].forEach(value => {
      const yy = y(value);
      svg.append(svgNode('line', { x1: left, y1: yy, x2: right, y2: yy, class: 'views-chart-grid' }));
      const tick = svgNode('text', { x: left - 6, y: yy + 4, 'text-anchor': 'end', class: 'views-chart-tick' });
      tick.textContent = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
      svg.append(tick);
    });
    if (series.length > 1) svg.append(svgNode('polyline', { points: series.map((p, i) => x(i) + ',' + y(p.total)).join(' '), class: 'views-chart-line' }));
    const activeLine = svgNode('line', { x1: x(series.length - 1), y1: top, x2: x(series.length - 1), y2: bottom, class: 'views-chart-marker' });
    const activePoint = svgNode('circle', { cx: x(series.length - 1), cy: y(series[series.length - 1].total), r: 3.5, class: 'views-chart-point' });
    svg.append(activeLine, activePoint);
    const endpointIndexes = series.length === 1 ? [0] : [0, series.length - 1];
    endpointIndexes.forEach(i => {
      const tick = svgNode('text', { x: x(i), y: 123, 'text-anchor': series.length === 1 ? 'middle' : i === 0 ? 'start' : 'end', class: 'views-chart-tick' });
      tick.textContent = series[i].date.slice(5).replace('-', '/');
      svg.append(tick);
    });
    const caption = element('figcaption', 'views-chart-caption');
    const range = element('input', 'views-chart-range');
    range.type = 'range'; range.min = '0'; range.max = String(series.length - 1); range.step = '1'; range.value = range.max;
    range.setAttribute('aria-label', 'Choose date for cumulative page views');
    if (series.length === 1) range.hidden = true;
    function select(index) {
      const point = series[index];
      caption.textContent = point.date + ' · ' + numberFormat.format(point.total) + ' views';
      range.value = String(index); range.setAttribute('aria-valuetext', caption.textContent);
      activeLine.setAttribute('x1', x(index)); activeLine.setAttribute('x2', x(index));
      activePoint.setAttribute('cx', x(index)); activePoint.setAttribute('cy', y(point.total));
    }
    range.addEventListener('input', () => select(Number(range.value)));
    svg.addEventListener('pointermove', event => {
      if (event.pointerType === 'touch') return;
      const rect = svg.getBoundingClientRect();
      const position = (event.clientX - rect.left) / rect.width * 240;
      const index = series.length === 1 ? 0 : Math.max(0, Math.min(series.length - 1, Math.round((position - left) / (right - left) * (series.length - 1))));
      select(index);
    });
    select(series.length - 1);
    container.append(label, svg, range, caption, element('p', 'views-chart-note', series.length === 1 ? 'First day of history · KST' : 'Daily totals · last ' + series.length + ' days · KST'));
  }

  function renderData(data) {
    const views = data && data.views;
    const exchange = data && data.exchange;
    const viewsValid = views && validCount(views.today) && validCount(views.total);
    const exchangeValid = exchange && exchange.base === 'USD' && exchange.quote === 'KRW' &&
      typeof exchange.rate === 'number' && Number.isFinite(exchange.rate) && exchange.rate > 0;
    targets.forEach(target => {
      target.today.textContent = viewsValid ? numberFormat.format(views.today) : '—';
      target.total.textContent = viewsValid ? numberFormat.format(views.total) : '—';
      renderHistory(target.chart, viewsValid ? views.history : null);
      target.rate.textContent = exchangeValid ? '1 USD = ' + rateFormat.format(exchange.rate) + ' KRW' : '1 USD = — KRW';
      target.source.replaceChildren();
      if (!exchangeValid) {
        target.source.textContent = 'Reference rate unavailable.';
        return;
      }
      let referenceDate = '';
      if (typeof exchange.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(exchange.date)) referenceDate = exchange.date;
      target.source.append(document.createTextNode('Reference rate' + (referenceDate ? ' · ' + referenceDate : '') + '. '));
      let sourceUrl;
      try {
        sourceUrl = new URL(exchange.sourceUrl);
        if (sourceUrl.protocol !== 'https:') sourceUrl = null;
      } catch (_) { sourceUrl = null; }
      const sourceLabel = typeof exchange.source === 'string' && exchange.source.trim() ? exchange.source.trim() : 'Source';
      if (sourceUrl) {
        const link = element('a', '', sourceLabel);
        link.href = sourceUrl.href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        target.source.append(link);
      } else {
        target.source.append(document.createTextNode(sourceLabel));
      }
    });
  }

  function loadData(countView) {
    if (dataRequest) return dataRequest;
    dataRequest = (async () => {
      if (countView) await registerView();
      try {
        const response = await request('/api/widgets', { headers: { 'Accept': 'application/json' } });
        if (!response.ok || !(response.headers.get('content-type') || '').includes('application/json')) throw new Error('Widget data unavailable');
        const data = await response.json();
        renderData(data);
        lastRefresh = Date.now();
      } catch (_) {
        renderData(null);
        lastRefresh = Date.now();
      }
    })().finally(() => { dataRequest = null; });
    return dataRequest;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, { once: true });
  else install();
})();

