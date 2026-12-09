const { smtCropsModel, smtPrimaryPhenostageModel, smtMorphologicalIncidenceModel, smtProcessTransactionModel } = require("../models/index.js");
const { BASE_URL } = require("./common.js");
const { deleteFurtherProcessTransactions, getPreviousProcessTransaction } = require("./commonProcesstransaction.js");

// Get Images from its uid
const getImages = async(queryData) => {
    try {

        for (let i = 0; i < queryData.length; i++) {
            queryData[i]['morphological_incidence_images'] = [];

            let uid = queryData[i]['morphological_incidence_uid'];
            let image_name = uid.replace('.', '_') + '.jpg';

            let imageObj = {
                "image_name": image_name,
                "image_path": ""
            }

            queryData[i]['morphological_incidence_images'].push(imageObj);
        }

        return queryData;

    } catch (error) {
        return [{ success: false, error_message: error.message }];
    }
};

const getActualPrimaryPhenostageData = async(queryData, duration_value, day_value) => {

    let actualPrimaryPhenostage = [];

    try {

        for (let i = 0; i < queryData.length; i++) {
            let primary_phenostage_id = queryData[i]._id;

            const chkForSecondaryPhenostage = await smtPrimaryPhenostageModel.find({ parent_id: primary_phenostage_id });

            if (chkForSecondaryPhenostage.length) {
                for (let j = 0; j < chkForSecondaryPhenostage.length; j++) {

                    for (let k = 0; k < chkForSecondaryPhenostage[j].duration_data.length; k++) {
                        let durationData = chkForSecondaryPhenostage[j].duration_data[k];

                        if (durationData.duration == duration_value) {
                            let start_day = parseInt(durationData.start);
                            let end_day = parseInt(durationData.end);

                            if (start_day <= parseInt(day_value) && parseInt(day_value) <= end_day) {
                                // console.log('i : ', i, 'j : ', j, 'k : ', k);
                                actualPrimaryPhenostage.push(chkForSecondaryPhenostage[j]);
                            }
                        }
                    }
                }
            } else {

                for (let j = 0; j < queryData[i].duration_data.length; j++) {
                    let durationData = queryData[i].duration_data[j];

                    if (durationData.duration == duration_value) {
                        let start_day = parseInt(durationData.start);
                        let end_day = parseInt(durationData.end);

                        if (start_day <= parseInt(day_value) && parseInt(day_value) <= end_day) {
                            actualPrimaryPhenostage.push(queryData[i]);
                        }
                    }
                }
            }
        }

        const unique = actualPrimaryPhenostage.filter((obj, index) => {
            return index === actualPrimaryPhenostage.findIndex(o => obj.phenostage_uid == o.phenostage_uid);
        });

        // console.log('unique : ', unique);

        // return actualPrimaryPhenostage;
        return unique;
    } catch (error) {
        return [{ success: false, error_message: error.message }];
    }
};

// First API Call from Punit sir
const getMIData = async(req, res) => {
    let { identified_stress_number, app_crop_id, crop_type, crop_category, crop, season, duration, variety, day, sowing_date, language_type } = req.body;

    let match = {
        'crop': { $eq: crop.toLowerCase() },
        // 'season': { $eq: season },
        // 'duration': { $eq: duration },
        // 'crop_type': { $eq: crop_type },
        // 'crop_category': { $eq: crop_category },
    };

    if (!duration) {
        duration = 'short';
    } else {
        duration = duration.toLowerCase();
    }

    if (variety !== '') {
        match['variety'] = { $eq: variety };
    }

    if (crop_type) {
        match['crop_type'] = { $eq: crop_type };
    }

    if (crop_category) {
        match['crop_category'] = { $eq: crop_category };
    }

    if (season) {
        match['season'] = { $eq: season };
    }

    let normal_match_object = {
        $match: match
    };

    try {

        let prev_process_transaction_data = await getPreviousProcessTransaction(identified_stress_number, app_crop_id, sowing_date, 1);

        // check for isExists Process Transaction
        const chkIsExistsProcessTransaction = await smtProcessTransactionModel.find({
            identified_stress_number,
            app_crop_id,
            date: sowing_date,
            process_count: 1
        });

        let process_one_transaction_id = 0;

        if (!chkIsExistsProcessTransaction.length) {
            // Track the Transaction record for Process 1
            const track_process_one = await smtProcessTransactionModel.create({
                identified_stress_number,
                app_crop_id,
                date: sowing_date,
                process_count: 1,
                request_parameters: req.body
            });

            process_one_transaction_id = track_process_one._id;
        } else {
            process_one_transaction_id = chkIsExistsProcessTransaction[0]._id;

            // Update Request Parameters
            const updateRequestParameters = await smtProcessTransactionModel.updateOne({
                _id: process_one_transaction_id
            }, {
                request_parameters: req.body,
                updated_at: new Date().toISOString()
            });

            const deleteFurtherProcessTransaction = await deleteFurtherProcessTransactions(identified_stress_number, app_crop_id, sowing_date, 1);
        }

        const cropData = await smtCropsModel.aggregate([
            normal_match_object
        ]);

        if (cropData.length) {
            const smt_crop_id = cropData[0]._id;
            const smt_crop_name = cropData[0].crop;

            // find primary phenostage
            let getPrimaryPhenostageData = await smtPrimaryPhenostageModel.find({ crop_id: { $eq: smt_crop_id } });

            getPrimaryPhenostageData = await getActualPrimaryPhenostageData(getPrimaryPhenostageData, duration.toLowerCase(), day);

            let morphologycal_incedence_data = [];

            for (let i = 0; i < getPrimaryPhenostageData.length; i++) {

                let primary_phenostage_id = '';
                let secondary_phenostage_id = '';

                if (getPrimaryPhenostageData[i].parent_id) {
                    primary_phenostage_id = getPrimaryPhenostageData[i].parent_id;
                    secondary_phenostage_id = getPrimaryPhenostageData[i]._id;
                } else {
                    primary_phenostage_id = getPrimaryPhenostageData[i]._id;
                    secondary_phenostage_id = '';
                }

                // Get Morphological Incedence of respective Crop and Phenostage
                // let get_morphologycal_incedence_data = await getCommonMIData(smt_crop_id, primary_phenostage_id, secondary_phenostage_id);

                let get_morphologycal_incedence_data = [];

                if (secondary_phenostage_id !== '') {
                    get_morphologycal_incedence_data = await smtMorphologicalIncidenceModel.find({
                        crop_id: { $eq: smt_crop_id },
                        primary_phenostage_id,
                        secondary_phenostage_id
                    });
                } else {
                    get_morphologycal_incedence_data = await smtMorphologicalIncidenceModel.find({
                        crop_id: { $eq: smt_crop_id },
                        primary_phenostage_id
                    });
                }

                for (let j = 0; j < get_morphologycal_incedence_data.length; j++) {

                    // START : Localization
                    if (language_type !== 'english' && get_morphologycal_incedence_data[j].morphological_incidence_localization.length !== 0) {

                        const current_req_loc_language = get_morphologycal_incedence_data[j].morphological_incidence_localization.filter((val) => {
                            return val.language === language_type;
                        })

                        if (current_req_loc_language[0].data !== '') {
                            get_morphologycal_incedence_data[j]["morphological_incidence"] = current_req_loc_language[0].data;
                        }
                    }
                    // END : Localization

                    // START : Images 
                    get_morphologycal_incedence_data[j]['morphological_incidence_images'] = [];

                    let uid = get_morphologycal_incedence_data[j]['morphological_incidence_uid'];
                    // let image_name = uid.replace('.', '_') + '.jpg';
                    let image_name = uid.split('.').join('_') + '.jpg';

                    let imageObj = {
                        "image_name": image_name,
                        "image_path": `${BASE_URL}/${smt_crop_name.charAt(0).toUpperCase() + smt_crop_name.slice(1)}/${image_name}`
                    }

                    get_morphologycal_incedence_data[j]['morphological_incidence_images'].push(imageObj);
                    // END : Images 

                    console.log('get_morphologycal_incedence_data[j] : ', get_morphologycal_incedence_data[j]);

                    morphologycal_incedence_data.push(get_morphologycal_incedence_data[j]);
                }
            }

            // console.log('morphologycal_incedence_data : ', morphologycal_incedence_data);

            const success_resp_object = {
                "success": true,
                "data": morphologycal_incedence_data
            };

            // Update Process Transaction with response
            const update_process_transaction = await smtProcessTransactionModel.updateOne({
                _id: process_one_transaction_id
            }, {
                $set: {
                    response_data: success_resp_object,
                    updated_at: new Date().toISOString()
                }
            });

            res.status(200).json({ success: true, step_number: 1, data: morphologycal_incedence_data, prev_process_transaction_data });
        } else {

            const error_resp_object = {
                "success": false,
                "error_message": 'Crop not found with provided data'
            };

            // Update Process Transaction with response
            const update_process_transaction = await smtProcessTransactionModel.updateOne({
                _id: process_one_transaction_id
            }, {
                $set: {
                    response_data: error_resp_object,
                    updated_at: new Date().toISOString()
                }
            });

            res.status(404).json({ success: false, step_number: 1, error_message: 'Crop not found with provided data' });
        }
    } catch (error) {
        console.log('error : ', error);
        res.status(404).json({ success: false, step_number: 1, error_message: error.error_message });
    }
};

module.exports = {
    getMIData
};