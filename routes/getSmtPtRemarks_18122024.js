const express = require('express');
const { getPtRemarksDataByCropId } = require('../controllers/smt_pt_remarks.js');

const router = express.Router();

router.get('/:app_crop_id', getPtRemarksDataByCropId);

module.exports = router;