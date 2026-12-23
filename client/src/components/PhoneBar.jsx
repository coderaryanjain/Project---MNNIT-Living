import { NavLink } from 'react-router';
import { useMe } from '../lib/queries.js';
import { Count } from './Count.jsx';
import { Icon } from './Icon.jsx';
import './PhoneBar.css';

export function PhoneBar() {
  const { user, unread } = useMe();
  const places = [
    { to: '/', name: 'Browse', icon: 'shop', end: true },
    { to: '/me/saved', name: 'Saved', icon: 'heart' },
    { to: '/sell', name: 'Sell', icon: 'plus' },
    { to: '/inbox', name: 'Inbox', icon: 'inbox', count: unread },
    { to: user === null ? '/signin' : '/me', name: 'Me', icon: 'person', end: true },
  ];
  return (
    <nav className="phone-bar" aria-label="Main">
      {places.map(({ to, name, icon, end, count }) => (
        <NavLink key={name} to={to} end={end} className={`phone-place phone-${icon}`}>
          <span className="phone-icon">
            <Icon name={icon} />
            <Count of={count} what="unread" />
          </span>
          {name}
        </NavLink>
      ))}
    </nav>
  );
}
