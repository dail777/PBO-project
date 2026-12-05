const Schedule = require('../models/Schedule');
const { isValidDateString, expandSchedule } = require('../utils/date');
const HttpError = require('../utils/httpError');

class RecapService {
  static async generate(userId, from, to) {
    if (!isValidDateString(from) || !isValidDateString(to) || from > to) {
      throw new HttpError(400, 'Periode rekap tidak valid. Gunakan from dan to dengan format YYYY-MM-DD.');
    }
    const rows = await Schedule.listByUser({ userId, from, to });
    const items = rows.flatMap((row) => expandSchedule(row, from, to));
    const byType = new Map();
    let totalMinutes = 0;
    let highPriority = 0;
    let mediumPriority = 0;
    let lowPriority = 0;

    for (const item of items) {
      const [sh, sm] = item.start_time.split(':').map(Number);
      const [eh, em] = item.end_time.split(':').map(Number);
      const minutes = (eh * 60 + em) - (sh * 60 + sm);
      totalMinutes += minutes;
      if (Number(item.priority) === 1) highPriority++;
      else if (Number(item.priority) === 2) mediumPriority++;
      else lowPriority++;
      const key = item.activity_type_id;
      const current = byType.get(key) || {
        activity_type_id: key,
        activity_type_name: item.activity_type_name,
        color: item.activity_type_color,
        priority: Number(item.priority),
        total_activities: 0,
        total_minutes: 0,
      };
      current.total_activities++;
      current.total_minutes += minutes;
      byType.set(key, current);
    }

    return {
      period: { from, to },
      total_activities: items.length,
      total_minutes: totalMinutes,
      total_hours: Number((totalMinutes / 60).toFixed(2)),
      priority_summary: { high: highPriority, medium: mediumPriority, low: lowPriority },
      by_activity_type: [...byType.values()].sort((a, b) => a.priority - b.priority || b.total_activities - a.total_activities),
      schedules: items,
    };
  }
}

module.exports = RecapService;
