const express = require('express');
const { getMIData } = require('../controllers/get_smt_morphological_incidence.js');

const router = express.Router();

router.post('/', getMIData);

module.exports = router;