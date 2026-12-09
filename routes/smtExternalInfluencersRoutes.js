const express = require('express');
const { getExternalInfluencers, createExternalInfluencers, updateExternalInfluencers, deleteExternalInfluencers } = require('../controllers/smt_external_influencers.js');

const router = express.Router();

router.post('/get-all', getExternalInfluencers);
router.post('/', createExternalInfluencers);
router.post('/:id', updateExternalInfluencers);
router.delete('/:id', deleteExternalInfluencers);

module.exports = router;