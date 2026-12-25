import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SlidersHorizontal } from 'lucide-react';
import axios from 'axios';
import { apiOrigin } from '../../apiOrigin';
import { cuisines } from '../../discovery';
import { Button, Field, Heading, Notice } from '../../ui';
import SingleChefCard from './SingleChefCard';

const specialties = chef => (chef.specialty || '').split(',').map(s => s.trim()).filter(Boolean);

export default function CustomerDashboard() {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [params, setParams] = useSearchParams();
  const [chefs, setChefs] = useState(null);
  const [recommended, setRecommended] = useState(new Set());
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    setFailed(false);
    axios.get(apiOrigin + '/customer/dashboard/chefDetails', options).then(({ data }) => {
      if (!Array.isArray(data)) throw new Error();
      setChefs(data);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    // Recommendations are optional. Only show chefs from the verified directory.
    axios.get(apiOrigin + '/customer/recommendations/recommended-chefs', options)
      .then(({ data }) => setRecommended(new Set(data.map(chef => chef._id))))
      .catch(() => { if (!controller.signal.aborted) setRecommended(new Set()); });
    return () => controller.abort();
  }, [attempt]);

  const selected = params.getAll('cuisine');
  const choices = new Set([...cuisines, ...selected, ...(chefs || []).flatMap(specialties)]);
  const value = key => params.get(key) || '';
  function update(key, next) {
    const copy = new URLSearchParams(params);
    copy.delete(key);
    for (const item of [next].flat()) if (item) copy.append(key, item);
    setParams(copy, { replace: true });
  }
  const query = value('search').trim().toLowerCase();
  const activeCount = selected.length + [query, value('rating'), value('budget')].filter(Boolean).length;
  const matches = (chefs || []).filter(chef =>
    [chef.name, chef.location, chef.specialty].some(s => (s || '').toLowerCase().includes(query)) &&
    (!selected.length || specialties(chef).some(s => selected.includes(s))) &&
    (!value('rating') || chef.averageRating >= Number(value('rating'))) &&
    (!value('budget') || chef.minimumOrder <= Number(value('budget')))
  ).sort((a, b) => Number(recommended.has(b._id)) - Number(recommended.has(a._id)));

  return <section className="buyer-directory cc-stack">
    <p className="cc-kicker">Single chef</p>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Heading as="h1">Find your chef</Heading>
      <Button variant={filtersOpen ? 'primary' : 'secondary'} aria-expanded={filtersOpen}
        aria-controls="chef-filters" onClick={() => setFiltersOpen(open => !open)}>
        <SlidersHorizontal size={18} aria-hidden="true" />
        Filters{activeCount > 0 && ' (' + activeCount + ')'}
      </Button>
    </div>
    <div id="chef-filters" hidden={!filtersOpen}>
      <div className="cc-stack">
        <div className="buyer-filters">
          <Field type="search" label="Search chefs" placeholder="Name, cuisine or location"
            value={value('search')} onChange={e => update('search', e.target.value)} />
          <Field as="select" label="Minimum rating" value={value('rating')} onChange={e => update('rating', e.target.value)}>
            <option value="">Any rating</option>
            {[1,2,3,4,4.5,5].map(n => <option key={n} value={n}>{n} stars &amp; up</option>)}
          </Field>
          <Field label="Order budget (₹)" type="number" min="0" placeholder="Any amount"
            value={value('budget')} onChange={e => update('budget', e.target.value)} />
        </div>
        <div className="buyer-chips" role="group" aria-label="Cuisines">
          {[...choices].map(name => <button key={name} aria-pressed={selected.includes(name)}
            onClick={() => update('cuisine', selected.includes(name) ? selected.filter(s => s !== name) : [...selected, name])}>{name}</button>)}
          <Button variant="quiet" onClick={() => setParams({}, { replace: true })}>Clear filters</Button>
        </div>
      </div>
    </div>
    {failed ? <><Notice tone="danger">We couldn’t load the chef directory.</Notice>
      <Button onClick={() => retry(attempt + 1)}>Try again</Button></> :
      !chefs ? <Notice>Loading chefs…</Notice> :
      !chefs.length ? <Notice>No verified chefs are available yet.</Notice> :
      !matches.length ? <Notice>No chefs match your filters. Try a different cuisine or clear your filters.</Notice> :
      <>
        <p role="status">{matches.length} verified {matches.length === 1 ? 'chef' : 'chefs'}</p>
        <div className="buyer-results">{matches.map(chef =>
          <SingleChefCard key={chef._id} chef={chef} recommended={recommended.has(chef._id)} />)}</div>
      </>}
  </section>;
}
