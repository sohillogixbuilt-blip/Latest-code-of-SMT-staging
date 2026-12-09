const { smtStressModel, smtCropsModel, smtSymptomsModel, smtProcessTransactionModel } = require("../models/index.js");
const { BASE_URL } = require("./common.js");
const { deleteFurtherProcessTransactions, getPreviousProcessTransaction, manageProcesstransaction } = require("./commonProcesstransaction.js");

// Get All 
const getStress = async(req, res) => {
    const { crop_id, primary_phenostage_id, secondary_phenostage_id, morphological_incidence_id, symptom_id } = req.body;

    let match = {
        'crop_id': { $eq: crop_id },
        'primary_phenostage_id': { $eq: primary_phenostage_id },
        'morphological_incidence_id': { $eq: morphological_incidence_id },
        'symptom_id': { $eq: symptom_id }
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

        const stressData = await smtStressModel.aggregate([
            normal_match_object
        ]);


        stressData.map((stress, i) => {

            let stressUid = stress.stress_uid;
            let stressImageName = stressUid.split('.').join('_') + '.jpg';

            let imageObj = {
                "image_name": stressImageName,
                "image_path": `${BASE_URL}/${crop_name.charAt(0).toUpperCase() + crop_name.slice(1)}/${stressImageName}`
            }

            stress.stress_image.push(imageObj);
        });

        res.status(200).json({ success: true, data: stressData });

    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
    }
};

// Create
const createStress = async(req, res) => {
    const {...stressBody } = req.body;

    try {

        const stressData = await smtStressModel.create({...stressBody });

        res.status(201).json({ success: true, data: stressData });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

// Update
const updateStress = async(req, res) => {
    const { id } = req.params;
    const {...stressBody } = req.body;

    try {

        const stressData = await smtStressModel.findByIdAndUpdate(id, {...stressBody }, { new: true });

        res.status(201).json({ success: true, data: stressData });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

// Delete
const deleteStress = async(req, res) => {
    const { id } = req.params;

    try {
        await smtStressModel.findByIdAndDelete(id);

        res.status(201).json({ success: true, data: 'Stress has been deleted successfully' });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

const getMainApiStress = async(req, res) => {
    const { identified_stress_number, app_crop_id, sowing_date, crop_id, primary_phenostage_id, secondary_phenostage_id, morphological_incidence_id, symptom_id, language_type, app_type, reference_id } = req.body;

    let match = {
        'crop_id': { $eq: crop_id },
        'primary_phenostage_id': { $eq: primary_phenostage_id },
        'morphological_incidence_id': { $eq: morphological_incidence_id },
        'symptom_id': { $eq: symptom_id }
    };

    if (secondary_phenostage_id !== '') {
        match['secondary_phenostage_id'] = { $eq: secondary_phenostage_id };
    }

    let normal_match_object = {
        $match: match
    };

    try {

        // let prev_process_transaction_data = await getPreviousProcessTransaction(identified_stress_number, app_crop_id, sowing_date, 4);

        // check for isExists Process Transaction Three
        const chkIsExistsProcessTransactionPrev = await smtProcessTransactionModel.find({
            identified_stress_number,
            app_crop_id,
            date: sowing_date,
            process_count: 3
        });

        if (chkIsExistsProcessTransactionPrev.length) {

            const getSelectedData = await smtSymptomsModel.find({ _id: { $eq: symptom_id } });

            // Update selection in Process Transaction One
            const updateSelectionOfProcessTransactionOne = await smtProcessTransactionModel.updateOne({
                _id: chkIsExistsProcessTransactionPrev[0]._id
            }, {
                selection: getSelectedData[0]
            });
        }

        // // check for isExists Process Transaction Four
        // const chkIsExistsProcessTransaction = await smtProcessTransactionModel.find({
        //     identified_stress_number,
        //     app_crop_id,
        //     date: sowing_date,
        //     process_count: 4
        // });

        // let process_four_transaction_id = 0;

        // if (!chkIsExistsProcessTransaction.length) {
        //     // Track the Transaction record for Process 1
        //     const track_process_four = await smtProcessTransactionModel.create({
        //         identified_stress_number,
        //         app_crop_id,
        //         date: sowing_date,
        //         process_count: 4,
        //         request_parameters: req.body
        //     });

        //     process_four_transaction_id = track_process_four._id;
        // } else {
        //     process_four_transaction_id = chkIsExistsProcessTransaction[0]._id;

        //     // Update Request Parameters
        //     const updateRequestParameters = await smtProcessTransactionModel.updateOne({
        //         _id: process_four_transaction_id
        //     }, {
        //         request_parameters: req.body,
        //         updated_at: new Date().toISOString()
        //     });

        //     const deleteFurtherProcessTransaction = await deleteFurtherProcessTransactions(identified_stress_number, app_crop_id, sowing_date, 4);
        // }

        const cropData = await smtCropsModel.findById(crop_id);
        const crop_name = cropData.crop.split(' ').join('+');

        const stressData = await smtStressModel.aggregate([
            normal_match_object
        ]);

        stressData.map((stress, i) => {

            // START : Localization
            if (language_type !== 'english' && stress.stress_localization.length !== 0) {
                const current_req_loc_language_name = stress.stress_localization.filter((val) => {
                    return val.language === language_type;
                })

                if (current_req_loc_language_name[0].data !== '') {
                    stress.stress_name = current_req_loc_language_name[0].data;
                }
            }
            // END : Localization

            let stressUid = stress.stress_uid;
            let stressImageName = stressUid.split('.').join('_') + '.jpg';

            let imageObj = {
                "image_name": stressImageName,
                "image_path": `${BASE_URL}/${crop_name.charAt(0).toUpperCase() + crop_name.slice(1)}/${stressImageName}`
            }

            stress.stress_image.push(imageObj);
        });

        let success_resp_process_transaction = '';

        if (!stressData.length) {
            success_resp_process_transaction = 'No data available for given request parameters';
        } else {
            success_resp_process_transaction = stressData;
        }

        const success_resp_object = {
            "success": true,
            "data": success_resp_process_transaction
        };

        // ============================================================================
        // START : Code added by Prathamesh on 13082024 for Process Transaction
        // ============================================================================
        let prev_process_transaction_data = await manageProcesstransaction(identified_stress_number, app_crop_id, sowing_date, 4, req.body, success_resp_object, app_type, reference_id);
        // ============================================================================
        // END : Code added by Prathamesh on 13082024 for Process Transaction
        // ============================================================================

        // // Update Process Transaction with response
        // const update_process_transaction = await smtProcessTransactionModel.updateOne({
        //     _id: process_four_transaction_id
        // }, {
        //     $set: {
        //         response_data: success_resp_object,
        //         updated_at: new Date().toISOString()
        //     }
        // });

        // let prev_process_transaction_data = await getPreviousProcessTransaction(app_crop_id, sowing_date, 3);

        res.status(200).json({ success: true, step_number: 4, data: stressData, prev_process_transaction_data: prev_process_transaction_data[0].data, reference_id: prev_process_transaction_data[0].reference_id });

    } catch (error) {
        res.status(404).json({ success: false, step_number: 4, error_message: error.error_message });
    }
};

module.exports = {
    getStress,
    createStress,
    updateStress,
    deleteStress,
    getMainApiStress
};