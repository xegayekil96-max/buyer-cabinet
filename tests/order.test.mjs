import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { filterRows, money, scenarios, validate, view } from '../dist/order.mjs';

const order = JSON.parse(readFileSync(new URL('../dist/materials/order.json', import.meta.url)));
const actual = view(order, 'matching');
test('На старте учитываются девять строк и 131 786 рублей', () => {
  assert.equal(validate(order).items.length, 10);
  assert.equal(actual.count, 9);
  assert.equal(actual.total, 13178600);
  assert.equal(actual.payment, 'Не оплачен');
  assert.equal(money(actual.total).replace(/\s/g, ' '), '131 786 ₽');
  assert.equal(money(null), '—');
  assert.equal(money(0).replace(/\s/g, ' '), '0 ₽');
});
test('Черновая заявка не содержит будущего предложения или суммы', () => {
  const initial = view(order, 'received');
  assert.equal(initial.total, null);
  assert.ok(
    initial.items.every((i) => !i.supplierSku && i.shippingEta == null && i.unitPriceKopecks == null),
  );
  assert.equal(order.items[0].unitPriceKopecks, 203800);
});
test('После согласования остаётся исходная цена без тройника', () => {
  for (const scene of scenarios.slice(1)) {
    const state = view(order, scene.id);
    const pending = filterRows(state.items, 'pending', '');
    assert.deepEqual(
      pending.map((i) => i.id),
      [10],
    );
    assert.equal(pending[0].quantity, 4);
    assert.equal(pending[0].lineTotalKopecks, null);
    assert.equal(state.total, 13178600);
  }
  assert.equal(view(order, 'approved').phase, view(order, 'review').phase);
  assert.equal(view(order, 'approved').payment, 'Не оплачен');
  assert.equal(view(order, 'packing').payment, 'Оплачен');
});
test('Поиск по исходному названию, товару поставщика и артикулу в выбранной группе', () => {
  const ids = (query, mode = 'all') => filterRows(actual.items, mode, query).map((i) => i.id);
  assert.deepEqual(ids('  DEMO-009 '), [9]);
  assert.deepEqual(ids('siniKON 110x3'), [1]);
  assert.deepEqual(ids('тройник'), [5, 10]);
  assert.deepEqual(ids('тройник', 'matched'), [5]);
  assert.deepEqual(ids('пусто', 'pending'), []);
  assert.equal(filterRows(actual.items, 'all', '').length, 10);
});
test('Неконсистентный счёт нельзя предъявлять покупателю', () => {
  for (const patch of [
    (o) => o.items[0].quantity++,
    (o) => o.totalKopecks--,
    (o) => (o.items[9].unitPriceKopecks = 0),
    (o) => (o.items[4].id = 3),
  ]) {
    const copy = structuredClone(order);
    patch(copy);
    assert.throws(() => validate(copy));
  }
});
test('Путь к учебному PDF и заголовок файла', () => {
  const pdf = readFileSync(new URL('../dist/materials/' + order.invoice.filename, import.meta.url));
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.equal(pdf.length, 79481);
});
