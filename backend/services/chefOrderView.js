// Shape a separate copy so email delivery and the customer's own receipt
// can still use the original document. Only an active assignment needs directions.
function chefOrderView(order) {
  const view = order.toObject();
  if (view.customer) delete view.customer.email;
  delete view.changeHold;
  delete view.changedFrom;
  if (view.cancellation) delete view.cancellation.replacement;
  if (view.status !== 'Confirmed' || view.dispatch?.state === 'review') {
    delete view.deliveryAddress;
    delete view.specialInstructions;
    if (view.status !== 'Pending') {
      delete view.allergies;
      delete view.diet;
      delete view.dietaryAcknowledgedAt;
    }
  }
  return view;
}

// The inbox refreshes through the authenticated API. Never broadcast dietary or location details.
function orderEvent(order, type = 'ORDER_UPDATE') {
  const { _id, status, paymentStatus } = order;
  if (type !== 'NEW_ORDER') return { type, order: { _id, status, paymentStatus } };
  const { customer, dishes, duration, numberOfPeople, occurrence, selectedDate,
    selectedTimeSlot, timerExpiry, total } = order;
  return { type, order: { _id, status, customer: { name: customer?.name },
    dishes: dishes.map(d => ({ dish: { name: d.dishName || d.dish?.name }, quantity: d.quantity })),
    ...(order.capacity?.timeZone && { capacity: { timeZone: order.capacity.timeZone } }),
    duration, numberOfPeople, occurrence, selectedDate, selectedTimeSlot, timerExpiry, total } };
}

module.exports = chefOrderView;
module.exports.orderEvent = orderEvent;
