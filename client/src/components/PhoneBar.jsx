import { Link, useLocation } from 'react-router';
import { useMe } from '../lib/queries.js';
import { Count } from './Count.jsx';
import { Icon } from './Icon.jsx';
import './PhoneBar.css';

export function PhoneBar() {
  const { user, unread } = useMe();
  const { pathname } = useLocation();
  const saved = pathname === '/me/saved';
  const places = [
    {
      to: '/',
      name: 'Browse',
      icon: 'shop',
      on: pathname === '/' || pathname.startsWith('/wanted'),
    },
    { to: '/me/saved', name: 'Saved', icon: 'heart', on: saved },
    { to: '/sell', name: 'Sell', icon: 'plus', on: pathname === '/sell' },
    { to: '/inbox', name: 'Inbox', icon: 'inbox', on: pathname === '/inbox', count: unread },
    {
      to: user === null ? '/signin' : '/me/listings',
      name: 'Me',
      icon: 'person',
      on: (pathname.startsWith('/me') && !saved) || pathname === '/signin',
    },
  ];
  return (
    <nav className="phone-bar" aria-label="Main">
      {places.map(({ to, name, icon, on, count }) => (
        <Link
          key={name}
          to={to}
          className={`phone-place phone-${icon}`}
          aria-current={on ? 'page' : undefined}
        >
          <span className="phone-icon">
            <Icon name={icon} />
            <Count of={count} what="unread" />
          </span>
          {name}
        </Link>
      ))}
    </nav>
  );
}
