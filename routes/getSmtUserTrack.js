const express = require('express');
const { getSmtUserTrack, getSmtProcessTransactionByCropId, getSmtAppCropIdCount } = require('../controllers/smt_user_track.js');

const router = express.Router();

// router.post('/', getStress);
router.post('/', getSmtUserTrack);
router.post('/get-smt-process-transaction-by-crop-id', getSmtProcessTransactionByCropId);
router.get('/get-smt-app-crop-id-count', getSmtAppCropIdCount);

module.exports = router;