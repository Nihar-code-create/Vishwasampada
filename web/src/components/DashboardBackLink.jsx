import { Link } from 'react-router-dom';

export default function DashboardBackLink() {
  return (
    <Link to="/dashboard" className="btn btn-fluid-glass content-page__back">
      <span aria-hidden="true">←</span> Back to dashboard
    </Link>
  );
}
