const { smtProcessTransactionModel, smtSymptomsModel, smtStressModel, smtRemedialMeasureModel } = require("../models/index.js");
// const mysqlPool = require('../index.js'); // Import MySQL pool properly
// const { mysqlPool } = require('../index.js'); // ✅ Import MySQL pool correctly
const { mysqlPool } = require('../mysql_config.js'); // ✅ Import MySQL pool correctly

const getAllCropIds = async(req, res) => {

    const today = new Date().toISOString();
    const date_range = `2017-01-01T00:00:00.000Z,${today}`;

    let date_slider = [];

    const { filter = date_range } = req.query;

    // =====================================================
    // START : Handle subAccountIds parameter [Code added by Prathamesh on 01102025]
    // =====================================================
    let userIds = [];
    
    if (req.query.subAccountIds) {
        userIds = Array.isArray(req.query.subAccountIds) 
            ? req.query.subAccountIds.map(id => id.trim()) 
            : req.query.subAccountIds.split(',').map(id => id.trim());
    }
    // =====================================================
    // END : Handle subAccountIds parameter [Code added by Prathamesh on 01102025]
    // =====================================================

    try {

        const [startDate, endDate] = filter.includes(",") ? filter.split(",") : date_range.split(",");

        // =====================================================
        // START : Getting Unique Dates 
        // =====================================================
        const start = new Date(startDate);
        const end = new Date(endDate);
        
        const uniqueDates = await smtProcessTransactionModel.aggregate([
            {
                $match: {
                    reference_id: { $exists: true, $ne: "" },
                    process_count: 2,
                    created_at: { $gte: start, $lte: end }
                }
            },
            {
                $group: {
                    _id: {
                        $dateToString: {
                            format: "%Y-%m-%d",
                            date: "$created_at"
                        }
                    }
                }
            },
            {
                $sort: {
                    _id: -1
                }
            },
            {
                $project: {
                    _id: 0,
                    date: "$_id"
                }
            }
        ]);

        date_slider = uniqueDates.map(i => i.date);
        // =====================================================
        // END : Getting Unique Dates 
        // =====================================================

        // =====================================================
        // 1. AGGREGATION: Filter crops with at least 2 entries per reference_id
        // =====================================================
        const filteredData = await smtProcessTransactionModel.aggregate([
            { 
                $match: { 
                    created_at: { $gte: new Date(startDate), $lte: new Date(endDate) },
                    reference_id: { $exists: true, $ne: "" }
                } 
            },
            {
                // Group by app_crop_id AND reference_id to count steps
                $group: {
                    _id: { 
                        app_crop_id: "$app_crop_id", 
                        ref: "$reference_id" 
                    },
                    count: { $sum: 1 }
                }
            },
            {
                // Yaha hum 'count < 2' ko filter out kar rahe hain (Same as your other controller)
                $match: { count: { $gte: 2 } }
            },
            {
                // Ab sirf app_crop_id bachaao
                $group: {
                    _id: null,
                    all_crop_ids: { $addToSet: { $toInt: "$_id.app_crop_id" } }
                }
            }
        ]);

        const cropIds = filteredData[0]?.all_crop_ids || [];
        if (cropIds.length === 0) {
            return res.status(200).json({ success: true, data: [], org_data: [], farmer_data: [] });
        }

        const cropIdsString = cropIds.join(",");

        // =====================================================
        // 2. MYSQL: Organization and Farmer Data
        // =====================================================
        let orgWhereClause = `t1.cfa_id IN (${cropIdsString})`;
        if (userIds.length > 0) {
            orgWhereClause += ` AND t3.in_charge_user IN (${userIds.map(id => `'${id}'`).join(',')})`;
        }

        const [org_data] = await mysqlPool.query(`
            SELECT DISTINCT t1.org_id, t2.org_name, COUNT(DISTINCT t1.fmr_id) as farmer_count
            FROM crop_farmer_allocation AS t1 
            INNER JOIN organizations AS t2 ON t1.org_id = t2.org_id 
            INNER JOIN crop_plan_allocation AS t3 ON t1.cpa_id = t3.cpa_id
            WHERE ${orgWhereClause}
            GROUP BY t1.org_id, t2.org_name
        `);

        const farmer_data = await Promise.all(
            org_data.map(async (org_item) => {
                let fmrWhereClause = `t1.org_id = ${org_item.org_id} AND t1.cfa_id IN (${cropIdsString})`;
                if (userIds.length > 0) {
                    fmrWhereClause += ` AND t4.in_charge_user IN (${userIds.map(id => `'${id}'`).join(',')})`;
                }

                const [fmr_list] = await mysqlPool.query(`
                    SELECT 
                        t1.fmr_id AS farmer_id, 
                        GROUP_CONCAT(DISTINCT t1.cfa_id ORDER BY t1.cfa_id SEPARATOR ',') AS app_crop_ids, 
                        t3.first_name, t3.last_name, t3.mobile_number, t2.org_name 
                    FROM crop_farmer_allocation AS t1 
                    INNER JOIN organizations AS t2 ON t1.org_id = t2.org_id 
                    INNER JOIN farmer AS t3 ON t1.fmr_id = t3.fmr_id 
                    INNER JOIN crop_plan_allocation AS t4 ON t1.cpa_id = t4.cpa_id
                    WHERE ${fmrWhereClause}
                    GROUP BY t1.fmr_id, t3.first_name, t3.last_name, t3.mobile_number, t2.org_name;
                `); 

                // Process invocation counts for each farmer
                for (const farmer of fmr_list) {
                    const individual_ids = farmer.app_crop_ids.split(',').map(String);
                    
                    farmer.app_crop_ids_with_invocation_counts = await Promise.all(
                        individual_ids.map(async (acid) => {
                            // Wahi logic: Reference ID grouping with count >= 2
                            const pt_agg = await smtProcessTransactionModel.aggregate([
                                { 
                                    $match: { 
                                        app_crop_id: acid,
                                        reference_id: { $exists: true, $ne: "" },
                                        created_at: { $gte: new Date(startDate), $lte: new Date(endDate) }
                                    } 
                                },
                                { $group: { _id: "$reference_id", steps: { $sum: 1 } } },
                                { $match: { steps: { $gte: 2 } } },
                                { $count: "total" }
                            ]);

                            return {
                                app_crop_id: acid,
                                invocation_count: pt_agg[0]?.total || 0
                            };
                        })
                    );
                    // Filter out crop IDs that have 0 invocation count after applying >= 2 logic
                    farmer.app_crop_ids_with_invocation_counts = farmer.app_crop_ids_with_invocation_counts.filter(i => i.invocation_count > 0);
                    farmer.app_crop_ids = farmer.app_crop_ids_with_invocation_counts.map(i => Number(i.app_crop_id));
                }

                return {
                    org_id: org_item.org_id,
                    org_name: org_item.org_name,
                    fmr_data: fmr_list.filter(f => f.app_crop_ids.length > 0) // Only show farmers who have valid crops
                };
            })
        );

        res.status(200).json({
            success: true, 
            data: cropIds, 
            date_slider : date_slider,
            org_data, 
            farmer_data: farmer_data.filter(o => o.fmr_data.length > 0), 
            startDate, 
            endDate
        });
    } catch (error) {
        res.status(500).json({success: false, error_message: error.message});
    }

};

const getAllCropIds_OLD_16032026 = async(req, res) => {

    const today = new Date().toISOString();
    const date_range = `2017-01-01T00:00:00.000Z,${today}`;

    const { filter = date_range } = req.query;

    // =====================================================
    // START : Handle subAccountIds parameter [Code added by Prathamesh on 01102025]
    // =====================================================
    let userIds = [];
    
    if (req.query.subAccountIds) {
        if (Array.isArray(req.query.subAccountIds)) {
            // Case: ?subAccountIds=102&subAccountIds=103&subAccountIds=104
            userIds = req.query.subAccountIds.map(id => id.trim());
        } else {
            // Case: ?subAccountIds=102,103,104
            userIds = req.query.subAccountIds.split(',').map(id => id.trim());
        }
    }
    // =====================================================
    // END : Handle subAccountIds parameter [Code added by Prathamesh on 01102025]
    // =====================================================

    try {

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

        let orgWhereClause = `t1.cfa_id IN (${cropIdsString})`;
        if (userIds.length > 0) {
            orgWhereClause += ` AND t3.in_charge_user IN (${userIds.map(id => `'${id}'`).join(',')})`;
        }
        const [org_data] = await mysqlPool.query(`
            select distinct t1.org_id, t2.org_name, COUNT(DISTINCT t1.fmr_id) as farmer_count
            from crop_farmer_allocation AS t1 INNER JOIN organizations AS t2
                ON t1.org_id = t2.org_id INNER JOIN crop_plan_allocation AS t3
                ON t1.cpa_id = t3.cpa_id
            where ${orgWhereClause}
            GROUP BY t1.org_id, t2.org_name
        `);

        const farmer_data = await Promise.all(
            org_data.map(async (org_item) => {
                let fmrWhereClause = `t1.org_id = ${org_item.org_id} AND t1.cfa_id IN (${cropIdsString})`;
                if (userIds.length > 0) {
                    fmrWhereClause += ` AND t4.in_charge_user IN (${userIds.map(id => `'${id}'`).join(',')})`;
                }
                const [fmr_data] = await mysqlPool.query(`
                    SELECT 
                        t1.fmr_id AS farmer_id, 
                        GROUP_CONCAT(DISTINCT t1.cfa_id ORDER BY t1.cfa_id SEPARATOR ', ') AS app_crop_ids, 
                        t3.first_name, 
                        t3.last_name, 
                        t3.mobile_number, 
                        t2.org_name 
                    FROM crop_farmer_allocation AS t1 INNER JOIN organizations AS t2 
                        ON t1.org_id = t2.org_id INNER JOIN farmer AS t3 
                        ON t1.fmr_id = t3.fmr_id INNER JOIN crop_plan_allocation AS t4
                        ON t1.cpa_id = t4.cpa_id
                    WHERE ${fmrWhereClause}
                    GROUP BY t1.fmr_id, t3.first_name, t3.last_name, t3.mobile_number, t2.org_name;
                `); 

                // Convert app_crop_ids to an array
                for (const farmer of fmr_data) {
                    farmer.app_crop_ids = farmer.app_crop_ids ? farmer.app_crop_ids.split(', ').map(Number) : [];

                    // Fetch invocation counts for each crop ID
                    farmer.app_crop_ids_with_invocation_counts = await Promise.all(
                        farmer.app_crop_ids.map(async (app_crop_id) => {
                            const get_pt_data = await smtProcessTransactionModel.find({ 
                                app_crop_id, 
                                reference_id: { $ne: null, $ne: "" },
                                created_at: { $gte: new Date(startDate), $lte: new Date(endDate) } 
                            }).sort({ process_count: 1, created_at: 1 });
                            const unique_ref_ids = [...new Set(get_pt_data.map(item => item.reference_id))];
                            return {
                                app_crop_id: app_crop_id.toString(),
                                invocation_count: unique_ref_ids.length
                            };
                        })
                    );
                }
                return {
                    org_id: org_item.org_id,
                    org_name: org_item.org_name,
                    fmr_data: fmr_data
                };
            })
        );

        res.status(200).json({success: true, data: getAllCropIds[0].data, org_data, farmer_data, startDate, endDate});
    } catch (error) {
        res.status(500).json({success: false, error_message: error.message});
    }

};

const getAllCropIds_OLD_01102025 = async(req, res) => {

    const today = new Date().toISOString();
    const date_range = `2017-01-01T00:00:00.000Z,${today}`;

    const { filter = date_range } = req.query;

    try {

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

        const [org_data] = await mysqlPool.query(`
            select distinct t1.org_id, t2.org_name, COUNT(DISTINCT t1.fmr_id) as farmer_count
            from crop_farmer_allocation AS t1 INNER JOIN organizations AS t2
                ON t1.org_id = t2.org_id
            where t1.cfa_id IN (${cropIdsString})
            GROUP BY t1.org_id, t2.org_name
        `);

        const farmer_data = await Promise.all(
            org_data.map(async (org_item) => {
                const [fmr_data] = await mysqlPool.query(`
                    SELECT 
                        t1.fmr_id AS farmer_id, 
                        GROUP_CONCAT(DISTINCT t1.cfa_id ORDER BY t1.cfa_id SEPARATOR ', ') AS app_crop_ids, 
                        t3.first_name, 
                        t3.last_name, 
                        t3.mobile_number, 
                        t2.org_name 
                    FROM crop_farmer_allocation AS t1 
                    INNER JOIN organizations AS t2 ON t1.org_id = t2.org_id 
                    INNER JOIN farmer AS t3 ON t1.fmr_id = t3.fmr_id 
                    WHERE t1.org_id = ${org_item.org_id} 
                    AND t1.cfa_id IN (${cropIdsString})
                    GROUP BY t1.fmr_id, t3.first_name, t3.last_name, t3.mobile_number, t2.org_name;
                `); 

                // Convert app_crop_ids to an array
                for (const farmer of fmr_data) {
                    farmer.app_crop_ids = farmer.app_crop_ids ? farmer.app_crop_ids.split(', ').map(Number) : [];

                    // Fetch invocation counts for each crop ID
                    farmer.app_crop_ids_with_invocation_counts = await Promise.all(
                        farmer.app_crop_ids.map(async (app_crop_id) => {
                            const get_pt_data = await smtProcessTransactionModel.find({ 
                                app_crop_id, 
                                reference_id: { $ne: null, $ne: "" },
                                created_at: { $gte: new Date(startDate), $lte: new Date(endDate) }  
                            }).sort({ process_count: 1, created_at: 1 });

                            const unique_ref_ids = [...new Set(get_pt_data.map(item => item.reference_id))];
                            
                            return {
                                app_crop_id: app_crop_id.toString(),
                                invocation_count: unique_ref_ids.length
                            };
                        })
                    );
                }
        
                return {
                    org_id: org_item.org_id,
                    org_name: org_item.org_name,
                    fmr_data: fmr_data
                };
            })
        );

        // for (let index = 0; index < farmer_data.length; index++) {
        //     const { fmr_data } = farmer_data[index];
        //     for (let index1 = 0; index1 < fmr_data.length; index1++) {
        //         const { app_crop_ids } = fmr_data[index1];
        //         for (let index2 = 0; index2 < app_crop_ids.length; index2++) {
        //             const app_crop_id = app_crop_ids[index2];
                    
        //             const get_pt_data = await smtProcessTransactionModel.find({ app_crop_id, reference_id: { $ne: null, $ne: "" } }).sort({ process_count: 1, created_at: 1 });
        //             const unique_ref_ids = [...new Set(get_pt_data.map(item => item.reference_id))]; // Get unique ref_ids 
        
        //             console.log('unique_ref_ids : ', unique_ref_ids, 'app_crop_id: ', app_crop_id, 'Invocation Count : ', unique_ref_ids.length);                
        //         }                
        //     }            
        // } 

        res.status(200).json({success: true, data: getAllCropIds[0].data, org_data, farmer_data, startDate, endDate});
    } catch (error) {
        res.status(500).json({success: false, error_message: error.message});
    }

};

const getAllCropIds_OLD_24032025 = async(req, res) => {

    const today = new Date().toISOString();
    const date_range = `2017-01-01T00:00:00.000Z,${today}`;

    const { filter = date_range } = req.query;

    try {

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

        const [org_data] = await mysqlPool.query(`
            select distinct t1.org_id, t2.org_name, COUNT(t1.fmr_id) as farmer_count
            from crop_farmer_allocation AS t1 INNER JOIN organizations AS t2
                ON t1.org_id = t2.org_id
            where t1.cfa_id IN (${cropIdsString})
            GROUP BY t1.org_id, t2.org_name
        `);
        
        const farmer_data = [];

        for (let index = 0; index < org_data.length; index++) {
            const org_item = org_data[index];
            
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
                WHERE t1.org_id = ${org_item.org_id} 
                AND t1.cfa_id IN (${cropIdsString})
                GROUP BY t1.fmr_id, t3.first_name, t3.last_name, t3.mobile_number, t2.org_name;                
            `); 
                // select t1.cfa_id AS app_crop_id, t1.fmr_id AS farmer_id, t3.first_name, t3. last_name, t3.mobile_number, t2.org_name 
                // from crop_farmer_allocation AS t1 inner join organizations AS t2
                //     ON t1.org_id = t2.org_id inner join farmer AS t3
                //     ON t1.fmr_id = t3.fmr_id
                // where t1.org_id = ${org_item.org_id}
                //     AND t1.cfa_id in (${cropIdsString})    

            const fmr_obj = {
                org_id : org_item.org_id,
                org_name : org_item.org_name,
                farmer_data: fmr_data
            }

            farmer_data.push(fmr_obj);
        }

        res.status(200).json({success: true, data: getAllCropIds[0].data, org_data, farmer_data, startDate, endDate});
    } catch (error) {
        res.status(500).json({success: false, error_message: error.message});
    }

};

const getSymptomsStressRmData = async(req, res) => {
    try {

        /*
            1] Get crop_id from query params
            2] Get primary symptoms for that crop_id
            3] For each primary symptom, get secondary symptoms
            4] For each secondary symptom, get stresses
            5] For each stress, get remedial measures
        */ 

        const { crop_id } = req.query;

        if (!crop_id) {
            return res.status(400).json({ success: false, message: "crop_id is required" });
        }

        const primarySymptoms = await smtSymptomsModel.find({
            crop_id,
            $or: [{ parent_id: null }, { parent_id: "" }]
        }).lean();

        let responseData = [];

        for (const primary of primarySymptoms) {

            // ⭐ SELECTED FIELDS FROM PRIMARY SYMPTOM
            const selectedPrimary = {
                _id: primary._id,
                symptom_name: primary.symptom_name,
                symptom_uid: primary.symptom_uid,
                primary_phenostage_id: primary.primary_phenostage_id
                // 👇 Add / remove your fields here
            };

            const secondarySymptoms = await smtSymptomsModel.find({
                parent_id: String(primary._id)
            }).lean();

            let secondaryList = [];

            for (const sec of secondarySymptoms) {

                // ⭐ SELECTED FIELDS FROM SECONDARY SYMPTOM
                const selectedSecondary = {
                    _id: sec._id,
                    symptom_name: sec.symptom_name,
                    symptom_uid: sec.symptom_uid,
                    secondary_phenostage_id: sec.secondary_phenostage_id
                    // 👇 Add / remove more fields here
                };

                const stresses = await smtStressModel.find({
                    symptom_id: String(sec._id)
                }).lean();

                let stressList = [];

                for (const st of stresses) {

                    // ⭐ SELECTED FIELDS FROM STRESS
                    const selectedStress = {
                        _id: st._id,
                        stress_name: st.stress_name,
                        stress_category: st.stress_category,
                        stress_type: st.stress_type
                        // 👇 Add / remove your fields here
                    };

                    const rm = await smtRemedialMeasureModel.find({
                        stress_id: String(st._id)
                    }).lean();

                    // ⭐ SELECTED FIELDS FROM REMEDIAL MEASURES
                    const selectedRm = rm.map(r => ({
                        _id: r._id,
                        remedial_measure_name: r.remedial_measure_name,
                        remedial_measure_uid: r.remedial_measure_uid,
                        remedial_measure_brand_details: r.remedial_measure_brand_details
                        // 👇 Add/remove more fields here
                    }));

                    stressList.push({
                        stress: selectedStress,
                        remedial_measures: selectedRm
                    });
                }

                secondaryList.push({
                    symptom: selectedSecondary,
                    stresses: stressList
                });
            }

            responseData.push({
                primarySymptom: selectedPrimary,
                secondarySymptoms: secondaryList
            });
        }

        return res.status(200).json({
            success: true,
            data: responseData
        });
    } catch (error) {
        res.status(500).json({success: false, error_message: error.message});
    }
}

module.exports = {
    getAllCropIds,
    getSymptomsStressRmData
};