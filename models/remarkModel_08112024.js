// import mongoose from "mongoose";
const mongoose = require('mongoose');

const remarkSchema = mongoose.Schema({
    identified_stress_number: { type: String, require: true },
    app_crop_id: { type: String, require: true },
    sowing_date: { type: String, require: true },
    crop_id: { type: String, require: true },
    remark_with_images: { type: Array },
    additional_remark: { type: Array },
    created_at: { type: Date, default: () => new Date() },
    updated_at: { type: Date, default: null }
});

const remarkModel = mongoose.model('tbl_remark', remarkSchema);

// export default remarkModel;
module.exports = remarkModel;