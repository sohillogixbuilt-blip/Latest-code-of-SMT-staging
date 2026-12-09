const express = require('express');
const { getCrops, createCrops, updateCrops, deleteCrops } = require('../controllers/smt_crops.js');

const router = express.Router();

router.get('/', getCrops);
router.post('/', createCrops);
router.post('/:id', updateCrops);
router.delete('/:id', deleteCrops);

module.exports = router;