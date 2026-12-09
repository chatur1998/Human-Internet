import { Link } from 'react-router';
import { CenteredMessage } from './CenteredMessage';

export function NotFoundPage() {
  return (
    <CenteredMessage title="Nothing here">
      <p>This path doesn’t lead anywhere in town.</p>
      <Link to="/" className="mt-6 inline-block underline underline-offset-4">
        Back to the entrance
      </Link>
    </CenteredMessage>
  );
}
