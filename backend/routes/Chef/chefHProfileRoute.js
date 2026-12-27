const router = require('express').Router();
const { protect } = require('../../middleware/validate');
const { profile } = require('../../controllers/Chef/chefProfileController');
const upload = require('../../middleware/upload');

router.get('/me', protect, profile);
router.patch('/me', protect, upload.chef, profile);

router.post('/identity-appeal', protect, async (req, res) => {
  try {
    const identity = require('../../services/professionals');
    if (identity.mode() === 'off') return res.sendStatus(404);
    if (!await identity.appeal(req.user._id, req.body?.revision)) return res.sendStatus(409);
    res.sendStatus(204);
  } catch {
    res.sendStatus(503);
  }
});

module.exports = router;
