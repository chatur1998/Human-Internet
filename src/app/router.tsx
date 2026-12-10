import { createBrowserRouter } from 'react-router';
import { IntroPage } from '@/features/intro/IntroPage';
import { WorldSelectionPage } from '@/features/world-selection/WorldSelectionPage';
import { NotFoundPage } from '@/components/NotFoundPage';
import { RouteErrorPage } from '@/components/RouteErrorPage';

/**
 * Routes
 *   /                 intro
 *   /worlds           choose a world (can be revisited any time to switch)
 *   /world/:worldId             the 3D town (lazy: pulls in Babylon.js only here);
 *                               ?from=<building> starts you outside that building's door
 *   /world/:worldId/:placeId    a building interior (e.g. /world/fantasy/library)
 */
export const router = createBrowserRouter([
  {
    errorElement: <RouteErrorPage />,
    // Shown while a lazy route's code downloads on a direct page load.
    HydrateFallback: () => null,
    children: [
      { path: '/', element: <IntroPage /> },
      { path: '/worlds', element: <WorldSelectionPage /> },
      {
        path: '/world/:worldId',
        lazy: async () => {
          const { WorldPage } = await import('@/features/town/WorldPage');
          return { Component: WorldPage };
        },
      },
      {
        path: '/world/:worldId/:placeId',
        lazy: async () => {
          const { WorldPage } = await import('@/features/town/WorldPage');
          return { Component: WorldPage };
        },
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
