// Раз в день дополняет dividends.json по сайтам компаний.
// Если что-то не сошлось, остальное всё равно сохраняем, а в конце выходим с ошибкой.

import { readFileSync, writeFileSync } from 'node:fs';

import { merge, sortRows } from './merge.js';
import { SOURCES } from './sources.js';

const FILE = new URL('./dividends.json', import.meta.url);
const MOEX = 'http://iss.moex.com/iss/engines/stock/markets';

async function load(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`ответ ${response.status}`);
  return response;
}

async function tradingDays(today) {
  const from = new Date(Date.parse(today) - 400 * 86_400_000).toISOString().slice(0, 10);
  const { candles } = await (
    await load(`${MOEX}/index/securities/IMOEX/candles.json?iss.meta=off&interval=24&candles.columns=begin&from=${from}`)
  ).json();
  const days = candles.data.map(([begin]) => begin.slice(0, 10));
  if (days.length === 0) throw new Error('биржа не прислала торговые дни');
  return days;
}

async function prices() {
  const list = SOURCES.map(({ ticker }) => ticker).join(',');
  const { securities } = await (
    await load(`${MOEX}/shares/boards/TQBR/securities.json?iss.meta=off&iss.only=securities&securities.columns=SECID,PREVPRICE&securities=${list}`)
  ).json();
  return Object.fromEntries(securities.data);
}

const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10); // по Москве
const table = JSON.parse(readFileSync(FILE, 'utf8'));
const problems = [];
const added = [];

const [days, price] = await Promise.all([tradingDays(today), prices()]);
await Promise.all(
  SOURCES.map(async (source) => {
    try {
      const found = source.read(await (await load(source.url)).text());
      const result = merge(table.dividends, source, found, { today, days, price: price[source.ticker] });
      added.push(...result.added);
      problems.push(...result.problems);
      console.log(`${source.ticker}: на сайте ${found.length}, новых ${result.added.length}`);
    } catch (error) {
      problems.push(`${source.ticker}: ${error.message} ${error.cause?.code ?? ''}`.trim());
    }
  }),
);

const result = { ...table, updated: today, dividends: sortRows([...table.dividends, ...added]) };
writeFileSync(FILE, JSON.stringify(result, null, 2) + '\n');
for (const problem of problems) console.error('ПРОВЕРИТЬ:', problem);
if (problems.length > 0) process.exitCode = 1;
