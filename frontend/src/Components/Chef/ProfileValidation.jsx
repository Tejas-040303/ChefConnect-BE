import React, { useEffect, useRef, useState } from 'react';

function validate({ schedule = [], dishes = [] }) {
  for (const [index, dish] of dishes.entries()) {
    const amount = Number(dish.price);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { dish: index, message: `Enter a price greater than zero for ${dish.name || 'dish ' + (index + 1)}.` };
    }
  }
  for (const { day, isWorking, slots } of schedule) {
    if (!isWorking) continue;
    if (!slots.length) return { day, message: `Add a slot for ${day} or mark it closed.` };
    for (const [i, slot] of slots.entries()) {
      const label = `${day}, slot ${i + 1}`;
      const { startTime, endTime, maxOrders } = slot;
      if (!startTime || !endTime || startTime >= endTime) {
        return { day, message: `${label} needs an end time after its start time.` };
      }
      if (!Number.isSafeInteger(Number(maxOrders)) || Number(maxOrders) < 1) {
        return { day, message: `${label} needs a positive whole number of orders.` };
      }
      const conflict = slots.slice(0, i).findIndex(other =>
        startTime < other.endTime && endTime > other.startTime);
      if (conflict >= 0) return { day, message: `${label} overlaps slot ${conflict + 1}. Adjust the times.` };
    }
  }
  return null;
}

export function useProfileValidation() {
  const [issue, setIssue] = useState(null);
  function checkProfile(data) {
    const error = validate(data);
    setIssue(error);
    return !error;
  }
  return { issue, checkProfile, clearIssue: () => setIssue(null) };
}

export function ProfileAlert({ message }) {
  const ref = useRef(null);
  useEffect(() => {
    if (message) ref.current?.scrollIntoView({ block: 'center' });
  }, [message]);
  return message ? <p ref={ref} role="alert" className="my-2 rounded bg-red-50 p-2 text-sm font-medium text-red-800">{message}</p> : null;
}
