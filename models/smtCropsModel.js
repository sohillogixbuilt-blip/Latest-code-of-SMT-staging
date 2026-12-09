const mongoose = require('mongoose');

const smtCropsSchema = mongoose.Schema({
    crop_type: { type: String, default: null },
    crop_type_uid: { type: String, default: null },
    crop_type_keywords: { type: String, default: null },
    crop_type_localization: { type: Array, default: null },
    crop_category: { type: String, default: null },
    crop_category_uid: { type: String, default: null },
    crop_category_keywords: { type: String, default: null },
    crop_category_localization: { type: Array, default: null },
    crop_display_name: { type: String, default: null },
    crop: { type: String, default: null },
    crop_uid: { type: String, default: null },
    crop_keywords: { type: String, default: null },
    crop_localization: { type: Array, default: null },
    season: { type: String, default: null },
    season_uid: { type: String, default: null },
    season_keywords: { type: String, default: null },
    season_localization: { type: Array, default: null }
    // duration: { type: String, default: null },
    // duration_uid: { type: String, default: null },
    // duration_keywords: { type: String, default: null },
    // duration_localization: { type: Array, default: null },
    // variety: { type: String, default: null },
    // variety_uid: { type: String, default: null },
    // variety_keywords: { type: String, default: null },
    // variety_localization: { type: Array, default: null }
});

const smtCropsModel = mongoose.model('tbl_smt_crops', smtCropsSchema);

module.exports = smtCropsModel;