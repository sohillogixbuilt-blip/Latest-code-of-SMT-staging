const mongoose = require('mongoose');

const smtPrimaryPhenostageSchema = mongoose.Schema({
    crop_id: { type: String, default: null },
    parent_id: { type: String, default: null },
    phenostage: { type: String, default: null },
    phenostage_uid: { type: String, default: null },
    phenostage_keywords: { type: String, default: null },
    phenostage_localization: { type: Array, default: null },
    year: { type: Number },
    start_month: { type: Number },
    end_month: { type: Number },
    duration_in_months: { type: Number },
    loop: { type: Boolean },
    duration_data: { type: Array, default: null },
    season: { type: String, default: null },
    crop_acz_season_id: { type: Number, default: null },
    acz_id: { type: Number, default: null },
    ccn_id: { type: Number, default: null },
    is_deleted: { type: Boolean, default: false },
    sync_status: { type: String, default: 'SYNCED' },
    synced_at: { type: String, default: null }
});

const smtPrimaryPhenostageModel = mongoose.model('tbl_smt_primary_phenostage', smtPrimaryPhenostageSchema);

module.exports = smtPrimaryPhenostageModel;