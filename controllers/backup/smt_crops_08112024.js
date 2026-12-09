const { smtCropsModel } = require("../models/index.js");

// Get All Crops
const getCrops = async(req, res) => {
    try {

        const cropData = await smtCropsModel.find();

        res.status(200).json({ success: true, data: cropData });

    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
    }
};

// Create a new crop
const createCrops = async(req, res) => {
    const {...cropBody } = req.body;

    try {

        const cropData = await smtCropsModel.create({...cropBody });

        res.status(201).json({ success: true, data: cropData });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

// Update Crop
const updateCrops = async(req, res) => {
    const { id } = req.params;
    const {...cropBody } = req.body;

    try {

        const cropData = await smtCropsModel.findByIdAndUpdate(id, {...cropBody }, { new: true });

        res.status(201).json({ success: true, data: cropData });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

// Delete Crop
const deleteCrops = async(req, res) => {
    const { id } = req.params;

    try {
        await smtCropsModel.findByIdAndDelete(id);

        res.status(201).json({ success: true, data: 'Crop has been deleted successfully' });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

module.exports = {
    getCrops,
    createCrops,
    updateCrops,
    deleteCrops
};