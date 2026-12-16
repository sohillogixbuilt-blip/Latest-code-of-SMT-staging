const fs = require('fs');
const csv = require('csvtojson');
const { smtCropsModel, smtPrimaryPhenostageModel, smtMorphologicalIncidenceModel, smtSymptomsModel, smtStressModel, smtRemedialMeasureModel, smtExternalInfluencersModel, smtCategoryModel, commonChemicalBrandImageModel } = require('../models/index.js');
const { get } = require('mongoose');
const mongoose = require('mongoose');
const { removeTrailingUnderscore, formatString } = require("./common.js");

const escapeRegex = (string) => {
    if (!string || typeof string !== 'string') return '';
    return string.trim().replace(/[-[\]{}()*+?.,\\^$|#]/g, '\\$&').replace(/\s+/g, '\\s+');
};

const buildPhenostageDeleteFilter = (cropId, body = {}) => {
    const filter = { crop_id: cropId };
    if (body.acz_id !== undefined && body.acz_id !== null && body.acz_id !== '' && body.acz_id !== '0') {
        filter.acz_id = Number(body.acz_id);
    }
    const rawSeasonId = body.crop_acz_season_id || body.acz_season_id || body.season_id || '';
    if (rawSeasonId !== '') {
        filter.crop_acz_season_id = Number(rawSeasonId);
    } else if (body.season) {
        filter.season = body.season;
    }
    return filter;
};

const purgeMongoPrimaryPhenostages = async (filter) => {
    const softDeleteUpdate = {
        $set: {
            is_deleted: true,
            sync_status: 'DELETED',
            synced_at: new Date().toISOString()
        }
    };
    const softDeleteFilter = { ...filter, is_deleted: { $ne: true } };
    await smtPrimaryPhenostageModel.updateMany(softDeleteFilter, softDeleteUpdate);
    if (mongoose.connection && mongoose.connection.db) {
        await mongoose.connection.db.collection('tbl_smt_primary_phenostage').updateMany(softDeleteFilter, softDeleteUpdate);
    }
};

// Utility: Ignore words like "on", "of", "and", "in", etc.
const IGNORE_WORDS = ['on', 'of', 'and', 'in', 'with', 'at', 'by', 'for', 'to', 'the', 'a', 'an'];


function generateParamUID(name) {
    if (!name || typeof name !== 'string') return '';
    const words = name.trim().split(/\s+/).filter(Boolean);

    if (words.length === 1) {
        const w = words[0];
        return w.length > 1 ? w[0].toUpperCase() + w[1].toLowerCase() : w[0].toUpperCase();
    }

    // Remove ignored words for >2 word case
    const filtered = words.filter(w => !IGNORE_WORDS.includes(w.toLowerCase()));
    
    if (filtered.length === 2) {
        const [w1, w2] = filtered;
        if (w1[0].toLowerCase() === w2[0].toLowerCase()) {
        // Same first letter case
        return w1[0].toUpperCase() + (w1[1] || '').toLowerCase() + w2[0].toUpperCase() + (w2[1] || '').toLowerCase();
        }
        return w1[0].toUpperCase() + w2[0].toUpperCase();
    }

    // Multi-word
    return filtered.map(w => w[0].toUpperCase()).join('');
}

// Generate UID according to label (like PSyN, PsyD, St, RM1 etc.)
function generateUID(label, name) {
    const paramUID = generateParamUID(name);
    return `${label}.${paramUID}`;
}

const formatAutoDosageValue = (val, targetUnit) => {
    if (!val && val !== 0) return "";
    const str = String(val).trim();
    if (!str) return "";
    if (/(?:gm|ml)\s*\/\s*(?:acre|ltr)/i.test(str)) return str;
    return `${str}${targetUnit}`;
};

const autoUpdateCategoryAndDosage = async (crop_id) => {
    try {
        if (!crop_id) return;
        console.log(`[Auto Background Update] Triggering update-category & update-dosage for crop_id: ${crop_id}`);

        // 1. Backfill Category only where missing/null so non-chemical records are preserved
        const curativeCategory = await smtCategoryModel.findOne({ name: { $regex: /^curative$/i } }).lean();
        if (curativeCategory) {
            const chemicalSubCategory = await smtCategoryModel.findOne({
                name: { $regex: /^chemical$/i },
                parent_id: curativeCategory._id
            }).lean();
            if (chemicalSubCategory) {
                const catResult = await smtRemedialMeasureModel.updateMany(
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
                console.log(`[Auto Background Update] Category updated. Modified count: ${catResult.modifiedCount}`);
            }
        }

        // 2. Update Dosage using bulkWrite only for records that actually change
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

        const bulkOps = [];
        for (const rm of records) {
            const updatedFields = {};
            let changed = false;

            if (rm.dosage_details_gm_per_liter) {
                const { min, max } = rm.dosage_details_gm_per_liter;
                const nextGm = {
                    min: formatAutoDosageValue(min, gmUnit),
                    max: formatAutoDosageValue(max, gmUnit)
                };
                if (nextGm.min !== (min || '') || nextGm.max !== (max || '')) {
                    updatedFields.dosage_details_gm_per_liter = nextGm;
                    changed = true;
                }
            }
            if (rm.dosage_details_ml_per_liter) {
                const { min, max } = rm.dosage_details_ml_per_liter;
                const nextMl = {
                    min: formatAutoDosageValue(min, mlUnit),
                    max: formatAutoDosageValue(max, mlUnit)
                };
                if (nextMl.min !== (min || '') || nextMl.max !== (max || '')) {
                    updatedFields.dosage_details_ml_per_liter = nextMl;
                    changed = true;
                }
            }

            if (changed) {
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
        console.log(`[Auto Background Update] Dosage updated. Records modified: ${bulkOps.length}`);
    } catch (err) {
        console.error(`[Auto Background Update Error] Failed for crop_id ${crop_id}:`, err);
    }
};

const importCropDataCsv = async(req, res) => {
    try {

        csv()
            .fromFile(req.file.path)
            .then(async(response) => {
                if (response.length) {

                    for (let i = 0; i < response.length; i++) {
                        const {...cropBody } = response[i];

                        // console.log('cropBody : ', cropBody);

                        const crop_display_name = cropBody.crop;
                        const crop = removeTrailingUnderscore(formatString(cropBody.crop)).toLowerCase();
                        const crop_uid = generateUID('', crop);

                        // Related to CROP TABLE
                        if (cropBody.crop) {
                            const cropObj = {
                                "crop_type": cropBody.crop_type.toLowerCase(),
                                "crop_type_uid": cropBody.crop_type_uid,
                                "crop_type_keywords": cropBody.crop_type_keywords,
                                "crop_type_localization": cropBody.crop_type_localization || [],
                                "crop_category": cropBody.crop_category.toLowerCase(),
                                "crop_category_uid": cropBody.crop_category_uid,
                                "crop_category_keywords": cropBody.crop_category_keywords,
                                "crop_category_localization": cropBody.crop_category_localization || [],
                                "crop_display_name": crop_display_name,
                                "crop": crop,
                                "crop_uid": crop_uid,
                                "crop_keywords": cropBody.crop_keywords,
                                "crop_localization": cropBody.crop_localization || [],
                                "season": cropBody.season.toLowerCase(),
                                "season_uid": cropBody.season_uid,
                                "season_keywords": cropBody.season_keywords,
                                "season_localization": cropBody.season_localization || []
                            }

                            // check for crop has already existed or not
                            const isCropExists = await smtCropsModel.find({ crop: { $eq: cropBody.crop.toLowerCase() } })

                            if (!isCropExists.length) {
                                // insert crop data in crop table
                                const cropData = await smtCropsModel.create({...cropObj });
                            }
                        }
                    }
                }
            });

        const allCropsData = await smtCropsModel.find();

        res.send({ status: 200, success: true, message: '1. Crop Data CSV Imported', allCropsData });
    } catch (error) {
        res.status(400).json({ success: false, error_message: error.errorMessage })
    }
};

const importPhenostageWithDurationDataCsv = async(req, res) => {
    try {
        const { crop_id } = req.body;
        if (!crop_id) {
            return res.status(400).json({ success: false, message: "crop_id is required" });
        }

        const getCropsData = await smtCropsModel.findById(crop_id);
        const current_crop_type = getCropsData ? getCropsData['crop_type'] : null;

        const response = await csv().fromFile(req.file.path);
        if (!response.length) {
            return res.status(400).json({ success: false, message: "CSV is empty" });
        }

        const deleteFilter = buildPhenostageDeleteFilter(crop_id, req.body);
        await purgeMongoPrimaryPhenostages(deleteFilter);

        const extraFields = { is_deleted: false };
        if (deleteFilter.acz_id !== undefined) extraFields.acz_id = deleteFilter.acz_id;
        if (deleteFilter.crop_acz_season_id !== undefined) extraFields.crop_acz_season_id = deleteFilter.crop_acz_season_id;
        if (req.body.season) extraFields.season = req.body.season;
        if (req.body.ccn_id) extraFields.ccn_id = Number(req.body.ccn_id);

        let primary_phenostage_id = '';

        if (current_crop_type != 'perennial') {
            let lastDurationData = [];

            for (let i = 0; i < response.length; i++) {
                const {...phenostageBody } = response[i];

                if (phenostageBody.phenostage) {
                    let phenostage_localization = [{
                            "code": "tg",
                            "language": "telugu",
                            "data": (phenostageBody.phenostage_localization_tg || "").trim()
                        },
                        {
                            "code": "hi",
                            "language": "hindi",
                            "data": (phenostageBody.phenostage_localization_hi || "").trim()
                        },
                        {
                            "code": "kn",
                            "language": "kannada",
                            "data": (phenostageBody.phenostage_localization_kn || "").trim()
                        }
                    ];

                    lastDurationData = [{
                            "duration": (phenostageBody.short_duration || "short").toLowerCase(),
                            "duration_uid": "SD",
                            "duration_keywords": "",
                            "start": phenostageBody.short_start,
                            "end": phenostageBody.short_end,
                            "tharmal_days": phenostageBody.short_days,
                            "tharmal_units": phenostageBody.short_units
                        },
                        {
                            "duration": (phenostageBody.medium_duration || "medium").toLowerCase(),
                            "duration_uid": "MD",
                            "duration_keywords": "",
                            "start": phenostageBody.medium_start,
                            "end": phenostageBody.medium_end,
                            "tharmal_days": phenostageBody.medium_days,
                            "tharmal_units": phenostageBody.medium_units
                        },
                        {
                            "duration": (phenostageBody.long_duration || "long").toLowerCase(),
                            "duration_uid": "LO",
                            "duration_keywords": "",
                            "start": phenostageBody.long_start,
                            "end": phenostageBody.long_end,
                            "tharmal_days": phenostageBody.long_days,
                            "tharmal_units": phenostageBody.long_units
                        }
                    ];

                    let mainPhenostageObj = {
                        ...extraFields,
                        "crop_id": crop_id,
                        "phenostage": phenostageBody.phenostage.toLowerCase(),
                        "phenostage_uid": phenostageBody.phenostage_uid,
                        "phenostage_keywords": phenostageBody.phenostage_keywords,
                        "phenostage_localization": phenostage_localization,
                        "duration_data": lastDurationData
                    };

                    const ppData = await smtPrimaryPhenostageModel.create({...mainPhenostageObj });
                    primary_phenostage_id = ppData._id;
                }

                if (phenostageBody.sub_phenostage && primary_phenostage_id) {
                    let sub_phenostage_localization = [{
                            "code": "tg",
                            "language": "telugu",
                            "data": (phenostageBody.sub_phenostage_localization_tg || "").trim()
                        },
                        {
                            "code": "hi",
                            "language": "hindi",
                            "data": (phenostageBody.sub_phenostage_localization_hi || "").trim()
                        },
                        {
                            "code": "kn",
                            "language": "kannada",
                            "data": (phenostageBody.sub_phenostage_localization_kn || "").trim()
                        }
                    ];

                    let subPhenostageObj = {
                        ...extraFields,
                        "crop_id": crop_id,
                        "parent_id": primary_phenostage_id,
                        "phenostage": phenostageBody.sub_phenostage.toLowerCase(),
                        "phenostage_uid": phenostageBody.sub_phenostage_uid,
                        "phenostage_keywords": phenostageBody.sub_phenostage_keywords,
                        "phenostage_localization": sub_phenostage_localization,
                        "duration_data": lastDurationData
                    };

                    await smtPrimaryPhenostageModel.create({...subPhenostageObj });
                }
            }

            const getCropWisePhenostageData = await smtPrimaryPhenostageModel.find({ crop_id: { $eq: crop_id }, is_deleted: { $ne: true } });
            return res.send({ status: 200, success: true, message: '2. Phenostage Data CSV Imported', crop_wise_phenostage_data: getCropWisePhenostageData });
        } else {
            const globalStartDate = new Date(response[0].start_month);
            let currentCumulativeDays = 0;
            let lastStartDay = 0;
            let lastEndDay = 0;

            for (let i = 0; i < response.length; i++) {
                const {...phenostageBody } = response[i];

                if (phenostageBody.phenostage) {
                    const start_day = currentCumulativeDays;
                    const durationMonths = parseInt(phenostageBody.duration_in_months) || 0;
                    const phaseEnd = new Date(phenostageBody.start_month);
                    phaseEnd.setMonth(phaseEnd.getMonth() + durationMonths);
                    const totalDaysSinceStart = Math.floor((phaseEnd - globalStartDate) / (1000 * 60 * 60 * 24));
                    const end_day = totalDaysSinceStart - 1;
                    currentCumulativeDays = totalDaysSinceStart;
                    lastStartDay = start_day;
                    lastEndDay = end_day;

                    let phenostage_localization = [{
                            "code": "tg",
                            "language": "telugu",
                            "data": (phenostageBody.phenostage_localization_tg || "").trim()
                        },
                        {
                            "code": "hi",
                            "language": "hindi",
                            "data": (phenostageBody.phenostage_localization_hi || "").trim()
                        },
                        {
                            "code": "kn",
                            "language": "kannada",
                            "data": (phenostageBody.phenostage_localization_kn || "").trim()
                        }
                    ];

                    let mainPhenostageObj = {
                        ...extraFields,
                        "crop_id": crop_id,
                        "phenostage": phenostageBody.phenostage.toLowerCase(),
                        "phenostage_uid": phenostageBody.phenostage_uid,
                        "phenostage_keywords": phenostageBody.phenostage_keywords,
                        "phenostage_localization": phenostage_localization,
                        "duration_data": [{
                            "duration": 'short',
                            "duration_uid": "SD",
                            "duration_keywords": "",
                            "start": start_day,
                            "end": end_day,
                            "tharmal_days": 0,
                            "tharmal_units": 0
                        }]
                    };

                    const ppData = await smtPrimaryPhenostageModel.create({...mainPhenostageObj });
                    primary_phenostage_id = ppData._id;
                }

                if (phenostageBody.sub_phenostage && primary_phenostage_id) {
                    let sub_phenostage_localization = [{
                            "code": "tg",
                            "language": "telugu",
                            "data": (phenostageBody.sub_phenostage_localization_tg || "").trim()
                        },
                        {
                            "code": "hi",
                            "language": "hindi",
                            "data": (phenostageBody.sub_phenostage_localization_hi || "").trim()
                        },
                        {
                            "code": "kn",
                            "language": "kannada",
                            "data": (phenostageBody.sub_phenostage_localization_kn || "").trim()
                        }
                    ];

                    let subPhenostageObj = {
                        ...extraFields,
                        "crop_id": crop_id,
                        "parent_id": primary_phenostage_id,
                        "phenostage": phenostageBody.sub_phenostage.toLowerCase(),
                        "phenostage_uid": phenostageBody.sub_phenostage_uid,
                        "phenostage_keywords": phenostageBody.sub_phenostage_keywords,
                        "phenostage_localization": sub_phenostage_localization,
                        "duration_data": [{
                            "duration": 'short',
                            "duration_uid": "SD",
                            "duration_keywords": "",
                            "start": lastStartDay,
                            "end": lastEndDay,
                            "tharmal_days": 0,
                            "tharmal_units": 0
                        }]
                    };

                    await smtPrimaryPhenostageModel.create({...subPhenostageObj });
                }
            }

            const getCropWisePhenostageData = await smtPrimaryPhenostageModel.find({ crop_id: { $eq: crop_id }, is_deleted: { $ne: true } });
            return res.send({ status: 200, success: true, message: '2. Phenostage Data CSV Imported', crop_wise_phenostage_data: getCropWisePhenostageData });
        }

    } catch (error) {
        res.status(400).json({ success: false, error_message: error.message || error.errorMessage });
    }
};
//sooraj changes for smt bulk upload
const importPhenostageWithDurationDataCsvWeb = async (req, res) => {
    try {

        const { crop_id } = req.body;
        const raw_season_id = req.body.crop_acz_season_id || req.body.acz_season_id || req.body.season_id || '';
        const crop_acz_season_id = raw_season_id ? Number(raw_season_id) : null;
        const season = req.body.season || null;
        const acz_id = req.body.acz_id ? Number(req.body.acz_id) : null;
        const ccn_id = req.body.ccn_id ? Number(req.body.ccn_id) : null;

        if (!crop_id) {
            return res.status(400).json({ success: false, message: "crop_id is required" });
        }

        const getCropsData = await smtCropsModel.findById(crop_id);
        const current_crop_type = getCropsData?.crop_type;

        const response = await csv().fromFile(req.file.path);

        if (!response.length) {
            return res.status(400).json({ success: false, message: "CSV is empty" });
        }

        // ✅ STEP 1: DELETE OLD DATA FROM BOTH PRIMARY PHENOSTAGE COLLECTIONS (scoped when ACZ/season provided)
        const deleteFilter = buildPhenostageDeleteFilter(crop_id, req.body);
        await purgeMongoPrimaryPhenostages(deleteFilter);

        let primary_phenostage_id = '';
        let lastDurationData = [];

        // ------------------------------
        // NON-PERENNIAL LOGIC
        // ------------------------------
        if (current_crop_type !== 'perennial') {

            for (let i = 0; i < response.length; i++) {

                const row = response[i];

                // ------------------ PRIMARY ------------------
                if (row.phenostage) {

                    let phenostage_localization = [
                        { code: "tg", language: "telugu", data: (row.phenostage_localization_tg || "").trim() },
                        { code: "hi", language: "hindi", data: (row.phenostage_localization_hi || "").trim() },
                        { code: "kn", language: "kannada", data: (row.phenostage_localization_kn || "").trim() }
                    ];

                    lastDurationData = [
                        {
                            duration: row.short_duration,
                            duration_uid: "SD",
                            duration_keywords: "",
                            start: row.short_start,
                            end: row.short_end,
                            tharmal_days: row.short_days,
                            tharmal_units: row.short_units
                        },
                        {
                            duration: row.medium_duration,
                            duration_uid: "MD",
                            duration_keywords: "",
                            start: row.medium_start,
                            end: row.medium_end,
                            tharmal_days: row.medium_days,
                            tharmal_units: row.medium_units
                        },
                        {
                            duration: row.long_duration,
                            duration_uid: "LO",
                            duration_keywords: "",
                            start: row.long_start,
                            end: row.long_end,
                            tharmal_days: row.long_days,
                            tharmal_units: row.long_units
                        }
                    ];

                    const mainObj = {
                        crop_id: crop_id,
                        season: season,
                        crop_acz_season_id: crop_acz_season_id,
                        acz_id: acz_id,
                        ccn_id: ccn_id,
                        phenostage: row.phenostage,
                        phenostage_uid: row.phenostage_uid,
                        phenostage_keywords: row.phenostage_keywords,
                        phenostage_localization,
                        duration_data: lastDurationData,
                        is_deleted: false
                    };

                    const created = await smtPrimaryPhenostageModel.create(mainObj);
                    primary_phenostage_id = created._id;
                }

                // ------------------ SUB ------------------
                if (row.sub_phenostage && primary_phenostage_id) {

                    let sub_localization = [
                        { code: "tg", language: "telugu", data: (row.sub_phenostage_localization_tg || "").trim() },
                        { code: "hi", language: "hindi", data: (row.sub_phenostage_localization_hi || "").trim() },
                        { code: "kn", language: "kannada", data: (row.sub_phenostage_localization_kn || "").trim() }
                    ];

                    await smtPrimaryPhenostageModel.create({
                        crop_id: crop_id,
                        season: season,
                        crop_acz_season_id: crop_acz_season_id,
                        acz_id: acz_id,
                        ccn_id: ccn_id,
                        parent_id: primary_phenostage_id,
                        phenostage: row.sub_phenostage,
                        phenostage_uid: row.sub_phenostage_uid,
                        phenostage_keywords: row.sub_phenostage_keywords,
                        phenostage_localization: sub_localization,
                        duration_data: lastDurationData,
                        is_deleted: false
                    });
                }
            }
        }

        // ------------------------------
        // RESPONSE
        // ------------------------------
        const finalData = await smtPrimaryPhenostageModel.find({ crop_id, is_deleted: { $ne: true } });

        return res.send({
            status: 200,
            success: true,
            message: "Phenophase CSV Imported Successfully",
            data: finalData
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: error.message });
    }

};

const importPhenostageWithDurationDataCsv_OLD_23022026 = async(req, res) => {
    try {

        const { crop_id } = req.body;

        // console.log('crop_id : ', crop_id);

        csv()
            .fromFile(req.file.path)
            .then(async(response) => {
                if (response.length) {

                    let primary_phenostage_id = '';

                    // response.map(async(resp, i) => {
                    for (let i = 0; i < response.length; i++) {
                        const {...phenostageBody } = response[i];

                        if (phenostageBody.phenostage) {

                            const phenostage_uid = `Ph${i}`;

                            let phenostage_localization = [{
                                    "code": "tg",
                                    "language": "telugu",
                                    "data": (phenostageBody.phenostage_localization_tg || "").trim()
                                },
                                {
                                    "code": "hi",
                                    "language": "hindi",
                                    "data": (phenostageBody.phenostage_localization_hi || "").trim()
                                },
                                {
                                    "code": "kn",
                                    "language": "kannada",
                                    "data": (phenostageBody.phenostage_localization_kn || "").trim()
                                }
                            ];

                            let mainPhenostageObj = {
                                "crop_id": crop_id,
                                "phenostage": phenostageBody.phenostage.toLowerCase(),
                                "phenostage_uid": phenostageBody.phenostage_uid,
                                // "phenostage_uid": phenostage_uid,
                                "phenostage_keywords": phenostageBody.phenostage_keywords,
                                "phenostage_localization": phenostage_localization,
                                "duration_data": [{
                                        "duration": phenostageBody.short_duration.toLowerCase(),
                                        "duration_uid": "SD",
                                        "duration_keywords": "",
                                        "start": phenostageBody.short_start,
                                        "end": phenostageBody.short_end,
                                        "tharmal_days": phenostageBody.short_days,
                                        "tharmal_units": phenostageBody.short_units
                                    },
                                    {
                                        "duration": phenostageBody.medium_duration.toLowerCase(),
                                        "duration_uid": "MD",
                                        "duration_keywords": "",
                                        "start": phenostageBody.medium_start,
                                        "end": phenostageBody.medium_end,
                                        "tharmal_days": phenostageBody.medium_days,
                                        "tharmal_units": phenostageBody.medium_units
                                    },
                                    {
                                        "duration": phenostageBody.long_duration.toLowerCase(),
                                        "duration_uid": "LO",
                                        "duration_keywords": "",
                                        "start": phenostageBody.long_start,
                                        "end": phenostageBody.long_end,
                                        "tharmal_days": phenostageBody.long_days,
                                        "tharmal_units": phenostageBody.long_units
                                    }
                                ]
                            }

                            // check for crop and respective phenostage has already existed or not
                            const isExists = await smtPrimaryPhenostageModel.find({ crop_id: { $eq: crop_id }, phenostage: { $eq: phenostageBody.phenostage.toLowerCase() } });

                            if (!isExists.length) {
                                // insert crop and respective phenostage data in primary phenostage table
                                const ppData = await smtPrimaryPhenostageModel.create({...mainPhenostageObj });

                                primary_phenostage_id = ppData._id;
                            } else {
                                primary_phenostage_id = isExists[0]._id;

                                // Update Phenostage
                                const updatePhenostage = await smtPrimaryPhenostageModel.updateOne({
                                    _id: primary_phenostage_id
                                }, {
                                    $set: {
                                        phenostage_localization
                                    }
                                });
                            }

                        }

                        // console.log('primary_phenostage_id : ', primary_phenostage_id);
                        if (phenostageBody.sub_phenostage) {

                            let sub_phenostage_localization = [{
                                    "code": "tg",
                                    "language": "telugu",
                                    "data": phenostageBody.sub_phenostage_localization_tg
                                },
                                {
                                    "code": "hi",
                                    "language": "hindi",
                                    "data": phenostageBody.sub_phenostage_localization_hi
                                },
                                {
                                    "code": "kn",
                                    "language": "kannada",
                                    "data": phenostageBody.sub_phenostage_localization_kn
                                }
                            ];

                            let subPhenostageObj = {
                                "crop_id": crop_id,
                                "parent_id": primary_phenostage_id,
                                "phenostage": phenostageBody.sub_phenostage.toLowerCase(),
                                "phenostage_uid": phenostageBody.sub_phenostage_uid,
                                "phenostage_keywords": phenostageBody.sub_phenostage_keywords,
                                // "phenostage_localization": phenostageBody.sub_phenostage_localization || [],
                                "phenostage_localization": sub_phenostage_localization,
                                "duration_data": [{
                                        "duration": phenostageBody.short_duration.toLowerCase(),
                                        "duration_uid": "SD",
                                        "duration_keywords": "",
                                        "start": phenostageBody.short_start,
                                        "end": phenostageBody.short_end,
                                        "tharmal_days": phenostageBody.short_days,
                                        "tharmal_units": phenostageBody.short_units
                                    },
                                    {
                                        "duration": phenostageBody.medium_duration.toLowerCase(),
                                        "duration_uid": "MD",
                                        "duration_keywords": "",
                                        "start": phenostageBody.medium_start,
                                        "end": phenostageBody.medium_end,
                                        "tharmal_days": phenostageBody.medium_days,
                                        "tharmal_units": phenostageBody.medium_units
                                    },
                                    {
                                        "duration": phenostageBody.long_duration.toLowerCase(),
                                        "duration_uid": "LO",
                                        "duration_keywords": "",
                                        "start": phenostageBody.long_start,
                                        "end": phenostageBody.long_end,
                                        "tharmal_days": phenostageBody.long_days,
                                        "tharmal_units": phenostageBody.long_units
                                    }
                                ]
                            }

                            // check for crop and respective phenostage has already existed or not
                            const sub_isExists = await smtPrimaryPhenostageModel.find({
                                crop_id: { $eq: crop_id },
                                parent_id: { $eq: primary_phenostage_id },
                                phenostage: { $eq: phenostageBody.sub_phenostage.toLowerCase() }
                            });

                            if (!sub_isExists.length) {
                                // insert crop and respective phenostage data in primary phenostage table
                                const spData = await smtPrimaryPhenostageModel.create({...subPhenostageObj });
                            } else {
                                let sub_phenostage_id = sub_isExists[0]._id;

                                // Update Phenostage
                                const updatePhenostage = await smtPrimaryPhenostageModel.updateOne({
                                    _id: sub_phenostage_id
                                }, {
                                    $set: {
                                        phenostage_localization: sub_phenostage_localization
                                    }
                                });
                            }
                        }

                    }


                    // });
                }
            });

        const getCropWisePhenostageData = await smtPrimaryPhenostageModel.find({ crop_id: { $eq: crop_id } });

        res.send({ status: 200, success: true, message: '2. Phenostage Data CSV Imported', crop_wise_phenostage_data: getCropWisePhenostageData });
    } catch (error) {
        res.status(400).json({ success: false, error_message: error.errorMessage })
    }
};

const importMorphologicalIncidenceDataCsv = async(req, res) => {
    try {

        const { crop_id } = req.body;

        csv()
            .fromFile(req.file.path)
            .then(async(response) => {
                if (response.length) {

                    let primary_phenostage_id = '';
                    let secondary_phenostage_id = '';
                    let morphological_incidence_prefix = '';

                    for (let i = 0; i < response.length; i++) {
                        const {...morphologicalIncidenceBody } = response[i];

                        if (morphologicalIncidenceBody.phenostage !== '') {
                            // get primary phenostage id
                            const getPrimaryPhenostageData = await smtPrimaryPhenostageModel.find({ crop_id: { $eq: crop_id }, phenostage: { $eq: morphologicalIncidenceBody.phenostage.toLowerCase() } })

                            const phenostage_uid = getPrimaryPhenostageData[0].phenostage_uid;
                            morphological_incidence_prefix = `${phenostage_uid}.MI`;

                            if (getPrimaryPhenostageData[0].parent_id !== null) {
                                // console.log('Secondary Phenostage');
                                primary_phenostage_id = getPrimaryPhenostageData[0].parent_id;
                                secondary_phenostage_id = getPrimaryPhenostageData[0]._id;
                            } else {
                                // console.log('Primary Phenostage');
                                primary_phenostage_id = getPrimaryPhenostageData[0]._id;
                                secondary_phenostage_id = '';
                            }
                            // console.log('primary_phenostage_id : ', primary_phenostage_id, 'secondary_phenostage_id : ', secondary_phenostage_id);
                        }

                        let morphological_incidence_localization = [{
                                "code": "tg",
                                "language": "telugu",
                                "data": (morphologicalIncidenceBody.morphological_incidence_localization_tg || "").trim()
                            },
                            {
                                "code": "hi",
                                "language": "hindi",
                                "data": (morphologicalIncidenceBody.morphological_incidence_localization_hi || "").trim()
                            },
                            {
                                "code": "kn",
                                "language": "kannada",
                                "data": (morphologicalIncidenceBody.morphological_incidence_localization_kn || "").trim()
                            }
                        ];

                        const morphological_incidence_name = morphologicalIncidenceBody.morphological_incidence.toLowerCase();
                        const morphological_incidence_uid = generateUID(morphological_incidence_prefix, morphological_incidence_name);

                        let morphologicalIncidenceObj = {
                            "crop_id": crop_id,
                            "primary_phenostage_id": primary_phenostage_id,
                            "secondary_phenostage_id": secondary_phenostage_id,
                            "morphological_incidence": morphological_incidence_name,
                            "morphological_incidence_uid": morphologicalIncidenceBody.morphological_incidence_uid,
                            // "morphological_incidence_uid": morphological_incidence_uid,
                            "morphological_incidence_keywords": morphologicalIncidenceBody.morphological_incidence_keywords,
                            // "morphological_incidence_localization": morphologicalIncidenceBody.morphological_incidence_localization || [],
                            "morphological_incidence_localization": morphological_incidence_localization,
                            "morphological_incidence_images": []
                        };

                        // check for already existed or not
                        if (secondary_phenostage_id !== '') {
                            const isExists = await smtMorphologicalIncidenceModel.find({
                                crop_id: { $eq: crop_id },
                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                morphological_incidence: { $eq: morphologicalIncidenceBody.morphological_incidence.toLowerCase() }
                            });

                            if (!isExists.length) {
                                const morphologicalIncidenceData = await smtMorphologicalIncidenceModel.create({...morphologicalIncidenceObj });
                            } else {
                                let morphological_incidence_id = isExists[0]._id;

                                // Update Phenostage
                                const updatePhenostage = await smtMorphologicalIncidenceModel.updateOne({
                                    _id: morphological_incidence_id
                                }, {
                                    $set: {
                                        morphological_incidence_localization
                                    }
                                });
                            }
                        } else {
                            const isExists = await smtMorphologicalIncidenceModel.find({
                                crop_id: { $eq: crop_id },
                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                morphological_incidence: { $eq: morphologicalIncidenceBody.morphological_incidence.toLowerCase() }
                            });

                            if (!isExists.length) {
                                const morphologicalIncidenceData = await smtMorphologicalIncidenceModel.create({...morphologicalIncidenceObj });
                            } else {
                                let morphological_incidence_id = isExists[0]._id;

                                // Update Phenostage
                                const updatePhenostage = await smtMorphologicalIncidenceModel.updateOne({
                                    _id: morphological_incidence_id
                                }, {
                                    $set: {
                                        morphological_incidence_localization
                                    }
                                });
                            }
                        }
                    }
                }
            });

        const allMorphologicalIncidenceData = await smtMorphologicalIncidenceModel.find({ crop_id: { $eq: crop_id } })

        res.send({ status: 200, success: true, message: '3. Morphological Incidence Data CSV Imported', all_morphological_incidence_data: allMorphologicalIncidenceData });
    } catch (error) {
        res.status(400).json({ success: false, error_message: error.errorMessage })
    }
};
const importMorphologicalIncidenceDataCsvWeb = async (req, res) => {
    try {
        const { crop_id } = req.body;
        const primary_phenostage_id = req.body.primary_phenostage_id || req.body.pheno_id || "";
        const raw_season_id = req.body.crop_acz_season_id || req.body.acz_season_id || req.body.season_id || "";
        let crop_acz_season_id = raw_season_id ? Number(raw_season_id) : null;
        let season = req.body.season || null;
        let acz_id = req.body.acz_id ? Number(req.body.acz_id) : null;
        let ccn_id = req.body.ccn_id ? Number(req.body.ccn_id) : null;
        if (!crop_id) {
            return res.status(400).json({
                success: false,
                message: "crop_id is required"
            });
        }
        let targetPhenostageDoc = null;
        if (primary_phenostage_id) {
            try {
                targetPhenostageDoc = await smtPrimaryPhenostageModel.findById(primary_phenostage_id);
            } catch (err) {}
            if (!targetPhenostageDoc) {
                try {
                    targetPhenostageDoc = await smtPrimaryPhenostageModel.findOne({
                        $or: [
                            { _id: primary_phenostage_id },
                            { phenostage_uid: primary_phenostage_id }
                        ]
                    });
                } catch (err) {}
            }
            if (targetPhenostageDoc && !season) {
                season = targetPhenostageDoc.season || null;
            }
        }
        // Parse seasons_payload for multi-season upload support
        let seasonsList = [];
        if (req.body.seasons_payload) {
            try {
                const parsed = typeof req.body.seasons_payload === 'string'
                    ? JSON.parse(req.body.seasons_payload)
                    : req.body.seasons_payload;
                if (Array.isArray(parsed) && parsed.length > 0) {
                    parsed.forEach(s => {
                        const sId = s.crop_acz_season_id !== undefined && s.crop_acz_season_id !== null && s.crop_acz_season_id !== ''
                            ? Number(s.crop_acz_season_id)
                            : null;
                        const sName = s.season || null;
                        if (!seasonsList.some(existing => existing.crop_acz_season_id === sId && existing.season === sName)) {
                            seasonsList.push({ crop_acz_season_id: sId, season: sName });
                        }
                    });
                }
            } catch (e) {
                console.error("[SMT MI] Error parsing seasons_payload:", e);
            }
        }
        const isPerennial = req.body.is_perennial === 'true' || req.body.is_perennial === '1' || req.body.is_perennial === true;
        // Fallback for single season or perennial / legacy caller
        if (seasonsList.length === 0) {
            if (crop_acz_season_id || season || isPerennial) {
                seasonsList = [{
                    crop_acz_season_id: crop_acz_season_id,
                    season: season
                }];
            }
        }
        // VALIDATION: Non-perennial crops must have at least one valid season selected
        if (!isPerennial) {
            seasonsList = seasonsList.filter(s => (s.crop_acz_season_id !== null && s.crop_acz_season_id !== undefined && s.crop_acz_season_id !== '') || s.season);
            if (seasonsList.length === 0) {
                return res.status(400).json({
                    success: false,
                    message: "Please select at least one season.",
                    errors: ["Season is required for bulk upload"]
                });
            }
        }
        if (!req.file || !req.file.path) {
            return res.status(400).json({
                success: false,
                message: "CSV file is required",
                errors: ["Please upload a CSV file"]
            });
        }
        const response = await csv().fromFile(req.file.path);
        if (!response.length) {
            return res.status(400).json({
                success: false,
                message: "CSV file is empty"
            });
        }
        let errors = [];
        let bulkData = [];
        // Pre-fetch active phenostages for this crop (scoped to ACZ when provided)
        const phenoFilter = { crop_id: crop_id, is_deleted: { $ne: true } };
        if (acz_id) {
            phenoFilter.$or = [{ acz_id: Number(acz_id) }, { acz_id: null }, { acz_id: { $exists: false } }];
        }
        const allCropPhenostages = await smtPrimaryPhenostageModel.find(phenoFilter).lean();
        // Helper to match phenostage for a specific season
        const findPhenostageForSeason = (name, seasonId, acz) => {
            if (!name) return null;
            const clean = name.trim().toLowerCase();
            const isMatch = (p) => {
                const pName = (p.phenostage || "").trim().toLowerCase();
                const pUid = (p.phenostage_uid || "").trim().toLowerCase();
                return pName === clean || pUid === clean;
            };
            // 1. Try match with seasonId & acz
            if (seasonId) {
                let match = allCropPhenostages.find(p => isMatch(p) && Number(p.crop_acz_season_id) === Number(seasonId) && (!acz || !p.acz_id || Number(p.acz_id) === Number(acz)));
                if (match) return match;
                // Match with seasonId
                match = allCropPhenostages.find(p => isMatch(p) && Number(p.crop_acz_season_id) === Number(seasonId));
                if (match) return match;
            }
            // 2. Try match with acz and null season
            if (acz) {
                let match = allCropPhenostages.find(p => isMatch(p) && (!p.crop_acz_season_id) && Number(p.acz_id) === Number(acz));
                if (match) return match;
            }
            // 3. Try match with null season (baseline / shared)
            let match = allCropPhenostages.find(p => isMatch(p) && (!p.crop_acz_season_id));
            if (match) return match;
            // 4. Any match by name
            return allCropPhenostages.find(p => isMatch(p)) || null;
        };
        // ✅ STEP 1: VALIDATE ALL ROWS FIRST
        let lastValidatedPhenostageName = "";
        for (let i = 0; i < response.length; i++) {
            const row = response[i];
            const rowNumber = i + 2;
            const phenostage = (row.phenostage || "").trim();
            const morphological_incidence = (row.morphological_incidence || "").trim();
            const morphological_incidence_uid = (row.morphological_incidence_uid || "").trim();
            // Skip completely empty rows (e.g. trailing blank lines in CSV)
            if (!phenostage && !morphological_incidence && !morphological_incidence_uid) {
                continue;
            }
            // Check if upload is scoped to a specific Phenophase (e.g. Germination And Emergence)
            if (targetPhenostageDoc) {
                const targetName = (targetPhenostageDoc.phenostage || "").trim().toLowerCase();
                const targetUid = (targetPhenostageDoc.phenostage_uid || "").trim().toLowerCase();
                const rowPhenoName = phenostage.toLowerCase();
                if (phenostage !== "") {
                    if (rowPhenoName !== targetName && rowPhenoName !== targetUid) {
                        errors.push(`Row ${rowNumber}: Phenostage '${phenostage}' does not match the selected phenophase '${targetPhenostageDoc.phenostage}'. All rows in this file must be for '${targetPhenostageDoc.phenostage}' only.`);
                    }
                } else if (!lastValidatedPhenostageName || lastValidatedPhenostageName.toLowerCase() !== targetName) {
                    errors.push(`Row ${rowNumber}: Phenostage is missing. Expected '${targetPhenostageDoc.phenostage}'.`);
                }
            }
            if (phenostage !== "") {
                const matchedAny = allCropPhenostages.find(p => {
                    const clean = phenostage.toLowerCase();
                    return (p.phenostage && p.phenostage.trim().toLowerCase() === clean) ||
                           (p.phenostage_uid && p.phenostage_uid.trim().toLowerCase() === clean);
                });
                if (!matchedAny) {
                    errors.push(`Row ${rowNumber}: Phenostage '${phenostage}' not found in DB`);
                    lastValidatedPhenostageName = "";
                } else {
                    lastValidatedPhenostageName = phenostage;
                }
            } else if (!lastValidatedPhenostageName) {
                errors.push(`Row ${rowNumber}: phenostage is missing`);
            }
            if (!morphological_incidence) {
                errors.push(`Row ${rowNumber}: morphological_incidence is missing`);
            }
            if (!morphological_incidence_uid) {
                errors.push(`Row ${rowNumber}: UID is missing`);
            }
        }
        // 🚨 STEP 2: IF ANY ERROR → STOP UPLOAD
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: targetPhenostageDoc
                    ? `Validation failed: File contains data for phenophases other than '${targetPhenostageDoc.phenostage}'. All rows must be for '${targetPhenostageDoc.phenostage}' only.`
                    : "CSV validation failed",
                errors: errors
            });
        }
        // Build multi-season bulk data
        for (const targetSeason of seasonsList) {
            let currentPhenostageData = null;
            let currentPrimaryPhenostageId = "";
            let currentSecondaryPhenostageId = "";
            for (let i = 0; i < response.length; i++) {
                const row = response[i];
                const phenostage = (row.phenostage || "").trim();
                const morphological_incidence = (row.morphological_incidence || "").trim();
                const morphological_incidence_uid = (row.morphological_incidence_uid || "").trim();
                if (!phenostage && !morphological_incidence && !morphological_incidence_uid) {
                    continue;
                }
                if (phenostage !== "") {
                    currentPhenostageData = findPhenostageForSeason(phenostage, targetSeason.crop_acz_season_id, acz_id);
                    if (currentPhenostageData) {
                        if (currentPhenostageData.parent_id) {
                            currentPrimaryPhenostageId = currentPhenostageData.parent_id;
                            currentSecondaryPhenostageId = currentPhenostageData._id;
                        } else {
                            currentPrimaryPhenostageId = currentPhenostageData._id;
                            currentSecondaryPhenostageId = "";
                        }
                    } else {
                        currentPrimaryPhenostageId = "";
                        currentSecondaryPhenostageId = "";
                    }
                }
                let localization = [
                    {
                        code: "tg",
                        language: "telugu",
                        data: (row.morphological_incidence_localization_tg || "").trim()
                    },
                    {
                        code: "hi",
                        language: "hindi",
                        data: (row.morphological_incidence_localization_hi || "").trim()
                    },
                    {
                        code: "kn",
                        language: "kannada",
                        data: (row.morphological_incidence_localization_kn || "").trim()
                    }
                ];
                const row_season_id = targetSeason.crop_acz_season_id !== null && targetSeason.crop_acz_season_id !== undefined
                    ? Number(targetSeason.crop_acz_season_id)
                    : (currentPhenostageData && currentPhenostageData.crop_acz_season_id ? Number(currentPhenostageData.crop_acz_season_id) : null);
                const row_season = targetSeason.season || (currentPhenostageData && currentPhenostageData.season ? currentPhenostageData.season : null);
                const row_acz_id = acz_id || (currentPhenostageData && currentPhenostageData.acz_id ? Number(currentPhenostageData.acz_id) : null);
                const row_ccn_id = ccn_id || (currentPhenostageData && currentPhenostageData.ccn_id ? Number(currentPhenostageData.ccn_id) : null);
                bulkData.push({
                    crop_id,
                    season: row_season,
                    crop_acz_season_id: row_season_id,
                    acz_id: row_acz_id,
                    ccn_id: row_ccn_id,
                    primary_phenostage_id: currentPrimaryPhenostageId ? currentPrimaryPhenostageId.toString() : "",
                    secondary_phenostage_id: currentSecondaryPhenostageId ? currentSecondaryPhenostageId.toString() : "",
                    morphological_incidence: morphological_incidence,
                    morphological_incidence_uid: morphological_incidence_uid,
                    morphological_incidence_keywords: row.morphological_incidence_keywords || "",
                    morphological_incidence_localization: localization,
                    morphological_incidence_images: []
                });
            }
        }
        // ✅ STEP 3: DELETE OLD DATA ONLY AFTER VALIDATION
        const targetSeasonIds = [];
        seasonsList.forEach(s => {
            if (s.crop_acz_season_id !== null && s.crop_acz_season_id !== undefined && s.crop_acz_season_id !== '') {
                targetSeasonIds.push(Number(s.crop_acz_season_id));
            }
        });
        if (targetPhenostageDoc) {
            const deleteQuery = {
                crop_id,
                primary_phenostage_id: targetPhenostageDoc._id
            };
            if (targetSeasonIds.length > 0) {
                deleteQuery.crop_acz_season_id = { $in: targetSeasonIds };
            }
            if (acz_id) {
                deleteQuery.acz_id = Number(acz_id);
            }
            await smtMorphologicalIncidenceModel.deleteMany(deleteQuery);
        } else {
            if (targetSeasonIds.length > 0) {
                const deleteQuery = {
                    crop_id,
                    crop_acz_season_id: { $in: targetSeasonIds }
                };
                if (acz_id) {
                    deleteQuery.acz_id = Number(acz_id);
                }
                await smtMorphologicalIncidenceModel.deleteMany(deleteQuery);
            } else {
                const deleteQuery = { crop_id };
                if (acz_id) {
                    deleteQuery.acz_id = Number(acz_id);
                }
                if (seasonsList.length === 1 && seasonsList[0].crop_acz_season_id === null) {
                    deleteQuery.crop_acz_season_id = null;
                }
                await smtMorphologicalIncidenceModel.deleteMany(deleteQuery);
            }
        }
        // ✅ STEP 4: INSERT ALL
        if (bulkData.length > 0) {
            await smtMorphologicalIncidenceModel.insertMany(bulkData, { ordered: false });
        }
        return res.send({
            status: 200,
            success: true,
            message: `${bulkData.length} records uploaded successfully`,
            count: bulkData.length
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

const importSymptomsDataCsv_OLD_17112026 = async(req, res) => {
    try {

        const { crop_id } = req.body;

        csv()
            .fromFile(req.file.path)
            .then(async(response) => {
                if (response.length) {

                    let primary_phenostage_id = '';
                    let secondary_phenostage_id = '';
                    let morphological_incidence_id = '';

                    const primary_symptom_name_label = 'PSyN';
                    const primary_symptom_description_label = 'PSyD';
                    const secondary_symptom_name_label = 'SSyN';
                    const secondary_symptom_description_label = 'SSyD';
                    const stress_label = 'St';
                    const remedial_measure_name_label = 'RM';
                    const remedial_measure_brand_name_label = 'TN';

                    for (let i = 0; i < response.length; i++) {
                        const {...symptomsBody } = response[i];

                        if (symptomsBody.phenostage !== '') {

                            // get primary phenostage id
                            const getPrimaryPhenostageData = await smtPrimaryPhenostageModel.find({ crop_id: { $eq: crop_id }, phenostage: { $eq: symptomsBody.phenostage.toLowerCase() } })
                                // console.log('=========================================');
                                // primary_phenostage_id = getPrimaryPhenostageData[0]._id;

                            if (getPrimaryPhenostageData[0].parent_id !== null) {
                                // console.log('Secondary Phenostage');
                                primary_phenostage_id = getPrimaryPhenostageData[0].parent_id;
                                secondary_phenostage_id = getPrimaryPhenostageData[0]._id;
                            } else {
                                // console.log('Primary Phenostage');
                                primary_phenostage_id = getPrimaryPhenostageData[0]._id;
                                secondary_phenostage_id = '';
                            }
                        }

                        // get the morphological incidence id
                        if (secondary_phenostage_id !== '') {
                            const getMorphologicalIncidenceData = await smtMorphologicalIncidenceModel.find({
                                crop_id: { $eq: crop_id },
                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                morphological_incidence: { $eq: symptomsBody.morphological_incidence.toLowerCase() }
                            });

                            morphological_incidence_id = getMorphologicalIncidenceData[0]._id;

                        } else {
                            const getMorphologicalIncidenceData = await smtMorphologicalIncidenceModel.find({
                                crop_id: { $eq: crop_id },
                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                morphological_incidence: { $eq: symptomsBody.morphological_incidence.toLowerCase() }
                            });

                            morphological_incidence_id = getMorphologicalIncidenceData[0]._id;
                        }

                        let symptom_localization = [{
                                "code": "tg",
                                "language": "telugu",
                                "data": (symptomsBody.symptom_localization_tg || "").trim()
                            },
                            {
                                "code": "hi",
                                "language": "hindi",
                                "data": (symptomsBody.symptom_localization_hi || "").trim()
                            },
                            {
                                "code": "kn",
                                "language": "kannada",
                                "data": (symptomsBody.symptom_localization_kn || "").trim()
                            }
                        ];

                        let symptom_description_localization = [{
                                "code": "tg",
                                "language": "telugu",
                                "data": (symptomsBody.symptom_description_localization_tg || "").trim()
                            },
                            {
                                "code": "hi",
                                "language": "hindi",
                                "data": (symptomsBody.symptom_description_localization_hi || "").trim()
                            },
                            {
                                "code": "kn",
                                "language": "kannada",
                                "data": (symptomsBody.symptom_description_localization_kn || "").trim()
                            }
                        ];

                        let primary_symptom_name_uid = generateUID(primary_symptom_name_label, symptomsBody.symptom_name);
                        let primary_symptom_description_uid = generateUID(primary_symptom_description_label, symptomsBody.symptom_name);

                        let primary_symptoms_obj = {
                            "crop_id": crop_id,
                            "primary_phenostage_id": primary_phenostage_id,
                            "secondary_phenostage_id": secondary_phenostage_id,
                            "morphological_incidence_id": morphological_incidence_id,
                            "parent_id": "",
                            "symptom_name": symptomsBody.symptom_name.toLowerCase(),
                            "symptom_uid": symptomsBody.symptom_uid,
                            // "symptom_uid": primary_symptom_name_uid,
                            "symptom_keywords": symptomsBody.symptom_keywords,
                            // "symptom_localization": symptomsBody.symptom_localization || [],
                            "symptom_localization": symptom_localization,
                            "symptom_description": symptomsBody.symptom_description,
                            "symptom_description_uid": symptomsBody.symptom_description_uid,
                            // "symptom_description_uid": primary_symptom_description_uid,
                            "symptom_description_keywords": symptomsBody.symptom_description_keywords,
                            // "symptom_description_localization": symptomsBody.symptom_description_localization || [],
                            "symptom_description_localization": symptom_description_localization,
                            "symptom_image": []
                        }

                        // check for already existed or not
                        if (secondary_phenostage_id !== '') {
                            const isExists = await smtSymptomsModel.find({
                                crop_id: { $eq: crop_id },
                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                symptom_name: { $eq: symptomsBody.symptom_name.toLowerCase() }
                            });

                            if (!isExists.length) {
                                const primarySymptomsData = await smtSymptomsModel.create({...primary_symptoms_obj });

                                const primary_symptoms_id = primarySymptomsData._id;
                                let symptoms_id = primary_symptoms_id;

                                if (symptomsBody.secondary_symptom_name) {

                                    let secondary_symptom_localization = [{
                                            "code": "tg",
                                            "language": "telugu",
                                            "data": (symptomsBody.secondary_symptom_localization_tg || "").trim()
                                        },
                                        {
                                            "code": "hi",
                                            "language": "hindi",
                                            "data": (symptomsBody.secondary_symptom_localization_hi || "").trim()
                                        },
                                        {
                                            "code": "kn",
                                            "language": "kannada",
                                            "data": (symptomsBody.secondary_symptom_localization_kn || "").trim()
                                        }
                                    ];

                                    let secondary_symptom_description_localization = [{
                                            "code": "tg",
                                            "language": "telugu",
                                            "data": (symptomsBody.secondary_symptom_description_localization_tg || "").trim()
                                        },
                                        {
                                            "code": "hi",
                                            "language": "hindi",
                                            "data": (symptomsBody.secondary_symptom_description_localization_hi || "").trim()
                                        },
                                        {
                                            "code": "kn",
                                            "language": "kannada",
                                            "data": (symptomsBody.secondary_symptom_description_localization_kn || "").trim()
                                        }
                                    ];

                                    let secondary_symptom_uid = generateUID(secondary_symptom_name_label, symptomsBody.secondary_symptom_name);
                                    let secondary_symptom_description_uid = generateUID(secondary_symptom_description_label, symptomsBody.secondary_symptom_name);

                                    const secondary_symptom_obj = {
                                        "crop_id": crop_id,
                                        "primary_phenostage_id": primary_phenostage_id,
                                        "secondary_phenostage_id": secondary_phenostage_id,
                                        "morphological_incidence_id": morphological_incidence_id,
                                        "parent_id": primary_symptoms_id,
                                        "symptom_name": symptomsBody.secondary_symptom_name.toLowerCase(),
                                        "symptom_uid": symptomsBody.secondary_symptom_uid,
                                        // "symptom_uid": secondary_symptom_uid,
                                        "symptom_keywords": symptomsBody.secondary_symptom_keywords,
                                        // "symptom_localization": symptomsBody.secondary_symptom_localization || [],
                                        "symptom_localization": secondary_symptom_localization,
                                        "symptom_description": symptomsBody.secondary_symptom_description,
                                        "symptom_description_uid": symptomsBody.secondary_symptom_description_uid,
                                        // "symptom_description_uid": secondary_symptom_description_uid,
                                        "symptom_description_keywords": symptomsBody.secondary_symptom_description_keywords,
                                        // "symptom_description_localization": symptomsBody.secondary_symptom_description_localization || [],
                                        "symptom_description_localization": secondary_symptom_description_localization,
                                        "symptom_image": []
                                    };

                                    // check for already existed or not
                                    const isExists = await smtSymptomsModel.find({
                                        crop_id: { $eq: crop_id },
                                        primary_phenostage_id: { $eq: primary_phenostage_id },
                                        secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                        morphological_incidence_id: { $eq: morphological_incidence_id },
                                        parent_id: { $eq: primary_symptoms_id },
                                        symptom_name: { $eq: symptomsBody.secondary_symptom_name.toLowerCase() }
                                    });

                                    if (!isExists.length) {
                                        const secondarySymptomsData = await smtSymptomsModel.create({...secondary_symptom_obj });

                                        symptoms_id = secondarySymptomsData._id;
                                    } else {
                                        symptoms_id = isExists[0]._id;

                                        // Update secondary_symptoms
                                        const updateSecondarySymptoms = await smtSymptomsModel.updateOne({
                                            _id: symptoms_id
                                        }, {
                                            $set: {
                                                symptom_localization: secondary_symptom_localization,
                                                symptom_description_localization: secondary_symptom_description_localization
                                            }
                                        });
                                    }
                                }

                                let stress_localization = [{
                                        "code": "tg",
                                        "language": "telugu",
                                        "data": (symptomsBody.stress_localization_tg || "").trim()
                                    },
                                    {
                                        "code": "hi",
                                        "language": "hindi",
                                        "data": (symptomsBody.stress_localization_hi || "").trim()
                                    },
                                    {
                                        "code": "kn",
                                        "language": "kannada",
                                        "data": (symptomsBody.stress_localization_kn || "").trim()
                                    }
                                ];

                                let stress_name_uid = generateUID(stress_label, symptomsBody.stress_name);
                                const stress_uid_without_label = stress_name_uid.replace(`${stress_label}.`, '');

                                const stress_obj = {
                                    "crop_id": crop_id,
                                    "primary_phenostage_id": primary_phenostage_id,
                                    "secondary_phenostage_id": secondary_phenostage_id,
                                    "morphological_incidence_id": morphological_incidence_id,
                                    "symptom_id": symptoms_id,
                                    "stress_name": symptomsBody.stress_name.toLowerCase(),
                                    "stress_uid": symptomsBody.stress_uid,
                                    // "stress_uid": stress_name_uid,
                                    "stress_keywords": symptomsBody.stress_keywords,
                                    // "stress_localization": symptomsBody.stress_localization || [],
                                    "stress_localization": stress_localization,
                                    "stress_image": []
                                };

                                // check for already existed or not
                                const isExistsStress = await smtStressModel.find({
                                    crop_id: { $eq: crop_id },
                                    primary_phenostage_id: { $eq: primary_phenostage_id },
                                    secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                    morphological_incidence_id: { $eq: morphological_incidence_id },
                                    symptom_id: { $eq: symptoms_id },
                                    stress_name: { $eq: symptomsBody.stress_name.toLowerCase() }
                                });

                                if (!isExistsStress.length) {
                                    const stressData = await smtStressModel.create({...stress_obj });

                                    const stress_id = stressData._id;

                                    // const arr1 = [];

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                    // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                    "code": "tg",
                                                    "language": "telugu",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                                },
                                                {
                                                    "code": "hi",
                                                    "language": "hindi",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                                }
                                            ];

                                            const rmKey = `remedial_measure_name_${rm_index}`;
                                            // Check if the column name exists in the data object
                                            if (rmKey in symptomsBody) {
                                                const final_rm_label = `${remedial_measure_name_label}${rm_index}`;
                                                // symptomsBody[`remedial_measure_uid_${rm_index}`] = `${final_rm_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                            }

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                            "code": "tg",
                                                            "language": "telugu",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                        },
                                                        {
                                                            "code": "hi",
                                                            "language": "hindi",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                        }
                                                    ];

                                                    const rm_brand_key = `rm_${rm_index}_brand_name_${rm_brand_index}`;
                                                    // Check if the column name exists in the data object
                                                    if (rm_brand_key in symptomsBody) {
                                                        const final_rm_brand_label = `${remedial_measure_brand_name_label}${rm_brand_index}.${remedial_measure_name_label}${rm_index}`;
                                                        // symptomsBody[`rm_${rm_index}_brand_uid_${rm_brand_index}`] = `${final_rm_brand_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                                    }

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('1] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('1] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }
                                    // console.log('remedial_measure_obj count : ', arr1.length);

                                } else {

                                    const stress_id = isExistsStress[0]._id;

                                    // Update stress
                                    const updateStress = await smtStressModel.updateOne({
                                        _id: stress_id
                                    }, {
                                        $set: {
                                            stress_localization
                                        }
                                    });

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                    // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                    "code": "tg",
                                                    "language": "telugu",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                                },
                                                {
                                                    "code": "hi",
                                                    "language": "hindi",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                                }
                                            ];

                                            const rmKey = `remedial_measure_name_${rm_index}`;
                                            // Check if the column name exists in the data object
                                            if (rmKey in symptomsBody) {
                                                const final_rm_label = `${remedial_measure_name_label}${rm_index}`;
                                                // symptomsBody[`remedial_measure_uid_${rm_index}`] = `${final_rm_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                            }

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                            "code": "tg",
                                                            "language": "telugu",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                        },
                                                        {
                                                            "code": "hi",
                                                            "language": "hindi",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                        }
                                                    ];

                                                    const rm_brand_key = `rm_${rm_index}_brand_name_${rm_brand_index}`;
                                                    // Check if the column name exists in the data object
                                                    if (rm_brand_key in symptomsBody) {
                                                        const final_rm_brand_label = `${remedial_measure_brand_name_label}${rm_brand_index}.${remedial_measure_name_label}${rm_index}`;
                                                        // symptomsBody[`rm_${rm_index}_brand_uid_${rm_brand_index}`] = `${final_rm_brand_label}.${stress_uid_without_label}`;      // have to remove this comment when UID will generate automatically
                                                    }

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('1] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('1] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }

                                }
                            } else {
                                const primary_symptoms_id = isExists[0]._id;

                                // Update primary_symptoms
                                const updatePrimarySymptoms = await smtSymptomsModel.updateOne({
                                    _id: primary_symptoms_id
                                }, {
                                    $set: {
                                        symptom_localization,
                                        symptom_description_localization
                                    }
                                });

                                let symptoms_id = primary_symptoms_id;

                                if (symptomsBody.secondary_symptom_name) {

                                    let secondary_symptom_localization = [{
                                            "code": "tg",
                                            "language": "telugu",
                                            "data": (symptomsBody.secondary_symptom_localization_tg || "").trim()
                                        },
                                        {
                                            "code": "hi",
                                            "language": "hindi",
                                            "data": (symptomsBody.secondary_symptom_localization_hi || "").trim()
                                        },
                                        {
                                            "code": "kn",
                                            "language": "kannada",
                                            "data": (symptomsBody.secondary_symptom_localization_kn || "").trim()
                                        }
                                    ];

                                    let secondary_symptom_description_localization = [{
                                            "code": "tg",
                                            "language": "telugu",
                                            "data": (symptomsBody.secondary_symptom_description_localization_tg || "").trim()
                                        },
                                        {
                                            "code": "hi",
                                            "language": "hindi",
                                            "data": (symptomsBody.secondary_symptom_description_localization_hi || "").trim()
                                        },
                                        {
                                            "code": "kn",
                                            "language": "kannada",
                                            "data": (symptomsBody.secondary_symptom_description_localization_kn || "").trim()
                                        }
                                    ];

                                    let secondary_symptom_uid = generateUID(secondary_symptom_name_label, symptomsBody.secondary_symptom_name);
                                    let secondary_symptom_description_uid = generateUID(secondary_symptom_description_label, symptomsBody.secondary_symptom_name);

                                    const secondary_symptom_obj = {
                                        "crop_id": crop_id,
                                        "primary_phenostage_id": primary_phenostage_id,
                                        "secondary_phenostage_id": secondary_phenostage_id,
                                        "morphological_incidence_id": morphological_incidence_id,
                                        "parent_id": primary_symptoms_id,
                                        "symptom_name": symptomsBody.secondary_symptom_name.toLowerCase(),
                                        "symptom_uid": symptomsBody.secondary_symptom_uid,
                                        // "symptom_uid": secondary_symptom_uid,
                                        "symptom_keywords": symptomsBody.secondary_symptom_keywords,
                                        // "symptom_localization": symptomsBody.secondary_symptom_localization || [],
                                        "symptom_localization": secondary_symptom_localization,
                                        "symptom_description": symptomsBody.secondary_symptom_description,
                                        "symptom_description_uid": symptomsBody.secondary_symptom_description_uid,
                                        // "symptom_description_uid": secondary_symptom_description_uid,
                                        "symptom_description_keywords": symptomsBody.secondary_symptom_description_keywords,
                                        // "symptom_description_localization": symptomsBody.secondary_symptom_description_localization || [],
                                        "symptom_description_localization": secondary_symptom_description_localization,
                                        "symptom_image": []
                                    };

                                    // check for already existed or not
                                    const isExists = await smtSymptomsModel.find({
                                        crop_id: { $eq: crop_id },
                                        primary_phenostage_id: { $eq: primary_phenostage_id },
                                        secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                        morphological_incidence_id: { $eq: morphological_incidence_id },
                                        parent_id: { $eq: primary_symptoms_id },
                                        symptom_name: { $eq: symptomsBody.secondary_symptom_name.toLowerCase() }
                                    });

                                    if (!isExists.length) {
                                        const secondarySymptomsData = await smtSymptomsModel.create({...secondary_symptom_obj });

                                        symptoms_id = secondarySymptomsData._id;
                                    } else {
                                        symptoms_id = isExists[0]._id;

                                        // Update secondary_symptoms
                                        const updateSecondarySymptoms = await smtSymptomsModel.updateOne({
                                            _id: symptoms_id
                                        }, {
                                            $set: {
                                                symptom_localization: secondary_symptom_localization,
                                                symptom_description_localization: secondary_symptom_description_localization
                                            }
                                        });
                                    }
                                }

                                let stress_localization = [{
                                        "code": "tg",
                                        "language": "telugu",
                                        "data": (symptomsBody.stress_localization_tg || "").trim()
                                    },
                                    {
                                        "code": "hi",
                                        "language": "hindi",
                                        "data": (symptomsBody.stress_localization_hi || "").trim()
                                    },
                                    {
                                        "code": "kn",
                                        "language": "kannada",
                                        "data": (symptomsBody.stress_localization_kn || "").trim()
                                    }
                                ];

                                let stress_name_uid = generateUID(stress_label, symptomsBody.stress_name);
                                const stress_uid_without_label = stress_name_uid.replace(`${stress_label}.`, '');
                                
                                const stress_obj = {
                                    "crop_id": crop_id,
                                    "primary_phenostage_id": primary_phenostage_id,
                                    "secondary_phenostage_id": secondary_phenostage_id,
                                    "morphological_incidence_id": morphological_incidence_id,
                                    "symptom_id": symptoms_id,
                                    "stress_name": symptomsBody.stress_name.toLowerCase(),
                                    "stress_uid": symptomsBody.stress_uid,
                                    // "stress_uid": stress_name_uid,
                                    "stress_keywords": symptomsBody.stress_keywords,
                                    // "stress_localization": symptomsBody.stress_localization || [],
                                    "stress_localization": stress_localization,
                                    "stress_image": []
                                };

                                // check for already existed or not
                                const isExistsStress = await smtStressModel.find({
                                    crop_id: { $eq: crop_id },
                                    primary_phenostage_id: { $eq: primary_phenostage_id },
                                    secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                    morphological_incidence_id: { $eq: morphological_incidence_id },
                                    symptom_id: { $eq: symptoms_id },
                                    stress_name: { $eq: symptomsBody.stress_name.toLowerCase() }
                                });

                                if (!isExistsStress.length) {
                                    const stressData = await smtStressModel.create({...stress_obj });

                                    const stress_id = stressData._id;

                                    // const arr1 = [];

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                    // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                    "code": "tg",
                                                    "language": "telugu",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                                },
                                                {
                                                    "code": "hi",
                                                    "language": "hindi",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                                }
                                            ];

                                            const rmKey = `remedial_measure_name_${rm_index}`;
                                            // Check if the column name exists in the data object
                                            if (rmKey in symptomsBody) {
                                                const final_rm_label = `${remedial_measure_name_label}${rm_index}`;
                                                // symptomsBody[`remedial_measure_uid_${rm_index}`] = `${final_rm_label}.${stress_uid_without_label}`;      // have to remove this comment when UID will generate automatically
                                            }

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                            "code": "tg",
                                                            "language": "telugu",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                        },
                                                        {
                                                            "code": "hi",
                                                            "language": "hindi",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                        }
                                                    ];

                                                    const rm_brand_key = `rm_${rm_index}_brand_name_${rm_brand_index}`;
                                                    // Check if the column name exists in the data object
                                                    if (rm_brand_key in symptomsBody) {
                                                        const final_rm_brand_label = `${remedial_measure_brand_name_label}${rm_brand_index}.${remedial_measure_name_label}${rm_index}`;
                                                        // symptomsBody[`rm_${rm_index}_brand_uid_${rm_brand_index}`] = `${final_rm_brand_label}.${stress_uid_without_label}`;      // have to remove this comment when UID will generate automatically
                                                    }

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('2] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('2] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }
                                    // console.log('remedial_measure_obj count : ', arr1.length);

                                } else {

                                    const stress_id = isExistsStress[0]._id;

                                    // Update stress
                                    const updateStress = await smtStressModel.updateOne({
                                        _id: stress_id
                                    }, {
                                        $set: {
                                            stress_localization
                                        }
                                    });

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                    // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                    "code": "tg",
                                                    "language": "telugu",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                                },
                                                {
                                                    "code": "hi",
                                                    "language": "hindi",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                                }
                                            ];

                                            const rmKey = `remedial_measure_name_${rm_index}`;
                                            // Check if the column name exists in the data object
                                            if (rmKey in symptomsBody) {
                                                const final_rm_label = `${remedial_measure_name_label}${rm_index}`;
                                                // symptomsBody[`remedial_measure_uid_${rm_index}`] = `${final_rm_label}.${stress_uid_without_label}`;      // have to remove this comment when UID will generate automatically
                                            }

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                            "code": "tg",
                                                            "language": "telugu",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                        },
                                                        {
                                                            "code": "hi",
                                                            "language": "hindi",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                        }
                                                    ];

                                                    const rm_brand_key = `rm_${rm_index}_brand_name_${rm_brand_index}`;
                                                    // Check if the column name exists in the data object
                                                    if (rm_brand_key in symptomsBody) {
                                                        const final_rm_brand_label = `${remedial_measure_brand_name_label}${rm_brand_index}.${remedial_measure_name_label}${rm_index}`;
                                                        // symptomsBody[`rm_${rm_index}_brand_uid_${rm_brand_index}`] = `${final_rm_brand_label}.${stress_uid_without_label}`;      // have to remove this comment when UID will generate automatically
                                                    }

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('2] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('2] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }

                                }
                            }
                        } else {
                            const isExists = await smtSymptomsModel.find({
                                crop_id: { $eq: crop_id },
                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                symptom_name: { $eq: symptomsBody.symptom_name.toLowerCase() }
                            });

                            if (!isExists.length) {
                                const primarySymptomsData = await smtSymptomsModel.create({...primary_symptoms_obj });

                                const primary_symptoms_id = primarySymptomsData._id;
                                let symptoms_id = primary_symptoms_id;

                                if (symptomsBody.secondary_symptom_name) {

                                    let secondary_symptom_localization = [{
                                            "code": "tg",
                                            "language": "telugu",
                                            "data": (symptomsBody.secondary_symptom_localization_tg || "").trim()
                                        },
                                        {
                                            "code": "hi",
                                            "language": "hindi",
                                            "data": (symptomsBody.secondary_symptom_localization_hi || "").trim()
                                        },
                                        {
                                            "code": "kn",
                                            "language": "kannada",
                                            "data": (symptomsBody.secondary_symptom_localization_kn || "").trim()
                                        }
                                    ];

                                    let secondary_symptom_description_localization = [{
                                            "code": "tg",
                                            "language": "telugu",
                                            "data": (symptomsBody.secondary_symptom_description_localization_tg || "").trim()
                                        },
                                        {
                                            "code": "hi",
                                            "language": "hindi",
                                            "data": (symptomsBody.secondary_symptom_description_localization_hi || "").trim()
                                        },
                                        {
                                            "code": "kn",
                                            "language": "kannada",
                                            "data": (symptomsBody.secondary_symptom_description_localization_kn || "").trim()
                                        }
                                    ];

                                    let secondary_symptom_uid = generateUID(secondary_symptom_name_label, symptomsBody.secondary_symptom_name);
                                    let secondary_symptom_description_uid = generateUID(secondary_symptom_description_label, symptomsBody.secondary_symptom_name);

                                    const secondary_symptom_obj = {
                                        "crop_id": crop_id,
                                        "primary_phenostage_id": primary_phenostage_id,
                                        "secondary_phenostage_id": secondary_phenostage_id,
                                        "morphological_incidence_id": morphological_incidence_id,
                                        "parent_id": primary_symptoms_id,
                                        "symptom_name": symptomsBody.secondary_symptom_name.toLowerCase(),
                                        "symptom_uid": symptomsBody.secondary_symptom_uid,
                                        // "symptom_uid": secondary_symptom_uid,
                                        "symptom_keywords": symptomsBody.secondary_symptom_keywords,
                                        // "symptom_localization": symptomsBody.secondary_symptom_localization || [],
                                        "symptom_localization": secondary_symptom_localization,
                                        "symptom_description": symptomsBody.secondary_symptom_description,
                                        "symptom_description_uid": symptomsBody.secondary_symptom_description_uid,
                                        // "symptom_description_uid": secondary_symptom_description_uid,
                                        "symptom_description_keywords": symptomsBody.secondary_symptom_description_keywords,
                                        // "symptom_description_localization": symptomsBody.secondary_symptom_description_localization || [],
                                        "symptom_description_localization": secondary_symptom_description_localization,
                                        "symptom_image": []
                                    };

                                    // check for already existed or not
                                    const isExists = await smtSymptomsModel.find({
                                        crop_id: { $eq: crop_id },
                                        primary_phenostage_id: { $eq: primary_phenostage_id },
                                        morphological_incidence_id: { $eq: morphological_incidence_id },
                                        parent_id: { $eq: primary_symptoms_id },
                                        symptom_name: { $eq: symptomsBody.secondary_symptom_name.toLowerCase() }
                                    });

                                    if (!isExists.length) {
                                        const secondarySymptomsData = await smtSymptomsModel.create({...secondary_symptom_obj });

                                        symptoms_id = secondarySymptomsData._id;
                                    } else {
                                        symptoms_id = isExists[0]._id;

                                        // Update secondary_symptoms
                                        const updateSecondarySymptoms = await smtSymptomsModel.updateOne({
                                            _id: symptoms_id
                                        }, {
                                            $set: {
                                                symptom_localization: secondary_symptom_localization,
                                                symptom_description_localization: secondary_symptom_description_localization
                                            }
                                        });
                                    }
                                }

                                let stress_localization = [{
                                        "code": "tg",
                                        "language": "telugu",
                                        "data": (symptomsBody.stress_localization_tg || "").trim()
                                    },
                                    {
                                        "code": "hi",
                                        "language": "hindi",
                                        "data": (symptomsBody.stress_localization_hi || "").trim()
                                    },
                                    {
                                        "code": "kn",
                                        "language": "kannada",
                                        "data": (symptomsBody.stress_localization_kn || "").trim()
                                    }
                                ];

                                let stress_name_uid = generateUID(stress_label, symptomsBody.stress_name);
                                const stress_uid_without_label = stress_name_uid.replace(`${stress_label}.`, '');                                

                                const stress_obj = {
                                    "crop_id": crop_id,
                                    "primary_phenostage_id": primary_phenostage_id,
                                    "secondary_phenostage_id": secondary_phenostage_id,
                                    "morphological_incidence_id": morphological_incidence_id,
                                    "symptom_id": symptoms_id,
                                    "stress_name": symptomsBody.stress_name.toLowerCase(),
                                    "stress_uid": symptomsBody.stress_uid,
                                    // "stress_uid": stress_name_uid,
                                    "stress_keywords": symptomsBody.stress_keywords,
                                    // "stress_localization": symptomsBody.stress_localization || [],
                                    "stress_localization": stress_localization,
                                    "stress_image": []
                                };

                                // check for already existed or not
                                const isExistsStress = await smtStressModel.find({
                                    crop_id: { $eq: crop_id },
                                    primary_phenostage_id: { $eq: primary_phenostage_id },
                                    morphological_incidence_id: { $eq: morphological_incidence_id },
                                    symptom_id: { $eq: symptoms_id },
                                    stress_name: { $eq: symptomsBody.stress_name.toLowerCase() }
                                });

                                if (!isExistsStress.length) {
                                    const stressData = await smtStressModel.create({...stress_obj });

                                    const stress_id = stressData._id;

                                    // const arr1 = [];

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                    // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                    "code": "tg",
                                                    "language": "telugu",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                                },
                                                {
                                                    "code": "hi",
                                                    "language": "hindi",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                                }
                                            ];

                                            console.log('=================================================================');                                            
                                            console.log('Prathamesh checking : ', 'remedial_measure_name_' + rm_index);                                            

                                            const rmKey = `remedial_measure_name_${rm_index}`;
                                            // Check if the column name exists in the data object
                                            if (rmKey in symptomsBody) {
                                                const final_rm_label = `${remedial_measure_name_label}${rm_index}`;
                                                // symptomsBody[`remedial_measure_uid_${rm_index}`] = `${final_rm_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                            }

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                            "code": "tg",
                                                            "language": "telugu",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                        },
                                                        {
                                                            "code": "hi",
                                                            "language": "hindi",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                        }
                                                    ];

                                                    const rm_brand_key = `rm_${rm_index}_brand_name_${rm_brand_index}`;
                                                    // Check if the column name exists in the data object
                                                    if (rm_brand_key in symptomsBody) {
                                                        const final_rm_brand_label = `${remedial_measure_brand_name_label}${rm_brand_index}.${remedial_measure_name_label}${rm_index}`;
                                                        // symptomsBody[`rm_${rm_index}_brand_uid_${rm_brand_index}`] = `${final_rm_brand_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                                    }

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('3] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('3] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }
                                    // console.log('remedial_measure_obj count : ', arr1.length);

                                } else {

                                    const stress_id = isExistsStress[0]._id;

                                    // Update stress
                                    const updateStress = await smtStressModel.updateOne({
                                        _id: stress_id
                                    }, {
                                        $set: {
                                            stress_localization
                                        }
                                    });

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                    // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                    "code": "tg",
                                                    "language": "telugu",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                                },
                                                {
                                                    "code": "hi",
                                                    "language": "hindi",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                                }
                                            ];

                                            const rmKey = `remedial_measure_name_${rm_index}`;
                                            // Check if the column name exists in the data object
                                            if (rmKey in symptomsBody) {
                                                const final_rm_label = `${remedial_measure_name_label}${rm_index}`;
                                                // symptomsBody[`remedial_measure_uid_${rm_index}`] = `${final_rm_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                            }

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                            "code": "tg",
                                                            "language": "telugu",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                        },
                                                        {
                                                            "code": "hi",
                                                            "language": "hindi",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                        }
                                                    ];

                                                    const rm_brand_key = `rm_${rm_index}_brand_name_${rm_brand_index}`;
                                                    // Check if the column name exists in the data object
                                                    if (rm_brand_key in symptomsBody) {
                                                        const final_rm_brand_label = `${remedial_measure_brand_name_label}${rm_brand_index}.${remedial_measure_name_label}${rm_index}`;
                                                        // symptomsBody[`rm_${rm_index}_brand_uid_${rm_brand_index}`] = `${final_rm_brand_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                                    }

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('3] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('3] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }

                                }
                            } else {
                                const primary_symptoms_id = isExists[0]._id;

                                // Update primary_symptoms
                                const updatePrimarySymptoms = await smtSymptomsModel.updateOne({
                                    _id: primary_symptoms_id
                                }, {
                                    $set: {
                                        symptom_localization,
                                        symptom_description_localization
                                    }
                                });

                                let symptoms_id = primary_symptoms_id;

                                if (symptomsBody.secondary_symptom_name) {

                                    let secondary_symptom_localization = [{
                                            "code": "tg",
                                            "language": "telugu",
                                            "data": (symptomsBody.secondary_symptom_localization_tg || "").trim()
                                        },
                                        {
                                            "code": "hi",
                                            "language": "hindi",
                                            "data": (symptomsBody.secondary_symptom_localization_hi || "").trim()
                                        },
                                        {
                                            "code": "kn",
                                            "language": "kannada",
                                            "data": (symptomsBody.secondary_symptom_localization_kn || "").trim()
                                        }
                                    ];

                                    let secondary_symptom_description_localization = [{
                                            "code": "tg",
                                            "language": "telugu",
                                            "data": (symptomsBody.secondary_symptom_description_localization_tg || "").trim()
                                        },
                                        {
                                            "code": "hi",
                                            "language": "hindi",
                                            "data": (symptomsBody.secondary_symptom_description_localization_hi || "").trim()
                                        },
                                        {
                                            "code": "kn",
                                            "language": "kannada",
                                            "data": (symptomsBody.secondary_symptom_description_localization_kn || "").trim()
                                        }
                                    ];

                                    let secondary_symptom_uid = generateUID(secondary_symptom_name_label, symptomsBody.secondary_symptom_name);
                                    let secondary_symptom_description_uid = generateUID(secondary_symptom_description_label, symptomsBody.secondary_symptom_name);

                                    const secondary_symptom_obj = {
                                        "crop_id": crop_id,
                                        "primary_phenostage_id": primary_phenostage_id,
                                        "secondary_phenostage_id": secondary_phenostage_id,
                                        "morphological_incidence_id": morphological_incidence_id,
                                        "parent_id": primary_symptoms_id,
                                        "symptom_name": symptomsBody.secondary_symptom_name.toLowerCase(),
                                        "symptom_uid": symptomsBody.secondary_symptom_uid,
                                        // "symptom_uid": secondary_symptom_uid,
                                        "symptom_keywords": symptomsBody.secondary_symptom_keywords,
                                        // "symptom_localization": symptomsBody.secondary_symptom_localization || [],
                                        "symptom_localization": secondary_symptom_localization,
                                        "symptom_description": symptomsBody.secondary_symptom_description,
                                        "symptom_description_uid": symptomsBody.secondary_symptom_description_uid,
                                        // "symptom_description_uid": secondary_symptom_description_uid,
                                        "symptom_description_keywords": symptomsBody.secondary_symptom_description_keywords,
                                        // "symptom_description_localization": symptomsBody.secondary_symptom_description_localization || [],
                                        "symptom_description_localization": secondary_symptom_description_localization,
                                        "symptom_image": []
                                    };

                                    // check for already existed or not
                                    const isExists = await smtSymptomsModel.find({
                                        crop_id: { $eq: crop_id },
                                        primary_phenostage_id: { $eq: primary_phenostage_id },
                                        morphological_incidence_id: { $eq: morphological_incidence_id },
                                        parent_id: { $eq: primary_symptoms_id },
                                        symptom_name: { $eq: symptomsBody.secondary_symptom_name.toLowerCase() }
                                    });

                                    if (!isExists.length) {
                                        const secondarySymptomsData = await smtSymptomsModel.create({...secondary_symptom_obj });

                                        symptoms_id = secondarySymptomsData._id;
                                    } else {
                                        symptoms_id = isExists[0]._id;

                                        // Update secondary_symptoms
                                        const updateSecondarySymptoms = await smtSymptomsModel.updateOne({
                                            _id: symptoms_id
                                        }, {
                                            $set: {
                                                symptom_localization: secondary_symptom_localization,
                                                symptom_description_localization: secondary_symptom_description_localization
                                            }
                                        });
                                    }
                                }

                                let stress_localization = [{
                                        "code": "tg",
                                        "language": "telugu",
                                        "data": (symptomsBody.stress_localization_tg || "").trim()
                                    },
                                    {
                                        "code": "hi",
                                        "language": "hindi",
                                        "data": (symptomsBody.stress_localization_hi || "").trim()
                                    },
                                    {
                                        "code": "kn",
                                        "language": "kannada",
                                        "data": (symptomsBody.stress_localization_kn || "").trim()
                                    }
                                ];

                                let stress_name_uid = generateUID(stress_label, symptomsBody.stress_name);
                                const stress_uid_without_label = stress_name_uid.replace(`${stress_label}.`, '');
                                

                                const stress_obj = {
                                    "crop_id": crop_id,
                                    "primary_phenostage_id": primary_phenostage_id,
                                    "secondary_phenostage_id": secondary_phenostage_id,
                                    "morphological_incidence_id": morphological_incidence_id,
                                    "symptom_id": symptoms_id,
                                    "stress_name": symptomsBody.stress_name.toLowerCase(),
                                    "stress_uid": symptomsBody.stress_uid,
                                    // "stress_uid": stress_name_uid,
                                    "stress_keywords": symptomsBody.stress_keywords,
                                    // "stress_localization": symptomsBody.stress_localization || [],
                                    "stress_localization": stress_localization,
                                    "stress_image": []
                                };

                                // check for already existed or not
                                const isExistsStress = await smtStressModel.find({
                                    crop_id: { $eq: crop_id },
                                    primary_phenostage_id: { $eq: primary_phenostage_id },
                                    morphological_incidence_id: { $eq: morphological_incidence_id },
                                    symptom_id: { $eq: symptoms_id },
                                    stress_name: { $eq: symptomsBody.stress_name.toLowerCase() }
                                });

                                if (!isExistsStress.length) {
                                    const stressData = await smtStressModel.create({...stress_obj });

                                    const stress_id = stressData._id;

                                    // const arr1 = [];

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                    // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                    "code": "tg",
                                                    "language": "telugu",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                                },
                                                {
                                                    "code": "hi",
                                                    "language": "hindi",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                                }
                                            ];

                                            const rmKey = `remedial_measure_name_${rm_index}`;
                                            // Check if the column name exists in the data object
                                            if (rmKey in symptomsBody) {
                                                const final_rm_label = `${remedial_measure_name_label}${rm_index}`;
                                                // symptomsBody[`remedial_measure_uid_${rm_index}`] = `${final_rm_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                            }

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                            "code": "tg",
                                                            "language": "telugu",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                        },
                                                        {
                                                            "code": "hi",
                                                            "language": "hindi",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                        }
                                                    ];

                                                    const rm_brand_key = `rm_${rm_index}_brand_name_${rm_brand_index}`;
                                                    // Check if the column name exists in the data object
                                                    if (rm_brand_key in symptomsBody) {
                                                        const final_rm_brand_label = `${remedial_measure_brand_name_label}${rm_brand_index}.${remedial_measure_name_label}${rm_index}`;
                                                        // symptomsBody[`rm_${rm_index}_brand_uid_${rm_brand_index}`] = `${final_rm_brand_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                                    }

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('4] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('4] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }
                                    // console.log('remedial_measure_obj count : ', arr1.length);

                                } else {

                                    const stress_id = isExistsStress[0]._id;

                                    // Update stress
                                    const updateStress = await smtStressModel.updateOne({
                                        _id: stress_id
                                    }, {
                                        $set: {
                                            stress_localization
                                        }
                                    });

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                    // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                    "code": "tg",
                                                    "language": "telugu",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                                },
                                                {
                                                    "code": "hi",
                                                    "language": "hindi",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                                }
                                            ];

                                            const rmKey = `remedial_measure_name_${rm_index}`;
                                            // Check if the column name exists in the data object
                                            if (rmKey in symptomsBody) {
                                                const final_rm_label = `${remedial_measure_name_label}${rm_index}`;
                                                // symptomsBody[`remedial_measure_uid_${rm_index}`] = `${final_rm_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                            }

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                            "code": "tg",
                                                            "language": "telugu",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                        },
                                                        {
                                                            "code": "hi",
                                                            "language": "hindi",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                        }
                                                    ];

                                                    const rm_brand_key = `rm_${rm_index}_brand_name_${rm_brand_index}`;
                                                    // Check if the column name exists in the data object
                                                    if (rm_brand_key in symptomsBody) {
                                                        const final_rm_brand_label = `${remedial_measure_brand_name_label}${rm_brand_index}.${remedial_measure_name_label}${rm_index}`;
                                                        // symptomsBody[`rm_${rm_index}_brand_uid_${rm_brand_index}`] = `${final_rm_brand_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                                    }

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('4] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('4] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }

                                }
                            }
                        }
                    }
                }
            });

        res.send({ status: 200, success: true, message: '4. Symptom Data CSV Imported' });
    } catch (error) {
        res.status(400).json({ success: false, error_message: error.errorMessage })
    }
};

const importSymptomsDataCsv = async (req, res) => {
    try {

        const { crop_id } = req.body;

        csv()
            .fromFile(req.file.path)
            .then(async (response) => {
                if (response.length) {

                    let primary_phenostage_id = '';
                    let secondary_phenostage_id = '';
                    let morphological_incidence_id = '';

                    const primary_symptom_name_label = 'PSyN';
                    const primary_symptom_description_label = 'PSyD';
                    const secondary_symptom_name_label = 'SSyN';
                    const secondary_symptom_description_label = 'SSyD';
                    const stress_label = 'St';
                    const remedial_measure_name_label = 'RM';
                    const remedial_measure_brand_name_label = 'TN';

                    for (let i = 0; i < response.length; i++) {
                        const { ...symptomsBody } = response[i];

                        if (symptomsBody.phenostage !== '') {

                            // get primary phenostage id
                            const getPrimaryPhenostageData = await smtPrimaryPhenostageModel.find({ crop_id: { $eq: crop_id }, phenostage: { $eq: symptomsBody.phenostage.toLowerCase() } })
                            // console.log('=========================================');
                            // primary_phenostage_id = getPrimaryPhenostageData[0]._id;

                            if (getPrimaryPhenostageData[0].parent_id !== null) {
                                // console.log('Secondary Phenostage');
                                primary_phenostage_id = getPrimaryPhenostageData[0].parent_id;
                                secondary_phenostage_id = getPrimaryPhenostageData[0]._id;
                            } else {
                                // console.log('Primary Phenostage');
                                primary_phenostage_id = getPrimaryPhenostageData[0]._id;
                                secondary_phenostage_id = '';
                            }
                        }

                        // get the morphological incidence id
                        if (secondary_phenostage_id !== '') {
                            const getMorphologicalIncidenceData = await smtMorphologicalIncidenceModel.find({
                                crop_id: { $eq: crop_id },
                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                morphological_incidence: { $eq: symptomsBody.morphological_incidence.toLowerCase() }
                            });

                            morphological_incidence_id = getMorphologicalIncidenceData[0]._id;

                        } else {
                            const getMorphologicalIncidenceData = await smtMorphologicalIncidenceModel.find({
                                crop_id: { $eq: crop_id },
                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                morphological_incidence: { $eq: symptomsBody.morphological_incidence.toLowerCase() }
                            });

                            morphological_incidence_id = getMorphologicalIncidenceData[0]._id;
                        }

                        let symptom_localization = [{
                            "code": "tg",
                            "language": "telugu",
                            "data": (symptomsBody.symptom_localization_tg || "").trim()
                        },
                        {
                            "code": "hi",
                            "language": "hindi",
                            "data": (symptomsBody.symptom_localization_hi || "").trim()
                        },
                        {
                            "code": "kn",
                            "language": "kannada",
                            "data": (symptomsBody.symptom_localization_kn || "").trim()
                        }
                        ];

                        let symptom_description_localization = [{
                            "code": "tg",
                            "language": "telugu",
                            "data": (symptomsBody.symptom_description_localization_tg || "").trim()
                        },
                        {
                            "code": "hi",
                            "language": "hindi",
                            "data": (symptomsBody.symptom_description_localization_hi || "").trim()
                        },
                        {
                            "code": "kn",
                            "language": "kannada",
                            "data": (symptomsBody.symptom_description_localization_kn || "").trim()
                        }
                        ];

                        let primary_symptom_name_uid = generateUID(primary_symptom_name_label, symptomsBody.symptom_name);
                        let primary_symptom_description_uid = generateUID(primary_symptom_description_label, symptomsBody.symptom_name);

                        let primary_symptoms_obj = {
                            "crop_id": crop_id,
                            "primary_phenostage_id": primary_phenostage_id,
                            "secondary_phenostage_id": secondary_phenostage_id,
                            "morphological_incidence_id": morphological_incidence_id,
                            "parent_id": "",
                            "symptom_name": symptomsBody.symptom_name.toLowerCase(),
                            "symptom_uid": symptomsBody.symptom_uid,
                            // "symptom_uid": primary_symptom_name_uid,
                            "symptom_keywords": symptomsBody.symptom_keywords,
                            // "symptom_localization": symptomsBody.symptom_localization || [],
                            "symptom_localization": symptom_localization,
                            "symptom_description": symptomsBody.symptom_description,
                            "symptom_description_uid": symptomsBody.symptom_description_uid,
                            // "symptom_description_uid": primary_symptom_description_uid,
                            "symptom_description_keywords": symptomsBody.symptom_description_keywords,
                            // "symptom_description_localization": symptomsBody.symptom_description_localization || [],
                            "symptom_description_localization": symptom_description_localization,
                            "symptom_image": []
                        }

                        // check for already existed or not
                        if (secondary_phenostage_id !== '') {
                            const isExists = await smtSymptomsModel.find({
                                crop_id: { $eq: crop_id },
                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                symptom_name: { $eq: symptomsBody.symptom_name.toLowerCase() }
                            });

                            if (!isExists.length) {
                                const primarySymptomsData = await smtSymptomsModel.create({ ...primary_symptoms_obj });

                                const primary_symptoms_id = primarySymptomsData._id;
                                let symptoms_id = primary_symptoms_id;

                                if (symptomsBody.secondary_symptom_name) {

                                    let secondary_symptom_localization = [{
                                        "code": "tg",
                                        "language": "telugu",
                                        "data": (symptomsBody.secondary_symptom_localization_tg || "").trim()
                                    },
                                    {
                                        "code": "hi",
                                        "language": "hindi",
                                        "data": (symptomsBody.secondary_symptom_localization_hi || "").trim()
                                    },
                                    {
                                        "code": "kn",
                                        "language": "kannada",
                                        "data": (symptomsBody.secondary_symptom_localization_kn || "").trim()
                                    }
                                    ];

                                    let secondary_symptom_description_localization = [{
                                        "code": "tg",
                                        "language": "telugu",
                                        "data": (symptomsBody.secondary_symptom_description_localization_tg || "").trim()
                                    },
                                    {
                                        "code": "hi",
                                        "language": "hindi",
                                        "data": (symptomsBody.secondary_symptom_description_localization_hi || "").trim()
                                    },
                                    {
                                        "code": "kn",
                                        "language": "kannada",
                                        "data": (symptomsBody.secondary_symptom_description_localization_kn || "").trim()
                                    }
                                    ];

                                    let secondary_symptom_uid = generateUID(secondary_symptom_name_label, symptomsBody.secondary_symptom_name);
                                    let secondary_symptom_description_uid = generateUID(secondary_symptom_description_label, symptomsBody.secondary_symptom_name);

                                    const secondary_symptom_obj = {
                                        "crop_id": crop_id,
                                        "primary_phenostage_id": primary_phenostage_id,
                                        "secondary_phenostage_id": secondary_phenostage_id,
                                        "morphological_incidence_id": morphological_incidence_id,
                                        "parent_id": primary_symptoms_id,
                                        "symptom_name": symptomsBody.secondary_symptom_name.toLowerCase(),
                                        "symptom_uid": symptomsBody.secondary_symptom_uid,
                                        // "symptom_uid": secondary_symptom_uid,
                                        "symptom_keywords": symptomsBody.secondary_symptom_keywords,
                                        // "symptom_localization": symptomsBody.secondary_symptom_localization || [],
                                        "symptom_localization": secondary_symptom_localization,
                                        "symptom_description": symptomsBody.secondary_symptom_description,
                                        "symptom_description_uid": symptomsBody.secondary_symptom_description_uid,
                                        // "symptom_description_uid": secondary_symptom_description_uid,
                                        "symptom_description_keywords": symptomsBody.secondary_symptom_description_keywords,
                                        // "symptom_description_localization": symptomsBody.secondary_symptom_description_localization || [],
                                        "symptom_description_localization": secondary_symptom_description_localization,
                                        "symptom_image": []
                                    };

                                    // check for already existed or not
                                    const isExists = await smtSymptomsModel.find({
                                        crop_id: { $eq: crop_id },
                                        primary_phenostage_id: { $eq: primary_phenostage_id },
                                        secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                        morphological_incidence_id: { $eq: morphological_incidence_id },
                                        parent_id: { $eq: primary_symptoms_id },
                                        symptom_name: { $eq: symptomsBody.secondary_symptom_name.toLowerCase() }
                                    });

                                    if (!isExists.length) {
                                        const secondarySymptomsData = await smtSymptomsModel.create({ ...secondary_symptom_obj });

                                        symptoms_id = secondarySymptomsData._id;
                                    } else {
                                        symptoms_id = isExists[0]._id;

                                        // Update secondary_symptoms
                                        const updateSecondarySymptoms = await smtSymptomsModel.updateOne({
                                            _id: symptoms_id
                                        }, {
                                            $set: {
                                                symptom_localization: secondary_symptom_localization,
                                                symptom_description_localization: secondary_symptom_description_localization
                                            }
                                        });
                                    }
                                }

                                let stress_localization = [{
                                    "code": "tg",
                                    "language": "telugu",
                                    "data": (symptomsBody.stress_localization_tg || "").trim()
                                },
                                {
                                    "code": "hi",
                                    "language": "hindi",
                                    "data": (symptomsBody.stress_localization_hi || "").trim()
                                },
                                {
                                    "code": "kn",
                                    "language": "kannada",
                                    "data": (symptomsBody.stress_localization_kn || "").trim()
                                }
                                ];

                                let stress_name_uid = generateUID(stress_label, symptomsBody.stress_name);
                                const stress_uid_without_label = stress_name_uid.replace(`${stress_label}.`, '');

                                const stress_obj = {
                                    "crop_id": crop_id,
                                    "primary_phenostage_id": primary_phenostage_id,
                                    "secondary_phenostage_id": secondary_phenostage_id,
                                    "morphological_incidence_id": morphological_incidence_id,
                                    "symptom_id": symptoms_id,
                                    "stress_name": symptomsBody.stress_name.toLowerCase(),
                                    "stress_uid": symptomsBody.stress_uid,
                                    // "stress_uid": stress_name_uid,
                                    "stress_keywords": symptomsBody.stress_keywords,
                                    // "stress_localization": symptomsBody.stress_localization || [],
                                    "stress_localization": stress_localization,
                                    "stress_image": []
                                };

                                // check for already existed or not
                                const isExistsStress = await smtStressModel.find({
                                    crop_id: { $eq: crop_id },
                                    primary_phenostage_id: { $eq: primary_phenostage_id },
                                    secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                    morphological_incidence_id: { $eq: morphological_incidence_id },
                                    symptom_id: { $eq: symptoms_id },
                                    stress_name: { $eq: symptomsBody.stress_name.toLowerCase() }
                                });

                                if (!isExistsStress.length) {
                                    const stressData = await smtStressModel.create({ ...stress_obj });

                                    const stress_id = stressData._id;

                                    // const arr1 = [];

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                        // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                "code": "tg",
                                                "language": "telugu",
                                                "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                            },
                                            {
                                                "code": "hi",
                                                "language": "hindi",
                                                "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                            }
                                            ];

                                            const rmKey = `remedial_measure_name_${rm_index}`;
                                            // Check if the column name exists in the data object
                                            if (rmKey in symptomsBody) {
                                                const final_rm_label = `${remedial_measure_name_label}${rm_index}`;
                                                // symptomsBody[`remedial_measure_uid_${rm_index}`] = `${final_rm_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                            }

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "method_of_application": symptomsBody['method_of_application_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                        "code": "tg",
                                                        "language": "telugu",
                                                        "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                    },
                                                    {
                                                        "code": "hi",
                                                        "language": "hindi",
                                                        "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                    }
                                                    ];

                                                    const rm_brand_key = `rm_${rm_index}_brand_name_${rm_brand_index}`;
                                                    // Check if the column name exists in the data object
                                                    if (rm_brand_key in symptomsBody) {
                                                        const final_rm_brand_label = `${remedial_measure_brand_name_label}${rm_brand_index}.${remedial_measure_name_label}${rm_index}`;
                                                        // symptomsBody[`rm_${rm_index}_brand_uid_${rm_brand_index}`] = `${final_rm_brand_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                                    }

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({ ...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('1] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('1] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }
                                    // console.log('remedial_measure_obj count : ', arr1.length);

                                } else {

                                    const stress_id = isExistsStress[0]._id;

                                    // Update stress
                                    const updateStress = await smtStressModel.updateOne({
                                        _id: stress_id
                                    }, {
                                        $set: {
                                            stress_localization
                                        }
                                    });

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                        // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                "code": "tg",
                                                "language": "telugu",
                                                "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                            },
                                            {
                                                "code": "hi",
                                                "language": "hindi",
                                                "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                            }
                                            ];

                                            const rmKey = `remedial_measure_name_${rm_index}`;
                                            // Check if the column name exists in the data object
                                            if (rmKey in symptomsBody) {
                                                const final_rm_label = `${remedial_measure_name_label}${rm_index}`;
                                                // symptomsBody[`remedial_measure_uid_${rm_index}`] = `${final_rm_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                            }

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "method_of_application": symptomsBody['method_of_application_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                        "code": "tg",
                                                        "language": "telugu",
                                                        "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                    },
                                                    {
                                                        "code": "hi",
                                                        "language": "hindi",
                                                        "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                    }
                                                    ];

                                                    const rm_brand_key = `rm_${rm_index}_brand_name_${rm_brand_index}`;
                                                    // Check if the column name exists in the data object
                                                    if (rm_brand_key in symptomsBody) {
                                                        const final_rm_brand_label = `${remedial_measure_brand_name_label}${rm_brand_index}.${remedial_measure_name_label}${rm_index}`;
                                                        // symptomsBody[`rm_${rm_index}_brand_uid_${rm_brand_index}`] = `${final_rm_brand_label}.${stress_uid_without_label}`;      // have to remove this comment when UID will generate automatically
                                                    }

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({ ...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('1] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('1] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }

                                }
                            } else {
                                const primary_symptoms_id = isExists[0]._id;

                                // Update primary_symptoms
                                const updatePrimarySymptoms = await smtSymptomsModel.updateOne({
                                    _id: primary_symptoms_id
                                }, {
                                    $set: {
                                        symptom_localization,
                                        symptom_description_localization
                                    }
                                });

                                let symptoms_id = primary_symptoms_id;

                                if (symptomsBody.secondary_symptom_name) {

                                    let secondary_symptom_localization = [{
                                        "code": "tg",
                                        "language": "telugu",
                                        "data": (symptomsBody.secondary_symptom_localization_tg || "").trim()
                                    },
                                    {
                                        "code": "hi",
                                        "language": "hindi",
                                        "data": (symptomsBody.secondary_symptom_localization_hi || "").trim()
                                    },
                                    {
                                        "code": "kn",
                                        "language": "kannada",
                                        "data": (symptomsBody.secondary_symptom_localization_kn || "").trim()
                                    }
                                    ];

                                    let secondary_symptom_description_localization = [{
                                        "code": "tg",
                                        "language": "telugu",
                                        "data": (symptomsBody.secondary_symptom_description_localization_tg || "").trim()
                                    },
                                    {
                                        "code": "hi",
                                        "language": "hindi",
                                        "data": (symptomsBody.secondary_symptom_description_localization_hi || "").trim()
                                    },
                                    {
                                        "code": "kn",
                                        "language": "kannada",
                                        "data": (symptomsBody.secondary_symptom_description_localization_kn || "").trim()
                                    }
                                    ];

                                    let secondary_symptom_uid = generateUID(secondary_symptom_name_label, symptomsBody.secondary_symptom_name);
                                    let secondary_symptom_description_uid = generateUID(secondary_symptom_description_label, symptomsBody.secondary_symptom_name);

                                    const secondary_symptom_obj = {
                                        "crop_id": crop_id,
                                        "primary_phenostage_id": primary_phenostage_id,
                                        "secondary_phenostage_id": secondary_phenostage_id,
                                        "morphological_incidence_id": morphological_incidence_id,
                                        "parent_id": primary_symptoms_id,
                                        "symptom_name": symptomsBody.secondary_symptom_name.toLowerCase(),
                                        "symptom_uid": symptomsBody.secondary_symptom_uid,
                                        // "symptom_uid": secondary_symptom_uid,
                                        "symptom_keywords": symptomsBody.secondary_symptom_keywords,
                                        // "symptom_localization": symptomsBody.secondary_symptom_localization || [],
                                        "symptom_localization": secondary_symptom_localization,
                                        "symptom_description": symptomsBody.secondary_symptom_description,
                                        "symptom_description_uid": symptomsBody.secondary_symptom_description_uid,
                                        // "symptom_description_uid": secondary_symptom_description_uid,
                                        "symptom_description_keywords": symptomsBody.secondary_symptom_description_keywords,
                                        // "symptom_description_localization": symptomsBody.secondary_symptom_description_localization || [],
                                        "symptom_description_localization": secondary_symptom_description_localization,
                                        "symptom_image": []
                                    };

                                    // check for already existed or not
                                    const isExists = await smtSymptomsModel.find({
                                        crop_id: { $eq: crop_id },
                                        primary_phenostage_id: { $eq: primary_phenostage_id },
                                        secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                        morphological_incidence_id: { $eq: morphological_incidence_id },
                                        parent_id: { $eq: primary_symptoms_id },
                                        symptom_name: { $eq: symptomsBody.secondary_symptom_name.toLowerCase() }
                                    });

                                    if (!isExists.length) {
                                        const secondarySymptomsData = await smtSymptomsModel.create({ ...secondary_symptom_obj });

                                        symptoms_id = secondarySymptomsData._id;
                                    } else {
                                        symptoms_id = isExists[0]._id;

                                        // Update secondary_symptoms
                                        const updateSecondarySymptoms = await smtSymptomsModel.updateOne({
                                            _id: symptoms_id
                                        }, {
                                            $set: {
                                                symptom_localization: secondary_symptom_localization,
                                                symptom_description_localization: secondary_symptom_description_localization
                                            }
                                        });
                                    }
                                }

                                let stress_localization = [{
                                    "code": "tg",
                                    "language": "telugu",
                                    "data": (symptomsBody.stress_localization_tg || "").trim()
                                },
                                {
                                    "code": "hi",
                                    "language": "hindi",
                                    "data": (symptomsBody.stress_localization_hi || "").trim()
                                },
                                {
                                    "code": "kn",
                                    "language": "kannada",
                                    "data": (symptomsBody.stress_localization_kn || "").trim()
                                }
                                ];

                                let stress_name_uid = generateUID(stress_label, symptomsBody.stress_name);
                                const stress_uid_without_label = stress_name_uid.replace(`${stress_label}.`, '');

                                const stress_obj = {
                                    "crop_id": crop_id,
                                    "primary_phenostage_id": primary_phenostage_id,
                                    "secondary_phenostage_id": secondary_phenostage_id,
                                    "morphological_incidence_id": morphological_incidence_id,
                                    "symptom_id": symptoms_id,
                                    "stress_name": symptomsBody.stress_name.toLowerCase(),
                                    "stress_uid": symptomsBody.stress_uid,
                                    // "stress_uid": stress_name_uid,
                                    "stress_keywords": symptomsBody.stress_keywords,
                                    // "stress_localization": symptomsBody.stress_localization || [],
                                    "stress_localization": stress_localization,
                                    "stress_image": []
                                };

                                // check for already existed or not
                                const isExistsStress = await smtStressModel.find({
                                    crop_id: { $eq: crop_id },
                                    primary_phenostage_id: { $eq: primary_phenostage_id },
                                    secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                    morphological_incidence_id: { $eq: morphological_incidence_id },
                                    symptom_id: { $eq: symptoms_id },
                                    stress_name: { $eq: symptomsBody.stress_name.toLowerCase() }
                                });

                                if (!isExistsStress.length) {
                                    const stressData = await smtStressModel.create({ ...stress_obj });

                                    const stress_id = stressData._id;

                                    // const arr1 = [];

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                        // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                "code": "tg",
                                                "language": "telugu",
                                                "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                            },
                                            {
                                                "code": "hi",
                                                "language": "hindi",
                                                "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                            }
                                            ];

                                            const rmKey = `remedial_measure_name_${rm_index}`;
                                            // Check if the column name exists in the data object
                                            if (rmKey in symptomsBody) {
                                                const final_rm_label = `${remedial_measure_name_label}${rm_index}`;
                                                // symptomsBody[`remedial_measure_uid_${rm_index}`] = `${final_rm_label}.${stress_uid_without_label}`;      // have to remove this comment when UID will generate automatically
                                            }

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "method_of_application": symptomsBody['method_of_application_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                        "code": "tg",
                                                        "language": "telugu",
                                                        "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                    },
                                                    {
                                                        "code": "hi",
                                                        "language": "hindi",
                                                        "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                    }
                                                    ];

                                                    const rm_brand_key = `rm_${rm_index}_brand_name_${rm_brand_index}`;
                                                    // Check if the column name exists in the data object
                                                    if (rm_brand_key in symptomsBody) {
                                                        const final_rm_brand_label = `${remedial_measure_brand_name_label}${rm_brand_index}.${remedial_measure_name_label}${rm_index}`;
                                                        // symptomsBody[`rm_${rm_index}_brand_uid_${rm_brand_index}`] = `${final_rm_brand_label}.${stress_uid_without_label}`;      // have to remove this comment when UID will generate automatically
                                                    }

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({ ...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('2] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('2] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }
                                    // console.log('remedial_measure_obj count : ', arr1.length);

                                } else {

                                    const stress_id = isExistsStress[0]._id;

                                    // Update stress
                                    const updateStress = await smtStressModel.updateOne({
                                        _id: stress_id
                                    }, {
                                        $set: {
                                            stress_localization
                                        }
                                    });

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                        // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                "code": "tg",
                                                "language": "telugu",
                                                "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                            },
                                            {
                                                "code": "hi",
                                                "language": "hindi",
                                                "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                            }
                                            ];

                                            const rmKey = `remedial_measure_name_${rm_index}`;
                                            // Check if the column name exists in the data object
                                            if (rmKey in symptomsBody) {
                                                const final_rm_label = `${remedial_measure_name_label}${rm_index}`;
                                                // symptomsBody[`remedial_measure_uid_${rm_index}`] = `${final_rm_label}.${stress_uid_without_label}`;      // have to remove this comment when UID will generate automatically
                                            }

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "method_of_application": symptomsBody['method_of_application_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                        "code": "tg",
                                                        "language": "telugu",
                                                        "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                    },
                                                    {
                                                        "code": "hi",
                                                        "language": "hindi",
                                                        "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                    }
                                                    ];

                                                    const rm_brand_key = `rm_${rm_index}_brand_name_${rm_brand_index}`;
                                                    // Check if the column name exists in the data object
                                                    if (rm_brand_key in symptomsBody) {
                                                        const final_rm_brand_label = `${remedial_measure_brand_name_label}${rm_brand_index}.${remedial_measure_name_label}${rm_index}`;
                                                        // symptomsBody[`rm_${rm_index}_brand_uid_${rm_brand_index}`] = `${final_rm_brand_label}.${stress_uid_without_label}`;      // have to remove this comment when UID will generate automatically
                                                    }

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({ ...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('2] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('2] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }

                                }
                            }
                        } else {
                            const isExists = await smtSymptomsModel.find({
                                crop_id: { $eq: crop_id },
                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                symptom_name: { $eq: symptomsBody.symptom_name.toLowerCase() }
                            });

                            if (!isExists.length) {
                                const primarySymptomsData = await smtSymptomsModel.create({ ...primary_symptoms_obj });

                                const primary_symptoms_id = primarySymptomsData._id;
                                let symptoms_id = primary_symptoms_id;

                                if (symptomsBody.secondary_symptom_name) {

                                    let secondary_symptom_localization = [{
                                        "code": "tg",
                                        "language": "telugu",
                                        "data": (symptomsBody.secondary_symptom_localization_tg || "").trim()
                                    },
                                    {
                                        "code": "hi",
                                        "language": "hindi",
                                        "data": (symptomsBody.secondary_symptom_localization_hi || "").trim()
                                    },
                                    {
                                        "code": "kn",
                                        "language": "kannada",
                                        "data": (symptomsBody.secondary_symptom_localization_kn || "").trim()
                                    }
                                    ];

                                    let secondary_symptom_description_localization = [{
                                        "code": "tg",
                                        "language": "telugu",
                                        "data": (symptomsBody.secondary_symptom_description_localization_tg || "").trim()
                                    },
                                    {
                                        "code": "hi",
                                        "language": "hindi",
                                        "data": (symptomsBody.secondary_symptom_description_localization_hi || "").trim()
                                    },
                                    {
                                        "code": "kn",
                                        "language": "kannada",
                                        "data": (symptomsBody.secondary_symptom_description_localization_kn || "").trim()
                                    }
                                    ];

                                    let secondary_symptom_uid = generateUID(secondary_symptom_name_label, symptomsBody.secondary_symptom_name);
                                    let secondary_symptom_description_uid = generateUID(secondary_symptom_description_label, symptomsBody.secondary_symptom_name);

                                    const secondary_symptom_obj = {
                                        "crop_id": crop_id,
                                        "primary_phenostage_id": primary_phenostage_id,
                                        "secondary_phenostage_id": secondary_phenostage_id,
                                        "morphological_incidence_id": morphological_incidence_id,
                                        "parent_id": primary_symptoms_id,
                                        "symptom_name": symptomsBody.secondary_symptom_name.toLowerCase(),
                                        "symptom_uid": symptomsBody.secondary_symptom_uid,
                                        // "symptom_uid": secondary_symptom_uid,
                                        "symptom_keywords": symptomsBody.secondary_symptom_keywords,
                                        // "symptom_localization": symptomsBody.secondary_symptom_localization || [],
                                        "symptom_localization": secondary_symptom_localization,
                                        "symptom_description": symptomsBody.secondary_symptom_description,
                                        "symptom_description_uid": symptomsBody.secondary_symptom_description_uid,
                                        // "symptom_description_uid": secondary_symptom_description_uid,
                                        "symptom_description_keywords": symptomsBody.secondary_symptom_description_keywords,
                                        // "symptom_description_localization": symptomsBody.secondary_symptom_description_localization || [],
                                        "symptom_description_localization": secondary_symptom_description_localization,
                                        "symptom_image": []
                                    };

                                    // check for already existed or not
                                    const isExists = await smtSymptomsModel.find({
                                        crop_id: { $eq: crop_id },
                                        primary_phenostage_id: { $eq: primary_phenostage_id },
                                        morphological_incidence_id: { $eq: morphological_incidence_id },
                                        parent_id: { $eq: primary_symptoms_id },
                                        symptom_name: { $eq: symptomsBody.secondary_symptom_name.toLowerCase() }
                                    });

                                    if (!isExists.length) {
                                        const secondarySymptomsData = await smtSymptomsModel.create({ ...secondary_symptom_obj });

                                        symptoms_id = secondarySymptomsData._id;
                                    } else {
                                        symptoms_id = isExists[0]._id;

                                        // Update secondary_symptoms
                                        const updateSecondarySymptoms = await smtSymptomsModel.updateOne({
                                            _id: symptoms_id
                                        }, {
                                            $set: {
                                                symptom_localization: secondary_symptom_localization,
                                                symptom_description_localization: secondary_symptom_description_localization
                                            }
                                        });
                                    }
                                }

                                let stress_localization = [{
                                    "code": "tg",
                                    "language": "telugu",
                                    "data": (symptomsBody.stress_localization_tg || "").trim()
                                },
                                {
                                    "code": "hi",
                                    "language": "hindi",
                                    "data": (symptomsBody.stress_localization_hi || "").trim()
                                },
                                {
                                    "code": "kn",
                                    "language": "kannada",
                                    "data": (symptomsBody.stress_localization_kn || "").trim()
                                }
                                ];

                                let stress_name_uid = generateUID(stress_label, symptomsBody.stress_name);
                                const stress_uid_without_label = stress_name_uid.replace(`${stress_label}.`, '');

                                const stress_obj = {
                                    "crop_id": crop_id,
                                    "primary_phenostage_id": primary_phenostage_id,
                                    "secondary_phenostage_id": secondary_phenostage_id,
                                    "morphological_incidence_id": morphological_incidence_id,
                                    "symptom_id": symptoms_id,
                                    "stress_name": symptomsBody.stress_name.toLowerCase(),
                                    "stress_uid": symptomsBody.stress_uid,
                                    // "stress_uid": stress_name_uid,
                                    "stress_keywords": symptomsBody.stress_keywords,
                                    // "stress_localization": symptomsBody.stress_localization || [],
                                    "stress_localization": stress_localization,
                                    "stress_image": []
                                };

                                // check for already existed or not
                                const isExistsStress = await smtStressModel.find({
                                    crop_id: { $eq: crop_id },
                                    primary_phenostage_id: { $eq: primary_phenostage_id },
                                    morphological_incidence_id: { $eq: morphological_incidence_id },
                                    symptom_id: { $eq: symptoms_id },
                                    stress_name: { $eq: symptomsBody.stress_name.toLowerCase() }
                                });

                                if (!isExistsStress.length) {
                                    const stressData = await smtStressModel.create({ ...stress_obj });

                                    const stress_id = stressData._id;

                                    // const arr1 = [];

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                        // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                "code": "tg",
                                                "language": "telugu",
                                                "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                            },
                                            {
                                                "code": "hi",
                                                "language": "hindi",
                                                "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                            }
                                            ];

                                            console.log('=================================================================');
                                            console.log('Prathamesh checking : ', 'remedial_measure_name_' + rm_index);

                                            const rmKey = `remedial_measure_name_${rm_index}`;
                                            // Check if the column name exists in the data object
                                            if (rmKey in symptomsBody) {
                                                const final_rm_label = `${remedial_measure_name_label}${rm_index}`;
                                                // symptomsBody[`remedial_measure_uid_${rm_index}`] = `${final_rm_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                            }

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "method_of_application": symptomsBody['method_of_application_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                        "code": "tg",
                                                        "language": "telugu",
                                                        "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                    },
                                                    {
                                                        "code": "hi",
                                                        "language": "hindi",
                                                        "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                    }
                                                    ];

                                                    const rm_brand_key = `rm_${rm_index}_brand_name_${rm_brand_index}`;
                                                    // Check if the column name exists in the data object
                                                    if (rm_brand_key in symptomsBody) {
                                                        const final_rm_brand_label = `${remedial_measure_brand_name_label}${rm_brand_index}.${remedial_measure_name_label}${rm_index}`;
                                                        // symptomsBody[`rm_${rm_index}_brand_uid_${rm_brand_index}`] = `${final_rm_brand_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                                    }

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({ ...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('3] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('3] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }
                                    // console.log('remedial_measure_obj count : ', arr1.length);

                                } else {

                                    const stress_id = isExistsStress[0]._id;

                                    // Update stress
                                    const updateStress = await smtStressModel.updateOne({
                                        _id: stress_id
                                    }, {
                                        $set: {
                                            stress_localization
                                        }
                                    });

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                        // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                "code": "tg",
                                                "language": "telugu",
                                                "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                            },
                                            {
                                                "code": "hi",
                                                "language": "hindi",
                                                "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                            }
                                            ];

                                            const rmKey = `remedial_measure_name_${rm_index}`;
                                            // Check if the column name exists in the data object
                                            if (rmKey in symptomsBody) {
                                                const final_rm_label = `${remedial_measure_name_label}${rm_index}`;
                                                // symptomsBody[`remedial_measure_uid_${rm_index}`] = `${final_rm_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                            }

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "method_of_application": symptomsBody['method_of_application_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                        "code": "tg",
                                                        "language": "telugu",
                                                        "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                    },
                                                    {
                                                        "code": "hi",
                                                        "language": "hindi",
                                                        "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                    }
                                                    ];

                                                    const rm_brand_key = `rm_${rm_index}_brand_name_${rm_brand_index}`;
                                                    // Check if the column name exists in the data object
                                                    if (rm_brand_key in symptomsBody) {
                                                        const final_rm_brand_label = `${remedial_measure_brand_name_label}${rm_brand_index}.${remedial_measure_name_label}${rm_index}`;
                                                        // symptomsBody[`rm_${rm_index}_brand_uid_${rm_brand_index}`] = `${final_rm_brand_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                                    }

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({ ...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('3] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('3] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }

                                }
                            } else {
                                const primary_symptoms_id = isExists[0]._id;

                                // Update primary_symptoms
                                const updatePrimarySymptoms = await smtSymptomsModel.updateOne({
                                    _id: primary_symptoms_id
                                }, {
                                    $set: {
                                        symptom_localization,
                                        symptom_description_localization
                                    }
                                });

                                let symptoms_id = primary_symptoms_id;

                                if (symptomsBody.secondary_symptom_name) {

                                    let secondary_symptom_localization = [{
                                        "code": "tg",
                                        "language": "telugu",
                                        "data": (symptomsBody.secondary_symptom_localization_tg || "").trim()
                                    },
                                    {
                                        "code": "hi",
                                        "language": "hindi",
                                        "data": (symptomsBody.secondary_symptom_localization_hi || "").trim()
                                    },
                                    {
                                        "code": "kn",
                                        "language": "kannada",
                                        "data": (symptomsBody.secondary_symptom_localization_kn || "").trim()
                                    }
                                    ];

                                    let secondary_symptom_description_localization = [{
                                        "code": "tg",
                                        "language": "telugu",
                                        "data": (symptomsBody.secondary_symptom_description_localization_tg || "").trim()
                                    },
                                    {
                                        "code": "hi",
                                        "language": "hindi",
                                        "data": (symptomsBody.secondary_symptom_description_localization_hi || "").trim()
                                    },
                                    {
                                        "code": "kn",
                                        "language": "kannada",
                                        "data": (symptomsBody.secondary_symptom_description_localization_kn || "").trim()
                                    }
                                    ];

                                    let secondary_symptom_uid = generateUID(secondary_symptom_name_label, symptomsBody.secondary_symptom_name);
                                    let secondary_symptom_description_uid = generateUID(secondary_symptom_description_label, symptomsBody.secondary_symptom_name);

                                    const secondary_symptom_obj = {
                                        "crop_id": crop_id,
                                        "primary_phenostage_id": primary_phenostage_id,
                                        "secondary_phenostage_id": secondary_phenostage_id,
                                        "morphological_incidence_id": morphological_incidence_id,
                                        "parent_id": primary_symptoms_id,
                                        "symptom_name": symptomsBody.secondary_symptom_name.toLowerCase(),
                                        "symptom_uid": symptomsBody.secondary_symptom_uid,
                                        // "symptom_uid": secondary_symptom_uid,
                                        "symptom_keywords": symptomsBody.secondary_symptom_keywords,
                                        // "symptom_localization": symptomsBody.secondary_symptom_localization || [],
                                        "symptom_localization": secondary_symptom_localization,
                                        "symptom_description": symptomsBody.secondary_symptom_description,
                                        "symptom_description_uid": symptomsBody.secondary_symptom_description_uid,
                                        // "symptom_description_uid": secondary_symptom_description_uid,
                                        "symptom_description_keywords": symptomsBody.secondary_symptom_description_keywords,
                                        // "symptom_description_localization": symptomsBody.secondary_symptom_description_localization || [],
                                        "symptom_description_localization": secondary_symptom_description_localization,
                                        "symptom_image": []
                                    };

                                    // check for already existed or not
                                    const isExists = await smtSymptomsModel.find({
                                        crop_id: { $eq: crop_id },
                                        primary_phenostage_id: { $eq: primary_phenostage_id },
                                        morphological_incidence_id: { $eq: morphological_incidence_id },
                                        parent_id: { $eq: primary_symptoms_id },
                                        symptom_name: { $eq: symptomsBody.secondary_symptom_name.toLowerCase() }
                                    });

                                    if (!isExists.length) {
                                        const secondarySymptomsData = await smtSymptomsModel.create({ ...secondary_symptom_obj });

                                        symptoms_id = secondarySymptomsData._id;
                                    } else {
                                        symptoms_id = isExists[0]._id;

                                        // Update secondary_symptoms
                                        const updateSecondarySymptoms = await smtSymptomsModel.updateOne({
                                            _id: symptoms_id
                                        }, {
                                            $set: {
                                                symptom_localization: secondary_symptom_localization,
                                                symptom_description_localization: secondary_symptom_description_localization
                                            }
                                        });
                                    }
                                }

                                let stress_localization = [{
                                    "code": "tg",
                                    "language": "telugu",
                                    "data": (symptomsBody.stress_localization_tg || "").trim()
                                },
                                {
                                    "code": "hi",
                                    "language": "hindi",
                                    "data": (symptomsBody.stress_localization_hi || "").trim()
                                },
                                {
                                    "code": "kn",
                                    "language": "kannada",
                                    "data": (symptomsBody.stress_localization_kn || "").trim()
                                }
                                ];

                                let stress_name_uid = generateUID(stress_label, symptomsBody.stress_name);
                                const stress_uid_without_label = stress_name_uid.replace(`${stress_label}.`, '');


                                const stress_obj = {
                                    "crop_id": crop_id,
                                    "primary_phenostage_id": primary_phenostage_id,
                                    "secondary_phenostage_id": secondary_phenostage_id,
                                    "morphological_incidence_id": morphological_incidence_id,
                                    "symptom_id": symptoms_id,
                                    "stress_name": symptomsBody.stress_name.toLowerCase(),
                                    "stress_uid": symptomsBody.stress_uid,
                                    // "stress_uid": stress_name_uid,
                                    "stress_keywords": symptomsBody.stress_keywords,
                                    // "stress_localization": symptomsBody.stress_localization || [],
                                    "stress_localization": stress_localization,
                                    "stress_image": []
                                };

                                // check for already existed or not
                                const isExistsStress = await smtStressModel.find({
                                    crop_id: { $eq: crop_id },
                                    primary_phenostage_id: { $eq: primary_phenostage_id },
                                    morphological_incidence_id: { $eq: morphological_incidence_id },
                                    symptom_id: { $eq: symptoms_id },
                                    stress_name: { $eq: symptomsBody.stress_name.toLowerCase() }
                                });

                                if (!isExistsStress.length) {
                                    const stressData = await smtStressModel.create({ ...stress_obj });

                                    const stress_id = stressData._id;

                                    // const arr1 = [];

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                        // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                "code": "tg",
                                                "language": "telugu",
                                                "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                            },
                                            {
                                                "code": "hi",
                                                "language": "hindi",
                                                "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                            }
                                            ];

                                            const rmKey = `remedial_measure_name_${rm_index}`;
                                            // Check if the column name exists in the data object
                                            if (rmKey in symptomsBody) {
                                                const final_rm_label = `${remedial_measure_name_label}${rm_index}`;
                                                // symptomsBody[`remedial_measure_uid_${rm_index}`] = `${final_rm_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                            }

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "method_of_application": symptomsBody['method_of_application_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                        "code": "tg",
                                                        "language": "telugu",
                                                        "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                    },
                                                    {
                                                        "code": "hi",
                                                        "language": "hindi",
                                                        "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                    }
                                                    ];

                                                    const rm_brand_key = `rm_${rm_index}_brand_name_${rm_brand_index}`;
                                                    // Check if the column name exists in the data object
                                                    if (rm_brand_key in symptomsBody) {
                                                        const final_rm_brand_label = `${remedial_measure_brand_name_label}${rm_brand_index}.${remedial_measure_name_label}${rm_index}`;
                                                        // symptomsBody[`rm_${rm_index}_brand_uid_${rm_brand_index}`] = `${final_rm_brand_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                                    }

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({ ...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('4] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('4] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }
                                    // console.log('remedial_measure_obj count : ', arr1.length);

                                } else {

                                    const stress_id = isExistsStress[0]._id;

                                    // Update stress
                                    const updateStress = await smtStressModel.updateOne({
                                        _id: stress_id
                                    }, {
                                        $set: {
                                            stress_localization
                                        }
                                    });

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                        // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                "code": "tg",
                                                "language": "telugu",
                                                "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                            },
                                            {
                                                "code": "hi",
                                                "language": "hindi",
                                                "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                            }
                                            ];

                                            const rmKey = `remedial_measure_name_${rm_index}`;
                                            // Check if the column name exists in the data object
                                            if (rmKey in symptomsBody) {
                                                const final_rm_label = `${remedial_measure_name_label}${rm_index}`;
                                                // symptomsBody[`remedial_measure_uid_${rm_index}`] = `${final_rm_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                            }

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "method_of_application": symptomsBody['method_of_application_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                        "code": "tg",
                                                        "language": "telugu",
                                                        "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                    },
                                                    {
                                                        "code": "hi",
                                                        "language": "hindi",
                                                        "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                    }
                                                    ];

                                                    const rm_brand_key = `rm_${rm_index}_brand_name_${rm_brand_index}`;
                                                    // Check if the column name exists in the data object
                                                    if (rm_brand_key in symptomsBody) {
                                                        const final_rm_brand_label = `${remedial_measure_brand_name_label}${rm_brand_index}.${remedial_measure_name_label}${rm_index}`;
                                                        // symptomsBody[`rm_${rm_index}_brand_uid_${rm_brand_index}`] = `${final_rm_brand_label}.${stress_uid_without_label}`;  // have to remove this comment when UID will generate automatically
                                                    }

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({ ...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('4] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('4] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }

                                }
                            }
                        }
                    }
                }
            });

        res.send({ status: 200, success: true, message: '4. Symptom Data CSV Imported' });
    } catch (error) {
        res.status(400).json({ success: false, error_message: error.errorMessage })
    }
};

//sooraj changes for smt bulk upload
const importSymptomsDataCsvWebbackup = async (req, res) => {
    try {
        const { crop_id } = req.body;
        const primary_phenostage_id = req.body.primary_phenostage_id || req.body.pheno_id || '';
        const morphological_incidence_id = req.body.morphological_incidence_id || req.body.mi_id || '';
        const raw_season_id = req.body.crop_acz_season_id || req.body.acz_season_id || req.body.season_id || '';
        let crop_acz_season_id = raw_season_id ? Number(raw_season_id) : null;
        let season = req.body.season || null;
        let acz_id = req.body.acz_id ? Number(req.body.acz_id) : null;
        let ccn_id = req.body.ccn_id ? Number(req.body.ccn_id) : null;

        if (!crop_id) {
            return res.status(400).json({
                success: false,
                message: 'crop_id is required'
            });
        }

        let targetPhenostageDoc = null;
        if (primary_phenostage_id) {
            try {
                targetPhenostageDoc = await smtPrimaryPhenostageModel.findById(primary_phenostage_id);
            } catch (err) {}
            if (!targetPhenostageDoc) {
                try {
                    targetPhenostageDoc = await smtPrimaryPhenostageModel.findOne({
                        $or: [
                            { _id: primary_phenostage_id },
                            { phenostage_uid: primary_phenostage_id }
                        ]
                    });
                } catch (err) {}
            }
        }

        let targetMiDoc = null;
        if (morphological_incidence_id) {
            try {
                targetMiDoc = await smtMorphologicalIncidenceModel.findById(morphological_incidence_id);
            } catch (err) {}
            if (!targetMiDoc) {
                try {
                    targetMiDoc = await smtMorphologicalIncidenceModel.findOne({
                        $or: [
                            { _id: morphological_incidence_id },
                            { morphological_incidence_uid: morphological_incidence_id }
                        ]
                    });
                } catch (err) {}
            }
            if (targetMiDoc && !targetPhenostageDoc && targetMiDoc.primary_phenostage_id) {
                try {
                    targetPhenostageDoc = await smtPrimaryPhenostageModel.findById(targetMiDoc.primary_phenostage_id);
                } catch (err) {}
            }
        }

        if (!crop_acz_season_id && targetPhenostageDoc && targetPhenostageDoc.crop_acz_season_id) {
            crop_acz_season_id = Number(targetPhenostageDoc.crop_acz_season_id);
        }
        if (!season && targetPhenostageDoc && targetPhenostageDoc.season) {
            season = targetPhenostageDoc.season;
        }
        if (!crop_acz_season_id && targetMiDoc && targetMiDoc.crop_acz_season_id) {
            crop_acz_season_id = Number(targetMiDoc.crop_acz_season_id);
        }
        if (!season && targetMiDoc && targetMiDoc.season) {
            season = targetMiDoc.season;
        }
        if (!acz_id && targetPhenostageDoc && targetPhenostageDoc.acz_id) {
            acz_id = Number(targetPhenostageDoc.acz_id);
        }
        if (!ccn_id && targetPhenostageDoc && targetPhenostageDoc.ccn_id) {
            ccn_id = Number(targetPhenostageDoc.ccn_id);
        }

        // Parse seasons_payload for multi-season upload (same pattern as MI bulk)
        let seasonsList = [];
        if (req.body.seasons_payload) {
            try {
                const parsed = typeof req.body.seasons_payload === 'string'
                    ? JSON.parse(req.body.seasons_payload)
                    : req.body.seasons_payload;
                if (Array.isArray(parsed) && parsed.length > 0) {
                    parsed.forEach(s => {
                        const sId = s.crop_acz_season_id !== undefined && s.crop_acz_season_id !== null && s.crop_acz_season_id !== ''
                            ? Number(s.crop_acz_season_id)
                            : null;
                        const sName = s.season || null;
                        if (!seasonsList.some(existing => existing.crop_acz_season_id === sId && existing.season === sName)) {
                            seasonsList.push({ crop_acz_season_id: sId, season: sName });
                        }
                    });
                }
            } catch (e) {
                console.error('[SMT Symptoms] Error parsing seasons_payload:', e);
            }
        }
        if (seasonsList.length === 0 && req.body.crop_acz_season_ids) {
            try {
                let rawIds = req.body.crop_acz_season_ids;
                if (typeof rawIds === 'string') {
                    try {
                        const decoded = JSON.parse(rawIds);
                        rawIds = Array.isArray(decoded) ? decoded : String(rawIds).split(',');
                    } catch (e) {
                        rawIds = String(rawIds).split(',');
                    }
                }
                let names = [];
                if (req.body.seasons) {
                    try {
                        const n = typeof req.body.seasons === 'string' ? JSON.parse(req.body.seasons) : req.body.seasons;
                        if (Array.isArray(n)) names = n;
                    } catch (e) {}
                }
                if (Array.isArray(rawIds)) {
                    rawIds.forEach((id, idx) => {
                        const sId = id ? Number(id) : null;
                        if (sId) {
                            seasonsList.push({
                                crop_acz_season_id: sId,
                                season: names[idx] || names[0] || season || null
                            });
                        }
                    });
                }
            } catch (e) {
                console.error('[SMT Symptoms] Error parsing crop_acz_season_ids:', e);
            }
        }
        if (seasonsList.length === 0) {
            seasonsList = [{
                crop_acz_season_id: crop_acz_season_id,
                season: season
            }];
        }

        if (!req.file || !req.file.path) {
            return res.status(400).json({
                success: false,
                message: 'CSV file is required'
            });
        }

        const response = await csv().fromFile(req.file.path);

        if (!response.length) {
            return res.status(400).json({
                success: false,
                message: 'CSV file is empty'
            });
        }

        // Pre-fetch phenostages and MIs for this crop once (eliminates N+1 regex queries per row)
        const [allCropPhenostages, allCropMis] = await Promise.all([
            smtPrimaryPhenostageModel.find({ crop_id }).lean(),
            smtMorphologicalIncidenceModel.find({ crop_id }).lean(),
        ]);

        const normalizeSymKey = (val) => String(val || '').trim().replace(/\s+/g, ' ').toLowerCase();

        const phenoBySeasonAndName = new Map();
        const phenoByName = new Map();
        for (const p of allCropPhenostages) {
            const pKey = normalizeSymKey(p.phenostage);
            if (!pKey) continue;
            if (!phenoByName.has(pKey)) phenoByName.set(pKey, p);
            if (p.crop_acz_season_id !== null && p.crop_acz_season_id !== undefined) {
                const sKey = `${Number(p.crop_acz_season_id)}::${pKey}`;
                if (!phenoBySeasonAndName.has(sKey)) phenoBySeasonAndName.set(sKey, p);
            }
        }

        const miWithSecAndSeason = new Map();
        const miWithSec = new Map();
        const miWithPrimAndSeason = new Map();
        const miWithPrim = new Map();
        const miWithSeason = new Map();
        const miByName = new Map();

        for (const m of allCropMis) {
            const mKey = normalizeSymKey(m.morphological_incidence);
            if (!mKey) continue;
            const pId = m.primary_phenostage_id != null ? String(m.primary_phenostage_id) : '';
            const sId = m.secondary_phenostage_id != null ? String(m.secondary_phenostage_id) : '';
            const hasSeason = m.crop_acz_season_id !== null && m.crop_acz_season_id !== undefined;
            const seasonNum = hasSeason ? Number(m.crop_acz_season_id) : null;

            if (!miByName.has(mKey)) miByName.set(mKey, m);
            if (hasSeason && !miWithSeason.has(`${seasonNum}::${mKey}`)) {
                miWithSeason.set(`${seasonNum}::${mKey}`, m);
            }
            if (pId) {
                if (!miWithPrim.has(`${pId}::${mKey}`)) miWithPrim.set(`${pId}::${mKey}`, m);
                if (hasSeason && !miWithPrimAndSeason.has(`${seasonNum}::${pId}::${mKey}`)) {
                    miWithPrimAndSeason.set(`${seasonNum}::${pId}::${mKey}`, m);
                }
                if (sId) {
                    if (!miWithSec.has(`${pId}::${sId}::${mKey}`)) miWithSec.set(`${pId}::${sId}::${mKey}`, m);
                    if (hasSeason && !miWithSecAndSeason.has(`${seasonNum}::${pId}::${sId}::${mKey}`)) {
                        miWithSecAndSeason.set(`${seasonNum}::${pId}::${sId}::${mKey}`, m);
                    }
                }
            }
        }

        let errors = [];

        let symptomsBulk = [];
        let stressBulk = [];
        let rmBulk = [];

        // Fan-out: build insert rows for each selected season (single or multi)
        for (const targetSeason of seasonsList) {
        const collectErrors = (targetSeason === seasonsList[0]);
        const targetSeasonNum = targetSeason.crop_acz_season_id ? Number(targetSeason.crop_acz_season_id) : null;
        let currentPhenostageData = null;
        let currentPrimaryPhenostageId = '';
        let currentSecondaryPhenostageId = '';
        let currentMiData = null;

        for (let i = 0; i < response.length; i++) {
            const row = response[i];
            const rowNumber = i + 2;

            const phenostage = (row.phenostage || '').trim();
            const morphological_incidence = (row.morphological_incidence || '').trim();
            const symptom_name = (row.symptom_name || '').trim();
            const stress_name = (row.stress_name || '').trim();

            // Skip completely empty rows
            if (!phenostage && !morphological_incidence && !symptom_name && !stress_name) {
                continue;
            }

            // 🔹 SCOPING VALIDATION - TARGET PHENOPHASE
            if (collectErrors && targetPhenostageDoc) {
                const targetName = (targetPhenostageDoc.phenostage || '').trim().toLowerCase();
                const targetUid = (targetPhenostageDoc.phenostage_uid || '').trim().toLowerCase();
                const rowPhenoName = phenostage.toLowerCase();

                if (phenostage !== '') {
                    if (rowPhenoName !== targetName && rowPhenoName !== targetUid) {
                        errors.push(`Row ${rowNumber}: Phenostage '${phenostage}' does not match the selected phenophase '${targetPhenostageDoc.phenostage}'. All rows in this file must be for '${targetPhenostageDoc.phenostage}' only.`);
                    }
                } else if (!currentPhenostageData || (currentPrimaryPhenostageId.toString() !== targetPhenostageDoc._id.toString() && currentPhenostageData._id.toString() !== targetPhenostageDoc._id.toString())) {
                    errors.push(`Row ${rowNumber}: Phenostage is missing. Expected '${targetPhenostageDoc.phenostage}'.`);
                }
            }

            // 🔹 SCOPING VALIDATION - TARGET MORPHOLOGICAL INCIDENCE
            if (collectErrors && targetMiDoc) {
                const targetMiName = (targetMiDoc.morphological_incidence || '').trim().toLowerCase();
                const targetMiUid = (targetMiDoc.morphological_incidence_uid || '').trim().toLowerCase();
                const rowMiName = morphological_incidence.toLowerCase();

                if (morphological_incidence !== '') {
                    if (rowMiName !== targetMiName && rowMiName !== targetMiUid) {
                        errors.push(`Row ${rowNumber}: Morphological Incidence '${morphological_incidence}' does not match the selected Morphological Incidence '${targetMiDoc.morphological_incidence}'. All rows in this file must be for '${targetMiDoc.morphological_incidence}' only.`);
                    }
                } else if (!currentMiData || (currentMiData._id.toString() !== targetMiDoc._id.toString())) {
                    errors.push(`Row ${rowNumber}: Morphological Incidence is missing. Expected '${targetMiDoc.morphological_incidence}'.`);
                }
            }

            // 🔹 1. PHENOSTAGE (Carry forward if empty) — prefer season-matched doc
            if (phenostage !== '') {
                const pKey = normalizeSymKey(phenostage);
                currentPhenostageData = (targetSeasonNum ? phenoBySeasonAndName.get(`${targetSeasonNum}::${pKey}`) : null)
                    || phenoByName.get(pKey)
                    || null;

                if (!currentPhenostageData) {
                    if (collectErrors) errors.push(`Row ${rowNumber}: Phenostage '${phenostage}' not found in DB`);
                    currentPrimaryPhenostageId = '';
                    currentSecondaryPhenostageId = '';
                } else {
                    currentPrimaryPhenostageId = currentPhenostageData.parent_id || currentPhenostageData._id;
                    currentSecondaryPhenostageId = currentPhenostageData.parent_id ? currentPhenostageData._id : '';
                }
            } else if (!currentPhenostageData) {
                if (collectErrors) errors.push(`Row ${rowNumber}: phenostage missing`);
            }

            // 🔹 2. MORPHOLOGICAL INCIDENCE (Carry forward if empty) — prefer season-matched doc
            if (morphological_incidence !== '') {
                const mKey = normalizeSymKey(morphological_incidence);
                const pIdStr = currentPrimaryPhenostageId ? String(currentPrimaryPhenostageId) : '';
                const sIdStr = currentSecondaryPhenostageId ? String(currentSecondaryPhenostageId) : '';

                currentMiData = null;
                if (pIdStr) {
                    if (sIdStr) {
                        currentMiData = (targetSeasonNum ? miWithSecAndSeason.get(`${targetSeasonNum}::${pIdStr}::${sIdStr}::${mKey}`) : null)
                            || miWithSec.get(`${pIdStr}::${sIdStr}::${mKey}`)
                            || null;
                    } else {
                        currentMiData = (targetSeasonNum ? miWithPrimAndSeason.get(`${targetSeasonNum}::${pIdStr}::${mKey}`) : null)
                            || miWithPrim.get(`${pIdStr}::${mKey}`)
                            || null;
                    }
                }
                if (!currentMiData) {
                    currentMiData = (targetSeasonNum ? miWithSeason.get(`${targetSeasonNum}::${mKey}`) : null)
                        || miByName.get(mKey)
                        || null;
                }

                if (!currentMiData) {
                    if (collectErrors) errors.push(`Row ${rowNumber}: Morphological Incidence '${morphological_incidence}' not found in DB`);
                }
            } else if (!currentMiData) {
                if (collectErrors) errors.push(`Row ${rowNumber}: MI missing`);
            }

            // 🔹 3. SYMPTOM & STRESS VALIDATION
            if (collectErrors && !symptom_name) errors.push(`Row ${rowNumber}: symptom missing`);
            if (collectErrors && !stress_name) errors.push(`Row ${rowNumber}: stress missing`);

            if (!currentPhenostageData || !currentMiData || !symptom_name || !stress_name) {
                continue;
            }

            let primary_phenostage_id = currentPrimaryPhenostageId;
            let secondary_phenostage_id = currentSecondaryPhenostageId;
            let mi_id = currentMiData._id;

            const row_season_id = (targetSeason.crop_acz_season_id !== null && targetSeason.crop_acz_season_id !== undefined)
                ? Number(targetSeason.crop_acz_season_id)
                : (crop_acz_season_id || (currentPhenostageData && currentPhenostageData.crop_acz_season_id ? Number(currentPhenostageData.crop_acz_season_id) : (currentMiData && currentMiData.crop_acz_season_id ? Number(currentMiData.crop_acz_season_id) : null)));
            const row_season = targetSeason.season || season || (currentPhenostageData && currentPhenostageData.season ? currentPhenostageData.season : (currentMiData && currentMiData.season ? currentMiData.season : null));
            const row_acz_id = acz_id || (currentPhenostageData && currentPhenostageData.acz_id ? Number(currentPhenostageData.acz_id) : null);
            const row_ccn_id = ccn_id || (currentPhenostageData && currentPhenostageData.ccn_id ? Number(currentPhenostageData.ccn_id) : null);

            // 🔹 PRIMARY SYMPTOM
            const primarySymptom = {
                _id: new mongoose.Types.ObjectId(),
                crop_id,
                season: row_season,
                crop_acz_season_id: row_season_id,
                acz_id: row_acz_id,
                ccn_id: row_ccn_id,
                primary_phenostage_id,
                secondary_phenostage_id,
                morphological_incidence_id: mi_id,
                parent_id: '',
                symptom_type: null,

                symptom_name: row.symptom_name,
                symptom_uid: row.symptom_uid,
                symptom_keywords: row.symptom_keywords || '',

                symptom_localization: [
                    { code: 'tg', language: 'telugu', data: row.symptom_localization_tg || '' },
                    { code: 'hi', language: 'hindi', data: row.symptom_localization_hi || '' },
                    { code: 'kn', language: 'kannada', data: row.symptom_localization_kn || '' }
                ],

                symptom_description: row.primary_symptom_description || row.symptom_description || null,
                symptom_description_uid: row.symptom_description_uid || '',
                symptom_description_keywords: row.symptom_description_keywords || '',

                symptom_description_localization: [
                    { code: 'tg', language: 'telugu', data: row.symptom_description_localization_tg || '' },
                    { code: 'hi', language: 'hindi', data: row.symptom_description_localization_hi || '' },
                    { code: 'kn', language: 'kannada', data: row.symptom_description_localization_kn || '' }
                ],

                symptom_image: []
            };

            symptomsBulk.push(primarySymptom);

            let finalSymptomId = primarySymptom._id;

            // 🔹 SECONDARY SYMPTOM
            if (row.secondary_symptom_name) {

                const secondarySymptom = {
                    _id: new mongoose.Types.ObjectId(),
                    crop_id,
                    season: row_season,
                    crop_acz_season_id: row_season_id,
                    acz_id: row_acz_id,
                    ccn_id: row_ccn_id,
                    primary_phenostage_id,
                    secondary_phenostage_id,
                    morphological_incidence_id: mi_id,
                    parent_id: primarySymptom._id,
                    symptom_type: null,

                    symptom_name: row.secondary_symptom_name,
                    symptom_uid: row.secondary_symptom_uid,
                    symptom_keywords: row.secondary_symptom_keywords || '',

                    symptom_localization: [
                        { code: 'tg', language: 'telugu', data: row.secondary_symptom_localization_tg || '' },
                        { code: 'hi', language: 'hindi', data: row.secondary_symptom_localization_hi || '' },
                        { code: 'kn', language: 'kannada', data: row.secondary_symptom_localization_kn || '' }
                    ],

                    symptom_description: row.secondary_symptom_description || null,
                    symptom_description_uid: row.secondary_symptom_description_uid || '',
                    symptom_description_keywords: row.secondary_symptom_description_keywords || '',

                    symptom_description_localization: [
                        { code: 'tg', language: 'telugu', data: row.secondary_symptom_description_localization_tg || '' },
                        { code: 'hi', language: 'hindi', data: row.secondary_symptom_description_localization_hi || '' },
                        { code: 'kn', language: 'kannada', data: row.secondary_symptom_localization_kn || '' }
                    ],

                    symptom_image: []
                };

                symptomsBulk.push(secondarySymptom);
                finalSymptomId = secondarySymptom._id;
            }

            // 🔹 STRESS
            const stressObj = {
                _id: new mongoose.Types.ObjectId(),
                crop_id,
                season: row_season,
                crop_acz_season_id: row_season_id,
                acz_id: row_acz_id,
                ccn_id: row_ccn_id,
                primary_phenostage_id,
                secondary_phenostage_id,
                morphological_incidence_id: mi_id,
                symptom_id: finalSymptomId,
                stress_name: row.stress_name,
                stress_uid: row.stress_uid,
                stress_keywords: row.stress_keywords || '',
                stress_localization: [
                    { code: 'tg', language: 'telugu', data: row.stress_localization_tg || '' },
                    { code: 'hi', language: 'hindi', data: row.stress_localization_hi || '' },
                    { code: 'kn', language: 'kannada', data: row.stress_localization_kn || '' }
                ],
                stress_image: []
            };

            stressBulk.push(stressObj);

            // 🔹 RM LOOP
            for (let rm_index = 1; rm_index <= 3; rm_index++) {

                const rmName = row[`remedial_measure_name_${rm_index}`];

                if (!rmName) continue;

                // ✅ RM LOCALIZATION
                let rm_localization = [
                    {
                        code: 'tg',
                        language: 'telugu',
                        data: row[`remedial_measure_localization_${rm_index}_tg`] || ''
                    },
                    {
                        code: 'hi',
                        language: 'hindi',
                        data: row[`remedial_measure_localization_${rm_index}_hi`] || ''
                    },
                    {
                        code: 'kn',
                        language: 'kannada',
                        data: row[`remedial_measure_localization_${rm_index}_kn`] || ''
                    }
                ];

                // ✅ DOSAGE
                const dosage_gm = {
                    min: row[`dosage_details_gm_per_liter_min_${rm_index}`] || '',
                    max: row[`dosage_details_gm_per_liter_max_${rm_index}`] || ''
                };

                const dosage_ml = {
                    min: row[`dosage_details_ml_per_liter_min_${rm_index}`] || '',
                    max: row[`dosage_details_ml_per_liter_max_${rm_index}`] || ''
                };

                // ✅ BRAND DETAILS
                let brandArr = [];

                for (let b = 1; b <= 3; b++) {

                    const brandName = row[`rm_${rm_index}_brand_name_${b}`];
                    if (!brandName) continue;

                    let brandLocalization = [
                        {
                            code: 'tg',
                            language: 'telugu',
                            data: row[`rm_${rm_index}_brand_localization_${b}_tg`] || ''
                        },
                        {
                            code: 'hi',
                            language: 'hindi',
                            data: row[`rm_${rm_index}_brand_localization_${b}_hi`] || ''
                        },
                        {
                            code: 'kn',
                            language: 'kannada',
                            data: row[`rm_${rm_index}_brand_localization_${b}_kn`] || ''
                        }
                    ];

                    brandArr.push({
                        brand_name: brandName,
                        brand_uid: row[`rm_${rm_index}_brand_uid_${b}`],
                        brand_keywords: row[`rm_${rm_index}_brand_keywords_${b}`] || '',
                        brand_localization: brandLocalization,
                        brand_image: []
                    });
                }

                // ✅ FINAL RM OBJECT
                rmBulk.push({
                    _id: new mongoose.Types.ObjectId(),
                    crop_id,
                    season: row_season,
                    crop_acz_season_id: row_season_id,
                    acz_id: row_acz_id,
                    ccn_id: row_ccn_id,
                    primary_phenostage_id,
                    secondary_phenostage_id,
                    morphological_incidence_id: mi_id,
                    symptom_id: finalSymptomId,
                    stress_id: stressObj._id,

                    remedial_measure_name: rmName,
                    method_of_application: row[`method_of_application_${rm_index}`] || '',
                    remedial_measure_uid: row[`remedial_measure_uid_${rm_index}`],
                    remedial_measure_keywords: row[`remedial_measure_keywords_${rm_index}`] || '',

                    remedial_measure_localization: rm_localization,
                    remedial_measure_image: [],

                    dosage_details_gm_per_liter: dosage_gm,
                    dosage_details_ml_per_liter: dosage_ml,

                    remedial_measure_brand_details: brandArr
                });
            }
        }
        } // end seasonsList fan-out

        // 🚨 STEP 2: IF ANY ERROR → STOP UPLOAD (DO NOT DELETE OR INSERT ANYTHING)
        if (errors.length) {
            let failMessage = 'CSV validation failed';
            if (targetMiDoc && targetPhenostageDoc) {
                failMessage = `Validation failed: File contains data other than '${targetPhenostageDoc.phenostage} / ${targetMiDoc.morphological_incidence}'. All rows must match '${targetPhenostageDoc.phenostage} / ${targetMiDoc.morphological_incidence}' only.`;
            } else if (targetPhenostageDoc) {
                failMessage = `Validation failed: File contains data for phenophases other than '${targetPhenostageDoc.phenostage}'. All rows must be for '${targetPhenostageDoc.phenostage}' only.`;
            } else if (targetMiDoc) {
                failMessage = `Validation failed: File contains data for Morphological Incidence other than '${targetMiDoc.morphological_incidence}'. All rows must be for '${targetMiDoc.morphological_incidence}' only.`;
            }

            return res.status(400).json({
                success: false,
                message: failMessage,
                errors
            });
        }

        // 🔥 STEP 3: SCOPED DELETE OLD DATA ONLY AFTER VALIDATION PASSES
        const targetSeasonIds = [];
        seasonsList.forEach(s => {
            if (s.crop_acz_season_id !== null && s.crop_acz_season_id !== undefined && s.crop_acz_season_id !== '') {
                targetSeasonIds.push(Number(s.crop_acz_season_id));
            }
        });

        const applySeasonScope = (query) => {
            if (targetSeasonIds.length > 0) {
                query.crop_acz_season_id = { $in: targetSeasonIds };
            }
            return query;
        };

        if (targetMiDoc) {
            await Promise.all([
                smtSymptomsModel.deleteMany(applySeasonScope({ crop_id, morphological_incidence_id: targetMiDoc._id })),
                smtStressModel.deleteMany(applySeasonScope({ crop_id, morphological_incidence_id: targetMiDoc._id })),
                smtRemedialMeasureModel.deleteMany(applySeasonScope({ crop_id, morphological_incidence_id: targetMiDoc._id })),
            ]);
        } else if (targetPhenostageDoc) {
            await Promise.all([
                smtSymptomsModel.deleteMany(applySeasonScope({ crop_id, primary_phenostage_id: targetPhenostageDoc._id })),
                smtStressModel.deleteMany(applySeasonScope({ crop_id, primary_phenostage_id: targetPhenostageDoc._id })),
                smtRemedialMeasureModel.deleteMany(applySeasonScope({ crop_id, primary_phenostage_id: targetPhenostageDoc._id })),
            ]);
        } else {
            await Promise.all([
                smtSymptomsModel.deleteMany(applySeasonScope({ crop_id })),
                smtStressModel.deleteMany(applySeasonScope({ crop_id })),
                smtRemedialMeasureModel.deleteMany(applySeasonScope({ crop_id })),
            ]);
        }

        // 🔥 STEP 4: INSERT ALL (chunked in parallel)
        const insertInChunks = async (model, docs, chunkSize = 500) => {
            for (let idx = 0; idx < docs.length; idx += chunkSize) {
                await model.insertMany(docs.slice(idx, idx + chunkSize));
            }
        };
        await Promise.all([
            symptomsBulk.length ? insertInChunks(smtSymptomsModel, symptomsBulk) : Promise.resolve(),
            stressBulk.length ? insertInChunks(smtStressModel, stressBulk) : Promise.resolve(),
            rmBulk.length ? insertInChunks(smtRemedialMeasureModel, rmBulk) : Promise.resolve(),
        ]);

        await autoUpdateCategoryAndDosage(crop_id);

        const seasonCount = seasonsList.length;
        return res.send({
            status: 200,
            success: true,
            message: seasonCount > 1
                ? `${symptomsBulk.length} symptom records uploaded successfully across ${seasonCount} seasons`
                : `${symptomsBulk.length} symptom records uploaded successfully`
        });

    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: 'Something went wrong',
            error: error.message
        });
    }
};
const importSymptomsDataCsvWeb = async (req, res) => {
    try {
        const { crop_id } = req.body;
        const primary_phenostage_id = req.body.primary_phenostage_id || req.body.pheno_id || '';
        const morphological_incidence_id = req.body.morphological_incidence_id || req.body.mi_id || '';
        const raw_season_id = req.body.crop_acz_season_id || req.body.acz_season_id || req.body.season_id || '';
        let crop_acz_season_id = raw_season_id ? Number(raw_season_id) : null;
        let season = req.body.season || null;
        let acz_id = req.body.acz_id ? Number(req.body.acz_id) : null;
        let ccn_id = req.body.ccn_id ? Number(req.body.ccn_id) : null;

        if (!crop_id) {
            return res.status(400).json({
                success: false,
                message: 'crop_id is required'
            });
        }

        let targetPhenostageDoc = null;
        if (primary_phenostage_id) {
            try {
                targetPhenostageDoc = await smtPrimaryPhenostageModel.findById(primary_phenostage_id);
            } catch (err) {}
            if (!targetPhenostageDoc) {
                try {
                    targetPhenostageDoc = await smtPrimaryPhenostageModel.findOne({
                        $or: [
                            { _id: primary_phenostage_id },
                            { phenostage_uid: primary_phenostage_id }
                        ]
                    });
                } catch (err) {}
            }
        }

        let targetMiDoc = null;
        if (morphological_incidence_id) {
            try {
                targetMiDoc = await smtMorphologicalIncidenceModel.findById(morphological_incidence_id);
            } catch (err) {}
            if (!targetMiDoc) {
                try {
                    targetMiDoc = await smtMorphologicalIncidenceModel.findOne({
                        $or: [
                            { _id: morphological_incidence_id },
                            { morphological_incidence_uid: morphological_incidence_id }
                        ]
                    });
                } catch (err) {}
            }
            if (targetMiDoc && !targetPhenostageDoc && targetMiDoc.primary_phenostage_id) {
                try {
                    targetPhenostageDoc = await smtPrimaryPhenostageModel.findById(targetMiDoc.primary_phenostage_id);
                } catch (err) {}
            }
        }

        if (!crop_acz_season_id && targetPhenostageDoc && targetPhenostageDoc.crop_acz_season_id) {
            crop_acz_season_id = Number(targetPhenostageDoc.crop_acz_season_id);
        }
        if (!season && targetPhenostageDoc && targetPhenostageDoc.season) {
            season = targetPhenostageDoc.season;
        }
        if (!crop_acz_season_id && targetMiDoc && targetMiDoc.crop_acz_season_id) {
            crop_acz_season_id = Number(targetMiDoc.crop_acz_season_id);
        }
        if (!season && targetMiDoc && targetMiDoc.season) {
            season = targetMiDoc.season;
        }
        if (!acz_id && targetPhenostageDoc && targetPhenostageDoc.acz_id) {
            acz_id = Number(targetPhenostageDoc.acz_id);
        }
        if (!ccn_id && targetPhenostageDoc && targetPhenostageDoc.ccn_id) {
            ccn_id = Number(targetPhenostageDoc.ccn_id);
        }

        // Parse seasons_payload for multi-season upload (same pattern as MI bulk)
        let seasonsList = [];
        if (req.body.seasons_payload) {
            try {
                const parsed = typeof req.body.seasons_payload === 'string'
                    ? JSON.parse(req.body.seasons_payload)
                    : req.body.seasons_payload;
                if (Array.isArray(parsed) && parsed.length > 0) {
                    parsed.forEach(s => {
                        const sId = s.crop_acz_season_id !== undefined && s.crop_acz_season_id !== null && s.crop_acz_season_id !== ''
                            ? Number(s.crop_acz_season_id)
                            : null;
                        const sName = s.season || null;
                        if (!seasonsList.some(existing => existing.crop_acz_season_id === sId && existing.season === sName)) {
                            seasonsList.push({ crop_acz_season_id: sId, season: sName });
                        }
                    });
                }
            } catch (e) {
                console.error('[SMT Symptoms] Error parsing seasons_payload:', e);
            }
        }
        if (seasonsList.length === 0 && req.body.crop_acz_season_ids) {
            try {
                let rawIds = req.body.crop_acz_season_ids;
                if (typeof rawIds === 'string') {
                    try {
                        const decoded = JSON.parse(rawIds);
                        rawIds = Array.isArray(decoded) ? decoded : String(rawIds).split(',');
                    } catch (e) {
                        rawIds = String(rawIds).split(',');
                    }
                }
                let names = [];
                if (req.body.seasons) {
                    try {
                        const n = typeof req.body.seasons === 'string' ? JSON.parse(req.body.seasons) : req.body.seasons;
                        if (Array.isArray(n)) names = n;
                    } catch (e) {}
                }
                if (Array.isArray(rawIds)) {
                    rawIds.forEach((id, idx) => {
                        const sId = id ? Number(id) : null;
                        if (sId) {
                            seasonsList.push({
                                crop_acz_season_id: sId,
                                season: names[idx] || names[0] || season || null
                            });
                        }
                    });
                }
            } catch (e) {
                console.error('[SMT Symptoms] Error parsing crop_acz_season_ids:', e);
            }
        }
        if (seasonsList.length === 0) {
            seasonsList = [{
                crop_acz_season_id: crop_acz_season_id,
                season: season
            }];
        }

        const response = await csv().fromFile(req.file.path);

        if (!response.length) {
            return res.status(400).json({
                success: false,
                message: 'CSV file is empty'
            });
        }

        let errors = [];

        let symptomsBulk = [];
        let stressBulk = [];
        let rmBulk = [];

        // 🔹 PRE-FETCH BRAND DETAILS from tbl_common_chemical_brand_image
        const brandMasterMap = new Map();
        const requestedRmUids = new Set();
        for (const r of response) {
            for (let rm_idx = 1; rm_idx <= 3; rm_idx++) {
                const uid = (r[`remedial_measure_uid_${rm_idx}`] || '').trim();
                if (uid) {
                    requestedRmUids.add(uid);
                }
            }
        }

        if (requestedRmUids.size > 0) {
            try {
                const uidArray = Array.from(requestedRmUids);
                const brandDocs = await commonChemicalBrandImageModel.find({
                    remedial_measure_uid: { $in: uidArray }
                }).lean();

                for (const doc of brandDocs) {
                    if (doc && doc.remedial_measure_uid) {
                        const cleanUid = doc.remedial_measure_uid.trim();
                        brandMasterMap.set(cleanUid, doc);
                        brandMasterMap.set(cleanUid.toLowerCase(), doc);
                    }
                }

                // Fallback check for missing UIDs with case-insensitive regex
                const missingUids = uidArray.filter(uid => !brandMasterMap.has(uid) && !brandMasterMap.has(uid.toLowerCase()));
                if (missingUids.length > 0) {
                    const regexes = missingUids.map(uid => new RegExp(`^${escapeRegex(uid)}$`, 'i'));
                    const fallbackDocs = await commonChemicalBrandImageModel.find({
                        remedial_measure_uid: { $in: regexes }
                    }).lean();
                    for (const doc of fallbackDocs) {
                        if (doc && doc.remedial_measure_uid) {
                            const cleanUid = doc.remedial_measure_uid.trim();
                            brandMasterMap.set(cleanUid, doc);
                            brandMasterMap.set(cleanUid.toLowerCase(), doc);
                        }
                    }
                }
            } catch (err) {
                console.error('[SMT Symptoms] Error querying tbl_common_chemical_brand_image:', err);
            }
        }

        // Pre-fetch phenostages & MIs for this crop once (eliminates N+1 queries inside row × season loop)
        const phenoPreloadFilter = { crop_id, is_deleted: { $ne: true } };
        const miPreloadFilter = { crop_id, is_deleted: { $ne: true } };
        if (acz_id) {
            phenoPreloadFilter.$or = [{ acz_id: Number(acz_id) }, { acz_id: null }, { acz_id: { $exists: false } }];
            miPreloadFilter.$or = [{ acz_id: Number(acz_id) }, { acz_id: null }, { acz_id: { $exists: false } }];
        }
        const [allCropPhenos, allCropMis] = await Promise.all([
            smtPrimaryPhenostageModel.find(phenoPreloadFilter).lean(),
            smtMorphologicalIncidenceModel.find(miPreloadFilter).lean(),
        ]);

        const phenosByLowerName = new Map();
        for (const p of allCropPhenos) {
            const k = (p.phenostage || '').trim().toLowerCase();
            if (!k) continue;
            if (!phenosByLowerName.has(k)) phenosByLowerName.set(k, []);
            phenosByLowerName.get(k).push(p);
        }

        const misByLowerName = new Map();
        for (const m of allCropMis) {
            const k = (m.morphological_incidence || '').trim().toLowerCase();
            if (!k) continue;
            if (!misByLowerName.has(k)) misByLowerName.set(k, []);
            misByLowerName.get(k).push(m);
        }

        const resolvePhenoInMemory = (name, seasonId) => {
            const list = phenosByLowerName.get((name || '').trim().toLowerCase());
            if (!list || !list.length) return null;
            if (seasonId) {
                const sMatch = list.find(p => Number(p.crop_acz_season_id) === Number(seasonId));
                if (sMatch) return sMatch;
            }
            return list[0];
        };

        const resolveMiInMemory = (name, primaryId, secondaryId, seasonId) => {
            const list = misByLowerName.get((name || '').trim().toLowerCase());
            if (!list || !list.length) return null;
            const pIdStr = primaryId ? String(primaryId) : '';
            const sIdStr = secondaryId ? String(secondaryId) : '';
            if (pIdStr) {
                const byPheno = list.filter(m =>
                    String(m.primary_phenostage_id || '') === pIdStr &&
                    (!sIdStr || String(m.secondary_phenostage_id || '') === sIdStr)
                );
                if (byPheno.length) {
                    if (seasonId) {
                        const sMatch = byPheno.find(m => Number(m.crop_acz_season_id) === Number(seasonId));
                        if (sMatch) return sMatch;
                    }
                    return byPheno[0];
                }
            }
            if (seasonId) {
                const sMatch = list.find(m => Number(m.crop_acz_season_id) === Number(seasonId));
                if (sMatch) return sMatch;
            }
            return list[0];
        };

        // Fan-out: build insert rows for each selected season (single or multi)
        for (const targetSeason of seasonsList) {
        const collectErrors = (targetSeason === seasonsList[0]);
        let currentPhenostageData = null;
        let currentPrimaryPhenostageId = '';
        let currentSecondaryPhenostageId = '';
        let currentMiData = null;

        for (let i = 0; i < response.length; i++) {
            const row = response[i];
            const rowNumber = i + 2;

            const phenostage = (row.phenostage || '').trim();
            const morphological_incidence = (row.morphological_incidence || '').trim();
            const symptom_name = (row.symptom_name || '').trim();
            const stress_name = (row.stress_name || '').trim();

            // Skip completely empty rows
            if (!phenostage && !morphological_incidence && !symptom_name && !stress_name) {
                continue;
            }

            // 🔹 SCOPING VALIDATION - TARGET PHENOPHASE
            if (collectErrors && targetPhenostageDoc) {
                const targetName = (targetPhenostageDoc.phenostage || '').trim().toLowerCase();
                const targetUid = (targetPhenostageDoc.phenostage_uid || '').trim().toLowerCase();
                const rowPhenoName = phenostage.toLowerCase();

                if (phenostage !== '') {
                    if (rowPhenoName !== targetName && rowPhenoName !== targetUid) {
                        errors.push(`Row ${rowNumber}: Phenostage '${phenostage}' does not match the selected phenophase '${targetPhenostageDoc.phenostage}'. All rows in this file must be for '${targetPhenostageDoc.phenostage}' only.`);
                    }
                } else if (!currentPhenostageData || (currentPrimaryPhenostageId.toString() !== targetPhenostageDoc._id.toString() && currentPhenostageData._id.toString() !== targetPhenostageDoc._id.toString())) {
                    errors.push(`Row ${rowNumber}: Phenostage is missing. Expected '${targetPhenostageDoc.phenostage}'.`);
                }
            }

            // 🔹 SCOPING VALIDATION - TARGET MORPHOLOGICAL INCIDENCE
            if (collectErrors && targetMiDoc) {
                const targetMiName = (targetMiDoc.morphological_incidence || '').trim().toLowerCase();
                const targetMiUid = (targetMiDoc.morphological_incidence_uid || '').trim().toLowerCase();
                const rowMiName = morphological_incidence.toLowerCase();

                if (morphological_incidence !== '') {
                    if (rowMiName !== targetMiName && rowMiName !== targetMiUid) {
                        errors.push(`Row ${rowNumber}: Morphological Incidence '${morphological_incidence}' does not match the selected Morphological Incidence '${targetMiDoc.morphological_incidence}'. All rows in this file must be for '${targetMiDoc.morphological_incidence}' only.`);
                    }
                } else if (!currentMiData || (currentMiData._id.toString() !== targetMiDoc._id.toString())) {
                    errors.push(`Row ${rowNumber}: Morphological Incidence is missing. Expected '${targetMiDoc.morphological_incidence}'.`);
                }
            }

            // 🔹 1. PHENOSTAGE (Carry forward if empty) — in-memory lookup (prefer season-matched doc)
            if (phenostage !== '') {
                currentPhenostageData = resolvePhenoInMemory(phenostage, targetSeason.crop_acz_season_id);

                if (!currentPhenostageData) {
                    if (collectErrors) errors.push(`Row ${rowNumber}: Phenostage '${phenostage}' not found in DB`);
                    currentPrimaryPhenostageId = '';
                    currentSecondaryPhenostageId = '';
                } else {
                    currentPrimaryPhenostageId = currentPhenostageData.parent_id || currentPhenostageData._id;
                    currentSecondaryPhenostageId = currentPhenostageData.parent_id ? currentPhenostageData._id : '';
                }
            } else if (!currentPhenostageData) {
                if (collectErrors) errors.push(`Row ${rowNumber}: phenostage missing`);
            }

            // 🔹 2. MORPHOLOGICAL INCIDENCE (Carry forward if empty) — in-memory lookup (prefer season-matched doc)
            if (morphological_incidence !== '') {
                currentMiData = resolveMiInMemory(
                    morphological_incidence,
                    currentPrimaryPhenostageId,
                    currentSecondaryPhenostageId,
                    targetSeason.crop_acz_season_id
                );

                if (!currentMiData) {
                    if (collectErrors) errors.push(`Row ${rowNumber}: Morphological Incidence '${morphological_incidence}' not found in DB`);
                }
            } else if (!currentMiData) {
                if (collectErrors) errors.push(`Row ${rowNumber}: MI missing`);
            }

            // 🔹 3. SYMPTOM & STRESS VALIDATION
            if (collectErrors && !symptom_name) errors.push(`Row ${rowNumber}: symptom missing`);
            if (collectErrors && !stress_name) errors.push(`Row ${rowNumber}: stress missing`);

            if (!currentPhenostageData || !currentMiData || !symptom_name || !stress_name) {
                continue;
            }

            let primary_phenostage_id = currentPrimaryPhenostageId;
            let secondary_phenostage_id = currentSecondaryPhenostageId;
            let mi_id = currentMiData._id;

            const row_season_id = (targetSeason.crop_acz_season_id !== null && targetSeason.crop_acz_season_id !== undefined)
                ? Number(targetSeason.crop_acz_season_id)
                : (crop_acz_season_id || (currentPhenostageData && currentPhenostageData.crop_acz_season_id ? Number(currentPhenostageData.crop_acz_season_id) : (currentMiData && currentMiData.crop_acz_season_id ? Number(currentMiData.crop_acz_season_id) : null)));
            const row_season = targetSeason.season || season || (currentPhenostageData && currentPhenostageData.season ? currentPhenostageData.season : (currentMiData && currentMiData.season ? currentMiData.season : null));
            const row_acz_id = acz_id || (currentPhenostageData && currentPhenostageData.acz_id ? Number(currentPhenostageData.acz_id) : null);
            const row_ccn_id = ccn_id || (currentPhenostageData && currentPhenostageData.ccn_id ? Number(currentPhenostageData.ccn_id) : null);

            // 🔹 PRIMARY SYMPTOM
            const primarySymptom = {
                _id: new mongoose.Types.ObjectId(),
                crop_id,
                season: row_season,
                crop_acz_season_id: row_season_id,
                acz_id: row_acz_id,
                ccn_id: row_ccn_id,
                primary_phenostage_id,
                secondary_phenostage_id,
                morphological_incidence_id: mi_id,
                parent_id: '',
                symptom_type: null,

                symptom_name: row.symptom_name,
                symptom_uid: row.symptom_uid,
                symptom_keywords: row.symptom_keywords || '',

                symptom_localization: [
                    { code: 'tg', language: 'telugu', data: row.symptom_localization_tg || '' },
                    { code: 'hi', language: 'hindi', data: row.symptom_localization_hi || '' },
                    { code: 'kn', language: 'kannada', data: row.symptom_localization_kn || '' }
                ],

                symptom_description: row.primary_symptom_description || row.symptom_description || null,
                symptom_description_uid: row.symptom_description_uid || '',
                symptom_description_keywords: row.symptom_description_keywords || '',

                symptom_description_localization: [
                    { code: 'tg', language: 'telugu', data: row.symptom_description_localization_tg || '' },
                    { code: 'hi', language: 'hindi', data: row.symptom_description_localization_hi || '' },
                    { code: 'kn', language: 'kannada', data: row.symptom_description_localization_kn || '' }
                ],

                symptom_image: []
            };

            symptomsBulk.push(primarySymptom);

            let finalSymptomId = primarySymptom._id;

            // 🔹 SECONDARY SYMPTOM
            if (row.secondary_symptom_name) {

                const secondarySymptom = {
                    _id: new mongoose.Types.ObjectId(),
                    crop_id,
                    season: row_season,
                    crop_acz_season_id: row_season_id,
                    acz_id: row_acz_id,
                    ccn_id: row_ccn_id,
                    primary_phenostage_id,
                    secondary_phenostage_id,
                    morphological_incidence_id: mi_id,
                    parent_id: primarySymptom._id,
                    symptom_type: null,

                    symptom_name: row.secondary_symptom_name,
                    symptom_uid: row.secondary_symptom_uid,
                    symptom_keywords: row.secondary_symptom_keywords || '',

                    symptom_localization: [
                        { code: 'tg', language: 'telugu', data: row.secondary_symptom_localization_tg || '' },
                        { code: 'hi', language: 'hindi', data: row.secondary_symptom_localization_hi || '' },
                        { code: 'kn', language: 'kannada', data: row.secondary_symptom_localization_kn || '' }
                    ],

                    symptom_description: row.secondary_symptom_description || null,
                    symptom_description_uid: row.secondary_symptom_description_uid || '',
                    symptom_description_keywords: row.secondary_symptom_description_keywords || '',

                    symptom_description_localization: [
                        { code: 'tg', language: 'telugu', data: row.secondary_symptom_description_localization_tg || '' },
                        { code: 'hi', language: 'hindi', data: row.secondary_symptom_description_localization_hi || '' },
                        { code: 'kn', language: 'kannada', data: row.secondary_symptom_localization_kn || '' }
                    ],

                    symptom_image: []
                };

                symptomsBulk.push(secondarySymptom);
                finalSymptomId = secondarySymptom._id;
            }

            // 🔹 STRESS
            const stressObj = {
                _id: new mongoose.Types.ObjectId(),
                crop_id,
                season: row_season,
                crop_acz_season_id: row_season_id,
                acz_id: row_acz_id,
                ccn_id: row_ccn_id,
                primary_phenostage_id,
                secondary_phenostage_id,
                morphological_incidence_id: mi_id,
                symptom_id: finalSymptomId,
                stress_name: row.stress_name,
                stress_uid: row.stress_uid,
                stress_keywords: row.stress_keywords || '',
                stress_localization: [
                    { code: 'tg', language: 'telugu', data: row.stress_localization_tg || '' },
                    { code: 'hi', language: 'hindi', data: row.stress_localization_hi || '' },
                    { code: 'kn', language: 'kannada', data: row.stress_localization_kn || '' }
                ],
                stress_image: []
            };

            stressBulk.push(stressObj);

            // 🔹 RM LOOP
            for (let rm_index = 1; rm_index <= 3; rm_index++) {

                const rmName = (row[`remedial_measure_name_${rm_index}`] || '').trim();
                const rmUid = (row[`remedial_measure_uid_${rm_index}`] || '').trim();

                if (!rmName && !rmUid) continue;

                let matchedBrandDoc = null;
                let brandArr = [];

                if (rmUid) {
                    matchedBrandDoc = brandMasterMap.get(rmUid) || brandMasterMap.get(rmUid.toLowerCase()) || null;
                    if (!matchedBrandDoc) {
                        if (collectErrors) {
                            errors.push(`Row ${rowNumber}: Remedial measure UID '${rmUid}' not found in chemical brand master`);
                        }
                    } else if (Array.isArray(matchedBrandDoc.remedial_measure_brand_details)) {
                        const seenBrands = new Set();
                        for (const b of matchedBrandDoc.remedial_measure_brand_details) {
                            if (!b) continue;
                            const bName = (b.brand_name || '').trim();
                            const bUid = (b.brand_uid || '').trim();
                            if (!bName) continue;

                            const dedupeKey = bUid ? `uid:${bUid.toLowerCase()}` : `name:${bName.toLowerCase()}`;
                            if (seenBrands.has(dedupeKey)) continue;
                            seenBrands.add(dedupeKey);

                            brandArr.push({
                                brand_name: b.brand_name || '',
                                brand_uid: b.brand_uid || '',
                                brand_keywords: b.brand_keywords || '',
                                brand_localization: Array.isArray(b.brand_localization) && b.brand_localization.length > 0
                                    ? b.brand_localization
                                    : [
                                        { code: 'tg', language: 'telugu', data: '' },
                                        { code: 'hi', language: 'hindi', data: '' },
                                        { code: 'kn', language: 'kannada', data: '' }
                                    ],
                                brand_image: Array.isArray(b.brand_image) ? b.brand_image : []
                            });
                        }
                    }
                } else {
                    // Fallback to legacy CSV brand columns if present (backward compatibility)
                    for (let b = 1; b <= 3; b++) {
                        const brandName = (row[`rm_${rm_index}_brand_name_${b}`] || '').trim();
                        if (!brandName) continue;

                        let brandLocalization = [
                            {
                                code: 'tg',
                                language: 'telugu',
                                data: row[`rm_${rm_index}_brand_localization_${b}_tg`] || ''
                            },
                            {
                                code: 'hi',
                                language: 'hindi',
                                data: row[`rm_${rm_index}_brand_localization_${b}_hi`] || ''
                            },
                            {
                                code: 'kn',
                                language: 'kannada',
                                data: row[`rm_${rm_index}_brand_localization_${b}_kn`] || ''
                            }
                        ];

                        brandArr.push({
                            brand_name: brandName,
                            brand_uid: (row[`rm_${rm_index}_brand_uid_${b}`] || '').trim(),
                            brand_keywords: row[`rm_${rm_index}_brand_keywords_${b}`] || '',
                            brand_localization: brandLocalization,
                            brand_image: []
                        });
                    }
                }

                // ✅ RM LOCALIZATION
                let rm_localization = [
                    {
                        code: 'tg',
                        language: 'telugu',
                        data: row[`remedial_measure_localization_${rm_index}_tg`] || ''
                    },
                    {
                        code: 'hi',
                        language: 'hindi',
                        data: row[`remedial_measure_localization_${rm_index}_hi`] || ''
                    },
                    {
                        code: 'kn',
                        language: 'kannada',
                        data: row[`remedial_measure_localization_${rm_index}_kn`] || ''
                    }
                ];

                // If CSV localization is empty but matchedBrandDoc has localization data, use it
                if (matchedBrandDoc && Array.isArray(matchedBrandDoc.remedial_measure_localization) && matchedBrandDoc.remedial_measure_localization.length > 0) {
                    rm_localization = rm_localization.map(loc => {
                        if (!loc.data) {
                            const found = matchedBrandDoc.remedial_measure_localization.find(l => l && l.code === loc.code);
                            if (found && found.data) {
                                return { ...loc, data: found.data };
                            }
                        }
                        return loc;
                    });
                }

                // ✅ DOSAGE
                const dosage_gm = {
                    min: row[`dosage_details_gm_per_liter_min_${rm_index}`] || '',
                    max: row[`dosage_details_gm_per_liter_max_${rm_index}`] || ''
                };

                const dosage_ml = {
                    min: row[`dosage_details_ml_per_liter_min_${rm_index}`] || '',
                    max: row[`dosage_details_ml_per_liter_max_${rm_index}`] || ''
                };

                // ✅ FINAL RM OBJECT
                rmBulk.push({
                    _id: new mongoose.Types.ObjectId(),
                    crop_id,
                    season: row_season,
                    crop_acz_season_id: row_season_id,
                    acz_id: row_acz_id,
                    ccn_id: row_ccn_id,
                    primary_phenostage_id,
                    secondary_phenostage_id,
                    morphological_incidence_id: mi_id,
                    symptom_id: finalSymptomId,
                    stress_id: stressObj._id,

                    remedial_measure_name: rmName || (matchedBrandDoc ? matchedBrandDoc.remedial_measure_name : ''),
                    method_of_application: row[`method_of_application_${rm_index}`] || '',
                    remedial_measure_uid: rmUid,
                    remedial_measure_keywords: row[`remedial_measure_keywords_${rm_index}`] || (matchedBrandDoc ? matchedBrandDoc.remedial_measure_keywords : '') || '',

                    remedial_measure_localization: rm_localization,
                    remedial_measure_image: [],

                    dosage_details_gm_per_liter: dosage_gm,
                    dosage_details_ml_per_liter: dosage_ml,

                    remedial_measure_brand_details: brandArr
                });
            }
        }
        } // end seasonsList fan-out

        // 🚨 STEP 2: IF ANY ERROR → STOP UPLOAD (DO NOT DELETE OR INSERT ANYTHING)
        if (errors.length) {
            let failMessage = 'CSV validation failed';
            if (targetMiDoc && targetPhenostageDoc) {
                failMessage = `Validation failed: File contains data other than '${targetPhenostageDoc.phenostage} / ${targetMiDoc.morphological_incidence}'. All rows must match '${targetPhenostageDoc.phenostage} / ${targetMiDoc.morphological_incidence}' only.`;
            } else if (targetPhenostageDoc) {
                failMessage = `Validation failed: File contains data for phenophases other than '${targetPhenostageDoc.phenostage}'. All rows must be for '${targetPhenostageDoc.phenostage}' only.`;
            } else if (targetMiDoc) {
                failMessage = `Validation failed: File contains data for Morphological Incidence other than '${targetMiDoc.morphological_incidence}'. All rows must be for '${targetMiDoc.morphological_incidence}' only.`;
            }

            return res.status(400).json({
                success: false,
                message: failMessage,
                errors
            });
        }

        // 🔥 STEP 3: SCOPED DELETE OLD DATA ONLY AFTER VALIDATION PASSES
        const targetSeasonIds = [];
        seasonsList.forEach(s => {
            if (s.crop_acz_season_id !== null && s.crop_acz_season_id !== undefined && s.crop_acz_season_id !== '') {
                targetSeasonIds.push(Number(s.crop_acz_season_id));
            }
        });

        const applySeasonScope = (query) => {
            if (targetSeasonIds.length > 0) {
                query.crop_acz_season_id = { $in: targetSeasonIds };
            }
            return query;
        };

        if (targetMiDoc) {
            await Promise.all([
                smtSymptomsModel.deleteMany(applySeasonScope({ crop_id, morphological_incidence_id: targetMiDoc._id })),
                smtStressModel.deleteMany(applySeasonScope({ crop_id, morphological_incidence_id: targetMiDoc._id })),
                smtRemedialMeasureModel.deleteMany(applySeasonScope({ crop_id, morphological_incidence_id: targetMiDoc._id })),
            ]);
        } else if (targetPhenostageDoc) {
            await Promise.all([
                smtSymptomsModel.deleteMany(applySeasonScope({ crop_id, primary_phenostage_id: targetPhenostageDoc._id })),
                smtStressModel.deleteMany(applySeasonScope({ crop_id, primary_phenostage_id: targetPhenostageDoc._id })),
                smtRemedialMeasureModel.deleteMany(applySeasonScope({ crop_id, primary_phenostage_id: targetPhenostageDoc._id })),
            ]);
        } else {
            await Promise.all([
                smtSymptomsModel.deleteMany(applySeasonScope({ crop_id })),
                smtStressModel.deleteMany(applySeasonScope({ crop_id })),
                smtRemedialMeasureModel.deleteMany(applySeasonScope({ crop_id })),
            ]);
        }

        // 🔥 STEP 4: INSERT ALL IN PARALLEL
        await Promise.all([
            symptomsBulk.length ? smtSymptomsModel.insertMany(symptomsBulk, { ordered: false }) : Promise.resolve(),
            stressBulk.length ? smtStressModel.insertMany(stressBulk, { ordered: false }) : Promise.resolve(),
            rmBulk.length ? smtRemedialMeasureModel.insertMany(rmBulk, { ordered: false }) : Promise.resolve(),
        ]);

        setImmediate(() => {
            autoUpdateCategoryAndDosage(crop_id).catch(err => console.error('[SMT Symptoms] Background update failed:', err));
        });

        const seasonCount = seasonsList.length;
        return res.send({
            status: 200,
            success: true,
            message: seasonCount > 1
                ? `${symptomsBulk.length} symptom records uploaded successfully across ${seasonCount} seasons`
                : `${symptomsBulk.length} symptom records uploaded successfully`
        });

    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: 'Something went wrong',
            error: error.message
        });
    }
};

const importSymptomsDataCsv_OLD_21102025 = async(req, res) => {
    try {

        const { crop_id } = req.body;

        csv()
            .fromFile(req.file.path)
            .then(async(response) => {
                if (response.length) {

                    let primary_phenostage_id = '';
                    let secondary_phenostage_id = '';
                    let morphological_incidence_id = '';

                    for (let i = 0; i < response.length; i++) {
                        const {...symptomsBody } = response[i];

                        if (symptomsBody.phenostage !== '') {

                            // get primary phenostage id
                            const getPrimaryPhenostageData = await smtPrimaryPhenostageModel.find({ crop_id: { $eq: crop_id }, phenostage: { $eq: symptomsBody.phenostage.toLowerCase() } })
                                // console.log('=========================================');
                                // primary_phenostage_id = getPrimaryPhenostageData[0]._id;

                            if (getPrimaryPhenostageData[0].parent_id !== null) {
                                // console.log('Secondary Phenostage');
                                primary_phenostage_id = getPrimaryPhenostageData[0].parent_id;
                                secondary_phenostage_id = getPrimaryPhenostageData[0]._id;
                            } else {
                                // console.log('Primary Phenostage');
                                primary_phenostage_id = getPrimaryPhenostageData[0]._id;
                                secondary_phenostage_id = '';
                            }
                        }

                        // get the morphological incidence id
                        if (secondary_phenostage_id !== '') {
                            const getMorphologicalIncidenceData = await smtMorphologicalIncidenceModel.find({
                                crop_id: { $eq: crop_id },
                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                morphological_incidence: { $eq: symptomsBody.morphological_incidence.toLowerCase() }
                            });

                            morphological_incidence_id = getMorphologicalIncidenceData[0]._id;

                        } else {
                            const getMorphologicalIncidenceData = await smtMorphologicalIncidenceModel.find({
                                crop_id: { $eq: crop_id },
                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                morphological_incidence: { $eq: symptomsBody.morphological_incidence.toLowerCase() }
                            });

                            morphological_incidence_id = getMorphologicalIncidenceData[0]._id;
                        }

                        let symptom_localization = [{
                                "code": "tg",
                                "language": "telugu",
                                "data": (symptomsBody.symptom_localization_tg || "").trim()
                            },
                            {
                                "code": "hi",
                                "language": "hindi",
                                "data": (symptomsBody.symptom_localization_hi || "").trim()
                            },
                            {
                                "code": "kn",
                                "language": "kannada",
                                "data": (symptomsBody.symptom_localization_kn || "").trim()
                            }
                        ];

                        let symptom_description_localization = [{
                                "code": "tg",
                                "language": "telugu",
                                "data": (symptomsBody.symptom_description_localization_tg || "").trim()
                            },
                            {
                                "code": "hi",
                                "language": "hindi",
                                "data": (symptomsBody.symptom_description_localization_hi || "").trim()
                            },
                            {
                                "code": "kn",
                                "language": "kannada",
                                "data": (symptomsBody.symptom_description_localization_kn || "").trim()
                            }
                        ];

                        let primary_symptoms_obj = {
                            "crop_id": crop_id,
                            "primary_phenostage_id": primary_phenostage_id,
                            "secondary_phenostage_id": secondary_phenostage_id,
                            "morphological_incidence_id": morphological_incidence_id,
                            "parent_id": "",
                            "symptom_name": symptomsBody.symptom_name.toLowerCase(),
                            "symptom_uid": symptomsBody.symptom_uid,
                            "symptom_keywords": symptomsBody.symptom_keywords,
                            // "symptom_localization": symptomsBody.symptom_localization || [],
                            "symptom_localization": symptom_localization,
                            "symptom_description": symptomsBody.symptom_description,
                            "symptom_description_uid": symptomsBody.symptom_description_uid,
                            "symptom_description_keywords": symptomsBody.symptom_description_keywords,
                            // "symptom_description_localization": symptomsBody.symptom_description_localization || [],
                            "symptom_description_localization": symptom_description_localization,
                            "symptom_image": []
                        }

                        // check for already existed or not
                        if (secondary_phenostage_id !== '') {
                            const isExists = await smtSymptomsModel.find({
                                crop_id: { $eq: crop_id },
                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                symptom_name: { $eq: symptomsBody.symptom_name.toLowerCase() }
                            });

                            if (!isExists.length) {
                                const primarySymptomsData = await smtSymptomsModel.create({...primary_symptoms_obj });

                                const primary_symptoms_id = primarySymptomsData._id;
                                let symptoms_id = primary_symptoms_id;

                                if (symptomsBody.secondary_symptom_name) {

                                    let secondary_symptom_localization = [{
                                            "code": "tg",
                                            "language": "telugu",
                                            "data": (symptomsBody.secondary_symptom_localization_tg || "").trim()
                                        },
                                        {
                                            "code": "hi",
                                            "language": "hindi",
                                            "data": (symptomsBody.secondary_symptom_localization_hi || "").trim()
                                        },
                                        {
                                            "code": "kn",
                                            "language": "kannada",
                                            "data": (symptomsBody.secondary_symptom_localization_kn || "").trim()
                                        }
                                    ];

                                    let secondary_symptom_description_localization = [{
                                            "code": "tg",
                                            "language": "telugu",
                                            "data": (symptomsBody.secondary_symptom_description_localization_tg || "").trim()
                                        },
                                        {
                                            "code": "hi",
                                            "language": "hindi",
                                            "data": (symptomsBody.secondary_symptom_description_localization_hi || "").trim()
                                        },
                                        {
                                            "code": "kn",
                                            "language": "kannada",
                                            "data": (symptomsBody.secondary_symptom_description_localization_kn || "").trim()
                                        }
                                    ];

                                    const secondary_symptom_obj = {
                                        "crop_id": crop_id,
                                        "primary_phenostage_id": primary_phenostage_id,
                                        "secondary_phenostage_id": secondary_phenostage_id,
                                        "morphological_incidence_id": morphological_incidence_id,
                                        "parent_id": primary_symptoms_id,
                                        "symptom_name": symptomsBody.secondary_symptom_name.toLowerCase(),
                                        "symptom_uid": symptomsBody.secondary_symptom_uid,
                                        "symptom_keywords": symptomsBody.secondary_symptom_keywords,
                                        // "symptom_localization": symptomsBody.secondary_symptom_localization || [],
                                        "symptom_localization": secondary_symptom_localization,
                                        "symptom_description": symptomsBody.secondary_symptom_description,
                                        "symptom_description_uid": symptomsBody.secondary_symptom_description_uid,
                                        "symptom_description_keywords": symptomsBody.secondary_symptom_description_keywords,
                                        // "symptom_description_localization": symptomsBody.secondary_symptom_description_localization || [],
                                        "symptom_description_localization": secondary_symptom_description_localization,
                                        "symptom_image": []
                                    };

                                    // check for already existed or not
                                    const isExists = await smtSymptomsModel.find({
                                        crop_id: { $eq: crop_id },
                                        primary_phenostage_id: { $eq: primary_phenostage_id },
                                        secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                        morphological_incidence_id: { $eq: morphological_incidence_id },
                                        parent_id: { $eq: primary_symptoms_id },
                                        symptom_name: { $eq: symptomsBody.secondary_symptom_name.toLowerCase() }
                                    });

                                    if (!isExists.length) {
                                        const secondarySymptomsData = await smtSymptomsModel.create({...secondary_symptom_obj });

                                        symptoms_id = secondarySymptomsData._id;
                                    } else {
                                        symptoms_id = isExists[0]._id;

                                        // Update secondary_symptoms
                                        const updateSecondarySymptoms = await smtSymptomsModel.updateOne({
                                            _id: symptoms_id
                                        }, {
                                            $set: {
                                                symptom_localization: secondary_symptom_localization,
                                                symptom_description_localization: secondary_symptom_description_localization
                                            }
                                        });
                                    }
                                }

                                let stress_localization = [{
                                        "code": "tg",
                                        "language": "telugu",
                                        "data": (symptomsBody.stress_localization_tg || "").trim()
                                    },
                                    {
                                        "code": "hi",
                                        "language": "hindi",
                                        "data": (symptomsBody.stress_localization_hi || "").trim()
                                    },
                                    {
                                        "code": "kn",
                                        "language": "kannada",
                                        "data": (symptomsBody.stress_localization_kn || "").trim()
                                    }
                                ];

                                const stress_obj = {
                                    "crop_id": crop_id,
                                    "primary_phenostage_id": primary_phenostage_id,
                                    "secondary_phenostage_id": secondary_phenostage_id,
                                    "morphological_incidence_id": morphological_incidence_id,
                                    "symptom_id": symptoms_id,
                                    "stress_name": symptomsBody.stress_name.toLowerCase(),
                                    "stress_uid": symptomsBody.stress_uid,
                                    "stress_keywords": symptomsBody.stress_keywords,
                                    // "stress_localization": symptomsBody.stress_localization || [],
                                    "stress_localization": stress_localization,
                                    "stress_image": []
                                };

                                // check for already existed or not
                                const isExistsStress = await smtStressModel.find({
                                    crop_id: { $eq: crop_id },
                                    primary_phenostage_id: { $eq: primary_phenostage_id },
                                    secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                    morphological_incidence_id: { $eq: morphological_incidence_id },
                                    symptom_id: { $eq: symptoms_id },
                                    stress_name: { $eq: symptomsBody.stress_name.toLowerCase() }
                                });

                                if (!isExistsStress.length) {
                                    const stressData = await smtStressModel.create({...stress_obj });

                                    const stress_id = stressData._id;

                                    // const arr1 = [];

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                    // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                    "code": "tg",
                                                    "language": "telugu",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                                },
                                                {
                                                    "code": "hi",
                                                    "language": "hindi",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                                }
                                            ];

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                            "code": "tg",
                                                            "language": "telugu",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                        },
                                                        {
                                                            "code": "hi",
                                                            "language": "hindi",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                        }
                                                    ];

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('1] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('1] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }
                                    // console.log('remedial_measure_obj count : ', arr1.length);

                                } else {

                                    const stress_id = isExistsStress[0]._id;

                                    // Update stress
                                    const updateStress = await smtStressModel.updateOne({
                                        _id: stress_id
                                    }, {
                                        $set: {
                                            stress_localization
                                        }
                                    });

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                    // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                    "code": "tg",
                                                    "language": "telugu",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                                },
                                                {
                                                    "code": "hi",
                                                    "language": "hindi",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                                }
                                            ];

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                            "code": "tg",
                                                            "language": "telugu",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                        },
                                                        {
                                                            "code": "hi",
                                                            "language": "hindi",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                        }
                                                    ];

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('1] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('1] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }

                                }
                            } else {
                                const primary_symptoms_id = isExists[0]._id;

                                // Update primary_symptoms
                                const updatePrimarySymptoms = await smtSymptomsModel.updateOne({
                                    _id: primary_symptoms_id
                                }, {
                                    $set: {
                                        symptom_localization,
                                        symptom_description_localization
                                    }
                                });

                                let symptoms_id = primary_symptoms_id;

                                if (symptomsBody.secondary_symptom_name) {

                                    let secondary_symptom_localization = [{
                                            "code": "tg",
                                            "language": "telugu",
                                            "data": (symptomsBody.secondary_symptom_localization_tg || "").trim()
                                        },
                                        {
                                            "code": "hi",
                                            "language": "hindi",
                                            "data": (symptomsBody.secondary_symptom_localization_hi || "").trim()
                                        },
                                        {
                                            "code": "kn",
                                            "language": "kannada",
                                            "data": (symptomsBody.secondary_symptom_localization_kn || "").trim()
                                        }
                                    ];

                                    let secondary_symptom_description_localization = [{
                                            "code": "tg",
                                            "language": "telugu",
                                            "data": (symptomsBody.secondary_symptom_description_localization_tg || "").trim()
                                        },
                                        {
                                            "code": "hi",
                                            "language": "hindi",
                                            "data": (symptomsBody.secondary_symptom_description_localization_hi || "").trim()
                                        },
                                        {
                                            "code": "kn",
                                            "language": "kannada",
                                            "data": (symptomsBody.secondary_symptom_description_localization_kn || "").trim()
                                        }
                                    ];

                                    const secondary_symptom_obj = {
                                        "crop_id": crop_id,
                                        "primary_phenostage_id": primary_phenostage_id,
                                        "secondary_phenostage_id": secondary_phenostage_id,
                                        "morphological_incidence_id": morphological_incidence_id,
                                        "parent_id": primary_symptoms_id,
                                        "symptom_name": symptomsBody.secondary_symptom_name.toLowerCase(),
                                        "symptom_uid": symptomsBody.secondary_symptom_uid,
                                        "symptom_keywords": symptomsBody.secondary_symptom_keywords,
                                        // "symptom_localization": symptomsBody.secondary_symptom_localization || [],
                                        "symptom_localization": secondary_symptom_localization,
                                        "symptom_description": symptomsBody.secondary_symptom_description,
                                        "symptom_description_uid": symptomsBody.secondary_symptom_description_uid,
                                        "symptom_description_keywords": symptomsBody.secondary_symptom_description_keywords,
                                        // "symptom_description_localization": symptomsBody.secondary_symptom_description_localization || [],
                                        "symptom_description_localization": secondary_symptom_description_localization,
                                        "symptom_image": []
                                    };

                                    // check for already existed or not
                                    const isExists = await smtSymptomsModel.find({
                                        crop_id: { $eq: crop_id },
                                        primary_phenostage_id: { $eq: primary_phenostage_id },
                                        secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                        morphological_incidence_id: { $eq: morphological_incidence_id },
                                        parent_id: { $eq: primary_symptoms_id },
                                        symptom_name: { $eq: symptomsBody.secondary_symptom_name.toLowerCase() }
                                    });

                                    if (!isExists.length) {
                                        const secondarySymptomsData = await smtSymptomsModel.create({...secondary_symptom_obj });

                                        symptoms_id = secondarySymptomsData._id;
                                    } else {
                                        symptoms_id = isExists[0]._id;

                                        // Update secondary_symptoms
                                        const updateSecondarySymptoms = await smtSymptomsModel.updateOne({
                                            _id: symptoms_id
                                        }, {
                                            $set: {
                                                symptom_localization: secondary_symptom_localization,
                                                symptom_description_localization: secondary_symptom_description_localization
                                            }
                                        });
                                    }
                                }

                                let stress_localization = [{
                                        "code": "tg",
                                        "language": "telugu",
                                        "data": (symptomsBody.stress_localization_tg || "").trim()
                                    },
                                    {
                                        "code": "hi",
                                        "language": "hindi",
                                        "data": (symptomsBody.stress_localization_hi || "").trim()
                                    },
                                    {
                                        "code": "kn",
                                        "language": "kannada",
                                        "data": (symptomsBody.stress_localization_kn || "").trim()
                                    }
                                ];

                                const stress_obj = {
                                    "crop_id": crop_id,
                                    "primary_phenostage_id": primary_phenostage_id,
                                    "secondary_phenostage_id": secondary_phenostage_id,
                                    "morphological_incidence_id": morphological_incidence_id,
                                    "symptom_id": symptoms_id,
                                    "stress_name": symptomsBody.stress_name.toLowerCase(),
                                    "stress_uid": symptomsBody.stress_uid,
                                    "stress_keywords": symptomsBody.stress_keywords,
                                    // "stress_localization": symptomsBody.stress_localization || [],
                                    "stress_localization": stress_localization,
                                    "stress_image": []
                                };

                                // check for already existed or not
                                const isExistsStress = await smtStressModel.find({
                                    crop_id: { $eq: crop_id },
                                    primary_phenostage_id: { $eq: primary_phenostage_id },
                                    secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                    morphological_incidence_id: { $eq: morphological_incidence_id },
                                    symptom_id: { $eq: symptoms_id },
                                    stress_name: { $eq: symptomsBody.stress_name.toLowerCase() }
                                });

                                if (!isExistsStress.length) {
                                    const stressData = await smtStressModel.create({...stress_obj });

                                    const stress_id = stressData._id;

                                    // const arr1 = [];

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                    // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                    "code": "tg",
                                                    "language": "telugu",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                                },
                                                {
                                                    "code": "hi",
                                                    "language": "hindi",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                                }
                                            ];

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                            "code": "tg",
                                                            "language": "telugu",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                        },
                                                        {
                                                            "code": "hi",
                                                            "language": "hindi",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                        }
                                                    ];

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('2] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('2] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }
                                    // console.log('remedial_measure_obj count : ', arr1.length);

                                } else {

                                    const stress_id = isExistsStress[0]._id;

                                    // Update stress
                                    const updateStress = await smtStressModel.updateOne({
                                        _id: stress_id
                                    }, {
                                        $set: {
                                            stress_localization
                                        }
                                    });

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                    // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                    "code": "tg",
                                                    "language": "telugu",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                                },
                                                {
                                                    "code": "hi",
                                                    "language": "hindi",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                                }
                                            ];

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                            "code": "tg",
                                                            "language": "telugu",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                        },
                                                        {
                                                            "code": "hi",
                                                            "language": "hindi",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                        }
                                                    ];

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                secondary_phenostage_id: { $eq: secondary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('2] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('2] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }

                                }
                            }
                        } else {
                            const isExists = await smtSymptomsModel.find({
                                crop_id: { $eq: crop_id },
                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                symptom_name: { $eq: symptomsBody.symptom_name.toLowerCase() }
                            });

                            if (!isExists.length) {
                                const primarySymptomsData = await smtSymptomsModel.create({...primary_symptoms_obj });

                                const primary_symptoms_id = primarySymptomsData._id;
                                let symptoms_id = primary_symptoms_id;

                                if (symptomsBody.secondary_symptom_name) {

                                    let secondary_symptom_localization = [{
                                            "code": "tg",
                                            "language": "telugu",
                                            "data": (symptomsBody.secondary_symptom_localization_tg || "").trim()
                                        },
                                        {
                                            "code": "hi",
                                            "language": "hindi",
                                            "data": (symptomsBody.secondary_symptom_localization_hi || "").trim()
                                        },
                                        {
                                            "code": "kn",
                                            "language": "kannada",
                                            "data": (symptomsBody.secondary_symptom_localization_kn || "").trim()
                                        }
                                    ];

                                    let secondary_symptom_description_localization = [{
                                            "code": "tg",
                                            "language": "telugu",
                                            "data": (symptomsBody.secondary_symptom_description_localization_tg || "").trim()
                                        },
                                        {
                                            "code": "hi",
                                            "language": "hindi",
                                            "data": (symptomsBody.secondary_symptom_description_localization_hi || "").trim()
                                        },
                                        {
                                            "code": "kn",
                                            "language": "kannada",
                                            "data": (symptomsBody.secondary_symptom_description_localization_kn || "").trim()
                                        }
                                    ];

                                    const secondary_symptom_obj = {
                                        "crop_id": crop_id,
                                        "primary_phenostage_id": primary_phenostage_id,
                                        "secondary_phenostage_id": secondary_phenostage_id,
                                        "morphological_incidence_id": morphological_incidence_id,
                                        "parent_id": primary_symptoms_id,
                                        "symptom_name": symptomsBody.secondary_symptom_name.toLowerCase(),
                                        "symptom_uid": symptomsBody.secondary_symptom_uid,
                                        "symptom_keywords": symptomsBody.secondary_symptom_keywords,
                                        // "symptom_localization": symptomsBody.secondary_symptom_localization || [],
                                        "symptom_localization": secondary_symptom_localization,
                                        "symptom_description": symptomsBody.secondary_symptom_description,
                                        "symptom_description_uid": symptomsBody.secondary_symptom_description_uid,
                                        "symptom_description_keywords": symptomsBody.secondary_symptom_description_keywords,
                                        // "symptom_description_localization": symptomsBody.secondary_symptom_description_localization || [],
                                        "symptom_description_localization": secondary_symptom_description_localization,
                                        "symptom_image": []
                                    };

                                    // check for already existed or not
                                    const isExists = await smtSymptomsModel.find({
                                        crop_id: { $eq: crop_id },
                                        primary_phenostage_id: { $eq: primary_phenostage_id },
                                        morphological_incidence_id: { $eq: morphological_incidence_id },
                                        parent_id: { $eq: primary_symptoms_id },
                                        symptom_name: { $eq: symptomsBody.secondary_symptom_name.toLowerCase() }
                                    });

                                    if (!isExists.length) {
                                        const secondarySymptomsData = await smtSymptomsModel.create({...secondary_symptom_obj });

                                        symptoms_id = secondarySymptomsData._id;
                                    } else {
                                        symptoms_id = isExists[0]._id;

                                        // Update secondary_symptoms
                                        const updateSecondarySymptoms = await smtSymptomsModel.updateOne({
                                            _id: symptoms_id
                                        }, {
                                            $set: {
                                                symptom_localization: secondary_symptom_localization,
                                                symptom_description_localization: secondary_symptom_description_localization
                                            }
                                        });
                                    }
                                }

                                let stress_localization = [{
                                        "code": "tg",
                                        "language": "telugu",
                                        "data": (symptomsBody.stress_localization_tg || "").trim()
                                    },
                                    {
                                        "code": "hi",
                                        "language": "hindi",
                                        "data": (symptomsBody.stress_localization_hi || "").trim()
                                    },
                                    {
                                        "code": "kn",
                                        "language": "kannada",
                                        "data": (symptomsBody.stress_localization_kn || "").trim()
                                    }
                                ];

                                const stress_obj = {
                                    "crop_id": crop_id,
                                    "primary_phenostage_id": primary_phenostage_id,
                                    "secondary_phenostage_id": secondary_phenostage_id,
                                    "morphological_incidence_id": morphological_incidence_id,
                                    "symptom_id": symptoms_id,
                                    "stress_name": symptomsBody.stress_name.toLowerCase(),
                                    "stress_uid": symptomsBody.stress_uid,
                                    "stress_keywords": symptomsBody.stress_keywords,
                                    // "stress_localization": symptomsBody.stress_localization || [],
                                    "stress_localization": stress_localization,
                                    "stress_image": []
                                };

                                // check for already existed or not
                                const isExistsStress = await smtStressModel.find({
                                    crop_id: { $eq: crop_id },
                                    primary_phenostage_id: { $eq: primary_phenostage_id },
                                    morphological_incidence_id: { $eq: morphological_incidence_id },
                                    symptom_id: { $eq: symptoms_id },
                                    stress_name: { $eq: symptomsBody.stress_name.toLowerCase() }
                                });

                                if (!isExistsStress.length) {
                                    const stressData = await smtStressModel.create({...stress_obj });

                                    const stress_id = stressData._id;

                                    // const arr1 = [];

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                    // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                    "code": "tg",
                                                    "language": "telugu",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                                },
                                                {
                                                    "code": "hi",
                                                    "language": "hindi",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                                }
                                            ];

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                            "code": "tg",
                                                            "language": "telugu",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                        },
                                                        {
                                                            "code": "hi",
                                                            "language": "hindi",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                        }
                                                    ];

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('3] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('3] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }
                                    // console.log('remedial_measure_obj count : ', arr1.length);

                                } else {

                                    const stress_id = isExistsStress[0]._id;

                                    // Update stress
                                    const updateStress = await smtStressModel.updateOne({
                                        _id: stress_id
                                    }, {
                                        $set: {
                                            stress_localization
                                        }
                                    });

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                    // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                    "code": "tg",
                                                    "language": "telugu",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                                },
                                                {
                                                    "code": "hi",
                                                    "language": "hindi",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                                }
                                            ];

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                            "code": "tg",
                                                            "language": "telugu",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                        },
                                                        {
                                                            "code": "hi",
                                                            "language": "hindi",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                        }
                                                    ];

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('3] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('3] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }

                                }
                            } else {
                                const primary_symptoms_id = isExists[0]._id;

                                // Update primary_symptoms
                                const updatePrimarySymptoms = await smtSymptomsModel.updateOne({
                                    _id: primary_symptoms_id
                                }, {
                                    $set: {
                                        symptom_localization,
                                        symptom_description_localization
                                    }
                                });

                                let symptoms_id = primary_symptoms_id;

                                if (symptomsBody.secondary_symptom_name) {

                                    let secondary_symptom_localization = [{
                                            "code": "tg",
                                            "language": "telugu",
                                            "data": (symptomsBody.secondary_symptom_localization_tg || "").trim()
                                        },
                                        {
                                            "code": "hi",
                                            "language": "hindi",
                                            "data": (symptomsBody.secondary_symptom_localization_hi || "").trim()
                                        },
                                        {
                                            "code": "kn",
                                            "language": "kannada",
                                            "data": (symptomsBody.secondary_symptom_localization_kn || "").trim()
                                        }
                                    ];

                                    let secondary_symptom_description_localization = [{
                                            "code": "tg",
                                            "language": "telugu",
                                            "data": (symptomsBody.secondary_symptom_description_localization_tg || "").trim()
                                        },
                                        {
                                            "code": "hi",
                                            "language": "hindi",
                                            "data": (symptomsBody.secondary_symptom_description_localization_hi || "").trim()
                                        },
                                        {
                                            "code": "kn",
                                            "language": "kannada",
                                            "data": (symptomsBody.secondary_symptom_description_localization_kn || "").trim()
                                        }
                                    ];

                                    const secondary_symptom_obj = {
                                        "crop_id": crop_id,
                                        "primary_phenostage_id": primary_phenostage_id,
                                        "secondary_phenostage_id": secondary_phenostage_id,
                                        "morphological_incidence_id": morphological_incidence_id,
                                        "parent_id": primary_symptoms_id,
                                        "symptom_name": symptomsBody.secondary_symptom_name.toLowerCase(),
                                        "symptom_uid": symptomsBody.secondary_symptom_uid,
                                        "symptom_keywords": symptomsBody.secondary_symptom_keywords,
                                        // "symptom_localization": symptomsBody.secondary_symptom_localization || [],
                                        "symptom_localization": secondary_symptom_localization,
                                        "symptom_description": symptomsBody.secondary_symptom_description,
                                        "symptom_description_uid": symptomsBody.secondary_symptom_description_uid,
                                        "symptom_description_keywords": symptomsBody.secondary_symptom_description_keywords,
                                        // "symptom_description_localization": symptomsBody.secondary_symptom_description_localization || [],
                                        "symptom_description_localization": secondary_symptom_description_localization,
                                        "symptom_image": []
                                    };

                                    // check for already existed or not
                                    const isExists = await smtSymptomsModel.find({
                                        crop_id: { $eq: crop_id },
                                        primary_phenostage_id: { $eq: primary_phenostage_id },
                                        morphological_incidence_id: { $eq: morphological_incidence_id },
                                        parent_id: { $eq: primary_symptoms_id },
                                        symptom_name: { $eq: symptomsBody.secondary_symptom_name.toLowerCase() }
                                    });

                                    if (!isExists.length) {
                                        const secondarySymptomsData = await smtSymptomsModel.create({...secondary_symptom_obj });

                                        symptoms_id = secondarySymptomsData._id;
                                    } else {
                                        symptoms_id = isExists[0]._id;

                                        // Update secondary_symptoms
                                        const updateSecondarySymptoms = await smtSymptomsModel.updateOne({
                                            _id: symptoms_id
                                        }, {
                                            $set: {
                                                symptom_localization: secondary_symptom_localization,
                                                symptom_description_localization: secondary_symptom_description_localization
                                            }
                                        });
                                    }
                                }

                                let stress_localization = [{
                                        "code": "tg",
                                        "language": "telugu",
                                        "data": (symptomsBody.stress_localization_tg || "").trim()
                                    },
                                    {
                                        "code": "hi",
                                        "language": "hindi",
                                        "data": (symptomsBody.stress_localization_hi || "").trim()
                                    },
                                    {
                                        "code": "kn",
                                        "language": "kannada",
                                        "data": (symptomsBody.stress_localization_kn || "").trim()
                                    }
                                ];

                                const stress_obj = {
                                    "crop_id": crop_id,
                                    "primary_phenostage_id": primary_phenostage_id,
                                    "secondary_phenostage_id": secondary_phenostage_id,
                                    "morphological_incidence_id": morphological_incidence_id,
                                    "symptom_id": symptoms_id,
                                    "stress_name": symptomsBody.stress_name.toLowerCase(),
                                    "stress_uid": symptomsBody.stress_uid,
                                    "stress_keywords": symptomsBody.stress_keywords,
                                    // "stress_localization": symptomsBody.stress_localization || [],
                                    "stress_localization": stress_localization,
                                    "stress_image": []
                                };

                                // check for already existed or not
                                const isExistsStress = await smtStressModel.find({
                                    crop_id: { $eq: crop_id },
                                    primary_phenostage_id: { $eq: primary_phenostage_id },
                                    morphological_incidence_id: { $eq: morphological_incidence_id },
                                    symptom_id: { $eq: symptoms_id },
                                    stress_name: { $eq: symptomsBody.stress_name.toLowerCase() }
                                });

                                if (!isExistsStress.length) {
                                    const stressData = await smtStressModel.create({...stress_obj });

                                    const stress_id = stressData._id;

                                    // const arr1 = [];

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                    // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                    "code": "tg",
                                                    "language": "telugu",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                                },
                                                {
                                                    "code": "hi",
                                                    "language": "hindi",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                                }
                                            ];

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                            "code": "tg",
                                                            "language": "telugu",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                        },
                                                        {
                                                            "code": "hi",
                                                            "language": "hindi",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                        }
                                                    ];

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('4] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('4] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }
                                    // console.log('remedial_measure_obj count : ', arr1.length);

                                } else {

                                    const stress_id = isExistsStress[0]._id;

                                    // Update stress
                                    const updateStress = await smtStressModel.updateOne({
                                        _id: stress_id
                                    }, {
                                        $set: {
                                            stress_localization
                                        }
                                    });

                                    for (let rm_index = 1; rm_index <= 3; rm_index++) {
                                    // for (let rm_index = 1; rm_index <= 6; rm_index++) {

                                        if (symptomsBody['remedial_measure_name_' + rm_index] !== '') {

                                            let remedial_measure_localization = [{
                                                    "code": "tg",
                                                    "language": "telugu",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_tg']
                                                },
                                                {
                                                    "code": "hi",
                                                    "language": "hindi",
                                                    "data": symptomsBody['remedial_measure_localization_' + rm_index + '_hi']
                                                }
                                            ];

                                            const remedial_measure_obj = {
                                                "crop_id": crop_id,
                                                "primary_phenostage_id": primary_phenostage_id,
                                                "secondary_phenostage_id": secondary_phenostage_id,
                                                "morphological_incidence_id": morphological_incidence_id,
                                                "symptom_id": symptoms_id,
                                                "stress_id": stress_id,
                                                "remedial_measure_name": symptomsBody['remedial_measure_name_' + rm_index].toLowerCase(),
                                                "remedial_measure_uid": symptomsBody['remedial_measure_uid_' + rm_index],
                                                "remedial_measure_keywords": symptomsBody['remedial_measure_keywords_' + rm_index],
                                                // "remedial_measure_localization": symptomsBody['remedial_measure_localization_' + rm_index] || [],
                                                "remedial_measure_localization": remedial_measure_localization,
                                                "remedial_measure_image": [],
                                                "dosage_details_gm_per_liter": {
                                                    "min": symptomsBody['dosage_details_gm_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_gm_per_liter_max_' + rm_index]
                                                },
                                                "dosage_details_ml_per_liter": {
                                                    "min": symptomsBody['dosage_details_ml_per_liter_min_' + rm_index],
                                                    "max": symptomsBody['dosage_details_ml_per_liter_max_' + rm_index]
                                                },
                                                "remedial_measure_brand_details": []
                                            };

                                            let remedial_measure_brand_details_arr = [];
                                            for (let rm_brand_index = 1; rm_brand_index <= 3; rm_brand_index++) {

                                                if (symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index]) {

                                                    let brand_localization = [{
                                                            "code": "tg",
                                                            "language": "telugu",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_tg']
                                                        },
                                                        {
                                                            "code": "hi",
                                                            "language": "hindi",
                                                            "data": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index + '_hi']
                                                        }
                                                    ];

                                                    const brand_obj = {
                                                        "brand_name": symptomsBody['rm_' + rm_index + '_brand_name_' + rm_brand_index].toLowerCase(),
                                                        "brand_uid": symptomsBody['rm_' + rm_index + '_brand_uid_' + rm_brand_index],
                                                        "brand_keywords": symptomsBody['rm_' + rm_index + '_brand_keywords_' + rm_brand_index],
                                                        // "brand_localization": symptomsBody['rm_' + rm_index + '_brand_localization_' + rm_brand_index] || [],
                                                        "brand_localization": brand_localization,
                                                        "brand_image": []
                                                    };

                                                    remedial_measure_brand_details_arr.push(brand_obj);
                                                }
                                            }

                                            remedial_measure_obj.remedial_measure_brand_details = remedial_measure_brand_details_arr;

                                            // check for already existed or not
                                            const isExistsRm = await smtRemedialMeasureModel.find({
                                                crop_id: { $eq: crop_id },
                                                primary_phenostage_id: { $eq: primary_phenostage_id },
                                                morphological_incidence_id: { $eq: morphological_incidence_id },
                                                symptom_id: { $eq: symptoms_id },
                                                stress_id: { $eq: stress_id },
                                                remedial_measure_name: { $eq: symptomsBody['remedial_measure_name_' + rm_index].toLowerCase() }
                                            });

                                            if (!isExistsRm.length) {
                                                const rmData = await smtRemedialMeasureModel.create({...remedial_measure_obj });
                                            } else {
                                                rm_id = isExistsRm[0]._id;

                                                console.log('4] remedial_measure_localization : ', remedial_measure_localization);
                                                console.log('4] remedial_measure_brand_details : ', remedial_measure_brand_details_arr);
                                                console.log('========================================================================');

                                                // Update RM
                                                const updateStress = await smtRemedialMeasureModel.updateOne({
                                                    _id: rm_id
                                                }, {
                                                    $set: {
                                                        remedial_measure_localization,
                                                        remedial_measure_brand_details: remedial_measure_brand_details_arr
                                                    }
                                                });
                                            }

                                            // arr1.push(remedial_measure_obj);
                                        }
                                    }

                                }
                            }
                        }
                    }
                }
            });

        res.send({ status: 200, success: true, message: '4. Symptom Data CSV Imported' });
    } catch (error) {
        res.status(400).json({ success: false, error_message: error.errorMessage })
    }
};

const importExternalInfluencersDataCsv = async(req, res) => {
    try {

        const { crop_id } = req.body;

        let ei_main_obj = {
            "crop_id": crop_id,
            "primary_phenostage_id": "",
            "primary_phenostage_name": "",
            "external_influencers_data": {
                "season": [{
                        "season_name": "Kharif",
                        "season_pest_data": [],
                        "season_disease_data": []
                    },
                    {
                        "season_name": "Rabi",
                        "season_pest_data": [],
                        "season_disease_data": []
                    },
                    {
                        "season_name": "Zaid",
                        "season_pest_data": [],
                        "season_disease_data": []
                    }
                ],
                "duration": [{
                        "duration_name": "Long",
                        "duration_pest_data": [],
                        "duration_disease_data": []
                    },
                    {
                        "duration_name": "Rabi",
                        "duration_pest_data": [],
                        "duration_disease_data": []
                    },
                    {
                        "duration_name": "Zaid",
                        "duration_pest_data": [],
                        "duration_disease_data": []
                    }
                ]
            }
        };

        csv()
            .fromFile(req.file.path)
            .then(async(response) => {
                if (response.length) {

                    let primary_phenostage_id = '';
                    let secondary_phenostage_id = '';
                    let current_primary_phenostage_id = '';
                    let previous_primary_phenostage_id = '';
                    let main_object = {};

                    for (let i = 0; i < response.length; i++) {
                        const {...externalinfluencersBody } = response[i];
                        // console.log('=======================================================');

                        if (externalinfluencersBody.phenostage != '') {

                            // get phenostage id
                            const getPhenostageData = await smtPrimaryPhenostageModel.findOne({
                                crop_id,
                                phenostage: { $eq: externalinfluencersBody.phenostage.toLowerCase() }
                            });

                            // if(externalinfluencersBody.phenostage == 'Germination Emergence') {
                            //     console.log('111');
                            // } else {
                            //     console.log('222');
                            // }

                            // console.log('1] externalinfluencersBody.phenostage : ', externalinfluencersBody.phenostage);
                            // console.log('2] externalinfluencersBody.phenostage : ', externalinfluencersBody.phenostage.toLowerCase());
                            // // console.log('crop_id : ', crop_id);
                            // console.log('getPhenostageData : ', getPhenostageData);

                            primary_phenostage_id = getPhenostageData._id;

                            if (getPhenostageData.parent_id) {
                                // primary_phenostage_id = getPhenostageData.parent_id
                                secondary_phenostage_id = getPhenostageData._id;
                            } else {
                                secondary_phenostage_id = '';
                            }
                            // console.log('secondary_phenostage_id : ', secondary_phenostage_id);
                            // current_primary_phenostage_id = externalinfluencersBody.phenostage.toLowerCase()
                            current_primary_phenostage_id = primary_phenostage_id;
                            if (previous_primary_phenostage_id === '') {
                                previous_primary_phenostage_id = current_primary_phenostage_id;
                            }

                            ei_main_obj = {
                                "crop_id": crop_id,
                                "primary_phenostage_id": primary_phenostage_id,
                                "primary_phenostage_name": externalinfluencersBody.phenostage.toLowerCase(),
                                "external_influencers_data": {
                                    "season": [{
                                            "season_name": "Kharif",
                                            "season_pest_data": [],
                                            "season_disease_data": []
                                        },
                                        {
                                            "season_name": "Rabi",
                                            "season_pest_data": [],
                                            "season_disease_data": []
                                        },
                                        {
                                            "season_name": "Zaid",
                                            "season_pest_data": [],
                                            "season_disease_data": []
                                        }
                                    ],
                                    "duration": [{
                                            "duration_name": "long",
                                            "duration_pest_data": [],
                                            "duration_disease_data": []
                                        },
                                        {
                                            "duration_name": "medium",
                                            "duration_pest_data": [],
                                            "duration_disease_data": []
                                        },
                                        {
                                            "duration_name": "short",
                                            "duration_pest_data": [],
                                            "duration_disease_data": []
                                        }
                                    ]
                                }
                            };
                        }

                        // get symptom data from UID
                        let symptomData = [];

                        if (secondary_phenostage_id) {
                            symptomData = await smtSymptomsModel.find({
                                symptom_uid: { $eq: externalinfluencersBody.symptom_uid },
                                secondary_phenostage_id: { $eq: secondary_phenostage_id }
                            });
                        } else {
                            symptomData = await smtSymptomsModel.find({
                                symptom_uid: { $eq: externalinfluencersBody.symptom_uid },
                                primary_phenostage_id: { $eq: primary_phenostage_id }
                            });
                        }

                        let symptom_id = '';
                        let symptom_name = '';

                        if (symptomData.length) {
                            symptom_id = symptomData[0]._id;
                            symptom_name = symptomData[0].symptom_name;
                        } else {
                            symptomData = await smtSymptomsModel.find({
                                symptom_uid: { $eq: externalinfluencersBody.symptom_uid }
                            });

                            if (symptomData.length) {
                                symptom_name = symptomData[0].symptom_name;
                            }
                        }

                        ei_main_obj = await getMainObject(externalinfluencersBody.type.toLowerCase(), ei_main_obj, 'season', 0, symptom_id, symptom_name, externalinfluencersBody.kharif_influencer_impact, externalinfluencersBody.kharif_occurrence_possibility);

                        ei_main_obj = await getMainObject(externalinfluencersBody.type.toLowerCase(), ei_main_obj, 'season', 1, symptom_id, symptom_name, externalinfluencersBody.rabi_influencer_impact, externalinfluencersBody.rabi_occurrence_possibility);

                        ei_main_obj = await getMainObject(externalinfluencersBody.type.toLowerCase(), ei_main_obj, 'season', 2, symptom_id, symptom_name, externalinfluencersBody.zaid_influencer_impact, externalinfluencersBody.zaid_occurrence_possibility);

                        ei_main_obj = await getMainObject(externalinfluencersBody.type.toLowerCase(), ei_main_obj, 'duration', 0, symptom_id, symptom_name, externalinfluencersBody.long_influencer_impact, externalinfluencersBody.long_occurrence_possibility);

                        ei_main_obj = await getMainObject(externalinfluencersBody.type.toLowerCase(), ei_main_obj, 'duration', 1, symptom_id, symptom_name, externalinfluencersBody.medium_influencer_impact, externalinfluencersBody.medium_occurrence_possibility);

                        ei_main_obj = await getMainObject(externalinfluencersBody.type.toLowerCase(), ei_main_obj, 'duration', 2, symptom_id, symptom_name, externalinfluencersBody.short_influencer_impact, externalinfluencersBody.short_occurrence_possibility);

                        if (current_primary_phenostage_id === previous_primary_phenostage_id) {
                            // console.log('1] current_name : ', current_primary_phenostage_id, 'prev_name : ', previous_primary_phenostage_id);
                            main_object = ei_main_obj;
                        } else {

                            // console.log('main_object : ', main_object.external_influencers_data);

                            // check is exists
                            const chkIsExists = await smtExternalInfluencersModel.find({
                                crop_id: { $eq: crop_id },
                                primary_phenostage_id: { $eq: previous_primary_phenostage_id }
                            });

                            if (!chkIsExists.length) {
                                const eiData = await smtExternalInfluencersModel.create({...main_object });
                            }

                            previous_primary_phenostage_id = current_primary_phenostage_id;
                            // console.log('=================================================================');
                            // console.log('2] current_name : ', current_primary_phenostage_id, 'prev_name : ', previous_primary_phenostage_id);
                            // console.log('=================================================================');
                        }
                    }
                    if (current_primary_phenostage_id === previous_primary_phenostage_id) {
                        // console.log('main_object : ', main_object.external_influencers_data);
                        // console.log('3] current_name : ', current_primary_phenostage_id, 'prev_name : ', previous_primary_phenostage_id);
                        // check is exists
                        const chkIsExists = await smtExternalInfluencersModel.find({
                            crop_id: { $eq: crop_id },
                            primary_phenostage_id: { $eq: previous_primary_phenostage_id }
                        });

                        if (!chkIsExists.length) {
                            const eiData = await smtExternalInfluencersModel.create({...main_object });
                        }
                    }
                }
            });

        res.send({ status: 200, success: true, message: '5. External Influencers Data CSV Imported' });

        res.end();
    } catch (error) {
        res.status(400).json({ success: false, error_message: error.errorMessage })
    }
};

const importExternalInfluencersDataCsvWeb = async (req, res) => {
    try {

        const { crop_id } = req.body;
        const rawAczId = req.body.acz_id;
        const parsedAczId = (rawAczId !== undefined && rawAczId !== null && rawAczId !== '' && rawAczId !== 'null' && rawAczId !== 'undefined' && !Number.isNaN(Number(rawAczId)) && Number(rawAczId) >= 0)
            ? Number(rawAczId)
            : null;
        let validationErrors = [];
        const objectsToInsert = [];

        let ei_main_obj = {
            "crop_id": crop_id,
            "primary_phenostage_id": "",
            "primary_phenostage_name": "",
            "external_influencers_data": {
                "season": [{
                    "season_name": "Kharif",
                    "season_pest_data": [],
                    "season_disease_data": []
                },
                {
                    "season_name": "Rabi",
                    "season_pest_data": [],
                    "season_disease_data": []
                },
                {
                    "season_name": "Zaid",
                    "season_pest_data": [],
                    "season_disease_data": []
                }
                ],
                "duration": [{
                    "duration_name": "Long",
                    "duration_pest_data": [],
                    "duration_disease_data": []
                },
                {
                    "duration_name": "Rabi",
                    "duration_pest_data": [],
                    "duration_disease_data": []
                },
                {
                    "duration_name": "Zaid",
                    "duration_pest_data": [],
                    "duration_disease_data": []
                }
                ]
            }
        };

        return csv()
            .fromFile(req.file.path)
            .then(async (response) => {
                if (!response || !response.length) {
                    return res.send({ status: 200, success: true, message: '5. External Influencers Data CSV Imported' });
                }

                let primary_phenostage_id = '';
                let secondary_phenostage_id = '';
                let currentPhenostageId = '';
                ei_main_obj = null;

                // Pre-fetch phenostages & symptoms for this crop once (eliminates N+1 queries inside row loop)
                const eiPhenoFilter = { crop_id, is_deleted: { $ne: true } };
                const eiSymFilter = { crop_id, is_deleted: { $ne: true } };
                if (parsedAczId !== null) {
                    eiPhenoFilter.$or = [{ acz_id: parsedAczId }, { acz_id: null }, { acz_id: { $exists: false } }];
                    eiSymFilter.$or = [{ acz_id: parsedAczId }, { acz_id: null }, { acz_id: { $exists: false } }];
                }
                const [eiCropPhenos, eiCropSymptoms] = await Promise.all([
                    smtPrimaryPhenostageModel.find(eiPhenoFilter).lean(),
                    smtSymptomsModel.find(eiSymFilter).select('_id symptom_uid symptom_name primary_phenostage_id secondary_phenostage_id acz_id').lean(),
                ]);

                const eiPhenoByLowerName = new Map();
                for (const p of eiCropPhenos) {
                    const k = (p.phenostage || '').trim().toLowerCase();
                    if (!k) continue;
                    if (!eiPhenoByLowerName.has(k)) eiPhenoByLowerName.set(k, p);
                    else if (parsedAczId !== null && Number(p.acz_id) === parsedAczId && Number(eiPhenoByLowerName.get(k).acz_id) !== parsedAczId) {
                        eiPhenoByLowerName.set(k, p);
                    }
                }

                const eiSymByUid = new Map();
                for (const s of eiCropSymptoms) {
                    const uid = (s.symptom_uid || '').trim();
                    if (!uid) continue;
                    if (!eiSymByUid.has(uid)) eiSymByUid.set(uid, []);
                    eiSymByUid.get(uid).push(s);
                }

                for (let i = 0; i < response.length; i++) {
                    const { ...externalinfluencersBody } = response[i];

                    if (externalinfluencersBody.phenostage && externalinfluencersBody.phenostage.trim() != '') {
                        const phenoStr = externalinfluencersBody.phenostage.trim();
                        const getPhenostageData = eiPhenoByLowerName.get(phenoStr.toLowerCase()) || null;

                        if (!getPhenostageData) {
                            validationErrors.push(
                                `Phenostage not found: ${externalinfluencersBody.phenostage} at row ${i + 2}`
                            );
                            // Do not process this row's symptom under a missing phenostage
                            primary_phenostage_id = '';
                            secondary_phenostage_id = '';
                            currentPhenostageId = '';
                            ei_main_obj = null;
                            continue;
                        }

                        primary_phenostage_id = getPhenostageData._id;

                        if (getPhenostageData.parent_id) {
                            secondary_phenostage_id = getPhenostageData._id;
                        } else {
                            secondary_phenostage_id = '';
                        }

                        // group by phenostage: only one document per phenostage
                        if (currentPhenostageId !== primary_phenostage_id) {
                            // save previous object
                            if (ei_main_obj) {
                                objectsToInsert.push({ ...ei_main_obj });
                            }

                            const rowAczId = parsedAczId !== null
                                ? parsedAczId
                                : (getPhenostageData.acz_id !== undefined && getPhenostageData.acz_id !== null ? Number(getPhenostageData.acz_id) : null);

                            // create new object
                            ei_main_obj = {
                                crop_id: crop_id,
                                acz_id: rowAczId,
                                primary_phenostage_id: primary_phenostage_id,
                                primary_phenostage_name: externalinfluencersBody.phenostage,
                                secondary_phenostage_id: secondary_phenostage_id || null,
                                secondary_phenostage_name: null,
                                external_influencers_data: {
                                    season: [
                                        {
                                            season_name: "Kharif",
                                            season_pest_data: [],
                                            season_disease_data: []
                                        },
                                        {
                                            season_name: "Rabi",
                                            season_pest_data: [],
                                            season_disease_data: []
                                        },
                                        {
                                            season_name: "Zaid",
                                            season_pest_data: [],
                                            season_disease_data: []
                                        }
                                    ],
                                    duration: [
                                        {
                                            duration_name: "long",
                                            duration_pest_data: [],
                                            duration_disease_data: []
                                        },
                                        {
                                            duration_name: "medium",
                                            duration_pest_data: [],
                                            duration_disease_data: []
                                        },
                                        {
                                            duration_name: "short",
                                            duration_pest_data: [],
                                            duration_disease_data: []
                                        }
                                    ]
                                }
                            };

                            currentPhenostageId = primary_phenostage_id;
                        }
                    }

                    // Rows with empty phenostage inherit the previous phenostage group.
                    // If no valid phenostage group is active, skip instead of crashing.
                    if (!ei_main_obj || !primary_phenostage_id) {
                        if (!externalinfluencersBody.phenostage || !String(externalinfluencersBody.phenostage).trim()) {
                            validationErrors.push(
                                `No active phenostage for row ${i + 2} (symptom_uid: ${externalinfluencersBody.symptom_uid || 'N/A'}). Import phenophases first or fix the phenostage name on a previous row.`
                            );
                        }
                        continue;
                    }

                    // get symptom data from UID (in-memory lookup)
                    const symUid = (externalinfluencersBody.symptom_uid || '').trim();
                    const symCandidates = eiSymByUid.get(symUid) || [];
                    let matchedSym = null;
                    if (secondary_phenostage_id) {
                        matchedSym = symCandidates.find(s => String(s.secondary_phenostage_id || '') === String(secondary_phenostage_id));
                    } else if (primary_phenostage_id) {
                        matchedSym = symCandidates.find(s => String(s.primary_phenostage_id || '') === String(primary_phenostage_id));
                    }
                    if (!matchedSym && symCandidates.length) {
                        matchedSym = symCandidates[0];
                    }

                    let symptom_id = '';
                    let symptom_name = '';

                    if (matchedSym) {
                        symptom_id = matchedSym._id;
                        symptom_name = matchedSym.symptom_name;
                    } else {
                        validationErrors.push(
                            `Symptom UID not found: ${externalinfluencersBody.symptom_uid} at row ${i + 2}`
                        );
                        continue;
                    }

                    const eiType = String(externalinfluencersBody.type || '').trim().toLowerCase();
                    ei_main_obj = await getMainObject(eiType, ei_main_obj, 'season', 0, symptom_id, symptom_name, externalinfluencersBody.kharif_influencer_impact, externalinfluencersBody.kharif_occurrence_possibility);
                    ei_main_obj = await getMainObject(eiType, ei_main_obj, 'season', 1, symptom_id, symptom_name, externalinfluencersBody.rabi_influencer_impact, externalinfluencersBody.rabi_occurrence_possibility);
                    ei_main_obj = await getMainObject(eiType, ei_main_obj, 'season', 2, symptom_id, symptom_name, externalinfluencersBody.zaid_influencer_impact, externalinfluencersBody.zaid_occurrence_possibility);
                    ei_main_obj = await getMainObject(eiType, ei_main_obj, 'duration', 0, symptom_id, symptom_name, externalinfluencersBody.long_influencer_impact, externalinfluencersBody.long_occurrence_possibility);
                    ei_main_obj = await getMainObject(eiType, ei_main_obj, 'duration', 1, symptom_id, symptom_name, externalinfluencersBody.medium_influencer_impact, externalinfluencersBody.medium_occurrence_possibility);
                    ei_main_obj = await getMainObject(eiType, ei_main_obj, 'duration', 2, symptom_id, symptom_name, externalinfluencersBody.short_influencer_impact, externalinfluencersBody.short_occurrence_possibility);
                }
                if (ei_main_obj) {
                    objectsToInsert.push({ ...ei_main_obj });
                }

                if (validationErrors.length > 0) {
                    return res.status(400).json({
                        success: false,
                        message: 'Bulk upload validation errors',
                        errors: validationErrors,
                        validation_errors: validationErrors
                    });
                }

                // DELETE OLD EXTERNAL INFLUENCERS DATA FOR THIS CROP + ACZ (only after validation passes)
                const deleteFilter = parsedAczId !== null
                    ? { crop_id: crop_id, acz_id: parsedAczId }
                    : { crop_id: crop_id, $or: [{ acz_id: null }, { acz_id: 0 }, { acz_id: { $exists: false } }] };
                await smtExternalInfluencersModel.deleteMany(deleteFilter);

                if (objectsToInsert.length) {
                    await smtExternalInfluencersModel.insertMany(objectsToInsert, { ordered: false });
                }

                return res.send({ status: 200, success: true, message: '5. External Influencers Data CSV Imported' });
            })
            .catch((err) => {
                console.error('EI CSV ERROR:', err);

                return res.status(500).json({
                    success: false,
                    message: 'CSV processing failed',
                    error: err.message
                });
            });
    } catch (error) {
        res.status(400).json({ success: false, error_message: error.errorMessage })
    }
};

const getMainObject = async(type, main_object, influencers, index, symptom_id, symptom_name, influencer_impact, occurrence_possibility) => {

    if (influencer_impact == 'Y' || influencer_impact == 'y') {
        influencer_impact = 1;
    } else if (influencer_impact == 'N' || influencer_impact == 'n') {
        influencer_impact = 0;
    } else if (influencer_impact == 'NA' || influencer_impact == 'na') {
        influencer_impact = 2;
    } else {
        influencer_impact = "influencer_impact";
    }

    if (occurrence_possibility == 'L' || occurrence_possibility == 'l') {
        occurrence_possibility = 1;
    } else if (occurrence_possibility == 'M' || occurrence_possibility == 'm') {
        occurrence_possibility = 2;
    } else if (occurrence_possibility == 'H' || occurrence_possibility == 'h') {
        occurrence_possibility = 3;
    } else if (occurrence_possibility == 'NA' || occurrence_possibility == 'na') {
        occurrence_possibility = 0;
    } else {
        occurrence_possibility = "occurrence_possibility";
    }

    const single_obj = {
        "primary_symptom_id": symptom_id.toString(),
        "primary_symptom_name": symptom_name,
        "influencer_impact": influencer_impact,
        "occurrence_possibility": occurrence_possibility
    };

    if (symptom_name != '' && influencer_impact != 'influencer_impact') {
        if (type === 'pest') {

            // console.log('Type : ', type, 'influencers : ', influencers, 'index : ', index, 'single_obj : ', single_obj);
            // console.log('=============================================================');
            // console.log('influencer_impact : ', influencer_impact, 'occurrence_possibility : ', occurrence_possibility);

            if (influencers === 'season') {
                main_object.external_influencers_data.season[index].season_pest_data.push(single_obj);
            } else {
                main_object.external_influencers_data.duration[index].duration_pest_data.push(single_obj);
            }
        } else {
            if (influencers === 'season') {
                main_object.external_influencers_data.season[index].season_disease_data.push(single_obj);
            } else {
                main_object.external_influencers_data.duration[index].duration_disease_data.push(single_obj);
            }
        }
    }


    return main_object;
}

const getInitial = (str, num) => {
    const firstThree = str.slice(0, num); 
    const formatted = firstThree.charAt(0).toUpperCase() + firstThree.slice(1).toLowerCase();
    return formatted;
};

const getHeadingUid = (prefix, category_name, heading, level, stress_uid, rm_index) => {

    let category_init = getInitial(category_name, 2);
    let heading_init = getInitial(heading, 3);

    let result = `${prefix}_${category_init}_${heading_init}_${level}_${stress_uid}_${rm_index}`;
    result = result.replace(/\./g, "");
    return result;
};

const importPreventiveAndCurativeNonChemicalDataCsv = async(req, res) => {
    try {
        const { crop_id } = req.body;
        const rm_array = [];

        console.log('crop_id : ', crop_id);

        csv()
            .fromFile(req.file.path)
            .then(async(response) => {
                if (response.length) {

                    console.log('=====================================================');
                    
                    let primary_phenostage_id = '';
                    
                    // Preventive and Curative Category and Sub Category ids
                    const get_preventive_category_id = await smtCategoryModel.findOne({ 
                        name: { $eq: 'preventive' } 
                    });

                    console.log('1] preventive category id : ', get_preventive_category_id);
                    

                    const get_preventive_subcategory_id = await smtCategoryModel.findOne({ 
                        name: { $eq: 'non-chemical' },
                        parent_id: { $eq: get_preventive_category_id._id }
                    });

                    console.log('2] preventive subcategory id : ', get_preventive_subcategory_id);

                    const get_curative_category_id = await smtCategoryModel.findOne({ 
                        name: { $eq: 'curative' } 
                    });

                    console.log('3] curative category id : ', get_curative_category_id);

                    const get_curative_subcategory_id = await smtCategoryModel.findOne({ 
                        name: { $eq: 'non-chemical' },
                        parent_id: { $eq: get_curative_category_id._id }
                    });

                    console.log('4] curative subcategory id : ', get_curative_subcategory_id);

                    for (let index = 0; index < response.length; index++) {
                        
                        const { phenostage, stress_name } = response[index];

                        console.log('5] phenostage : ', phenostage);
                        console.log('6] stress_name : ', stress_name);

                        if (phenostage !== '') {
                            // get primary phenostage id
                            const getPrimaryPhenostageData = await smtPrimaryPhenostageModel.find({ 
                                crop_id: { $eq: crop_id }, 
                                phenostage: { $eq: phenostage.toLowerCase() } 
                            });

                            console.log('7] primary phenostage id : ', getPrimaryPhenostageData);

                            if(getPrimaryPhenostageData.length) {
                                primary_phenostage_id = getPrimaryPhenostageData[0]._id;
                            } else {
                                primary_phenostage_id = '';
                            }    

                            console.log('8] primary phenostage id : ', primary_phenostage_id);
                        }

                        if(primary_phenostage_id !== '') {
                            
                            // get the stress data
                            const getStressData = await smtStressModel.find({ 
                                crop_id: { $eq: crop_id }, 
                                primary_phenostage_id: { $eq: primary_phenostage_id }, 
                                stress_name: { $eq: stress_name.toLowerCase() }, 
                            });

                            console.log('9] getStressData : ', getStressData);
                            
                            if(getStressData.length) {
                                // process the stress data
                                const secondary_phenostage_id = getStressData[0].secondary_phenostage_id;
                                const morphological_incidence_id = getStressData[0].morphological_incidence_id;
                                const symptom_id = getStressData[0].symptom_id;
                                const stress_id = getStressData[0]._id;
                                const stress_uid = getStressData[0].stress_uid;

                                for (let pc_index = 0; pc_index < 2; pc_index++) {
                                    
                                    let category_name = 'preventive';
                                    let category_id = get_preventive_category_id._id;
                                    let subcategory_id = get_preventive_subcategory_id._id;

                                    if(pc_index === 1) {
                                        category_name = 'curative';
                                        category_id = get_curative_category_id._id;
                                        subcategory_id = get_curative_subcategory_id._id;
                                    }

                                    for (let rm_index = 1; rm_index < 11; rm_index++) {

                                        let prefix_name = category_name + '_' + rm_index;

                                        console.log('10] prefix_name : ', prefix_name);

                                        if(response[index][prefix_name+'_heading'] !== '') {

                                            // check if already exists 
                                            const chkIsExists = await smtRemedialMeasureModel.findOne({
                                                crop_id,
                                                primary_phenostage_id,
                                                secondary_phenostage_id,
                                                morphological_incidence_id,
                                                symptom_id,
                                                stress_id,
                                                category_id,
                                                subcategory_id,
                                                remedial_measure_heading: response[index][prefix_name + '_heading'],
                                                remedial_measure_name: response[index][prefix_name + '_description']
                                            });

                                            console.log('11] chkIsExists : ', chkIsExists);

                                            if(!chkIsExists) {

                                                let heading_uid = response[index][prefix_name+'_uid']; // getHeadingUid('MP', category_name, response[index][prefix_name+'_heading'], 'H', stress_uid, rm_index);
                                                let description_uid = response[index][prefix_name+'_uid']; // getHeadingUid('MP', category_name, response[index][prefix_name+'_heading'], 'D', stress_uid, rm_index);
                                                let heading_localization = [{
                                                        "code": "tg",
                                                        "language": "telugu",
                                                        "data": response[index][prefix_name + 'heading_localization_tg'] || ''
                                                    },
                                                    {
                                                        "code": "hi",
                                                        "language": "hindi",
                                                        "data": response[index][prefix_name + 'heading_localization_hi'] || ''
                                                    },
                                                    {
                                                        "code": "kn",
                                                        "language": "kannada",
                                                        "data": response[index][prefix_name + 'heading_localization_kn'] || ''
                                                    }
                                                ];
                                                let description_localization = [{
                                                        "code": "tg",
                                                        "language": "telugu",
                                                        "data": response[index][prefix_name + 'description_localization_tg'] || ''
                                                    },
                                                    {
                                                        "code": "hi",
                                                        "language": "hindi",
                                                        "data": response[index][prefix_name + 'description_localization_hi'] || ''
                                                    },
                                                    {
                                                        "code": "kn",
                                                        "language": "kannada",
                                                        "data": response[index][prefix_name + 'description_localization_kn'] || ''
                                                    }
                                                ];
                                                let dosage_details_gm_per_liter = {
                                                    "min":"",
                                                    "max":""
                                                };
                                                let dosage_details_ml_per_liter = {
                                                    "min":"",
                                                    "max":""
                                                };
    
                                                const rm_object = {
                                                    crop_id,
                                                    primary_phenostage_id,
                                                    secondary_phenostage_id,
                                                    morphological_incidence_id,
                                                    symptom_id,
                                                    stress_id,
                                                    remedial_measure_name: response[index][prefix_name + '_description'],
                                                    remedial_measure_uid: description_uid,
                                                    remedial_measure_keywords: '',
                                                    remedial_measure_localization: description_localization,
                                                    remedial_measure_image: [],
                                                    dosage_details_gm_per_liter: dosage_details_gm_per_liter,
                                                    dosage_details_ml_per_liter: dosage_details_ml_per_liter,
                                                    remedial_measure_brand_details: [],
                                                    remedial_measure_heading: response[index][prefix_name+'_heading'],
                                                    remedial_measure_heading_uid: heading_uid,
                                                    remedial_measure_heading_localization: heading_localization,
                                                    category_id,
                                                    subcategory_id,
                                                };

                                                console.log('12] rm_object : ', rm_object);
            
                                                const rmData = await smtRemedialMeasureModel.create({...rm_object });

                                                // rm_array.push(rm_object);
                                            }
                                        }
                                    }                                     
                                }

                                console.log('rm_array : ', rm_array);  
                                console.log('==========================================');                                                              
                            }
                        }
                    }
                }
        });

        res.send({ status: 200, success: true, message: '6. Preventive and Curative Non-Chemical Data CSV Imported', rm_array });
    } catch (error) {
        res.status(400).json({ success: false, error_message: error.errorMessage })
    }
};

const NON_CHEMICAL_MEASURE_KEY_REGEX = /^(preventive|curative)_(?:[1-9]|10)_(heading|description)(?:_(?:localization(?:_(?:tg|hi|kn))?|uid|keywords))?$/;

const normalizeNonChemicalCsvHeaderKey = (rawKey) => {
    const clean = String(rawKey || '')
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();

    if (
        clean === 'phenostage' ||
        clean === 'phenophase stage' ||
        clean === 'phenophase_stage' ||
        clean === 'phenophase' ||
        clean === 'phenophase name' ||
        clean === 'phenophase_name' ||
        clean === 'primary_phenostage' ||
        clean === 'primary phenostage'
    ) {
        return 'phenostage';
    }

    if (
        clean === 'stress_name' ||
        clean === 'stress name' ||
        clean === 'stress' ||
        /^stress[_\s]?name\b/.test(clean)
    ) {
        return 'stress_name';
    }

    return clean.replace(/\s+/g, '_');
};

const normalizeNonChemicalCsvRow = (rawRow) => {
    const normalized = {};
    if (!rawRow || typeof rawRow !== 'object') return normalized;

    for (const [key, value] of Object.entries(rawRow)) {
        const canonicalKey = normalizeNonChemicalCsvHeaderKey(key);
        const existing = normalized[canonicalKey];
        if (existing === undefined || existing === null || String(existing).trim() === '') {
            normalized[canonicalKey] = value;
        }
    }
    return normalized;
};

const validateNonChemicalCsvHeaders = (normalizedRows) => {
    const errors = [];
    if (!normalizedRows.length) {
        errors.push('CSV file is empty');
        return errors;
    }

    const keys = Object.keys(normalizedRows[0] || {});
    if (!keys.includes('phenostage')) {
        errors.push("Missing required column: 'phenostage' (or 'Phenophase stage')");
    }
    if (!keys.includes('stress_name')) {
        errors.push("Missing required column: 'stress_name'");
    }
    const hasMeasureColumn = keys.some((k) => NON_CHEMICAL_MEASURE_KEY_REGEX.test(k) && /_(heading|description)$/.test(k));
    if (!hasMeasureColumn) {
        errors.push("Missing preventive/curative remedial measure columns (e.g. 'preventive_1_heading', 'curative_1_heading')");
    }
    return errors;
};

const parseNonChemicalSeasonsList = (body) => {
    const raw_season_id = body.crop_acz_season_id || body.acz_season_id || body.season_id || '';
    const crop_acz_season_id = raw_season_id ? Number(raw_season_id) : null;
    const season = body.season || null;
    let seasonsList = [];

    if (body.seasons_payload) {
        try {
            const parsed = typeof body.seasons_payload === 'string'
                ? JSON.parse(body.seasons_payload)
                : body.seasons_payload;
            if (Array.isArray(parsed) && parsed.length > 0) {
                parsed.forEach((s) => {
                    const sId = s.crop_acz_season_id !== undefined && s.crop_acz_season_id !== null && s.crop_acz_season_id !== ''
                        ? Number(s.crop_acz_season_id)
                        : null;
                    const sName = s.season || null;
                    if (!seasonsList.some((existing) => existing.crop_acz_season_id === sId && existing.season === sName)) {
                        seasonsList.push({ crop_acz_season_id: sId, season: sName });
                    }
                });
            }
        } catch (e) {
            console.error('[SMT Non-Chemical] Error parsing seasons_payload:', e);
        }
    }

    if (seasonsList.length === 0 && body.crop_acz_season_ids) {
        try {
            let rawIds = body.crop_acz_season_ids;
            if (typeof rawIds === 'string') {
                try {
                    const decoded = JSON.parse(rawIds);
                    rawIds = Array.isArray(decoded) ? decoded : String(rawIds).split(',');
                } catch (e) {
                    rawIds = String(rawIds).split(',');
                }
            }
            let names = [];
            if (body.seasons) {
                try {
                    const n = typeof body.seasons === 'string' ? JSON.parse(body.seasons) : body.seasons;
                    if (Array.isArray(n)) names = n;
                } catch (e) {}
            }
            if (Array.isArray(rawIds)) {
                rawIds.forEach((id, idx) => {
                    const sId = id ? Number(id) : null;
                    if (sId) {
                        seasonsList.push({
                            crop_acz_season_id: sId,
                            season: names[idx] || names[0] || season || null
                        });
                    }
                });
            }
        } catch (e) {
            console.error('[SMT Non-Chemical] Error parsing crop_acz_season_ids:', e);
        }
    }

    if (seasonsList.length === 0) {
        seasonsList = [{
            crop_acz_season_id,
            season
        }];
    }

    return seasonsList;
};

const normNonChemicalLookupKey = (val) => String(val || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

const resolveNonChemicalPhenostageFromMap = (phenosByKey, phenostageName, rowSeasonId, aczId) => {
    const candidates = phenosByKey.get(normNonChemicalLookupKey(phenostageName));
    if (!candidates || !candidates.length) return null;

    if (rowSeasonId && aczId) {
        const tier1 = candidates.find((p) =>
            Number(p.acz_id) === Number(aczId) &&
            Number(p.crop_acz_season_id) === Number(rowSeasonId)
        );
        if (tier1) return tier1;
    }
    if (rowSeasonId) {
        const tier2 = candidates.find((p) => Number(p.crop_acz_season_id) === Number(rowSeasonId));
        if (tier2) return tier2;
    }
    return candidates[0];
};

const resolveNonChemicalStressFromMap = (stressesByKey, stressName, primaryPhenoId, secondaryPhenoId, rowSeasonId, aczId) => {
    const candidates = stressesByKey.get(normNonChemicalLookupKey(stressName));
    if (!candidates || !candidates.length) return null;

    const pIdStr = String(primaryPhenoId || '');
    const sIdStr = String(secondaryPhenoId || '');
    const baseMatches = candidates.filter((s) =>
        String(s.primary_phenostage_id || '') === pIdStr &&
        (!sIdStr || String(s.secondary_phenostage_id || '') === sIdStr)
    );
    if (!baseMatches.length) return null;

    if (rowSeasonId && aczId) {
        const tier1 = baseMatches.find((s) =>
            Number(s.acz_id) === Number(aczId) &&
            Number(s.crop_acz_season_id) === Number(rowSeasonId)
        );
        if (tier1) return tier1;
    }
    if (rowSeasonId) {
        const tier2 = baseMatches.find((s) => Number(s.crop_acz_season_id) === Number(rowSeasonId));
        if (tier2) return tier2;
    }
    return baseMatches[0];
};

const buildExistingRmDedupKey = (parts, includeSeason) => {
    const base = [
        String(parts.primary_phenostage_id ?? ''),
        String(parts.secondary_phenostage_id ?? ''),
        String(parts.morphological_incidence_id ?? ''),
        String(parts.symptom_id ?? ''),
        String(parts.stress_id ?? ''),
        String(parts.category_id ?? ''),
        String(parts.subcategory_id ?? ''),
        String(parts.remedial_measure_heading ?? ''),
        String(parts.remedial_measure_name ?? '')
    ];
    if (includeSeason) {
        base.push(parts.crop_acz_season_id !== null && parts.crop_acz_season_id !== undefined ? String(parts.crop_acz_season_id) : '');
    }
    return base.join('\u0001');
};

const importPreventiveAndCurativeNonChemicalDataCsvWeb = async (req, res) => {
    const uploadedFilePath = req.file && req.file.path ? req.file.path : null;
    try {
        if (!uploadedFilePath) {
            return res.status(400).json({
                success: false,
                message: 'CSV file is required',
                errors: ['CSV file is required']
            });
        }

        const { crop_id } = req.body;
        if (!crop_id) {
            return res.status(400).json({
                success: false,
                message: 'crop_id is required',
                errors: ['crop_id is required']
            });
        }

        const acz_id = req.body.acz_id ? Number(req.body.acz_id) : null;
        const ccn_id = req.body.ccn_id ? Number(req.body.ccn_id) : null;
        const seasonsList = parseNonChemicalSeasonsList(req.body);

        // Parse CSV & preload all crop master collections + existing non-chemical keys in parallel
        const [rawResponse, allCategories, allCropPhenos, allCropStresses, existingNonChemRms] = await Promise.all([
            csv().fromFile(uploadedFilePath),
            smtCategoryModel.find({})
                .select('_id name parent_id')
                .lean(),
            smtPrimaryPhenostageModel.find({ crop_id, is_deleted: { $ne: true } })
                .select('_id parent_id phenostage season crop_acz_season_id acz_id ccn_id')
                .lean(),
            smtStressModel.find({ crop_id })
                .select('_id primary_phenostage_id secondary_phenostage_id morphological_incidence_id symptom_id stress_name season crop_acz_season_id acz_id ccn_id')
                .lean(),
            smtRemedialMeasureModel.find({
                crop_id,
                category_id: { $ne: null },
                subcategory_id: { $ne: null },
                remedial_measure_heading: { $nin: [null, ''] }
            })
                .select('_id crop_acz_season_id primary_phenostage_id secondary_phenostage_id morphological_incidence_id symptom_id stress_id category_id subcategory_id remedial_measure_heading remedial_measure_name')
                .lean()
        ]);

        const normalizedRows = Array.isArray(rawResponse) ? rawResponse.map(normalizeNonChemicalCsvRow) : [];

        const headerErrors = validateNonChemicalCsvHeaders(normalizedRows);
        if (headerErrors.length > 0) {
            return res.status(400).json({
                success: false,
                message: 'CSV header validation failed',
                errors: headerErrors
            });
        }

        // Resolve Preventive and Curative Category / Subcategory IDs from preloaded list
        const get_preventive_category_id = allCategories.find((c) => /^preventive$/i.test(String(c.name || '')));
        const get_curative_category_id = allCategories.find((c) => /^curative$/i.test(String(c.name || '')));
        const get_preventive_subcategory_id = get_preventive_category_id
            ? allCategories.find((c) => /^non-chemical$/i.test(String(c.name || '')) && String(c.parent_id || '') === String(get_preventive_category_id._id))
            : null;
        const get_curative_subcategory_id = get_curative_category_id
            ? allCategories.find((c) => /^non-chemical$/i.test(String(c.name || '')) && String(c.parent_id || '') === String(get_curative_category_id._id))
            : null;

        if (!get_preventive_category_id || !get_preventive_subcategory_id || !get_curative_category_id || !get_curative_subcategory_id) {
            return res.status(400).json({
                success: false,
                message: 'Preventive/Curative non-chemical category configuration not found in master data',
                errors: ['Preventive/Curative non-chemical category configuration not found in tbl_categories']
            });
        }

        // Build O(1) lookup maps for phenostages, stresses, and existing non-chemical RM duplicates
        const phenosByKey = new Map();
        for (const p of allCropPhenos) {
            const k = normNonChemicalLookupKey(p.phenostage);
            if (!k) continue;
            if (!phenosByKey.has(k)) phenosByKey.set(k, []);
            phenosByKey.get(k).push(p);
        }

        const stressesByKey = new Map();
        for (const s of allCropStresses) {
            const k = normNonChemicalLookupKey(s.stress_name);
            if (!k) continue;
            if (!stressesByKey.has(k)) stressesByKey.set(k, []);
            stressesByKey.get(k).push(s);
        }

        const existingWithSeasonSet = new Set();
        const existingWithoutSeasonSet = new Set();
        for (const doc of existingNonChemRms) {
            existingWithSeasonSet.add(buildExistingRmDedupKey(doc, true));
            existingWithoutSeasonSet.add(buildExistingRmDedupKey(doc, false));
        }

        const errors = [];
        const errorSet = new Set();
        const addError = (msg) => {
            if (!errorSet.has(msg)) {
                errorSet.add(msg);
                errors.push(msg);
            }
        };

        const pendingInserts = [];
        const seenBatchKeys = new Set();
        let hasHeadingData = false;

        const readTrimmed = (rowObj, key) => {
            const val = rowObj[key];
            return val !== undefined && val !== null ? String(val).trim() : '';
        };

        const categories = [
            {
                name: 'preventive',
                category_id: get_preventive_category_id._id,
                subcategory_id: get_preventive_subcategory_id._id
            },
            {
                name: 'curative',
                category_id: get_curative_category_id._id,
                subcategory_id: get_curative_subcategory_id._id
            }
        ];

        // Fan-out: validate and stage inserts for each selected season (zero DB queries inside loop)
        for (const targetSeason of seasonsList) {
            const row_season_id = (targetSeason.crop_acz_season_id !== null && targetSeason.crop_acz_season_id !== undefined)
                ? Number(targetSeason.crop_acz_season_id)
                : null;
            const row_season = targetSeason.season || req.body.season || null;

            let primary_phenostage_id = '';
            let secondary_phenostage_id = '';
            let currentPhenostageName = '';
            let currentPhenostageDoc = null;

            for (let index = 0; index < normalizedRows.length; index++) {
                const row = normalizedRows[index];
                const rowNumber = index + 2;
                const phenostage = readTrimmed(row, 'phenostage');
                const stress_name = readTrimmed(row, 'stress_name');

                let rowHasMeasureContent = false;
                for (const categoryPrefix of ['preventive', 'curative']) {
                    for (let rm_index = 1; rm_index <= 10; rm_index++) {
                        const headingCell = readTrimmed(row, `${categoryPrefix}_${rm_index}_heading`);
                        const descCell = readTrimmed(row, `${categoryPrefix}_${rm_index}_description`);
                        if (headingCell !== '' || descCell !== '') {
                            rowHasMeasureContent = true;
                            if (headingCell !== '') {
                                hasHeadingData = true;
                            }
                            break;
                        }
                    }
                    if (rowHasMeasureContent) break;
                }

                // Skip completely blank CSV rows
                if (!phenostage && !stress_name && !rowHasMeasureContent) {
                    continue;
                }

                // 1. Resolve Phenostage in memory (carry forward when blank on grouped stress rows)
                if (phenostage !== '') {
                    const matchedPheno = resolveNonChemicalPhenostageFromMap(phenosByKey, phenostage, row_season_id, acz_id);
                    if (matchedPheno) {
                        currentPhenostageDoc = matchedPheno;
                        primary_phenostage_id = matchedPheno.parent_id || matchedPheno._id;
                        secondary_phenostage_id = matchedPheno.parent_id ? matchedPheno._id : '';
                        currentPhenostageName = matchedPheno.phenostage || phenostage;
                    } else {
                        currentPhenostageDoc = null;
                        primary_phenostage_id = '';
                        secondary_phenostage_id = '';
                        currentPhenostageName = phenostage;
                        addError(`Row ${rowNumber}: Phenostage '${phenostage}' not found in tbl_smt_primary_phenostages`);
                        continue;
                    }
                } else if (!primary_phenostage_id) {
                    addError(`Row ${rowNumber}: Phenostage is missing`);
                    continue;
                }

                // 2. Resolve Stress in memory
                if (!stress_name) {
                    if (rowHasMeasureContent) {
                        addError(`Row ${rowNumber}: stress_name is missing under phenostage '${currentPhenostageName}'`);
                    }
                    continue;
                }

                const stressDoc = resolveNonChemicalStressFromMap(
                    stressesByKey,
                    stress_name,
                    primary_phenostage_id,
                    secondary_phenostage_id,
                    row_season_id,
                    acz_id
                );

                if (!stressDoc) {
                    addError(`Row ${rowNumber}: Stress '${stress_name}' not found in tbl_smt_stresses under phenostage '${currentPhenostageName}'`);
                    continue;
                }

                const resolved_secondary_phenostage_id = stressDoc.secondary_phenostage_id !== undefined
                    ? stressDoc.secondary_phenostage_id
                    : secondary_phenostage_id;
                const morphological_incidence_id = stressDoc.morphological_incidence_id;
                const symptom_id = stressDoc.symptom_id;
                const stress_id = stressDoc._id;
                const resolved_season_id = row_season_id !== null
                    ? row_season_id
                    : (stressDoc.crop_acz_season_id ? Number(stressDoc.crop_acz_season_id) : (currentPhenostageDoc && currentPhenostageDoc.crop_acz_season_id ? Number(currentPhenostageDoc.crop_acz_season_id) : null));
                const resolved_season = row_season || stressDoc.season || (currentPhenostageDoc && currentPhenostageDoc.season ? currentPhenostageDoc.season : null);
                const row_acz_id = acz_id || (stressDoc.acz_id ? Number(stressDoc.acz_id) : (currentPhenostageDoc && currentPhenostageDoc.acz_id ? Number(currentPhenostageDoc.acz_id) : null));
                const row_ccn_id = ccn_id || (stressDoc.ccn_id ? Number(stressDoc.ccn_id) : (currentPhenostageDoc && currentPhenostageDoc.ccn_id ? Number(currentPhenostageDoc.ccn_id) : null));

                for (const category of categories) {
                    for (let rm_index = 1; rm_index <= 10; rm_index++) {
                        const prefix_name = `${category.name}_${rm_index}`;
                        const headingVal = readTrimmed(row, `${prefix_name}_heading`);
                        const descriptionVal = readTrimmed(row, `${prefix_name}_description`);

                        if (headingVal === '') {
                            if (descriptionVal !== '') {
                                addError(`Row ${rowNumber}: '${prefix_name}_heading' is missing for '${prefix_name}_description'`);
                            }
                            continue;
                        }

                        const uidVal = readTrimmed(row, `${prefix_name}_uid`);
                        const keywordsVal = readTrimmed(row, `${prefix_name}_keywords`);

                        const batchKey = [
                            resolved_season_id !== null ? resolved_season_id : '',
                            String(stress_id),
                            String(category.category_id),
                            String(category.subcategory_id),
                            headingVal.toLowerCase(),
                            descriptionVal.toLowerCase()
                        ].join('|');

                        if (seenBatchKeys.has(batchKey)) {
                            continue;
                        }

                        const existingCheckKey = buildExistingRmDedupKey({
                            primary_phenostage_id,
                            secondary_phenostage_id: resolved_secondary_phenostage_id,
                            morphological_incidence_id,
                            symptom_id,
                            stress_id,
                            category_id: category.category_id,
                            subcategory_id: category.subcategory_id,
                            remedial_measure_heading: headingVal,
                            remedial_measure_name: descriptionVal,
                            crop_acz_season_id: resolved_season_id
                        }, resolved_season_id !== null);

                        const alreadyExists = resolved_season_id !== null
                            ? existingWithSeasonSet.has(existingCheckKey)
                            : existingWithoutSeasonSet.has(existingCheckKey);

                        if (alreadyExists) {
                            seenBatchKeys.add(batchKey);
                            continue;
                        }

                        const heading_localization = [
                            {
                                code: 'tg',
                                language: 'telugu',
                                data: readTrimmed(row, `${prefix_name}_heading_localization_tg`) || readTrimmed(row, `${prefix_name}_heading_localization`)
                            },
                            {
                                code: 'hi',
                                language: 'hindi',
                                data: readTrimmed(row, `${prefix_name}_heading_localization_hi`)
                            },
                            {
                                code: 'kn',
                                language: 'kannada',
                                data: readTrimmed(row, `${prefix_name}_heading_localization_kn`)
                            }
                        ];

                        const description_localization = [
                            {
                                code: 'tg',
                                language: 'telugu',
                                data: readTrimmed(row, `${prefix_name}_description_localization_tg`) || readTrimmed(row, `${prefix_name}_localization`)
                            },
                            {
                                code: 'hi',
                                language: 'hindi',
                                data: readTrimmed(row, `${prefix_name}_description_localization_hi`)
                            },
                            {
                                code: 'kn',
                                language: 'kannada',
                                data: readTrimmed(row, `${prefix_name}_description_localization_kn`)
                            }
                        ];

                        const rm_object = {
                            crop_id,
                            season: resolved_season,
                            crop_acz_season_id: resolved_season_id,
                            acz_id: row_acz_id,
                            ccn_id: row_ccn_id,
                            primary_phenostage_id,
                            secondary_phenostage_id: resolved_secondary_phenostage_id,
                            morphological_incidence_id,
                            symptom_id,
                            stress_id,
                            remedial_measure_name: descriptionVal,
                            remedial_measure_uid: uidVal,
                            remedial_measure_keywords: keywordsVal,
                            remedial_measure_localization: description_localization,
                            remedial_measure_image: [],
                            dosage_details_gm_per_liter: { min: '', max: '' },
                            dosage_details_ml_per_liter: { min: '', max: '' },
                            remedial_measure_brand_details: [],
                            remedial_measure_heading: headingVal,
                            remedial_measure_heading_uid: uidVal,
                            remedial_measure_heading_localization: heading_localization,
                            category_id: category.category_id,
                            subcategory_id: category.subcategory_id
                        };

                        seenBatchKeys.add(batchKey);
                        pendingInserts.push(rm_object);
                    }
                }
            }
        } // end seasonsList fan-out

        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: 'CSV validation failed',
                errors
            });
        }

        if (pendingInserts.length === 0) {
            const noInsertMsg = hasHeadingData
                ? 'No new non-chemical records were inserted (all matching records already exist).'
                : 'No preventive or curative heading data found in the CSV file.';
            return res.status(400).json({
                success: false,
                message: noInsertMsg,
                errors: [noInsertMsg]
            });
        }

        let insertedCount = 0;
        const INSERT_BATCH_SIZE = 500;
        for (let i = 0; i < pendingInserts.length; i += INSERT_BATCH_SIZE) {
            const batch = pendingInserts.slice(i, i + INSERT_BATCH_SIZE);
            const createdDocs = await smtRemedialMeasureModel.insertMany(batch, { ordered: false });
            insertedCount += createdDocs.length;
        }

        setImmediate(() => {
            autoUpdateCategoryAndDosage(crop_id).catch((err) => {
                console.error('[SMT Non-Chemical] Background update failed:', err);
            });
        });

        const seasonCount = seasonsList.length;
        return res.send({
            status: 200,
            success: true,
            insertedCount,
            message: seasonCount > 1
                ? `Non-Chemical Data CSV Imported (${insertedCount} records across ${seasonCount} seasons)`
                : `6. Preventive and Curative Non-Chemical Data CSV Imported (${insertedCount} records)`,
            rm_array: pendingInserts
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.errorMessage || error.message || 'Failed to import Non-Chemical CSV',
            error_message: error.errorMessage || error.message,
            errors: [error.errorMessage || error.message || 'Failed to import Non-Chemical CSV']
        });
    } finally {
        if (uploadedFilePath) {
            fs.promises.unlink(uploadedFilePath).catch(() => {});
        }
    }
};

const autoGeneratedUidsCsv = async(req, res) => {
    try {
        csv()
            .fromFile(req.file.path)
            .then(async(response) => {
                if (response.length) {

                    // for (let i = 0; i < response.length; i++) {
                    for (let i = 0; i < 3; i++) {
                        const {...data} = response[i];

                        const primary_symptom_name = data['symptom_name'];
                        const secondary_symptom_name = data['secondary_symptom_name'];
                        const stress_name = data['stress_name'];
                        
                        const primary_symptom_name_label = 'PSyN';
                        const primary_symptom_description_label = 'PSyD';
                        const secondary_symptom_name_label = 'SSyN';
                        const secondary_symptom_description_label = 'SSyD';
                        const stress_label = 'St';
                        const remedial_measure_name_label = 'RM';
                        const remedial_measure_brand_name_label = 'TN';
                        
                        let primary_symptom_name_uid = generateUID(primary_symptom_name_label, primary_symptom_name);
                        let primary_symptom_description_uid = generateUID(primary_symptom_description_label, primary_symptom_name);
                        data['symptom_uid'] = primary_symptom_name_uid;
                        data['symptom_description_uid'] = primary_symptom_description_uid;

                        let secondary_symptom_name_uid = generateUID(secondary_symptom_name_label, secondary_symptom_name);
                        let secondary_symptom_description_uid = generateUID(secondary_symptom_description_label, secondary_symptom_name);
                        data['secondary_symptom_uid'] = secondary_symptom_name_uid;
                        data['secondary_symptom_description_uid'] = secondary_symptom_description_uid;

                        let stress_name_uid = generateUID(stress_label, stress_name);
                        data['stress_uid'] = stress_name_uid;

                        const stress_uid_without_label = stress_name_uid.replace(`${stress_label}.`, '');

                        // Generate UIDs for remedial measures 1-3
                        for (let i = 1; i <= 3; i++) {
                            const rmKey = `remedial_measure_name_${i}`;
                            // Check if the column name exists in the data object
                            if (rmKey in data) {
                                const final_rm_label = `${remedial_measure_name_label}${i}`;
                                data[`remedial_measure_uid_${i}`] = `${final_rm_label}.${stress_uid_without_label}`;
                            }

                            for (let j = 1; j <= 3; j++) {
                                const rm_brand_key = `rm_${i}_brand_name_${j}`;
                                // Check if the column name exists in the data object
                                if (rm_brand_key in data) {
                                    const final_rm_brand_label = `${remedial_measure_brand_name_label}${j}.${remedial_measure_name_label}${i}`;
                                    data[`rm_${i}_brand_uid_${j}`] = `${final_rm_brand_label}.${stress_uid_without_label}`;
                                }
                            }
                        }

                        console.log('data : ', data);
                    }
                }
            });

        res.send({ status: 200, success: true, message: 'Auto Generated UIDs CSV Imported' });
    } catch (error) {
        res.status(400).json({ success: false, error_message: error.errorMessage })
    }
}

module.exports = {
    importCropDataCsv,
    importPhenostageWithDurationDataCsv,
    importPhenostageWithDurationDataCsvWeb,//sooraj changes for smt bulk upload
    importMorphologicalIncidenceDataCsv,
    importMorphologicalIncidenceDataCsvWeb,//sooraj changes for smt bulk upload
    importSymptomsDataCsv,
    importSymptomsDataCsvWeb,//sooraj changes for smt bulk upload
    importExternalInfluencersDataCsv,
    importExternalInfluencersDataCsvWeb,
    importPreventiveAndCurativeNonChemicalDataCsv,
    importPreventiveAndCurativeNonChemicalDataCsvWeb,//sooraj changes for smt bulk upload
    autoGeneratedUidsCsv,
    autoUpdateCategoryAndDosage
}