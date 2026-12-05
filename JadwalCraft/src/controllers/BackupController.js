const db = require('../config/database');
const ActivityType = require('../models/ActivityType');
const Schedule = require('../models/Schedule');
const Notification = require('../models/Notification');
const HttpError = require('../utils/httpError');

class BackupController {
  static async exportData(req, res) {
    const [activityTypes, schedules, settings] = await Promise.all([
      ActivityType.listByUser(req.user.id),
      Schedule.listAllForUser(req.user.id),
      Notification.getSettings(req.user.id),
    ]);
    const backup = {
      application: 'ARAHIN',
      format_version: 1,
      exported_at: new Date().toISOString(),
      activity_types: activityTypes.map(({ id, name, color, priority }) => ({ id, name, color, priority })),
      schedules: schedules.map((item) => ({
        id: item.id, activity_type_id: item.activity_type_id,
        activity_type_name: item.activity_type_name,
        title: item.title, description: item.description,
        color: item.color,
        schedule_date: item.schedule_date,
        start_time: item.start_time, end_time: item.end_time,
        is_routine: item.is_routine, repeat_type: item.repeat_type,
        repeat_days: item.repeat_days, repeat_until: item.repeat_until,
      })),
      notification_settings: { enabled: settings.enabled, reminder_minutes: settings.reminder_minutes },
    };
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="arahin-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.send(JSON.stringify(backup, null, 2));
  }

  static async importData(req, res) {
    const backup = req.body || {};
    if (backup.application !== 'ARAHIN' || !Array.isArray(backup.activity_types) || !Array.isArray(backup.schedules)) {
      throw new HttpError(400, 'File backup tidak valid atau bukan backup ARAHIN.');
    }
    if (backup.activity_types.length > 100 || backup.schedules.length > 2000) {
      throw new HttpError(413, 'Backup melebihi batas: maksimal 100 tipe kegiatan dan 2000 jadwal.');
    }

    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const typeMap = new Map();
      for (const type of backup.activity_types) {
        const name = String(type.name || '').trim();
        const color = /^#[0-9A-Fa-f]{6}$/.test(type.color || '') ? type.color : '#2563EB';
        const priority = [1, 2, 3].includes(Number(type.priority)) ? Number(type.priority) : 2;
        if (!name) continue;
        const result = await client.query(
          `INSERT INTO activity_types (user_id, name, color, priority)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (user_id, name) DO UPDATE SET color = EXCLUDED.color, priority = EXCLUDED.priority
           RETURNING id, name`, [req.user.id, name, color, priority]
        );
        typeMap.set(name, { id: result.rows[0].id, color });
      }

      let imported = 0;
      for (const schedule of backup.schedules) {
        const typeName = schedule.activity_type_name || '';
        const mappedType = typeMap.get(typeName);
        let typeId = mappedType?.id;
        let typeColor = mappedType?.color;
        if (!typeId && schedule.activity_type_id) {
          const lookup = await client.query(
            'SELECT id, color FROM activity_types WHERE id = $1 AND user_id = $2', [schedule.activity_type_id, req.user.id]
          );
          typeId = lookup.rows[0]?.id;
          typeColor = lookup.rows[0]?.color;
        }
        if (!typeId) continue;
        const start = String(schedule.start_time || '');
        const end = String(schedule.end_time || '');
        if (!schedule.title || !/^\d{4}-\d{2}-\d{2}$/.test(schedule.schedule_date || '') || !/^\d{2}:\d{2}/.test(start) || !/^\d{2}:\d{2}/.test(end)) continue;
        const isRoutine = Boolean(schedule.is_routine);
        const repeatType = isRoutine && ['daily', 'weekly', 'monthly'].includes(schedule.repeat_type) ? schedule.repeat_type : 'none';
        const repeatUntil = repeatType === 'none' ? null : (schedule.repeat_until || schedule.schedule_date);
        const color = /^#[0-9A-Fa-f]{6}$/.test(schedule.color || '') ? schedule.color : typeColor;
        await client.query(
          `INSERT INTO schedules
           (user_id, activity_type_id, title, description, color, schedule_date, start_time, end_time,
            is_routine, repeat_type, repeat_days, repeat_until)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [req.user.id, typeId, String(schedule.title).slice(0, 150), schedule.description || null, color,
           schedule.schedule_date, start, end, repeatType !== 'none', repeatType,
           Array.isArray(schedule.repeat_days) ? schedule.repeat_days.map(Number).filter((d) => d >= 1 && d <= 7) : [], repeatUntil]
        );
        imported++;
      }
      if (backup.notification_settings && typeof backup.notification_settings.enabled === 'boolean') {
        const minutes = Number(backup.notification_settings.reminder_minutes ?? 15);
        await client.query(
          `INSERT INTO notification_settings (user_id, enabled, reminder_minutes)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id) DO UPDATE SET enabled = EXCLUDED.enabled,
             reminder_minutes = EXCLUDED.reminder_minutes, updated_at = NOW()`,
          [req.user.id, backup.notification_settings.enabled, Math.min(10080, Math.max(0, Number.isInteger(minutes) ? minutes : 15))]
        );
      }
      await client.query('COMMIT');
      res.json({ success: true, message: 'Import data selesai.', data: { imported_schedules: imported, imported_activity_types: typeMap.size } });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

module.exports = BackupController;
