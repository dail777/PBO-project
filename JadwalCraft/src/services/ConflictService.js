const Schedule = require('../models/Schedule');
const { datesForSchedule } = require('../utils/date');

class ConflictService {
  static overlaps(startA, endA, startB, endB) {
    return startA < endB && endA > startB;
  }

  static async findConflicts(userId, candidate, excludeId = null) {
    const existingSchedules = await Schedule.listAllForUser(userId);
    const candidateEnd = candidate.repeat_type === 'none' ? candidate.schedule_date : candidate.repeat_until;
    const candidateDates = datesForSchedule(candidate, candidate.schedule_date, candidateEnd);
    const conflicts = [];

    for (const existing of existingSchedules) {
      if (excludeId && existing.id === excludeId) continue;
      const occurrences = datesForSchedule(existing, candidate.schedule_date, candidateEnd);
      const occurrenceSet = new Set(occurrences);
      for (const date of candidateDates) {
        if (occurrenceSet.has(date) && this.overlaps(
          candidate.start_time, candidate.end_time, existing.start_time, existing.end_time
        )) {
          conflicts.push({
            schedule_id: existing.id,
            title: existing.title,
            occurrence_date: date,
            start_time: existing.start_time,
            end_time: existing.end_time,
            activity_type_name: existing.activity_type_name,
            priority: existing.priority,
          });
          if (conflicts.length >= 20) return conflicts;
        }
      }
    }
    return conflicts;
  }
}

module.exports = ConflictService;
