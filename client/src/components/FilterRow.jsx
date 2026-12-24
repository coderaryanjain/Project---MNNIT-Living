import { useRef, useState } from 'react';
import { CONDITIONS, conditionName } from '../../../shared/categories.js';
import { price } from '../../../shared/format.js';
import { spotName } from '../../../shared/spots.js';
import { countFilters, SORTS } from '../lib/filters.js';
import { Choices } from './Choices.jsx';
import { Dialog } from './Dialog.jsx';
import { Icon } from './Icon.jsx';
import { Menu } from './Menu.jsx';
import { SpotPicker } from './SpotPicker.jsx';
import './FilterRow.css';

const RANGES = [
  { name: 'Under ₹500', min: null, max: 499 },
  { name: '₹500 to ₹2,000', min: 500, max: 2000 },
  { name: 'Over ₹2,000', min: 2001, max: null },
];

export function FilterRow({ filters, change, total }) {
  const [sheet, setSheet] = useState(false);
  const typedPrice = useRef(null);
  const active = countFilters(filters);
  const clear = () => change({ condition: [], at: [], min: null, max: null, sort: 'new' });
  const parts = {
    sort: <SortBy filters={filters} change={change} />,
    price: <Price filters={filters} change={change} />,
    condition: <Condition filters={filters} change={change} />,
    pickup: <Pickup filters={filters} change={change} />,
  };

  return (
    <div className="filters">
      <div className="filters-wide">
        <Menu label={<Label text={SORTS.find((item) => item.key === filters.sort).name} />}>
          {parts.sort}
        </Menu>
        <Menu
          label={
            <Label text={priceLabel(filters)} on={filters.min !== null || filters.max !== null} />
          }
        >
          {parts.price}
        </Menu>
        <Menu
          label={
            <Label
              text={listLabel('Condition', filters.condition, conditionName)}
              on={filters.condition.length}
            />
          }
        >
          {parts.condition}
        </Menu>
        <Menu
          className="filters-pickup"
          label={<Label text={listLabel('Pickup', filters.at, spotName)} on={filters.at.length} />}
        >
          {parts.pickup}
        </Menu>
        {active > 0 && (
          <button type="button" className="plain filters-clear" onClick={clear}>
            Clear
          </button>
        )}
      </div>

      <div className="filters-phone">
        <button type="button" className="plain" onClick={() => setSheet(true)}>
          <Icon name="sliders" size={20} />
          {active ? `Filters, ${active} on` : 'Sort and filter'}
        </button>
      </div>
      <Dialog open={sheet} onClose={() => setSheet(false)} title="Sort and filter">
        <Group name="Sort">{parts.sort}</Group>
        <Group name="Price">
          <Price filters={filters} change={change} form={typedPrice} />
        </Group>
        <Group name="Condition">{parts.condition}</Group>
        <Group name="Pickup">{parts.pickup}</Group>
        <div className="dialog-end">
          {active > 0 && (
            <button type="button" className="button line" onClick={clear}>
              Clear
            </button>
          )}
          <button
            type="button"
            className="button"
            onClick={() => {
              // Counts a price that was typed without pressing Set.
              typedPrice.current.requestSubmit();
              setSheet(false);
            }}
          >
            {total === 1 ? 'Show 1 thing' : `Show ${total ?? 0} things`}
          </button>
        </div>
      </Dialog>
    </div>
  );
}

const Label = ({ text, on }) => (
  <span className={on ? 'filter-name filter-on' : 'filter-name'}>
    {text}
    <Icon name="down" size={18} />
  </span>
);

const Group = ({ name, children }) => (
  <fieldset className="filter-group">
    <legend>{name}</legend>
    {children}
  </fieldset>
);

function priceLabel({ min, max }) {
  if (min === null && max === null) return 'Price';
  if (min === null) return `Up to ${price(max)}`;
  return max === null ? `From ${price(min)}` : `${price(min)} to ${price(max)}`;
}

function listLabel(name, keys, nameOf) {
  if (!keys.length) return name;
  return keys.length < 3 ? keys.map(nameOf).join(', ') : `${name}, ${keys.length} picked`;
}

const SortBy = ({ filters, change }) => (
  <Choices name="sort" options={SORTS} value={filters.sort} onChange={(sort) => change({ sort })} />
);

const Condition = ({ filters, change }) => (
  <Choices
    name="condition"
    options={CONDITIONS}
    value={filters.condition}
    onChange={(condition) => change({ condition })}
    several
  />
);

const Pickup = ({ filters, change }) => (
  <SpotPicker name="at" value={filters.at} onChange={(at) => change({ at })} several />
);

function Price({ filters, change, form }) {
  const chosen = RANGES.find(({ min, max }) => min === filters.min && max === filters.max);
  const apply = (element) => {
    const typed = new FormData(element);
    const read = (name) => (typed.get(name) === '' ? null : Number(typed.get(name)));
    const [low, high] = [read('min'), read('max')];
    const swapped = low !== null && high !== null && low > high;
    const next = swapped ? { min: high, max: low } : { min: low, max: high };
    if (next.min !== filters.min || next.max !== filters.max) change(next);
  };
  return (
    <div className="price-filter">
      <div className="price-ranges">
        {RANGES.map(({ name, min, max }) => (
          <button
            key={name}
            type="button"
            className="price-range"
            aria-pressed={name === chosen?.name}
            onClick={() => change(name === chosen?.name ? { min: null, max: null } : { min, max })}
          >
            {name}
          </button>
        ))}
      </div>
      {/* The key puts new numbers in the boxes when they change from outside. */}
      <form
        ref={form}
        key={`${filters.min}-${filters.max}`}
        className="price-exact"
        onSubmit={(event) => {
          event.preventDefault();
          apply(event.currentTarget);
        }}
      >
        <label>
          <span className="unseen">Lowest price</span>
          <input
            name="min"
            type="number"
            min="0"
            max="500000"
            placeholder="₹ from"
            defaultValue={filters.min ?? ''}
          />
        </label>
        <label>
          <span className="unseen">Highest price</span>
          <input
            name="max"
            type="number"
            min="0"
            max="500000"
            placeholder="₹ to"
            defaultValue={filters.max ?? ''}
          />
        </label>
        <button className="button line">Set</button>
      </form>
    </div>
  );
}
