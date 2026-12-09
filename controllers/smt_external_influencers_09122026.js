const { smtExternalInfluencersModel } = require("../models/index.js");

// Get All External Influencers
const getExternalInfluencers = async(req, res) => {
    const { crop_id, primary_phenostage_id } = req.body;

    try {

        const cropData = await smtExternalInfluencersModel.find({ crop_id, primary_phenostage_id });

        res.status(200).json({ success: true, data: cropData });

    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
    }
};

// Create a new External Influencers
const createExternalInfluencers = async(req, res) => {
    const {...cropBody } = req.body;

    try {

        const cropData = await smtExternalInfluencersModel.create({...cropBody });

        res.status(201).json({ success: true, data: cropData });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

// Update External Influencers
const updateExternalInfluencers = async(req, res) => {
    const { id } = req.params;
    const {...cropBody } = req.body;

    try {

        const cropData = await smtExternalInfluencersModel.findByIdAndUpdate(id, {...cropBody }, { new: true });

        res.status(201).json({ success: true, data: cropData });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

// Delete External Influencers
const deleteExternalInfluencers = async(req, res) => {
    const { id } = req.params;

    try {
        await smtExternalInfluencersModel.findByIdAndDelete(id);

        res.status(201).json({ success: true, data: 'Crop has been deleted successfully' });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

module.exports = {
    getExternalInfluencers,
    createExternalInfluencers,
    updateExternalInfluencers,
    deleteExternalInfluencers
};