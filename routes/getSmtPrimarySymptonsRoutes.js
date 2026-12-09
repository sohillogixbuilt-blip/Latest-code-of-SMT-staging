const express = require('express');
const { getSequentialSymptoms } = require('../controllers/smt_symptoms.js');

const router = express.Router();

router.post('/', getSequentialSymptoms);

module.exports = router;