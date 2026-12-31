import { scenarios, steps, money, view, filterRows, validate } from './order.mjs';

const $ = (id) => document.getElementById(id);
const paths = {
  x: 'M6 6 18 18M6 18 18 6',
  check: 'm5 12 5 5L19 7',
  search: 'M18 10.5A7.5 7.5 0 1 1 3 10.5a7.5 7.5 0 1 1 15 0ZM16 16l5 5',
};
const icon = (key) =>
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  paths[key] +
  '"/></svg>';
document
  .querySelectorAll('[data-icon]')
  .forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)));

const photos = ['pipe3', 'pipe2', 'bend45', 'bend87', 'tee', 'socket', 'cap', 'pipe160', 'valve'];
const esc = (x) =>
  String(x)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const dialog = $('dialog'),
  query = $('q');
let order,
  model,
  filter = 'all',
  toastHandle;
function toast(text) {
  clearTimeout(toastHandle);
  $('toast').textContent = text;
  toastHandle = setTimeout(() => ($('toast').textContent = ''), 3000);
}
function openPanel(title, html) {
  $('modal-heading').textContent = title;
  $('modal-body').innerHTML = html;
  dialog.showModal();
  dialog.scrollTop = 0;
}
$('close').onclick = () => dialog.close();
dialog.onclick = (e) => {
  if (e.target === dialog) {
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      dialog.close();
  }
};
function details(entries) {
  return (
    '<dl>' +
    entries.map(([key, value]) => '<div><dt>' + key + '</dt><dd>' + esc(value) + '</dd></div>').join('') +
    '</dl>'
  );
}
function payerPanel() {
  const p = order.payer;
  openPanel(
    'Реквизиты плательщика',
    details([
      ['Покупатель', p.name],
      ['ИНН', p.inn],
      ['КПП', p.kpp],
      ['Адрес', p.address],
      ['Эл. почта', p.email],
    ]) +
      '<p class="tip">' +
      esc(p.note) +
      '</p>',
  );
}
function download() {
  return '<a href="./materials/invoice-demo.pdf" class="primary" download="invoice-demo.pdf">Скачать счёт в PDF</a>';
}
function docsPanel() {
  if (!model.count) return openPanel('Документы', '<p>Счёт появится после подбора товаров.</p>');
  openPanel(
    'Документы',
    '<div class="doc-name">Счёт № ' +
      esc(order.invoice.number) +
      '</div>' +
      details([
        ['Заявка', '№ ' + order.number],
        ['Включено', '9 позиций'],
        ['Сумма', money(model.total)],
        ['Платёж в демо', model.payment],
      ]) +
      '<p class="tip">Это исходный учебный счёт на девять позиций. При имитации оплаты сам PDF не меняется. Не переводите деньги.</p>' +
      download(),
  );
}
const displayETA = (item) => item.shippingEta?.replace(/(\d)-(\d)/, '$1–$2') ?? 'Уточняем';
const visual = (item) =>
  item.supplierName
    ? '<img class="product" alt="" src="./img/' + photos[item.id - 1] + '.png" width="58" height="58">'
    : '';
function showRow(id) {
  const i = model.items.find((x) => x.id === id);
  const props = [['Количество', i.quantity + ' ' + i.unit]];
  if (i.supplierName)
    props.push(
      ['Артикул', i.supplierSku],
      ['Цена за штуку', money(i.unitPriceKopecks)],
      ['Сумма', money(i.lineTotalKopecks)],
      ['Отгрузка', model.id === 'shipped' ? 'Отгружено' : displayETA(i)],
    );
  openPanel(
    'Позиция № ' + i.id,
    '<div class="compare">' +
      visual(i) +
      '<div><small>Ваша заявка</small><strong>' +
      esc(i.clientName) +
      '</strong><small>Предложение поставщика</small><strong>' +
      esc(i.supplierName || pendingLabel()) +
      '</strong></div></div>' +
      details(props) +
      '<p class="tip">' +
      (i.supplierName
        ? 'Изображение схематическое. Для сверки используйте артикул и характеристики.'
        : pendingDescription()) +
      '</p>',
  );
}
function pendingLabel() {
  return model.id === 'received' ? 'Ожидает обработки' : 'Ожидает подбора';
}
function pendingDescription() {
  if (model.id === 'received') return 'После проверки заявки здесь появится предложение поставщика.';
  return model.phase < 2
    ? 'Цену и срок уточняем. В текущий счёт эта позиция не входит.'
    : 'Уточняем цену и срок для отдельного предложения. В счёт на девять позиций товар не входит.';
}
function status() {
  const v = model;
  $('stage').innerHTML =
    '<h2>' +
    v.title +
    '</h2><p>' +
    v.note +
    '</p>' +
    (v.action ? '<button id="advance">' + v.action + '</button>' : '');
  if (v.action)
    $('advance').onclick = () => {
      change(v.id === 'review' ? 'approved' : 'packing');
      $('demo').focus();
      toast(v.id === 'review' ? 'В демо согласованы 9 позиций' : 'Демо-оплата прошла. Деньги не списаны.');
    };
  const toggle = $('toggle-track');
  toggle.textContent =
    v.id === 'shipped'
      ? 'Все этапы пройдены'
      : steps[v.phase] + ' · этап ' + (v.phase + 1) + ' из ' + steps.length;
  toggle.setAttribute('aria-expanded', 'false');
  toggle.onclick = () =>
    toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'));
  $('track').innerHTML = steps
    .map((s, k) => {
      const done = k < v.phase || v.id === 'shipped';
      const active = k === v.phase && !done;
      return (
        '<li class="' +
        (done ? 'done' : active ? 'current' : '') +
        '" ' +
        (active ? 'aria-current="step"' : '') +
        '><span class="sr">' +
        (done ? 'Завершено. ' : active ? 'Текущий этап. ' : 'Впереди. ') +
        '</span>' +
        s +
        '</li>'
      );
    })
    .join('');
  const note = !v.count
    ? 'Сумма появится после подбора товаров.'
    : v.phase < 2
      ? 'За 9 позиций. После подбора тройника итог может измениться.'
      : v.phase === 2
        ? 'В счёте 9 позиций без тройника DN160/110.'
        : 'За 9 позиций. В исходном PDF оплата не отражена.';
  $('bill').innerHTML =
    '<div class="billtop ' +
    (v.phase >= 3 ? 'paid' : '') +
    '">' +
    (v.count ? 'Счёт ' + v.payment.toLowerCase() : 'Готовим счёт') +
    '</div>' +
    (v.count ? '<strong class="amount">' + money(v.total) + '</strong>' : '') +
    '<p>' +
    note +
    '</p>' +
    (v.count ? download() : '');
}
function rows() {
  const list = filterRows(model.items, filter, query.value);

  const prices = list.filter((i) => i.supplierName);
  const total = prices.reduce((sum, i) => sum + i.lineTotalKopecks, 0);
  $('live').textContent = 'Показано позиций — ' + list.length;
  $('pending-note').hidden = filter !== 'pending' || !list.length;
  $('pending-note').textContent = pendingDescription();
  $('sum').hidden = !list.length;
  $('sum').innerHTML =
    '<span>Показано ' +
    list.length +
    ' из ' +
    model.items.length +
    '</span>' +
    (prices.length
      ? '<span>' +
        (list.length === model.items.length ? 'Итого за ' + prices.length + ' позиций' : 'Итого по выборке') +
        ' <b>' +
        money(total) +
        '</b></span>'
      : '<span>Стоимость уточняется</span>');
  if (!list.length) {
    $('results').innerHTML =
      '<div class="empty">' +
      icon('search') +
      '<h3>Ничего не нашли</h3><p>Попробуйте другое название, артикул или фильтр.</p><button class="plain" id="clear">Сбросить поиск и фильтры</button></div>';
    $('clear').onclick = () => {
      filter = 'all';
      query.value = '';
      updateFilters();
      rows();
      query.focus();
    };
    return;
  }
  const shippingLabel = model.id === 'shipped' ? 'Отгрузка' : 'Отгрузка после оплаты';
  const row = (i) => {
    const has = !!i.supplierName;
    const term = has ? (model.id === 'shipped' ? 'Отгружено' : displayETA(i)) : 'Уточняется';
    const eta = esc(term).replace(' после оплаты', '');
    return (
      '<tr data-id="' +
      i.id +
      '">' +
      '<td class="request"><small class="mobile">В заявке</small>' +
      esc(i.clientName) +
      '</td>' +
      '<td class="offer"><small class="mobile">У поставщика</small><button class="row-button" data-details="' +
      i.id +
      '">' +
      (has ? esc(i.supplierName) : '<span class="pending">' + pendingLabel() + '</span>') +
      '</button></td>' +
      '<td class="qty"><small class="mobile">Кол-во</small>' +
      i.quantity +
      ' ' +
      esc(i.unit) +
      '</td>' +
      '<td class="price"><small class="mobile">Цена за шт.</small>' +
      money(i.unitPriceKopecks) +
      '</td>' +
      '<td class="line"><small class="mobile">Сумма</small>' +
      money(i.lineTotalKopecks) +
      '</td>' +
      '<td class="eta"><span class="mobile">' +
      shippingLabel +
      '</span><span>' +
      eta +
      '</span></td></tr>'
    );
  };
  $('results').innerHTML =
    '<table aria-label="Сравнение заявки с предложениями поставщиков"><thead><tr><th class="request">В вашей заявке</th><th class="offer">Предложение поставщика</th><th class="qty">Кол-во</th><th class="price">Цена за шт.</th><th class="line">Сумма</th><th class="eta">' +
    shippingLabel +
    '</th></tr></thead><tbody>' +
    list.map(row).join('') +
    '</tbody></table>';
}
function updateFilters() {
  const group = [
    ['all', 'Все позиции', model.items.length],
    ['matched', 'Подобраны', model.count],
    ['pending', model.count ? 'В подборе' : 'Ожидают', model.items.length - model.count],
  ];
  $('filters').innerHTML = group
    .map(
      ([key, text, count]) =>
        '<button data-filter="' +
        key +
        '" aria-pressed="' +
        (filter === key) +
        '" ' +
        (count === 0 ? 'disabled' : '') +
        '>' +
        text +
        ' <span>(' +
        count +
        ')</span></button>',
    )
    .join('');
}
function change(id) {
  model = view(order, id);
  filter = 'all';
  query.value = '';
  status();
  updateFilters();
  rows();
}
function pickDemo() {
  openPanel(
    'Демо-сценарии',
    '<p class="tip">После обновления страницы заявка вернётся к подбору товаров.</p><div class="options">' +
      scenarios
        .map(
          (s) =>
            '<button data-scene="' +
            s.id +
            '" aria-pressed="' +
            (model.id === s.id) +
            '"><span>' +
            s.label +
            '<small>' +
            s.payment +
            '</small></span>' +
            (model.id === s.id ? icon('check') : '') +
            '</button>',
        )
        .join('') +
      '</div>',
  );
}
$('modal-body').onclick = (e) => {
  const b = e.target.closest('[data-scene]');
  if (b) {
    change(b.dataset.scene);
    dialog.close();
  }
};
$('filters').onclick = (e) => {
  const b = e.target.closest('[data-filter]');
  if (!b) return;
  filter = b.dataset.filter;
  for (const item of $('filters').children) item.setAttribute('aria-pressed', String(b === item));
  rows();
};
$('results').onclick = (e) => {
  const tr = e.target.closest('tr[data-id]');
  if (tr && (e.target.closest('button') || !window.getSelection()?.toString())) {
    tr.querySelector('button').focus({ preventScroll: true });
    showRow(Number(tr.dataset.id));
  }
};
query.addEventListener('input', rows);
$('reset').onclick = () => {
  change('matching');
  window.scrollTo(0, 0);
  $('demo').focus({ preventScroll: true });
  toast('Восстановлена исходная заявка');
};
$('demo').onclick = pickDemo;
async function init() {
  try {
    const r = await fetch('./materials/order.json');
    if (!r.ok) throw Error('Нет данных');
    order = validate(await r.json());
    $('number').textContent = order.number;
    $('docs').onclick = docsPanel;
    $('payer').onclick = payerPanel;
    change('matching');
    $('notice').hidden = true;
    $('app').hidden = false;
  } catch {
    $('notice').innerHTML =
      'Не удалось проверить данные заявки. <button class="plain">Загрузить ещё раз</button>';
    $('notice').querySelector('button').onclick = init;
  }
}
init();
