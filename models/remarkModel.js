// import mongoose from "mongoose";
const mongoose = require('mongoose');

// const audioSchema = new mongoose.Schema({
//     type: { type: String, default: null },
//     url: { type: String, default: null }
// }, { _id: false });
const audioSchema = new mongoose.Schema({
    type: { type: String, required: true },
    url: { type: String, required: true }
}, { _id: false });

// const generalRemarksSchema = new mongoose.Schema({
//     text_value: { type: String, default: null },
//     audio: { type: audioSchema, default: null }
// }, { _id: false });
const generalRemarksSchema = new mongoose.Schema({
    text_value: { type: String, required: false, default: null },
    audio: { type: audioSchema, required: false, default: null }
}, { _id: false });


const remarkSchema = mongoose.Schema({
    reference_id: { type: String, default: null },
    app_type: { type: String, default: 'farmer' },
    identified_stress_number: { type: String, require: true },
    app_crop_id: { type: String, require: true },
    is_intercrop: { type: String, default: null },
    crop_name: { type: String, default: null },    
    sowing_date: { type: String, require: true },
    crop_id: { type: String, require: true },
    remark_with_images: { type: Array },
    general_remarks: { type: [generalRemarksSchema], default: [] }, // Add general_remarks field
    additional_remark: { type: Array },
    created_at_readable: { type: String, default: null },
    updated_at_readable: { type: String, default: null },
    created_at: { type: Date, default: null },
    updated_at: { type: Date, default: null }
});

const remarkModel = mongoose.model('tbl_remark', remarkSchema);

// export default remarkModel;
module.exports = remarkModel;