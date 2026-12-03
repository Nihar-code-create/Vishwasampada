import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="container content-page" style={{ textAlign: 'center', paddingTop: 100 }}>
      <h1 style={{ fontSize: '2.4rem' }}>404</h1>
      <p className="text-grey" style={{ margin: '12px 0 24px' }}>This page doesn't exist.</p>
      <Link to="/" className="btn btn-accent">Back home</Link>
    </div>
  );
}
