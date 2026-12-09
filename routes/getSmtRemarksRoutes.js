const express = require('express');
const upload = require('../middleware/uploads3.js');
const { getSmtRemark, createSmtRemark, getAllSmtRemark, getRemarksByAppCropId, getSmtAppCropIdCount } = require('../controllers/smt_remarks.js');
// import express from 'express';
// import upload from '../middleware/uploads3.js';
// import { getSmtRemark, createSmtRemark } from '../controllers/smt_remarks.js';


const router = express.Router();

// Error handling middleware for Multer
const handleMulterError = (error, req, res, next) => {
    if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_UNEXPECTED_FILE') {
            return res.status(400).json({ 
                success: false, 
                error_message: `Unexpected field: ${error.field}. Allowed fields are: remark_with_images, general_remarks_audio_0 through general_remarks_audio_9` 
            });
        }
        return res.status(400).json({ 
            success: false, 
            error_message: `Upload error: ${error.message}` 
        });
    }
    next(error);
};

router.post('/', getSmtRemark);
router.post('/all', getAllSmtRemark);

// Create dynamic field configuration for multiple audio files
const createRemarkFields = [
    { name: 'remark_with_images', maxCount: 50 }
];

// Add multiple audio field names (0-9 should cover most cases)
for (let i = 0; i <= 9; i++) {
    createRemarkFields.push({ name: `general_remarks_audio_${i}`, maxCount: 1 });
}

// router.post('/create-remark', upload.fields([
//     { name: 'remark_with_images', maxCount: 50 },  // Adjust max count as needed
//     { name: 'general_remarks_audio_0', maxCount: 1 },
//     // Add more audio fields dynamically if needed
// ]), createSmtRemark);
router.post('/create-remark', upload.fields(createRemarkFields), handleMulterError, createSmtRemark);

// router.post('/create-remark', upload.array('file', 50), createSmtRemark);
router.get('/get-remarks-by-app-crop-id/:app_crop_id', getRemarksByAppCropId);
router.get('/get-smt-app-crop-id-count', getSmtAppCropIdCount);

// export default router;
module.exports = router;