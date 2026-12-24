import { useEffect, useRef } from 'react';
import { Outlet, ScrollRestoration, useLocation } from 'react-router';
import { goLive } from '../lib/live.js';
import { useMe } from '../lib/queries.js';
import { Footer } from './Footer.jsx';
import { Header } from './Header.jsx';
import { PhoneBar } from './PhoneBar.jsx';
import { Toast } from './Toast.jsx';
import './Frame.css';

export function Frame() {
  const { pathname } = useLocation();
  const { user } = useMe();
  const id = user?.id;
  const main = useRef(null);
  const before = useRef(pathname);

  // A new page: keyboard and screen reader users start at the top of it.
  useEffect(() => {
    if (before.current === pathname) return;
    before.current = pathname;
    // Unless something on the new page has asked for the cursor.
    if (main.current.querySelector('input:focus, textarea:focus')) return;
    main.current.focus({ preventScroll: true });
  }, [pathname]);

  useEffect(() => (id ? goLive(id) : undefined), [id]);

  // The inbox fills the screen itself. On phones an open chat takes all of it.
  const full = pathname.startsWith('/inbox');
  const chat = /^\/inbox\/./.test(pathname);
  const classes = ['frame', full && 'frame-full', chat && 'frame-chat'].filter(Boolean);
  return (
    <div className={classes.join(' ')}>
      <a className="skip button" href="#content">
        Skip to the page
      </a>
      <Header />
      <main id="content" ref={main} tabIndex={-1}>
        <Outlet />
      </main>
      {!full && <Footer />}
      <PhoneBar />
      <Toast />
      <ScrollRestoration />
    </div>
  );
}
