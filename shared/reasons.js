export const REASONS = [
  { key: 'scam', name: 'Looks like a scam' },
  { key: 'wrong', name: "Isn't what it says" },
  { key: 'banned', name: "Shouldn't be sold here" },
  { key: 'rude', name: 'Rude or threatening' },
  { key: 'other', name: 'Something else' },
];

export const reasonName = (key) => REASONS.find((reason) => reason.key === key)?.name ?? '';
