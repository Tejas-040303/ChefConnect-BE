// Keep the historical receipt, but stop sharing directions after cancellation.
module.exports = function chefOrderView(order) {
  if (order.status !== 'Cancelled') return order;
  const view = order.toObject();
  delete view.deliveryAddress;
  delete view.specialInstructions;
  delete view.allergies;
  delete view.changeHold;
  if (view.customer) delete view.customer.email;
  return view;
};
