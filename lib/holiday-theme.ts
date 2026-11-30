const osloDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Oslo', month: '2-digit', day: '2-digit',
});

export function holidayTheme(now = Date.now()): 'christmas' | 'new-year' | 'none' {
  const date = osloDate.formatToParts(now);
  const month = Number(date.find(part => part.type === 'month')?.value);
  const day = Number(date.find(part => part.type === 'day')?.value);
  if ((month === 12 && day >= 28) || (month === 1 && day <= 2)) return 'new-year';
  return month === 12 || (month === 11 && day >= 28) ? 'christmas' : 'none';
}
