/**
 * Utilità per date e orari nel fuso Europe/Rome, indipendentemente dal fuso
 * del dispositivo. Formato italiano GG/MM/AAAA.
 *
 * Convenzione: un "giorno" è una stringa 'YYYY-MM-DD' (DayKey) riferita a Roma.
 * L'aritmetica sui giorni usa date UTC a mezzanotte, così non risente dell'ora legale.
 */
export const TZ = 'Europe/Rome';
export type DayKey = string;

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function toDate(value: Date | string | number): Date {
  return value instanceof Date ? value : new Date(value);
}

function romeParts(date: Date) {
  const p: Record<string, number> = {};
  for (const { type, value } of partsFormatter.formatToParts(date)) {
    if (type !== 'literal') p[type] = Number(value);
  }
  return { year: p.year, month: p.month, day: p.day, hour: p.hour % 24, minute: p.minute, second: p.second };
}

/** Differenza in ms tra l'ora di Roma e UTC in un dato istante. */
export function romeOffsetMs(date: Date): number {
  const p = romeParts(date);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Converte giorno + ora di Roma nell'istante corrispondente. */
export function romeToDate(day: DayKey, time = '00:00'): Date {
  const [y, m, d] = day.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh || 0, mm || 0);
  const offset1 = romeOffsetMs(new Date(guess));
  let result = guess - offset1;
  const offset2 = romeOffsetMs(new Date(result));
  if (offset2 !== offset1) result = guess - offset2;
  return new Date(result);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Giorno (Roma) di un istante. */
export function dayKey(value: Date | string | number): DayKey {
  const p = romeParts(toDate(value));
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Ora 'HH:mm' (Roma) di un istante. */
export function timeKey(value: Date | string | number): string {
  const p = romeParts(toDate(value));
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

export function todayKey(): DayKey {
  return dayKey(new Date());
}

function keyToUtc(key: DayKey): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function utcToKey(date: Date): DayKey {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function addDays(key: DayKey, n: number): DayKey {
  const d = keyToUtc(key);
  d.setUTCDate(d.getUTCDate() + n);
  return utcToKey(d);
}

/** 0 = lunedì … 6 = domenica */
export function weekdayIndex(key: DayKey): number {
  return (keyToUtc(key).getUTCDay() + 6) % 7;
}

export function startOfWeek(key: DayKey): DayKey {
  return addDays(key, -weekdayIndex(key));
}

export function startOfMonth(key: DayKey): DayKey {
  return `${key.slice(0, 7)}-01`;
}

export function addMonths(key: DayKey, n: number): DayKey {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return utcToKey(d);
}

export function diffDays(a: DayKey, b: DayKey): number {
  return Math.round((keyToUtc(a).getTime() - keyToUtc(b).getTime()) / 86400000);
}

/** Giorni da mostrare nella griglia mensile (settimane complete, da lunedì). */
export function monthGrid(key: DayKey): DayKey[] {
  const first = startOfMonth(key);
  const last = addDays(addMonths(first, 1), -1);
  const start = startOfWeek(first);
  const end = addDays(startOfWeek(last), 6);
  const days: DayKey[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  return days;
}

export function weekDays(key: DayKey): DayKey[] {
  const start = startOfWeek(key);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

// ---------------------------------------------------------------------------
// Formattazione (italiano)
// ---------------------------------------------------------------------------
const fmtDate = new Intl.DateTimeFormat('it-IT', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' });
const fmtTime = new Intl.DateTimeFormat('it-IT', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const fmtLong = new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtDayMonth = new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
const fmtMonthYear = new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const fmtWeekdayShort = new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', weekday: 'short' });

/** GG/MM/AAAA */
export function formatDate(value: Date | string | number): string {
  return fmtDate.format(toDate(value));
}

/** GG/MM/AAAA da un DayKey */
export function formatDayKey(key: DayKey): string {
  const [y, m, d] = key.split('-');
  return `${d}/${m}/${y}`;
}

export function formatTime(value: Date | string | number): string {
  return fmtTime.format(toDate(value));
}

/** GG/MM/AAAA alle HH:mm */
export function formatDateTime(value: Date | string | number): string {
  return `${formatDate(value)} alle ${formatTime(value)}`;
}

export function formatDue(value: Date | string, allDay: boolean): string {
  return allDay ? formatDate(value) : formatDateTime(value);
}

/** "lunedì 15 dicembre 2026" */
export function formatLongDay(key: DayKey): string {
  return fmtLong.format(keyToUtc(key));
}

/** "lun 15 dic" */
export function formatShortDay(key: DayKey): string {
  return fmtDayMonth.format(keyToUtc(key));
}

/** "dicembre 2026" */
export function formatMonthYear(key: DayKey): string {
  return fmtMonthYear.format(keyToUtc(key));
}

export function weekdayShort(key: DayKey): string {
  return fmtWeekdayShort.format(keyToUtc(key));
}

/** Etichetta relativa al giorno: "oggi", "domani", "tra 3 giorni", "ieri", "5 giorni fa". */
export function relativeDay(value: Date | string, now: Date = new Date()): string {
  const diff = diffDays(dayKey(value), dayKey(now));
  if (diff === 0) return 'oggi';
  if (diff === 1) return 'domani';
  if (diff === -1) return 'ieri';
  if (diff === 2) return 'dopodomani';
  if (diff > 0) return `tra ${diff} giorni`;
  return `${-diff} giorni fa`;
}

/** "3 minuti fa", "2 ore fa", oppure la data. */
export function timeAgo(value: Date | string, now: Date = new Date()): string {
  const seconds = Math.round((now.getTime() - toDate(value).getTime()) / 1000);
  if (seconds < 60) return 'adesso';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes === 1 ? '1 minuto fa' : `${minutes} minuti fa`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? '1 ora fa' : `${hours} ore fa`;
  const days = Math.floor(hours / 24);
  if (days < 7) return days === 1 ? 'ieri' : `${days} giorni fa`;
  return formatDate(value);
}

/** Saluto in base all'ora di Roma. */
export function greeting(now: Date = new Date()): string {
  const h = Number(timeKey(now).slice(0, 2));
  if (h < 5) return 'Buonanotte';
  if (h < 13) return 'Buongiorno';
  if (h < 18) return 'Buon pomeriggio';
  return 'Buonasera';
}

/** Valori per <input type="date"> e <input type="time"> da un istante. */
export function toInputs(value: Date | string): { date: DayKey; time: string } {
  return { date: dayKey(value), time: timeKey(value) };
}
