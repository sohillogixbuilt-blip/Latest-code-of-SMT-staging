const mongoose = require('mongoose');

const smtStressSchema = mongoose.Schema({
    crop_id: { type: String, default: null },
    primary_phenostage_id: { type: String, default: null },
    secondary_phenostage_id: { type: String, default: null },
    morphological_incidence_id: { type: String, default: null },
    symptom_id: { type: String, default: null },
    stress_name: { type: String, default: null },
    stress_uid: { type: String, default: null },
    stress_keywords: { type: String, default: null },
    stress_localization: { type: Array, default: null },
    stress_image: { type: Array, default: null },
    stress_category: { type: String, default: null },    // stress category should be 'major' or 'minor'
    stress_type: { type: String, default: null },    // stress type should be 'sucking pests' or 'diseases' or 'virus'
    season: { type: String, default: null },
    duration: { type: String, default: null },
    crop_duration: { type: String, default: null },
    crop_acz_season_id: { type: Number, default: null },
    acz_id: { type: Number, default: null },
    ccn_id: { type: Number, default: null }
});

const smtStressModel = mongoose.model('tbl_smt_stress', smtStressSchema);

module.exports = smtStressModel;