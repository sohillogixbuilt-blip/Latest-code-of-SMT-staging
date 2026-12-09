const express = require('express');
const { getRemedialMeasure, createRemedialMeasure, updateRemedialMeasure, deleteRemedialMeasure, updateCandSCRemedialMeasure,updateCandSCRemedialMeasureWeb, updateDosage,updateDosageWeb, updateLocalization } = require('../controllers/smt_remedial_measure.js');

const router = express.Router();

router.post('/update-dosage-web', updateDosageWeb);
router.post('/update-category-web', updateCandSCRemedialMeasureWeb);
router.post('/get-all', getRemedialMeasure);
router.post('/', createRemedialMeasure);
router.post('/:id', updateRemedialMeasure);
router.delete('/:id', deleteRemedialMeasure);

router.patch('/update-dosage', updateDosage);
router.patch('/update-localization', updateLocalization);
router.patch('/', updateCandSCRemedialMeasure);

module.exports = router;