const { smtPrimaryPhenostageModel, smtCropsModel } = require("../models/index.js");
const { removeTrailingUnderscore, formatString } = require("./common.js");

// Get All
const getPrimaryPhenostage = async(req, res) => {
    const { crop_id } = req.body;

    try {

        const primaryPhenostageData = await smtPrimaryPhenostageModel.find({ crop_id, is_deleted: { $ne: true } });

        res.status(200).json({ success: true, data: primaryPhenostageData });

    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
    }
};

// Create
const createPrimaryPhenostage = async(req, res) => {
    const {...primaryPhenostageBody } = req.body;

    try {

        const primaryPhenostageData = await smtPrimaryPhenostageModel.create({...primaryPhenostageBody });

        res.status(201).json({ success: true, data: primaryPhenostageData });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

// Update
const updatePrimaryPhenostage = async(req, res) => {
    const { id } = req.params;
    const {...primaryPhenostageBody } = req.body;

    try {

        const primaryPhenostageData = await smtPrimaryPhenostageModel.findByIdAndUpdate(id, {...primaryPhenostageBody }, { new: true });

        res.status(201).json({ success: true, data: primaryPhenostageData });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

// Delete
const deletePrimaryPhenostage = async(req, res) => {
    const { id } = req.params;

    try {
        await smtPrimaryPhenostageModel.findByIdAndDelete(id);

        res.status(201).json({ success: true, data: 'Primary Phenostage has been deleted successfully' });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

const getCropWisePrimaryPhenostage = async(req, res) => {
    const { crop_name } = req.params;

    const crop = removeTrailingUnderscore(formatString(crop_name)).toLowerCase();

    try {

        const cropData = await smtCropsModel.find({
            crop 
        });

        const crop_id = cropData[0]['_id'];

        const getCropWisePhenophaseData = await smtPrimaryPhenostageModel.find({
            crop_id
        }).sort({ phenostage_uid : 1 });
        
        res.status(201).json({ success: true, data: getCropWisePhenophaseData });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

module.exports = {
    getPrimaryPhenostage,
    createPrimaryPhenostage,
    updatePrimaryPhenostage,
    deletePrimaryPhenostage,
    getCropWisePrimaryPhenostage
};