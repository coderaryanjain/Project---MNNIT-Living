export const CATEGORIES = [
  { key: 'cycles', name: 'Cycles' },
  { key: 'books', name: 'Books and notes' },
  { key: 'electronics', name: 'Electronics' },
  { key: 'room', name: 'Room' },
  { key: 'lab', name: 'Lab and drawing' },
  { key: 'sports', name: 'Sports' },
  { key: 'music', name: 'Music' },
  { key: 'clothes', name: 'Clothes and bags' },
  { key: 'other', name: 'Other' },
];

export const CONDITIONS = [
  { key: 'unused', name: 'Unused' },
  { key: 'like-new', name: 'Like new' },
  { key: 'good', name: 'Good', line: 'Good condition' },
  { key: 'worn', name: 'Worn' },
  { key: 'repair', name: 'Needs repair' },
];

const nameIn = (list) => (key) => list.find((item) => item.key === key)?.name ?? '';

export const categoryName = nameIn(CATEGORIES);
export const conditionName = nameIn(CONDITIONS);

// For sentences, where a bare "Good" would leave people guessing what is good.
export const conditionLine = (key) =>
  CONDITIONS.find((item) => item.key === key)?.line ?? conditionName(key);
