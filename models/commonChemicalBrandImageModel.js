const mongoose = require('mongoose');

const commonChemicalBrandImageSchema = new mongoose.Schema({
    remedial_measure_name: { type: String, default: null },
    remedial_measure_uid: { type: String, default: null },
    remedial_measure_keywords: { type: String, default: '' },
    remedial_measure_localization: { type: Array, default: [] },
    remedial_measure_brand_details: { type: Array, default: [] }
}, {
    collection: 'tbl_common_chemical_brand_image',
    strict: false
});

const commonChemicalBrandImageModel = mongoose.model(
    'tbl_common_chemical_brand_image',
    commonChemicalBrandImageSchema,
    'tbl_common_chemical_brand_image'
);

module.exports = commonChemicalBrandImageModel;