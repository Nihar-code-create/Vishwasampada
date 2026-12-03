import { getMyBookCartOrders } from '../lib/api';
import { downloadReceipt } from '../lib/receipt';
import { useApiData } from '../lib/useApiData';
import './ContentPage.css';
import './Orders.css';

export default function Orders() {
  const { data, loading, error } = useApiData('my-book-orders', () => getMyBookCartOrders());
  const orders = data?.orders ?? [];

  return (
    <div className="container content-page">
      <div className="content-page__header">
        <h1>My orders</h1>
      </div>

      {loading && !data && <p className="text-grey">Loading…</p>}
      {error && !loading && <p className="content-page__error">Couldn't load your orders — {error.message}</p>}
      {!loading && !error && orders.length === 0 && <p className="content-page__empty">No orders yet.</p>}

      <div className="stack order-list">
        {orders.map((order) => (
          <div key={order.id} className="glass glass-panel order-card">
            <div className="row order-card__header">
              <strong>#{order.id.slice(0, 8)}</strong>
              <span className="badge">Paid</span>
            </div>
            <p className="text-grey">{new Date(order.createdAt).toLocaleString()}</p>
            <ul className="order-card__items">
              {order.items.map((item, i) => (
                <li key={i}>
                  {item.title} × {item.quantity} — ₹{(item.unitPrice * item.quantity).toFixed(2)}
                </li>
              ))}
            </ul>
            <p className="text-grey">
              Billed to {order.address.fullName}, {order.address.city}, {order.address.state}
            </p>
            <div className="row order-card__footer">
              <span>Total</span>
              <strong className="text-accent">₹{order.totalAmount.toFixed(2)}</strong>
            </div>
            <button className="btn btn-glass" style={{ marginTop: 10 }} onClick={() => downloadReceipt(order)}>
              Download receipt
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
