// Generates a plain-text receipt for a paid book-cart order and saves it
// straight to the browser's downloads — there's no backend-generated PDF,
// this is built client-side from the same order summary the order
// confirmation/history screens already show.
export function downloadReceipt(order) {
  const lines = [
    'VISHWASAMPADA — ORDER RECEIPT',
    `Order #${order.id.slice(0, 8)}`,
    `Date: ${new Date(order.createdAt).toLocaleString()}`,
    '',
    'Items',
    '-----',
    ...order.items.map((i) => `${i.title}  x${i.quantity}  —  ₹${(i.unitPrice * i.quantity).toFixed(2)}`),
    '',
    `Total: ₹${order.totalAmount.toFixed(2)}`,
    '',
    'Billed to',
    '---------',
    `${order.address.fullName} · ${order.address.phone}`,
    `${order.address.line1}${order.address.line2 ? `, ${order.address.line2}` : ''}, ${order.address.city}, ${order.address.state} ${order.address.postalCode}`,
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vishwasampada-receipt-${order.id.slice(0, 8)}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
