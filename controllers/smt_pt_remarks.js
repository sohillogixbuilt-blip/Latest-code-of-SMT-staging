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

const getOnlyDatesOfPtRemarksData = async(req, res) => {
    const { app_crop_id } = req.params;

    const today = new Date().toISOString();
    const date_range = `2017-01-01T00:00:00.000Z,${today}`;

    const { filter = date_range } = req.query;

    try {

        if (!filter.includes(",")) filter = date_range;
        // Parse date range
        const [startDate, endDate] = filter.split(",");

        let main_obj = {
            date_slider: []         
        }

        // =========================================================================
        // START : Get Date Slider
        // =========================================================================
        const get_unique_dates = await smtProcessTransactionModel.find({ 
            app_crop_id, 
            // process_count: 1, 
            process_count: 2, 
            reference_id: { $ne: null, $ne: "" },
            created_at: { $gte: new Date(startDate), $lte: new Date(endDate) } 
        }, 'created_at');
        // const get_unique_dates = await smtProcessTransactionModel.aggregate(pipeline);

        const createdDates = [...new Set(get_unique_dates.map(item => moment(item.created_at).format('YYYY-MM-DD')))];

        // PREVIOUS CODE - No sorting applied (commented out)
        // main_obj.date_slider = createdDates;
        
        // NEW CODE: Sort date slider in descending order (most recent first)
        main_obj.date_slider = createdDates.sort((a, b) => new Date(b) - new Date(a));
        // =========================================================================
        // END : Get Date Slider
        // =========================================================================
        res.status(200).json({ success: true, data: main_obj });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// GET SPECIFIC DATA
const getPtRemarksDataByCropId = async (req, res) => {

    const { app_crop_id } = req.params;

    const today = new Date().toISOString();
    const date_range = `2017-01-01T00:00:00.000Z,${today}`;

    let { filter = date_range } = req.query;

    try {

        if (!filter.includes(",")) filter = date_range;

        const [startDate, endDate] = filter.split(",");

        const start = new Date(startDate);
        const end = new Date(endDate);

        const query = {
            app_crop_id,
            reference_id: { $exists: true, $ne: "" },
            created_at: { $gte: start, $lte: end }
        };

        // =========================================================
        // FETCH ALL DATA IN PARALLEL
        // =========================================================

        const [allPtData, allRemarks] = await Promise.all([

            smtProcessTransactionModel
                .find(query)
                .sort({ process_count: 1, created_at: 1 })
                .lean(),

            remarkModel
                .find({
                    app_crop_id,
                    reference_id: { $exists: true, $ne: "" },
                    created_at: { $gte: start, $lte: end }
                })
                .lean()
        ]);

        // =========================================================
        // DATE SLIDER
        // =========================================================

        const uniqueDatesSet = new Set();

        for (const item of allPtData) {

            if (item.process_count === 2) {
                uniqueDatesSet.add(
                    item.created_at.toISOString().split("T")[0]
                );
            }
        }

        const date_slider = [...uniqueDatesSet].sort(
            (a, b) => new Date(b) - new Date(a)
        );

        // =========================================================
        // GROUP PT DATA BY reference_id
        // =========================================================

        const groupedPtData = {};

        for (const item of allPtData) {

            if (!groupedPtData[item.reference_id]) {
                groupedPtData[item.reference_id] = [];
            }

            groupedPtData[item.reference_id].push(item);
        }

        // =========================================================
        // GROUP REMARKS BY reference_id
        // =========================================================

        const groupedRemarks = {};

        for (const remark of allRemarks) {

            if (!groupedRemarks[remark.reference_id]) {
                groupedRemarks[remark.reference_id] = [];
            }

            groupedRemarks[remark.reference_id].push(remark);
        }

        // =========================================================
        // CACHE getCropName()
        // =========================================================

        const cropCache = new Map();

        const getCachedCropImage = async (crop_id, uid) => {

            const key = `${crop_id}_${uid}`;

            if (cropCache.has(key)) {
                return cropCache.get(key);
            }

            const result = await getCropName(crop_id, uid);

            cropCache.set(key, result);

            return result;
        };

        // =========================================================
        // MAIN RESPONSE
        // =========================================================

        const main_resp = [];

        for (const ref_id in groupedPtData) {

            const refData = groupedPtData[ref_id];

            // old logic preserved
            if (refData.length <= 1) continue;

            const sub_object = {
                date: '',
                reference_id: ref_id,
                lat_long: '',
                ch_refer_date: '',
                app_type: '',
                pt_data: [],
                remark_data: groupedRemarks[ref_id] || []
            };

            const createdDates = new Set();

            for (const item of refData) {

                createdDates.add(
                    item.created_at.toISOString().split("T")[0]
                );
            }

            sub_object.date = [...createdDates][0];
            sub_object.app_type = refData[0]?.app_type || null;

            for (const pt_item of refData) {

                let selection_data = [];

                // =================================================
                // PROCESS COUNT 1
                // =================================================

                if (pt_item.process_count === 1) {

                    sub_object.lat_long =
                        pt_item?.request_parameters?.geo_coding || null;

                    sub_object.ch_refer_date =
                        pt_item?.request_parameters?.ch_refer_date || null;

                    if (pt_item.selection) {

                        const image =
                            await getCachedCropImage(
                                pt_item.selection.crop_id,
                                pt_item.selection.morphological_incidence_uid
                            );

                        selection_data.push({
                            label: 'Select plant part affected',
                            name: pt_item.selection.morphological_incidence,
                            localization: pt_item.selection.morphological_incidence_localization,
                            image
                        });
                    }
                }

                // =================================================
                // PROCESS COUNT 2
                // =================================================

                else if (pt_item.process_count === 2) {

                    if (pt_item.selection) {

                        const image =
                            await getCachedCropImage(
                                pt_item.selection.crop_id,
                                pt_item.selection.symptom_uid
                            );

                        selection_data.push({
                            label: 'Select symptom',
                            name: pt_item.selection.symptom_name,
                            localization: pt_item.selection.symptom_localization,
                            image
                        });
                    }
                }

                // =================================================
                // PROCESS COUNT 3
                // =================================================

                else if (pt_item.process_count === 3) {

                    if (pt_item.selection) {

                        const image =
                            await getCachedCropImage(
                                pt_item.selection.crop_id,
                                pt_item.selection.symptom_uid
                            );

                        selection_data.push({
                            label: 'Select Secondary symptom',
                            name: pt_item.selection.symptom_name,
                            localization: pt_item.selection.symptom_localization,
                            image
                        });
                    }
                }

                // =================================================
                // PROCESS COUNT 4
                // =================================================

                else if (pt_item.process_count === 4) {

                    if (pt_item.selection) {

                        const image =
                            await getCachedCropImage(
                                pt_item.selection.crop_id,
                                pt_item.selection.stress_uid
                            );

                        selection_data.push({
                            label: 'Most probable pest / disease',
                            name: pt_item.selection.stress_name,
                            localization: pt_item.selection.stress_localization,
                            image
                        });
                    }
                }

                // =================================================
                // PROCESS COUNT 5
                // =================================================

                else if (pt_item.process_count === 5) {

                    let resp_data =
                        pt_item?.response_data?.data;

                    if (!Array.isArray(resp_data)) {
                        resp_data = [];
                    }

                    for (const rm_item of resp_data) {

                        const rm_obj = {
                            rm_name: rm_item.remedial_measure_name,
                            rm_localization: rm_item.remedial_measure_localization,
                            rm_brand_details: []
                        };

                        if (
                            Array.isArray(
                                rm_item.remedial_measure_brand_details
                            )
                        ) {

                            for (const brand of rm_item.remedial_measure_brand_details) {

                                rm_obj.rm_brand_details.push({
                                    rm_brand_name: brand.brand_name,
                                    rm_brand_localization: brand.brand_localization,
                                    rm_brand_image: brand.brand_image
                                });
                            }
                        }

                        selection_data.push(rm_obj);
                    }
                }

                if (selection_data.length) {

                    sub_object.pt_data.push({
                        selection: selection_data,
                        request: pt_item.request_parameters,
                        created_at_readable: pt_item.created_at_readable,
                        updated_at_readable: pt_item.updated_at_readable,
                        created_at: pt_item.created_at,
                        updated_at: pt_item.updated_at,
                        process_count: pt_item.process_count
                    });
                }
            }

            sub_object.pt_data.sort(
                (a, b) => a.process_count - b.process_count
            );

            if (
                sub_object.pt_data.length ||
                sub_object.remark_data.length
            ) {
                main_resp.push(sub_object);
            }
        }

        // =========================================================
        // FINAL SORT
        // =========================================================

        main_resp.sort((a, b) => {

            const dateA =
                a?.pt_data?.[0]?.created_at
                    ? new Date(a.pt_data[0].created_at)
                    : new Date(a.date || 0);

            const dateB =
                b?.pt_data?.[0]?.created_at
                    ? new Date(b.pt_data[0].created_at)
                    : new Date(b.date || 0);

            return dateB - dateA;
        });

        return res.status(200).json({
            success: true,
            data: {
                app_crop_id,
                date_slider,
                main_resp
            }
        });

    } catch (error) {

        return res.status(400).json({
            success: false,
            error_message: error.message
        });
    }
};

const getPtRemarksDataByCropId_OLD_12052026 = async(req, res) => {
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
            // process_count: 1, 
            process_count: 2, 
            reference_id: { $ne: null, $ne: "" },
            created_at: { $gte: new Date(startDate), $lte: new Date(endDate) } 
        }, 'created_at');
        // const get_unique_dates = await smtProcessTransactionModel.aggregate(pipeline);

        const createdDates = [...new Set(get_unique_dates.map(item => moment(item.created_at).format('YYYY-MM-DD')))];

        // PREVIOUS CODE - No sorting applied (commented out)
        // main_obj.date_slider = createdDates;
        
        // NEW CODE: Sort date slider in descending order (most recent first)
        main_obj.date_slider = createdDates.sort((a, b) => new Date(b) - new Date(a));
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
            // reference_id: { $nin: [null, ""] },
            reference_id: { $exists: true, $ne: "" },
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

            const refPtCount = await smtProcessTransactionModel.countDocuments({ app_crop_id, reference_id: ref_id });
            
            if(refPtCount > 1) {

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
            }
        }));
        // =========================================================================
        // END : MAIN RESP
        // =========================================================================

        let filtered_resp = main_obj.main_resp.filter(item => item.pt_data.length > 0 || item.remark_data.length > 0);
        
        // PREVIOUS CODE - Simple sorting (commented out)
        // filtered_resp.sort((a, b) => {
        //     const dateA = new Date(a.pt_data[0].created_at);
        //     const dateB = new Date(b.pt_data[0].created_at);
        //     return dateB - dateA;  // Reverse the order to get the most recent first
        // });
        
        // NEW CODE: Enhanced sorting with fallback logic for date-wise descending order
        filtered_resp.sort((a, b) => {
            // Get the most recent date from pt_data or fallback to date field
            let dateA, dateB;
            
            if (a.pt_data && a.pt_data.length > 0) {
                dateA = new Date(a.pt_data[0].created_at);
            } else if (a.date) {
                dateA = new Date(a.date);
            } else {
                dateA = new Date(0); // Fallback to epoch time
            }
            
            if (b.pt_data && b.pt_data.length > 0) {
                dateB = new Date(b.pt_data[0].created_at);
            } else if (b.date) {
                dateB = new Date(b.date);
            } else {
                dateB = new Date(0); // Fallback to epoch time
            }
            
            return dateB - dateA; // Descending order (most recent first)
        });

        main_obj.main_resp = filtered_resp;

        res.status(200).json({ success: true, data: main_obj });
        // res.render('index_pt_remark_by_crop_id', { app_crop_id, data: main_obj.main_resp });

    } catch (error) {
        res.status(400).json({ success: false, error_message: error.message });
        res.end();
    }
};

const getPtRemarksDataByCropId_OLD_20112025_OPT = async(req, res) => {
    try {

        const { app_crop_id } = req.params;
        const today = new Date().toISOString();
        let { filter = `2017-01-01T00:00:00.000Z,${today}` } = req.query;

        if (!filter.includes(",")) filter = `2017-01-01T00:00:00.000Z,${today}`;
        const [startDate, endDate] = filter.split(",");

        const dateStart = new Date(startDate);
        const dateEnd = new Date(endDate);

        const pipeline = [

            // ---------------------------------------------------------
            // 1) Match PT rows by crop_id, date-range, and valid reference_id
            // ---------------------------------------------------------
            {
                $match: {
                    app_crop_id: app_crop_id,
                    reference_id: { $nin: [null, ""] },
                    created_at: { $gte: dateStart, $lte: dateEnd }
                }
            },

            // ---------------------------------------------------------
            // 2) Run two parallel pipelines:
            //    (A) date slider
            //    (B) main grouping
            // ---------------------------------------------------------
            {
                $facet: {

                    // ======================================================
                    // A) DATE SLIDER (process_count == 2)
                    // ======================================================
                    date_slider: [
                        { $match: { process_count: 2 } },
                        {
                            $project: {
                                _id: 0,
                                d: {
                                    $dateToString: {
                                        format: "%Y-%m-%d",
                                        date: "$created_at"
                                    }
                                }
                            }
                        },
                        { $group: { _id: "$d" } },
                        { $sort: { _id: -1 } },
                        {
                            $group: {
                                _id: null,
                                dates: { $push: "$_id" }
                            }
                        },
                        { $project: { _id: 0, dates: 1 } }
                    ],

                    // ======================================================
                    // B) MAIN GROUPING BY reference_id
                    // ======================================================
                    main: [

                        // sort for predictable ordering
                        { $sort: { process_count: 1, created_at: 1 } },

                        // group all PT items by reference_id
                        {
                            $group: {
                                _id: "$reference_id",
                                rows: { $push: "$$ROOT" },
                                total: { $sum: 1 }
                            }
                        },

                        // skip reference_ids with only 1 PT entry
                        { $match: { total: { $gt: 1 } } },

                        // -----------------------------------------------------
                        // lookup remarks
                        // -----------------------------------------------------
                        {
                            $lookup: {
                                from: "tbl_remarks",
                                localField: "_id",
                                foreignField: "reference_id",
                                as: "remark_data"
                            }
                        },

                        // -----------------------------------------------------
                        // unwind rows to enrich individually
                        // -----------------------------------------------------
                        { $unwind: "$rows" },

                        // -----------------------------------------------------
                        // lookup crop for getCropName
                        // -----------------------------------------------------
                        {
                            $lookup: {
                                from: "tbl_smt_crops",
                                localField: "rows.selection.crop_id",
                                foreignField: "_id",
                                as: "crop_doc"
                            }
                        },

                        // -----------------------------------------------------
                        // add crop name + UID + image_path logic
                        // -----------------------------------------------------
                        {
                            $addFields: {

                                crop_name: {
                                    $ifNull: [
                                        { $arrayElemAt: ["$crop_doc.crop", 0] },
                                        ""
                                    ]
                                },

                                uid: {
                                    $cond: {
                                        if: { $eq: ["$rows.process_count", 1] },
                                        then: "$rows.selection.morphological_incidence_uid",
                                        else: {
                                            $cond: {
                                                if: { $eq: ["$rows.process_count", 2] },
                                                then: "$rows.selection.symptom_uid",
                                                else: {
                                                    $cond: {
                                                        if: { $eq: ["$rows.process_count", 3] },
                                                        then: "$rows.selection.symptom_uid",
                                                        else: "$rows.selection.stress_uid"
                                                    }
                                                }
                                            }
                                        }
                                    }
                                },

                                image_name: {
                                    $concat: [
                                        {
                                            $replaceAll: {
                                                input: { $ifNull: ["$uid", ""] },
                                                find: ".",
                                                replacement: "_"
                                            }
                                        },
                                        ".jpg"
                                    ]
                                },

                                // crop_cap: {
                                //     $concat: [
                                //         { $toUpper: { $substrCP: ["$crop_name", 0, 1] } },
                                //         {
                                //             $substrCP: [
                                //                 "$crop_name",
                                //                 1,
                                //                 {
                                //                     $subtract: [
                                //                         { $strLenCP: "$crop_name" },
                                //                         1
                                //                     ]
                                //                 }
                                //             ]
                                //         }
                                //     ]
                                // },

                                crop_cap: {
                                    $let: {
                                        vars: {
                                            cn: { $ifNull: ["$crop_name", ""] }
                                        },
                                        in: {
                                            $cond: {
                                                if: { $eq: ["$$cn", ""] },
                                                then: "",
                                                else: {
                                                    $concat: [
                                                        { $toUpper: { $substrCP: ["$$cn", 0, 1] } },
                                                        {
                                                            $substrCP: [
                                                                "$$cn",
                                                                1,
                                                                { $subtract: [ { $strLenCP: "$$cn" }, 1 ] }
                                                            ]
                                                        }
                                                    ]
                                                }
                                            }
                                        }
                                    }
                                },

                                image_path: {
                                    $cond: {
                                        if: { $eq: ["$uid", null] },
                                        then: null,
                                        else: {
                                            $concat: [
                                                BASE_URL,
                                                "/",
                                                "$crop_cap",
                                                "/",
                                                "$image_name"
                                            ]
                                        }
                                    }
                                }
                            }
                        },

                        // -----------------------------------------------------
                        // Build each PT selection entry via a switch
                        // -----------------------------------------------------
                        {
                            $addFields: {
                                rowObject: {
                                    selection: {
                                        $switch: {
                                            branches: [
                                                {
                                                    case: { $eq: ["$rows.process_count", 1] },
                                                    then: [
                                                        {
                                                            label: "Select plant part affected",
                                                            name: "$rows.selection.morphological_incidence",
                                                            localization: "$rows.selection.morphological_incidence_localization",
                                                            image: {
                                                                image_name: "$image_name",
                                                                image_path: "$image_path"
                                                            }
                                                        }
                                                    ]
                                                },
                                                {
                                                    case: { $eq: ["$rows.process_count", 2] },
                                                    then: [
                                                        {
                                                            label: "Select symptom",
                                                            name: "$rows.selection.symptom_name",
                                                            localization: "$rows.selection.symptom_localization",
                                                            image: {
                                                                image_name: "$image_name",
                                                                image_path: "$image_path"
                                                            }
                                                        }
                                                    ]
                                                },
                                                {
                                                    case: { $eq: ["$rows.process_count", 3] },
                                                    then: [
                                                        {
                                                            label: "Select Secondary symptom",
                                                            name: "$rows.selection.symptom_name",
                                                            localization: "$rows.selection.symptom_localization",
                                                            image: {
                                                                image_name: "$image_name",
                                                                image_path: "$image_path"
                                                            }
                                                        }
                                                    ]
                                                },
                                                {
                                                    case: { $eq: ["$rows.process_count", 4] },
                                                    then: [
                                                        {
                                                            label: "Most probable pest / disease",
                                                            name: "$rows.selection.stress_name",
                                                            localization: "$rows.selection.stress_localization",
                                                            image: {
                                                                image_name: "$image_name",
                                                                image_path: "$image_path"
                                                            }
                                                        }
                                                    ]
                                                },
                                                {
                                                    case: { $eq: ["$rows.process_count", 5] },
                                                    then: {
                                                        $map: {
                                                            input: "$rows.response_data.data",
                                                            as: "rm",
                                                            in: {
                                                                rm_name: "$$rm.remedial_measure_name",
                                                                rm_localization: "$$rm.remedial_measure_localization",
                                                                rm_brand_details: "$$rm.remedial_measure_brand_details"
                                                            }
                                                        }
                                                    }
                                                }
                                            ],
                                            default: []
                                        }
                                    },

                                    created_at: "$rows.created_at",
                                    updated_at: "$rows.updated_at",
                                    created_at_readable: "$rows.created_at_readable",
                                    updated_at_readable: "$rows.updated_at_readable",
                                    process_count: "$rows.process_count",

                                    lat_long: {
                                        $cond: [
                                            { $eq: ["$rows.process_count", 1] },
                                            "$rows.request_parameters.geo_coding",
                                            null
                                        ]
                                    },

                                    ch_refer_date: {
                                        $cond: [
                                            { $eq: ["$rows.process_count", 1] },
                                            "$rows.request_parameters.ch_refer_date",
                                            null
                                        ]
                                    },

                                    app_type: "$rows.app_type"
                                }
                            }
                        },

                        // -----------------------------------------------------
                        // group back all rowObject by reference_id
                        // -----------------------------------------------------
                        {
                            $group: {
                                _id: "$_id",
                                items: { $push: "$rowObject" },
                                remark_data: { $first: "$remark_data" }
                            }
                        },

                        // -----------------------------------------------------
                        // build final sub-object
                        // -----------------------------------------------------
                        {
                            $addFields: {

                                pt_data: {
                                    $filter: {
                                        input: "$items",
                                        as: "it",
                                        cond: { $gt: [{ $size: "$$it.selection" }, 0] }
                                    }
                                },

                                date: {
                                    $first: {
                                        $map: {
                                            input: "$items",
                                            as: "x",
                                            in: {
                                                $dateToString: {
                                                    format: "%Y-%m-%d",
                                                    date: "$$x.created_at"
                                                }
                                            }
                                        }
                                    }
                                },

                                lat_long: {
                                    $first: {
                                        $filter: {
                                            input: "$items",
                                            as: "x",
                                            cond: { $ne: ["$$x.lat_long", null] }
                                        }
                                    }
                                },

                                ch_refer_date: {
                                    $first: {
                                        $filter: {
                                            input: "$items",
                                            as: "x",
                                            cond: { $ne: ["$$x.ch_refer_date", null] }
                                        }
                                    }
                                },

                                app_type: {
                                    $first: {
                                        $filter: {
                                            input: "$items",
                                            as: "x",
                                            cond: { $ne: ["$$x.app_type", null] }
                                        }
                                    }
                                }
                            }
                        },

                        {
                            $addFields: {
                                pt_data: {
                                    $sortArray: {
                                        input: "$pt_data",
                                        sortBy: { process_count: 1 }
                                    }
                                }
                            }
                        },

                        // unwrap embedded lat_long/app_type objects
                        {
                            $project: {
                                _id: 0,
                                reference_id: "$_id",
                                date: 1,
                                pt_data: 1,
                                lat_long: "$lat_long.lat_long",
                                ch_refer_date: "$ch_refer_date.ch_refer_date",
                                app_type: "$app_type.app_type",
                                remark_data: 1
                            }
                        },

                        // final sort by date desc
                        { $sort: { date: -1 } }
                    ]
                }
            },

            // ---------------------------------------------------------
            // 3) unwrap facet results
            // ---------------------------------------------------------
            {
                $project: {
                    date_slider: {
                        $ifNull: [
                            { $arrayElemAt: ["$date_slider.dates", 0] },
                            []
                        ]
                    },
                    main_resp: "$main"
                }
            }
        ];

        const result = await smtProcessTransactionModel.aggregate(pipeline);

        const main_obj = {
            app_crop_id,
            date_slider: result[0]?.date_slider || [],
            main_resp: result[0]?.main_resp || []
        };

        let filtered_resp = main_obj.main_resp.filter(item => item.pt_data.length > 0 || item.remark_data.length > 0);
        
        // PREVIOUS CODE - Simple sorting (commented out)
        // filtered_resp.sort((a, b) => {
        //     const dateA = new Date(a.pt_data[0].created_at);
        //     const dateB = new Date(b.pt_data[0].created_at);
        //     return dateB - dateA;  // Reverse the order to get the most recent first
        // });
        
        // NEW CODE: Enhanced sorting with fallback logic for date-wise descending order
        filtered_resp.sort((a, b) => {
            // Get the most recent date from pt_data or fallback to date field
            let dateA, dateB;
            
            if (a.pt_data && a.pt_data.length > 0) {
                dateA = new Date(a.pt_data[0].created_at);
            } else if (a.date) {
                dateA = new Date(a.date);
            } else {
                dateA = new Date(0); // Fallback to epoch time
            }
            
            if (b.pt_data && b.pt_data.length > 0) {
                dateB = new Date(b.pt_data[0].created_at);
            } else if (b.date) {
                dateB = new Date(b.date);
            } else {
                dateB = new Date(0); // Fallback to epoch time
            }
            
            return dateB - dateA; // Descending order (most recent first)
        });

        main_obj.main_resp = filtered_resp;

        res.status(200).json({ success: true, data: main_obj });

    } catch (error) {
        res.status(400).json({ success: false, error_message: error.message });
    }
};

const getPtRemarksDataByCropId_OLD = async(req, res) => {
    try {
        const { app_crop_id } = req.params;
        const today = new Date().toISOString();
        let { filter = `2017-01-01T00:00:00.000Z,${today}` } = req.query;

        if (!filter.includes(",")) filter = `2017-01-01T00:00:00.000Z,${today}`;
        const [startDate, endDate] = filter.split(",");

        const dateStart = new Date(startDate);
        const dateEnd = new Date(endDate);

        let main_obj = {
            app_crop_id,
            date_slider: [],
            main_resp: []
        };

        // ================================================================
        // STEP 1: Fetch ALL PT data (1 query only)
        // ================================================================
        const ptData = await smtProcessTransactionModel.find({
            app_crop_id,
            reference_id: { $nin: [null, ""] },
            created_at: { $gte: dateStart, $lte: dateEnd }
        }).lean().sort({ process_count: 1, created_at: 1 });

        if (!ptData.length) {
            return res.status(200).json({ success: true, data: main_obj });
        }

        // ================================================================
        // STEP 2: Build date slider + refGroups in ONE iteration
        // ================================================================
        const dateSet = new Set();
        const refGroups = new Map();

        ptData.forEach(item => {
            if (item.process_count === 2) {
                dateSet.add(item.created_at.toISOString().substring(0, 10));
            }

            if (!refGroups.has(item.reference_id)) {
                refGroups.set(item.reference_id, []);
            }
            refGroups.get(item.reference_id).push(item);
        });

        main_obj.date_slider = Array.from(dateSet).sort((a, b) => new Date(b) - new Date(a));

        // ================================================================
        // STEP 3: Bulk fetch REMARK data (1 query only)
        // ================================================================
        const refIds = Array.from(refGroups.keys());

        const allRemarks = await remarkModel.find({
            app_crop_id,
            reference_id: { $in: refIds },
            created_at: { $gte: dateStart, $lte: dateEnd }
        }).lean();

        const remarkGroups = allRemarks.reduce((acc, r) => {
            if (!acc[r.reference_id]) acc[r.reference_id] = [];
            acc[r.reference_id].push(r);
            return acc;
        }, {});

        // ================================================================
        // STEP 4: Collect all unique (crop_id, uid) pairs
        // ================================================================
        const cropUidSet = new Set();

        ptData.forEach(pt => {
            if (pt.selection) {
                const uid =
                    pt.selection.morphological_incidence_uid ||
                    pt.selection.symptom_uid ||
                    pt.selection.stress_uid;

                if (uid) {
                    const key = `${pt.selection.crop_id}_${uid}`;
                    cropUidSet.add(key);
                }
            }
        });

        // ================================================================
        // STEP 5: Bulk getCropName for all unique pairs (no multiple awaits)
        // ================================================================
        const cropNameCache = new Map();

        await Promise.all(
            Array.from(cropUidSet).map(async key => {
                const [crop_id, uid] = key.split("_");
                const data = await getCropName(crop_id, uid);
                cropNameCache.set(key, data);
            })
        );

        const getCached = (crop_id, uid) => {
            return cropNameCache.get(`${crop_id}_${uid}`) || null;
        };

        // ================================================================
        // STEP 6: Build main_resp (fast, no awaits inside)
        // ================================================================
        main_obj.main_resp = Array.from(refGroups.entries()).map(([ref_id, records]) => {

            if (records.length <= 1) return null;

            const sub = {
                date: "",
                reference_id: ref_id,
                lat_long: "",
                ch_refer_date: "",
                app_type: records[0].app_type || null,
                pt_data: [],
                remark_data: remarkGroups[ref_id] || []
            };

            const dateSet2 = new Set();

            records.forEach(pt => {
                dateSet2.add(pt.created_at.toISOString().substring(0, 10));

                if (!pt.selection) return;

                const crop_id = pt.selection.crop_id;
                const uid =
                    pt.selection.morphological_incidence_uid ||
                    pt.selection.symptom_uid ||
                    pt.selection.stress_uid;

                const image_data = uid ? getCached(crop_id, uid) : null;

                let sel = [];

                switch (pt.process_count) {
                    case 1:
                        sub.lat_long = pt.request_parameters?.geo_coding || null;
                        sub.ch_refer_date = pt.request_parameters?.ch_refer_date || null;

                        sel.push({
                            label: "Select plant part affected",
                            name: pt.selection.morphological_incidence,
                            localization: pt.selection.morphological_incidence_localization,
                            image: image_data
                        });
                        break;

                    case 2:
                        sel.push({
                            label: "Select symptom",
                            name: pt.selection.symptom_name,
                            localization: pt.selection.symptom_localization,
                            image: image_data
                        });
                        break;

                    case 3:
                        sel.push({
                            label: "Select Secondary symptom",
                            name: pt.selection.symptom_name,
                            localization: pt.selection.symptom_localization,
                            image: image_data
                        });
                        break;

                    case 4:
                        sel.push({
                            label: "Most probable pest / disease",
                            name: pt.selection.stress_name,
                            localization: pt.selection.stress_localization,
                            image: image_data
                        });
                        break;

                    case 5:
                        pt.response_data.data.forEach(rm => {
                            sel.push({
                                rm_name: rm.remedial_measure_name,
                                rm_localization: rm.remedial_measure_localization,
                                rm_brand_details: rm.remedial_measure_brand_details
                            });
                        });
                        break;
                }

                if (sel.length) {
                    sub.pt_data.push({
                        selection: sel,
                        created_at: pt.created_at,
                        updated_at: pt.updated_at,
                        created_at_readable: pt.created_at_readable,
                        updated_at_readable: pt.updated_at_readable,
                        process_count: pt.process_count
                    });
                }
            });

            sub.pt_data.sort((a, b) => a.process_count - b.process_count);
            sub.date = Array.from(dateSet2)[0];

            return sub.pt_data.length || sub.remark_data.length ? sub : null;
        })
        .filter(Boolean);

        // ================================================================
        // STEP 7: Final sort
        // ================================================================
        main_obj.main_resp.sort((a, b) => {
            const dateA = new Date(a.pt_data?.[0]?.created_at || a.date || 0);
            const dateB = new Date(b.pt_data?.[0]?.created_at || b.date || 0);
            return dateB - dateA;
        });

        res.status(200).json({ success: true, data: main_obj });

    } catch (error) {
        res.status(400).json({ success: false, error_message: error.message });
    }
};

const getPtRemarksDataByCropId_OLD_13112025 = async(req, res) => {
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
            // process_count: 1, 
            process_count: 2, 
            reference_id: { $ne: null, $ne: "" },
            created_at: { $gte: new Date(startDate), $lte: new Date(endDate) } 
        }, 'created_at');
        // const get_unique_dates = await smtProcessTransactionModel.aggregate(pipeline);

        const createdDates = [...new Set(get_unique_dates.map(item => moment(item.created_at).format('YYYY-MM-DD')))];

        // PREVIOUS CODE - No sorting applied (commented out)
        // main_obj.date_slider = createdDates;
        
        // NEW CODE: Sort date slider in descending order (most recent first)
        main_obj.date_slider = createdDates.sort((a, b) => new Date(b) - new Date(a));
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
            // reference_id: { $nin: [null, ""] },
            reference_id: { $exists: true, $ne: "" },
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

            const refPtCount = await smtProcessTransactionModel.countDocuments({ app_crop_id, reference_id: ref_id });
            
            if(refPtCount > 1) {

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
            }
        }));
        // =========================================================================
        // END : MAIN RESP
        // =========================================================================

        let filtered_resp = main_obj.main_resp.filter(item => item.pt_data.length > 0 || item.remark_data.length > 0);
        
        // PREVIOUS CODE - Simple sorting (commented out)
        // filtered_resp.sort((a, b) => {
        //     const dateA = new Date(a.pt_data[0].created_at);
        //     const dateB = new Date(b.pt_data[0].created_at);
        //     return dateB - dateA;  // Reverse the order to get the most recent first
        // });
        
        // NEW CODE: Enhanced sorting with fallback logic for date-wise descending order
        filtered_resp.sort((a, b) => {
            // Get the most recent date from pt_data or fallback to date field
            let dateA, dateB;
            
            if (a.pt_data && a.pt_data.length > 0) {
                dateA = new Date(a.pt_data[0].created_at);
            } else if (a.date) {
                dateA = new Date(a.date);
            } else {
                dateA = new Date(0); // Fallback to epoch time
            }
            
            if (b.pt_data && b.pt_data.length > 0) {
                dateB = new Date(b.pt_data[0].created_at);
            } else if (b.date) {
                dateB = new Date(b.date);
            } else {
                dateB = new Date(0); // Fallback to epoch time
            }
            
            return dateB - dateA; // Descending order (most recent first)
        });

        main_obj.main_resp = filtered_resp;

        res.status(200).json({ success: true, data: main_obj });
        // res.render('index_pt_remark_by_crop_id', { app_crop_id, data: main_obj.main_resp });

    } catch (error) {
        res.status(400).json({ success: false, error_message: error.message });
        res.end();
    }
};

const getPtRemarksDataByCropId_OLD_16102025 = async(req, res) => {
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

        // PREVIOUS CODE - No sorting applied (commented out)
        // main_obj.date_slider = createdDates;
        
        // NEW CODE: Sort date slider in descending order (most recent first)
        main_obj.date_slider = createdDates.sort((a, b) => new Date(b) - new Date(a));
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

            const refPtCount = await smtProcessTransactionModel.countDocuments({ app_crop_id, reference_id: ref_id });
            
            if(refPtCount > 1) {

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
            }
        }));
        // =========================================================================
        // END : MAIN RESP
        // =========================================================================

        let filtered_resp = main_obj.main_resp.filter(item => item.pt_data.length > 0 || item.remark_data.length > 0);
        
        // PREVIOUS CODE - Simple sorting (commented out)
        // filtered_resp.sort((a, b) => {
        //     const dateA = new Date(a.pt_data[0].created_at);
        //     const dateB = new Date(b.pt_data[0].created_at);
        //     return dateB - dateA;  // Reverse the order to get the most recent first
        // });
        
        // NEW CODE: Enhanced sorting with fallback logic for date-wise descending order
        filtered_resp.sort((a, b) => {
            // Get the most recent date from pt_data or fallback to date field
            let dateA, dateB;
            
            if (a.pt_data && a.pt_data.length > 0) {
                dateA = new Date(a.pt_data[0].created_at);
            } else if (a.date) {
                dateA = new Date(a.date);
            } else {
                dateA = new Date(0); // Fallback to epoch time
            }
            
            if (b.pt_data && b.pt_data.length > 0) {
                dateB = new Date(b.pt_data[0].created_at);
            } else if (b.date) {
                dateB = new Date(b.date);
            } else {
                dateB = new Date(0); // Fallback to epoch time
            }
            
            return dateB - dateA; // Descending order (most recent first)
        });

        main_obj.main_resp = filtered_resp;

        res.status(200).json({ success: true, data: main_obj });
        // res.render('index_pt_remark_by_crop_id', { app_crop_id, data: main_obj.main_resp });

    } catch (error) {
        res.status(400).json({ success: false, error_message: error.message });
        res.end();
    }
};

const getPtRemarksDataByCropId_OLD_29072025 = async(req, res) => {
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

            const refPtCount = await smtProcessTransactionModel.countDocuments({ app_crop_id, reference_id: ref_id });

            if(refPtCount > 1) {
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

            }

        }));
        // =========================================================================
        // END : MAIN RESP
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

            const refPtCount = await smtProcessTransactionModel.countDocuments({ app_crop_id, reference_id: ref_id });

            if(refPtCount > 1) {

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
            }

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
        
                    const refPtCount = await smtProcessTransactionModel.countDocuments({ app_crop_id, reference_id: ref_id });

                    if(refPtCount > 1) {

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
                    }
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

            const refPtCount = await smtProcessTransactionModel.countDocuments({ app_crop_id, reference_id: ref_id });

            if(refPtCount > 1) {
                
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
    
                        let resp_data = pt_item.response_data?.data;
                        if (Array.isArray(resp_data)) {
                            resp_data.map((rm_item) => {
                                let rm_obj = {
                                    rm_name: rm_item.remedial_measure_name,
                                    rm_localization: rm_item.remedial_measure_localization,
                                    rm_brand_details: []
                                };
                                if (Array.isArray(rm_item.remedial_measure_brand_details)) {
                                    rm_item.remedial_measure_brand_details.map((rm_brand_item) => {
                                        let rm_brand_obj = {
                                            rm_brand_name: rm_brand_item.brand_name,
                                            rm_brand_localization: rm_brand_item.brand_localization,
                                            rm_brand_image: rm_brand_item.brand_image
                                        };
                                        rm_obj.rm_brand_details.push(rm_brand_obj);
                                    });
                                }
                                selection_data.push(rm_obj);
                            });
                        }
    
                    }
    
                    if (selection_data.length) {
    
                        let pt_data_obj = {
                            selection: selection_data,
                            request: pt_item.request_parameters,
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
            }

        }));

        let filtered_resp = main_obj.main_resp.filter(item => item.pt_data.length > 0 || item.remark_data.length > 0);
        
        // PREVIOUS CODE - Simple sorting (commented out)
        // filtered_resp.sort((a, b) => {
        //     const dateA = new Date(a.pt_data[0].created_at);
        //     const dateB = new Date(b.pt_data[0].created_at);
        //     return dateB - dateA;  // Reverse the order to get the most recent first
        // });
        
        // NEW CODE: Enhanced sorting with fallback logic for date-wise descending order
        filtered_resp.sort((a, b) => {
            // Get the most recent date from pt_data or fallback to date field
            let dateA, dateB;
            
            if (a.pt_data && a.pt_data.length > 0) {
                dateA = new Date(a.pt_data[0].created_at);
            } else if (a.date) {
                dateA = new Date(a.date);
            } else {
                dateA = new Date(0); // Fallback to epoch time
            }
            
            if (b.pt_data && b.pt_data.length > 0) {
                dateB = new Date(b.pt_data[0].created_at);
            } else if (b.date) {
                dateB = new Date(b.date);
            } else {
                dateB = new Date(0); // Fallback to epoch time
            }
            
            return dateB - dateA; // Descending order (most recent first)
        });

        main_obj.main_resp = filtered_resp;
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

const getPtRemarksDataByCropIdWithPagination_OLD_10112026 = async(req, res) => {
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

            const refPtCount = await smtProcessTransactionModel.countDocuments({ app_crop_id, reference_id: ref_id });

            if(refPtCount > 1) {
                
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
                            request: pt_item.request_parameters,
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
            }

        }));

        let filtered_resp = main_obj.main_resp.filter(item => item.pt_data.length > 0 || item.remark_data.length > 0);
        
        // PREVIOUS CODE - Simple sorting (commented out)
        // filtered_resp.sort((a, b) => {
        //     const dateA = new Date(a.pt_data[0].created_at);
        //     const dateB = new Date(b.pt_data[0].created_at);
        //     return dateB - dateA;  // Reverse the order to get the most recent first
        // });
        
        // NEW CODE: Enhanced sorting with fallback logic for date-wise descending order
        filtered_resp.sort((a, b) => {
            // Get the most recent date from pt_data or fallback to date field
            let dateA, dateB;
            
            if (a.pt_data && a.pt_data.length > 0) {
                dateA = new Date(a.pt_data[0].created_at);
            } else if (a.date) {
                dateA = new Date(a.date);
            } else {
                dateA = new Date(0); // Fallback to epoch time
            }
            
            if (b.pt_data && b.pt_data.length > 0) {
                dateB = new Date(b.pt_data[0].created_at);
            } else if (b.date) {
                dateB = new Date(b.date);
            } else {
                dateB = new Date(0); // Fallback to epoch time
            }
            
            return dateB - dateA; // Descending order (most recent first)
        });

        main_obj.main_resp = filtered_resp;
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
    getOrgSmtData,
    getOnlyDatesOfPtRemarksData
};