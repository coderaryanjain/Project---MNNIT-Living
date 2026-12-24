import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { coverWhenLeft } from './lib/account.js';
import { cache, takeFirstData } from './lib/cache.js';
import { router } from './routes.jsx';

takeFirstData();
coverWhenLeft();

createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={cache}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
