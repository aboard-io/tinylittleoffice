import { expect, test } from 'vitest';
import { thingType } from '../types.ts';

test('a thing is drawn as what its words say it is', () => {
  expect(thingType('mind', 'Should we move the office?')).toEqual({ shape: 'h' });
  expect(thingType('lanes', 'Ready?')).toEqual({});
  expect(thingType('net', '$4 a month or $36 a year')).toEqual({ shape: 'p' });
  expect(thingType('org', '30% of the budget')).toEqual({ shape: 'p' });
  expect(thingType('mind', 'Monday, November 2')).toEqual({ icon: 'calendar' });
  expect(thingType('mind', '2027-03-01: launch')).toEqual({ icon: 'calendar' });
  expect(thingType('mind', '9:30 standup')).toEqual({ icon: 'clock' });
  expect(thingType('mind', 'Put it off a week, and text every vendor by 6 pm')).toEqual({});
  expect(thingType('org', 'Hana Kowalski | owner')).toEqual({ icon: 'user' });
  expect(thingType('family', 'Luis and Carmen Moreno (married 1951)')).toEqual({ icon: 'user' });
  expect(thingType('mind', 'Hana Kowalski')).toEqual({});
  expect(thingType('org', 'The thin rain jacket')).toEqual({});
  expect(thingType('mind', 'Pack the bag', true)).toEqual({ icon: 'check' });
  expect(thingType('timeline', 'Is it?')).toEqual({});
});
