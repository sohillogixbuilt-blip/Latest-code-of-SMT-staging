const express = require('express');
const { getMainApiRemedialMeasure } = require('../controllers/smt_remedial_measure.js');

const router = express.Router();

// router.post('/', getRemedialMeasure);
router.post('/', getMainApiRemedialMeasure);

module.exports = router;