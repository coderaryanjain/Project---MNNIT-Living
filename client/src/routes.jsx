import { createBrowserRouter } from 'react-router';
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
          { path: '/item/:id/edit', ...page(sell, 'Edit') },
          { path: '/sell', ...page(sell, 'Sell') },
          {
            element: <Private />,
            children: [{ path: '/inbox/:id?', ...page(() => import('./pages/Inbox.jsx')) }],
          },
          { path: '*', element: <NotHere /> },
        ],
      },
    ],
  },
]);
