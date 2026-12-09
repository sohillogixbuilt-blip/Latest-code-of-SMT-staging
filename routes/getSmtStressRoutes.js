const express = require('express');
const { getMainApiStress } = require('../controllers/smt_stress.js');

const router = express.Router();

// router.post('/', getStress);
router.post('/', getMainApiStress);

module.exports = router;