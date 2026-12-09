const express = require('express');
const { getPrimaryPhenostage, createPrimaryPhenostage, updatePrimaryPhenostage, deletePrimaryPhenostage, getCropWisePrimaryPhenostage } = require('../controllers/smt_primary_phenostage.js');

const router = express.Router();

router.get('/:crop_name', getCropWisePrimaryPhenostage);
router.post('/get-all', getPrimaryPhenostage);
router.post('/', createPrimaryPhenostage);
router.post('/:id', updatePrimaryPhenostage);
router.delete('/:id', deletePrimaryPhenostage);

module.exports = router;