const { addDays, datesForSchedule } = require('../utils/date');

function minutes(time) {
  const [hours, mins] = String(time).split(':').map(Number);
  return hours * 60 + mins;
}

function timeString(value) {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}:00`;
}

function overlaps(first, second) {
  return first.actual_date === second.actual_date
    && first.start < second.end
    && first.end > second.start;
}

class ConflictService {
  static plan(candidate, schedules, overrides, allowNextDay) {
    const candidateEnd = candidate.repeat_type === 'none' ? candidate.schedule_date : candidate.repeat_until;
    const planningEnd = addDays(candidateEnd, 14);
    const overrideMap = new Map(overrides.map((override) => [
      `${override.schedule_id}:${override.occurrence_date}`,
      override,
    ]));
    const events = [];
    const eventMap = new Map();

    const addEvent = (schedule, originalDate, override = null, isCandidate = false) => {
      const actualDate = override?.actual_date || originalDate;
      const event = {
        schedule_id: schedule.id || null,
        key: `${schedule.id || 'candidate'}:${originalDate}`,
        original_date: originalDate,
        actual_date: actualDate,
        start: minutes(override?.start_time || schedule.start_time),
        end: minutes(override?.end_time || schedule.end_time),
        priority: Number(schedule.priority),
        title: schedule.title,
        is_candidate: isCandidate,
        source: schedule,
      };
      if (event.actual_date >= candidate.schedule_date && event.actual_date <= planningEnd) {
        events.push(event);
        eventMap.set(event.key, event);
      }
    };

    for (const schedule of schedules) {
      if (candidate.id && schedule.id === candidate.id) continue;
      const dates = datesForSchedule(schedule, candidate.schedule_date, planningEnd);
      for (const date of dates) {
        addEvent(schedule, date, overrideMap.get(`${schedule.id}:${date}`));
      }
    }

    for (const override of overrides) {
      const key = `${override.schedule_id}:${override.occurrence_date}`;
      if (eventMap.has(key) || override.actual_date < candidate.schedule_date || override.actual_date > planningEnd) continue;
      const schedule = schedules.find((item) => item.id === override.schedule_id);
      if (schedule) addEvent(schedule, override.occurrence_date, override);
    }

    for (const date of datesForSchedule(candidate, candidate.schedule_date, candidateEnd)) {
      addEvent(candidate, date, candidate.id ? overrideMap.get(`${candidate.id}:${date}`) : null, true);
    }

    const shifted = new Set();
    for (let attempt = 0; attempt < 1000; attempt += 1) {
      events.sort((a, b) => `${a.actual_date} ${String(a.start).padStart(4, '0')}`.localeCompare(`${b.actual_date} ${String(b.start).padStart(4, '0')}`));
      let collision = null;
      for (let firstIndex = 0; firstIndex < events.length && !collision; firstIndex += 1) {
        for (let secondIndex = firstIndex + 1; secondIndex < events.length; secondIndex += 1) {
          if (events[secondIndex].actual_date !== events[firstIndex].actual_date) break;
          if (overlaps(events[firstIndex], events[secondIndex])) {
            collision = [events[firstIndex], events[secondIndex]];
            break;
          }
        }
      }
      if (!collision) {
        return {
          shifts: [...shifted].map((key) => {
            const event = eventMap.get(key);
            return {
              schedule_id: event.schedule_id,
              original_date: event.original_date,
              actual_date: event.actual_date,
              start_time: timeString(event.start),
              end_time: timeString(event.end),
            };
          }),
        };
      }

      const [first, second] = collision;
      let higher = first;
      let lower = second;
      if (first.priority > second.priority) {
        higher = second;
        lower = first;
      } else if (first.priority === second.priority) {
        if (first.is_candidate) {
          higher = second;
          lower = first;
        } else if (!second.is_candidate && first.start > second.start) {
          higher = second;
          lower = first;
        }
      }

      const duration = lower.end - lower.start;
      const movedStart = higher.end + 60;
      if (movedStart + duration >= 1440) {
        const proposedDate = addDays(lower.actual_date, 1);
        if (proposedDate > planningEnd) {
          return {
            unresolved: true,
            move: { title: lower.title, from: lower.actual_date, to: proposedDate },
          };
        }
        if (!allowNextDay) {
          return {
            requires_confirmation: true,
            move: {
              title: lower.title,
              from: lower.actual_date,
              to: proposedDate,
            },
          };
        }
        lower.actual_date = proposedDate;
        lower.start = 0;
      } else {
        lower.start = movedStart;
      }
      lower.end = lower.start + duration;
      if (lower.end >= 1440) {
        throw new Error('Jadwal terlalu panjang untuk dipindahkan ke hari berikutnya.');
      }
      shifted.add(lower.key);
    }

    throw new Error('Penyesuaian bentrok jadwal tidak dapat diselesaikan.');
  }
}

module.exports = ConflictService;
