// import mongoose from "mongoose";
const mongoose = require('mongoose');

const remarkSchema = mongoose.Schema({
    reference_id: { type: String, default: null },
    app_type: { type: String, default: 'farmer' },
    identified_stress_number: { type: String, require: true },
    app_crop_id: { type: String, require: true },
    sowing_date: { type: String, require: true },
    crop_id: { type: String, require: true },
    remark_with_images: { type: Array },
    additional_remark: { type: Array },
    created_at_readable: { type: String, default: null },
    updated_at_readable: { type: String, default: null },
    created_at: { type: Date, default: null },
    updated_at: { type: Date, default: null }
});

const remarkModel = mongoose.model('tbl_remark', remarkSchema);

// export default remarkModel;
module.exports = remarkModel;