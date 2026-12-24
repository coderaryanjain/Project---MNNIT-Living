import { Link, NavLink, useLocation } from 'react-router';
import { chooseTheme, useTheme } from '../lib/theme.js';
import { useMe } from '../lib/queries.js';
import { AccountMenu } from './AccountMenu.jsx';
import { Count } from './Count.jsx';
import { Icon } from './Icon.jsx';
import { Logo } from './Logo.jsx';
import { SearchBox } from './SearchBox.jsx';
import './Header.css';

export function Header() {
  const { user, unread } = useMe();
  const { pathname, search } = useLocation();
  const home = pathname === '/';
  // From one of the pages about signing in, on to wherever they were going before that.
  const from = /^\/(signin|join|forgot|code|welcome)$/.test(pathname)
    ? new URLSearchParams(search).get('next')
    : pathname + search;

  return (
    <header className={home ? 'top paint top-home' : 'top paint'}>
      <div className="wrap top-row">
        <Link to="/" className="top-brand" aria-label="MNNIT Living, home">
          <Logo />
        </Link>
        <SearchBox />
        <nav className="top-nav" aria-label="Main">
          <ThemeButton />
          {user && (
            <NavLink to="/inbox" className="top-link">
              Inbox <Count of={unread} what="unread" />
            </NavLink>
          )}
          {user && <AccountMenu user={user} />}
          {user === null && (
            <Link
              to={from ? `/signin?next=${encodeURIComponent(from)}` : '/signin'}
              className="top-link top-signin"
            >
              Sign in
            </Link>
          )}
          <Link to="/sell" className="button top-sell">
            Sell something
          </Link>
        </nav>
      </div>
    </header>
  );
}

function ThemeButton() {
  const dark = useTheme() === 'dark';
  return (
    <button
      type="button"
      className="square top-theme"
      aria-label={dark ? 'Switch to light' : 'Switch to dark'}
      onClick={() => chooseTheme(dark ? 'light' : 'dark')}
    >
      <Icon name={dark ? 'sun' : 'moon'} />
    </button>
  );
}
