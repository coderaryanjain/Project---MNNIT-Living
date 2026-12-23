import { createBrowserRouter } from 'react-router';
import { Frame } from './components/Frame.jsx';
import Browse from './pages/Browse.jsx';

export const router = createBrowserRouter([
  {
    element: <Frame />,
    children: [{ path: '/', element: <Browse /> }],
  },
]);
