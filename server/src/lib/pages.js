// Long lists go on after the last thing shown instead of by page number. That way nothing repeats
// or goes missing when something is posted or sold in between.
export const placeOf = ({ price = 0, createdAt, _id }) => [price, +createdAt, _id].join('-');

export function after(place, sort = 'new') {
  const [, price, at, id] = /^(\d{1,7})-(\d{1,13})-([0-9a-f]{24})$/.exec(place) ?? [];
  if (!id) return {};
  const createdAt = new Date(Number(at));
  const older = { $or: [{ createdAt: { $lt: createdAt } }, { createdAt, _id: { $lt: id } }] };
  if (sort === 'new') return older;
  const further = { price: { [sort === 'low' ? '$gt' : '$lt']: Number(price) } };
  return { $or: [further, { price: Number(price), ...older }] };
}

// `found` has one more than fits, which tells whether there is a next page.
export const cut = (found, size) => ({
  page: found.slice(0, size),
  next: found.length > size ? placeOf(found[size - 1]) : null,
});
