import assert from 'node:assert/strict';
import { test } from 'node:test';

import { merge } from './merge.js';
import { readAmount, readDate, readLukoil, readNornickel, readNovatek, readPeriod, readX5 } from './sources.js';

const row = (...cells) => `<tr>${cells.map((cell) => `<td class="a">${cell}</td>`).join('')}</tr>`;

test('Лукойл', () => {
  const html = `<table>${row('2026*<br />', 'девяти месяцев 2026<br />года', '535', '370 683', '9&#160;декабря 2026&#160;года')}${row('Всего', '', '535', '', '')}${row('2022', 'за счет прибыли 2021 года', '537', '1', '21 декабря 2022г.')}</table>`;
  assert.deepEqual(readLukoil(html), [{ period: '9 месяцев 2026 года', amount: '535', registryDate: '2026-12-09' }]);
});

test('X5', () => {
  const html = `<table><tr><th></th><th>Дата закрытия реестра</th></tr>${row('<strong>2025</strong>', '7 июля 2026 г.', '7 июля 2026 г.', '6 июля 2026 г.', '60 269', '245,00')}</table>`;
  assert.deepEqual(readX5(html), [{ period: '2025 год', amount: '245', registryDate: '2026-07-07' }]);
});

test('Норникель: выплаты с нулём пропускаем', () => {
  const line = (...cells) => `<z-table-row>${cells.map((c, i) => `<z-table-col index="${i}">${c}</z-table-col>`).join('')}</z-table-row>`;
  const html = `<z-table :columns="['Размер дивидендов на&nbsp;1&nbsp;акцию, руб.']"></z-table>${line('6М 2026', '12.10.2026', '30.09.2026', '17.11.2026', '1,85', '28 280')}${line('2025', '-', '30.06.2026', '-', '0', '0')}`;
  assert.deepEqual(readNornickel(html), [{ period: '1 полугодие 2026 года', amount: '1.85', registryDate: '2026-10-12' }]);
});

test('НОВАТЭК: незаполненная строка - ещё не объявили', () => {
  const line = (kind, amount, meeting, list) =>
    `<div><span>Период</span>${kind}</div><div><span>Дивиденды, руб</span>${amount}</div><div><span>Дата Общего собрания акционеров</span>${meeting}</div><div><span>Дата составления списка</span>${list}</div>`;
  const html = `${line('промежуточные дивиденды', '35,50', '30.09.2026', '12.10.2026')}${line('дивиденды по результатам года', '', '', '')}${line('всего за 2026 год', '', '', '')}<!-- ${line('промежуточные дивиденды', '450', '28.09.2022', '09.10.2022')} -->`;
  assert.deepEqual(readNovatek(html), [{ period: '1 полугодие 2026 года', amount: '35.5', registryDate: '2026-10-12' }]);
});

test('изменившаяся страница - ошибка, а не пустой список', () => {
  for (const read of [readLukoil, readX5, readNornickel, readNovatek]) assert.throws(() => read('<p>Ремонт</p>'));
  assert.throws(() => readDate('31.02.2026'));
  assert.throws(() => readAmount('уточняется'));
  assert.throws(() => readPeriod('спецдивиденд'));
  assert.equal(readAmount('1 050,00'), '1050');
  assert.equal(readAmount('100'), '100');
});

const source = { ticker: 'X5', url: 'https://example.com' };
const rows = [{ ticker: 'X5', registryDate: '2026-07-07', amount: '245' }];
const context = { today: '2026-12-26', days: ['2026-12-09', '2026-12-10', '2026-12-11'], price: 2500 };
const found = (registryDate, amount) => [{ registryDate, amount, period: '9 месяцев 2026 года' }];

test('добавляет новую выплату, когда наступил день реестра', () => {
  const { added, problems } = merge(rows, source, found('2026-12-11', '204'), context);
  assert.deepEqual(problems, []);
  assert.deepEqual(added.map(({ lastDay, amount }) => [lastDay, amount]), [['2026-12-10', '204']]);
  assert.deepEqual(merge(rows, source, found('2026-12-11', '204'), { ...context, today: '2026-12-10' }).added, []);
});

test('подозрительное не добавляет и записанное не меняет', () => {
  for (const [date, amount] of [['2026-12-11', '20400'], ['2026-07-07', '300']]) {
    const { added, problems } = merge(rows, source, found(date, amount), context);
    assert.deepEqual(added, []);
    assert.equal(problems.length, 1);
  }
  assert.equal(merge(rows, source, found('2026-12-11', '204'), { ...context, price: undefined }).problems.length, 1);
});
