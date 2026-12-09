const { smtRemedialMeasureModel, smtCropsModel, smtStressModel, smtProcessTransactionModel } = require("../models/index.js");
const { BASE_URL } = require("./common.js");
const { getPreviousProcessTransaction, manageProcesstransaction } = require("./commonProcesstransaction.js");

// Get All
const getRemedialMeasure = async(req, res) => {
    const { crop_id, primary_phenostage_id, secondary_phenostage_id, morphological_incidence_id, symptom_id, stress_id } = req.body;

    let match = {
        'crop_id': { $eq: crop_id },
        'primary_phenostage_id': { $eq: primary_phenostage_id },
        'morphological_incidence_id': { $eq: morphological_incidence_id },
        'symptom_id': { $eq: symptom_id },
        'stress_id': { $eq: stress_id }
    };

    if (secondary_phenostage_id !== '') {
        match['secondary_phenostage_id'] = { $eq: secondary_phenostage_id };
    }

    let normal_match_object = {
        $match: match
    };

    try {

        const cropData = await smtCropsModel.findById(crop_id);
        const crop_name = cropData.crop.split(' ').join('+');

        const remedialMeasureData = await smtRemedialMeasureModel.aggregate([
            normal_match_object
        ]);

        remedialMeasureData.map((remedial_measure, i) => {

            let remedial_measureUid = remedial_measure.remedial_measure_uid;
            // let remedial_measureImageName = remedial_measureUid.replace('.', '_') + '.jpg';
            let remedial_measureImageName = remedial_measureUid.split('.').join('_') + '.jpg';

            let imageObj = {
                "image_name": remedial_measureImageName,
                "image_path": `${BASE_URL}/${crop_name.charAt(0).toUpperCase() + crop_name.slice(1)}/${remedial_measureImageName}`
            }

            remedial_measure.remedial_measure_image.push(imageObj);

            remedial_measure.remedial_measure_brand_details.map((brand, j) => {
                let brandUid = brand.brand_uid;
                let brandImageName = brandUid.split('.').join('_') + '.jpg';

                let brand_imageObj = {
                    "image_name": brandImageName,
                    "image_path": `${BASE_URL}/${crop_name.charAt(0).toUpperCase() + crop_name.slice(1)}/${brandImageName}`
                }

                brand.brand_image.push(brand_imageObj);
            });
        });

        res.status(200).json({ success: true, data: remedialMeasureData });

    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
    }
};

// Create
const createRemedialMeasure = async(req, res) => {
    const {...remedialMeasureBody } = req.body;

    try {

        const remedialMeasureData = await smtRemedialMeasureModel.create({...remedialMeasureBody });

        res.status(201).json({ success: true, data: remedialMeasureData });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

// Update
const updateRemedialMeasure = async(req, res) => {
    const { id } = req.params;
    const {...remedialMeasureBody } = req.body;

    try {

        const remedialMeasureData = await smtRemedialMeasureModel.findByIdAndUpdate(id, {...remedialMeasureBody }, { new: true });

        res.status(201).json({ success: true, data: remedialMeasureData });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

// Delete
const deleteRemedialMeasure = async(req, res) => {
    const { id } = req.params;

    try {
        await smtRemedialMeasureModel.findByIdAndDelete(id);

        res.status(201).json({ success: true, data: 'Remedial Measure has been deleted successfully' });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

const getMainApiRemedialMeasure = async(req, res) => {
    const { identified_stress_number, app_crop_id, sowing_date, crop_id, primary_phenostage_id, secondary_phenostage_id, morphological_incidence_id, symptom_id, stress_id, language_type, app_type, reference_id } = req.body;

    let brand_count = 0;

    let match = {
        'crop_id': { $eq: crop_id },
        'primary_phenostage_id': { $eq: primary_phenostage_id },
        'morphological_incidence_id': { $eq: morphological_incidence_id },
        'symptom_id': { $eq: symptom_id },
        'stress_id': { $eq: stress_id }
    };

    if (secondary_phenostage_id !== '') {
        match['secondary_phenostage_id'] = { $eq: secondary_phenostage_id };
    }

    let normal_match_object = {
        $match: match
    };

    try {

        // let prev_process_transaction_data = await getPreviousProcessTransaction(identified_stress_number, app_crop_id, sowing_date, 5);

        // check for isExists Process Transaction Four
        const chkIsExistsProcessTransactionPrev = await smtProcessTransactionModel.find({
            identified_stress_number,
            app_crop_id,
            date: sowing_date,
            process_count: 4
        });

        if (chkIsExistsProcessTransactionPrev.length) {

            const getSelectedData = await smtStressModel.find({ _id: { $eq: stress_id } });

            // Update selection in Process Transaction One
            const updateSelectionOfProcessTransactionOne = await smtProcessTransactionModel.updateOne({
                _id: chkIsExistsProcessTransactionPrev[0]._id
            }, {
                selection: getSelectedData[0]
            });
        }

        // // check for isExists Process Transaction Five
        // const chkIsExistsProcessTransaction = await smtProcessTransactionModel.find({
        //     identified_stress_number,
        //     app_crop_id,
        //     date: sowing_date,
        //     process_count: 5
        // });

        // let process_five_transaction_id = 0;

        // if (!chkIsExistsProcessTransaction.length) {
        //     // Track the Transaction record for Process 1
        //     const track_process_five = await smtProcessTransactionModel.create({
        //         identified_stress_number,
        //         app_crop_id,
        //         date: sowing_date,
        //         process_count: 5,
        //         request_parameters: req.body
        //     });

        //     process_five_transaction_id = track_process_five._id;
        // } else {
        //     process_five_transaction_id = chkIsExistsProcessTransaction[0]._id;

        //     // Update Request Parameters
        //     const updateRequestParameters = await smtProcessTransactionModel.updateOne({
        //         _id: process_five_transaction_id
        //     }, {
        //         request_parameters: req.body,
        //         updated_at: new Date().toISOString()
        //     });
        // }

        const cropData = await smtCropsModel.findById(crop_id);
        const crop_name = cropData.crop.split(' ').join('+');

        const remedialMeasureData = await smtRemedialMeasureModel.aggregate([
            normal_match_object
        ]);

        remedialMeasureData.map((remedial_measure, i) => {

            // START : Localization
            if (language_type !== 'english' && remedial_measure.remedial_measure_localization.length !== 0) {
                const current_req_loc_language_name = remedial_measure.remedial_measure_localization.filter((val) => {
                    return val.language === language_type;
                })

                if (current_req_loc_language_name[0].data !== '') {
                    remedial_measure.remedial_measure_name = current_req_loc_language_name[0].data;
                }

            }
            // END : Localization

            let remedial_measureUid = remedial_measure.remedial_measure_uid;
            let remedial_measureImageName = remedial_measureUid.split('.').join('_') + '.jpg';

            let imageObj = {
                "image_name": remedial_measureImageName,
                "image_path": `${BASE_URL}/${crop_name.charAt(0).toUpperCase() + crop_name.slice(1)}/${remedial_measureImageName}`
            }

            remedial_measure.remedial_measure_image.push(imageObj);

            brand_count += remedial_measure.remedial_measure_brand_details.length;

            remedial_measure.remedial_measure_brand_details.map((brand, j) => {

                // START : Localization
                if (language_type !== 'english' && brand.brand_localization.length !== 0) {
                    const current_req_loc_language_name = brand.brand_localization.filter((val) => {
                        return val.language === language_type;
                    })

                    if (current_req_loc_language_name[0].data !== '') {
                        brand.brand_name = current_req_loc_language_name[0].data;
                    }
                }
                // END : Localization

                let brandUid = brand.brand_uid;
                let brandImageName = brandUid.split('.').join('_') + '.jpg';

                let brand_imageObj = {
                    "image_name": brandImageName,
                    "image_path": `${BASE_URL}/${crop_name.charAt(0).toUpperCase() + crop_name.slice(1)}/${brandImageName}`
                }

                brand.brand_image.push(brand_imageObj);
            });
        });

        let success_resp_process_transaction = '';

        if (!remedialMeasureData.length) {
            success_resp_process_transaction = 'No data available for given request parameters';
        } else {
            success_resp_process_transaction = remedialMeasureData;
        }

        const success_resp_object = {
            "success": true,
            "data": success_resp_process_transaction
        };

        // ============================================================================
        // START : Code added by Prathamesh on 13082024 for Process Transaction
        // ============================================================================
        let prev_process_transaction_data = await manageProcesstransaction(identified_stress_number, app_crop_id, sowing_date, 5, req.body, success_resp_object, app_type, reference_id);
        // ============================================================================
        // END : Code added by Prathamesh on 13082024 for Process Transaction
        // ============================================================================

        // // Update Process Transaction with response
        // const update_process_transaction = await smtProcessTransactionModel.updateOne({
        //     _id: process_five_transaction_id
        // }, {
        //     $set: {
        //         response_data: success_resp_object,
        //         updated_at: new Date().toISOString()
        //     }
        // });

        // let prev_process_transaction_data = await getPreviousProcessTransaction(app_crop_id, sowing_date, 4);

        res.status(200).json({ success: true, step_number: 5, rm_count: remedialMeasureData.length, brand_count, data: remedialMeasureData, prev_process_transaction_data: prev_process_transaction_data[0].data, reference_id: prev_process_transaction_data[0].reference_id });

    } catch (error) {
        res.status(404).json({ success: false, step_number: 5, error_message: error.error_message });
    }
};

module.exports = {
    getRemedialMeasure,
    createRemedialMeasure,
    updateRemedialMeasure,
    deleteRemedialMeasure,
    getMainApiRemedialMeasure
};