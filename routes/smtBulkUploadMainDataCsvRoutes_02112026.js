const express = require('express');
const upload = require('../middleware/uploadCsv.js');
const { importCropDataCsv, importPhenostageWithDurationDataCsv, importMorphologicalIncidenceDataCsv, importSymptomsDataCsv, importExternalInfluencersDataCsv } = require('../controllers/smt_import_csv.js');

const router = express.Router();

router.post('/import-crop-data-csv', upload.single('file'), importCropDataCsv);
router.post('/import-phenostage-with-duration-data-csv', upload.single('file'), importPhenostageWithDurationDataCsv);
router.post('/import-morphological-incidence-data-csv', upload.single('file'), importMorphologicalIncidenceDataCsv);
router.post('/import-symptoms-data-csv', upload.single('file'), importSymptomsDataCsv);
router.post('/import-external-influencers-data-csv', upload.single('file'), importExternalInfluencersDataCsv);

module.exports = router;