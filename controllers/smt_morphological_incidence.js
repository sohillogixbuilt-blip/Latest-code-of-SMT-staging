const { smtMorphologicalIncidenceModel } = require("../models/index.js");
const { getCommonMIData } = require("./commonGetMi.js");

// Get All
const getMorphologicalIncidence = async(req, res) => {
    const { crop_id, primary_phenostage_id, secondary_phenostage_id } = req.body;

    try {

        const morphologicalIncidenceData = await getCommonMIData(crop_id, primary_phenostage_id, secondary_phenostage_id);

        res.status(200).json({ success: true, data: morphologicalIncidenceData });

    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
    }
};

// Create
const createMorphologicalIncidence = async(req, res) => {
    const {...morphologicalIncidenceBody } = req.body;

    try {

        const morphologicalIncidenceData = await smtMorphologicalIncidenceModel.create({...morphologicalIncidenceBody });

        res.status(201).json({ success: true, data: morphologicalIncidenceData });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

// Update
const updateMorphologicalIncidence = async(req, res) => {
    const { id } = req.params;
    const {...morphologicalIncidenceBody } = req.body;

    try {

        const morphologicalIncidenceData = await smtMorphologicalIncidenceModel.findByIdAndUpdate(id, {...morphologicalIncidenceBody }, { new: true });

        res.status(201).json({ success: true, data: morphologicalIncidenceData });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

// Delete
const deleteMorphologicalIncidence = async(req, res) => {
    const { id } = req.params;

    try {
        await smtMorphologicalIncidenceModel.findByIdAndDelete(id);

        res.status(201).json({ success: true, data: 'Morphological Incidence has been deleted successfully' });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

module.exports = {
    getMorphologicalIncidence,
    createMorphologicalIncidence,
    updateMorphologicalIncidence,
    deleteMorphologicalIncidence
};