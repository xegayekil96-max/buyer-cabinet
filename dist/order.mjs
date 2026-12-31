// В согласовании два состояния. Сначала покупатель утверждает состав,
// затем ждём оплату. Сборка начинается только после подтверждения платежа.
export const scenarios = [
  {
    id: 'received',
    phase: 0,
    label: 'Заявка принята',
    title: 'Получили заявку',
    payment: 'Счёта пока нет',
    note: 'Проверяем список и подбираем поставщиков. Пока от вас ничего не требуется.',
  },
  {
    id: 'matching',
    phase: 1,
    label: 'Подбор товаров',
    title: 'Подобрали 9 из 10 позиций',
    payment: 'Не оплачен',
    note: 'Уточняем цену и срок отгрузки тройника DN160/110. Пока от вас ничего не требуется.',
  },
  {
    id: 'review',
    phase: 2,
    label: 'Согласование',
    title: 'Проверьте предложение',
    payment: 'Не оплачен',
    note: 'Сверьте 9 позиций со своей заявкой. Тройник DN160/110 предложим отдельно.',
    action: 'Согласовать 9 позиций',
  },
  {
    id: 'approved',
    phase: 2,
    label: 'Счёт к оплате',
    title: 'Товары согласованы',
    payment: 'Не оплачен',
    note: 'После оплаты начнём сборку. В демо платёж можно проверить без списания денег.',
    action: 'Имитировать оплату',
  },
  {
    id: 'packing',
    phase: 3,
    label: 'Сборка заказа',
    title: 'Собираем заказ',
    payment: 'Оплачен',
    note: 'Первую партию отгрузим через 2–3 рабочих дня после оплаты, вторую — через 5–7. От вас ничего не требуется.',
  },
  {
    id: 'shipped',
    phase: 4,
    label: 'Заказ отгружен',
    title: 'Передали перевозчику',
    payment: 'Оплачен',
    note: 'При получении сверьте обе партии со счётом. Тройник DN160/110 в эту поставку не входит.',
  },
];
export const steps = ['Принята', 'Подбор', 'Согласование', 'Сборка', 'Отгрузка'];
export const money = (cents) =>
  cents == null
    ? '—'
    : (cents / 100)
        .toLocaleString('ru-RU', { minimumFractionDigits: cents % 100 ? 2 : 0 })
        .replace(/^(\d)(\d{3})(?=,|$)/, '$1 $2') + ' ₽';

export function view(order, id) {
  const scene = scenarios.find((s) => s.id === id) ?? scenarios[1];
  const received = scene.id === 'received';
  const items = order.items.map((i) =>
    received
      ? {
          id: i.id,
          clientName: i.clientName,
          quantity: i.quantity,
          unit: i.unit,
          status: 'pending',
          unitPriceKopecks: null,
          lineTotalKopecks: null,
          shippingEta: null,
        }
      : { ...i },
  );
  const priced = items.filter((i) => i.status === 'matched');
  return {
    ...scene,
    items,
    count: priced.length,
    total: priced.length ? priced.reduce((sum, i) => sum + i.quantity * i.unitPriceKopecks, 0) : null,
  };
}
const norm = (str) =>
  str.toLowerCase().replaceAll('ё', 'е').replace(/[х×]/g, 'x').replace(/\s+/g, ' ').trim();
export function filterRows(rows, mode, query) {
  const keys = norm(query).split(' ');
  return rows.filter((i) => {
    if (mode !== 'all' && i.status !== mode) return false;
    const value = norm([i.clientName, i.supplierName, i.supplierSku].join(' '));
    return keys.every((k) => value.includes(k));
  });
}
export function validate(order) {
  const lines = order.items;
  if (lines.length !== order.totalCount || new Set(lines.map((i) => i.id)).size !== lines.length)
    throw Error('Некорректный состав заявки');
  for (const i of lines) {
    const p = i.unitPriceKopecks;
    if (!Number.isInteger(i.quantity) || i.quantity <= 0) throw Error('Некорректное количество');
    if (i.status === 'pending' && p == null && i.lineTotalKopecks == null) continue;
    if (
      i.status !== 'matched' ||
      !Number.isSafeInteger(p) ||
      p < 0 ||
      !i.supplierName ||
      i.lineTotalKopecks !== i.quantity * p
    )
      throw Error('Проверьте позицию ' + i.id);
  }
  const v = view(order, 'matching');
  if (v.total !== order.totalKopecks || v.count !== order.processedCount)
    throw Error('Сумма не совпадает со счётом');
  return order;
}
