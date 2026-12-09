const PostMessage = require('../models/postsModel.js');

const getPosts = async(req, res) => {
    try {
        const postMessage = await PostMessage.find();

        // console.log('postMessage : ' + postMessage);

        res.status(200).json({ success: true, data: postMessage });
    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
    }
};

const createPosts = async(req, res) => {

    const post = req.body;

    const newPost = new PostMessage(post);

    try {

        await newPost.save();

        res.status(200).json({ success: true, data: newPost });
    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

module.exports = {
    getPosts,
    createPosts
};