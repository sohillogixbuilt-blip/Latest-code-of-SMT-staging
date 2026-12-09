const express = require('express');
const { getPtRemarksDataByCropId, getPtRemarksUiByCropId, getOrgSmtData, getPtRemarksDataByCropIdWithPagination, getOnlyDatesOfPtRemarksData } = require('../controllers/smt_pt_remarks.js');

const router = express.Router();

router.get('/:app_crop_id', getPtRemarksDataByCropId);
router.get('/only-dates/:app_crop_id', getOnlyDatesOfPtRemarksData);
router.get('/with-pagination/:app_crop_id', getPtRemarksDataByCropIdWithPagination);
router.get('/ui/:app_crop_id', getPtRemarksUiByCropId);
router.get('/org-smt-data/:org_id', getOrgSmtData);

module.exports = router;