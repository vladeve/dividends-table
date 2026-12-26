// Читает выплаты со страниц компаний. Каждая функция получает HTML и возвращает
// [{ registryDate, amount, period }]. Непонятную страницу считаем ошибкой, а не пустым списком.

export const SOURCES = [
  { ticker: 'LKOH', url: 'https://lukoil.ru/InvestorAndShareholderCenter/Securities/Dividends', read: readLukoil },
  { ticker: 'X5', url: 'https://www.x5.ru/ru/investors/dividends/', read: readX5 },
  { ticker: 'GMKN', url: 'https://nornickel.ru/investors/shareholders/dividends/', read: readNornickel },
  { ticker: 'NVTK', url: 'https://www.novatek.ru/ru/investors/dividends/', read: readNovatek },
];

export function readLukoil(html) {
  // Год выплаты | По результатам | Дивиденд на акцию | Всего | Дата реестра
  return collect(tableRows(html), (cells) =>
    cells.length === 5 && /^20\d\d\**$/.test(cells[0])
      ? { period: cells[1], amount: cells[2], registryDate: cells[4] }
      : null,
  );
}

export function readX5(html) {
  need(html, 'Дата закрытия реестра');
  // Период | Реестр | Экс-дата | Последний день | Всего | На акцию
  return collect(tableRows(html), (cells) =>
    cells.length === 6 && /20\d\d$/.test(cells[0])
      ? { period: cells[0], amount: cells[5], registryDate: cells[1] }
      : null,
  );
}

export function readNornickel(html) {
  need(html, 'Размер дивидендов на 1 акцию, руб.');
  // Период | Реестр | Решение | Конец выплат | На акцию | Всего
  return collect(tableRows(html, 'z-table-row', 'z-table-col'), (cells) =>
    cells.length === 6 && /20\d\d$/.test(cells[0]) && cells[4] !== '0'
      ? { period: cells[0], amount: cells[4], registryDate: cells[1] }
      : null,
  );
}

export function readNovatek(html) {
  const page = clean(html);
  const year = page.match(/всего за (20\d\d) год/)?.[1];
  if (!year) throw new Error('на странице нет года');
  const field = (name) => `${name} ?([^А-Яа-я]*?) ?`;
  const rows = [];
  for (const [kind, period] of [
    ['промежуточные дивиденды', `6М ${year}`],
    ['дивиденды по результатам года', year],
  ]) {
    const match = page.match(
      new RegExp(
        `Период ?${kind} ${field('Дивиденды, руб')}${field('Дата Общего собрания акционеров')}Дата составления списка ?([\\d.]*)`,
      ),
    );
    if (!match) throw new Error(`не нашлась строка "${kind}"`);
    // Пустая строка - выплату ещё не объявили.
    if (match[1] && match[3]) rows.push({ period, amount: match[1], registryDate: match[3] });
  }
  return rows.map(normalize);
}

function collect(rows, pick) {
  const found = rows.map(pick).filter(Boolean);
  if (found.length === 0) throw new Error('на странице не нашлась таблица выплат');
  // Выплаты до 2025 года не ведём, а записаны они бывают по-разному.
  return found.filter(({ registryDate }) => !/20([01]\d|2[0-4])/.test(registryDate)).map(normalize);
}

function normalize({ period, amount, registryDate }) {
  return { period: readPeriod(period), amount: readAmount(amount), registryDate: readDate(registryDate) };
}

function need(html, text) {
  if (!withoutHidden(html).replace(/&nbsp;|\u00a0/g, ' ').includes(text)) throw new Error(`на странице больше нет "${text}"`);
}

function tableRows(html, row = 'tr', cell = 't[dh]') {
  const rows = withoutHidden(html).match(new RegExp(`<${row}\\b[\\s\\S]*?</${row}>`, 'g')) ?? [];
  return rows.map((text) =>
    [...text.matchAll(new RegExp(`<${cell}\\b[^>]*>([\\s\\S]*?)</${cell}>`, 'g'))].map((m) => clean(m[1])),
  );
}

const withoutHidden = (html) =>
  html.replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ');

export function clean(html) {
  return withoutHidden(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;|\u00a0/g, ' ')
    .replace(/&#58;/g, ':')
    .replace(/[\u200b\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

/** "9 декабря 2026 года" и "12.10.2026" превращает в "2026-12-09". */
export function readDate(text) {
  const words = text.match(/^(\d{1,2}) ([а-я]+) (20\d\d) ?(г\.?|года)?$/);
  const digits = text.match(/^(\d{2})\.(\d{2})\.(20\d\d)$/);
  const month = words ? MONTHS.indexOf(words[2]) + 1 : Number(digits?.[2] ?? 0);
  const day = Number((words ?? digits)?.[1] ?? 0);
  const year = (words ?? digits)?.[3];
  const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const time = Date.parse(date);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== date) {
    throw new Error(`непонятная дата "${text}"`);
  }
  return date;
}

/** "1 055,50" превращает в "1055.5". Хранится текстом, чтобы не терять точность. */
export function readAmount(text) {
  const number = text.replace(/ /g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(number)) throw new Error(`непонятная сумма "${text}"`);
  const result = number.includes('.') ? number.replace(/\.?0+$/, '') : number;
  if (/^0(\.0*)?$/.test(result)) throw new Error('нулевая сумма');
  return result;
}

const PARTS = [
  [/^(9 ?М|девяти месяцев)/, '9 месяцев'],
  [/^(6 ?М|1 ?П|первого полугодия|шести месяцев)/, '1 полугодие'],
  [/^(3 ?М|1 ?К|первого квартала|трех месяцев)/, '1 квартал'],
];

export function readPeriod(text) {
  const year = text.match(/20\d\d/)?.[0];
  const part = PARTS.find(([pattern]) => pattern.test(text))?.[1];
  if (year && part) return `${part} ${year} года`;
  if (/^20\d\d( год| года)?$/.test(text)) return `${year} год`;
  throw new Error(`непонятный срок "${text}"`);
}
