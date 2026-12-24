import { Link } from 'react-router';
import { signOut } from '../lib/account.js';
import { firstName } from '../lib/names.js';
import { Icon } from './Icon.jsx';
import { Menu } from './Menu.jsx';

export function AccountMenu({ user }) {
  const links = [
    [`/people/${user.id}`, 'My page'],
    ['/me/listings', 'My listings'],
    ['/me/saved', 'Saved'],
    ['/me/settings', 'Settings'],
    user.admin && ['/admin', 'Reports and numbers'],
  ].filter(Boolean);
  const label = (
    <>
      {firstName(user)}
      <Icon name="down" size={18} />
    </>
  );
  return (
    <Menu label={label} className="account" align="end" buttonClass="top-link">
      {links.map(([to, text]) => (
        <Link key={to} className="menu-item" to={to}>
          {text}
        </Link>
      ))}
      <button type="button" className="menu-item" onClick={signOut}>
        Sign out
      </button>
    </Menu>
  );
}
