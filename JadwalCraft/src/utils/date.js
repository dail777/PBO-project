function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function addDays(dateString, days) {
  const date = new Date(`${dateString}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function compareDates(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function dayOfWeekIso(dateString) {
  const day = new Date(`${dateString}T00:00:00.000Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

function datesForSchedule(schedule, fromDate, toDate) {
  const first = schedule.schedule_date;
  const last = schedule.repeat_type === 'none' ? first : schedule.repeat_until;
  const rangeStart = fromDate && compareDates(fromDate, first) > 0 ? fromDate : first;
  const rangeEnd = toDate && compareDates(toDate, last) < 0 ? toDate : last;
  if (compareDates(rangeStart, rangeEnd) > 0) return [];

  const result = [];
  for (let current = rangeStart; compareDates(current, rangeEnd) <= 0; current = addDays(current, 1)) {
    let matches = false;
    if (schedule.repeat_type === 'none') {
      matches = current === first;
    } else if (schedule.repeat_type === 'daily') {
      matches = true;
    } else if (schedule.repeat_type === 'weekly') {
      const days = Array.isArray(schedule.repeat_days) && schedule.repeat_days.length
        ? schedule.repeat_days.map(Number)
        : [dayOfWeekIso(first)];
      matches = days.includes(dayOfWeekIso(current));
    } else if (schedule.repeat_type === 'monthly') {
      matches = current.slice(8, 10) === first.slice(8, 10);
    }
    if (matches) result.push(current);
  }
  return result;
}

function expandSchedule(schedule, fromDate, toDate) {
  return datesForSchedule(schedule, fromDate, toDate).map((occurrenceDate) => ({
    ...schedule,
    occurrence_date: occurrenceDate,
    occurrence_id: `${schedule.id}:${occurrenceDate}`,
  }));
}

module.exports = { isValidDateString, addDays, compareDates, dayOfWeekIso, datesForSchedule, expandSchedule };
