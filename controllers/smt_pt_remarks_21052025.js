const { smtProcessTransactionModel, remarkModel, smtCropsModel } = require("../models/index.js");
const moment = require('moment');
const { BASE_URL } = require("./common.js");
const { mysqlPool } = require('../mysql_config.js'); // ? Import MySQL pool correctly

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

    const today = new Date().toISOString();
    const date_range = `2017-01-01T00:00:00.000Z,${today}`;

    // https://staging.krishivaas.ai:3003/get-smt-pt-remarks/<crop-id>?filter=2017-01-01T00:00:00.000Z,2025-03-15T14:06:38.670Z

    const { filter = date_range } = req.query;

    try {

        if (!filter.includes(",")) filter = date_range;
        // Parse date range
        const [startDate, endDate] = filter.split(",");

        // let matchFilter = {
        //     created_at: { $gte: new Date(startDate), $lte: new Date(endDate) }
        // };

        // matchFilter['app_crop_id'] = app_crop_id;
        // matchFilter['process_count'] = 1;
        // matchFilter['reference_id'] = { $ne: null, $ne: "" };

        // const pipeline = [
        //     { $match: matchFilter },
        //     {
        //         $group: {
        //             _id: "$_id",
        //             created_at: { $first: "$created_at" },                    
        //         },
        //     },
        // ];

        let main_obj = {
            app_crop_id,
            date_slider: [],
            main_resp: []
        }

        // =========================================================================
        // START : Get Date Slider
        // =========================================================================
        const get_unique_dates = await smtProcessTransactionModel.find({ 
            app_crop_id, 
            process_count: 1, 
            reference_id: { $ne: null, $ne: "" },
            created_at: { $gte: new Date(startDate), $lte: new Date(endDate) } 
        }, 'created_at');
        // const get_unique_dates = await smtProcessTransactionModel.aggregate(pipeline);

        const createdDates = [...new Set(get_unique_dates.map(item => moment(item.created_at).format('YYYY-MM-DD')))];

        main_obj.date_slider = createdDates;
        // =========================================================================
        // END : Get Date Slider
        // =========================================================================

        // =========================================================================
        // START : MAIN RESP
        // =========================================================================
        // const get_pt_data = await smtProcessTransactionModel.find({ 
        //     app_crop_id, 
        //     reference_id: { $ne: null, $ne: "" },
        //     created_at: { $gte: new Date(startDate), $lte: new Date(endDate) }
        // }).sort({ process_count: 1, created_at: 1 });

        const get_pt_data = await smtProcessTransactionModel.find({
            app_crop_id,
            reference_id: { $nin: [null, ""] },
            created_at: {
                $gte: new Date(startDate),
                $lte: new Date(endDate)
            }
        }).sort({ process_count: 1, created_at: 1 });

        // res.status(200).json({ success: true, data: main_obj, get_pt_data });

        // let matchFilter1 = {
        //     created_at: { $gte: new Date(startDate), $lte: new Date(endDate) }
        // };
        // matchFilter1['app_crop_id'] = app_crop_id;
        // matchFilter1['reference_id'] = { $ne: null, $ne: "" };
        // const pipeline1 = [
        //     { $match: matchFilter1 },
        //     { $sort: { process_count: 1, created_at: 1 } },
        // ];
        // const get_pt_data = await smtProcessTransactionModel.aggregate(pipeline1);

        // res.json({ main_obj, get_pt_data });
        // return false;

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

            const get_ref_pt_data = await smtProcessTransactionModel.find({ 
                app_crop_id, 
                reference_id: ref_id,
                created_at: { $gte: new Date(startDate), $lte: new Date(endDate) } 
            }).sort({ process_count: 1, created_at: 1 });
            // let matchFilter2 = {
            //     created_at: { $gte: new Date(startDate), $lte: new Date(endDate) }
            // };
            // matchFilter2['app_crop_id'] = app_crop_id;
            // matchFilter2['reference_id'] = ref_id;
            // const pipeline2 = [
            //     { $match: matchFilter2 },
            //     { $sort: { process_count: 1, created_at: 1 } },
            // ];
            // const get_ref_pt_data = await smtProcessTransactionModel.aggregate(pipeline2);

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

            const get_ref_remark_data = await remarkModel.find({ 
                app_crop_id, 
                reference_id: ref_id,
                created_at: { $gte: new Date(startDate), $lte: new Date(endDate) }
            });
            // let matchFilter3 = {
            //     created_at: { $gte: new Date(startDate), $lte: new Date(endDate) }
            // };
            // matchFilter3['app_crop_id'] = app_crop_id;
            // matchFilter3['reference_id'] = ref_id;
            // const pipeline3 = [
            //     { $match: matchFilter3 },
            // ];
            // const get_ref_remark_data = await remarkModel.aggregate(pipeline3);
            sub_object.remark_data = get_ref_remark_data;

            main_obj.main_resp.push(sub_object);
        }));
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
const getPtRemarksDataByCropId_31032025 = async(req, res) => {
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

        res.status(200).json({ success: true, data: main_obj });
        // res.render('index_pt_remark_by_crop_id', { app_crop_id, data: main_obj.main_resp });

    } catch (error) {
        res.status(400).json({ success: false, error_message: error.message });
        res.end();
    }
};

const getPtRemarksDataByCropId_OLD_28032025 = async(req, res) => {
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
        // Fetch all necessary data in parallel for efficiency
        const [get_unique_ref_id_dates, get_unique_is_number_dates] = await Promise.all([
            smtProcessTransactionModel.find({ app_crop_id, process_count: 1, selection: { $ne: null }, reference_id: { $exists: true } }, 'created_at'),
            smtProcessTransactionModel.find({ app_crop_id, process_count: 1, selection: { $ne: null }, reference_id: { $exists: false } }, 'created_at')
        ]);

        const ref_id_createdDates = [...new Set(get_unique_ref_id_dates.map(item => moment(item.created_at).format('YYYY-MM-DD')))].sort((a, b) => new Date(b) - new Date(a));
        const is_number_createdDates = [...new Set(get_unique_is_number_dates.map(item => moment(item.created_at).format('YYYY-MM-DD')))].sort((a, b) => new Date(b) - new Date(a));

        main_obj.date_slider = [...new Set([...ref_id_createdDates, ...is_number_createdDates])];
        // =========================================================================
        // END : Get Date Slider
        // =========================================================================
        
        // =========================================================================
        // START : MAIN RESP (For who has ref_id)
        // =========================================================================
        const get_pt_data_ref_id = await smtProcessTransactionModel.find({ app_crop_id, selection: { $ne: null }, reference_id : { $exists: true } }).sort({ process_count: 1, created_at: 1 });

        const unique_ref_ids = [...new Set(get_pt_data_ref_id.map(item => item.reference_id))]; // Get unique ref_ids 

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
        // END : MAIN RESP (For who has ref_id)
        // =========================================================================
        
        // =========================================================================
        // START : MAIN RESP (For those records which dont have ref-id)
        // =========================================================================
        const get_pt_data_is_number = await smtProcessTransactionModel.find({ app_crop_id, selection: { $ne: null }, reference_id : { $exists: false } }).sort({ identified_stress_number: 1, process_count: 1, created_at: 1 });

        const unique_is_number = [...new Set(get_pt_data_is_number.map(item => item.identified_stress_number))]; // Get unique identified_stress_number 

        await Promise.all(unique_is_number.map(async(is_number) => {

            let sub_object = {
                date: '',
                reference_id: null,
                identified_stress_number: is_number,
                lat_long: '',
                ch_refer_date: '',
                app_type: '',
                pt_data: [],
                remark_data: []
            }

            const get_ref_pt_data = await smtProcessTransactionModel.find({ app_crop_id, reference_id : { $exists: false }, identified_stress_number: is_number }).sort({ process_count: 1, created_at: 1 });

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

            }));

            sub_object.pt_data.sort((a, b) => a.process_count - b.process_count);

            const get_ref_remark_data = await remarkModel.find({ app_crop_id, reference_id : { $exists: false }, identified_stress_number: is_number });
            sub_object.remark_data = get_ref_remark_data;

            main_obj.main_resp.push(sub_object);
        }));
        // =========================================================================
        // END : MAIN RESP (For those records which dont have ref-id)
        // =========================================================================

        let filtered_resp = main_obj.main_resp.filter(item => item.pt_data.length > 0 || item.remark_data.length > 0);
        filtered_resp.sort((a, b) => {
            const dateA = new Date(a.pt_data[0].created_at);
            const dateB = new Date(b.pt_data[0].created_at);
            return dateB - dateA;  // Reverse the order to get the most recent first
        });

        main_obj.main_resp = filtered_resp;

        res.status(200).json({ success: true, data: main_obj });
        // res.render('index_pt_remark_by_crop_id', { app_crop_id, data: main_obj.main_resp });

    } catch (error) {
        res.status(400).json({ success: false, error_message: error.message });
        res.end();
    }
};

const getPtRemarksDataByCropId_OLD_17022025 = async(req, res) => {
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
        filtered_resp.sort((a, b) => {
            const dateA = new Date(a.pt_data[0].created_at);
            const dateB = new Date(b.pt_data[0].created_at);
            return dateB - dateA;  // Reverse the order to get the most recent first
        });
        // res.json({filtered_resp});
        // return false;
        // filtered_resp.sort((a, b) => new Date(b.date) - new Date(a.date));

        main_obj.main_resp = filtered_resp;

        // main_obj.main_resp.sort((a, b) => {
        //     const dateA = new Date(a.pt_data[0].created_at_readable);
        //     const dateB = new Date(b.pt_data[0].created_at_readable);
        //     return dateB - dateA;  // Reverse the order to get the most recent first
        // });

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

const getOrgSmtData = async(req, res) => {
    const { org_id } = req.params;

    try {

        const today = new Date().toISOString();
        const date_range = `2017-01-01T00:00:00.000Z,${today}`;

        const { filter = date_range } = req.query;

        if (!filter.includes(",")) filter = date_range;

        // Parse date range
        const [startDate, endDate] = filter.split(",");

        const getAllCropIds = await smtProcessTransactionModel.aggregate([
            { 
                $match: { 
                    created_at: { $gte: new Date(startDate), $lte: new Date(endDate) } 
                } 
            },
            {
                "$group": {
                    "_id": { "$toInt": "$app_crop_id" } // Convert to integer
                }
            },
            {
                "$group": {
                    "_id": null,
                    "data": { "$push": "$_id" }
                }
            },
            {
                "$project": {
                    "_id": 0,
                    "success": { "$literal": true },
                    "data": 1
                }
            }
        ]);

        const cropIds = getAllCropIds[0]?.data || [];
        const cropIdsString = cropIds.join(",");
        const farmer_data = [];

        const [fmr_data] = await mysqlPool.query(`
            SELECT 
                t1.fmr_id AS farmer_id, 
                GROUP_CONCAT(t1.cfa_id ORDER BY t1.cfa_id SEPARATOR ', ') AS app_crop_ids, 
                t3.first_name, 
                t3.last_name, 
                t3.mobile_number, 
                t2.org_name 
            FROM crop_farmer_allocation AS t1 
            INNER JOIN organizations AS t2 ON t1.org_id = t2.org_id 
            INNER JOIN farmer AS t3 ON t1.fmr_id = t3.fmr_id 
            WHERE t1.org_id = ${org_id} 
            AND t1.cfa_id IN (${cropIdsString})
            GROUP BY t1.fmr_id, t3.first_name, t3.last_name, t3.mobile_number, t2.org_name;     
        `); 

        const fmr_obj = {
            org_id : org_id,
            org_name : fmr_data[0].org_name,
            farmer_data: fmr_data
        }

        farmer_data.push(fmr_obj);

        // Crop ID wise PT and Remark Data
        for (let index = 0; index < farmer_data[0].farmer_data.length; index++) {
            const element = farmer_data[0].farmer_data[index];

            element.crop_wise_smt_data = [];

            const app_crop_ids = element.app_crop_ids;
            const arr_app_crop_ids = app_crop_ids.split(",").map(num => parseInt(num.trim(), 10));
            
            for (let index1 = 0; index1 < arr_app_crop_ids.length; index1++) {
                const app_crop_id = arr_app_crop_ids[index1];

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
                // const createdDates = [...new Set(get_unique_dates.map(item => moment(item.created_at).format('YYYY-MM-DD HH:mm:ss')))];
        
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
        
                    const createdDates1 = [...new Set(get_ref_pt_data.map(item => moment(item.created_at).format('YYYY-MM-DD HH:mm:ss')))];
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
                
                element.crop_wise_smt_data.push(main_obj);
            }

        } 
        res.render('index_org_smt_data', { farmer_data });
        // res.status(200).json({success: true, data: org_id, all_crop_ids: cropIdsString, farmer_data});
    } catch (error) {
        res.status(500).json({success: false, error_message: error.message});
    }
};

const getPtRemarksDataByCropIdWithPagination = async(req, res) => {
    const { app_crop_id } = req.params;

    const today = new Date().toISOString();
    const date_range = `2017-01-01T00:00:00.000Z,${today}`;

    // https://staging.krishivaas.ai:3003/get-smt-pt-remarks/<crop-id>?filter=2017-01-01T00:00:00.000Z,2025-03-15T14:06:38.670Z

    const { filter = date_range, page = 1, per_page = 20 } = req.query;

    try {

        if (!filter.includes(",")) filter = date_range;
        // Parse date range
        const [startDate, endDate] = filter.split(",");

        // let matchFilter = {
        //     created_at: { $gte: new Date(startDate), $lte: new Date(endDate) }
        // };

        // matchFilter['app_crop_id'] = app_crop_id;
        // matchFilter['process_count'] = 1;
        // matchFilter['reference_id'] = { $ne: null, $ne: "" };

        // const pipeline = [
        //     { $match: matchFilter },
        //     {
        //         $group: {
        //             _id: "$_id",
        //             created_at: { $first: "$created_at" },                    
        //         },
        //     },
        // ];

        let main_obj = {
            app_crop_id,
            date_slider: [],
            main_resp: [],
            pagination_data: {}
        }

        // =========================================================================
        // START : Get Date Slider
        // =========================================================================
        const get_unique_dates = await smtProcessTransactionModel.find({ 
            app_crop_id, 
            process_count: 1, 
            reference_id: { $ne: null, $ne: "" },
            created_at: { $gte: new Date(startDate), $lte: new Date(endDate) } 
        }, 'created_at');
        // const get_unique_dates = await smtProcessTransactionModel.aggregate(pipeline);

        const createdDates = [...new Set(get_unique_dates.map(item => moment(item.created_at).format('YYYY-MM-DD')))];

        main_obj.date_slider = createdDates;
        // =========================================================================
        // END : Get Date Slider
        // =========================================================================

        // =========================================================================
        // START : MAIN RESP
        // =========================================================================
        const get_pt_data = await smtProcessTransactionModel.find({ 
            app_crop_id, 
            reference_id: { $ne: null, $ne: "" },
            created_at: { $gte: new Date(startDate), $lte: new Date(endDate) }
        }).sort({ process_count: 1, created_at: 1 });

        // let matchFilter1 = {
        //     created_at: { $gte: new Date(startDate), $lte: new Date(endDate) }
        // };
        // matchFilter1['app_crop_id'] = app_crop_id;
        // matchFilter1['reference_id'] = { $ne: null, $ne: "" };
        // const pipeline1 = [
        //     { $match: matchFilter1 },
        //     { $sort: { process_count: 1, created_at: 1 } },
        // ];
        // const get_pt_data = await smtProcessTransactionModel.aggregate(pipeline1);

        // res.json({ main_obj, get_pt_data });
        // return false;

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

            const get_ref_pt_data = await smtProcessTransactionModel.find({ 
                app_crop_id, 
                reference_id: ref_id,
                created_at: { $gte: new Date(startDate), $lte: new Date(endDate) } 
            }).sort({ process_count: 1, created_at: 1 });
            // let matchFilter2 = {
            //     created_at: { $gte: new Date(startDate), $lte: new Date(endDate) }
            // };
            // matchFilter2['app_crop_id'] = app_crop_id;
            // matchFilter2['reference_id'] = ref_id;
            // const pipeline2 = [
            //     { $match: matchFilter2 },
            //     { $sort: { process_count: 1, created_at: 1 } },
            // ];
            // const get_ref_pt_data = await smtProcessTransactionModel.aggregate(pipeline2);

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

            const get_ref_remark_data = await remarkModel.find({ 
                app_crop_id, 
                reference_id: ref_id,
                created_at: { $gte: new Date(startDate), $lte: new Date(endDate) }
            });
            // let matchFilter3 = {
            //     created_at: { $gte: new Date(startDate), $lte: new Date(endDate) }
            // };
            // matchFilter3['app_crop_id'] = app_crop_id;
            // matchFilter3['reference_id'] = ref_id;
            // const pipeline3 = [
            //     { $match: matchFilter3 },
            // ];
            // const get_ref_remark_data = await remarkModel.aggregate(pipeline3);
            sub_object.remark_data = get_ref_remark_data;

            main_obj.main_resp.push(sub_object);
        }));
        // =========================================================================
        // END : MAIN RESP
        // =========================================================================

        // =========================================================================
        // START : Pagination Logic
        // =========================================================================
        const total_records = main_obj.main_resp.length;
        const total_pages = Math.ceil(total_records / per_page);
        const current_page = Math.max(1, parseInt(page));
        const has_more = current_page < total_pages;

        main_obj.pagination_data = {
            current_page,
            total_pages,
            total_records,
            per_page: parseInt(per_page),
            has_more
        };

        main_obj.main_resp = main_obj.main_resp.slice((current_page - 1) * per_page, current_page * per_page);
        // =========================================================================
        // END : Pagination Logic
        // =========================================================================

        res.status(200).json({ success: true, data: main_obj });
        // res.render('index_pt_remark_by_crop_id', { app_crop_id, data: main_obj.main_resp });

    } catch (error) {
        res.status(400).json({ success: false, error_message: error.message });
        res.end();
    }
};

module.exports = {
    getPtRemarksDataByCropId,
    getPtRemarksDataByCropIdWithPagination,
    getPtRemarksUiByCropId,
    getOrgSmtData
};