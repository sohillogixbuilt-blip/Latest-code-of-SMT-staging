const mongoose = require('mongoose');

const smtPrimaryPhenostageSchema = mongoose.Schema({
    crop_id: { type: String, default: null },
    parent_id: { type: String, default: null },
    phenostage: { type: String, default: null },
    phenostage_uid: { type: String, default: null },
    phenostage_keywords: { type: String, default: null },
    phenostage_localization: { type: Array, default: null },
    duration_data: { type: Array, default: null }
});

const smtPrimaryPhenostageModel = mongoose.model('tbl_smt_primary_phenostage', smtPrimaryPhenostageSchema);

module.exports = smtPrimaryPhenostageModel;