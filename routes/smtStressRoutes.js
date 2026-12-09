const express = require('express');
const { getStress, createStress, updateStress, deleteStress, getStressData, updateAllStressToNull, updateStressData } = require('../controllers/smt_stress.js');

const router = express.Router();

router.get('/get-stress-data', getStressData); // this api has called from the 'agribridge-server' [code added by Prathamesh on 20062025]
router.post('/get-all', getStress);
router.post('/update-all-null', updateAllStressToNull);
router.post('/', createStress);
router.post('/:id', updateStress);
router.patch('/update-stress-data', updateStressData);
router.delete('/:id', deleteStress);

module.exports = router;