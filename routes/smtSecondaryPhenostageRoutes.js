const express = require('express');
const { getSecondaryPhenostage, createSecondaryPhenostage, updateSecondaryPhenostage, deleteSecondaryPhenostage } = require('../controllers/smt_secondary_phenostage.js');

const router = express.Router();

router.post('/get-all', getSecondaryPhenostage);
router.post('/', createSecondaryPhenostage);
router.post('/:id', updateSecondaryPhenostage);
router.delete('/:id', deleteSecondaryPhenostage);

module.exports = router;