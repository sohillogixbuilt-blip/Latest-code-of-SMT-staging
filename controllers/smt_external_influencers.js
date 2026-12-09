const { smtExternalInfluencersModel } = require("../models/index.js");

// Get All External Influencers
const getExternalInfluencers = async(req, res) => {
    const { crop_id, primary_phenostage_id, acz_id } = req.body;

    try {
        const hasAczId = acz_id !== undefined && acz_id !== null && acz_id !== '' && acz_id !== 'null' && acz_id !== 'undefined' && !Number.isNaN(Number(acz_id)) && Number(acz_id) >= 0;
        const parsedAczId = hasAczId ? Number(acz_id) : null;
        const baseFilter = { crop_id, primary_phenostage_id, is_deleted: { $ne: true } };

        let cropData;
        if (parsedAczId !== null) {
            cropData = await smtExternalInfluencersModel.find({ ...baseFilter, acz_id: parsedAczId });
            if (!cropData.length) {
                const hasAnyAczEi = await smtExternalInfluencersModel.exists({
                    crop_id,
                    is_deleted: { $ne: true },
                    acz_id: { $gt: 0 }
                });
                if (!hasAnyAczEi) {
                    cropData = await smtExternalInfluencersModel.find({
                        ...baseFilter,
                        $or: [{ acz_id: null }, { acz_id: 0 }]
                    });
                }
            }
        } else {
            cropData = await smtExternalInfluencersModel.find(baseFilter);
        }

        res.status(200).json({ success: true, data: cropData });

    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
    }
};

const getExternalInfluencers_OLD_09122026 = async(req, res) => {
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