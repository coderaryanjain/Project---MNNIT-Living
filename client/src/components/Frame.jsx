import { useEffect, useRef } from 'react';
import { Outlet, ScrollRestoration, useLocation } from 'react-router';
import { Footer } from './Footer.jsx';
import { Header } from './Header.jsx';
import { PhoneBar } from './PhoneBar.jsx';
import { Toast } from './Toast.jsx';
import './Frame.css';

export function Frame() {
  const { pathname } = useLocation();
  const main = useRef(null);
  const before = useRef(pathname);

  // A new page: keyboard and screen reader users start at the top of it.
  useEffect(() => {
    if (before.current === pathname) return;
    before.current = pathname;
    main.current.focus({ preventScroll: true });
  }, [pathname]);

  // The inbox fills the screen itself.
  const full = pathname.startsWith('/inbox');
  return (
    <div className={full ? 'frame frame-full' : 'frame'}>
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
