const router = require('express').Router();
const { protect } = require('../../middleware/validate');
const { profile } = require('../../controllers/Chef/chefProfileController');
const upload = require('../../middleware/upload');

router.get('/profile', protect, profile);
router.post('/profile', protect, upload.chef, profile);

module.exports = router;
