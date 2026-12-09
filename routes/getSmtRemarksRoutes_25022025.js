const express = require('express');
const upload = require('../middleware/uploads3.js');
const { getSmtRemark, createSmtRemark, getAllSmtRemark, getRemarksByAppCropId, getSmtAppCropIdCount } = require('../controllers/smt_remarks.js');
// import express from 'express';
// import upload from '../middleware/uploads3.js';
// import { getSmtRemark, createSmtRemark } from '../controllers/smt_remarks.js';


const router = express.Router();

router.post('/', getSmtRemark);
router.post('/all', getAllSmtRemark);
router.post('/create-remark', upload.array('file', 50), createSmtRemark);
router.get('/get-remarks-by-app-crop-id/:app_crop_id', getRemarksByAppCropId);
router.get('/get-smt-app-crop-id-count', getSmtAppCropIdCount);

// export default router;
module.exports = router;