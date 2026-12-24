import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { queryClient } from './client';
import { Missing, Message } from './components/bits';
import { Frame } from './components/Frame';
import { CheckoutPage } from './pages/CheckoutPage';
import { HomePage } from './pages/HomePage';
import { HowPage } from './pages/HowPage';
import { OrderPage } from './pages/OrderPage';
import { SeatsPage } from './pages/SeatsPage';
import { ShowPage } from './pages/ShowPage';
import { SignInPage } from './pages/SignInPage';
import { TicketsPage } from './pages/TicketsPage';
import './styles/base.css';
import './styles/frame.css';
import './styles/shows.css';
import './styles/seats.css';
import './styles/buying.css';
import './styles/motion.css';

const Broken = () => <Message title="Something went wrong"><p>Anything you have paid for is safe.</p><a className="button main" href="/">Start again</a></Message>;

// The server knows these addresses too, so each one can be opened, refreshed or shared. Keep both lists the same.
const router = createBrowserRouter([
  {
    element: <Frame />,
    children: [
      {
        errorElement: <Broken />,
        children: [
          { path: '/', element: <HomePage /> },
          { path: '/events/:id', element: <ShowPage /> },
          { path: '/events/:id/seats', element: <SeatsPage /> },
          { path: '/checkout/:id', element: <CheckoutPage /> },
          { path: '/orders/:id', element: <OrderPage /> },
          { path: '/tickets', element: <TicketsPage /> },
          { path: '/sign-in', element: <SignInPage /> },
          { path: '/how-it-works', element: <HowPage /> },
          { path: '*', element: <Missing /> },
        ],
      },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode><QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider></StrictMode>,
);
