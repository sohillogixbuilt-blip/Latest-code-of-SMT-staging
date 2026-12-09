const mongoose = require('mongoose');

const smtSymptomsSchema = mongoose.Schema({
    crop_id: { type: String, default: null },
    primary_phenostage_id: { type: String, default: null },
    secondary_phenostage_id: { type: String, default: null },
    morphological_incidence_id: { type: String, default: null },
    parent_id: { type: String, default: null },
    symptom_type: { type: String, default: null },
    symptom_name: { type: String, default: null },
    symptom_uid: { type: String, default: null },
    symptom_keywords: { type: String, default: null },
    symptom_localization: { type: Array, default: null },
    symptom_description: { type: String, default: null },
    symptom_description_uid: { type: String, default: null },
    symptom_description_keywords: { type: String, default: null },
    symptom_description_localization: { type: Array, default: null },
    symptom_image: { type: Array, default: null },
    season: { type: String, default: null },
    duration: { type: String, default: null },
    crop_duration: { type: String, default: null },
    crop_acz_season_id: { type: Number, default: null },
    acz_id: { type: Number, default: null },
    ccn_id: { type: Number, default: null }
});

const smtSymptomsModel = mongoose.model('tbl_smt_symptoms', smtSymptomsSchema);

module.exports = smtSymptomsModel;