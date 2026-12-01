import type { MissionId } from '../types.js';

/** Secret missions, checked automatically at the end of PLAY. */
export const MISSIONS: readonly MissionId[] = [
  'own_three_sides',
  'build_rights_all_sides',
  'cash_500',
  'completed_trade',
  'won_two_duels',
  'two_passed_features',
];

export const MISSION_TEXT: Record<MissionId, string> = {
  own_three_sides: 'Own components on three or more sides',
  build_rights_all_sides: 'Hold build rights on all four sides',
  cash_500: 'Finish PLAY with 500 or more cash',
  completed_trade: 'Complete a trade with another team',
  won_two_duels: 'Win two or more duels',
  two_passed_features: 'Have two or more passed features',
};

/** Extra requirements a Client Twist can add. A judge verifies the work. */
export const CLIENT_TWISTS: readonly string[] = [
  'Every event page must work on a phone screen without horizontal scrolling',
  'Organisers must be able to export the attendee list as a file',
  'A student must be able to join a waiting list when an event is full',
  'Every booking must show a clear confirmation the student can screenshot',
  'The app must stay usable with images turned off',
  'An organiser must be able to cancel an event and tell everyone booked',
  'Students must be able to filter events by department',
  'Every page must show the time remaining before the event starts',
];
