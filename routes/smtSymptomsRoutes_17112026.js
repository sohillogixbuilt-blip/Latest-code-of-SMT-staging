const express = require('express');
const { getSymptoms, createSymptoms, updateSymptoms, deleteSymptoms } = require('../controllers/smt_symptoms.js');

const router = express.Router();

router.post('/get-all', getSymptoms);
router.post('/', createSymptoms);
router.post('/:id', updateSymptoms);
router.delete('/:id', deleteSymptoms);

module.exports = router;