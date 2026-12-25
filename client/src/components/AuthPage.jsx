import { useSearchParams } from 'react-router';
import { safeNext } from '../../../shared/next.js';
import { useTitle } from '../lib/title.js';
import { TagWall } from './TagWall.jsx';
import './AuthPage.css';

// The frame around joining, signing in and codes.
export function AuthPage({ title, children }) {
  useTitle(title);
  return (
    <div className="auth">
      <div className="auth-form">
        <h1 className="title">{title}</h1>
        {children}
      </div>
      <TagWall />
    </div>
  );
}

// Carries "where you were going" from one of these pages to the next.
export function useNext() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const link = (path) => (next === '/' ? path : `${path}?next=${encodeURIComponent(next)}`);
  return { next, link };
}
