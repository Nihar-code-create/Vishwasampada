// Web counterpart of openRazorpayCheckout in the root app's
// components/BooksPage.js — same order shape in, same
// {razorpayOrderId, razorpayPaymentId, razorpaySignature} shape out, so
// both clients hand identical payloads to the matching /verify endpoint.
// The app opens react-native-razorpay's native sheet; the browser has no
// such SDK, so this loads Razorpay's own hosted Checkout script instead.
let scriptPromise;

function loadRazorpayScript() {
  if (window.Razorpay) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise = null;
        reject(new Error('Could not load the payment form. Check your connection and try again.'));
      };
      document.body.appendChild(script);
    });
  }
  return scriptPromise;
}

// Resolves with the payment fields on a successful checkout, or rejects —
// with `cancelled: true` if the user simply closed the sheet, so callers
// can tell that apart from a real failure the same way the app's
// Alert.alert(...) guard does.
export async function openRazorpayCheckout(order, { title, email }) {
  await loadRazorpayScript();

  return new Promise((resolve, reject) => {
    const checkout = new window.Razorpay({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      name: 'Vishwasampada',
      description: title,
      prefill: { email },
      theme: { color: '#d97757' },
      handler: (response) => {
        resolve({
          razorpayOrderId: response.razorpay_order_id,
          razorpayPaymentId: response.razorpay_payment_id,
          razorpaySignature: response.razorpay_signature,
        });
      },
      modal: {
        ondismiss: () => reject(Object.assign(new Error('Payment cancelled.'), { cancelled: true })),
      },
    });
    checkout.on('payment.failed', (resp) => {
      reject(new Error(resp?.error?.description || 'The payment did not go through.'));
    });
    checkout.open();
  });
}
