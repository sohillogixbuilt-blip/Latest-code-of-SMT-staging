const mongoose = require('mongoose');

const smtMISchema = mongoose.Schema({
    crop_id: { type: String, default: null },
    primary_phenostage_id: { type: String, default: null },
    secondary_phenostage_id: { type: String, default: null },
    morphological_incidence: { type: String, default: null },
    morphological_incidence_uid: { type: String, default: null },
    morphological_incidence_keywords: { type: String, default: null },
    morphological_incidence_localization: { type: Array, default: null },
    morphological_incidence_images: { type: Array, default: null },
    season: { type: String, default: null },
    duration: { type: String, default: null },
    crop_duration: { type: String, default: null },
    crop_acz_season_id: { type: Number, default: null },
    acz_id: { type: Number, default: null },
    ccn_id: { type: Number, default: null }
});

const smtMIModel = mongoose.model('tbl_smt_morphological_incidence', smtMISchema);

module.exports = smtMIModel;