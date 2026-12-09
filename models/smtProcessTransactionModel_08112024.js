const mongoose = require('mongoose');

const smtProcessTransactionSchema = mongoose.Schema({
    identified_stress_number: { type: String, required: true },
    app_crop_id: { type: String, required: true },
    date: { type: String, required: true },
    process_count: { type: Number, required: true },
    request_parameters: { type: JSON, default: null },
    response_data: { type: JSON, default: null },
    selection: { type: JSON, default: null },
    created_at: { type: Date, default: new Date() },
    updated_at: { type: Date }
});

const smtProcessTransactionModel = mongoose.model('tbl_smt_process_transaction', smtProcessTransactionSchema);

module.exports = smtProcessTransactionModel;