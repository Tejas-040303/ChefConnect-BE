const router = require('express').Router();
const handle = require('express-async-handler');
const { rateLimit } = require('express-rate-limit');
const teams = require('../services/collaborations');
const { RouteError } = require('../services/visitRoute');

teams.mode();
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (teams.mode() === 'off') {
    if (req.method === 'GET' && req.path === '/') return res.json({ mode: 'off', teams: [] });
    return res.sendStatus(404);
  }
  next();
});
router.get('/', handle(async (req, res) => {
  res.json({ mode: teams.mode(), ...await teams.dashboard(req.user._id) });
}));

const limit = rateLimit({ windowMs: 60000, limit: 40, keyGenerator: req => String(req.user._id),
  standardHeaders: true, legacyHeaders: false, message: { message: 'Please wait a minute before trying again.' } });
router.get('/chefs', limit, handle(async (req, res) => {
  res.json(await teams.search(req.user._id, req.query.q));
}));
router.post('/', limit, handle(async (req, res) => {
  const team = await teams.create(req.user._id, req.body?.name);
  res.status(201).json({ id: team._id });
}));
router.post('/:id/:action', limit, handle(async (req, res) => {
  const recipients = await teams.change(req.params.id, req.user._id, req.params.action, req.body || {});
  for (const id of recipients) {
    const socket = req.app.locals.connections?.get(String(id));
    if (socket?.readyState === 1) socket.send(JSON.stringify({ type: 'TEAM_UPDATE' }));
  }
  res.json({ updated: true });
}));
router.use((error, req, res, next) => {
  if (error instanceof RouteError) return res.status(error.status).json({ message: error.message });
  if (error.code === 11000) return res.status(409).json({ message: 'You already lead a team with this name.' });
  res.status(500).json({ message: 'Could not load or update the team. Refresh and try again.' });
});
module.exports = router;
