const test = require('node:test');
const assert = require('node:assert/strict');
const Schedule = require('../src/models/Schedule');
const ScheduleService = require('../src/services/ScheduleService');

test('search returns matching one-time and recurring schedules outside a selected month', async () => {
  const originalListAllForUser = Schedule.listAllForUser;
  const originalListAllOverridesForUser = Schedule.listAllOverridesForUser;
  try {
    Schedule.listAllForUser = async () => [
      {
        id: 'one-time',
        title: 'Kuliah',
        activity_type_name: 'Belajar',
        schedule_date: '2026-01-15',
        repeat_type: 'none',
        start_time: '09:00:00',
        end_time: '10:00:00',
      },
      {
        id: 'routine',
        title: 'Kuliah rutin',
        activity_type_name: 'Belajar',
        schedule_date: '2026-02-01',
        repeat_type: 'daily',
        repeat_until: '2026-02-03',
        start_time: '11:00:00',
        end_time: '12:00:00',
      },
      {
        id: 'unmatched',
        title: 'Olahraga',
        activity_type_name: 'Kesehatan',
        schedule_date: '2026-02-02',
        repeat_type: 'none',
        start_time: '13:00:00',
        end_time: '14:00:00',
      },
    ];
    Schedule.listAllOverridesForUser = async () => [];

    const schedules = await ScheduleService.search('user-1', 'KULIAH');

    assert.deepEqual(schedules.map((item) => item.occurrence_date), [
      '2026-01-15',
      '2026-02-01',
      '2026-02-02',
      '2026-02-03',
    ]);
    assert.equal(schedules.some((item) => item.id === 'unmatched'), false);
  } finally {
    Schedule.listAllForUser = originalListAllForUser;
    Schedule.listAllOverridesForUser = originalListAllOverridesForUser;
  }
});

test('search uses the actual date of a moved occurrence', async () => {
  const schedule = {
    id: 'routine',
    title: 'Kuliah rutin',
    activity_type_name: 'Belajar',
    schedule_date: '2026-01-01',
    repeat_type: 'daily',
    repeat_until: '2026-01-03',
    start_time: '09:00:00',
    end_time: '10:00:00',
  };
  const originalListAllForUser = Schedule.listAllForUser;
  const originalListAllOverridesForUser = Schedule.listAllOverridesForUser;
  try {
    Schedule.listAllForUser = async () => [schedule];
    Schedule.listAllOverridesForUser = async () => [{
      schedule_id: 'routine',
      occurrence_date: '2026-01-02',
      actual_date: '2026-02-05',
      start_time: '11:00:00',
      end_time: '12:00:00',
    }];

    const schedules = await ScheduleService.search('user-1', 'kuliah');

    assert.deepEqual(schedules.map((item) => item.occurrence_date), [
      '2026-01-01',
      '2026-01-03',
      '2026-02-05',
    ]);
    assert.equal(schedules[2].original_occurrence_date, '2026-01-02');
  } finally {
    Schedule.listAllForUser = originalListAllForUser;
    Schedule.listAllOverridesForUser = originalListAllOverridesForUser;
  }
});
