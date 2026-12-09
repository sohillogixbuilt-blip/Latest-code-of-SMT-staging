const { smtSecondaryPhenostageModel } = require("../models/index.js");

// Get All
const getSecondaryPhenostage = async(req, res) => {
    const { crop_id, primary_phenostage_id } = req.body;

    try {

        const secondaryPhenostageData = await smtSecondaryPhenostageModel.find({ crop_id: { $eq: crop_id }, primary_phenostage_id: { $eq: primary_phenostage_id } });

        res.status(200).json({ success: true, data: secondaryPhenostageData });

    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
    }
};

// Create 
const createSecondaryPhenostage = async(req, res) => {
    const {...secondaryPhenostageBody } = req.body;

    try {

        const secondaryPhenostageData = await smtSecondaryPhenostageModel.create({...secondaryPhenostageBody });

        res.status(201).json({ success: true, data: secondaryPhenostageData });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

// Update
const updateSecondaryPhenostage = async(req, res) => {
    const { id } = req.params;
    const {...secondaryPhenostageBody } = req.body;

    try {

        const secondaryPhenostageData = await smtSecondaryPhenostageModel.findByIdAndUpdate(id, {...secondaryPhenostageBody }, { new: true });

        res.status(201).json({ success: true, data: secondaryPhenostageData });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

// Delete
const deleteSecondaryPhenostage = async(req, res) => {
    const { id } = req.params;

    try {
        await smtSecondaryPhenostageModel.findByIdAndDelete(id);

        res.status(201).json({ success: true, data: 'Secondary Phenostage has been deleted successfully' });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

module.exports = {
    getSecondaryPhenostage,
    createSecondaryPhenostage,
    updateSecondaryPhenostage,
    deleteSecondaryPhenostage
};