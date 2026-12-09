const mongoose = require('mongoose');

const postSchema = mongoose.Schema({
    name: { type: String, required: true },
    created_at: { type: Date, default: new Date() }
});

const PostMessage = mongoose.model('PostMessage', postSchema);

module.exports = PostMessage;