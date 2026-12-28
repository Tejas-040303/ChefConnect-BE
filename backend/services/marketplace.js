// This catalog describes possible services. It cannot grant booking eligibility.
const categories = [
  { id: 'home_visit', label: 'One-time home visit', schedule: 'single', location: 'household' },
  { id: 'recurring_home', label: 'Recurring home visits', schedule: 'fixed_series', location: 'household' },
  { id: 'meal_delivery', label: 'Scheduled meal delivery', schedule: 'single', location: 'kitchen' },
];

const validRegion = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(value);

function createCatalog(env) {
  if (env.MARKETPLACE_PREVIEW !== 'true') return null;
  const regions = new Map();
  try {
    const config = JSON.parse(env.MARKETPLACE_REGIONS);
    if (!Array.isArray(config)) return null;
    for (const row of config) {
      const { region, services, ingredientPickup = false } = row;
      if (!validRegion(region) || regions.has(region) || !Array.isArray(services) ||
          Object.keys(row).some(key => !['region', 'services', 'ingredientPickup'].includes(key)) ||
          typeof ingredientPickup !== 'boolean' || new Set(services).size !== services.length ||
          services.some(id => !categories.some(category => category.id === id)) ||
          (ingredientPickup && !services.includes('meal_delivery'))) return null;
      regions.set(region, { services, ingredientPickup });
    }
  } catch {
    return null;
  }

  return region => {
    const policy = regions.get(region);
    if (!policy) return null;
    const services = categories.filter(c => policy.services.includes(c.id)).map(category => ({
      ...category,
      ingredientSources: category.id === 'meal_delivery' && !policy.ingredientPickup
        ? ['chef'] : ['customer', 'chef'],
    }));
    return { version: 1, region, preview: true, bookingEnabled: false, services };
  };
}

module.exports = { createCatalog, validRegion };
