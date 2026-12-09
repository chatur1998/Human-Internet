import { Link, useRouteError } from 'react-router';
import { CenteredMessage } from './CenteredMessage';

export function RouteErrorPage() {
  const error = useRouteError();
  console.error('[router] unhandled route error', error);
  return (
    <CenteredMessage title="Something went wrong">
      <p>The page failed to load. Try again, or head back to the entrance.</p>
      <Link to="/" className="mt-6 inline-block underline underline-offset-4">
        Back to the entrance
      </Link>
    </CenteredMessage>
  );
}
