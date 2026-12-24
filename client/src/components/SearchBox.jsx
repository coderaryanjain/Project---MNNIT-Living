import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { noFilters, readFilters, writeFilters } from '../lib/filters.js';
import { Icon } from './Icon.jsx';
import './SearchBox.css';

export function SearchBox() {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const home = pathname === '/';
  const current = home ? (params.get('q') ?? '') : '';
  const [text, setText] = useState(current);
  const [seen, setSeen] = useState(current);
  const timer = useRef(0);

  // The address changed some other way, for example with Back.
  if (seen !== current) {
    setSeen(current);
    if (text.trim() !== current) setText(current);
  }
  useEffect(() => () => clearTimeout(timer.current), []);

  function go(q, replace) {
    clearTimeout(timer.current);
    if (home && q === current) return;
    const filters = home ? readFilters(params) : noFilters;
    navigate({ pathname: '/', search: writeFilters({ ...filters, q }).toString() }, { replace });
  }

  function type(value) {
    setText(value);
    clearTimeout(timer.current);
    // On the market itself, results follow the typing. One search is one step in the history.
    if (home) timer.current = setTimeout(() => go(value.trim(), current !== ''), 250);
  }

  return (
    <form
      role="search"
      className="search"
      onSubmit={(event) => {
        event.preventDefault();
        go(text.trim(), false);
        event.currentTarget.querySelector('input').blur();
      }}
    >
      <Icon name="search" size={22} />
      <input
        type="search"
        aria-label="Search everything for sale"
        placeholder="Search cycles, books, kettles"
        value={text}
        maxLength={80}
        enterKeyHint="search"
        autoComplete="off"
        onChange={(event) => type(event.target.value)}
      />
      {text && (
        <button
          type="button"
          className="square"
          aria-label="Clear search"
          onClick={() => {
            setText('');
            if (home) go('', false);
          }}
        >
          <Icon name="close" size={20} />
        </button>
      )}
    </form>
  );
}
