import { NavLink } from 'react-router';
import './BoardSwitch.css';

export function BoardSwitch() {
  return (
    <nav className="boards" aria-label="Boards">
      <NavLink to="/" end>
        For sale
      </NavLink>
      <NavLink to="/wanted">Wanted</NavLink>
    </nav>
  );
}
