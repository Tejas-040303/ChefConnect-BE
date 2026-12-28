import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Button, Card, Field, Heading, Notice } from '../../ui';
import { apiOrigin } from '../../apiOrigin';

function draft(location) {
  const [longitude, latitude] = location?.point.coordinates ?? ['', ''];
  return {
    address: location?.address ?? '', country: location?.country ?? '', entrance: location?.entrance ?? '',
    travel: location?.travel, longitude, latitude, source: location?.source ?? 'manual', accuracyMeters: location?.accuracyMeters,
  };
}

export default function PrivateLocation({ chef }) {
  const path = apiOrigin + (chef ? '/chef' : '/customer') + '/locations';
  const [record, setRecord] = useState(null);
  const [form, setForm] = useState(draft);
  const [confirmed, setConfirmed] = useState(false);
  const [query, setQuery] = useState('');
  const [choices, setChoices] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [removing, setRemoving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    axios.get(path, { signal: controller.signal }).then(({ data }) => {
      setRecord(data);
      setForm(draft(data.location));
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [path]);

  function edit(fields) {
    setForm(previous => ({ ...previous, ...fields }));
    setMessage('');
    setRemoving(false);
    setConfirmed(false);
  }

  async function search() {
    setBusy(true);
    setChoices([]);
    setMessage('');
    try {
      const { data } = await axios.post(path + '/search', { query });
      setChoices(data.candidates);
      if (!data.candidates.length) setMessage('No matches. Try a nearby landmark or enter coordinates.');
    } catch {
      setMessage('Search unavailable. Enter coordinates or try again later.');
    } finally { setBusy(false); }
  }

  function locate() {
    if (!navigator.geolocation) return setMessage('Device location unavailable. Enter coordinates instead.');
    setBusy(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      edit({ latitude: coords.latitude, longitude: coords.longitude, source: 'device', accuracyMeters: coords.accuracy });
      setChoices([]);
      setBusy(false);
    }, () => {
      setMessage('Could not get your position. You can enter coordinates instead.');
      setBusy(false);
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  }

  async function persist(remove) {
    setBusy(true);
    setMessage('');
    try {
      const revision = record.revision;
      const { data } = remove ? await axios.delete(path, { data: { revision } }) :
        await axios.put(path, { ...form, travel: record.travelEnabled ? form.travel : undefined, revision, confirmed,
          latitude: Number(form.latitude), longitude: Number(form.longitude) });
      setRecord(data);
      setForm(draft(data.location));
      setConfirmed(false);
      setRemoving(false);
      setChoices([]);
      setQuery('');
      setMessage(remove ? 'Private location removed.' : 'Private location saved.');
    } catch (error) {
      setMessage(error.response?.status === 409 ? 'Location changed in another tab. Reload before editing.' :
        'Could not update your location. Check your details and try again.');
    } finally { setBusy(false); }
  }

  if (failed) return <Notice tone="danger">Unable to load your private location. Reload to retry.</Notice>;
  if (!record?.enabled) return null;
  return <Card className="cc-stack">
    <Heading>{chef ? 'Private kitchen base' : 'Private service address'}</Heading>
    <p>Save one entrance for future planning. This does not change your profile, existing bookings or service coverage.</p>
    {record.searchEnabled && <form className="cc-stack" onSubmit={event => { event.preventDefault(); search(); }}>
      <Field label="Find a place or landmark" hint="Only this search text goes to the configured map provider. Leave out personal details."
        value={query} required minLength={3} maxLength={160} disabled={busy}
        onChange={event => { setQuery(event.target.value); setChoices([]); }} />
      <Button type="submit" disabled={busy} variant="secondary">Search places</Button>
      {choices.map(({ label, latitude, longitude }, index) => <Button key={index} variant="quiet" disabled={busy}
        style={{ whiteSpace: 'normal', overflowWrap: 'anywhere', height: 'auto' }}
        onClick={() => {
          edit({ latitude, longitude, source: 'search', accuracyMeters: undefined });
          setChoices([]);
        }}>{label} · {latitude}, {longitude}</Button>)}
    </form>}
    <Button variant="secondary" disabled={busy} onClick={locate}>Use my current position</Button>
    <form onSubmit={event => { event.preventDefault(); persist(false); }}>
      <fieldset disabled={busy} className="cc-stack">
        <Field label="Country or territory" maxLength={100} required value={form.country}
          onChange={e => edit({ country: e.target.value })} />
        <Field label="Street, locality or landmark" maxLength={300} required value={form.address}
          onChange={e => edit({ address: e.target.value })} />
        <Field label="Entrance notes (optional)" hint="Leave out gate codes and passwords." maxLength={180}
          value={form.entrance} onChange={e => edit({ entrance: e.target.value })} />
        {['latitude', 'longitude'].map((key, index) => <Field key={key} label={index ? 'Longitude' : 'Latitude'}
          type="number" step="any" required min={index ? -180 : -90} max={index ? 180 : 90} value={form[key]}
          onChange={e => edit({ [key]: e.target.value, source: 'manual', accuracyMeters: undefined })} />)}
        {form.source === 'device' && <p>Reported accuracy: ±{Math.ceil(form.accuracyMeters)} m. Correct the coordinates if needed.</p>}
        {form.source === 'search' && <p>A search match may point to the centre of a street or town. Check the entrance coordinates.</p>}
        {chef && record.travelEnabled && <>
          <label><input type="checkbox" checked={!!form.travel}
            onChange={e => edit({ travel: e.target.checked ? { maxKm: '', maxMinutes: '' } : undefined })} />
            Allow travel checks from my private base</label>
          {form.travel && <>
            <p>The routing provider receives entrance coordinates. Customers see only a feasibility result.</p>
            <Field label="Maximum road distance each way (km)" type="number" min="1" max="1000" required
              value={form.travel.maxKm} onChange={e => edit({ travel: { ...form.travel, maxKm: Number(e.target.value) || '' } })} />
            <Field label="Maximum time each way including buffer (minutes)" type="number" min="1" max="1440" required
              value={form.travel.maxMinutes} onChange={e => edit({ travel: { ...form.travel, maxMinutes: Number(e.target.value) || '' } })} />
          </>}
        </>}
        <label><input type="checkbox" checked={confirmed} required onChange={e => setConfirmed(e.target.checked)} /> I confirm the address and entrance coordinates.</label>
        <Button type="submit" disabled={!confirmed}>Save private location</Button>
        {record.location && (removing ? <>
          <Button variant="danger" onClick={() => persist(true)}>Confirm location removal</Button>
          <Button variant="quiet" onClick={() => setRemoving(false)}>Keep location</Button>
        </> : <Button variant="quiet" onClick={() => setRemoving(true)}>Remove private location</Button>)}
      </fieldset>
    </form>
    {message && <p role="status">{message}</p>}
  </Card>;
}
