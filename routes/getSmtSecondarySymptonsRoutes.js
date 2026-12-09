const express = require('express');
const { getFurtherSymptoms } = require('../controllers/smt_symptoms.js');

const router = express.Router();

// router.post('/', getSymptoms);
router.post('/', getFurtherSymptoms);

module.exports = router;