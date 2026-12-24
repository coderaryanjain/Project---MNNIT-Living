import { useEffect, useId, useRef, useState } from 'react';
import { useLocation, useNavigate, useNavigation, useSearchParams } from 'react-router';
import { post } from '../lib/api.js';
import { noFilters, readFilters, writeFilters } from '../lib/filters.js';
import { forgetRecent, keepSearch } from '../lib/recent.js';
import { useSuggestions } from '../lib/suggestions.js';
import { Icon } from './Icon.jsx';
import { Suggestions } from './Suggestions.jsx';
import './SearchBox.css';

// Straight from the address bar. By the time a search goes off, people may have gone elsewhere.
function address() {
  const { pathname, search } = window.location;
  const home = pathname === '/';
  const params = new URLSearchParams(home ? search : '');
  return { home, params, filters: readFilters(params) };
}

export function SearchBox() {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { state: going } = useNavigation();
  const home = pathname === '/';
  // Null on other pages. On the market, nothing typed means everything.
  const current = home ? (params.get('q') ?? '') : null;
  const [text, setText] = useState(current ?? '');
  const [seen, setSeen] = useState(current);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(null);
  const field = useRef(null);
  const timers = useRef([]);
  // The search in the address, if it was only on the way to a longer one.
  const partial = useRef('');
  const counted = useRef('');
  const id = useId();

  const options = useSuggestions(text, open);
  const shown = open && options.length > 0;
  // Kept by what it is and not by its place, because the list can change under the arrow keys.
  const at = shown ? options.findIndex(({ key }) => key === picked) : -1;

  // The address changed some other way, for example with Back.
  if (seen !== current) {
    setSeen(current);
    if (text.trim() !== current) setText(current ?? '');
  }

  const stop = () => timers.current.forEach(clearTimeout);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  // Someone on the way to a page that takes a while to arrive isn't fetched back by their search.
  useEffect(() => {
    if (going !== 'idle') clearTimeout(timers.current[0]);
  }, [going]);

  function go(next, options) {
    const { home, params, filters } = address();
    const search = writeFilters(next).toString();
    if (home && search === params.toString()) return;
    // One search is one step in the history.
    const replace = filters.q !== '' && partial.current === filters.q;
    navigate({ pathname: '/', search }, { replace, ...options });
  }
  // What's typed goes on from the filters that are open, so that a search can be narrowed down.
  const withFilters = (q) => ({ ...address().filters, q });

  function type(value) {
    setText(value);
    setOpen(true);
    setPicked(null);
    stop();
    if (!home) return;
    const q = value.trim();
    const before = address().filters.q;
    timers.current = [
      // On the market itself, results follow the typing.
      setTimeout(() => {
        const { home, filters } = address();
        if (!home || filters.q !== before || q === before) return;
        // The page changes together with the address. A moment later, it would put the shorter
        // word back over the letters typed since.
        go(withFilters(q), { flushSync: true });
        partial.current = q;
      }, 250),
      setTimeout(() => finish(q), 3000),
    ];
  }

  // They pressed Enter, picked one, or left it like that for a while. So this is what they meant.
  function finish(q) {
    partial.current = '';
    if (q.length < 2) return;
    keepSearch(q);
    // Whoever runs the site can see what people looked for that nobody had. The server checks that
    // itself, without looking who asked, and it doesn't matter if this never arrives.
    if (q === counted.current) return;
    counted.current = q;
    post('/listings/missed', { q }).catch(() => {});
  }

  function close() {
    setOpen(false);
    setPicked(null);
  }
  function leaveBox() {
    stop();
    close();
    field.current.blur();
  }

  function search(next) {
    leaveBox();
    setText(next.q);
    go(next);
    finish(next.q);
  }

  // It's there, but maybe not with the filters that happen to be open.
  const pick = ({ category = '', title, search: q }) =>
    search({ ...noFilters, category, q: title ?? q ?? '' });

  function onKeyDown(event) {
    // Some languages are typed with a list of their own, and these keys belong to that.
    if (event.nativeEvent.isComposing) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      event.preventDefault();
      setOpen(true);
      // The box itself comes after the last one and before the first.
      const places = options.length + 1;
      setPicked(options[((at + 1 + step + places) % places) - 1]?.key ?? null);
    } else if (event.key === 'Escape' && shown) {
      event.preventDefault();
      close();
    }
  }

  return (
    <form
      role="search"
      className="search"
      onSubmit={(event) => {
        event.preventDefault();
        if (at < 0) search(withFilters(text.trim()));
        else pick(options[at]);
      }}
      onBlur={({ currentTarget, relatedTarget }) => {
        if (!currentTarget.contains(relatedTarget)) close();
      }}
    >
      <Icon name="search" size={22} />
      <input
        ref={field}
        type="text"
        role="combobox"
        aria-label="Search everything for sale"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={id}
        aria-activedescendant={at < 0 ? undefined : `${id}-${at}`}
        placeholder="Search cycles, books, kettles"
        value={text}
        maxLength={80}
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCapitalize="none"
        // Phones would turn "casio" into "casino".
        autoCorrect="off"
        spellCheck={false}
        onChange={(event) => type(event.target.value)}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {text && (
        <button
          type="button"
          className="square"
          aria-label="Clear search"
          onClick={() => {
            leaveBox();
            setText('');
            if (home) go(withFilters(''));
          }}
        >
          <Icon name="close" size={20} />
        </button>
      )}
      {shown && (
        <Suggestions
          id={id}
          options={options}
          at={at}
          onPick={pick}
          onClear={() => {
            forgetRecent();
            field.current.focus();
          }}
        />
      )}
    </form>
  );
}
