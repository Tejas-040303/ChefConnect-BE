import React, { useState } from 'react';
import adminApi from '../../adminApi';

export default function IdentityReview({ user, onRefresh }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { state, revision, expiresAt, mode } = user.identity;
  const suspended = state === 'suspended';
  const linked = suspended || ['approved', 'expired'].includes(state);
  const needsCheck = linked || state === 'pending';

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const action = event.nativeEvent.submitter?.value;
    if (!action || busy) return;
    const payload = { revision, action, reason: form.elements.reason.value };
    if (action === 'approve' || action === 'renew') {
      payload.reference = form.elements.reference.value.trim();
      payload.expiresAt = form.elements.expiry.value + 'T00:00:00.000Z';
    }
    setBusy(true);
    setError('');
    try {
      await adminApi.post('/identity/' + user._id, payload);
      form.reset();
      await onRefresh();
    } catch (err) {
      setError(err.response?.data?.message || 'Refresh before trying again. The decision may already be saved.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 border-b pb-4 mb-4 whitespace-normal">
      <h4 className="font-semibold">Professional identity · {state}</h4>
      {user.identity.appealed && <p role="status">Appeal requested. Assign an independent reviewer.</p>}
      <p>Mode: {mode}. {expiresAt && 'Expires ' + new Date(expiresAt).toUTCString()}</p>
      {state === 'duplicate' && <p>Reference already claimed. Review independently before reopening. No access transferred.</p>}
      {needsCheck && <>
        <p>Use the same trusted review UUID for the same person. Never enter an ID document number.</p>
        <label className="block">Review UUID
          <input className="block border rounded p-2 w-full" name="reference" required maxLength={36} autoComplete="off" />
        </label>
        <label className="block">Expires at midnight UTC on
          <input className="block border rounded p-2" name="expiry" type="date" required />
        </label>
      </>}
      <label className="block">Decision reason
        <select className="block border rounded p-2" name="reason" required defaultValue="">
          <option value="" disabled>Select reason</option>
          {['checked','mismatch','safety','appeal','expired'].map(value =>
            <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <div className="flex gap-2 flex-wrap">
        {needsCheck && <button disabled={busy} className="border rounded p-2" value={linked ? 'renew' : 'approve'}>
          {linked ? 'Renew identity' : 'Approve identity'}
        </button>}
        {(linked ? [suspended ? 'restore' : 'suspend'] :
          state === 'pending' ? ['reject'] : state === 'duplicate' ? ['reject','reopen'] : ['reopen'])
          .map(action => <button key={action} className="border rounded p-2 capitalize" disabled={busy}
            formNoValidate value={action}>{action} identity</button>)}
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
