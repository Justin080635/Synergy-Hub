import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SERVICES,
  formatCountdown,
  getLagosGreeting,
  getLagosGreetingEmoji,
  getNextUpcomingService,
  getUpcomingServicesSorted,
  isUnderTwoHours,
  lagosWallClockToUtcMs,
  parseNumericProgress,
} from './schedule';

test('Friday 10:40 AM Lagos picks Sunday The Experience with Saturday 3:00 PM setup as more urgent (1d 4h 20m)', () => {
  // 2026-12-04 is a Friday
  const now = new Date(lagosWallClockToUtcMs(2026, 12, 4, 10, 40, 0));
  const next = getNextUpcomingService(DEFAULT_SERVICES, now);
  assert.ok(next);
  assert.equal(next.service.name, 'The Experience');
  assert.equal(next.serviceDateIso, '2026-12-06');
  assert.equal(next.setupInProgress, false);
  assert.equal(next.setupIsMoreUrgent, true);
  assert.equal(formatCountdown(next.msUntilSetup), '1d 4h 20m');
  assert.equal(formatCountdown(next.msUntilService), '1d 22h 20m');

  const sorted = getUpcomingServicesSorted(DEFAULT_SERVICES, now);
  assert.equal(sorted.length, 2);
  assert.equal(sorted[0].service.name, 'The Experience');
  assert.equal(sorted[1].service.name, "Believer's Equip");
});

test('Saturday 4:00 PM Lagos detects Setup in progress for Sunday The Experience', () => {
  // 2026-12-05 is Saturday 4:00 PM (1 hour after 3:00 PM setup)
  const now = new Date(lagosWallClockToUtcMs(2026, 12, 5, 16, 0, 0));
  const next = getNextUpcomingService(DEFAULT_SERVICES, now);
  assert.ok(next);
  assert.equal(next.service.name, 'The Experience');
  assert.equal(next.setupInProgress, true);
  assert.equal(next.setupIsMoreUrgent, true);
  assert.equal(formatCountdown(next.msUntilService), '17h 0m');
});

test('Sunday 10:00 AM Lagos rolls over to Tuesday Believers Equip with same-day 2:00 PM setup', () => {
  // 2026-12-06 is Sunday 10:00 AM (after 9:00 AM start)
  const now = new Date(lagosWallClockToUtcMs(2026, 12, 6, 10, 0, 0));
  const next = getNextUpcomingService(DEFAULT_SERVICES, now);
  assert.ok(next);
  assert.equal(next.service.name, "Believer's Equip");
  assert.equal(next.serviceDateIso, '2026-12-08');
  assert.equal(next.setupInProgress, false);
  assert.equal(formatCountdown(next.msUntilSetup), '2d 4h 0m');
  assert.equal(formatCountdown(next.msUntilService), '2d 6h 0m');
});

test('Tuesday 2:30 PM Lagos detects Setup in progress and urgent <2h window for Believers Equip', () => {
  // 2026-12-08 is Tuesday 2:30 PM (30m after 2:00 PM setup, 1h 30m before 4:00 PM service)
  const now = new Date(lagosWallClockToUtcMs(2026, 12, 8, 14, 30, 0));
  const next = getNextUpcomingService(DEFAULT_SERVICES, now);
  assert.ok(next);
  assert.equal(next.service.name, "Believer's Equip");
  assert.equal(next.setupInProgress, true);
  assert.equal(isUnderTwoHours(next.msUntilService), true);
  assert.equal(formatCountdown(next.msUntilService), '1h 30m');
});

test('Lagos greeting and time-of-day emoji switch cleanly across morning, afternoon, and evening', () => {
  const morning = new Date(lagosWallClockToUtcMs(2026, 12, 6, 8, 30));
  const afternoon = new Date(lagosWallClockToUtcMs(2026, 12, 6, 14, 0));
  const evening = new Date(lagosWallClockToUtcMs(2026, 12, 6, 19, 15));

  assert.equal(getLagosGreeting(morning), 'Good morning');
  assert.equal(getLagosGreetingEmoji(morning), '☀️');
  assert.equal(getLagosGreeting(afternoon), 'Good afternoon');
  assert.equal(getLagosGreetingEmoji(afternoon), '🌤️');
  assert.equal(getLagosGreeting(evening), 'Good evening');
  assert.equal(getLagosGreetingEmoji(evening), '🌙');
});

test('KPI progress percentage parses numeric strings safely and clamps 0..100', () => {
  assert.equal(parseNumericProgress('94%', '100%'), 94);
  assert.equal(parseNumericProgress('12', '10'), 100);
  assert.equal(parseNumericProgress('3', '4'), 75);
  assert.equal(parseNumericProgress('N/A', '100'), 0);
});
