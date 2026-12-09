const express = require('express');
const { getAllCropIds, getSymptomsStressRmData } = require('../controllers/smt_reports.js');

const router = express.Router();

router.get('/smt/get-crop-ids', getAllCropIds);
router.get('/smt/get-symptom-stress-rm-data', getSymptomsStressRmData);

module.exports = router;