'use strict';
const $ = (id) => document.getElementById(id);
const authForm = $('auth-form'), productForm = $('product-form');

const state = { products: [], photos: {}, setup: false, busy: false, edit: null, image: '', extras: [], pickTarget: 'main', deleting: null };

const num = new Intl.NumberFormat('ar-EG');
const egp = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 0 });

const errors = {
  invalid: 'راجع البيانات وحاول تاني.',
  invalid_photo: 'اختَر صورة من صور الموقع.',
  old_price: 'السعر قبل الخصم لازم يكون أعلى من السعر الحالي.',
  unavailable: 'الخدمة مش متاحة دلوقتي. جرّب بعد شوية.',
  credentials: 'البريد الإلكتروني أو كلمة المرور غلط.',
  invalid_code: 'رمز التفعيل غلط.',
  password_short: 'اكتب كلمة مرور من ١٢ حرف على الأقل.',
  limited: 'محاولات كتير. حاول تاني بعد ١٥ دقيقة.',
  setup_done: 'الحساب اتعمل خلاص. سجّل الدخول.',
  setup_unavailable: 'الإعداد مش متاح دلوقتي. تواصل مع اللي بعتلك الرابط.',
  session: 'انتهت الجلسة. سجّل الدخول تاني.',
  stale: 'اللابتوب اتعدّل من جهاز تاني. حدّثنا القائمة. افتح اللابتوب وحاول تاني.',
  limit: 'وصلت للحد الأقصى من الأجهزة.',
  forbidden: 'الطلب اترفض. حدّث الصفحة وحاول تاني.',
  bad_type: 'الصورة لازم تكون JPG أو PNG أو WebP.',
  too_large: 'الصورة كبيرة أوي. جرّب صورة أصغر.',
  bad_body: 'مش عارفين نرفع الصورة. جرّب تاني.',
  missing_file: 'اختَر صورة الأول.',
};
const message = (e) => errors[e && e.message] || errors.unavailable;

async function api(path, method = 'GET', data) {
  const options = { method, credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(20000) };
  if (data !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }
  const response = await fetch('/api/admin/' + path, options);
  const json = await response.json().catch(() => ({ error: 'unavailable' }));
  if (!response.ok) throw Error(json.error || 'unavailable');
  return json;
}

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

function action(text, label, cb, cls = '') {
  const b = node('button', ('outline ' + cls).trim(), text);
  b.type = 'button';
  if (label) b.setAttribute('aria-label', label);
  b.onclick = cb;
  return b;
}

function brandOf(p) {
  return String(p.name || '').split(' ')[0];
}

function specsOf(p) {
  const cpu = p.cpu === 'Ryzen' ? 'Ryzen ' + p.gen : 'Core ' + p.cpu + ' الجيل ' + p.gen;
  return cpu + ' · ' + p.ram + 'GB RAM · SSD ' + p.ssd + 'GB · ' + p.gpu;
}

function authView({ setup, ready, owner }, reason = '') {
  state.setup = setup;
  $('dashboard').hidden = true;
  $('auth').hidden = false;
  $('loading').hidden = true;
  $('auth-title').textContent = setup ? 'إنشاء حساب المدير' : 'تسجيل الدخول';
  $('auth-intro').textContent = setup
    ? 'استخدم رمز التفعيل اللي وصلك، وبعدها اختار بريدك الإلكتروني وكلمة مرورك.'
    : owner ? 'سجّل الدخول لتعديل اللابتوبات والأسعار.' : 'الإعداد لسه ما اتعملش. تواصل مع اللي بعتلك الرابط.';
  $('code-field').hidden = !setup;
  $('password-help').hidden = !setup;
  authForm.elements.code.required = setup;
  authForm.elements.password.minLength = setup ? 12 : 1;
  authForm.elements.password.autocomplete = setup ? 'new-password' : 'current-password';
  $('auth-submit').textContent = setup ? 'إنشاء الحساب' : 'دخول';
  $('auth-submit').disabled = setup && !ready;
  showText('auth-error', reason || (setup && !ready ? errors.setup_unavailable : ''));
}

async function loadCatalog() {
  const data = await api('catalog');
  state.products = data.products || [];
  state.photos = {};
  for (const path of data.photos || []) state.photos[path] = path.split('/').pop();
  $('search').value = '';
  $('brand-filter').value = '';
  $('auth').hidden = true;
  $('loading').hidden = true;
  $('dashboard').hidden = false;
  render();
}

async function boot() {
  try {
    const status = await api('status');
    if (status.signedIn) await loadCatalog();
    else authView(status);
  } catch (e) {
    $('loading').textContent = message(e);
    const retry = node('button', 'outline', 'إعادة المحاولة');
    retry.onclick = () => {
      $('loading').textContent = 'جارٍ التحميل…';
      boot();
    };
    $('loading').append(' ', retry);
  }
}

function render() {
  const list = $('products');
  const query = $('search').value.trim().toLowerCase();
  const brand = $('brand-filter').value;
  const rows = state.products.filter((p) =>
    (!brand || brandOf(p) === brand) && (!query || p.name.toLowerCase().includes(query)));
  $('list-summary').textContent = 'المعروض: ' + num.format(rows.length) + ' من ' + num.format(state.products.length) + ' لابتوب';
  if (!rows.length) {
    list.replaceChildren(node('li', 'empty', state.products.length
      ? 'لا توجد أجهزة مطابقة.'
      : 'لسه مفيش أجهزة. اضغط "إضافة لابتوب" للبدء.'));
    return;
  }
  list.replaceChildren(...rows.map((p, i) => {
    const li = node('li', 'item');
    const main = node('div', 'item-main');
    if (p.photo) {
      const img = node('img');
      img.src = '/' + p.photo;
      img.width = 72;
      img.height = 56;
      img.alt = '';
      img.loading = 'lazy';
      main.append(img);
    } else {
      main.append(node('div', 'art', '💻'));
    }
    const info = node('div');
    info.append(node('h3', '', p.name));
    const tags = node('p', 'tags hint');
    tags.append(node('span', '', brandOf(p)), ' · ',
      node('strong', '', egp.format(p.price) + ' ج.م'),
      node('span', '', ' · الكمية ' + num.format(p.qty)),
      node('span', 'badge' + (p.visible ? '' : ' off'), p.visible ? 'ظاهر' : 'مخفي'));
    info.append(tags, node('p', 'hint', specsOf(p)));
    main.append(info);

    const controls = node('div', 'actions');
    const canMove = !query && !brand && !state.busy;
    const up = action('↑', 'حرّك ' + p.name + ' لأعلى', () => move(p, 'up'), 'move');
    const down = action('↓', 'حرّك ' + p.name + ' لأسفل', () => move(p, 'down'), 'move');
    up.disabled = !canMove || i === 0;
    down.disabled = !canMove || i === rows.length - 1;
    controls.append(
      action('تعديل', 'تعديل ' + p.name, () => edit(p)),
      action(p.visible ? 'إخفاء' : 'إظهار', (p.visible ? 'إخفاء ' : 'إظهار ') + p.name, () => toggle(p)),
      up, down,
      action('حذف', 'حذف ' + p.name, () => confirmDelete(p), 'delete'),
    );
    li.append(main, controls);
    return li;
  }));
}

async function mutate(path, method, data, success, editor = false) {
  if (state.busy) return false;
  state.busy = true;
  $('save').disabled = true;
  $('delete-ok').disabled = true;
  try {
    const result = await api(path, method, data);
    state.products = result.products || state.products;
    showText('feedback', success);
    return true;
  } catch (e) {
    if (e.message === 'session') {
      $('editor').close();
      $('picker').close();
      $('delete-dialog').close();
      authView({ setup: false, ready: true, owner: true }, errors.session);
    } else if (e.message === 'stale') {
      try {
        const fresh = await api('catalog');
        state.products = fresh.products || [];
      } catch (err) { /* keep what we have */ }
      $('editor').close();
      $('delete-dialog').close();
      showText('feedback', message(e), true);
    } else {
      showText(editor ? 'edit-error' : 'feedback', message(e), true);
    }
    return false;
  } finally {
    state.busy = false;
    $('save').disabled = false;
    $('delete-ok').disabled = false;
    render();
  }
}

function move(p, dir) {
  mutate('reorder', 'POST', { id: p.id, dir, updated: p.updated }, 'اتحفظ الترتيب.');
}

function toggle(p) {
  mutate('products/' + p.id, 'PATCH', { visible: !p.visible, updated: p.updated },
    p.visible ? 'اتخفت من الموقع.' : 'بقى ظاهر على الموقع.');
}

function edit(p) {
  if (state.busy) return;
  state.edit = p;
  productForm.reset();
  showText('edit-error', '');
  $('edit-title').textContent = p ? 'تعديل اللابتوب' : 'إضافة لابتوب';
  const f = productForm.elements;
  if (p) {
    f.name.value = p.name;
    f.cpu.value = p.cpu;
    f.gen.value = String(p.gen);
    f.ram.value = String(p.ram);
    f.ssd.value = String(p.ssd);
    f.gpu.value = p.gpu;
    f.qty.value = String(p.qty);
    f.price.value = String(p.price);
    f.old_price.value = p.old_price != null ? String(p.old_price) : '';
    f.visible.checked = Boolean(p.visible);
  } else {
    f.cpu.value = 'i5';
    f.qty.value = '1';
    f.visible.checked = true;
  }
  photo(p && p.photo ? p.photo : '');
  state.extras = p && Array.isArray(p.photos) ? p.photos.slice() : [];
  renderExtras();
  $('upload-note').hidden = true;
  $('upload-note').textContent = '';
  $('gallery-note').hidden = true;
  $('gallery-note').textContent = '';
  $('editor').showModal();
}

function photo(src) {
  state.image = src || '';
  const im = $('selected-photo');
  if (state.image) im.src = '/' + state.image;
  else im.removeAttribute('src');
  im.hidden = !state.image;
  $('selected-label').textContent = state.image
    ? (state.photos[state.image] || (/^api\/img\//.test(state.image) ? 'صورة من جهازك' : state.image))
    : 'لم تختر صورة';
}

function gallery(target) {
  state.pickTarget = target === 'gallery' ? 'gallery' : 'main';
  $('photo-title').textContent = state.pickTarget === 'gallery' ? 'مكتبة الصور — ضيف للمعرض' : 'مكتبة الصور';
  $('photo-grid').replaceChildren(...Object.entries(state.photos).map(([src, title]) => {
    const b = action('', null, () => {
      if (state.pickTarget === 'gallery') addExtra(src);
      else photo(src);
      $('picker').close();
    });
    const im = node('img');
    im.src = '/' + src;
    im.alt = '';
    im.loading = 'lazy';
    b.append(im, node('span', '', title));
    return b;
  }));
  $('picker').showModal();
}

/* ---------- the extra gallery photos ---------- */
function labelFor(path) {
  return state.photos[path] || (/^api\/img\//.test(path) ? 'من جهازك' : path);
}

function renderExtras() {
  const list = $('gallery-list');
  if (!state.extras.length) {
    list.replaceChildren(node('p', 'empty hint', 'مفيش صور إضافية. ارفع صورة أو اختار من المكتبة.'));
    return;
  }
  list.replaceChildren(...state.extras.map((path) => {
    const fig = node('figure', 'shot');
    const im = node('img');
    im.src = '/' + path;
    im.alt = labelFor(path);
    im.loading = 'lazy';
    const drop = node('button', 'drop', '×');
    drop.type = 'button';
    drop.title = 'شيل الصورة';
    drop.setAttribute('aria-label', 'شيل ' + labelFor(path) + ' من المعرض');
    drop.onclick = () => {
      state.extras = state.extras.filter((x) => x !== path);
      renderExtras();
    };
    fig.append(im, drop);
    return fig;
  }));
}

function addExtra(path) {
  if (!path) return;
  if (path === state.image) {
    showGalleryNote('الصورة دي هي الصورة الأساسية بالفعل.', true);
    return;
  }
  if (state.extras.indexOf(path) >= 0) {
    showGalleryNote('الصورة دي موجودة في المعرض.', true);
    return;
  }
  state.extras.push(path);
  renderExtras();
  showGalleryNote('اتضافت للمعرض. اضغط "حفظ اللابتوب" علشان تتحفظ.', false);
}

function showGalleryNote(text, isError) {
  const el = $('gallery-note');
  el.hidden = false;
  el.textContent = text;
  el.classList.toggle('is-error', Boolean(isError));
}

/* ---------- a photo from the phone or the computer ---------- */
const MAX_SIDE = 1600, TARGET_BYTES = 700000, HARD_BYTES = 1048576;
const toBlob = (canvas, quality) => new Promise((resolve, reject) =>
  canvas.toBlob((b) => (b ? resolve(b) : reject(Error('encode'))), 'image/jpeg', quality));

function decode(file) {
  const fallback = () => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { URL.revokeObjectURL(url); resolve(im); };
    im.onerror = () => { URL.revokeObjectURL(url); reject(Error('decode')); };
    im.src = url;
  });
  return window.createImageBitmap ? createImageBitmap(file).catch(fallback) : fallback();
}

async function shrink(file) {
  const src = await decode(file);
  const w = src.width || src.naturalWidth, h = src.height || src.naturalHeight;
  if (!w || !h) throw Error('decode');
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  let quality = 0.86, blob = await toBlob(canvas, quality);
  while (blob.size > TARGET_BYTES && quality > 0.5) {
    quality -= 0.1;
    blob = await toBlob(canvas, quality);
  }
  return blob;
}

async function prepare(file) {
  const plain = /^image\/(jpeg|png|webp)$/i.test(file.type);
  if (plain && file.size <= 500000) return file;
  try {
    return await shrink(file);
  } catch (e) {
    if (plain) return file;
    throw Error('bad_type');
  }
}

async function uploadFromDevice(file, target) {
  const toGallery = target === 'gallery';
  const note = toGallery ? $('gallery-note') : $('upload-note');
  const button = toGallery ? $('gallery-upload') : $('upload-photo');
  note.hidden = false;
  note.textContent = 'بنجهّز الصورة…';
  button.disabled = true;
  try {
    const body = await prepare(file);
    if (body.size > HARD_BYTES) throw Error('too_large');
    note.textContent = 'بنرفع الصورة…';
    const form = new FormData();
    form.append('file', body, body === file ? (file.name || 'photo.jpg') : 'photo.jpg');
    const response = await fetch('/api/admin/upload', { method: 'POST', body: form, credentials: 'same-origin' });
    const data = await response.json().catch(() => ({ error: 'unavailable' }));
    if (!response.ok) throw Error(data.error || 'unavailable');
    if (toGallery) addExtra(data.path);
    else photo(data.path);
    note.textContent = 'اترفعت الصورة ✓';
  } catch (e) {
    note.textContent = errors[e && e.message] || errors.unavailable;
  } finally {
    button.disabled = false;
  }
}

$('upload-photo').onclick = () => $('photo-file').click();
$('photo-file').onchange = (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (file) uploadFromDevice(file, 'main');
};
$('gallery-upload').onclick = () => $('gallery-file').click();
$('gallery-file').onchange = (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (file) uploadFromDevice(file, 'gallery');
};
$('gallery-library').onclick = () => gallery('gallery');

// Accepts Arabic-Indic digits and thousands separators; shop prices are whole pounds.
function price(raw) {
  const clean = String(raw).trim()
    .replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) - (c.charCodeAt(0) < 1776 ? 1632 : 1776)))
    .replace(/[٫,]/g, '.');
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(clean)) return NaN;
  return Math.round(Number(clean));
}

function confirmDelete(p) {
  if (state.busy) return;
  state.deleting = p;
  $('delete-copy').textContent = 'سيتم حذف ' + p.name + ' من الموقع والقائمة نهائيًا. لو عايز توقفه مؤقتًا، استخدم إخفاء بدل الحذف.';
  $('delete-dialog').showModal();
}

authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const b = $('auth-submit');
  b.disabled = true;
  showText('auth-error', '');
  const f = authForm.elements;
  try {
    await api(state.setup ? 'setup' : 'login', 'POST', {
      email: f.email.value, password: f.password.value, code: f.code.value,
    });
    authForm.reset();
    await loadCatalog();
    $('list-title').focus();
  } catch (err) {
    if (err.message === 'setup_done') authView({ setup: false, ready: true, owner: true }, errors.setup_done);
    else showText('auth-error', message(err));
  } finally {
    b.disabled = false;
  }
});

productForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = productForm.elements;
  const data = {
    name: f.name.value.trim(),
    cpu: f.cpu.value,
    gen: Number(f.gen.value),
    ram: Number(f.ram.value),
    ssd: Number(f.ssd.value),
    gpu: f.gpu.value.trim(),
    qty: Number(f.qty.value),
    price: price(f.price.value),
    old_price: f.old_price.value.trim() ? price(f.old_price.value) : null,
    photo: state.image || null,
    photos: state.extras.filter((x) => x && x !== state.image),
    visible: f.visible.checked,
  };
  if (!data.name) return showText('edit-error', 'اكتب اسم اللابتوب.');
  if (!Number.isSafeInteger(data.price) || data.price <= 0) return showText('edit-error', 'اكتب السعر بالجنيه.');
  if (data.old_price !== null && (!Number.isSafeInteger(data.old_price) || data.old_price <= data.price)) {
    return showText('edit-error', errors.old_price);
  }
  const p = state.edit;
  if (p) data.updated = p.updated;
  const ok = await mutate(p ? 'products/' + p.id : 'products', p ? 'PUT' : 'POST', data,
    p ? 'اتحفظت تعديلات اللابتوب.' : 'اتضاف اللابتوب للموقع.', true);
  if (ok) {
    $('editor').close();
    $('list-title').focus({ preventScroll: true });
  }
});

$('delete-ok').onclick = async () => {
  const p = state.deleting;
  $('delete-dialog').close();
  if (p) await mutate('products/' + p.id, 'DELETE', { updated: p.updated }, 'اتحذف اللابتوب من الموقع.');
};
$('delete-cancel').onclick = () => $('delete-dialog').close();
$('close-edit').onclick = () => $('editor').close();
$('close-picker').onclick = () => $('picker').close();
$('add').onclick = () => edit(null);
$('pick-photo').onclick = () => gallery('main');
$('search').oninput = render;
$('brand-filter').onchange = render;

$('logout').onclick = async () => {
  if (state.busy) return;
  try {
    await api('logout', 'POST');
    state.products = [];
    $('products').replaceChildren();
    authForm.reset();
    authView({ setup: false, ready: true, owner: true });
  } catch (e) {
    if (e.message === 'session') authView({ setup: false, ready: true, owner: true });
    else showText('feedback', message(e), true);
  }
};

boot();
