const test = require('node:test');
const assert = require('node:assert/strict');
const ConflictService = require('../src/services/ConflictService');

const higherPrioritySchedule = {
  id: 'high-priority',
  title: 'Kuliah',
  schedule_date: '2026-03-10',
  start_time: '10:00:00',
  end_time: '11:00:00',
  repeat_type: 'none',
  priority: 1,
};

test('shifts a lower-priority candidate to 60 minutes after the higher-priority schedule', () => {
  const candidate = {
    title: 'Kerja',
    schedule_date: '2026-03-10',
    start_time: '10:00:00',
    end_time: '11:00:00',
    repeat_type: 'none',
    priority: 2,
  };

  const plan = ConflictService.plan(candidate, [higherPrioritySchedule], [], false);

  assert.deepEqual(plan.shifts, [{
    schedule_id: null,
    original_date: '2026-03-10',
    actual_date: '2026-03-10',
    start_time: '12:00:00',
    end_time: '13:00:00',
  }]);
});

test('moves only the conflicting occurrence of an existing routine', () => {
  const routine = {
    id: 'weekly-routine',
    title: 'Kerja rutin',
    schedule_date: '2026-03-10',
    start_time: '10:00:00',
    end_time: '11:00:00',
    repeat_type: 'weekly',
    repeat_days: [2],
    repeat_until: '2026-03-24',
    priority: 2,
  };
  const candidate = {
    title: 'Kuliah',
    schedule_date: '2026-03-10',
    start_time: '10:00:00',
    end_time: '11:00:00',
    repeat_type: 'none',
    priority: 1,
  };

  const plan = ConflictService.plan(candidate, [routine], [], false);

  assert.equal(plan.shifts.length, 1);
  assert.equal(plan.shifts[0].schedule_id, routine.id);
  assert.equal(plan.shifts[0].original_date, '2026-03-10');
  assert.equal(plan.shifts[0].start_time, '12:00:00');
});

test('requests confirmation before moving an occurrence to the next day', () => {
  const candidate = {
    title: 'Kerja malam',
    schedule_date: '2026-03-10',
    start_time: '23:00:00',
    end_time: '23:45:00',
    repeat_type: 'none',
    priority: 2,
  };
  const lateHigher = {
    ...higherPrioritySchedule,
    start_time: '22:30:00',
    end_time: '23:30:00',
  };

  const pending = ConflictService.plan(candidate, [lateHigher], [], false);
  const confirmed = ConflictService.plan(candidate, [lateHigher], [], true);

  assert.deepEqual(pending, {
    requires_confirmation: true,
    move: { title: 'Kerja malam', from: '2026-03-10', to: '2026-03-11' },
  });
  assert.equal(confirmed.shifts[0].actual_date, '2026-03-11');
  assert.equal(confirmed.shifts[0].start_time, '00:00:00');
  assert.equal(confirmed.shifts[0].end_time, '00:45:00');
});
