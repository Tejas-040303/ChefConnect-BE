import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChefHat, MapPin, Star } from 'lucide-react';
import { Card, Button, Heading } from '../../ui';

export default function SingleChefCard({ chef, recommended, reasons }) {
  const navigate = useNavigate();
  const [missing, setMissing] = useState(false);
  const { img, name, location, specialty, averageRating, reviewCount, minimumOrder } = chef;
  return <Card as="article" className="buyer-chef">
    <div className="buyer-portrait">
      {img && img !== '/default-chef.jpg' && !missing
        ? <img loading="lazy" decoding="async" src={img} alt="" onError={() => setMissing(true)} /> : <ChefHat size={52} />}
      {recommended && <span>Recommended</span>}
    </div>
    <div className="cc-stack">
      <Heading>{name}</Heading>
      {location && <p><MapPin size={17} />{location}</p>}
      <p>{specialty}</p>
      {reasons?.length > 0 && <p className="text-sm font-semibold">{reasons.join(' · ')}</p>}
      <p><Star size={17} />{reviewCount ? averageRating.toFixed(1) + ' / 5 · ' + reviewCount +
        (reviewCount === 1 ? ' review' : ' reviews') : 'No ratings yet'}</p>
      <strong>{minimumOrder ? 'Minimum order ₹' + Number(minimumOrder).toLocaleString('en-IN') : 'No minimum order'}</strong>
      <Button aria-label={"View " + name + "'s profile"}
        onClick={() => navigate('/customer/ChefCompleteDetails/' + chef._id)}>View profile</Button>
    </div>
  </Card>;
}
