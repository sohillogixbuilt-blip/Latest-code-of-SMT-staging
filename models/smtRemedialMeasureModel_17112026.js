const mongoose = require('mongoose');

const smtRemedialMeasureSchema = mongoose.Schema({
    crop_id: { type: String, default: null },
    primary_phenostage_id: { type: String, default: null },
    secondary_phenostage_id: { type: String, default: null },
    morphological_incidence_id: { type: String, default: null },
    symptom_id: { type: String, default: null },
    stress_id: { type: String, default: null },
    remedial_measure_name: { type: String, default: null },
    remedial_measure_uid: { type: String, default: null },
    remedial_measure_keywords: { type: String, default: null },
    remedial_measure_localization: { type: Array, default: null },
    remedial_measure_image: { type: Array, default: null },
    dosage_details_gm_per_liter: { type: JSON, default: null },
    dosage_details_ml_per_liter: { type: JSON, default: null },
    remedial_measure_brand_details: { type: Array, default: null },
    category_id: { type: mongoose.Schema.Types.ObjectId, ref: 'tbl_categories', default: null },
    subcategory_id: { type: mongoose.Schema.Types.ObjectId, ref: 'tbl_categories', default: null }
});

const smtRemedialMeasureModel = mongoose.model('tbl_smt_remedial_measure', smtRemedialMeasureSchema);

module.exports = smtRemedialMeasureModel;