const { smtMorphologicalIncidenceModel } = require("../models/index.js");

const getCommonMIData = async(crop_id, primary_phenostage_id, secondary_phenostage_id) => {

    let match = {
        'crop_id': { $eq: crop_id },
        'primary_phenostage_id': { $eq: primary_phenostage_id }
    };

    if (secondary_phenostage_id !== '') {
        match['secondary_phenostage_id'] = { $eq: secondary_phenostage_id };
    }

    let normal_match_object = {
        $match: match
    };

    try {

        const morphologicalIncidenceData = await smtMorphologicalIncidenceModel.aggregate([
            normal_match_object
        ]);

        return morphologicalIncidenceData;
    } catch (error) {
        return [{ success: false, error_message: error.message }];
    }
};

module.exports = {
    getCommonMIData
};