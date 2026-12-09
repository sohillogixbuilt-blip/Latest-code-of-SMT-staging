const express = require('express');
const { getMorphologicalIncidence, createMorphologicalIncidence, updateMorphologicalIncidence, deleteMorphologicalIncidence } = require('../controllers/smt_morphological_incidence.js');

const router = express.Router();

router.post('/get-all', getMorphologicalIncidence);
router.post('/', createMorphologicalIncidence);
router.post('/:id', updateMorphologicalIncidence);
router.delete('/:id', deleteMorphologicalIncidence);

module.exports = router;