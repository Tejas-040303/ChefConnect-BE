import React, { useState } from 'react';
import axios from 'axios';
import { apiOrigin } from '../../apiOrigin';
import { Button, Card, Heading } from '../../ui';

const outcomes = {
  address_required: 'Save your entrance in Settings first.',
  outside_coverage: 'This service does not cover your saved entrance.',
  unavailable: 'This chef is unavailable for this trip.',
  check_entrance: 'An entrance needs a more precise access point.',
  routing_unavailable: 'Road travel could not be verified. Try again later.',
  retry: 'A saved location changed. Check again.',
  travel_limit: 'The trip exceeds a distance or time limit.',
  within_limits: 'Both driving directions fit the travel limits. Schedule and availability still need checking.',
};

export default function TravelPreview({ chefId }) {
  const [service, setService] = useState('home_visit');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  async function check() {
    setBusy(true);
    setResult('');
    try {
      const { data } = await axios.post(apiOrigin + '/api/v2/serviceability', { chefId, service });
      setResult(outcomes[data.code] || outcomes.routing_unavailable);
    } catch (error) {
      setResult(error.response?.status === 429 ? 'Too many checks. Try again in a minute.' : outcomes.routing_unavailable);
    } finally { setBusy(false); }
  }
  return <Card className="cc-stack mb-6">
    <Heading>Travel preview</Heading>
    <p>Check the drive between saved entrances using the configured routing provider.
      This estimate excludes live traffic and does not change this booking or use the address typed below.</p>
    <label>Service
      <select className="cc-control" value={service} disabled={busy} onChange={e => {
        setService(e.target.value);
        setResult('');
      }}>
        <option value="home_visit">One-time home visit</option>
        <option value="recurring_home">Recurring visit (one trip)</option>
        <option value="meal_delivery">Meal delivery (driving only)</option>
      </select>
    </label>
    <Button busy={busy} onClick={check}>{busy ? 'Checking…' : 'Check travel'}</Button>
    <p role="status">{result}</p>
  </Card>;
}
