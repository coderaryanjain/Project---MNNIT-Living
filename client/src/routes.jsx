import { createBrowserRouter, Navigate } from 'react-router';
import { Frame } from './components/Frame.jsx';
import { Broken, NotHere } from './components/NotHere.jsx';
import { Private } from './components/Private.jsx';
import Browse from './pages/Browse.jsx';
import Listing from './pages/Listing.jsx';

// Pages past the first two are fetched when someone goes there.
const page = (load, name = 'default') => ({
  lazy: async () => ({ Component: (await load())[name] }),
});
const sell = () => import('./pages/Sell.jsx');
const auth = () => import('./pages/Auth.jsx');
const me = () => import('./pages/Me.jsx');
const post = () => import('./pages/WantedForm.jsx');
const poster = () => import('./pages/Poster.jsx');

export const router = createBrowserRouter([
  {
    element: <Frame />,
    hydrateFallbackElement: <></>,
    children: [
      {
        errorElement: <Broken />,
        children: [
          { path: '/', element: <Browse /> },
          { path: '/item/:id', element: <Listing /> },
          { path: '/sell', ...page(sell, 'Sell') },
          { path: '/wanted', ...page(() => import('./pages/Wanted.jsx')) },
          { path: '/wanted/new', ...page(post, 'NewPost') },
          { path: '/people/:id', ...page(() => import('./pages/Person.jsx')) },
          { path: '/signin', ...page(auth, 'SignIn') },
          { path: '/join', ...page(auth, 'Join') },
          { path: '/forgot', ...page(auth, 'Forgot') },
          { path: '/code', ...page(auth, 'EnterCode') },
          { path: '/welcome', ...page(() => import('./pages/Welcome.jsx')) },
          { path: '/about', ...page(() => import('./pages/About.jsx')) },
          { path: '/privacy', ...page(() => import('./pages/Privacy.jsx')) },
          { path: '/feedback', ...page(() => import('./pages/Feedback.jsx')) },
          { path: '/admin', ...page(() => import('./pages/Admin.jsx')) },
          {
            element: <Private />,
            children: [
              { path: '/item/:id/edit', ...page(sell, 'Edit') },
              { path: '/item/:id/notice', ...page(poster, 'ListingPoster') },
              { path: '/people/:id/notice', ...page(poster, 'PersonPoster') },
              { path: '/wanted/:id/edit', ...page(post, 'EditPost') },
              { path: '/inbox/:id?', ...page(() => import('./pages/Inbox.jsx')) },
              { path: '/me', element: <Navigate to="/me/listings" replace /> },
              {
                ...page(me, 'MeFrame'),
                children: [
                  { path: '/me/listings', ...page(me, 'MyListings') },
                  { path: '/me/saved', ...page(me, 'Saved') },
                  { path: '/me/settings', ...page(() => import('./pages/Settings.jsx')) },
                ],
              },
            ],
          },
          { path: '*', element: <NotHere /> },
        ],
      },
    ],
  },
]);
