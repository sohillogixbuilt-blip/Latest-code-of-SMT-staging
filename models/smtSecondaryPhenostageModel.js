const mongoose = require('mongoose');

const smtSecondaryPhenostageSchema = mongoose.Schema({
    crop_id: { type: String, default: null },
    primary_phenostage_id: { type: String, default: null },
    start_day: { type: String, default: null },
    end_day: { type: String, default: null },
    phenostage: { type: String, default: null },
    phenostage_uid: { type: String, default: null },
    phenostage_keywords: { type: String, default: null },
    phenostage_localization: { type: Array, default: null }
});

const smtSecondaryPhenostageModel = mongoose.model('tbl_smt_secondary_phenostage', smtSecondaryPhenostageSchema);

module.exports = smtSecondaryPhenostageModel;