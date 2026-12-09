const { smtProcessTransactionModel, remarkModel, smtCropsModel } = require("../models/index.js");
const moment = require('moment');
const { BASE_URL } = require("./common.js");

// First letter in Capital
function capitalizeFirstLetter(string) {
    if (!string) return ''; // Handle empty or undefined input
    return string.charAt(0).toUpperCase() + string.slice(1);
}

// Get CROP NAME
const getCropName = async(crop_id, uid) => {

    let crop_name = '';
    let image_name = uid.split('.').join('_') + '.jpg';
    const crop_data = await smtCropsModel.find({ _id: crop_id });
    if (crop_data.length) {
        crop_name = capitalizeFirstLetter(crop_data[0].crop);
    }

    let imageObj = {
        "image_name": image_name,
        "image_path": `${BASE_URL}/${crop_name}/${image_name}`
    };

    return imageObj;
};

// GET SPECIFIC DATA
const getPtRemarksDataByCropId = async(req, res) => {
    const { app_crop_id } = req.params;

    try {

        let main_obj = {
            app_crop_id,
            date_slider: [],
            main_resp: []
        }

        // =========================================================================
        // START : Get Date Slider
        // =========================================================================
        const get_unique_dates = await smtProcessTransactionModel.find({ app_crop_id, process_count: 1, reference_id: { $ne: null, $ne: "" } }, 'created_at');

        const createdDates = [...new Set(get_unique_dates.map(item => moment(item.created_at).format('YYYY-MM-DD')))];

        createdDates.sort((a, b) => new Date(b) - new Date(a));
        
        main_obj.date_slider = createdDates;
        // =========================================================================
        // END : Get Date Slider
        // =========================================================================

        // =========================================================================
        // START : MAIN RESP
        // =========================================================================
        const get_pt_data = await smtProcessTransactionModel.find({ app_crop_id, reference_id: { $ne: null, $ne: "" } }).sort({ process_count: 1, created_at: 1 });

        // res.json({ get_pt_data });

        const unique_ref_ids = [...new Set(get_pt_data.map(item => item.reference_id))]; // Get unique ref_ids 

        await Promise.all(unique_ref_ids.map(async(ref_id) => {

            let sub_object = {
                date: '',
                reference_id: ref_id,
                lat_long: '',
                ch_refer_date: '',
                app_type: '',
                pt_data: [],
                remark_data: []
            }

            const get_ref_pt_data = await smtProcessTransactionModel.find({ app_crop_id, reference_id: ref_id }).sort({ process_count: 1, created_at: 1 });

            const createdDates1 = [...new Set(get_ref_pt_data.map(item => moment(item.created_at).format('YYYY-MM-DD')))];
            sub_object.date = createdDates1[0];
            sub_object.app_type = get_ref_pt_data[0].app_type || null;

            const pt_data_array = [];

            await Promise.all(get_ref_pt_data.map(async(pt_item) => {

                let selection_data = [];

                if (pt_item.process_count == 1) {
                    sub_object.lat_long = pt_item.request_parameters.geo_coding || null;
                    sub_object.ch_refer_date = pt_item.request_parameters.ch_refer_date || null;

                    if (pt_item.selection !== null) {

                        let crop_id = pt_item.selection.crop_id;
                        let uid = pt_item.selection.morphological_incidence_uid;
                        let get_image_data = await getCropName(crop_id, uid);

                        selection_data = [{
                            label: 'Select plant part affected',
                            name: pt_item.selection.morphological_incidence,
                            localization: pt_item.selection.morphological_incidence_localization,
                            image: get_image_data
                        }];
                    }

                } else if (pt_item.process_count == 2) {

                    if (pt_item.selection !== null) {

                        let crop_id = pt_item.selection.crop_id;
                        let uid = pt_item.selection.symptom_uid;
                        let get_image_data = await getCropName(crop_id, uid);

                        selection_data = [{
                            label: 'Select symptom',
                            name: pt_item.selection.symptom_name,
                            localization: pt_item.selection.symptom_localization,
                            image: get_image_data
                        }];
                    }

                } else if (pt_item.process_count == 3) {

                    if (pt_item.selection !== null) {

                        let crop_id = pt_item.selection.crop_id;
                        let uid = pt_item.selection.symptom_uid;
                        let get_image_data = await getCropName(crop_id, uid);

                        selection_data = [{
                            label: 'Select Secondary symptom',
                            name: pt_item.selection.symptom_name,
                            localization: pt_item.selection.symptom_localization,
                            image: get_image_data
                        }];
                    }

                } else if (pt_item.process_count == 4) {

                    if (pt_item.selection !== null) {

                        let crop_id = pt_item.selection.crop_id;
                        let uid = pt_item.selection.stress_uid;
                        let get_image_data = await getCropName(crop_id, uid);

                        selection_data = [{
                            label: 'Most probable pest / disease',
                            name: pt_item.selection.stress_name,
                            localization: pt_item.selection.stress_localization,
                            image: get_image_data
                        }];
                    }

                } else if (pt_item.process_count == 5) {

                    let resp_data = pt_item.response_data.data;

                    resp_data.map((rm_item) => {
                        let rm_obj = {
                            rm_name: rm_item.remedial_measure_name,
                            rm_localization: rm_item.remedial_measure_localization,
                            rm_brand_details: []
                        };

                        rm_item.remedial_measure_brand_details.map((rm_brand_item) => {

                            let rm_brand_obj = {
                                rm_brand_name: rm_brand_item.brand_name,
                                rm_brand_localization: rm_brand_item.brand_localization,
                                rm_brand_image: rm_brand_item.brand_image
                            };

                            rm_obj.rm_brand_details.push(rm_brand_obj);

                        });

                        selection_data.push(rm_obj);
                    });

                }

                if (selection_data.length) {

                    let pt_data_obj = {
                        selection: selection_data,
                        created_at_readable: pt_item.created_at_readable,
                        updated_at_readable: pt_item.updated_at_readable,
                        created_at: pt_item.created_at,
                        updated_at: pt_item.updated_at,
                        process_count: pt_item.process_count
                    };

                    sub_object.pt_data.push(pt_data_obj);

                }

                // if (pt_item.process_count == 5) {
                //     res.json({ pt_item, pt_data_obj });
                // }
            }));

            sub_object.pt_data.sort((a, b) => a.process_count - b.process_count);

            // res.json({ 'pt_data': sub_object.pt_data });

            const get_ref_remark_data = await remarkModel.find({ app_crop_id, reference_id: ref_id });
            sub_object.remark_data = get_ref_remark_data;

            main_obj.main_resp.push(sub_object);
        }));

        let filtered_resp = main_obj.main_resp.filter(item => item.pt_data.length > 0 || item.remark_data.length > 0);
        filtered_resp.sort((a, b) => new Date(b.date) - new Date(a.date));

        main_obj.main_resp = filtered_resp;

        // res.json({filtered_resp});
        // return false;
        // =========================================================================
        // END : MAIN RESP
        // =========================================================================

        res.status(200).json({ success: true, data: main_obj });
        // res.render('index_pt_remark_by_crop_id', { app_crop_id, data: main_obj.main_resp });

    } catch (error) {
        res.status(400).json({ success: false, error_message: error.message });
        res.end();
    }
};

const getPtRemarksDataByCropId_OLD_14022025 = async(req, res) => {
    const { app_crop_id } = req.params;

    try {

        let main_obj = {
            app_crop_id,
            date_slider: [],
            main_resp: []
        }

        const final_sorted_array = [];
        let date_slider_reverse = [];

        // =========================================================================
        // START : Get Date Slider
        // =========================================================================
        const get_unique_dates = await smtProcessTransactionModel.find({ app_crop_id, process_count: 1, reference_id: { $ne: null, $ne: "" } }, 'reference_id created_at').sort({ created_at: -1 });
        // const get_unique_dates = await smtProcessTransactionModel.find({ app_crop_id, process_count: 1, reference_id: { $ne: null, $ne: "" } }, 'created_at');

        const createdDates = [...new Set(get_unique_dates.map(item => moment(item.created_at).format('YYYY-MM-DD')))];

        date_slider_reverse = createdDates;
        main_obj.date_slider = createdDates;
        // main_obj.date_slider = createdDates;
        // =========================================================================
        // END : Get Date Slider
        // =========================================================================

        // =========================================================================
        // START : MAIN RESP
        // =========================================================================
        const get_pt_data = await smtProcessTransactionModel.find({ app_crop_id, reference_id: { $ne: null, $ne: "" } }).sort({ process_count: 1, created_at: 1 });

        // res.json({ get_pt_data });

        const unique_ref_ids = [...new Set(get_pt_data.map(item => item.reference_id))]; // Get unique ref_ids 

        await Promise.all(unique_ref_ids.map(async(ref_id) => {

            let sub_object = {
                date: '',
                reference_id: ref_id,
                lat_long: '',
                ch_refer_date: '',
                app_type: '',
                pt_data: [],
                remark_data: []
            }

            const get_ref_pt_data = await smtProcessTransactionModel.find({ app_crop_id, reference_id: ref_id }).sort({ process_count: 1, created_at: 1 });

            const createdDates1 = [...new Set(get_ref_pt_data.map(item => moment(item.created_at).format('YYYY-MM-DD')))];
            sub_object.date = createdDates1[0];
            sub_object.app_type = get_ref_pt_data[0].app_type || null;

            const pt_data_array = [];

            await Promise.all(get_ref_pt_data.map(async(pt_item) => {

                let selection_data = [];

                if (pt_item.process_count == 1) {
                    sub_object.lat_long = pt_item.request_parameters.geo_coding || null;
                    sub_object.ch_refer_date = pt_item.request_parameters.ch_refer_date || null;

                    if (pt_item.selection !== null) {

                        let crop_id = pt_item.selection.crop_id;
                        let uid = pt_item.selection.morphological_incidence_uid;
                        let get_image_data = await getCropName(crop_id, uid);

                        selection_data = [{
                            label: 'Select plant part affected',
                            name: pt_item.selection.morphological_incidence,
                            localization: pt_item.selection.morphological_incidence_localization,
                            image: get_image_data
                        }];
                    }

                } else if (pt_item.process_count == 2) {

                    if (pt_item.selection !== null) {

                        let crop_id = pt_item.selection.crop_id;
                        let uid = pt_item.selection.symptom_uid;
                        let get_image_data = await getCropName(crop_id, uid);

                        selection_data = [{
                            label: 'Select symptom',
                            name: pt_item.selection.symptom_name,
                            localization: pt_item.selection.symptom_localization,
                            image: get_image_data
                        }];
                    }

                } else if (pt_item.process_count == 3) {

                    if (pt_item.selection !== null) {

                        let crop_id = pt_item.selection.crop_id;
                        let uid = pt_item.selection.symptom_uid;
                        let get_image_data = await getCropName(crop_id, uid);

                        selection_data = [{
                            label: 'Select Secondary symptom',
                            name: pt_item.selection.symptom_name,
                            localization: pt_item.selection.symptom_localization,
                            image: get_image_data
                        }];
                    }

                } else if (pt_item.process_count == 4) {

                    if (pt_item.selection !== null) {

                        let crop_id = pt_item.selection.crop_id;
                        let uid = pt_item.selection.stress_uid;
                        let get_image_data = await getCropName(crop_id, uid);

                        selection_data = [{
                            label: 'Most probable pest / disease',
                            name: pt_item.selection.stress_name,
                            localization: pt_item.selection.stress_localization,
                            image: get_image_data
                        }];
                    }

                } else if (pt_item.process_count == 5) {

                    let resp_data = pt_item.response_data.data;

                    resp_data.map((rm_item) => {
                        let rm_obj = {
                            rm_name: rm_item.remedial_measure_name,
                            rm_localization: rm_item.remedial_measure_localization,
                            rm_brand_details: []
                        };

                        rm_item.remedial_measure_brand_details.map((rm_brand_item) => {

                            let rm_brand_obj = {
                                rm_brand_name: rm_brand_item.brand_name,
                                rm_brand_localization: rm_brand_item.brand_localization,
                                rm_brand_image: rm_brand_item.brand_image
                            };

                            rm_obj.rm_brand_details.push(rm_brand_obj);

                        });

                        selection_data.push(rm_obj);
                    });

                }

                let pt_data_obj = {
                    selection: selection_data,
                    created_at_readable: pt_item.created_at_readable,
                    updated_at_readable: pt_item.updated_at_readable,
                    created_at: pt_item.created_at,
                    updated_at: pt_item.updated_at,
                    process_count: pt_item.process_count
                };

                sub_object.pt_data.push(pt_data_obj);
                // if (pt_item.process_count == 5) {
                //     res.json({ pt_item, pt_data_obj });
                // }
            }));

            sub_object.pt_data.sort((a, b) => a.process_count - b.process_count);

            // res.json({ 'pt_data': sub_object.pt_data });

            const get_ref_remark_data = await remarkModel.find({ app_crop_id, reference_id: ref_id });
            sub_object.remark_data = get_ref_remark_data;

            main_obj.main_resp.push(sub_object);
        }));

        date_slider_reverse.map((date_item) => {

            get_unique_dates.map((ref_id_item) => {

                main_obj.main_resp.map((resp_item) => {

                    if (date_item == resp_item.date && ref_id_item.reference_id == resp_item.reference_id) {
                        final_sorted_array.push(resp_item);
                    }
                });
            });
        });

        // res.json({ date_slider_reverse, final_sorted_array, get_unique_dates });
        main_obj.main_resp = final_sorted_array;
        // =========================================================================
        // END : MAIN RESP
        // =========================================================================

        res.status(200).json({ success: true, data: main_obj });

    } catch (error) {
        res.status(400).json({ success: false, error_message: error.message });
        res.end();
    }
};

// GET SPECIFIC DATA (UI)
const getPtRemarksUiByCropId = async(req, res) => {
    const { app_crop_id } = req.params;

    try {

        let main_obj = {
            app_crop_id,
            date_slider: [],
            main_resp: []
        }

        // =========================================================================
        // START : Get Date Slider
        // =========================================================================
        const get_unique_dates = await smtProcessTransactionModel.find({ app_crop_id, process_count: 1, reference_id: { $ne: null, $ne: "" } }, 'created_at');

        const createdDates = [...new Set(get_unique_dates.map(item => moment(item.created_at).format('YYYY-MM-DD')))];

        main_obj.date_slider = createdDates;
        // =========================================================================
        // END : Get Date Slider
        // =========================================================================

        // =========================================================================
        // START : MAIN RESP
        // =========================================================================
        const get_pt_data = await smtProcessTransactionModel.find({ app_crop_id, reference_id: { $ne: null, $ne: "" } }).sort({ process_count: 1, created_at: 1 });

        // res.json({ get_pt_data });

        const unique_ref_ids = [...new Set(get_pt_data.map(item => item.reference_id))]; // Get unique ref_ids 

        await Promise.all(unique_ref_ids.map(async(ref_id) => {

            let sub_object = {
                date: '',
                reference_id: ref_id,
                lat_long: '',
                ch_refer_date: '',
                app_type: '',
                pt_data: [],
                remark_data: []
            }

            const get_ref_pt_data = await smtProcessTransactionModel.find({ app_crop_id, reference_id: ref_id }).sort({ process_count: 1, created_at: 1 });

            const createdDates1 = [...new Set(get_ref_pt_data.map(item => moment(item.created_at).format('YYYY-MM-DD')))];
            sub_object.date = createdDates1[0];
            sub_object.app_type = get_ref_pt_data[0].app_type || null;

            const pt_data_array = [];

            await Promise.all(get_ref_pt_data.map(async(pt_item) => {

                let selection_data = [];

                if (pt_item.process_count == 1) {
                    sub_object.lat_long = pt_item.request_parameters.geo_coding || null;
                    sub_object.ch_refer_date = pt_item.request_parameters.ch_refer_date || null;

                    if (pt_item.selection !== null) {

                        let crop_id = pt_item.selection.crop_id;
                        let uid = pt_item.selection.morphological_incidence_uid;
                        let get_image_data = await getCropName(crop_id, uid);

                        selection_data = [{
                            label: 'Select plant part affected',
                            name: pt_item.selection.morphological_incidence,
                            localization: pt_item.selection.morphological_incidence_localization,
                            image: get_image_data
                        }];
                    }

                } else if (pt_item.process_count == 2) {

                    if (pt_item.selection !== null) {

                        let crop_id = pt_item.selection.crop_id;
                        let uid = pt_item.selection.symptom_uid;
                        let get_image_data = await getCropName(crop_id, uid);

                        selection_data = [{
                            label: 'Select symptom',
                            name: pt_item.selection.symptom_name,
                            localization: pt_item.selection.symptom_localization,
                            image: get_image_data
                        }];
                    }

                } else if (pt_item.process_count == 3) {

                    if (pt_item.selection !== null) {

                        let crop_id = pt_item.selection.crop_id;
                        let uid = pt_item.selection.symptom_uid;
                        let get_image_data = await getCropName(crop_id, uid);

                        selection_data = [{
                            label: 'Select Secondary symptom',
                            name: pt_item.selection.symptom_name,
                            localization: pt_item.selection.symptom_localization,
                            image: get_image_data
                        }];
                    }

                } else if (pt_item.process_count == 4) {

                    if (pt_item.selection !== null) {

                        let crop_id = pt_item.selection.crop_id;
                        let uid = pt_item.selection.stress_uid;
                        let get_image_data = await getCropName(crop_id, uid);

                        selection_data = [{
                            label: 'Most probable pest / disease',
                            name: pt_item.selection.stress_name,
                            localization: pt_item.selection.stress_localization,
                            image: get_image_data
                        }];
                    }

                } else if (pt_item.process_count == 5) {

                    let resp_data = pt_item.response_data.data;

                    resp_data.map((rm_item) => {
                        let rm_obj = {
                            rm_name: rm_item.remedial_measure_name,
                            rm_localization: rm_item.remedial_measure_localization,
                            rm_brand_details: []
                        };

                        rm_item.remedial_measure_brand_details.map((rm_brand_item) => {

                            let rm_brand_obj = {
                                rm_brand_name: rm_brand_item.brand_name,
                                rm_brand_localization: rm_brand_item.brand_localization,
                                rm_brand_image: rm_brand_item.brand_image
                            };

                            rm_obj.rm_brand_details.push(rm_brand_obj);

                        });

                        selection_data.push(rm_obj);
                    });

                }

                if (selection_data.length) {

                    let pt_data_obj = {
                        selection: selection_data,
                        created_at_readable: pt_item.created_at_readable,
                        updated_at_readable: pt_item.updated_at_readable,
                        created_at: pt_item.created_at,
                        updated_at: pt_item.updated_at,
                        process_count: pt_item.process_count
                    };

                    sub_object.pt_data.push(pt_data_obj);

                }

                // if (pt_item.process_count == 5) {
                //     res.json({ pt_item, pt_data_obj });
                // }
            }));

            sub_object.pt_data.sort((a, b) => a.process_count - b.process_count);

            // res.json({ 'pt_data': sub_object.pt_data });

            const get_ref_remark_data = await remarkModel.find({ app_crop_id, reference_id: ref_id });
            sub_object.remark_data = get_ref_remark_data;

            main_obj.main_resp.push(sub_object);
        }));

        // =========================================================================
        // END : MAIN RESP
        // =========================================================================

        // res.status(200).json({ success: true, data: main_obj });
        res.render('index_pt_remark_by_crop_id', { app_crop_id, data: main_obj.main_resp });

    } catch (error) {
        res.status(400).json({ success: false, error_message: error.message });
        res.end();
    }
};

// GET ALL DATA
const getPtRemarksDataByCropId_GET_ALL_DATA = async(req, res) => {
    const { app_crop_id } = req.params;

    try {

        let main_obj = {
            app_crop_id,
            date_slider: [],
            main_resp: []
        }

        // =========================================================================
        // START : Get Date Slider
        // =========================================================================
        const get_unique_dates = await smtProcessTransactionModel.find({ app_crop_id, process_count: 1, reference_id: { $ne: '' } }, 'created_at');

        const createdDates = [...new Set(get_unique_dates.map(item => moment(item.created_at).format('YYYY-MM-DD')))];

        main_obj.date_slider = createdDates;
        // =========================================================================
        // END : Get Date Slider
        // =========================================================================

        // =========================================================================
        // START : MAIN RESP
        // =========================================================================
        const get_pt_data = await smtProcessTransactionModel.find({ app_crop_id, reference_id: { $ne: '' } }, 'reference_id created_at_readable created_at identified_stress_number app_crop_id date process_count').sort({ process_count: 1, created_at: 1 });

        const unique_ref_ids = [...new Set(get_pt_data.map(item => item.reference_id))]; // Get unique ref_ids 

        await Promise.all(unique_ref_ids.map(async(ref_id) => {

            let sub_object = {
                date: '',
                reference_id: ref_id,
                lat_long: '',
                ch_refer_date: '',
                app_type: '',
                pt_data: [],
                remark_data: []
            }

            const get_ref_pt_data = await smtProcessTransactionModel.find({ reference_id: ref_id }, 'request_parameters response_data selection created_at_readable updated_at_readable created_at updated_at _id identified_stress_number app_crop_id date process_count app_type').sort({ process_count: 1, created_at: 1 });
            const get_ref_pt_lat_long_data = await smtProcessTransactionModel.find({ reference_id: ref_id, process_count: 1 }, 'request_parameters.geo_coding');

            const get_ref_remark_data = await remarkModel.find({ reference_id: ref_id });

            const createdDates1 = [...new Set(get_ref_pt_data.map(item => moment(item.created_at).format('YYYY-MM-DD')))];

            sub_object.date = createdDates1[0];
            sub_object.lat_long = get_ref_pt_lat_long_data[0].request_parameters.geo_coding || null;
            sub_object.ch_refer_date = get_ref_pt_lat_long_data[0].request_parameters.ch_refer_date || null;
            sub_object.app_type = get_ref_pt_data[0].app_type || null;
            sub_object.pt_data = get_ref_pt_data;
            sub_object.remark_data = get_ref_remark_data;

            main_obj.main_resp.push(sub_object);
        }));

        // =========================================================================
        // END : MAIN RESP
        // =========================================================================

        res.status(200).json({ success: true, data: main_obj });

    } catch (error) {
        res.status(400).json({ success: false, error_message: error.message });
        res.end();
    }
};

module.exports = {
    getPtRemarksDataByCropId,
    getPtRemarksUiByCropId
};