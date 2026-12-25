import { Link } from 'react-router';
import './Footer.css';

export function Footer() {
  return (
    <footer className="footer wrap">
      <p>
        Made by{' '}
        <a href="https://linkedin.com/in/aryansanjeevjain/" rel="noopener" target="_blank">
          Aryan
        </a>{' '}
        and Devansh. Not an official MNNIT site.
      </p>
      <nav aria-label="About">
        <Link to="/about">About</Link>
        <Link to="/about#safety">Staying safe</Link>
        <Link to="/privacy">Privacy</Link>
        <Link to="/feedback">Feedback</Link>
      </nav>
    </footer>
  );
}
