export const needsReview = order => Boolean(order.allergies?.length || (order.diet && order.diet !== 'None'));

export default function DietaryRequirements({ order, checked, onChange }) {
  if (!needsReview(order)) return null;
  return <div className="cc-stack rounded-xl border p-3 break-words">
    <strong>Dietary requirements</strong>
    {!!order.allergies?.length && <p><strong>Allergies</strong> · {order.allergies.join(', ')}</p>}
    {order.diet && order.diet !== 'None' && <p>Diet · {order.diet}</p>}
    {onChange && <>
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
        I can meet these requirements and prevent allergen cross-contact.
      </label>
      <small>Decline if you cannot safely prepare this meal.</small>
    </>}
  </div>;
}
