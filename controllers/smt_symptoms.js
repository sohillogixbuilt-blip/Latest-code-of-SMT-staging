const { smtSymptomsModel, smtExternalInfluencersModel, smtCropsModel, smtProcessTransactionModel, smtMorphologicalIncidenceModel, smtStressModel } = require("../models/index.js");
const { BASE_URL } = require("./common.js");
const { deleteFurtherProcessTransactions, getPreviousProcessTransaction, manageProcesstransaction } = require("./commonProcesstransaction.js");

// Get All
const getSymptoms = async(req, res) => {
    const { crop_id, primary_phenostage_id, secondary_phenostage_id, morphological_incidence_id, parent_id = '' } = req.body;

    let match = {
        'crop_id': { $eq: crop_id },
        'primary_phenostage_id': { $eq: primary_phenostage_id },
        'morphological_incidence_id': { $eq: morphological_incidence_id },
        'parent_id': { $eq: parent_id }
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

        const symptomsData = await smtSymptomsModel.aggregate([
            normal_match_object
        ]);

        symptomsData.map((symptom, i) => {

            let symptomUid = symptom.symptom_uid;
            let symptomImageName = symptomUid.split('.').join('_') + '.jpg';

            let imageObj = {
                "image_name": symptomImageName,
                "image_path": `${BASE_URL}/${crop_name.charAt(0).toUpperCase() + crop_name.slice(1)}/${symptomImageName}`
            }

            symptom.symptom_image.push(imageObj);
        });

        res.status(200).json({ success: true, data: symptomsData });

    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
    }
};

// Create
const createSymptoms = async(req, res) => {
    const {...symptomsBody } = req.body;

    try {

        const symptomsData = await smtSymptomsModel.create({...symptomsBody });

        res.status(201).json({ success: true, data: symptomsData });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

// Update
const updateSymptoms = async(req, res) => {
    const { id } = req.params;
    const {...symptomsBody } = req.body;

    try {

        const symptomsData = await smtSymptomsModel.findByIdAndUpdate(id, {...symptomsBody }, { new: true });

        res.status(201).json({ success: true, data: symptomsData });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

// Delete
const deleteSymptoms = async(req, res) => {
    const { id } = req.params;

    try {
        await smtSymptomsModel.findByIdAndDelete(id);

        res.status(201).json({ success: true, data: 'Symptom has been deleted successfully' });

    } catch (error) {
        res.status(409).json({ success: false, error_message: error.error_message });
    }
};

// Get Sequential Symptoms [for 2nd API from Punit]
const getSequentialSymptoms = async(req, res) => {

    let { identified_stress_number, app_crop_id, sowing_date, crop_id, primary_phenostage_id, secondary_phenostage_id, morphological_incidence_id, parent_id = '', season, duration, language_type, app_type, reference_id } = req.body;

    let match = {
        'crop_id': { $eq: crop_id },
        'primary_phenostage_id': { $eq: primary_phenostage_id },
        'morphological_incidence_id': { $eq: morphological_incidence_id },
        'parent_id': { $eq: parent_id }
    };

    if (secondary_phenostage_id !== '') {
        match['secondary_phenostage_id'] = { $eq: secondary_phenostage_id };
    }

    let normal_match_object = {
        $match: match
    };

    try {

        // let prev_process_transaction_data = await getPreviousProcessTransaction(identified_stress_number, app_crop_id, sowing_date, 2);

        // check for isExists Process Transaction One
        const chkIsExistsProcessTransactionPrev = await getPreviousProcessTransaction(identified_stress_number, app_crop_id, sowing_date, 1, app_type, reference_id);

        if (chkIsExistsProcessTransactionPrev.length) {

            const getSelectedData = await smtMorphologicalIncidenceModel.find({ _id: { $eq: morphological_incidence_id } });

            // Update selection in Process Transaction One
            const updateSelectionOfProcessTransactionOne = await smtProcessTransactionModel.updateOne({
                _id: chkIsExistsProcessTransactionPrev[0]._id
            }, {
                selection: getSelectedData[0]
            });
        }

        // // check for isExists Process Transaction Two
        // const chkIsExistsProcessTransaction = await smtProcessTransactionModel.find({
        //     identified_stress_number,
        //     app_crop_id,
        //     date: sowing_date,
        //     process_count: 2
        // });

        // let process_two_transaction_id = 0;

        // if (!chkIsExistsProcessTransaction.length) {
        //     // Track the Transaction record for Process 1
        //     const track_process_two = await smtProcessTransactionModel.create({
        //         identified_stress_number,
        //         app_crop_id,
        //         date: sowing_date,
        //         process_count: 2,
        //         request_parameters: req.body
        //     });

        //     process_two_transaction_id = track_process_two._id;
        // } else {
        //     process_two_transaction_id = chkIsExistsProcessTransaction[0]._id;

        //     // Update Request Parameters
        //     const updateRequestParameters = await smtProcessTransactionModel.updateOne({
        //         _id: process_two_transaction_id
        //     }, {
        //         request_parameters: req.body,
        //         updated_at: new Date().toISOString()
        //     });

        //     const deleteFurtherProcessTransaction = await deleteFurtherProcessTransactions(identified_stress_number, app_crop_id, sowing_date, 2);
        // }

        const cropData = await smtCropsModel.findById(crop_id);
        const crop_name = cropData.crop.split(' ').join('+');

        const smt_crop_type = cropData.crop_type;

        if(smt_crop_type == 'perennial') {
            duration = 'short';
        }

        const symptomsData = await smtSymptomsModel.aggregate([
            normal_match_object
        ]);

        let getExternalInfluencersData = [];

        if(smt_crop_type != 'perennial') {
            if (secondary_phenostage_id !== '') {
                getExternalInfluencersData = await smtExternalInfluencersModel.find({
                    crop_id,
                    primary_phenostage_id: secondary_phenostage_id
                });
            } else {
                getExternalInfluencersData = await smtExternalInfluencersModel.find({
                    crop_id,
                    primary_phenostage_id
                });
            }
        }

        let resp_final_array = [];

        if (getExternalInfluencersData.length) {

            let temp_array = [];

            symptomsData.map((symptom, i) => {

                // START : Localization
                if (language_type !== 'english' && symptom.symptom_localization.length !== 0 && symptom.symptom_description_localization.length !== 0) {
                    const current_req_loc_language_name = symptom.symptom_localization.filter((val) => {
                        return val.language === language_type;
                    })
                    const current_req_loc_language_desc = symptom.symptom_description_localization.filter((val) => {
                        return val.language === language_type;
                    })

                    if (current_req_loc_language_name[0].data !== '') {
                        symptom.symptom_name = current_req_loc_language_name[0].data;
                    }

                    if (current_req_loc_language_desc[0].data !== '') {
                        symptom.symptom_description = current_req_loc_language_desc[0].data;
                    }

                }
                // END : Localization

                let symptomUid = symptom.symptom_uid;
                let symptomImageName = symptomUid.split('.').join('_') + '.jpg';
                // let symptom_id = new mongoose.Types.ObjectId(symptom._id);

                let imageObj = {
                    "image_name": symptomImageName,
                    "image_path": `${BASE_URL}/${crop_name.charAt(0).toUpperCase() + crop_name.slice(1)}/${symptomImageName}`
                }

                symptom.symptom_image.push(imageObj);

                getExternalInfluencersData[0].external_influencers_data.season.map((season_element, j) => {
                    if (season_element.season_name == season) {

                        season_element.season_pest_data.map((pest_element, k) => {
                            // console.log('1] ', pest_element.primary_symptom_id, ' === ', symptom._id);
                            if (pest_element.primary_symptom_id == symptom._id) {
                                temp_array.push(pest_element);
                                // console.log('Matched!!!');
                            }
                        });

                        season_element.season_disease_data.map((disease_element, k) => {
                            // console.log('2] ', disease_element.primary_symptom_id, ' === ', symptom._id);
                            if (disease_element.primary_symptom_id == symptom._id) {
                                temp_array.push(disease_element);
                                // console.log('Matched!!!');
                            }
                        });
                    }
                });

                getExternalInfluencersData[0].external_influencers_data.duration.map((duration_element, j) => {
                    if (duration_element.duration_name == duration) {

                        duration_element.duration_pest_data.map((pest_element, k) => {
                            // console.log('3] ', pest_element.primary_symptom_id, ' === ', symptom._id);
                            if (pest_element.primary_symptom_id == symptom._id) {
                                temp_array.push(pest_element);
                                // console.log('Matched!!!');
                            }
                        });

                        duration_element.duration_disease_data.map((disease_element, k) => {
                            // console.log('4] ', disease_element.primary_symptom_id, ' === ', symptom._id);
                            if (disease_element.primary_symptom_id == symptom._id) {
                                temp_array.push(disease_element);
                                // console.log('Matched!!!');
                            }
                        });
                    }
                });
            });

            // =================================================================================
            // OLD CODE
            // =================================================================================
            // // res.json({ temp_array });

            // const mapFromTempArray = new Map(
            //     temp_array.map(c => [c.primary_symptom_id && c.primary_symptom_name, c])
            // );

            // // res.json({ mapFromTempArray });

            // const uniqueTempArray = [...mapFromTempArray.values()];

            // let influencer_impact_array = uniqueTempArray.sort((firstItem, secondItem) => firstItem.influencer_impact - secondItem.influencer_impact);

            // let occurrence_possibility_array = influencer_impact_array.sort((firstItem, secondItem) => firstItem.occurrence_possibility - secondItem.occurrence_possibility);

            // let final_sorted_array = occurrence_possibility_array.reverse();
            // =================================================================================
            // OLD CODE
            // =================================================================================

            // =================================================================
            // Working Code
            // =================================================================
            let influencer_impact_array = temp_array.sort((firstItem, secondItem) => firstItem.influencer_impact - secondItem.influencer_impact);

            let occurrence_possibility_array = influencer_impact_array.sort((firstItem, secondItem) => firstItem.occurrence_possibility - secondItem.occurrence_possibility);

            let final_sorted_array1 = occurrence_possibility_array.reverse();

            const final_sorted_array = final_sorted_array1.filter((obj, index) => {
                return index === final_sorted_array1.findIndex(o => obj.primary_symptom_name === o.primary_symptom_name);
            });
            // =================================================================
            // Working Code
            // =================================================================

            // res.json({ final_sorted_array });

            final_sorted_array.map((item, i) => {
                symptomsData.map((symptom, j) => {
                    // console.log('5] ', item.primary_symptom_id, ' == ', symptom._id);
                    if (item.primary_symptom_id == symptom._id) {
                        resp_final_array.push(symptom);
                        // console.log('Matched!!!');
                    }
                });
            });

        } else {

            symptomsData.map((symptom, i) => {

                // START : Localization
                if (language_type !== 'english' && symptom.symptom_localization.length !== 0 && symptom.symptom_description_localization.length !== 0) {
                    const current_req_loc_language_name = symptom.symptom_localization.filter((val) => {
                        return val.language === language_type;
                    })
                    const current_req_loc_language_desc = symptom.symptom_description_localization.filter((val) => {
                        return val.language === language_type;
                    })

                    if (current_req_loc_language_name[0].data !== '') {
                        symptom.symptom_name = current_req_loc_language_name[0].data;
                    }

                    if (current_req_loc_language_desc[0].data !== '') {
                        symptom.symptom_description = current_req_loc_language_desc[0].data;
                    }

                }
                // END : Localization

                let symptomUid = symptom.symptom_uid;
                let symptomImageName = symptomUid.split('.').join('_') + '.jpg';

                let imageObj = {
                    "image_name": symptomImageName,
                    "image_path": `${BASE_URL}/${crop_name.charAt(0).toUpperCase() + crop_name.slice(1)}/${symptomImageName}`
                }

                symptom.symptom_image.push(imageObj);
            });

            resp_final_array = symptomsData;
        }

        let success_resp_process_transaction = '';
        if (!resp_final_array.length) {
            success_resp_process_transaction = 'No data available for given request parameters';
        } else {
            success_resp_process_transaction = resp_final_array;
        }
        const success_resp_object = {
            "success": true,
            "data": success_resp_process_transaction
        };

        // ============================================================================
        // START : Code added by Prathamesh on 13082024 for Process Transaction
        // ============================================================================
        let prev_process_transaction_data = await manageProcesstransaction(identified_stress_number, app_crop_id, sowing_date, 2, req.body, success_resp_object, app_type, reference_id);
        // ============================================================================
        // END : Code added by Prathamesh on 13082024 for Process Transaction
        // ============================================================================

        // // Update Process Transaction with response
        // const update_process_transaction = await smtProcessTransactionModel.updateOne({
        //     _id: process_two_transaction_id
        // }, {
        //     $set: {
        //         response_data: success_resp_object,
        //         updated_at: new Date().toISOString()
        //     }
        // });

        // const prev_process_transaction_data = await getPreviousProcessTransaction(app_crop_id, sowing_date, 1);

        res.status(200).json({ success: true, step_number: 2, data: resp_final_array, prev_process_transaction_data: prev_process_transaction_data[0].data, reference_id: prev_process_transaction_data[0].reference_id });

    } catch (error) {
        res.status(404).json({ success: false, step_number: 2, error_message: error.error_message });
    }
};

// Get Sequential Symptoms [for 2nd API from Punit]
const getSequentialSymptoms_11062024 = async(req, res) => {

    const { identified_stress_number, app_crop_id, sowing_date, crop_id, primary_phenostage_id, secondary_phenostage_id, morphological_incidence_id, parent_id = '', season, duration } = req.body;

    let match = {
        'crop_id': { $eq: crop_id },
        'primary_phenostage_id': { $eq: primary_phenostage_id },
        'morphological_incidence_id': { $eq: morphological_incidence_id },
        'parent_id': { $eq: parent_id }
    };

    if (secondary_phenostage_id !== '') {
        match['secondary_phenostage_id'] = { $eq: secondary_phenostage_id };
    }

    let normal_match_object = {
        $match: match
    };

    try {

        let prev_process_transaction_data = await getPreviousProcessTransaction(identified_stress_number, app_crop_id, sowing_date, 2);

        // check for isExists Process Transaction One
        const chkIsExistsProcessTransactionPrev = await getPreviousProcessTransaction(identified_stress_number, app_crop_id, sowing_date, 1);
        // const chkIsExistsProcessTransactionPrev = await smtProcessTransactionModel.find({
        //     app_crop_id,
        //     date: sowing_date,
        //     process_count: 1
        // });

        if (chkIsExistsProcessTransactionPrev.length) {

            const getSelectedData = await smtMorphologicalIncidenceModel.find({ _id: { $eq: morphological_incidence_id } });

            // Update selection in Process Transaction One
            const updateSelectionOfProcessTransactionOne = await smtProcessTransactionModel.updateOne({
                _id: chkIsExistsProcessTransactionPrev[0]._id
            }, {
                selection: getSelectedData[0]
            });
        }

        // check for isExists Process Transaction Two
        const chkIsExistsProcessTransaction = await smtProcessTransactionModel.find({
            identified_stress_number,
            app_crop_id,
            date: sowing_date,
            process_count: 2
        });

        let process_two_transaction_id = 0;

        if (!chkIsExistsProcessTransaction.length) {
            // Track the Transaction record for Process 1
            const track_process_two = await smtProcessTransactionModel.create({
                identified_stress_number,
                app_crop_id,
                date: sowing_date,
                process_count: 2,
                request_parameters: req.body
            });

            process_two_transaction_id = track_process_two._id;
        } else {
            process_two_transaction_id = chkIsExistsProcessTransaction[0]._id;

            // Update Request Parameters
            const updateRequestParameters = await smtProcessTransactionModel.updateOne({
                _id: process_two_transaction_id
            }, {
                request_parameters: req.body,
                updated_at: new Date().toISOString()
            });

            const deleteFurtherProcessTransaction = await deleteFurtherProcessTransactions(identified_stress_number, app_crop_id, sowing_date, 2);
        }

        const cropData = await smtCropsModel.findById(crop_id);
        const crop_name = cropData.crop.split(' ').join('+');

        const symptomsData = await smtSymptomsModel.aggregate([
            normal_match_object
        ]);

        const getExternalInfluencersData = await smtExternalInfluencersModel.find({
            crop_id,
            primary_phenostage_id
        });

        let resp_final_array = [];

        if (getExternalInfluencersData.length) {

            let temp_array = [];

            symptomsData.map((symptom, i) => {

                let symptomUid = symptom.symptom_uid;
                let symptomImageName = symptomUid.split('.').join('_') + '.jpg';
                // let symptom_id = new mongoose.Types.ObjectId(symptom._id);

                let imageObj = {
                    "image_name": symptomImageName,
                    "image_path": `${BASE_URL}/${crop_name.charAt(0).toUpperCase() + crop_name.slice(1)}/${symptomImageName}`
                }

                symptom.symptom_image.push(imageObj);

                getExternalInfluencersData[0].external_influencers_data.season.map((season_element, j) => {
                    if (season_element.season_name == season) {

                        season_element.season_pest_data.map((pest_element, k) => {
                            // console.log('1] ', pest_element.primary_symptom_id, ' === ', symptom._id);
                            if (pest_element.primary_symptom_id == symptom._id) {
                                temp_array.push(pest_element);
                                // console.log('Matched!!!');
                            }
                        });

                        season_element.season_disease_data.map((disease_element, k) => {
                            // console.log('2] ', disease_element.primary_symptom_id, ' === ', symptom._id);
                            if (disease_element.primary_symptom_id == symptom._id) {
                                temp_array.push(disease_element);
                                // console.log('Matched!!!');
                            }
                        });
                    }
                });

                getExternalInfluencersData[0].external_influencers_data.duration.map((duration_element, j) => {
                    if (duration_element.duration_name == duration) {

                        duration_element.duration_pest_data.map((pest_element, k) => {
                            // console.log('3] ', pest_element.primary_symptom_id, ' === ', symptom._id);
                            if (pest_element.primary_symptom_id == symptom._id) {
                                temp_array.push(pest_element);
                                // console.log('Matched!!!');
                            }
                        });

                        duration_element.duration_disease_data.map((disease_element, k) => {
                            // console.log('4] ', disease_element.primary_symptom_id, ' === ', symptom._id);
                            if (disease_element.primary_symptom_id == symptom._id) {
                                temp_array.push(disease_element);
                                // console.log('Matched!!!');
                            }
                        });
                    }
                });
            });

            // res.json({ temp_array });

            const mapFromTempArray = new Map(
                temp_array.map(c => [c.primary_symptom_id && c.primary_symptom_name, c])
            );

            const uniqueTempArray = [...mapFromTempArray.values()];

            let influencer_impact_array = uniqueTempArray.sort((firstItem, secondItem) => firstItem.influencer_impact - secondItem.influencer_impact);

            let occurrence_possibility_array = influencer_impact_array.sort((firstItem, secondItem) => firstItem.occurrence_possibility - secondItem.occurrence_possibility);

            let final_sorted_array = occurrence_possibility_array.reverse();

            // res.json({ final_sorted_array });

            final_sorted_array.map((item, i) => {
                symptomsData.map((symptom, j) => {
                    // console.log('5] ', item.primary_symptom_id, ' == ', symptom._id);
                    if (item.primary_symptom_id == symptom._id) {
                        resp_final_array.push(symptom);
                        // console.log('Matched!!!');
                    }
                });
            });

        } else {

            symptomsData.map((symptom, i) => {

                let symptomUid = symptom.symptom_uid;
                let symptomImageName = symptomUid.split('.').join('_') + '.jpg';

                let imageObj = {
                    "image_name": symptomImageName,
                    "image_path": `${BASE_URL}/${crop_name.charAt(0).toUpperCase() + crop_name.slice(1)}/${symptomImageName}`
                }

                symptom.symptom_image.push(imageObj);
            });

            resp_final_array = symptomsData;
        }

        let success_resp_process_transaction = '';
        if (!resp_final_array.length) {
            success_resp_process_transaction = 'No data available for given request parameters';
        } else {
            success_resp_process_transaction = resp_final_array;
        }
        const success_resp_object = {
            "success": true,
            "data": success_resp_process_transaction
        };

        // Update Process Transaction with response
        const update_process_transaction = await smtProcessTransactionModel.updateOne({
            _id: process_two_transaction_id
        }, {
            $set: {
                response_data: success_resp_object,
                updated_at: new Date().toISOString()
            }
        });

        // const prev_process_transaction_data = await getPreviousProcessTransaction(app_crop_id, sowing_date, 1);

        res.status(200).json({ success: true, step_number: 2, data: resp_final_array, prev_process_transaction_data });

    } catch (error) {
        res.status(404).json({ success: false, step_number: 2, error_message: error.error_message });
    }
};

const getFurtherSymptoms = async(req, res) => {
    const { identified_stress_number, app_crop_id, sowing_date, crop_id, primary_phenostage_id, secondary_phenostage_id, morphological_incidence_id, parent_id = '', language_type, app_type, reference_id } = req.body;

    let match = {
        'crop_id': { $eq: crop_id },
        'primary_phenostage_id': { $eq: primary_phenostage_id },
        'morphological_incidence_id': { $eq: morphological_incidence_id },
        'parent_id': { $eq: parent_id }
    };

    if (secondary_phenostage_id !== '') {
        match['secondary_phenostage_id'] = { $eq: secondary_phenostage_id };
    }

    let normal_match_object = {
        $match: match
    };

    try {

        // let prev_process_transaction_data = await getPreviousProcessTransaction(identified_stress_number, app_crop_id, sowing_date, 3);

        // check for isExists Process Transaction Two
        const chkIsExistsProcessTransactionPrev = await smtProcessTransactionModel.find({
            app_type,
            reference_id,
            identified_stress_number,
            app_crop_id,
            date: sowing_date,
            process_count: 2
        });

        if (chkIsExistsProcessTransactionPrev.length) {

            const getSelectedData = await smtSymptomsModel.find({ _id: { $eq: parent_id } });

            // Update selection in Process Transaction One
            const updateSelectionOfProcessTransactionOne = await smtProcessTransactionModel.updateOne({
                _id: chkIsExistsProcessTransactionPrev[0]._id
            }, {
                selection: getSelectedData[0]
            });
        }

        // // check for isExists Process Transaction Three
        // const chkIsExistsProcessTransaction = await smtProcessTransactionModel.find({
        //     identified_stress_number,
        //     app_crop_id,
        //     date: sowing_date,
        //     process_count: 3
        // });

        // let process_three_transaction_id = 0;

        // if (!chkIsExistsProcessTransaction.length) {
        //     // Track the Transaction record for Process 1
        //     const track_process_three = await smtProcessTransactionModel.create({
        //         identified_stress_number,
        //         app_crop_id,
        //         date: sowing_date,
        //         process_count: 3,
        //         request_parameters: req.body
        //     });

        //     process_three_transaction_id = track_process_three._id;
        // } else {
        //     process_three_transaction_id = chkIsExistsProcessTransaction[0]._id;

        //     // Update Request Parameters
        //     const updateRequestParameters = await smtProcessTransactionModel.updateOne({
        //         _id: process_three_transaction_id
        //     }, {
        //         request_parameters: req.body,
        //         updated_at: new Date().toISOString()
        //     });

        //     const deleteFurtherProcessTransaction = await deleteFurtherProcessTransactions(identified_stress_number, app_crop_id, sowing_date, 3);
        // }

        const cropData = await smtCropsModel.findById(crop_id);
        const crop_name = cropData.crop.split(' ').join('+');

        const symptomsData = await smtSymptomsModel.aggregate([
            normal_match_object
        ]);

        symptomsData.map((symptom, i) => {

            // START : Localization
            if (language_type !== 'english' && symptom.symptom_localization.length !== 0 && symptom.symptom_description_localization.length !== 0) {
                const current_req_loc_language_name = symptom.symptom_localization.filter((val) => {
                    return val.language === language_type;
                })
                const current_req_loc_language_desc = symptom.symptom_description_localization.filter((val) => {
                    return val.language === language_type;
                })

                if (current_req_loc_language_name[0].data !== '') {
                    symptom.symptom_name = current_req_loc_language_name[0].data;
                }

                if (current_req_loc_language_desc[0].data !== '') {
                    symptom.symptom_description = current_req_loc_language_desc[0].data;
                }

            }
            // END : Localization

            let symptomUid = symptom.symptom_uid;
            let symptomImageName = symptomUid.split('.').join('_') + '.jpg';

            let imageObj = {
                "image_name": symptomImageName,
                "image_path": `${BASE_URL}/${crop_name.charAt(0).toUpperCase() + crop_name.slice(1)}/${symptomImageName}`
            }

            symptom.symptom_image.push(imageObj);
        });

        let success_resp_process_transaction = '';

        if (!symptomsData.length) {
            success_resp_process_transaction = 'No data available for given request parameters. So redirect to the API 4 with same symptom-id';
        } else {
            success_resp_process_transaction = symptomsData;
        }

        const success_resp_object = {
            "success": true,
            "data": success_resp_process_transaction
        };

        // ============================================================================
        // START : Code added by Prathamesh on 13082024 for Process Transaction
        // ============================================================================
        let prev_process_transaction_data = await manageProcesstransaction(identified_stress_number, app_crop_id, sowing_date, 3, req.body, success_resp_object, app_type, reference_id);
        // ============================================================================
        // END : Code added by Prathamesh on 13082024 for Process Transaction
        // ============================================================================

        // // Update Process Transaction with response
        // const update_process_transaction = await smtProcessTransactionModel.updateOne({
        //     _id: process_three_transaction_id
        // }, {
        //     $set: {
        //         response_data: success_resp_object,
        //         updated_at: new Date().toISOString()
        //     }
        // });

        if (!symptomsData.length) {

            let symptom_id = parent_id;

            let match1 = {
                'crop_id': { $eq: crop_id },
                'primary_phenostage_id': { $eq: primary_phenostage_id },
                'morphological_incidence_id': { $eq: morphological_incidence_id },
                'symptom_id': { $eq: symptom_id }
            };

            if (secondary_phenostage_id !== '') {
                match1['secondary_phenostage_id'] = { $eq: secondary_phenostage_id };
            }

            let normal_match_object1 = {
                $match: match1
            };

            // let prev_process_transaction_data = await getPreviousProcessTransaction(identified_stress_number, app_crop_id, sowing_date, 4);

            // check for isExists Process Transaction Three
            const chkIsExistsProcessTransactionPrev1 = await smtProcessTransactionModel.find({
                app_type,
                reference_id,
                identified_stress_number,
                app_crop_id,
                date: sowing_date,
                process_count: 3
            });

            if (chkIsExistsProcessTransactionPrev1.length) {

                const getSelectedData1 = await smtSymptomsModel.find({ _id: { $eq: symptom_id } });

                // Update selection in Process Transaction
                const updateSelectionOfProcessTransaction1 = await smtProcessTransactionModel.updateOne({
                    _id: chkIsExistsProcessTransactionPrev1[0]._id
                }, {
                    selection: getSelectedData1[0]
                });
            }

            // // check for isExists Process Transaction Four
            // const chkIsExistsProcessTransaction1 = await smtProcessTransactionModel.find({
            //     identified_stress_number,
            //     app_crop_id,
            //     date: sowing_date,
            //     process_count: 4
            // });

            // let process_four_transaction_id = 0;

            // if (!chkIsExistsProcessTransaction1.length) {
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
            //     process_four_transaction_id = chkIsExistsProcessTransaction1[0]._id;

            //     // Update Request Parameters
            //     const updateRequestParameters1 = await smtProcessTransactionModel.updateOne({
            //         _id: process_four_transaction_id
            //     }, {
            //         request_parameters: req.body,
            //         updated_at: new Date().toISOString()
            //     });

            //     const deleteFurtherProcessTransaction1 = await deleteFurtherProcessTransactions(identified_stress_number, app_crop_id, sowing_date, 4);
            // }

            const cropData1 = await smtCropsModel.findById(crop_id);
            const crop_name1 = cropData1.crop.split(' ').join('+');

            const stressData = await smtStressModel.aggregate([
                normal_match_object1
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
                    "image_path": `${BASE_URL}/${crop_name1.charAt(0).toUpperCase() + crop_name1.slice(1)}/${stressImageName}`
                }

                stress.stress_image.push(imageObj);
            });

            let success_resp_process_transaction1 = '';

            if (!stressData.length) {
                success_resp_process_transaction1 = 'No data available for given request parameters';
            } else {
                success_resp_process_transaction1 = stressData;
            }

            const success_resp_object = {
                "success": true,
                "data": success_resp_process_transaction1
            };

            // ============================================================================
            // START : Code added by Prathamesh on 13082024 for Process Transaction
            // ============================================================================
            let prev_process_transaction_data = await manageProcesstransaction(identified_stress_number, app_crop_id, sowing_date, 4, req.body, success_resp_object, app_type, reference_id);
            // ============================================================================
            // END : Code added by Prathamesh on 13082024 for Process Transaction
            // ============================================================================

            // // Update Process Transaction with response
            // const update_process_transaction1 = await smtProcessTransactionModel.updateOne({
            //     _id: process_four_transaction_id
            // }, {
            //     $set: {
            //         response_data: success_resp_object,
            //         updated_at: new Date().toISOString()
            //     }
            // });

            // let prev_process_transaction_data = await getPreviousProcessTransaction(app_crop_id, sowing_date, 2);

            res.status(200).json({ success: true, step_number: 4, data: stressData, prev_process_transaction_data: prev_process_transaction_data[0].data, reference_id: prev_process_transaction_data[0].reference_id });

        }

        // let prev_process_transaction_data = await getPreviousProcessTransaction(app_crop_id, sowing_date, 2);

        res.status(200).json({ success: true, step_number: 3, data: symptomsData, prev_process_transaction_data: prev_process_transaction_data[0].data, reference_id: prev_process_transaction_data[0].reference_id });

    } catch (error) {
        res.status(404).json({ success: false, step_number: 3, error_message: error.error_message });
    }
};

// Get Parent Symptoms (where parent_id is "" or null)
const getParentSymptoms = async (req, res) => {
    try {
        const crop_id = req.query.crop_id || req.body.crop_id;
        const morphological_incidence_id = req.query.morphological_incidence_id || req.body.morphological_incidence_id;
        const primary_phenostage_id = req.query.primary_phenostage_id || req.body.primary_phenostage_id;

        let match = {
            $or: [
                { parent_id: "" },
                { parent_id: null },
                { parent_id: { $exists: false } }
            ]
        };

        if (crop_id) {
            match.crop_id = crop_id;
        }
        if (morphological_incidence_id) {
            match.morphological_incidence_id = morphological_incidence_id;
        }
        if (primary_phenostage_id) {
            match.primary_phenostage_id = primary_phenostage_id;
        }

        const data = await smtSymptomsModel.find(match)
            .select("_id symptom_name symptom_uid crop_id primary_phenostage_id morphological_incidence_id parent_id")
            .sort({ symptom_name: 1 });

        return res.status(200).json({ success: true, data });
    } catch (error) {
        return res.status(500).json({ success: false, error_message: error.message });
    }
};

module.exports = {
    getSymptoms,
    createSymptoms,
    updateSymptoms,
    deleteSymptoms,
    getSequentialSymptoms,
    getFurtherSymptoms,
    getParentSymptoms
};