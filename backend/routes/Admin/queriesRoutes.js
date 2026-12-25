const express = require("express");
const {
  getQueries,
  updateQueryStatus,
  sendQueryStatusEmail
} = require("../../controllers/Admin/queryController");

const router = express.Router();
router.param('id', require('./validateId'));


router.get("/", getQueries);
router.patch('/:id', updateQueryStatus);
router.post('/send-email/:id', sendQueryStatusEmail);

module.exports = router;