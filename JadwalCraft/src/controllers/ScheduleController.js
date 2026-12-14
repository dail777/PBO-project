const Schedule = require('../models/Schedule');
const ScheduleService = require('../services/ScheduleService');
const ConflictService = require('../services/ConflictService');
const ActivityType = require('../models/ActivityType');
const HttpError = require('../utils/httpError');
const { addDays } = require('../utils/date');

function currentMonthRange() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const lastDay = new Date(year, now.getMonth() + 1, 0).getDate();
  return { from: `${year}-${month}-01`, to: `${year}-${month}-${String(lastDay).padStart(2, '0')}` };
}

class ScheduleController {
  static async list(req, res) {
    const defaults = currentMonthRange();
    const from = req.query.from || defaults.from;
    const to = req.query.to || defaults.to;
    const schedules = await ScheduleService.list(req.user.id, {
      from, to,
      activityTypeId: req.query.activityTypeId || undefined,
      q: req.query.q ? String(req.query.q).trim() : undefined,
    });
    res.json({ success: true, data: { schedules, period: { from, to } } });
  }

  static async search(req, res) {
    const query = req.query.q ? String(req.query.q).trim() : '';
    const schedules = await ScheduleService.search(req.user.id, query);
    res.json({ success: true, data: { schedules } });
  }

  static async getOne(req, res) {
    const schedule = await Schedule.findById(req.params.id, req.user.id);
    if (!schedule) throw new HttpError(404, 'Jadwal tidak ditemukan.');
    res.json({ success: true, data: { schedule } });
  }

  static async create(req, res) {
    const schedule = await ScheduleService.create(req.user.id, req.body || {});
    res.status(201).json({ success: true, message: 'Jadwal berhasil ditambahkan.', data: { schedule } });
  }

  static async update(req, res) {
    const schedule = await ScheduleService.update(req.user.id, req.params.id, req.body || {});
    res.json({ success: true, message: 'Jadwal berhasil diperbarui.', data: { schedule } });
  }

  static async delete(req, res) {
    const deleted = await Schedule.delete(req.params.id, req.user.id);
    if (!deleted) throw new HttpError(404, 'Jadwal tidak ditemukan.');
    res.json({ success: true, message: 'Jadwal berhasil dihapus.' });
  }

  static async checkConflicts(req, res) {
    const data = ScheduleService.normalizeInput(req.body || {}, req.user.id);
    const type = await ActivityType.findById(data.activity_type_id, req.user.id);
    if (!type) throw new HttpError(404, 'Tipe kegiatan tidak ditemukan.');
    data.priority = Number(type.priority);
    data.color = type.color;
    data.id = req.body.exclude_id || null;
    const schedules = await Schedule.listAllForUser(req.user.id);
    const planningEnd = addDays(data.repeat_type === 'none' ? data.schedule_date : data.repeat_until, 14);
    const overrides = await Schedule.listOverridesForUser({
      userId: req.user.id, from: data.schedule_date, to: planningEnd,
    });
    const plan = ConflictService.plan(data, schedules, overrides, req.body.allow_next_day === true);
    res.json({
      success: true,
      data: {
        has_conflict: Boolean(plan.shifts?.length || plan.requires_confirmation),
        plan,
      },
    });
  }
}

module.exports = ScheduleController;
