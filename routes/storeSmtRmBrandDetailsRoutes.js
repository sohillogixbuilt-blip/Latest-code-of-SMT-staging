const express = require('express');
const { storeUserSelectionRmBrandDetails } = require('../controllers/smt_remedial_measure.js');

const router = express.Router();

router.post('/', storeUserSelectionRmBrandDetails);

module.exports = router;