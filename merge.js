// Решает, какие выплаты добавить. Уже записанное само не меняется: о расхождении только сообщаем.

const LIMIT = 0.3;

/**
 * found - выплаты со страницы, days - торговые дни по возрастанию, price - цена акции.
 * Добавляем, только когда день реестра наступил: до этого компания может всё изменить.
 */
export function merge(rows, { ticker, url }, found, { today, days, price }) {
  const known = rows.filter((row) => row.ticker === ticker);
  const latest = known.map((row) => row.registryDate).sort().at(-1) ?? '';
  const added = [];
  const problems = [];
  for (const { registryDate, amount, period } of found) {
    const same = known.find((row) => row.registryDate === registryDate);
    if (same) {
      if (Number(same.amount) !== Number(amount)) {
        problems.push(`${ticker} ${registryDate}: в таблице ${same.amount}, на сайте ${amount}`);
      }
      continue;
    }
    if (registryDate <= latest || registryDate > today) continue;
    if (!(Number(amount) <= price * LIMIT)) {
      problems.push(`${ticker} ${registryDate}: ${amount} при цене акции ${price}, проверьте вручную`);
      continue;
    }
    // В выходные торги бывают, но такие сделки рассчитывают позже, поэтому берём будний день.
    const lastDay = days.filter((day) => day < registryDate && isWeekday(day)).at(-1);
    if (!lastDay || Date.parse(registryDate) - Date.parse(lastDay) > 14 * 86_400_000) {
      problems.push(`${ticker} ${registryDate}: не нашёлся торговый день перед реестром`);
      continue;
    }
    added.push({ ticker, lastDay, registryDate, amount, currency: 'RUB', period, source: url });
  }
  return { added, problems };
}

const isWeekday = (day) => ![0, 6].includes(new Date(day).getUTCDay());

export const sortRows = (rows) =>
  [...rows].sort((a, b) =>
    a.registryDate === b.registryDate
      ? a.ticker < b.ticker ? -1 : 1
      : a.registryDate < b.registryDate ? 1 : -1,
  );
