const CategoryModel = require("../models/categoryModel.js");
const { smtRemedialMeasureModel, smtCropsModel, smtStressModel, smtProcessTransactionModel } = require("../models/index.js");
const { BASE_URL, getReadableDateTime } = require("./common.js");
const moment = require('moment-timezone');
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
                    "image_path_old": `${BASE_URL}/${crop_name.charAt(0).toUpperCase() + crop_name.slice(1)}/${brandImageName}`,
                    "image_path": `${BASE_URL}/Common_Brand_Chemical_Images/${brandImageName}`,
                    "common_image_path": `${BASE_URL}/Common_Brand_Chemical_Images/${brandImageName}`
                }

                brand.brand_image.push(brand_imageObj);
            });
        });

        res.status(200).json({ success: true, data: remedialMeasureData });

    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
    }
};

// Get Single Remedial Measure record 
const getSingleRemedialMeasure = async(req, res) => {
    const { id } = req.body;

    try {

        const remedialMeasureData = await smtRemedialMeasureModel.findById(id);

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

const storeUserSelectionRmBrandDetails = async(req, res) => {
    const { reference_id, process_count } = req.query;
    const selectionData = req.body;

    const currentTimeInKolkata = moment().tz('Asia/Kolkata').format('YYYY-MM-DD HH:mm:ss');
    const current_updated_date = new Date();
    const updated_at_readable = getReadableDateTime(current_updated_date);

    try {

        const updatedRecord = await smtProcessTransactionModel.findOneAndUpdate(
            { 
                reference_id: reference_id, 
                process_count: Number(process_count) // Ensure it's a number
            },
            { 
                $set: { 
                    selection: selectionData,
                    updated_at: currentTimeInKolkata,
                    updated_at_readable: updated_at_readable
                } 
            },
            { new: true } // Taaki update hone ke baad naya data return ho
        );

        if (!updatedRecord) {
            return res.status(404).json({ success: false, message: "Record not found" });
        }

        res.status(200).json({ success: true, data: updatedRecord });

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
    // console.log("Start of the function",identified_stress_number, app_crop_id, sowing_date, crop_id, primary_phenostage_id, secondary_phenostage_id, morphological_incidence_id, symptom_id, stress_id, language_type, app_type, reference_id);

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
            app_type,
            reference_id,
            identified_stress_number,
            app_crop_id,
            date: sowing_date,
            process_count: 4
        });

        // console.log('chkIsExistsProcessTransactionPrev : ', chkIsExistsProcessTransactionPrev);
        // console.log('app_type : ', app_type, 'reference_id : ', reference_id, 'identified_stress_number : ', identified_stress_number, 'app_crop_id : ', app_crop_id, 'sowing_date : ', sowing_date);

        // const chkIsExistsProcessTransactionPrev = await getPreviousProcessTransaction(identified_stress_number, app_crop_id, sowing_date, 4, app_type, reference_id);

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
            normal_match_object,
            {
                $lookup: {
                    from: 'tbl_categories',
                    localField: 'category_id',
                    foreignField: '_id',
                    as: 'category'
                }
            },
            {
                $unwind: {
                    path: '$category',
                    preserveNullAndEmptyArrays: true
                }
            },
            {
                $lookup: {
                    from: 'tbl_categories',
                    localField: 'subcategory_id',
                    foreignField: '_id',
                    as: 'subcategory'
                }
            },
            {
                $unwind: {
                    path: '$subcategory',
                    preserveNullAndEmptyArrays: true
                }
            },
            {
                $addFields: {
                    category_name: '$category.name',
                    subcategory_name: '$subcategory.name'
                }
            },
            {
                $project: {
                    category: 0,
                    subcategory: 0
                }
            }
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
                    "image_path_old": `${BASE_URL}/${crop_name.charAt(0).toUpperCase() + crop_name.slice(1)}/${brandImageName}`,
                    "image_path": `${BASE_URL}/Common_Brand_Chemical_Images/${brandImageName}`,
                    "common_image_path": `${BASE_URL}/Common_Brand_Chemical_Images/${brandImageName}`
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

const getMainApiRemedialMeasure_OLD_01102026 = async(req, res) => {
    const { identified_stress_number, app_crop_id, sowing_date, crop_id, primary_phenostage_id, secondary_phenostage_id, morphological_incidence_id, symptom_id, stress_id, language_type, app_type, reference_id } = req.body;
    // console.log("Start of the function",identified_stress_number, app_crop_id, sowing_date, crop_id, primary_phenostage_id, secondary_phenostage_id, morphological_incidence_id, symptom_id, stress_id, language_type, app_type, reference_id);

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
            app_type,
            reference_id,
            identified_stress_number,
            app_crop_id,
            date: sowing_date,
            process_count: 4
        });

        // console.log('chkIsExistsProcessTransactionPrev : ', chkIsExistsProcessTransactionPrev);
        // console.log('app_type : ', app_type, 'reference_id : ', reference_id, 'identified_stress_number : ', identified_stress_number, 'app_crop_id : ', app_crop_id, 'sowing_date : ', sowing_date);

        // const chkIsExistsProcessTransactionPrev = await getPreviousProcessTransaction(identified_stress_number, app_crop_id, sowing_date, 4, app_type, reference_id);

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
            normal_match_object,
            {
                $lookup: {
                    from: 'tbl_categories',
                    localField: 'category_id',
                    foreignField: '_id',
                    as: 'category'
                }
            },
            {
                $unwind: {
                    path: '$category',
                    preserveNullAndEmptyArrays: true
                }
            },
            {
                $lookup: {
                    from: 'tbl_categories',
                    localField: 'subcategory_id',
                    foreignField: '_id',
                    as: 'subcategory'
                }
            },
            {
                $unwind: {
                    path: '$subcategory',
                    preserveNullAndEmptyArrays: true
                }
            },
            {
                $addFields: {
                    category_name: '$category.name',
                    subcategory_name: '$subcategory.name'
                }
            },
            {
                $project: {
                    category: 0,
                    subcategory: 0
                }
            }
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

const updateCandSCRemedialMeasure = async (req, res) => {
    
    try {
        // Find the 'Curative' category
        const curativeCategory = await CategoryModel.findOne({ name: 'curative' });
        if (!curativeCategory) {
            throw new Error("'Curative' category not found");
        }
    
        // Find the 'Chemical' subcategory (child of Curative)
        const chemicalSubCategory = await CategoryModel.findOne({ name: 'chemical', parent_id: curativeCategory._id });
        if (!chemicalSubCategory) {
            throw new Error("'Chemical' subcategory not found under 'Curative'");
        }
    
        // Update all remedial measures
        const result = await smtRemedialMeasureModel.updateMany(
            {},
            {
                $set: {
                    category_id: curativeCategory._id,
                    subcategory_id: chemicalSubCategory._id
                }
            }
        );        

        res.json({success: true, data: 'Updated Successfuly'});
    } catch (error) {
        res.json({success: false, error_message: error.message});   
    }
};

// want to update the dosage_details_gm_per_liter and dosage_details_ml_per_liter fields so that:
// If min and/or max is not blank, they should be updated by appending the correct unit (gm/ltr or ml/ltr).
// If any value is blank (""), it should remain unchanged (not updated).
const updateDosage_OLD_17112026 = async (req, res) => {
    try {

        const result = await smtRemedialMeasureModel.find();
        let counter = 0;
        // for (let remedialMeasure of result) {
        //     let updatedFields = {};
        //     let documentId = remedialMeasure._id;

        //     // Check and update dosage_details_gm_per_liter
        //     if (remedialMeasure.dosage_details_gm_per_liter) {
        //         const { min, max } = remedialMeasure.dosage_details_gm_per_liter;

        //         updatedFields.dosage_details_gm_per_liter = {
        //             ...(min ? { min: `${min}gm/ltr` } : { min: "" }),
        //             ...(max ? { max: `${max}gm/ltr` } : { max: "" }),
        //         };
        //     }
            
        //     // Check and update dosage_details_ml_per_liter
        //     if (remedialMeasure.dosage_details_ml_per_liter) {
        //         const { min, max } = remedialMeasure.dosage_details_ml_per_liter;

        //         updatedFields.dosage_details_ml_per_liter = {
        //             ...(min ? { min: `${min}ml/ltr` } : { min: "" }),
        //             ...(max ? { max: `${max}ml/ltr` } : { max: "" }),
        //         };
        //     }

        //     // Perform update only if changes exist
        //     if (Object.keys(updatedFields).length > 0) {
        //         counter++;
        //         // await smtRemedialMeasureModel.updateOne(
        //         //     { _id: documentId },
        //         //     { $set: updatedFields }
        //         // );
        //         // res.json({ success: true, message: 'Dosage details updated successfully' });
        //     } else {
        //         // res.json({ success: true, message: 'No updates needed' });
        //     }
        // }
        res.json({ success: true, counter, message: 'No updates needed' });
    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
    }
};

// Helper to format dosage value: strips any existing unit and appends targetUnit (gm/acre, ml/acre, gm/ltr, ml/ltr)
const formatDosageValue = (val, targetUnit) => {
    if (!val && val !== 0) return "";
    const str = String(val).trim();
    if (!str) return "";
    const cleanNum = str.replace(/(?:gm|ml)\s*\/\s*(?:acre|ltr)/gi, '').trim();
    return cleanNum ? `${cleanNum}${targetUnit}` : "";
};
// Update dosage:
// - Perennial crops (crop_type = 'perennial' in tbl_smt_crops): gm/ltr and ml/ltr
// - Other crops (seasonal, annual, etc.): gm/acre and ml/acre
const updateDosage = async (req, res) => {
    try {
        const crop_id = req.body?.crop_id || req.query?.crop_id;
        const query = crop_id ? { crop_id } : { crop_id: { $eq: "6ad5b9e324a1aa2ef0ab6403" } };
        const result = await smtRemedialMeasureModel.find(query);
        let counter = 0;
        // Cache crop_id -> crop_type to avoid repeated DB queries across records
        const cropTypeCache = new Map();
        for (let remedialMeasure of result) {
            let updatedFields = {};
            let documentId = remedialMeasure._id;
            const rCropId = remedialMeasure.crop_id;
            let cropType = '';
            if (rCropId) {
                if (cropTypeCache.has(rCropId)) {
                    cropType = cropTypeCache.get(rCropId);
                } else {
                    const cropDoc = await smtCropsModel.findById(rCropId).lean();
                    cropType = (cropDoc && cropDoc.crop_type) ? String(cropDoc.crop_type).trim().toLowerCase() : '';
                    cropTypeCache.set(rCropId, cropType);
                }
            }
            // Perennial crops: gm/ltr and ml/ltr. All other crops (seasonal, etc.): gm/acre and ml/acre
            const isPerennial = cropType === 'perennial';
            const gmUnit = isPerennial ? 'gm/ltr' : 'gm/acre';
            const mlUnit = isPerennial ? 'ml/ltr' : 'ml/acre';
            // Check and update dosage_details_gm_per_liter
            if (remedialMeasure.dosage_details_gm_per_liter) {
                const { min, max } = remedialMeasure.dosage_details_gm_per_liter;
                updatedFields.dosage_details_gm_per_liter = {
                    min: formatDosageValue(min, gmUnit),
                    max: formatDosageValue(max, gmUnit)
                };
            }
            // Check and update dosage_details_ml_per_liter
            if (remedialMeasure.dosage_details_ml_per_liter) {
                const { min, max } = remedialMeasure.dosage_details_ml_per_liter;
                updatedFields.dosage_details_ml_per_liter = {
                    min: formatDosageValue(min, mlUnit),
                    max: formatDosageValue(max, mlUnit)
                };
            }
            // Perform update only if changes exist
            const gmChanged = updatedFields.dosage_details_gm_per_liter && (
                updatedFields.dosage_details_gm_per_liter.min !== (remedialMeasure.dosage_details_gm_per_liter?.min || '') ||
                updatedFields.dosage_details_gm_per_liter.max !== (remedialMeasure.dosage_details_gm_per_liter?.max || '')
            );
            const mlChanged = updatedFields.dosage_details_ml_per_liter && (
                updatedFields.dosage_details_ml_per_liter.min !== (remedialMeasure.dosage_details_ml_per_liter?.min || '') ||
                updatedFields.dosage_details_ml_per_liter.max !== (remedialMeasure.dosage_details_ml_per_liter?.max || '')
            );
            if (gmChanged || mlChanged) {
                counter++;
                await smtRemedialMeasureModel.updateOne(
                    { _id: documentId },
                    { $set: updatedFields }
                );
            }
        }
        res.json({ success: true, total_records: result.length, counter, message: 'Dosage details updated successfully' });
    } catch (error) {
        res.status(404).json({ success: false, error_message: error.message || error.error_message });
    }
};

const updateDosageWeb = async (req, res) => {
    try {
        const { crop_id } = req.body;
        if (!crop_id) {
            return res.status(400).json({
                success: false,
                message: "crop_id is required"
            });
        }
        console.log("Updating dosage for crop:", crop_id);
        const [cropDoc, records] = await Promise.all([
            smtCropsModel.findById(crop_id).select('crop_type').lean(),
            smtRemedialMeasureModel.find({ crop_id })
                .select('_id dosage_details_gm_per_liter dosage_details_ml_per_liter')
                .lean(),
        ]);
        const cropType = (cropDoc && cropDoc.crop_type) ? String(cropDoc.crop_type).trim().toLowerCase() : '';
        const isPerennial = cropType === 'perennial';
        const gmUnit = isPerennial ? 'gm/ltr' : 'gm/acre';
        const mlUnit = isPerennial ? 'ml/ltr' : 'ml/acre';
        if (!records.length) {
            return res.json({
                success: true,
                message: "No remedial measures found for this crop",
                updated_count: 0
            });
        }
        const bulkOps = [];
        for (const rm of records) {
            const updatedFields = {};
            // ✅ GM per liter
            if (rm.dosage_details_gm_per_liter) {
                const { min, max } = rm.dosage_details_gm_per_liter;
                updatedFields.dosage_details_gm_per_liter = {
                    min: formatDosageValue(min, gmUnit),
                    max: formatDosageValue(max, gmUnit)
                };
            }
            // ✅ ML per liter
            if (rm.dosage_details_ml_per_liter) {
                const { min, max } = rm.dosage_details_ml_per_liter;
                updatedFields.dosage_details_ml_per_liter = {
                    min: formatDosageValue(min, mlUnit),
                    max: formatDosageValue(max, mlUnit)
                };
            }
            // ✅ Update only if values actually changed
            const gmChanged = updatedFields.dosage_details_gm_per_liter && (
                updatedFields.dosage_details_gm_per_liter.min !== (rm.dosage_details_gm_per_liter?.min || '') ||
                updatedFields.dosage_details_gm_per_liter.max !== (rm.dosage_details_gm_per_liter?.max || '')
            );
            const mlChanged = updatedFields.dosage_details_ml_per_liter && (
                updatedFields.dosage_details_ml_per_liter.min !== (rm.dosage_details_ml_per_liter?.min || '') ||
                updatedFields.dosage_details_ml_per_liter.max !== (rm.dosage_details_ml_per_liter?.max || '')
            );
            if (gmChanged || mlChanged) {
                bulkOps.push({
                    updateOne: {
                        filter: { _id: rm._id },
                        update: { $set: updatedFields }
                    }
                });
            }
        }
        const BATCH_SIZE = 500;
        for (let i = 0; i < bulkOps.length; i += BATCH_SIZE) {
            await smtRemedialMeasureModel.bulkWrite(bulkOps.slice(i, i + BATCH_SIZE), { ordered: false });
        }
        const counter = bulkOps.length;
        return res.json({
            success: true,
            message: `Dosage updated successfully (${isPerennial ? 'perennial: gm/ltr, ml/ltr' : 'seasonal/other: gm/acre, ml/acre'})`,
            crop_type: cropType || 'unknown',
            updated_count: counter
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: "Something went wrong",
            error: error.message
        });
    }
};

const updateDosageWeb_OLD_09122026 = async (req, res) => {
    try {
        const { crop_id } = req.body;
        if (!crop_id) {
            return res.status(400).json({
                success: false,
                message: "crop_id is required"
            });
        }
        console.log("Updating dosage for crop:", crop_id);
        // Fetch crop_type from tbl_smt_crops
        // const cropDoc = await smtCropsModel.findById(crop_id).lean();
        const [cropDoc, records] = await Promise.all([
            smtCropsModel.findById(crop_id).select('crop_type').lean(),
            smtRemedialMeasureModel.find({ crop_id })
                .select('_id dosage_details_gm_per_liter dosage_details_ml_per_liter')
                .lean(),
        ]);
        const cropType = (cropDoc && cropDoc.crop_type) ? String(cropDoc.crop_type).trim().toLowerCase() : '';
        const isPerennial = cropType === 'perennial';
        const gmUnit = isPerennial ? 'gm/ltr' : 'gm/acre';
        const mlUnit = isPerennial ? 'ml/ltr' : 'ml/acre';
        // const records = await smtRemedialMeasureModel.find({ crop_id });
        if (!records.length) {
            return res.json({
                success: true,
                message: "No remedial measures found for this crop",
                updated_count: 0
            });
        }

        let counter = 0;
        
        for (let rm of records) {
            let updatedFields = {};
            let documentId = rm._id;
            // ✅ GM per liter
            if (rm.dosage_details_gm_per_liter) {
                const { min, max } = rm.dosage_details_gm_per_liter;
                updatedFields.dosage_details_gm_per_liter = {
                    min: formatDosageValue(min, gmUnit),
                    max: formatDosageValue(max, gmUnit)
                };
            }
            // ✅ ML per liter
            if (rm.dosage_details_ml_per_liter) {
                const { min, max } = rm.dosage_details_ml_per_liter;
                updatedFields.dosage_details_ml_per_liter = {
                    min: formatDosageValue(min, mlUnit),
                    max: formatDosageValue(max, mlUnit)
                };
            }
            // ✅ Update only if values actually changed
            const gmChanged = updatedFields.dosage_details_gm_per_liter && (
                updatedFields.dosage_details_gm_per_liter.min !== (rm.dosage_details_gm_per_liter?.min || '') ||
                updatedFields.dosage_details_gm_per_liter.max !== (rm.dosage_details_gm_per_liter?.max || '')
            );
            const mlChanged = updatedFields.dosage_details_ml_per_liter && (
                updatedFields.dosage_details_ml_per_liter.min !== (rm.dosage_details_ml_per_liter?.min || '') ||
                updatedFields.dosage_details_ml_per_liter.max !== (rm.dosage_details_ml_per_liter?.max || '')
            );
            if (gmChanged || mlChanged) {
                await smtRemedialMeasureModel.updateOne(
                    { _id: documentId },
                    { $set: updatedFields }
                );
                counter++;
            }
        }
        return res.json({
            success: true,
            message: `Dosage updated successfully (${isPerennial ? 'perennial: gm/ltr, ml/ltr' : 'seasonal/other: gm/acre, ml/acre'})`,
            crop_type: cropType || 'unknown',
            updated_count: counter
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: "Something went wrong",
            error: error.message
        });
    }
};

const fixLocalization = async (documentId) => {
    try {
        const doc = await smtRemedialMeasureModel.findById(documentId);
        // const doc = await smtPrimaryPhenostageModel.findById(documentId);
        // const doc = await smtMorphologicalIncidenceModel.findById(documentId);
        // const doc = await smtSymptomsModel.findById(documentId);
        // const doc = await smtStressModel.findById(documentId);

        // console.log('doc : ', doc);

        if (!doc) {
            console.log("Document not found");
            return;
        }

        // let localization = doc.remedial_measure_localization || [];
        // let localization = doc.phenostage_localization || [];
        // let localization = doc.morphological_incidence_localization || [];
        // let localization = doc.symptom_localization || [];
        // let localization = doc.symptom_description_localization || [];
        // let localization = doc.stress_localization || [];
        // let arr_localization = doc.remedial_measure_brand_details || [];

        // for (let i = 0; i < arr_localization.length; i++) {
        //     let localization = arr_localization[i].brand_localization || [];

        //     // 1️] Add "data" field if missing in any localization object
        //     localization = localization.map(item => {
        //         if (!item.hasOwnProperty("data")) {
        //             item.data = "";
        //         }
        //         return item;
        //     });

        //     // 2️ Check if Kannada exists
        //     const hasKannada = localization.some(item => item.language === "kannada");

        //     if (!hasKannada) {
        //         localization.push({
        //             code: "kn",
        //             language: "kannada",
        //             data: ""
        //         });
        //     }

        //     const hasTelugu = localization.some(item => item.language === "telugu");

        //     if (!hasTelugu) {
        //         localization.push({
        //             code: "tg",
        //             language: "telugu",
        //             data: ""
        //         });
        //     }

        //     const hasHindi = localization.some(item => item.language === "hindi");

        //     if (!hasHindi) {
        //         localization.push({
        //             code: "hi",
        //             language: "hindi",
        //             data: ""
        //         });
        //     }

        //     // Save back to DB
        //     // doc.remedial_measure_localization = localization;
        //     // doc.phenostage_localization = localization;
        //     // doc.morphological_incidence_localization = localization;
        //     // doc.symptom_localization = localization;
        //     // doc.symptom_description_localization = localization;
        //     doc.remedial_measure_brand_details = localization;
        //     await doc.save();
        // }

        // console.log('1] localization : ', localization);


        // // 1️] Add "data" field if missing in any localization object
        // localization = localization.map(item => {

        //     // console.log('item : ', item);

        //     if (!item.hasOwnProperty("data")) {
        //         item.data = "";
        //     }
        //     return item;
        // });
        // // console.log('=========================');

        // // 2️ Check if Kannada exists
        // const hasKannada = localization.some(item => item.language === "kannada");

        // if (!hasKannada) {
        //     localization.push({
        //         code: "kn",
        //         language: "kannada",
        //         data: ""
        //     });
        // }

        // const hasTelugu = localization.some(item => item.language === "telugu");

        // if (!hasTelugu) {
        //     localization.push({
        //         code: "tg",
        //         language: "telugu",
        //         data: ""
        //     });
        // }

        // const hasHindi = localization.some(item => item.language === "hindi");

        // if (!hasHindi) {
        //     localization.push({
        //         code: "hi",
        //         language: "hindi",
        //         data: ""
        //     });
        // }

        // console.log('localization : ', localization);


        // // Save back to DB
        // doc.remedial_measure_localization = localization;
        // doc.phenostage_localization = localization;
        // doc.morphological_incidence_localization = localization;
        // doc.symptom_localization = localization;
        // doc.symptom_description_localization = localization;
        // doc.stress_localization = localization;
        // doc.remedial_measure_localization = localization;   // <-- Missing line
        // doc.markModified("remedial_measure_localization");
        // await doc.save();

        let brandDetails = doc.remedial_measure_brand_details || [];

        for (let i = 0; i < brandDetails.length; i++) {
            let localization = brandDetails[i].brand_localization || [];

            // 1️⃣ Add missing "data" field
            localization = localization.map(item => ({
                ...item,
                data: item.data ?? ""   // adds data only if missing
            }));

            // Ensure Kannada exists
            if (!localization.some(item => item.language === "kannada")) {
                localization.push({
                    code: "kn",
                    language: "kannada",
                    data: ""
                });
            }

            // Ensure Telugu exists
            if (!localization.some(item => item.language === "telugu")) {
                localization.push({
                    code: "tg",
                    language: "telugu",
                    data: ""
                });
            }

            // Ensure Hindi exists
            if (!localization.some(item => item.language === "hindi")) {
                localization.push({
                    code: "hi",
                    language: "hindi",
                    data: ""
                });
            }

            // 🔥 Assign back to correct brand index
            brandDetails[i].brand_localization = localization;

        }

        // 🔥 Save updated brand details
        doc.remedial_measure_brand_details = brandDetails;
        doc.markModified("remedial_measure_brand_details");
        await doc.save();

        console.log("Localization updated successfully!");
    } catch (error) {
        console.error("Error updating localization:", error);
    }
}

const updateLocalization = async (req, res) => {
    try {

        // const result = await smtRemedialMeasureModel.find();
        // const result = await smtPrimaryPhenostageModel.find();
        // const result = await smtMorphologicalIncidenceModel.find();
        // const result = await smtSymptomsModel.find();
        // const result = await smtStressModel.find();

        const result = await smtRemedialMeasureModel.find({
            crop_id: { $in: ["66680d765cbd8d4b4c65e1ed","66680d765cbd8d4b4c65e1f2"] } // Example crop_id filter
        });

        for (let remedialMeasure of result) {
            let documentId = remedialMeasure._id;

            fixLocalization(documentId);
            // console.log('documentId : ', documentId);

        }


        res.json({ success: true, result, message: 'Localization updated successfully' });
    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
    }
};

const updateCandSCRemedialMeasureWeb = async (req, res) => {
    try {
        const { crop_id } = req.body;

        if (!crop_id) {
            return res.status(400).json({
                success: false,
                message: "crop_id is required"
            });
        }

        console.log("Updating RM category for crop:", crop_id);

        // Find category
        // const curativeCategory = await CategoryModel.findOne({ name: 'curative' });
        const curativeCategory = await CategoryModel.findOne({ name: { $regex: /^curative$/i } }).lean();

        if (!curativeCategory) {
            throw new Error("'Curative' category not found");
        }

        const chemicalSubCategory = await CategoryModel.findOne({
            name: { $regex: /^chemical$/i },
            parent_id: curativeCategory._id
        }).lean();

        if (!chemicalSubCategory) {
            throw new Error("'Chemical' subcategory not found under 'Curative'");
        }

        // ✅ ONLY UPDATE WHERE CHANGE IS NEEDED
        const result = await smtRemedialMeasureModel.updateMany(
            {
                crop_id: crop_id,
                $or: [
                    { category_id: null },
                    { category_id: { $exists: false } },
                    { subcategory_id: null },
                    { subcategory_id: { $exists: false } }
                ]
            },
            {
                $set: {
                    category_id: curativeCategory._id,
                    subcategory_id: chemicalSubCategory._id
                }
            }
        );

        return res.json({
            success: true,
            message: "Category updated successfully",
            modified_count: result.modifiedCount
        });

    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

module.exports = {
    getRemedialMeasure,
    getSingleRemedialMeasure,
    createRemedialMeasure,
    updateRemedialMeasure,
    storeUserSelectionRmBrandDetails,
    deleteRemedialMeasure,
    getMainApiRemedialMeasure,
    updateCandSCRemedialMeasure,
    updateDosage,
    updateDosageWeb,
    updateLocalization,
    updateCandSCRemedialMeasureWeb
};