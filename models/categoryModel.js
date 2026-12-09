const mongoose = require('mongoose');

const categorySchema = new mongoose.Schema({
    name: { type: String, required: true },
    description: { type: String, default: null },
    parent_id: { type: mongoose.Schema.Types.ObjectId, ref: 'tbl_categories', default: null },
    sort_order: { type: Number, required: true },
    status: { type: String, default: 'active' },
    created_by: { type: String, default: null },
    updated_by: { type: String, default: null }
}, {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
});

const CategoryModel = mongoose.model('tbl_categories', categorySchema);

module.exports = CategoryModel; 