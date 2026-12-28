export interface Option<T extends string = string> {
  value: T;
  label: string;
}

const opts = <T extends string>(pairs: [T, string][]): Option<T>[] => pairs.map(([value, label]) => ({ value, label }));

export const MOODS = opts([
  ['good', 'Good'],
  ['okay', 'Okay / neutral'],
  ['low', 'Low'],
  ['anxious', 'Anxious'],
  ['restless', 'Restless'],
  ['frustrated', 'Frustrated'],
  ['lonely', 'Lonely'],
  ['overwhelmed', 'Overwhelmed'],
  ['tired', 'Tired'],
]);
export type Mood = (typeof MOODS)[number]['value'];

/** Used only for cross-pattern grouping. Not a judgement of any feeling. */
export const SETTLED_MOODS = new Set(['good', 'okay']);

export const INTENTIONS = opts([
  ['patience', 'Patience'],
  ['focus', 'Focus'],
  ['rest', 'Rest'],
  ['courage', 'Courage'],
  ['connection', 'Connection'],
  ['discipline', 'Discipline'],
  ['gratitude', 'Gratitude'],
  ['other', 'Other'],
]);

export const SPIRITUAL = opts([
  ['dedicated', 'Yes, dedicated fellowship'],
  ['brief', 'Brief prayer or Scripture'],
  ['not_yet', 'Not yet'],
  ['private', 'Prefer not to log'],
]);

export const TRIGGERS = opts([
  ['academic', 'Academic disappointment'],
  ['comparison', 'Social comparison'],
  ['financial', 'Financial concerns'],
  ['loneliness', 'Loneliness'],
  ['conflict', 'Relationship conflict'],
  ['rejection', 'Rejection'],
  ['boredom', 'Boredom'],
  ['fatigue', 'Fatigue'],
  ['social_media', 'Excessive social media'],
  ['family', 'Family issues'],
  ['spiritual_guilt', 'Spiritual guilt'],
  ['unstructured', 'Unstructured time'],
  ['other', 'Other'],
]);

export const URGES = opts([
  ['scrolling', 'Excessive scrolling'],
  ['pornography', 'Pornography'],
  ['sexual', 'Sexual activity'],
  ['substance', 'Alcohol or substance use'],
  ['avoidance', 'Avoiding responsibilities'],
  ['withdrawing', 'Withdrawing from people'],
  ['overthinking', 'Overthinking'],
  ['other', 'Other'],
]);

export const ALTERNATIVES = opts([
  ['pray', 'Pray'],
  ['scripture', 'Read Scripture'],
  ['walk', 'Walk outside'],
  ['shower', 'Take a shower'],
  ['journal', 'Journal'],
  ['call', 'Call someone I trust'],
  ['exercise', 'Exercise lightly'],
  ['environment', 'Change my environment'],
  ['nourish', 'Eat or drink water'],
  ['sit', 'Sit quietly'],
  ['other', 'Other'],
]);

export const GROUNDING = opts([
  ['breathing', 'Slow breathing'],
  ['five_senses', '5 things I can see'],
  ['both', 'Both'],
  ['skipped', 'Skipped'],
]);

export const RECOVERY_RESULTS = opts([
  ['not_yet', 'Not yet'],
  ['little', 'Helped a little'],
  ['considerably', 'Helped considerably'],
  ['settled', 'Fully settled for now'],
]);
export const HELPFUL_RESULTS = new Set(['considerably', 'settled']);

export const RECOVERY_TIMES = opts([
  ['lt10', 'Under 10 minutes'],
  ['10_30', '10–30 minutes'],
  ['30_60', '30–60 minutes'],
  ['gt60', 'More than one hour'],
  ['not_recovered', 'Not recovered yet'],
]);

export const ACADEMIC_SUBJECTS = [
  'Financial Engineering',
  'Econometrics',
  'Financial Mathematics',
  'Mathematics',
  'Statistics',
  'Financial Markets',
  'University assignments',
  'Other academic',
];

export const INDEPENDENT_SUBJECTS = [
  'History',
  'Economics',
  'Business',
  'Entrepreneurship',
  'Technology and AI',
  'Geopolitics',
  'Psychology',
  'Philosophy',
  'Communication',
  'Personal finance',
  'Other',
];

export const SESSION_LENGTHS = [5, 10, 20, 30];

export const ENCOURAGEMENTS = [
  'An imperfect day is still part of your progress.',
  'Your next decision matters more than your last mistake.',
  'You do not need to solve your whole life today.',
  'Return to what matters.',
  'Noticing is already a form of growth.',
  'Small and honest beats big and forced.',
  'Rest is not the opposite of progress.',
];

export function labelOf(list: Option[], value: string | undefined | null): string {
  if (!value) return '';
  return list.find((o) => o.value === value)?.label ?? value;
}

export function labelsOf(list: Option[], values: string[] | undefined): string {
  return (values ?? []).map((v) => labelOf(list, v)).join(', ');
}
