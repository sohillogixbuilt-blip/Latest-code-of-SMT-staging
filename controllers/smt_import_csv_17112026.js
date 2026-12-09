const csv = require('csvtojson');
const { smtCropsModel, smtPrimaryPhenostageModel, smtMorphologicalIncidenceModel, smtSymptomsModel, smtStressModel, smtRemedialMeasureModel, smtExternalInfluencersModel, smtCategoryModel } = require('../models/index.js');
const { get } = require('mongoose');
const { removeTrailingUnderscore, formatString } = require("./common.js");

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
        // console.log('crop_id : ', crop_id);

        const getCropsData = await smtCropsModel.findById(crop_id);
        const current_crop_type = getCropsData['crop_type'];
        // console.log('2] current_crop_type : ', current_crop_type);
        
        if(current_crop_type != 'perennial') {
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
        } else {
            csv()
                .fromFile(req.file.path)
                .then(async(response) => {
                    if (response.length) {
    
                        let primary_phenostage_id = '';

                        // 1. Establish the "Day 0" from the first row's start_month
                        const globalStartDate = new Date(response[0].start_month);
                        // console.log('3] globalStartDate : ', globalStartDate);
                        let currentCumulativeDays = 0;
                        // console.log('4] currentCumulativeDays : ', currentCumulativeDays);
    
                        // response.map(async(resp, i) => {
                        for (let i = 0; i < response.length; i++) {
                            const {...phenostageBody } = response[i];
    
                            if (phenostageBody.phenostage) {

                                // const start_day = 0;    // here I have to calculate the days from month
                                // const end_day = 0;  // here I have to calculate the days from month

                                // --- CALCULATION LOGIC START ---
                                const start_day = currentCumulativeDays;

                                // console.log('5] start_day : ', start_day);
                                
                                // Duration from CSV (e.g., 12)
                                const durationMonths = parseInt(phenostageBody.duration_in_months) || 0;
                                // console.log('6] durationMonths : ', durationMonths);
                                
                                // Use the specific start_month of this row to be accurate
                                const phaseStart = new Date(phenostageBody.start_month);
                                const phaseEnd = new Date(phenostageBody.start_month);

                                // console.log('7] phaseStart : ', phaseStart);
                                // console.log('8] phaseEnd : ', phaseEnd);
                                
                                // Add the months to get the end date
                                phaseEnd.setMonth(phaseEnd.getMonth() + durationMonths);

                                // Calculate total days from the Global Start to this phase's end
                                // This naturally handles Leap Years based on the calendar dates
                                const totalDaysSinceStart = Math.floor((phaseEnd - globalStartDate) / (1000 * 60 * 60 * 24));
                                // console.log('9] totalDaysSinceStart : ', totalDaysSinceStart);
                                
                                const end_day = totalDaysSinceStart - 1;
                                // console.log('10] end_day : ', end_day);
                                
                                // Update the runner for the next iteration (the next phase starts where this ends + 1)
                                currentCumulativeDays = totalDaysSinceStart;
                                // console.log('11] currentCumulativeDays : ', currentCumulativeDays);
    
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
                                            "duration": 'short',
                                            "duration_uid": "SD",
                                            "duration_keywords": "",
                                            "start": start_day,
                                            "end": end_day,
                                            "tharmal_days": 0,
                                            "tharmal_units": 0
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

                                // const sub_start_day = 0;    // here I have to calculate the days from month
                                // const sub_end_day = 0;  // here I have to calculate the days from month

                                const sub_start_day = start_day; 
                                const sub_end_day = end_day;

                                let subPhenostageObj = {
                                    "crop_id": crop_id,
                                    "parent_id": primary_phenostage_id,
                                    "phenostage": phenostageBody.sub_phenostage.toLowerCase(),
                                    "phenostage_uid": phenostageBody.sub_phenostage_uid,
                                    "phenostage_keywords": phenostageBody.sub_phenostage_keywords,
                                    // "phenostage_localization": phenostageBody.sub_phenostage_localization || [],
                                    "phenostage_localization": sub_phenostage_localization,
                                    "duration_data": [{
                                            "duration": 'short',
                                            "duration_uid": "SD",
                                            "duration_keywords": "",
                                            "start": sub_start_day,
                                            "end": sub_end_day,
                                            "tharmal_days": 0,
                                            "tharmal_units": 0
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
        }

    } catch (error) {
        res.status(400).json({ success: false, error_message: error.errorMessage })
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

const importSymptomsDataCsv = async(req, res) => {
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
    importMorphologicalIncidenceDataCsv,
    importSymptomsDataCsv,
    importExternalInfluencersDataCsv,
    importPreventiveAndCurativeNonChemicalDataCsv,
    autoGeneratedUidsCsv
}