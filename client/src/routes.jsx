import { createBrowserRouter } from 'react-router';
import { Frame } from './components/Frame.jsx';
import { Broken, NotHere } from './components/NotHere.jsx';
import Browse from './pages/Browse.jsx';
import Listing from './pages/Listing.jsx';

export const router = createBrowserRouter([
  {
    element: <Frame />,
    children: [
      {
        errorElement: <Broken />,
        children: [
          { path: '/', element: <Browse /> },
          { path: '/item/:id', element: <Listing /> },
          { path: '*', element: <NotHere /> },
        ],
      },
    ],
  },
]);
