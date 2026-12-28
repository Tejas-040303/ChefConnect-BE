const router = require('express').Router();
const identity = require('../../services/professionals');

router.post('/:id', async (req, res, next) => {
  try {
    if (identity.mode() === 'off') return res.sendStatus(404);
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.sendStatus(400);
    const state = await identity.decide(req.params.id, req.admin._id, req.body);
    res.json({ state });
  } catch (error) {
    if ([400, 409].includes(error.status)) return res.status(error.status).json({ message: error.message });
    next(error);
  }
});
module.exports = router;
