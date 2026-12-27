const { Router } = require('express');
const { createCatalog, validRegion } = require('../services/marketplace');

module.exports = function marketplace(env, protect, authorizeRole) {
  const router = Router();
  const catalog = createCatalog(env);
  if (!catalog) {
    if (env.MARKETPLACE_PREVIEW === 'true') {
      console.warn('Marketplace preview disabled. Check MARKETPLACE_REGIONS.');
    }
    return router;
  }

  router.get('/services', protect, authorizeRole('Customer'), (req, res) => {
    const { region } = req.query;
    if (!validRegion(region)) return res.status(400).json({ code: 'INVALID_REGION' });
    const result = catalog(region);
    if (!result) return res.status(404).json({ code: 'REGION_UNAVAILABLE' });
    return res.json(result);
  });
  return router;
};
