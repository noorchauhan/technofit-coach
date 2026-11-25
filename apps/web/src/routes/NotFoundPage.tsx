import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../lib/useAsync';

export function NotFoundPage() {
  useDocumentTitle('Not found');
  return (
    <main className="page page-form" id="main">
      <h1 className="page-title">Page not found</h1>
      <p>That page doesn’t exist, or you don’t have access to it.</p>
      <div>
        <Link to="/" className="btn btn-primary">
          Go to your athletes
        </Link>
      </div>
    </main>
  );
}
