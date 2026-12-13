'use strict';
// الطلبات tab for the Kenzz Tech dashboard. Loads orders from /api/admin/orders,
// opens one order to change its status, and downloads the matching orders as CSV.
(function () {
  const $ = (id) => document.getElementById(id);
  const STATUS = { new: 'جديد', confirmed: 'تم التأكيد', delivered: 'تم التسليم', cancelled: 'ملغي' };
  const PAY = { cash: 'كاش', instapay: 'إنستا باي' };
  const num = new Intl.NumberFormat('ar-EG');
  const egp = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 0 });
  const when = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });

  const state = { orders: [], total: 0, current: null, busy: false, timer: 0 };

  const errors = {
    session: 'انتهت الجلسة. سجّل الدخول تاني.',
    invalid: 'البيانات مش صحيحة.',
    unavailable: 'الخدمة مش متاحة دلوقتي. جرّب بعد شوية.',
  };
  const message = (e) => errors[e && e.message] || errors.unavailable;

  function node(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function showText(id, text, error = false) {
    const el = $(id);
    el.textContent = text;
    el.hidden = !text;
    el.classList.toggle('is-error', Boolean(error));
  }

  async function api(path, method = 'GET', data) {
    const options = { method, credentials: 'same-origin', cache: 'no-store' };
    if (window.AbortSignal && AbortSignal.timeout) options.signal = AbortSignal.timeout(20000);
    if (data !== undefined) {
      options.headers = { 'Content-Type': 'application/json' };
      options.body = JSON.stringify(data);
    }
    const response = await fetch('/api/admin/orders' + path, options);
    const json = await response.json().catch(() => ({ error: 'unavailable' }));
    if (!response.ok) throw Error(json.error || 'unavailable');
    return json;
  }

  // Dates are picked in the shop's own day (Africa/Cairo) and sent as UTC instants.
  function offsetMs(date) {
    const parts = {};
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Cairo', hour12: false, year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(date).forEach((part) => { parts[part.type] = part.value; });
    const asUTC = Date.UTC(+parts.year, +parts.month - 1, +parts.day, (+parts.hour) % 24, +parts.minute, +parts.second);
    return asUTC - date.getTime();
  }

  function midnight(day) {
    const bits = String(day).split('-').map(Number);
    if (bits.length !== 3 || bits.some((n) => !Number.isFinite(n))) return '';
    const guess = Date.UTC(bits[0], bits[1] - 1, bits[2], 0, 0, 0);
    return new Date(guess - offsetMs(new Date(guess))).toISOString();
  }

  function nextDay(day) {
    const bits = String(day).split('-').map(Number);
    const d = new Date(Date.UTC(bits[0], bits[1] - 1, bits[2]));
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  }

  function filters() {
    const params = new URLSearchParams();
    const q = $('o-search').value.trim();
    if (q) params.set('q', q);
    if ($('o-status').value) params.set('status', $('o-status').value);
    const from = $('o-from').value ? midnight($('o-from').value) : '';
    const to = $('o-to').value ? midnight(nextDay($('o-to').value)) : '';
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return params;
  }

  function stamp(iso) {
    const date = new Date(iso);
    return isNaN(date.getTime()) ? String(iso || '') : when.format(date);
  }

  function updateExport() {
    const query = filters().toString();
    $('o-export').href = '/api/admin/orders/export' + (query ? '?' + query : '');
  }

  function row(order) {
    const li = node('li', 'item order');
    const main = node('div', 'item-main');
    const info = node('div');
    const title = node('h3');
    title.append(node('span', 'onum', '#' + order.code), ' · ', node('span', '', order.name));
    info.append(title);
    const tags = node('p', 'tags hint');
    tags.append(
      node('span', '', order.phone),
      ' · ',
      node('strong', '', egp.format(order.total) + ' ج.م'),
      ' · ',
      node('span', '', stamp(order.created_at)),
      ' ',
      node('span', 'badge st-' + order.status, STATUS[order.status] || order.status),
    );
    info.append(tags, node('p', 'hint items-line', order.items_summary || ''));
    main.append(info);
    const controls = node('div', 'actions');
    const open = node('button', 'outline', 'فتح الطلب');
    open.type = 'button';
    open.setAttribute('aria-label', 'فتح الطلب ' + order.code);
    open.onclick = () => detail(order);
    controls.append(open);
    li.append(main, controls);
    return li;
  }

  function render() {
    const list = $('orders');
    const count = state.orders.length;
    $('o-summary').textContent = count
      ? 'المعروض: ' + num.format(count) + ' من ' + num.format(state.total) + ' طلب'
      : '';
    if (!count) {
      list.replaceChildren(node('li', 'empty', state.total
        ? 'لا توجد طلبات مطابقة للفلتر.'
        : 'لسه مفيش طلبات. أول ما عميل يبعت طلب من الموقع هيظهر هنا.'));
      return;
    }
    list.replaceChildren(...state.orders.map(row));
  }

  async function load() {
    if (state.busy) return;
    state.busy = true;
    updateExport();
    try {
      const query = filters().toString();
      const data = await api(query ? '?' + query : '');
      state.orders = data.orders || [];
      state.total = typeof data.total === 'number' ? data.total : state.orders.length;
      showText('o-feedback', '');
      render();
    } catch (e) {
      showText('o-feedback', message(e), true);
    } finally {
      state.busy = false;
    }
  }

  function detail(order) {
    state.current = order;
    showText('order-error', '');
    $('order-title').textContent = 'طلب ' + order.code;
    const body = $('order-body');
    const dl = node('dl');
    const rows = [
      ['الحالة', STATUS[order.status] || order.status],
      ['التاريخ', stamp(order.created_at)],
      ['الاسم', order.name],
      ['الموبايل', order.phone],
      ['العنوان', order.address],
      ['الإيميل', order.email],
      ['طريقة الدفع', PAY[order.payment] || order.payment],
    ];
    for (const [label, value] of rows) {
      dl.append(node('dt', '', label), node('dd', '', value === undefined || value === null ? '' : value));
    }
    const table = node('table', 'order-items');
    const head = node('tr');
    ['الصنف', 'السعر', 'الكمية'].forEach((text) => head.append(node('th', '', text)));
    const thead = node('thead');
    thead.append(head);
    const tbody = node('tbody');
    for (const item of order.items || []) {
      const tr = node('tr');
      const cell = node('td');
      cell.append(node('span', 'oname', item.name || ''));
      if (item.specs) cell.append(node('span', 'ospecs', item.specs));
      tr.append(cell, node('td', 'n', egp.format(item.price || 0)), node('td', 'n', num.format(item.qty || 0)));
      tbody.append(tr);
    }
    const totalRow = node('tr', 'total-row');
    totalRow.append(node('td', '', 'الإجمالي'), node('td', 'n', egp.format(order.total) + ' ج.م'), node('td', 'n', ''));
    tbody.append(totalRow);
    table.append(thead, tbody);
    const wrap = node('div', 'order-detail');
    wrap.append(dl, table);
    body.replaceChildren(wrap);
    $('order-status-form').elements.status.value = order.status;
    $('order-dialog').showModal();
  }

  async function saveStatus(event) {
    event.preventDefault();
    const order = state.current;
    if (!order || state.busy) return;
    const status = $('order-status-form').elements.status.value;
    if (status === order.status) { $('order-dialog').close(); return; }
    state.busy = true;
    $('order-save').disabled = true;
    try {
      await api('/' + order.id, 'PATCH', { status });
      $('order-dialog').close();
      showText('o-feedback', 'اتحدثت حالة الطلب ' + order.code + '.');
      await load();
    } catch (e) {
      showText('order-error', message(e), true);
    } finally {
      state.busy = false;
      $('order-save').disabled = false;
    }
  }

  function tab(name) {
    const orders = name === 'orders';
    $('products-view').hidden = orders;
    $('orders-view').hidden = !orders;
    $('tab-products').classList.toggle('is-on', !orders);
    $('tab-orders').classList.toggle('is-on', orders);
    $('tab-products').setAttribute('aria-selected', String(!orders));
    $('tab-orders').setAttribute('aria-selected', String(orders));
    if (orders) load(); else updateExport();
  }

  if (!$('orders-view')) return;

  $('tab-products').onclick = () => tab('products');
  $('tab-orders').onclick = () => tab('orders');
  $('o-status').onchange = load;
  $('o-from').onchange = load;
  $('o-to').onchange = load;
  $('o-search').oninput = () => {
    updateExport();
    clearTimeout(state.timer);
    state.timer = setTimeout(load, 350);
  };
  $('o-reset').onclick = () => {
    $('o-search').value = '';
    $('o-status').value = '';
    $('o-from').value = '';
    $('o-to').value = '';
    load();
  };
  $('o-export').onclick = updateExport;
  $('close-order').onclick = () => $('order-dialog').close();
  $('order-status-form').addEventListener('submit', saveStatus);
})();
