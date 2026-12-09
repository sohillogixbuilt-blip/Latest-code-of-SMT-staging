const express = require('express');
const { getSymptoms, createSymptoms, updateSymptoms, deleteSymptoms, getParentSymptoms } = require('../controllers/smt_symptoms.js');

const router = express.Router();

router.post('/get-all', getSymptoms);
router.get('/parent-symptoms', getParentSymptoms);
router.post('/parent-symptoms', getParentSymptoms);
router.post('/', createSymptoms);
router.post('/:id', updateSymptoms);
router.delete('/:id', deleteSymptoms);

module.exports = router;