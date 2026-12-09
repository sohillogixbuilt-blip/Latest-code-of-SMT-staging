const { smtStressModel, smtCropsModel, smtSymptomsModel, smtProcessTransactionModel, smtPrimaryPhenostageModel } = require("../models/index.js");
const { BASE_URL, removeTrailingUnderscore, formatString } = require("./common.js");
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
            app_type,
            reference_id,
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

const getStressData = async(req, res) => {
    let { crop_name, phenophase_name } = req.query;
    
    let lc_crop_name = removeTrailingUnderscore(formatString(crop_name)).toLowerCase();
    
    try {
        const cropData = await smtCropsModel.findOne({ crop: { $regex: lc_crop_name, $options: 'i' } });
        const phenophaseData = await smtPrimaryPhenostageModel.findOne({ phenostage: { $regex: phenophase_name, $options: 'i' }, crop_id: { $eq: cropData._id } });

        const stressData = await smtStressModel.find({ 
            crop_id: { $eq: cropData._id }, 
            primary_phenostage_id: { $eq: phenophaseData._id },
            stress_category: 'major'
        }).select('stress_name stress_type');

        // const stressData = [
        //     {
        //         "stress_name": "jassids",
        //         "stress_type": "sucking pests",
        //         "_id": "672c71fcc7e4a81c9c3c0b97"
        //     },
        //     {
        //         "stress_name": "thrips",
        //         "stress_type": "sucking pests",
        //         "_id": "672c71fcc7e4a81c9c3c0b97"
        //     },
        //     {
        //         "stress_name": "aphids",
        //         "stress_type": "Diseases",
        //         "_id": "672c71fcc7e4a81c9c3c0b97"
        //     },
        //     {
        //         "stress_name": "tobacco caterpillar",
        //         "stress_type": "Virus",
        //         "_id": "672c71fcc7e4a81c9c3c0b97"
        //     },
        //     {
        //         "stress_name": "cotton mealybug",
        //         "stress_type": "Virus",
        //         "_id": "672c71fcc7e4a81c9c3c0b97"
        //     }
        // ];

        let response_data = [];

        // check for stressData is available or not
        if (stressData.length > 0) {
            // group by stress_type
            const groupedStressData = stressData.reduce((acc, curr) => {
                acc[curr.stress_type] = acc[curr.stress_type] || [];
                acc[curr.stress_type].push(curr.stress_name);
                return acc;
            }, {});

            // Convert groupedStressData to the required string format
            response_data = Object.entries(groupedStressData).map(
                ([stress_type, stress_names]) =>
                    `${stress_type.charAt(0).toUpperCase() + stress_type.slice(1)} - ${stress_names.join(', ')}`
            );
        }

        res.status(200).json({ success: true, data: response_data });
    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
    }
}

const updateAllStressToNull = async (req, res) => {
    
    // try {
    //     const result = await smtStressModel.updateMany({}, { $set: { stress_type: null, stress_category: null } });
    //     res.status(200).json({ success: true, modifiedCount: result.modifiedCount });
    // } catch (error) {
        //     res.status(500).json({ success: false, error_message: error.message });
        // }
    res.status(200).json({ success: true, modifiedCount: 0 });
};

const updateStressData = async (req, res) => {

    /*
        Functionality: This function is used to update the stress category and stress type for Crop Cotton Only
        Steps: 
        1 - I have the crop name i.e. cotton 
        2 - I have a JSON object with the stress category and stress type of respective phenophase and stress name
        3 - I have to update the stress category and stress type for the respective phenophase and stress name
        4 - So for this first U have to get the crop id from the crop name 
        5 - Then I have to get the phenophase id from the phenophase name
        6 - Then I have to get the stress id from the stress name and respective phenophase id and crop id
        7 - Then I have to update the stress category and stress type for the respective stress id
    */

    const crop_name = 'cotton'; 

    const cropPhenophaseStressData = {
        "phenophases": [
            {
                "stage": "germination",
                "stresses": [
                {
                    "stressType": "sucking pests",
                    "category": "minor",
                    "pests": ["thrips"]
                }
                ]
            },
            {
                "stage": "leaf development",
                "stresses": [
                {
                    "stressType": "sucking pests",
                    "category": "major",
                    "pests": ["jassids"]
                },
                {
                    "stressType": "sucking pests",
                    "category": "minor",
                    "pests": ["thrips", "aphids", "tobacco caterpillar", "cotton mealybug"]
                }
                ]
            },
            {
                "stage": "formation of side shoots",
                "stresses": [
                {
                    "stressType": "sucking pests",
                    "category": "major",
                    "pests": ["jassids"]
                },
                {
                    "stressType": "sucking pests",
                    "category": "minor",
                    "pests": ["thrips", "aphids", "tobacco caterpillar", "cotton mealybug"]
                }
                ]
            },
            {
                "stage": "main stem elongation",
                "stresses": [
                {
                    "stressType": "sucking pests",
                    "category": "major",
                    "pests": ["jassids"]
                },
                {
                    "stressType": "bollworms",
                    "category": "major",
                    "pests": ["pink bollworm"]
                },
                {
                    "stressType": "sucking pests",
                    "category": "minor",
                    "pests": ["thrips", "aphids", "tobacco caterpillar", "cotton mealybug", "spider mite"]
                },
                {
                    "stressType": "weevil",
                    "category": "minor",
                    "pests": ["stem weevil"]
                },
                {
                    "stressType": "bollworms",
                    "category": "minor",
                    "pests": ["american bollworm", "spotted bollworm"]
                }
                ]
            },
            {
                "stage": "inflorescence emergence",
                "stresses": [
                {
                    "stressType": "sucking pests",
                    "category": "major",
                    "pests": ["jassids"]
                },
                {
                    "stressType": "bollworms",
                    "category": "major",
                    "pests": ["pink bollworm"]
                },
                {
                    "stressType": "sucking pests",
                    "category": "minor",
                    "pests": ["thrips", "aphids", "tobacco caterpillar", "cotton mealybug", "spider mite"]
                },
                {
                    "stressType": "weevil",
                    "category": "minor",
                    "pests": ["stem weevil"]
                },
                {
                    "stressType": "bollworms",
                    "category": "minor",
                    "pests": ["american bollworm", "spotted bollworm"]
                }
                ]
            },
            {
                "stage": "flowering",
                "stresses": [
                {
                    "stressType": "sucking pests",
                    "category": "major",
                    "pests": ["jassids"]
                },
                {
                    "stressType": "bollworms",
                    "category": "major",
                    "pests": ["pink bollworm"]
                },
                {
                    "stressType": "sucking pests",
                    "category": "minor",
                    "pests": ["thrips", "aphids", "tobacco caterpillar", "cotton mealybug", "spider mite"]
                },
                {
                    "stressType": "weevil",
                    "category": "minor",
                    "pests": ["stem weevil"]
                },
                {
                    "stressType": "bollworms",
                    "category": "minor",
                    "pests": ["american bollworm", "spotted bollworm"]
                },
                {
                    "stressType": "bug",
                    "category": "minor",
                    "pests": ["red cotton bug"]
                }
                ]
            },
            {
                "stage": "fruit development",
                "stresses": [
                {
                    "stressType": "sucking pests",
                    "category": "major",
                    "pests": ["jassids"]
                },
                {
                    "stressType": "bollworms",
                    "category": "major",
                    "pests": ["pink bollworm"]
                },
                {
                    "stressType": "sucking pests",
                    "category": "minor",
                    "pests": ["thrips", "tobacco caterpillar", "cotton mealybug", "spider mite"]
                },
                {
                    "stressType": "weevil",
                    "category": "minor",
                    "pests": ["stem weevil"]
                },
                {
                    "stressType": "bollworms",
                    "category": "minor",
                    "pests": ["american bollworm", "spotted bollworm"]
                },
                {
                    "stressType": "bug",
                    "category": "minor",
                    "pests": ["red cotton bug", "dusky cotton bug"]
                }
                ]
            },
            {
                "stage": "maturity",
                "stresses": [
                {
                    "stressType": "sucking pests",
                    "category": "major",
                    "pests": ["jassids"]
                },
                {
                    "stressType": "bollworms",
                    "category": "major",
                    "pests": ["pink bollworm"]
                },
                {
                    "stressType": "sucking pests",
                    "category": "minor",
                    "pests": ["cotton mealybug"]
                },
                {
                    "stressType": "bollworms",
                    "category": "minor",
                    "pests": ["american bollworm", "spotted bollworm"]
                },
                {
                    "stressType": "bug",
                    "category": "minor",
                    "pests": ["red cotton bug"]
                }
                ]
            }
        ]
    }

    try {
        const cropData = await smtCropsModel.findOne({ crop: { $regex: crop_name, $options: 'i' } });

        if (!cropData) {
            return res.status(404).json({ success: false, message: 'Crop not found' });
        }

        let updatedCount = 0;

        for (const phenophase of cropPhenophaseStressData.phenophases) {
            const phenophaseData = await smtPrimaryPhenostageModel.findOne({ 
                phenostage: { $regex: phenophase.stage, $options: 'i' }, 
                crop_id: { $eq: cropData._id } 
            });

            if (!phenophaseData) {
                console.log(`Phenophase not found: ${phenophase.stage}`);
                continue;
            }

            for (const stress of phenophase.stresses) {
                // Iterate through each pest in the pests array
                for (const pestName of stress.pests) {
                    const stressData = await smtStressModel.findOne({ 
                        stress_name: { $regex: pestName, $options: 'i' }, 
                        primary_phenostage_id: { $eq: phenophaseData._id }, 
                        crop_id: { $eq: cropData._id } 
                    });

                    if (stressData) {
                        await smtStressModel.updateOne(
                            { _id: stressData._id }, 
                            { $set: { stress_type: stress.stressType, stress_category: stress.category } }
                        );
                        updatedCount++;
                        console.log(`Updated stress: ${pestName} for phenophase: ${phenophase.stage}`);
                    } else {
                        console.log(`Stress not found: ${pestName} for phenophase: ${phenophase.stage}`);
                    }
                }
            }
        }

        res.status(200).json({ 
            success: true, 
            message: 'Stress data updated successfully', 
            updatedCount: updatedCount 
        });
    } catch (error) {
        console.error('Error updating stress data:', error);
        res.status(500).json({ 
            success: false, 
            error_message: error.message 
        });
    }
}

module.exports = {
    getStress,
    createStress,
    updateStress,
    deleteStress,
    getMainApiStress,
    getStressData,
    updateAllStressToNull,
    updateStressData
};