const moment = require("moment-timezone");
const { smtCropsModel, smtPrimaryPhenostageModel, smtMorphologicalIncidenceModel, smtProcessTransactionModel, smtSymptomsModel, smtExternalInfluencersModel } = require("../models/index.js");
const { BASE_URL, removeTrailingUnderscore, formatString } = require("./common.js");
const { deleteFurtherProcessTransactions, getPreviousProcessTransaction, manageProcesstransaction } = require("./commonProcesstransaction.js");
const { parseMonthInfo, parseOptionalInt } = require("./backfillPerennialPhenostages.js");

const { mysqlPool } = require('../mysql_config.js'); // ? Import MySQL pool correctly

// Get Images from its uid
const getImages = async (queryData) => {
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

const getActualPrimaryPhenostageData_OLD_22122025 = async (queryData, duration_value, day_value, crop_extented_day) => {

    let actualPrimaryPhenostage = [];

    try {

        await Promise.all(queryData.map(async (data_item) => {

            let primary_phenostage_id = data_item._id;

            const chkForSecondaryPhenostage = await smtPrimaryPhenostageModel.find({ parent_id: primary_phenostage_id });

            if (chkForSecondaryPhenostage.length) {

                chkForSecondaryPhenostage.map((sp_item) => {

                    sp_item.duration_data.map((spd_item) => {
                        let durationData = spd_item;

                        if (durationData.duration == duration_value) {
                            let start_day = parseInt(durationData.start);
                            let end_day = parseInt(durationData.end);

                            // if (start_day <= parseInt(day_value) && parseInt(day_value) <= end_day) {
                            if (parseInt(start_day) <= parseInt(day_value) && parseInt(day_value) <= parseInt(end_day) + parseInt(crop_extented_day)) {
                                // console.log('i : ', i, 'j : ', j, 'k : ', k);
                                actualPrimaryPhenostage.push(sp_item);
                            }
                        }
                    })

                })

                // for (let j = 0; j < chkForSecondaryPhenostage.length; j++) {

                //     for (let k = 0; k < chkForSecondaryPhenostage[j].duration_data.length; k++) {
                //         let durationData = chkForSecondaryPhenostage[j].duration_data[k];

                //         if (durationData.duration == duration_value) {
                //             let start_day = parseInt(durationData.start);
                //             let end_day = parseInt(durationData.end);

                //             if (start_day <= parseInt(day_value) && parseInt(day_value) <= end_day) {
                //                 // console.log('i : ', i, 'j : ', j, 'k : ', k);
                //                 actualPrimaryPhenostage.push(chkForSecondaryPhenostage[j]);
                //             }
                //         }
                //     }
                // }
            } else {

                data_item.duration_data.map((spd_item) => {
                    let durationData = spd_item;

                    if (durationData.duration == duration_value) {
                        let start_day = parseInt(durationData.start);
                        let end_day = parseInt(durationData.end);

                        // if (start_day <= parseInt(day_value) && parseInt(day_value) <= end_day) {
                        if (parseInt(start_day) <= parseInt(day_value) && parseInt(day_value) <= parseInt(end_day) + parseInt(crop_extented_day)) {
                            actualPrimaryPhenostage.push(data_item);
                        }
                    }
                })

                // for (let j = 0; j < queryData[i].duration_data.length; j++) {
                //     let durationData = queryData[i].duration_data[j];

                //     if (durationData.duration == duration_value) {
                //         let start_day = parseInt(durationData.start);
                //         let end_day = parseInt(durationData.end);

                //         if (start_day <= parseInt(day_value) && parseInt(day_value) <= end_day) {
                //             actualPrimaryPhenostage.push(queryData[i]);
                //         }
                //     }
                // }
            }

        }));

        // console.log('actualPrimaryPhenostage : ', actualPrimaryPhenostage);

        // for (let i = 0; i < queryData.length; i++) {
        //     let primary_phenostage_id = queryData[i]._id;

        //     const chkForSecondaryPhenostage = await smtPrimaryPhenostageModel.find({ parent_id: primary_phenostage_id });

        //     if (chkForSecondaryPhenostage.length) {

        //         chkForSecondaryPhenostage.map((sp_item) => {

        //             sp_item.duration_data.map((spd_item) => {
        //                 let durationData = spd_item;

        //                 if (durationData.duration == duration_value) {
        //                     let start_day = parseInt(durationData.start);
        //                     let end_day = parseInt(durationData.end);

        //                     if (start_day <= parseInt(day_value) && parseInt(day_value) <= end_day) {
        //                         // console.log('i : ', i, 'j : ', j, 'k : ', k);
        //                         actualPrimaryPhenostage.push(sp_item);
        //                     }
        //                 }
        //             })

        //         })

        //         // for (let j = 0; j < chkForSecondaryPhenostage.length; j++) {

        //         //     for (let k = 0; k < chkForSecondaryPhenostage[j].duration_data.length; k++) {
        //         //         let durationData = chkForSecondaryPhenostage[j].duration_data[k];

        //         //         if (durationData.duration == duration_value) {
        //         //             let start_day = parseInt(durationData.start);
        //         //             let end_day = parseInt(durationData.end);

        //         //             if (start_day <= parseInt(day_value) && parseInt(day_value) <= end_day) {
        //         //                 // console.log('i : ', i, 'j : ', j, 'k : ', k);
        //         //                 actualPrimaryPhenostage.push(chkForSecondaryPhenostage[j]);
        //         //             }
        //         //         }
        //         //     }
        //         // }
        //     } else {

        //         queryData[i].duration_data.map((spd_item) => {
        //             let durationData = spd_item;

        //             if (durationData.duration == duration_value) {
        //                 let start_day = parseInt(durationData.start);
        //                 let end_day = parseInt(durationData.end);

        //                 if (start_day <= parseInt(day_value) && parseInt(day_value) <= end_day) {
        //                     actualPrimaryPhenostage.push(queryData[i]);
        //                 }
        //             }
        //         })

        //         // for (let j = 0; j < queryData[i].duration_data.length; j++) {
        //         //     let durationData = queryData[i].duration_data[j];

        //         //     if (durationData.duration == duration_value) {
        //         //         let start_day = parseInt(durationData.start);
        //         //         let end_day = parseInt(durationData.end);

        //         //         if (start_day <= parseInt(day_value) && parseInt(day_value) <= end_day) {
        //         //             actualPrimaryPhenostage.push(queryData[i]);
        //         //         }
        //         //     }
        //         // }
        //     }
        // }

        // console.log('actualPrimaryPhenostage : ', actualPrimaryPhenostage);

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

const getActualPrimaryPhenostageData = async (queryData, duration_value, day_value, crop_extented_day) => {

    let actualPrimaryPhenostage = [];

    try {

        /**
         * STEP 1: Find LAST phenophase end_day across ALL phenophases
         */
        let globalLastEndDay = 0;

        queryData.forEach(item => {
            item.duration_data.forEach(d => {
                if (d.duration == duration_value) {
                    globalLastEndDay = Math.max(
                        globalLastEndDay,
                        Number(d.end)
                    );
                }
            });
        });

        /**
         * STEP 2: Main processing
         */
        await Promise.all(
            queryData.map(async (data_item) => {

                const primary_phenostage_id = data_item._id;

                const chkForSecondaryPhenostage =
                    await smtPrimaryPhenostageModel.find({
                        parent_id: primary_phenostage_id
                    });

                /**
                 * CASE 1: Secondary phenostages exist
                 */
                if (chkForSecondaryPhenostage.length) {

                    chkForSecondaryPhenostage.forEach(sp_item => {

                        sp_item.duration_data.forEach(durationData => {

                            if (durationData.duration == duration_value) {

                                const start_day = Number(durationData.start);
                                const end_day = Number(durationData.end);
                                const dayVal = Number(day_value);

                                const isLastPhenophase =
                                    end_day === globalLastEndDay;

                                const effectiveEndDay =
                                    end_day + (isLastPhenophase ? Number(crop_extented_day) : 0);

                                if (
                                    start_day <= dayVal &&
                                    dayVal <= effectiveEndDay
                                ) {
                                    actualPrimaryPhenostage.push(sp_item);
                                } else {

                                    if (end_day == globalLastEndDay && dayVal >= end_day && dayVal >= effectiveEndDay) {
                                        // console.log('1] start_day : ', start_day);
                                        // console.log('2] dayVal : ', dayVal);
                                        // console.log('3] effectiveEndDay : ', effectiveEndDay);
                                        // console.log('4] data_item : ', data_item);
                                        // console.log('5] end_day : ', end_day);
                                        // console.log('6] globalLastEndDay : ', globalLastEndDay);
                                        actualPrimaryPhenostage.push(sp_item);
                                    }
                                }
                            }
                        });
                    });

                    /**
                     * CASE 2: No secondary → use primary phenophase
                     */
                } else {

                    data_item.duration_data.forEach(durationData => {

                        if (durationData.duration == duration_value) {

                            const start_day = Number(durationData.start);
                            const end_day = Number(durationData.end);
                            const dayVal = Number(day_value);

                            const isLastPhenophase =
                                end_day === globalLastEndDay;

                            const effectiveEndDay =
                                end_day + (isLastPhenophase ? Number(crop_extented_day) : 0);

                            if (
                                start_day <= dayVal &&
                                dayVal <= effectiveEndDay
                            ) {
                                actualPrimaryPhenostage.push(data_item);
                            } else {

                                if (end_day == globalLastEndDay && dayVal >= end_day && dayVal >= effectiveEndDay) {
                                    // console.log('1] start_day : ', start_day);
                                    // console.log('2] dayVal : ', dayVal);
                                    // console.log('3] effectiveEndDay : ', effectiveEndDay);
                                    // console.log('4] data_item : ', data_item);
                                    // console.log('5] end_day : ', end_day);
                                    // console.log('6] globalLastEndDay : ', globalLastEndDay);
                                    actualPrimaryPhenostage.push(data_item);
                                }
                            }
                        }
                    });
                }
            })
        );

        /**
         * STEP 3: Remove duplicates (phenostage_uid based)
         */
        const unique = actualPrimaryPhenostage.filter((obj, index) =>
            index === actualPrimaryPhenostage.findIndex(
                o => o.phenostage_uid == obj.phenostage_uid
            )
        );

        return unique;

    } catch (error) {
        return [{
            success: false,
            error_message: error.message
        }];
    }
};

const getActualPrimaryPhenostageData_OLD_23022026 = async (queryData, duration_value, day_value, crop_extented_day) => {

    let actualPrimaryPhenostage = [];

    try {

        /**
         * STEP 1: Find LAST phenophase end_day across ALL phenophases
         */
        let globalLastEndDay = 0;

        queryData.forEach(item => {
            item.duration_data.forEach(d => {
                if (d.duration == duration_value) {
                    globalLastEndDay = Math.max(
                        globalLastEndDay,
                        Number(d.end)
                    );
                }
            });
        });

        /**
         * STEP 2: Main processing
         */
        await Promise.all(
            queryData.map(async (data_item) => {

                const primary_phenostage_id = data_item._id;

                const chkForSecondaryPhenostage =
                    await smtPrimaryPhenostageModel.find({
                        parent_id: primary_phenostage_id
                    });

                /**
                 * CASE 1: Secondary phenostages exist
                 */
                if (chkForSecondaryPhenostage.length) {

                    chkForSecondaryPhenostage.forEach(sp_item => {

                        sp_item.duration_data.forEach(durationData => {

                            if (durationData.duration == duration_value) {

                                const start_day = Number(durationData.start);
                                const end_day = Number(durationData.end);
                                const dayVal = Number(day_value);

                                const isLastPhenophase =
                                    end_day === globalLastEndDay;

                                const effectiveEndDay =
                                    end_day + (isLastPhenophase ? Number(crop_extented_day) : 0);

                                if (
                                    start_day <= dayVal &&
                                    dayVal <= effectiveEndDay
                                ) {
                                    actualPrimaryPhenostage.push(sp_item);
                                }
                            }
                        });
                    });

                    /**
                     * CASE 2: No secondary → use primary phenophase
                     */
                } else {

                    data_item.duration_data.forEach(durationData => {

                        if (durationData.duration == duration_value) {

                            const start_day = Number(durationData.start);
                            const end_day = Number(durationData.end);
                            const dayVal = Number(day_value);

                            const isLastPhenophase =
                                end_day === globalLastEndDay;

                            const effectiveEndDay =
                                end_day + (isLastPhenophase ? Number(crop_extented_day) : 0);

                            if (
                                start_day <= dayVal &&
                                dayVal <= effectiveEndDay
                            ) {
                                actualPrimaryPhenostage.push(data_item);
                            }
                        }
                    });
                }
            })
        );

        /**
         * STEP 3: Remove duplicates (phenostage_uid based)
         */
        const unique = actualPrimaryPhenostage.filter((obj, index) =>
            index === actualPrimaryPhenostage.findIndex(
                o => o.phenostage_uid == obj.phenostage_uid
            )
        );

        return unique;

    } catch (error) {
        return [{
            success: false,
            error_message: error.message
        }];
    }
};

// First API Call from Punit sir
const DAYS_IN_FOUR_YEARS = 4 * 365;
const PERENNIAL_CALENDAR_LOOP_YEAR = 4;

function isMonthInRange(currentMonth, startMonth, endMonth) {
    if (currentMonth == null || startMonth == null || endMonth == null) {
        return false;
    }
    if (startMonth <= endMonth) {
        return currentMonth >= startMonth && currentMonth <= endMonth;
    }
    return currentMonth >= startMonth || currentMonth <= endMonth;
}

function resolveEffectiveCropAgeDays(day, sowingDate, nowMoment = moment().tz('Asia/Kolkata')) {
    if (day !== undefined && day !== null && String(day).trim() !== '' && Number.isFinite(Number(day))) {
        return Number(day);
    }

    if (sowingDate) {
        const parsedSowing = moment(sowingDate, ['YYYY-MM-DD', 'DD-MM-YYYY', moment.ISO_8601], true);
        const fallbackSowing = parsedSowing.isValid() ? parsedSowing : moment(new Date(sowingDate));
        if (fallbackSowing.isValid()) {
            return nowMoment.clone().startOf('day').diff(fallbackSowing.clone().startOf('day'), 'days');
        }
    }

    return 0;
}

function isPrimaryPhenostageDoc(item) {
    if (!item || item.parent_id === null || item.parent_id === undefined) {
        return true;
    }
    const raw = String(item.parent_id).trim().toLowerCase();
    return raw === '' || raw === 'null';
}

function normalizePopAlertType(value) {
    return String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

async function findPlain(model, filter) {
    const query = model.find(filter);
    return query && typeof query.lean === 'function' ? query.lean() : query;
}

function getStageRefIds(stageItem) {
    if (stageItem && !isPrimaryPhenostageDoc(stageItem)) {
        return {
            primary_phenostage_id: stageItem.parent_id,
            secondary_phenostage_id: stageItem._id
        };
    }
    return {
        primary_phenostage_id: stageItem._id,
        secondary_phenostage_id: ''
    };
}

function getStageDedupeKey(stageItem) {
    const uid = String((stageItem && stageItem.phenostage_uid) || '').trim().toLowerCase();
    if (uid) return uid;
    return String((stageItem && stageItem.phenostage) || '').trim().toLowerCase();
}

const getCalendarMonthPhenostageData = async (queryData, currentMonth) => {
    const year4PrimaryStages = queryData.filter(
        (item) =>
            isPrimaryPhenostageDoc(item) &&
            item.is_deleted !== true &&
            parseOptionalInt(item.year) === PERENNIAL_CALENDAR_LOOP_YEAR
    );

    if (!year4PrimaryStages.length) {
        return null;
    }

    const stageBatches = await Promise.all(
        year4PrimaryStages.map(async (item) => {
            const startMonth = parseMonthInfo(item.start_month).month;
            const endMonth = parseMonthInfo(item.end_month).month;

            if (!isMonthInRange(currentMonth, startMonth, endMonth)) {
                return [];
            }

            const secondaryStages = await findPlain(smtPrimaryPhenostageModel, {
                parent_id: String(item._id),
                is_deleted: { $ne: true }
            });

            if (secondaryStages.length) {
                const matchingSecondary = secondaryStages.filter((sp) => {
                    const spStart = parseMonthInfo(sp.start_month).month;
                    const spEnd = parseMonthInfo(sp.end_month).month;
                    return spStart !== null && spEnd !== null && isMonthInRange(currentMonth, spStart, spEnd);
                });
                return matchingSecondary.length ? matchingSecondary : secondaryStages;
            }

            return [item];
        })
    );

    const matchedStages = stageBatches.flat();

    if (!matchedStages.length) {
        return null;
    }

    // Group sibling ACZ documents that share a stage so MI/symptoms lookup can find data
    // regardless of which ACZ document _id holds the linked records in MongoDB.
    const groupedByStage = new Map();
    for (const stage of matchedStages) {
        const key = getStageDedupeKey(stage);
        if (!groupedByStage.has(key)) {
            groupedByStage.set(key, []);
        }
        groupedByStage.get(key).push(stage);
    }

    const deduplicatedStages = [];
    for (const group of groupedByStage.values()) {
        // Prefer canonical (acz_id: null / unset) doc first, preserving original order otherwise.
        const sortedGroup = [...group].sort((a, b) => {
            const aIsDefault = a.acz_id === null || a.acz_id === undefined || a.acz_id === '' ? 0 : 1;
            const bIsDefault = b.acz_id === null || b.acz_id === undefined || b.acz_id === '' ? 0 : 1;
            return aIsDefault - bIsDefault;
        });
        const baseDoc = typeof sortedGroup[0].toObject === 'function' ? sortedGroup[0].toObject() : { ...sortedGroup[0] };
        const alternateRefs = sortedGroup.slice(1).map((doc) => getStageRefIds(doc));
        if (alternateRefs.length > 0) {
            Object.defineProperty(baseDoc, '_alternateStageRefs', {
                value: alternateRefs,
                enumerable: false,
                configurable: true
            });
        }
        deduplicatedStages.push(baseDoc);
    }

    return deduplicatedStages;
};

const resolvePhenostagesForCrop = async ({ cropDoc, phenostages, smt_crop_type, duration, day, sowing_date, crop_extented_day }) => {
    const popAlertType = normalizePopAlertType(cropDoc && cropDoc.pop_alert_type);
    const isPerennialCrop = (smt_crop_type || '').trim().toLowerCase() === 'perennial';
    const currentMonth = moment().tz('Asia/Kolkata').month() + 1;
    const cropAgeDays = resolveEffectiveCropAgeDays(day, sowing_date);

    let calendarMatchedPhenostages = null;
    if (isPerennialCrop && popAlertType === 'calendar_month' && cropAgeDays > DAYS_IN_FOUR_YEARS) {
        calendarMatchedPhenostages = await getCalendarMonthPhenostageData(phenostages, currentMonth);
    }

    if (calendarMatchedPhenostages && calendarMatchedPhenostages.length > 0) {
        return calendarMatchedPhenostages;
    }

    return getActualPrimaryPhenostageData(phenostages, duration.toLowerCase(), day, crop_extented_day);
};

const getMIData = async (req, res) => {

    let { identified_stress_number, app_crop_id, crop_type, crop_category, season, duration, variety, day, sowing_date, language_type, app_type, ...reqBody } = req.body;

    let crop_name = removeTrailingUnderscore(formatString(reqBody.crop || reqBody.crop_name || '')).toLowerCase();

    // const crop = crop_name.toLowerCase();
    const crop = crop_name;

    // sooraj changes 31/03/2026  for oil palm as per ops team
    // Special handling for oil palm
    if (crop === 'oil_palm') {
        day = Number(day) + 365;
    }
    // sooraj changes 31/03/2026 for oil palm as per ops team

    // res.json({ 'data1': reqBody.crop, 'data2': crop });
    // return false;

    let match = {
        'crop': { $eq: crop },
        // 'crop': { $eq: crop.toLowerCase() },
        // 'season': { $eq: season },
        // 'duration': { $eq: duration },
        // 'crop_type': { $eq: crop_type },
        // 'crop_category': { $eq: crop_category },
    };

    if (!duration) {
        duration = 'short';
    } else {
        // duration = duration.toLowerCase();
        //sooraj changes 18/03/2026 for early short for sugar cane
        var durationname = duration.toLowerCase();
        if (durationname === "early") {
            duration = "early short"
        } else {
            duration = durationname
        }
        //sooraj changes 18/03/2026 for early short for sugar cane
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

    // if (season) {
    //     match['season'] = { $eq: season };
    // }

    let normal_match_object = {
        $match: match
    };

    try {

        const cropData = await smtCropsModel.aggregate([
            normal_match_object
        ]);

        if (cropData.length) {
            const smt_crop_id = cropData[0]._id;
            const smt_crop_name = cropData[0].crop.split(' ').join('+');

            const smt_crop_type = cropData[0].crop_type;

            if ((smt_crop_type || '').trim().toLowerCase() == 'perennial') {
                duration = 'short';
            }

            // ==============================================================================================
            // START : Code added by Prathamesh on 24072025 to get extented data from mysql for app_crop_id
            // ==============================================================================================
            // Get Crop Extented Data from mysql
            const [crop_extented_data] = await mysqlPool.query(`
                    select cfa_id, days from tbl_extension_alert_boxes where cfa_id = ${app_crop_id};
                `);

            let crop_extented_day = 0;

            if (crop_extented_data.length) {
                crop_extented_day = crop_extented_data[0].days;
            }
            // ==============================================================================================
            // END : Code added by Prathamesh on 24072025 to get extented data from mysql for app_crop_id
            // ==============================================================================================

            // find primary phenostage (lean ensures fields outside strict schema remain readable)
            let getPrimaryPhenostageData = await findPlain(smtPrimaryPhenostageModel, { crop_id: { $eq: smt_crop_id } });

            getPrimaryPhenostageData = await resolvePhenostagesForCrop({
                cropDoc: cropData[0],
                phenostages: getPrimaryPhenostageData,
                smt_crop_type,
                duration,
                day,
                sowing_date,
                crop_extented_day
            });

            // console.log('getPrimaryPhenostageData : ', getPrimaryPhenostageData);

            let morphologycal_incedence_data = [];

            await Promise.all(getPrimaryPhenostageData.map(async (ppd_item) => {
                const candidateRefs = [
                    getStageRefIds(ppd_item),
                    ...(Array.isArray(ppd_item._alternateStageRefs) ? ppd_item._alternateStageRefs : [])
                ];

                let primary_phenostage_id = candidateRefs[0].primary_phenostage_id;
                let secondary_phenostage_id = candidateRefs[0].secondary_phenostage_id;

                // Get Morphological Incedence of respective Crop and Phenostage
                // let get_morphologycal_incedence_data = await getCommonMIData(smt_crop_id, primary_phenostage_id, secondary_phenostage_id);

                let get_morphologycal_incedence_data = [];

                for (const ref of candidateRefs) {
                    const foundMi = ref.secondary_phenostage_id !== ''
                        ? await smtMorphologicalIncidenceModel.find({
                            crop_id: { $eq: smt_crop_id },
                            primary_phenostage_id: ref.primary_phenostage_id,
                            secondary_phenostage_id: ref.secondary_phenostage_id
                        })
                        : await smtMorphologicalIncidenceModel.find({
                            crop_id: { $eq: smt_crop_id },
                            primary_phenostage_id: ref.primary_phenostage_id
                        });

                    if (foundMi.length) {
                        primary_phenostage_id = ref.primary_phenostage_id;
                        secondary_phenostage_id = ref.secondary_phenostage_id;
                        get_morphologycal_incedence_data = foundMi;
                        break;
                    }
                }

                // ==============================================================================================
                // START : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
                // ==============================================================================================
                // Get Symtoms 
                let symptomsData = [];

                if (secondary_phenostage_id !== '') {
                    symptomsData = await smtSymptomsModel.find({
                        crop_id: smt_crop_id,
                        primary_phenostage_id,
                        secondary_phenostage_id
                    });
                } else {
                    symptomsData = await smtSymptomsModel.find({
                        crop_id: smt_crop_id,
                        primary_phenostage_id
                    });
                }

                let getExternalInfluencersData = [];

                if (smt_crop_type != 'perennial') {
                    if (secondary_phenostage_id !== '') {
                        getExternalInfluencersData = await smtExternalInfluencersModel.find({
                            crop_id: smt_crop_id,
                            primary_phenostage_id: secondary_phenostage_id
                        });
                    } else {
                        getExternalInfluencersData = await smtExternalInfluencersModel.find({
                            crop_id: smt_crop_id,
                            primary_phenostage_id
                        });
                    }
                }


                // console.log('getExternalInfluencersData : ', getExternalInfluencersData);
                // console.log('symptomsData : ', symptomsData);
                // return true;

                let resp_final_array = [];

                if (getExternalInfluencersData.length) {
                    let temp_array = [];

                    symptomsData.map((symptom, i) => {
                        getExternalInfluencersData[0].external_influencers_data.season.map((season_element, j) => {

                            //sooraj changes 18/03/2026 for early short for sugar cane

                            let seasonname = season.split(" ")[0];

                            if (season_element.season_name == seasonname) {

                                //sooraj changes 18/03/2026 for early short for sugar cane

                                // if (season_element.season_name == season) {

                                // console.log('1] season_element.season_name : ', season_element.season_name, 'AND season : ', season);

                                season_element.season_pest_data.map((pest_element, k) => {
                                    // console.log('1] ', pest_element.primary_symptom_id, ' === ', symptom._id);
                                    if (pest_element.primary_symptom_id == symptom._id) {
                                        temp_array.push(pest_element);
                                        // console.log('1] Matched!!!');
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

                    // =================================================================
                    // Working Code
                    // =================================================================
                    let influencer_impact_array = temp_array.sort((firstItem, secondItem) => firstItem.influencer_impact - secondItem.influencer_impact);

                    // console.log('influencer_impact_array : ', influencer_impact_array);


                    let occurrence_possibility_array = influencer_impact_array.sort((firstItem, secondItem) => firstItem.occurrence_possibility - secondItem.occurrence_possibility);

                    let final_sorted_array1 = occurrence_possibility_array.reverse();

                    const final_sorted_array = final_sorted_array1.filter((obj, index) => {
                        return index === final_sorted_array1.findIndex(o => obj.primary_symptom_name === o.primary_symptom_name);
                    });
                    // =================================================================
                    // Working Code
                    // =================================================================

                    final_sorted_array.map((item, i) => {
                        symptomsData.map((symptom, j) => {
                            // console.log('5] ', item.primary_symptom_id, ' == ', symptom._id);
                            if (item.primary_symptom_id == symptom._id) {
                                resp_final_array.push(symptom);
                                // console.log('Matched!!!');
                            }
                        });
                    });

                    let temp_morphogical_dist_ids = [];
                    let temp_morphogical_ids = [];

                    resp_final_array.map((item) => {
                        // check for morphogical ids is already exists in array or not

                        // if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
                        //     temp_morphogical_dist_ids.push(item.morphological_incidence_id);
                        // }
                        // temp_morphogical_ids.push(item.morphological_incidence_id);
                        if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
                            // temp_morphogical_dist_ids.push(item.morphological_incidence_id);
                            temp_morphogical_ids.push(item.morphological_incidence_id);
                        }

                    });

                    let temp_get_morphologycal_incedence_data = [];

                    for (let mi_index = 0; mi_index < temp_morphogical_ids.length; mi_index++) {
                        const mi_id = temp_morphogical_ids[mi_index];

                        const mi_data = await smtMorphologicalIncidenceModel.find({
                            _id: mi_id
                        });

                        temp_get_morphologycal_incedence_data.push(mi_data[0]);
                    }

                    get_morphologycal_incedence_data = temp_get_morphologycal_incedence_data;

                    // res.json({ final_sorted_array, resp_final_array, temp_morphogical_ids, get_morphologycal_incedence_data });
                }

                // console.log('get_morphologycal_incedence_data : ', get_morphologycal_incedence_data);
                // return true;


                // ==============================================================================================
                // END : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
                // ==============================================================================================     

                get_morphologycal_incedence_data.map((mi_item) => {
                    // START : Localization
                    if (language_type !== 'english' && mi_item.morphological_incidence_localization.length !== 0) {
                        const current_req_loc_language = mi_item.morphological_incidence_localization.filter((val) => {
                            return val.language === language_type;
                        })

                        if (current_req_loc_language[0].data !== '') {
                            // get_morphologycal_incedence_data[j]["morphological_incidence"] = current_req_loc_language[0].data;
                            mi_item.morphological_incidence = current_req_loc_language[0].data;
                        }
                    }
                    // END : Localization

                    // START : Images 
                    mi_item.morphological_incidence_images = [];
                    let uid = mi_item.morphological_incidence_uid;
                    let image_name = uid.split('.').join('_') + '.jpg';

                    let imageObj = {
                        "image_name": image_name,
                        "image_path": `${BASE_URL}/${smt_crop_name.charAt(0).toUpperCase() + smt_crop_name.slice(1)}/${image_name}`
                    };

                    mi_item.morphological_incidence_images.push(imageObj);
                    // END : Images 

                    morphologycal_incedence_data.push(mi_item);
                })

                // for (let j = 0; j < get_morphologycal_incedence_data.length; j++) {

                //     // START : Localization
                //     if (language_type !== 'english' && get_morphologycal_incedence_data[j].morphological_incidence_localization.length !== 0) {

                //         const current_req_loc_language = get_morphologycal_incedence_data[j].morphological_incidence_localization.filter((val) => {
                //             return val.language === language_type;
                //         })

                //         if (current_req_loc_language[0].data !== '') {
                //             get_morphologycal_incedence_data[j]["morphological_incidence"] = current_req_loc_language[0].data;
                //         }
                //     }
                //     // END : Localization

                //     // START : Images 
                //     get_morphologycal_incedence_data[j]['morphological_incidence_images'] = [];

                //     let uid = get_morphologycal_incedence_data[j]['morphological_incidence_uid'];
                //     // let image_name = uid.replace('.', '_') + '.jpg';
                //     let image_name = uid.split('.').join('_') + '.jpg';

                //     let imageObj = {
                //         "image_name": image_name,
                //         "image_path": `${BASE_URL}/${smt_crop_name.charAt(0).toUpperCase() + smt_crop_name.slice(1)}/${image_name}`
                //     }

                //     get_morphologycal_incedence_data[j]['morphological_incidence_images'].push(imageObj);
                //     // END : Images 

                //     // console.log('get_morphologycal_incedence_data[j] : ', get_morphologycal_incedence_data[j]);

                //     morphologycal_incedence_data.push(get_morphologycal_incedence_data[j]);
                // }
            }));

            // for (let i = 0; i < getPrimaryPhenostageData.length; i++) {

            //     let primary_phenostage_id = '';
            //     let secondary_phenostage_id = '';

            //     if (getPrimaryPhenostageData[i].parent_id) {
            //         primary_phenostage_id = getPrimaryPhenostageData[i].parent_id;
            //         secondary_phenostage_id = getPrimaryPhenostageData[i]._id;
            //     } else {
            //         primary_phenostage_id = getPrimaryPhenostageData[i]._id;
            //         secondary_phenostage_id = '';
            //     }

            //     // Get Morphological Incedence of respective Crop and Phenostage
            //     // let get_morphologycal_incedence_data = await getCommonMIData(smt_crop_id, primary_phenostage_id, secondary_phenostage_id);

            //     let get_morphologycal_incedence_data = [];

            //     if (secondary_phenostage_id !== '') {
            //         get_morphologycal_incedence_data = await smtMorphologicalIncidenceModel.find({
            //             crop_id: { $eq: smt_crop_id },
            //             primary_phenostage_id,
            //             secondary_phenostage_id
            //         });
            //     } else {
            //         get_morphologycal_incedence_data = await smtMorphologicalIncidenceModel.find({
            //             crop_id: { $eq: smt_crop_id },
            //             primary_phenostage_id
            //         });
            //     }

            //     // ==============================================================================================
            //     // START : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
            //     // ==============================================================================================
            //     // Get Symtoms 
            //     let symptomsData = [];

            //     if (secondary_phenostage_id !== '') {
            //         symptomsData = await smtSymptomsModel.find({
            //             crop_id: smt_crop_id,
            //             primary_phenostage_id,
            //             secondary_phenostage_id
            //         });
            //     } else {
            //         symptomsData = await smtSymptomsModel.find({
            //             crop_id: smt_crop_id,
            //             primary_phenostage_id
            //         });
            //     }

            //     let getExternalInfluencersData = [];

            //     if (secondary_phenostage_id !== '') {
            //         getExternalInfluencersData = await smtExternalInfluencersModel.find({
            //             crop_id: smt_crop_id,
            //             primary_phenostage_id: secondary_phenostage_id
            //         });
            //     } else {
            //         getExternalInfluencersData = await smtExternalInfluencersModel.find({
            //             crop_id: smt_crop_id,
            //             primary_phenostage_id
            //         });
            //     }

            //     // console.log('getExternalInfluencersData : ', getExternalInfluencersData);
            //     // console.log('symptomsData : ', symptomsData);
            //     // return true;

            //     let resp_final_array = [];

            //     if (getExternalInfluencersData.length) {
            //         let temp_array = [];

            //         symptomsData.map((symptom, i) => {

            //             getExternalInfluencersData[0].external_influencers_data.season.map((season_element, j) => {
            //                 if (season_element.season_name == season) {

            //                     // console.log('1] season_element.season_name : ', season_element.season_name, 'AND season : ', season);

            //                     season_element.season_pest_data.map((pest_element, k) => {
            //                         // console.log('1] ', pest_element.primary_symptom_id, ' === ', symptom._id);
            //                         if (pest_element.primary_symptom_id == symptom._id) {
            //                             temp_array.push(pest_element);
            //                             // console.log('1] Matched!!!');
            //                         }
            //                     });

            //                     season_element.season_disease_data.map((disease_element, k) => {
            //                         // console.log('2] ', disease_element.primary_symptom_id, ' === ', symptom._id);
            //                         if (disease_element.primary_symptom_id == symptom._id) {
            //                             temp_array.push(disease_element);
            //                             // console.log('Matched!!!');
            //                         }
            //                     });
            //                 }
            //             });

            //             getExternalInfluencersData[0].external_influencers_data.duration.map((duration_element, j) => {
            //                 if (duration_element.duration_name == duration) {

            //                     duration_element.duration_pest_data.map((pest_element, k) => {
            //                         // console.log('3] ', pest_element.primary_symptom_id, ' === ', symptom._id);
            //                         if (pest_element.primary_symptom_id == symptom._id) {
            //                             temp_array.push(pest_element);
            //                             // console.log('Matched!!!');
            //                         }
            //                     });

            //                     duration_element.duration_disease_data.map((disease_element, k) => {
            //                         // console.log('4] ', disease_element.primary_symptom_id, ' === ', symptom._id);
            //                         if (disease_element.primary_symptom_id == symptom._id) {
            //                             temp_array.push(disease_element);
            //                             // console.log('Matched!!!');
            //                         }
            //                     });
            //                 }
            //             });
            //         });

            //         // =================================================================
            //         // Working Code
            //         // =================================================================
            //         let influencer_impact_array = temp_array.sort((firstItem, secondItem) => firstItem.influencer_impact - secondItem.influencer_impact);

            //         // console.log('influencer_impact_array : ', influencer_impact_array);


            //         let occurrence_possibility_array = influencer_impact_array.sort((firstItem, secondItem) => firstItem.occurrence_possibility - secondItem.occurrence_possibility);

            //         let final_sorted_array1 = occurrence_possibility_array.reverse();

            //         const final_sorted_array = final_sorted_array1.filter((obj, index) => {
            //             return index === final_sorted_array1.findIndex(o => obj.primary_symptom_name === o.primary_symptom_name);
            //         });
            //         // =================================================================
            //         // Working Code
            //         // =================================================================

            //         final_sorted_array.map((item, i) => {
            //             symptomsData.map((symptom, j) => {
            //                 // console.log('5] ', item.primary_symptom_id, ' == ', symptom._id);
            //                 if (item.primary_symptom_id == symptom._id) {
            //                     resp_final_array.push(symptom);
            //                     // console.log('Matched!!!');
            //                 }
            //             });
            //         });

            //         let temp_morphogical_dist_ids = [];
            //         let temp_morphogical_ids = [];

            //         resp_final_array.map((item) => {
            //             // check for morphogical ids is already exists in array or not

            //             // if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
            //             //     temp_morphogical_dist_ids.push(item.morphological_incidence_id);
            //             // }
            //             // temp_morphogical_ids.push(item.morphological_incidence_id);
            //             if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
            //                 // temp_morphogical_dist_ids.push(item.morphological_incidence_id);
            //                 temp_morphogical_ids.push(item.morphological_incidence_id);
            //             }

            //         });

            //         let temp_get_morphologycal_incedence_data = [];

            //         for (let mi_index = 0; mi_index < temp_morphogical_ids.length; mi_index++) {
            //             const mi_id = temp_morphogical_ids[mi_index];

            //             const mi_data = await smtMorphologicalIncidenceModel.find({
            //                 _id: mi_id
            //             });

            //             temp_get_morphologycal_incedence_data.push(mi_data[0]);
            //         }

            //         get_morphologycal_incedence_data = temp_get_morphologycal_incedence_data;

            //         // res.json({ final_sorted_array, resp_final_array, temp_morphogical_ids, get_morphologycal_incedence_data });
            //     }

            //     // console.log('get_morphologycal_incedence_data : ', get_morphologycal_incedence_data);
            //     // return true;


            //     // ==============================================================================================
            //     // END : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
            //     // ==============================================================================================     

            //     get_morphologycal_incedence_data.map((mi_item) => {
            //         // START : Localization
            //         if (language_type !== 'english' && mi_item.morphological_incidence_localization.length !== 0) {
            //             const current_req_loc_language = mi_item.morphological_incidence_localization.filter((val) => {
            //                 return val.language === language_type;
            //             })

            //             if (current_req_loc_language[0].data !== '') {
            //                 get_morphologycal_incedence_data[j]["morphological_incidence"] = current_req_loc_language[0].data;
            //             }
            //         }
            //         // END : Localization

            //         // START : Images 
            //         mi_item.morphological_incidence_images = [];
            //         let uid = mi_item.morphological_incidence_uid;
            //         let image_name = uid.split('.').join('_') + '.jpg';

            //         let imageObj = {
            //             "image_name": image_name,
            //             "image_path": `${BASE_URL}/${smt_crop_name.charAt(0).toUpperCase() + smt_crop_name.slice(1)}/${image_name}`
            //         };

            //         mi_item.morphological_incidence_images.push(imageObj);
            //         // END : Images 

            //         morphologycal_incedence_data.push(mi_item);
            //     })

            //     // for (let j = 0; j < get_morphologycal_incedence_data.length; j++) {

            //     //     // START : Localization
            //     //     if (language_type !== 'english' && get_morphologycal_incedence_data[j].morphological_incidence_localization.length !== 0) {

            //     //         const current_req_loc_language = get_morphologycal_incedence_data[j].morphological_incidence_localization.filter((val) => {
            //     //             return val.language === language_type;
            //     //         })

            //     //         if (current_req_loc_language[0].data !== '') {
            //     //             get_morphologycal_incedence_data[j]["morphological_incidence"] = current_req_loc_language[0].data;
            //     //         }
            //     //     }
            //     //     // END : Localization

            //     //     // START : Images 
            //     //     get_morphologycal_incedence_data[j]['morphological_incidence_images'] = [];

            //     //     let uid = get_morphologycal_incedence_data[j]['morphological_incidence_uid'];
            //     //     // let image_name = uid.replace('.', '_') + '.jpg';
            //     //     let image_name = uid.split('.').join('_') + '.jpg';

            //     //     let imageObj = {
            //     //         "image_name": image_name,
            //     //         "image_path": `${BASE_URL}/${smt_crop_name.charAt(0).toUpperCase() + smt_crop_name.slice(1)}/${image_name}`
            //     //     }

            //     //     get_morphologycal_incedence_data[j]['morphological_incidence_images'].push(imageObj);
            //     //     // END : Images 

            //     //     // console.log('get_morphologycal_incedence_data[j] : ', get_morphologycal_incedence_data[j]);

            //     //     morphologycal_incedence_data.push(get_morphologycal_incedence_data[j]);
            //     // }
            // }

            // console.log('morphologycal_incedence_data : ', morphologycal_incedence_data);
            // return true;

            const seenMiKeys = new Set();
            morphologycal_incedence_data = morphologycal_incedence_data.filter((item) => {
                if (!item) return false;
                const key = item._id ? String(item._id) : item.morphological_incidence_uid;
                if (seenMiKeys.has(key)) return false;
                seenMiKeys.add(key);
                return true;
            });

            const success_resp_object = {
                "success": true,
                "data": morphologycal_incedence_data
            };

            // ============================================================================
            // START : Code added by Prathamesh on 13082024 for Process Transaction
            // ============================================================================
            let prev_process_transaction_data = await manageProcesstransaction(identified_stress_number, app_crop_id, sowing_date, 1, req.body, success_resp_object, app_type);

            console.log('prev_process_transaction_data : ', prev_process_transaction_data);
            console.log('success : ', prev_process_transaction_data[0].success);

            // ============================================================================
            // END : Code added by Prathamesh on 13082024 for Process Transaction
            // ============================================================================

            // Update Process Transaction with response
            // const update_process_transaction = await smtProcessTransactionModel.updateOne({
            //     _id: process_one_transaction_id
            // }, {
            //     $set: {
            //         response_data: success_resp_object,
            //         updated_at: new Date().toISOString()
            //     }
            // });

            res.status(200).json({ success: true, step_number: 1, data: morphologycal_incedence_data, prev_process_transaction_data: prev_process_transaction_data[0].data, reference_id: prev_process_transaction_data[0].reference_id });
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

const getMIData_OLD_03122026 = async (req, res) => {

    let { identified_stress_number, app_crop_id, crop_type, crop_category, season, duration, variety, day, sowing_date, language_type, app_type, ...reqBody } = req.body;

    let crop_name = removeTrailingUnderscore(formatString(reqBody.crop)).toLowerCase();

    // const crop = crop_name.toLowerCase();
    const crop = crop_name;

    // sooraj changes 31/03/2026  for oil palm as per ops team
    // Special handling for oil palm
    if (crop === 'oil_palm') {
        day = Number(day) + 365;
    }
    // sooraj changes 31/03/2026 for oil palm as per ops team

    // res.json({ 'data1': reqBody.crop, 'data2': crop });
    // return false;

    let match = {
        'crop': { $eq: crop },
        // 'crop': { $eq: crop.toLowerCase() },
        // 'season': { $eq: season },
        // 'duration': { $eq: duration },
        // 'crop_type': { $eq: crop_type },
        // 'crop_category': { $eq: crop_category },
    };

    if (!duration) {
        duration = 'short';
    } else {
        // duration = duration.toLowerCase();
        //sooraj changes 18/03/2026 for early short for sugar cane
        var durationname = duration.toLowerCase();
        if (durationname === "early") {
            duration = "early short"
        } else {
            duration = durationname
        }
        //sooraj changes 18/03/2026 for early short for sugar cane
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

    // if (season) {
    //     match['season'] = { $eq: season };
    // }

    let normal_match_object = {
        $match: match
    };

    try {

        const cropData = await smtCropsModel.aggregate([
            normal_match_object
        ]);

        if (cropData.length) {
            const smt_crop_id = cropData[0]._id;
            const smt_crop_name = cropData[0].crop.split(' ').join('+');

            const smt_crop_type = cropData[0].crop_type;

            if (smt_crop_type == 'perennial') {
                duration = 'short';
            }

            // ==============================================================================================
            // START : Code added by Prathamesh on 24072025 to get extented data from mysql for app_crop_id
            // ==============================================================================================
            // Get Crop Extented Data from mysql
            const [crop_extented_data] = await mysqlPool.query(`
                    select cfa_id, days from tbl_extension_alert_boxes where cfa_id = ${app_crop_id};
                `);

            let crop_extented_day = 0;

            if (crop_extented_data.length) {
                crop_extented_day = crop_extented_data[0].days;
            }
            // ==============================================================================================
            // END : Code added by Prathamesh on 24072025 to get extented data from mysql for app_crop_id
            // ==============================================================================================

            // find primary phenostage
            let getPrimaryPhenostageData = await smtPrimaryPhenostageModel.find({ crop_id: { $eq: smt_crop_id } });

            getPrimaryPhenostageData = await getActualPrimaryPhenostageData(getPrimaryPhenostageData, duration.toLowerCase(), day, crop_extented_day);

            // console.log('getPrimaryPhenostageData : ', getPrimaryPhenostageData);

            let morphologycal_incedence_data = [];

            await Promise.all(getPrimaryPhenostageData.map(async (ppd_item) => {
                let primary_phenostage_id = '';
                let secondary_phenostage_id = '';

                if (ppd_item.parent_id) {
                    primary_phenostage_id = ppd_item.parent_id;
                    secondary_phenostage_id = ppd_item._id;
                } else {
                    primary_phenostage_id = ppd_item._id;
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

                // ==============================================================================================
                // START : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
                // ==============================================================================================
                // Get Symtoms 
                let symptomsData = [];

                if (secondary_phenostage_id !== '') {
                    symptomsData = await smtSymptomsModel.find({
                        crop_id: smt_crop_id,
                        primary_phenostage_id,
                        secondary_phenostage_id
                    });
                } else {
                    symptomsData = await smtSymptomsModel.find({
                        crop_id: smt_crop_id,
                        primary_phenostage_id
                    });
                }

                let getExternalInfluencersData = [];

                if (smt_crop_type != 'perennial') {
                    if (secondary_phenostage_id !== '') {
                        getExternalInfluencersData = await smtExternalInfluencersModel.find({
                            crop_id: smt_crop_id,
                            primary_phenostage_id: secondary_phenostage_id
                        });
                    } else {
                        getExternalInfluencersData = await smtExternalInfluencersModel.find({
                            crop_id: smt_crop_id,
                            primary_phenostage_id
                        });
                    }
                }


                // console.log('getExternalInfluencersData : ', getExternalInfluencersData);
                // console.log('symptomsData : ', symptomsData);
                // return true;

                let resp_final_array = [];

                if (getExternalInfluencersData.length) {
                    let temp_array = [];

                    symptomsData.map((symptom, i) => {
                        getExternalInfluencersData[0].external_influencers_data.season.map((season_element, j) => {

                            //sooraj changes 18/03/2026 for early short for sugar cane

                            let seasonname = season.split(" ")[0];

                            if (season_element.season_name == seasonname) {

                                //sooraj changes 18/03/2026 for early short for sugar cane

                                // if (season_element.season_name == season) {

                                // console.log('1] season_element.season_name : ', season_element.season_name, 'AND season : ', season);

                                season_element.season_pest_data.map((pest_element, k) => {
                                    // console.log('1] ', pest_element.primary_symptom_id, ' === ', symptom._id);
                                    if (pest_element.primary_symptom_id == symptom._id) {
                                        temp_array.push(pest_element);
                                        // console.log('1] Matched!!!');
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

                    // =================================================================
                    // Working Code
                    // =================================================================
                    let influencer_impact_array = temp_array.sort((firstItem, secondItem) => firstItem.influencer_impact - secondItem.influencer_impact);

                    // console.log('influencer_impact_array : ', influencer_impact_array);


                    let occurrence_possibility_array = influencer_impact_array.sort((firstItem, secondItem) => firstItem.occurrence_possibility - secondItem.occurrence_possibility);

                    let final_sorted_array1 = occurrence_possibility_array.reverse();

                    const final_sorted_array = final_sorted_array1.filter((obj, index) => {
                        return index === final_sorted_array1.findIndex(o => obj.primary_symptom_name === o.primary_symptom_name);
                    });
                    // =================================================================
                    // Working Code
                    // =================================================================

                    final_sorted_array.map((item, i) => {
                        symptomsData.map((symptom, j) => {
                            // console.log('5] ', item.primary_symptom_id, ' == ', symptom._id);
                            if (item.primary_symptom_id == symptom._id) {
                                resp_final_array.push(symptom);
                                // console.log('Matched!!!');
                            }
                        });
                    });

                    let temp_morphogical_dist_ids = [];
                    let temp_morphogical_ids = [];

                    resp_final_array.map((item) => {
                        // check for morphogical ids is already exists in array or not

                        // if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
                        //     temp_morphogical_dist_ids.push(item.morphological_incidence_id);
                        // }
                        // temp_morphogical_ids.push(item.morphological_incidence_id);
                        if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
                            // temp_morphogical_dist_ids.push(item.morphological_incidence_id);
                            temp_morphogical_ids.push(item.morphological_incidence_id);
                        }

                    });

                    let temp_get_morphologycal_incedence_data = [];

                    for (let mi_index = 0; mi_index < temp_morphogical_ids.length; mi_index++) {
                        const mi_id = temp_morphogical_ids[mi_index];

                        const mi_data = await smtMorphologicalIncidenceModel.find({
                            _id: mi_id
                        });

                        temp_get_morphologycal_incedence_data.push(mi_data[0]);
                    }

                    get_morphologycal_incedence_data = temp_get_morphologycal_incedence_data;

                    // res.json({ final_sorted_array, resp_final_array, temp_morphogical_ids, get_morphologycal_incedence_data });
                }

                // console.log('get_morphologycal_incedence_data : ', get_morphologycal_incedence_data);
                // return true;


                // ==============================================================================================
                // END : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
                // ==============================================================================================     

                get_morphologycal_incedence_data.map((mi_item) => {
                    // START : Localization
                    if (language_type !== 'english' && mi_item.morphological_incidence_localization.length !== 0) {
                        const current_req_loc_language = mi_item.morphological_incidence_localization.filter((val) => {
                            return val.language === language_type;
                        })

                        if (current_req_loc_language[0].data !== '') {
                            // get_morphologycal_incedence_data[j]["morphological_incidence"] = current_req_loc_language[0].data;
                            mi_item.morphological_incidence = current_req_loc_language[0].data;
                        }
                    }
                    // END : Localization

                    // START : Images 
                    mi_item.morphological_incidence_images = [];
                    let uid = mi_item.morphological_incidence_uid;
                    let image_name = uid.split('.').join('_') + '.jpg';

                    let imageObj = {
                        "image_name": image_name,
                        "image_path": `${BASE_URL}/${smt_crop_name.charAt(0).toUpperCase() + smt_crop_name.slice(1)}/${image_name}`
                    };

                    mi_item.morphological_incidence_images.push(imageObj);
                    // END : Images 

                    morphologycal_incedence_data.push(mi_item);
                })

                // for (let j = 0; j < get_morphologycal_incedence_data.length; j++) {

                //     // START : Localization
                //     if (language_type !== 'english' && get_morphologycal_incedence_data[j].morphological_incidence_localization.length !== 0) {

                //         const current_req_loc_language = get_morphologycal_incedence_data[j].morphological_incidence_localization.filter((val) => {
                //             return val.language === language_type;
                //         })

                //         if (current_req_loc_language[0].data !== '') {
                //             get_morphologycal_incedence_data[j]["morphological_incidence"] = current_req_loc_language[0].data;
                //         }
                //     }
                //     // END : Localization

                //     // START : Images 
                //     get_morphologycal_incedence_data[j]['morphological_incidence_images'] = [];

                //     let uid = get_morphologycal_incedence_data[j]['morphological_incidence_uid'];
                //     // let image_name = uid.replace('.', '_') + '.jpg';
                //     let image_name = uid.split('.').join('_') + '.jpg';

                //     let imageObj = {
                //         "image_name": image_name,
                //         "image_path": `${BASE_URL}/${smt_crop_name.charAt(0).toUpperCase() + smt_crop_name.slice(1)}/${image_name}`
                //     }

                //     get_morphologycal_incedence_data[j]['morphological_incidence_images'].push(imageObj);
                //     // END : Images 

                //     // console.log('get_morphologycal_incedence_data[j] : ', get_morphologycal_incedence_data[j]);

                //     morphologycal_incedence_data.push(get_morphologycal_incedence_data[j]);
                // }
            }));

            // for (let i = 0; i < getPrimaryPhenostageData.length; i++) {

            //     let primary_phenostage_id = '';
            //     let secondary_phenostage_id = '';

            //     if (getPrimaryPhenostageData[i].parent_id) {
            //         primary_phenostage_id = getPrimaryPhenostageData[i].parent_id;
            //         secondary_phenostage_id = getPrimaryPhenostageData[i]._id;
            //     } else {
            //         primary_phenostage_id = getPrimaryPhenostageData[i]._id;
            //         secondary_phenostage_id = '';
            //     }

            //     // Get Morphological Incedence of respective Crop and Phenostage
            //     // let get_morphologycal_incedence_data = await getCommonMIData(smt_crop_id, primary_phenostage_id, secondary_phenostage_id);

            //     let get_morphologycal_incedence_data = [];

            //     if (secondary_phenostage_id !== '') {
            //         get_morphologycal_incedence_data = await smtMorphologicalIncidenceModel.find({
            //             crop_id: { $eq: smt_crop_id },
            //             primary_phenostage_id,
            //             secondary_phenostage_id
            //         });
            //     } else {
            //         get_morphologycal_incedence_data = await smtMorphologicalIncidenceModel.find({
            //             crop_id: { $eq: smt_crop_id },
            //             primary_phenostage_id
            //         });
            //     }

            //     // ==============================================================================================
            //     // START : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
            //     // ==============================================================================================
            //     // Get Symtoms 
            //     let symptomsData = [];

            //     if (secondary_phenostage_id !== '') {
            //         symptomsData = await smtSymptomsModel.find({
            //             crop_id: smt_crop_id,
            //             primary_phenostage_id,
            //             secondary_phenostage_id
            //         });
            //     } else {
            //         symptomsData = await smtSymptomsModel.find({
            //             crop_id: smt_crop_id,
            //             primary_phenostage_id
            //         });
            //     }

            //     let getExternalInfluencersData = [];

            //     if (secondary_phenostage_id !== '') {
            //         getExternalInfluencersData = await smtExternalInfluencersModel.find({
            //             crop_id: smt_crop_id,
            //             primary_phenostage_id: secondary_phenostage_id
            //         });
            //     } else {
            //         getExternalInfluencersData = await smtExternalInfluencersModel.find({
            //             crop_id: smt_crop_id,
            //             primary_phenostage_id
            //         });
            //     }

            //     // console.log('getExternalInfluencersData : ', getExternalInfluencersData);
            //     // console.log('symptomsData : ', symptomsData);
            //     // return true;

            //     let resp_final_array = [];

            //     if (getExternalInfluencersData.length) {
            //         let temp_array = [];

            //         symptomsData.map((symptom, i) => {

            //             getExternalInfluencersData[0].external_influencers_data.season.map((season_element, j) => {
            //                 if (season_element.season_name == season) {

            //                     // console.log('1] season_element.season_name : ', season_element.season_name, 'AND season : ', season);

            //                     season_element.season_pest_data.map((pest_element, k) => {
            //                         // console.log('1] ', pest_element.primary_symptom_id, ' === ', symptom._id);
            //                         if (pest_element.primary_symptom_id == symptom._id) {
            //                             temp_array.push(pest_element);
            //                             // console.log('1] Matched!!!');
            //                         }
            //                     });

            //                     season_element.season_disease_data.map((disease_element, k) => {
            //                         // console.log('2] ', disease_element.primary_symptom_id, ' === ', symptom._id);
            //                         if (disease_element.primary_symptom_id == symptom._id) {
            //                             temp_array.push(disease_element);
            //                             // console.log('Matched!!!');
            //                         }
            //                     });
            //                 }
            //             });

            //             getExternalInfluencersData[0].external_influencers_data.duration.map((duration_element, j) => {
            //                 if (duration_element.duration_name == duration) {

            //                     duration_element.duration_pest_data.map((pest_element, k) => {
            //                         // console.log('3] ', pest_element.primary_symptom_id, ' === ', symptom._id);
            //                         if (pest_element.primary_symptom_id == symptom._id) {
            //                             temp_array.push(pest_element);
            //                             // console.log('Matched!!!');
            //                         }
            //                     });

            //                     duration_element.duration_disease_data.map((disease_element, k) => {
            //                         // console.log('4] ', disease_element.primary_symptom_id, ' === ', symptom._id);
            //                         if (disease_element.primary_symptom_id == symptom._id) {
            //                             temp_array.push(disease_element);
            //                             // console.log('Matched!!!');
            //                         }
            //                     });
            //                 }
            //             });
            //         });

            //         // =================================================================
            //         // Working Code
            //         // =================================================================
            //         let influencer_impact_array = temp_array.sort((firstItem, secondItem) => firstItem.influencer_impact - secondItem.influencer_impact);

            //         // console.log('influencer_impact_array : ', influencer_impact_array);


            //         let occurrence_possibility_array = influencer_impact_array.sort((firstItem, secondItem) => firstItem.occurrence_possibility - secondItem.occurrence_possibility);

            //         let final_sorted_array1 = occurrence_possibility_array.reverse();

            //         const final_sorted_array = final_sorted_array1.filter((obj, index) => {
            //             return index === final_sorted_array1.findIndex(o => obj.primary_symptom_name === o.primary_symptom_name);
            //         });
            //         // =================================================================
            //         // Working Code
            //         // =================================================================

            //         final_sorted_array.map((item, i) => {
            //             symptomsData.map((symptom, j) => {
            //                 // console.log('5] ', item.primary_symptom_id, ' == ', symptom._id);
            //                 if (item.primary_symptom_id == symptom._id) {
            //                     resp_final_array.push(symptom);
            //                     // console.log('Matched!!!');
            //                 }
            //             });
            //         });

            //         let temp_morphogical_dist_ids = [];
            //         let temp_morphogical_ids = [];

            //         resp_final_array.map((item) => {
            //             // check for morphogical ids is already exists in array or not

            //             // if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
            //             //     temp_morphogical_dist_ids.push(item.morphological_incidence_id);
            //             // }
            //             // temp_morphogical_ids.push(item.morphological_incidence_id);
            //             if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
            //                 // temp_morphogical_dist_ids.push(item.morphological_incidence_id);
            //                 temp_morphogical_ids.push(item.morphological_incidence_id);
            //             }

            //         });

            //         let temp_get_morphologycal_incedence_data = [];

            //         for (let mi_index = 0; mi_index < temp_morphogical_ids.length; mi_index++) {
            //             const mi_id = temp_morphogical_ids[mi_index];

            //             const mi_data = await smtMorphologicalIncidenceModel.find({
            //                 _id: mi_id
            //             });

            //             temp_get_morphologycal_incedence_data.push(mi_data[0]);
            //         }

            //         get_morphologycal_incedence_data = temp_get_morphologycal_incedence_data;

            //         // res.json({ final_sorted_array, resp_final_array, temp_morphogical_ids, get_morphologycal_incedence_data });
            //     }

            //     // console.log('get_morphologycal_incedence_data : ', get_morphologycal_incedence_data);
            //     // return true;


            //     // ==============================================================================================
            //     // END : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
            //     // ==============================================================================================     

            //     get_morphologycal_incedence_data.map((mi_item) => {
            //         // START : Localization
            //         if (language_type !== 'english' && mi_item.morphological_incidence_localization.length !== 0) {
            //             const current_req_loc_language = mi_item.morphological_incidence_localization.filter((val) => {
            //                 return val.language === language_type;
            //             })

            //             if (current_req_loc_language[0].data !== '') {
            //                 get_morphologycal_incedence_data[j]["morphological_incidence"] = current_req_loc_language[0].data;
            //             }
            //         }
            //         // END : Localization

            //         // START : Images 
            //         mi_item.morphological_incidence_images = [];
            //         let uid = mi_item.morphological_incidence_uid;
            //         let image_name = uid.split('.').join('_') + '.jpg';

            //         let imageObj = {
            //             "image_name": image_name,
            //             "image_path": `${BASE_URL}/${smt_crop_name.charAt(0).toUpperCase() + smt_crop_name.slice(1)}/${image_name}`
            //         };

            //         mi_item.morphological_incidence_images.push(imageObj);
            //         // END : Images 

            //         morphologycal_incedence_data.push(mi_item);
            //     })

            //     // for (let j = 0; j < get_morphologycal_incedence_data.length; j++) {

            //     //     // START : Localization
            //     //     if (language_type !== 'english' && get_morphologycal_incedence_data[j].morphological_incidence_localization.length !== 0) {

            //     //         const current_req_loc_language = get_morphologycal_incedence_data[j].morphological_incidence_localization.filter((val) => {
            //     //             return val.language === language_type;
            //     //         })

            //     //         if (current_req_loc_language[0].data !== '') {
            //     //             get_morphologycal_incedence_data[j]["morphological_incidence"] = current_req_loc_language[0].data;
            //     //         }
            //     //     }
            //     //     // END : Localization

            //     //     // START : Images 
            //     //     get_morphologycal_incedence_data[j]['morphological_incidence_images'] = [];

            //     //     let uid = get_morphologycal_incedence_data[j]['morphological_incidence_uid'];
            //     //     // let image_name = uid.replace('.', '_') + '.jpg';
            //     //     let image_name = uid.split('.').join('_') + '.jpg';

            //     //     let imageObj = {
            //     //         "image_name": image_name,
            //     //         "image_path": `${BASE_URL}/${smt_crop_name.charAt(0).toUpperCase() + smt_crop_name.slice(1)}/${image_name}`
            //     //     }

            //     //     get_morphologycal_incedence_data[j]['morphological_incidence_images'].push(imageObj);
            //     //     // END : Images 

            //     //     // console.log('get_morphologycal_incedence_data[j] : ', get_morphologycal_incedence_data[j]);

            //     //     morphologycal_incedence_data.push(get_morphologycal_incedence_data[j]);
            //     // }
            // }

            // console.log('morphologycal_incedence_data : ', morphologycal_incedence_data);
            // return true;

            const success_resp_object = {
                "success": true,
                "data": morphologycal_incedence_data
            };

            // ============================================================================
            // START : Code added by Prathamesh on 13082024 for Process Transaction
            // ============================================================================
            let prev_process_transaction_data = await manageProcesstransaction(identified_stress_number, app_crop_id, sowing_date, 1, req.body, success_resp_object, app_type);

            console.log('prev_process_transaction_data : ', prev_process_transaction_data);
            console.log('success : ', prev_process_transaction_data[0].success);

            // ============================================================================
            // END : Code added by Prathamesh on 13082024 for Process Transaction
            // ============================================================================

            // Update Process Transaction with response
            // const update_process_transaction = await smtProcessTransactionModel.updateOne({
            //     _id: process_one_transaction_id
            // }, {
            //     $set: {
            //         response_data: success_resp_object,
            //         updated_at: new Date().toISOString()
            //     }
            // });

            res.status(200).json({ success: true, step_number: 1, data: morphologycal_incedence_data, prev_process_transaction_data: prev_process_transaction_data[0].data, reference_id: prev_process_transaction_data[0].reference_id });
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

const getMIData_OLD_18032026 = async (req, res) => {

    let { identified_stress_number, app_crop_id, crop_type, crop_category, season, duration, variety, day, sowing_date, language_type, app_type, ...reqBody } = req.body;

    let crop_name = removeTrailingUnderscore(formatString(reqBody.crop)).toLowerCase();

    // const crop = crop_name.toLowerCase();
    const crop = crop_name;

    // res.json({ 'data1': reqBody.crop, 'data2': crop });
    // return false;

    let match = {
        'crop': { $eq: crop },
        // 'crop': { $eq: crop.toLowerCase() },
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

    // if (season) {
    //     match['season'] = { $eq: season };
    // }

    let normal_match_object = {
        $match: match
    };

    try {

        const cropData = await smtCropsModel.aggregate([
            normal_match_object
        ]);

        if (cropData.length) {
            const smt_crop_id = cropData[0]._id;
            const smt_crop_name = cropData[0].crop.split(' ').join('+');

            const smt_crop_type = cropData[0].crop_type;

            if (smt_crop_type == 'perennial') {
                duration = 'short';
            }

            // ==============================================================================================
            // START : Code added by Prathamesh on 24072025 to get extented data from mysql for app_crop_id
            // ==============================================================================================
            // Get Crop Extented Data from mysql
            const [crop_extented_data] = await mysqlPool.query(`
                    select cfa_id, days from tbl_extension_alert_boxes where cfa_id = ${app_crop_id};
                `);

            let crop_extented_day = 0;

            if (crop_extented_data.length) {
                crop_extented_day = crop_extented_data[0].days;
            }
            // ==============================================================================================
            // END : Code added by Prathamesh on 24072025 to get extented data from mysql for app_crop_id
            // ==============================================================================================

            // find primary phenostage
            let getPrimaryPhenostageData = await smtPrimaryPhenostageModel.find({ crop_id: { $eq: smt_crop_id } });

            getPrimaryPhenostageData = await getActualPrimaryPhenostageData(getPrimaryPhenostageData, duration.toLowerCase(), day, crop_extented_day);

            // console.log('getPrimaryPhenostageData : ', getPrimaryPhenostageData);

            let morphologycal_incedence_data = [];

            await Promise.all(getPrimaryPhenostageData.map(async (ppd_item) => {
                let primary_phenostage_id = '';
                let secondary_phenostage_id = '';

                if (ppd_item.parent_id) {
                    primary_phenostage_id = ppd_item.parent_id;
                    secondary_phenostage_id = ppd_item._id;
                } else {
                    primary_phenostage_id = ppd_item._id;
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

                // ==============================================================================================
                // START : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
                // ==============================================================================================
                // Get Symtoms 
                let symptomsData = [];

                if (secondary_phenostage_id !== '') {
                    symptomsData = await smtSymptomsModel.find({
                        crop_id: smt_crop_id,
                        primary_phenostage_id,
                        secondary_phenostage_id
                    });
                } else {
                    symptomsData = await smtSymptomsModel.find({
                        crop_id: smt_crop_id,
                        primary_phenostage_id
                    });
                }

                let getExternalInfluencersData = [];

                if (smt_crop_type != 'perennial') {
                    if (secondary_phenostage_id !== '') {
                        getExternalInfluencersData = await smtExternalInfluencersModel.find({
                            crop_id: smt_crop_id,
                            primary_phenostage_id: secondary_phenostage_id
                        });
                    } else {
                        getExternalInfluencersData = await smtExternalInfluencersModel.find({
                            crop_id: smt_crop_id,
                            primary_phenostage_id
                        });
                    }
                }


                // console.log('getExternalInfluencersData : ', getExternalInfluencersData);
                // console.log('symptomsData : ', symptomsData);
                // return true;

                let resp_final_array = [];

                if (getExternalInfluencersData.length) {
                    let temp_array = [];

                    symptomsData.map((symptom, i) => {

                        getExternalInfluencersData[0].external_influencers_data.season.map((season_element, j) => {
                            if (season_element.season_name == season) {

                                // console.log('1] season_element.season_name : ', season_element.season_name, 'AND season : ', season);

                                season_element.season_pest_data.map((pest_element, k) => {
                                    // console.log('1] ', pest_element.primary_symptom_id, ' === ', symptom._id);
                                    if (pest_element.primary_symptom_id == symptom._id) {
                                        temp_array.push(pest_element);
                                        // console.log('1] Matched!!!');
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

                    // =================================================================
                    // Working Code
                    // =================================================================
                    let influencer_impact_array = temp_array.sort((firstItem, secondItem) => firstItem.influencer_impact - secondItem.influencer_impact);

                    // console.log('influencer_impact_array : ', influencer_impact_array);


                    let occurrence_possibility_array = influencer_impact_array.sort((firstItem, secondItem) => firstItem.occurrence_possibility - secondItem.occurrence_possibility);

                    let final_sorted_array1 = occurrence_possibility_array.reverse();

                    const final_sorted_array = final_sorted_array1.filter((obj, index) => {
                        return index === final_sorted_array1.findIndex(o => obj.primary_symptom_name === o.primary_symptom_name);
                    });
                    // =================================================================
                    // Working Code
                    // =================================================================

                    final_sorted_array.map((item, i) => {
                        symptomsData.map((symptom, j) => {
                            // console.log('5] ', item.primary_symptom_id, ' == ', symptom._id);
                            if (item.primary_symptom_id == symptom._id) {
                                resp_final_array.push(symptom);
                                // console.log('Matched!!!');
                            }
                        });
                    });

                    let temp_morphogical_dist_ids = [];
                    let temp_morphogical_ids = [];

                    resp_final_array.map((item) => {
                        // check for morphogical ids is already exists in array or not

                        // if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
                        //     temp_morphogical_dist_ids.push(item.morphological_incidence_id);
                        // }
                        // temp_morphogical_ids.push(item.morphological_incidence_id);
                        if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
                            // temp_morphogical_dist_ids.push(item.morphological_incidence_id);
                            temp_morphogical_ids.push(item.morphological_incidence_id);
                        }

                    });

                    let temp_get_morphologycal_incedence_data = [];

                    for (let mi_index = 0; mi_index < temp_morphogical_ids.length; mi_index++) {
                        const mi_id = temp_morphogical_ids[mi_index];

                        const mi_data = await smtMorphologicalIncidenceModel.find({
                            _id: mi_id
                        });

                        temp_get_morphologycal_incedence_data.push(mi_data[0]);
                    }

                    get_morphologycal_incedence_data = temp_get_morphologycal_incedence_data;

                    // res.json({ final_sorted_array, resp_final_array, temp_morphogical_ids, get_morphologycal_incedence_data });
                }

                // console.log('get_morphologycal_incedence_data : ', get_morphologycal_incedence_data);
                // return true;


                // ==============================================================================================
                // END : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
                // ==============================================================================================     

                get_morphologycal_incedence_data.map((mi_item) => {
                    // START : Localization
                    if (language_type !== 'english' && mi_item.morphological_incidence_localization.length !== 0) {
                        const current_req_loc_language = mi_item.morphological_incidence_localization.filter((val) => {
                            return val.language === language_type;
                        })

                        if (current_req_loc_language[0].data !== '') {
                            // get_morphologycal_incedence_data[j]["morphological_incidence"] = current_req_loc_language[0].data;
                            mi_item.morphological_incidence = current_req_loc_language[0].data;
                        }
                    }
                    // END : Localization

                    // START : Images 
                    mi_item.morphological_incidence_images = [];
                    let uid = mi_item.morphological_incidence_uid;
                    let image_name = uid.split('.').join('_') + '.jpg';

                    let imageObj = {
                        "image_name": image_name,
                        "image_path": `${BASE_URL}/${smt_crop_name.charAt(0).toUpperCase() + smt_crop_name.slice(1)}/${image_name}`
                    };

                    mi_item.morphological_incidence_images.push(imageObj);
                    // END : Images 

                    morphologycal_incedence_data.push(mi_item);
                })

                // for (let j = 0; j < get_morphologycal_incedence_data.length; j++) {

                //     // START : Localization
                //     if (language_type !== 'english' && get_morphologycal_incedence_data[j].morphological_incidence_localization.length !== 0) {

                //         const current_req_loc_language = get_morphologycal_incedence_data[j].morphological_incidence_localization.filter((val) => {
                //             return val.language === language_type;
                //         })

                //         if (current_req_loc_language[0].data !== '') {
                //             get_morphologycal_incedence_data[j]["morphological_incidence"] = current_req_loc_language[0].data;
                //         }
                //     }
                //     // END : Localization

                //     // START : Images 
                //     get_morphologycal_incedence_data[j]['morphological_incidence_images'] = [];

                //     let uid = get_morphologycal_incedence_data[j]['morphological_incidence_uid'];
                //     // let image_name = uid.replace('.', '_') + '.jpg';
                //     let image_name = uid.split('.').join('_') + '.jpg';

                //     let imageObj = {
                //         "image_name": image_name,
                //         "image_path": `${BASE_URL}/${smt_crop_name.charAt(0).toUpperCase() + smt_crop_name.slice(1)}/${image_name}`
                //     }

                //     get_morphologycal_incedence_data[j]['morphological_incidence_images'].push(imageObj);
                //     // END : Images 

                //     // console.log('get_morphologycal_incedence_data[j] : ', get_morphologycal_incedence_data[j]);

                //     morphologycal_incedence_data.push(get_morphologycal_incedence_data[j]);
                // }
            }));

            // for (let i = 0; i < getPrimaryPhenostageData.length; i++) {

            //     let primary_phenostage_id = '';
            //     let secondary_phenostage_id = '';

            //     if (getPrimaryPhenostageData[i].parent_id) {
            //         primary_phenostage_id = getPrimaryPhenostageData[i].parent_id;
            //         secondary_phenostage_id = getPrimaryPhenostageData[i]._id;
            //     } else {
            //         primary_phenostage_id = getPrimaryPhenostageData[i]._id;
            //         secondary_phenostage_id = '';
            //     }

            //     // Get Morphological Incedence of respective Crop and Phenostage
            //     // let get_morphologycal_incedence_data = await getCommonMIData(smt_crop_id, primary_phenostage_id, secondary_phenostage_id);

            //     let get_morphologycal_incedence_data = [];

            //     if (secondary_phenostage_id !== '') {
            //         get_morphologycal_incedence_data = await smtMorphologicalIncidenceModel.find({
            //             crop_id: { $eq: smt_crop_id },
            //             primary_phenostage_id,
            //             secondary_phenostage_id
            //         });
            //     } else {
            //         get_morphologycal_incedence_data = await smtMorphologicalIncidenceModel.find({
            //             crop_id: { $eq: smt_crop_id },
            //             primary_phenostage_id
            //         });
            //     }

            //     // ==============================================================================================
            //     // START : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
            //     // ==============================================================================================
            //     // Get Symtoms 
            //     let symptomsData = [];

            //     if (secondary_phenostage_id !== '') {
            //         symptomsData = await smtSymptomsModel.find({
            //             crop_id: smt_crop_id,
            //             primary_phenostage_id,
            //             secondary_phenostage_id
            //         });
            //     } else {
            //         symptomsData = await smtSymptomsModel.find({
            //             crop_id: smt_crop_id,
            //             primary_phenostage_id
            //         });
            //     }

            //     let getExternalInfluencersData = [];

            //     if (secondary_phenostage_id !== '') {
            //         getExternalInfluencersData = await smtExternalInfluencersModel.find({
            //             crop_id: smt_crop_id,
            //             primary_phenostage_id: secondary_phenostage_id
            //         });
            //     } else {
            //         getExternalInfluencersData = await smtExternalInfluencersModel.find({
            //             crop_id: smt_crop_id,
            //             primary_phenostage_id
            //         });
            //     }

            //     // console.log('getExternalInfluencersData : ', getExternalInfluencersData);
            //     // console.log('symptomsData : ', symptomsData);
            //     // return true;

            //     let resp_final_array = [];

            //     if (getExternalInfluencersData.length) {
            //         let temp_array = [];

            //         symptomsData.map((symptom, i) => {

            //             getExternalInfluencersData[0].external_influencers_data.season.map((season_element, j) => {
            //                 if (season_element.season_name == season) {

            //                     // console.log('1] season_element.season_name : ', season_element.season_name, 'AND season : ', season);

            //                     season_element.season_pest_data.map((pest_element, k) => {
            //                         // console.log('1] ', pest_element.primary_symptom_id, ' === ', symptom._id);
            //                         if (pest_element.primary_symptom_id == symptom._id) {
            //                             temp_array.push(pest_element);
            //                             // console.log('1] Matched!!!');
            //                         }
            //                     });

            //                     season_element.season_disease_data.map((disease_element, k) => {
            //                         // console.log('2] ', disease_element.primary_symptom_id, ' === ', symptom._id);
            //                         if (disease_element.primary_symptom_id == symptom._id) {
            //                             temp_array.push(disease_element);
            //                             // console.log('Matched!!!');
            //                         }
            //                     });
            //                 }
            //             });

            //             getExternalInfluencersData[0].external_influencers_data.duration.map((duration_element, j) => {
            //                 if (duration_element.duration_name == duration) {

            //                     duration_element.duration_pest_data.map((pest_element, k) => {
            //                         // console.log('3] ', pest_element.primary_symptom_id, ' === ', symptom._id);
            //                         if (pest_element.primary_symptom_id == symptom._id) {
            //                             temp_array.push(pest_element);
            //                             // console.log('Matched!!!');
            //                         }
            //                     });

            //                     duration_element.duration_disease_data.map((disease_element, k) => {
            //                         // console.log('4] ', disease_element.primary_symptom_id, ' === ', symptom._id);
            //                         if (disease_element.primary_symptom_id == symptom._id) {
            //                             temp_array.push(disease_element);
            //                             // console.log('Matched!!!');
            //                         }
            //                     });
            //                 }
            //             });
            //         });

            //         // =================================================================
            //         // Working Code
            //         // =================================================================
            //         let influencer_impact_array = temp_array.sort((firstItem, secondItem) => firstItem.influencer_impact - secondItem.influencer_impact);

            //         // console.log('influencer_impact_array : ', influencer_impact_array);


            //         let occurrence_possibility_array = influencer_impact_array.sort((firstItem, secondItem) => firstItem.occurrence_possibility - secondItem.occurrence_possibility);

            //         let final_sorted_array1 = occurrence_possibility_array.reverse();

            //         const final_sorted_array = final_sorted_array1.filter((obj, index) => {
            //             return index === final_sorted_array1.findIndex(o => obj.primary_symptom_name === o.primary_symptom_name);
            //         });
            //         // =================================================================
            //         // Working Code
            //         // =================================================================

            //         final_sorted_array.map((item, i) => {
            //             symptomsData.map((symptom, j) => {
            //                 // console.log('5] ', item.primary_symptom_id, ' == ', symptom._id);
            //                 if (item.primary_symptom_id == symptom._id) {
            //                     resp_final_array.push(symptom);
            //                     // console.log('Matched!!!');
            //                 }
            //             });
            //         });

            //         let temp_morphogical_dist_ids = [];
            //         let temp_morphogical_ids = [];

            //         resp_final_array.map((item) => {
            //             // check for morphogical ids is already exists in array or not

            //             // if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
            //             //     temp_morphogical_dist_ids.push(item.morphological_incidence_id);
            //             // }
            //             // temp_morphogical_ids.push(item.morphological_incidence_id);
            //             if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
            //                 // temp_morphogical_dist_ids.push(item.morphological_incidence_id);
            //                 temp_morphogical_ids.push(item.morphological_incidence_id);
            //             }

            //         });

            //         let temp_get_morphologycal_incedence_data = [];

            //         for (let mi_index = 0; mi_index < temp_morphogical_ids.length; mi_index++) {
            //             const mi_id = temp_morphogical_ids[mi_index];

            //             const mi_data = await smtMorphologicalIncidenceModel.find({
            //                 _id: mi_id
            //             });

            //             temp_get_morphologycal_incedence_data.push(mi_data[0]);
            //         }

            //         get_morphologycal_incedence_data = temp_get_morphologycal_incedence_data;

            //         // res.json({ final_sorted_array, resp_final_array, temp_morphogical_ids, get_morphologycal_incedence_data });
            //     }

            //     // console.log('get_morphologycal_incedence_data : ', get_morphologycal_incedence_data);
            //     // return true;


            //     // ==============================================================================================
            //     // END : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
            //     // ==============================================================================================     

            //     get_morphologycal_incedence_data.map((mi_item) => {
            //         // START : Localization
            //         if (language_type !== 'english' && mi_item.morphological_incidence_localization.length !== 0) {
            //             const current_req_loc_language = mi_item.morphological_incidence_localization.filter((val) => {
            //                 return val.language === language_type;
            //             })

            //             if (current_req_loc_language[0].data !== '') {
            //                 get_morphologycal_incedence_data[j]["morphological_incidence"] = current_req_loc_language[0].data;
            //             }
            //         }
            //         // END : Localization

            //         // START : Images 
            //         mi_item.morphological_incidence_images = [];
            //         let uid = mi_item.morphological_incidence_uid;
            //         let image_name = uid.split('.').join('_') + '.jpg';

            //         let imageObj = {
            //             "image_name": image_name,
            //             "image_path": `${BASE_URL}/${smt_crop_name.charAt(0).toUpperCase() + smt_crop_name.slice(1)}/${image_name}`
            //         };

            //         mi_item.morphological_incidence_images.push(imageObj);
            //         // END : Images 

            //         morphologycal_incedence_data.push(mi_item);
            //     })

            //     // for (let j = 0; j < get_morphologycal_incedence_data.length; j++) {

            //     //     // START : Localization
            //     //     if (language_type !== 'english' && get_morphologycal_incedence_data[j].morphological_incidence_localization.length !== 0) {

            //     //         const current_req_loc_language = get_morphologycal_incedence_data[j].morphological_incidence_localization.filter((val) => {
            //     //             return val.language === language_type;
            //     //         })

            //     //         if (current_req_loc_language[0].data !== '') {
            //     //             get_morphologycal_incedence_data[j]["morphological_incidence"] = current_req_loc_language[0].data;
            //     //         }
            //     //     }
            //     //     // END : Localization

            //     //     // START : Images 
            //     //     get_morphologycal_incedence_data[j]['morphological_incidence_images'] = [];

            //     //     let uid = get_morphologycal_incedence_data[j]['morphological_incidence_uid'];
            //     //     // let image_name = uid.replace('.', '_') + '.jpg';
            //     //     let image_name = uid.split('.').join('_') + '.jpg';

            //     //     let imageObj = {
            //     //         "image_name": image_name,
            //     //         "image_path": `${BASE_URL}/${smt_crop_name.charAt(0).toUpperCase() + smt_crop_name.slice(1)}/${image_name}`
            //     //     }

            //     //     get_morphologycal_incedence_data[j]['morphological_incidence_images'].push(imageObj);
            //     //     // END : Images 

            //     //     // console.log('get_morphologycal_incedence_data[j] : ', get_morphologycal_incedence_data[j]);

            //     //     morphologycal_incedence_data.push(get_morphologycal_incedence_data[j]);
            //     // }
            // }

            // console.log('morphologycal_incedence_data : ', morphologycal_incedence_data);
            // return true;

            const success_resp_object = {
                "success": true,
                "data": morphologycal_incedence_data
            };

            // ============================================================================
            // START : Code added by Prathamesh on 13082024 for Process Transaction
            // ============================================================================
            let prev_process_transaction_data = await manageProcesstransaction(identified_stress_number, app_crop_id, sowing_date, 1, req.body, success_resp_object, app_type);

            console.log('prev_process_transaction_data : ', prev_process_transaction_data);
            console.log('success : ', prev_process_transaction_data[0].success);

            // ============================================================================
            // END : Code added by Prathamesh on 13082024 for Process Transaction
            // ============================================================================

            // Update Process Transaction with response
            // const update_process_transaction = await smtProcessTransactionModel.updateOne({
            //     _id: process_one_transaction_id
            // }, {
            //     $set: {
            //         response_data: success_resp_object,
            //         updated_at: new Date().toISOString()
            //     }
            // });

            res.status(200).json({ success: true, step_number: 1, data: morphologycal_incedence_data, prev_process_transaction_data: prev_process_transaction_data[0].data, reference_id: prev_process_transaction_data[0].reference_id });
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

const getMIData_OLD_23022026 = async (req, res) => {

    let { identified_stress_number, app_crop_id, crop_type, crop_category, season, duration, variety, day, sowing_date, language_type, app_type, ...reqBody } = req.body;

    let crop_name = removeTrailingUnderscore(formatString(reqBody.crop)).toLowerCase();

    // const crop = crop_name.toLowerCase();
    const crop = crop_name;

    // res.json({ 'data1': reqBody.crop, 'data2': crop });
    // return false;

    let match = {
        'crop': { $eq: crop },
        // 'crop': { $eq: crop.toLowerCase() },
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

    // if (season) {
    //     match['season'] = { $eq: season };
    // }

    let normal_match_object = {
        $match: match
    };

    try {

        const cropData = await smtCropsModel.aggregate([
            normal_match_object
        ]);

        if (cropData.length) {
            const smt_crop_id = cropData[0]._id;
            const smt_crop_name = cropData[0].crop.split(' ').join('+');

            // ==============================================================================================
            // START : Code added by Prathamesh on 24072025 to get extented data from mysql for app_crop_id
            // ==============================================================================================
            // Get Crop Extented Data from mysql
            const [crop_extented_data] = await mysqlPool.query(`
                    select cfa_id, days from tbl_extension_alert_boxes where cfa_id = ${app_crop_id};
                `);

            let crop_extented_day = 0;

            if (crop_extented_data.length) {
                crop_extented_day = crop_extented_data[0].days;
            }
            // ==============================================================================================
            // END : Code added by Prathamesh on 24072025 to get extented data from mysql for app_crop_id
            // ==============================================================================================

            // find primary phenostage
            let getPrimaryPhenostageData = await smtPrimaryPhenostageModel.find({ crop_id: { $eq: smt_crop_id } });

            getPrimaryPhenostageData = await getActualPrimaryPhenostageData(getPrimaryPhenostageData, duration.toLowerCase(), day, crop_extented_day);

            // console.log('getPrimaryPhenostageData : ', getPrimaryPhenostageData);

            let morphologycal_incedence_data = [];

            await Promise.all(getPrimaryPhenostageData.map(async (ppd_item) => {
                let primary_phenostage_id = '';
                let secondary_phenostage_id = '';

                if (ppd_item.parent_id) {
                    primary_phenostage_id = ppd_item.parent_id;
                    secondary_phenostage_id = ppd_item._id;
                } else {
                    primary_phenostage_id = ppd_item._id;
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

                // ==============================================================================================
                // START : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
                // ==============================================================================================
                // Get Symtoms 
                let symptomsData = [];

                if (secondary_phenostage_id !== '') {
                    symptomsData = await smtSymptomsModel.find({
                        crop_id: smt_crop_id,
                        primary_phenostage_id,
                        secondary_phenostage_id
                    });
                } else {
                    symptomsData = await smtSymptomsModel.find({
                        crop_id: smt_crop_id,
                        primary_phenostage_id
                    });
                }

                let getExternalInfluencersData = [];

                if (secondary_phenostage_id !== '') {
                    getExternalInfluencersData = await smtExternalInfluencersModel.find({
                        crop_id: smt_crop_id,
                        primary_phenostage_id: secondary_phenostage_id
                    });
                } else {
                    getExternalInfluencersData = await smtExternalInfluencersModel.find({
                        crop_id: smt_crop_id,
                        primary_phenostage_id
                    });
                }

                // console.log('getExternalInfluencersData : ', getExternalInfluencersData);
                // console.log('symptomsData : ', symptomsData);
                // return true;

                let resp_final_array = [];

                if (getExternalInfluencersData.length) {
                    let temp_array = [];

                    symptomsData.map((symptom, i) => {

                        getExternalInfluencersData[0].external_influencers_data.season.map((season_element, j) => {
                            if (season_element.season_name == season) {

                                // console.log('1] season_element.season_name : ', season_element.season_name, 'AND season : ', season);

                                season_element.season_pest_data.map((pest_element, k) => {
                                    // console.log('1] ', pest_element.primary_symptom_id, ' === ', symptom._id);
                                    if (pest_element.primary_symptom_id == symptom._id) {
                                        temp_array.push(pest_element);
                                        // console.log('1] Matched!!!');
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

                    // =================================================================
                    // Working Code
                    // =================================================================
                    let influencer_impact_array = temp_array.sort((firstItem, secondItem) => firstItem.influencer_impact - secondItem.influencer_impact);

                    // console.log('influencer_impact_array : ', influencer_impact_array);


                    let occurrence_possibility_array = influencer_impact_array.sort((firstItem, secondItem) => firstItem.occurrence_possibility - secondItem.occurrence_possibility);

                    let final_sorted_array1 = occurrence_possibility_array.reverse();

                    const final_sorted_array = final_sorted_array1.filter((obj, index) => {
                        return index === final_sorted_array1.findIndex(o => obj.primary_symptom_name === o.primary_symptom_name);
                    });
                    // =================================================================
                    // Working Code
                    // =================================================================

                    final_sorted_array.map((item, i) => {
                        symptomsData.map((symptom, j) => {
                            // console.log('5] ', item.primary_symptom_id, ' == ', symptom._id);
                            if (item.primary_symptom_id == symptom._id) {
                                resp_final_array.push(symptom);
                                // console.log('Matched!!!');
                            }
                        });
                    });

                    let temp_morphogical_dist_ids = [];
                    let temp_morphogical_ids = [];

                    resp_final_array.map((item) => {
                        // check for morphogical ids is already exists in array or not

                        // if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
                        //     temp_morphogical_dist_ids.push(item.morphological_incidence_id);
                        // }
                        // temp_morphogical_ids.push(item.morphological_incidence_id);
                        if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
                            // temp_morphogical_dist_ids.push(item.morphological_incidence_id);
                            temp_morphogical_ids.push(item.morphological_incidence_id);
                        }

                    });

                    let temp_get_morphologycal_incedence_data = [];

                    for (let mi_index = 0; mi_index < temp_morphogical_ids.length; mi_index++) {
                        const mi_id = temp_morphogical_ids[mi_index];

                        const mi_data = await smtMorphologicalIncidenceModel.find({
                            _id: mi_id
                        });

                        temp_get_morphologycal_incedence_data.push(mi_data[0]);
                    }

                    get_morphologycal_incedence_data = temp_get_morphologycal_incedence_data;

                    // res.json({ final_sorted_array, resp_final_array, temp_morphogical_ids, get_morphologycal_incedence_data });
                }

                // console.log('get_morphologycal_incedence_data : ', get_morphologycal_incedence_data);
                // return true;


                // ==============================================================================================
                // END : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
                // ==============================================================================================     

                get_morphologycal_incedence_data.map((mi_item) => {
                    // START : Localization
                    if (language_type !== 'english' && mi_item.morphological_incidence_localization.length !== 0) {
                        const current_req_loc_language = mi_item.morphological_incidence_localization.filter((val) => {
                            return val.language === language_type;
                        })

                        if (current_req_loc_language[0].data !== '') {
                            // get_morphologycal_incedence_data[j]["morphological_incidence"] = current_req_loc_language[0].data;
                            mi_item.morphological_incidence = current_req_loc_language[0].data;
                        }
                    }
                    // END : Localization

                    // START : Images 
                    mi_item.morphological_incidence_images = [];
                    let uid = mi_item.morphological_incidence_uid;
                    let image_name = uid.split('.').join('_') + '.jpg';

                    let imageObj = {
                        "image_name": image_name,
                        "image_path": `${BASE_URL}/${smt_crop_name.charAt(0).toUpperCase() + smt_crop_name.slice(1)}/${image_name}`
                    };

                    mi_item.morphological_incidence_images.push(imageObj);
                    // END : Images 

                    morphologycal_incedence_data.push(mi_item);
                })

                // for (let j = 0; j < get_morphologycal_incedence_data.length; j++) {

                //     // START : Localization
                //     if (language_type !== 'english' && get_morphologycal_incedence_data[j].morphological_incidence_localization.length !== 0) {

                //         const current_req_loc_language = get_morphologycal_incedence_data[j].morphological_incidence_localization.filter((val) => {
                //             return val.language === language_type;
                //         })

                //         if (current_req_loc_language[0].data !== '') {
                //             get_morphologycal_incedence_data[j]["morphological_incidence"] = current_req_loc_language[0].data;
                //         }
                //     }
                //     // END : Localization

                //     // START : Images 
                //     get_morphologycal_incedence_data[j]['morphological_incidence_images'] = [];

                //     let uid = get_morphologycal_incedence_data[j]['morphological_incidence_uid'];
                //     // let image_name = uid.replace('.', '_') + '.jpg';
                //     let image_name = uid.split('.').join('_') + '.jpg';

                //     let imageObj = {
                //         "image_name": image_name,
                //         "image_path": `${BASE_URL}/${smt_crop_name.charAt(0).toUpperCase() + smt_crop_name.slice(1)}/${image_name}`
                //     }

                //     get_morphologycal_incedence_data[j]['morphological_incidence_images'].push(imageObj);
                //     // END : Images 

                //     // console.log('get_morphologycal_incedence_data[j] : ', get_morphologycal_incedence_data[j]);

                //     morphologycal_incedence_data.push(get_morphologycal_incedence_data[j]);
                // }
            }));

            // for (let i = 0; i < getPrimaryPhenostageData.length; i++) {

            //     let primary_phenostage_id = '';
            //     let secondary_phenostage_id = '';

            //     if (getPrimaryPhenostageData[i].parent_id) {
            //         primary_phenostage_id = getPrimaryPhenostageData[i].parent_id;
            //         secondary_phenostage_id = getPrimaryPhenostageData[i]._id;
            //     } else {
            //         primary_phenostage_id = getPrimaryPhenostageData[i]._id;
            //         secondary_phenostage_id = '';
            //     }

            //     // Get Morphological Incedence of respective Crop and Phenostage
            //     // let get_morphologycal_incedence_data = await getCommonMIData(smt_crop_id, primary_phenostage_id, secondary_phenostage_id);

            //     let get_morphologycal_incedence_data = [];

            //     if (secondary_phenostage_id !== '') {
            //         get_morphologycal_incedence_data = await smtMorphologicalIncidenceModel.find({
            //             crop_id: { $eq: smt_crop_id },
            //             primary_phenostage_id,
            //             secondary_phenostage_id
            //         });
            //     } else {
            //         get_morphologycal_incedence_data = await smtMorphologicalIncidenceModel.find({
            //             crop_id: { $eq: smt_crop_id },
            //             primary_phenostage_id
            //         });
            //     }

            //     // ==============================================================================================
            //     // START : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
            //     // ==============================================================================================
            //     // Get Symtoms 
            //     let symptomsData = [];

            //     if (secondary_phenostage_id !== '') {
            //         symptomsData = await smtSymptomsModel.find({
            //             crop_id: smt_crop_id,
            //             primary_phenostage_id,
            //             secondary_phenostage_id
            //         });
            //     } else {
            //         symptomsData = await smtSymptomsModel.find({
            //             crop_id: smt_crop_id,
            //             primary_phenostage_id
            //         });
            //     }

            //     let getExternalInfluencersData = [];

            //     if (secondary_phenostage_id !== '') {
            //         getExternalInfluencersData = await smtExternalInfluencersModel.find({
            //             crop_id: smt_crop_id,
            //             primary_phenostage_id: secondary_phenostage_id
            //         });
            //     } else {
            //         getExternalInfluencersData = await smtExternalInfluencersModel.find({
            //             crop_id: smt_crop_id,
            //             primary_phenostage_id
            //         });
            //     }

            //     // console.log('getExternalInfluencersData : ', getExternalInfluencersData);
            //     // console.log('symptomsData : ', symptomsData);
            //     // return true;

            //     let resp_final_array = [];

            //     if (getExternalInfluencersData.length) {
            //         let temp_array = [];

            //         symptomsData.map((symptom, i) => {

            //             getExternalInfluencersData[0].external_influencers_data.season.map((season_element, j) => {
            //                 if (season_element.season_name == season) {

            //                     // console.log('1] season_element.season_name : ', season_element.season_name, 'AND season : ', season);

            //                     season_element.season_pest_data.map((pest_element, k) => {
            //                         // console.log('1] ', pest_element.primary_symptom_id, ' === ', symptom._id);
            //                         if (pest_element.primary_symptom_id == symptom._id) {
            //                             temp_array.push(pest_element);
            //                             // console.log('1] Matched!!!');
            //                         }
            //                     });

            //                     season_element.season_disease_data.map((disease_element, k) => {
            //                         // console.log('2] ', disease_element.primary_symptom_id, ' === ', symptom._id);
            //                         if (disease_element.primary_symptom_id == symptom._id) {
            //                             temp_array.push(disease_element);
            //                             // console.log('Matched!!!');
            //                         }
            //                     });
            //                 }
            //             });

            //             getExternalInfluencersData[0].external_influencers_data.duration.map((duration_element, j) => {
            //                 if (duration_element.duration_name == duration) {

            //                     duration_element.duration_pest_data.map((pest_element, k) => {
            //                         // console.log('3] ', pest_element.primary_symptom_id, ' === ', symptom._id);
            //                         if (pest_element.primary_symptom_id == symptom._id) {
            //                             temp_array.push(pest_element);
            //                             // console.log('Matched!!!');
            //                         }
            //                     });

            //                     duration_element.duration_disease_data.map((disease_element, k) => {
            //                         // console.log('4] ', disease_element.primary_symptom_id, ' === ', symptom._id);
            //                         if (disease_element.primary_symptom_id == symptom._id) {
            //                             temp_array.push(disease_element);
            //                             // console.log('Matched!!!');
            //                         }
            //                     });
            //                 }
            //             });
            //         });

            //         // =================================================================
            //         // Working Code
            //         // =================================================================
            //         let influencer_impact_array = temp_array.sort((firstItem, secondItem) => firstItem.influencer_impact - secondItem.influencer_impact);

            //         // console.log('influencer_impact_array : ', influencer_impact_array);


            //         let occurrence_possibility_array = influencer_impact_array.sort((firstItem, secondItem) => firstItem.occurrence_possibility - secondItem.occurrence_possibility);

            //         let final_sorted_array1 = occurrence_possibility_array.reverse();

            //         const final_sorted_array = final_sorted_array1.filter((obj, index) => {
            //             return index === final_sorted_array1.findIndex(o => obj.primary_symptom_name === o.primary_symptom_name);
            //         });
            //         // =================================================================
            //         // Working Code
            //         // =================================================================

            //         final_sorted_array.map((item, i) => {
            //             symptomsData.map((symptom, j) => {
            //                 // console.log('5] ', item.primary_symptom_id, ' == ', symptom._id);
            //                 if (item.primary_symptom_id == symptom._id) {
            //                     resp_final_array.push(symptom);
            //                     // console.log('Matched!!!');
            //                 }
            //             });
            //         });

            //         let temp_morphogical_dist_ids = [];
            //         let temp_morphogical_ids = [];

            //         resp_final_array.map((item) => {
            //             // check for morphogical ids is already exists in array or not

            //             // if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
            //             //     temp_morphogical_dist_ids.push(item.morphological_incidence_id);
            //             // }
            //             // temp_morphogical_ids.push(item.morphological_incidence_id);
            //             if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
            //                 // temp_morphogical_dist_ids.push(item.morphological_incidence_id);
            //                 temp_morphogical_ids.push(item.morphological_incidence_id);
            //             }

            //         });

            //         let temp_get_morphologycal_incedence_data = [];

            //         for (let mi_index = 0; mi_index < temp_morphogical_ids.length; mi_index++) {
            //             const mi_id = temp_morphogical_ids[mi_index];

            //             const mi_data = await smtMorphologicalIncidenceModel.find({
            //                 _id: mi_id
            //             });

            //             temp_get_morphologycal_incedence_data.push(mi_data[0]);
            //         }

            //         get_morphologycal_incedence_data = temp_get_morphologycal_incedence_data;

            //         // res.json({ final_sorted_array, resp_final_array, temp_morphogical_ids, get_morphologycal_incedence_data });
            //     }

            //     // console.log('get_morphologycal_incedence_data : ', get_morphologycal_incedence_data);
            //     // return true;


            //     // ==============================================================================================
            //     // END : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
            //     // ==============================================================================================     

            //     get_morphologycal_incedence_data.map((mi_item) => {
            //         // START : Localization
            //         if (language_type !== 'english' && mi_item.morphological_incidence_localization.length !== 0) {
            //             const current_req_loc_language = mi_item.morphological_incidence_localization.filter((val) => {
            //                 return val.language === language_type;
            //             })

            //             if (current_req_loc_language[0].data !== '') {
            //                 get_morphologycal_incedence_data[j]["morphological_incidence"] = current_req_loc_language[0].data;
            //             }
            //         }
            //         // END : Localization

            //         // START : Images 
            //         mi_item.morphological_incidence_images = [];
            //         let uid = mi_item.morphological_incidence_uid;
            //         let image_name = uid.split('.').join('_') + '.jpg';

            //         let imageObj = {
            //             "image_name": image_name,
            //             "image_path": `${BASE_URL}/${smt_crop_name.charAt(0).toUpperCase() + smt_crop_name.slice(1)}/${image_name}`
            //         };

            //         mi_item.morphological_incidence_images.push(imageObj);
            //         // END : Images 

            //         morphologycal_incedence_data.push(mi_item);
            //     })

            //     // for (let j = 0; j < get_morphologycal_incedence_data.length; j++) {

            //     //     // START : Localization
            //     //     if (language_type !== 'english' && get_morphologycal_incedence_data[j].morphological_incidence_localization.length !== 0) {

            //     //         const current_req_loc_language = get_morphologycal_incedence_data[j].morphological_incidence_localization.filter((val) => {
            //     //             return val.language === language_type;
            //     //         })

            //     //         if (current_req_loc_language[0].data !== '') {
            //     //             get_morphologycal_incedence_data[j]["morphological_incidence"] = current_req_loc_language[0].data;
            //     //         }
            //     //     }
            //     //     // END : Localization

            //     //     // START : Images 
            //     //     get_morphologycal_incedence_data[j]['morphological_incidence_images'] = [];

            //     //     let uid = get_morphologycal_incedence_data[j]['morphological_incidence_uid'];
            //     //     // let image_name = uid.replace('.', '_') + '.jpg';
            //     //     let image_name = uid.split('.').join('_') + '.jpg';

            //     //     let imageObj = {
            //     //         "image_name": image_name,
            //     //         "image_path": `${BASE_URL}/${smt_crop_name.charAt(0).toUpperCase() + smt_crop_name.slice(1)}/${image_name}`
            //     //     }

            //     //     get_morphologycal_incedence_data[j]['morphological_incidence_images'].push(imageObj);
            //     //     // END : Images 

            //     //     // console.log('get_morphologycal_incedence_data[j] : ', get_morphologycal_incedence_data[j]);

            //     //     morphologycal_incedence_data.push(get_morphologycal_incedence_data[j]);
            //     // }
            // }

            // console.log('morphologycal_incedence_data : ', morphologycal_incedence_data);
            // return true;

            const success_resp_object = {
                "success": true,
                "data": morphologycal_incedence_data
            };

            // ============================================================================
            // START : Code added by Prathamesh on 13082024 for Process Transaction
            // ============================================================================
            let prev_process_transaction_data = await manageProcesstransaction(identified_stress_number, app_crop_id, sowing_date, 1, req.body, success_resp_object, app_type);

            console.log('prev_process_transaction_data : ', prev_process_transaction_data);
            console.log('success : ', prev_process_transaction_data[0].success);

            // ============================================================================
            // END : Code added by Prathamesh on 13082024 for Process Transaction
            // ============================================================================

            // Update Process Transaction with response
            // const update_process_transaction = await smtProcessTransactionModel.updateOne({
            //     _id: process_one_transaction_id
            // }, {
            //     $set: {
            //         response_data: success_resp_object,
            //         updated_at: new Date().toISOString()
            //     }
            // });

            res.status(200).json({ success: true, step_number: 1, data: morphologycal_incedence_data, prev_process_transaction_data: prev_process_transaction_data[0].data, reference_id: prev_process_transaction_data[0].reference_id });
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

// First API Call from Punit sir
const getMIData_OLD_05112024 = async (req, res) => {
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

    // if (season) {
    //     match['season'] = { $eq: season };
    // }

    let normal_match_object = {
        $match: match
    };

    try {

        // let prev_process_transaction_data = await getPreviousProcessTransaction(identified_stress_number, app_crop_id, sowing_date, 1);

        // // check for isExists Process Transaction
        // const chkIsExistsProcessTransaction = await smtProcessTransactionModel.find({
        //     identified_stress_number,
        //     app_crop_id,
        //     date: sowing_date,
        //     process_count: 1
        // });

        // let process_one_transaction_id = 0;

        // if (!chkIsExistsProcessTransaction.length) {
        //     // Track the Transaction record for Process 1
        //     const track_process_one = await smtProcessTransactionModel.create({
        //         identified_stress_number,
        //         app_crop_id,
        //         date: sowing_date,
        //         process_count: 1,
        //         request_parameters: req.body
        //     });

        //     process_one_transaction_id = track_process_one._id;
        // } else {
        //     process_one_transaction_id = chkIsExistsProcessTransaction[0]._id;

        //     // Update Request Parameters
        //     const updateRequestParameters = await smtProcessTransactionModel.updateOne({
        //         _id: process_one_transaction_id
        //     }, {
        //         request_parameters: req.body,
        //         updated_at: new Date().toISOString()
        //     });

        //     const deleteFurtherProcessTransaction = await deleteFurtherProcessTransactions(identified_stress_number, app_crop_id, sowing_date, 1);
        // }

        // console.log('normal_match_object : ', normal_match_object);


        const cropData = await smtCropsModel.aggregate([
            normal_match_object
        ]);

        // console.log('cropData : ', cropData);


        if (cropData.length) {
            const smt_crop_id = cropData[0]._id;
            const smt_crop_name = cropData[0].crop.split(' ').join('+');

            // find primary phenostage
            let getPrimaryPhenostageData = await smtPrimaryPhenostageModel.find({ crop_id: { $eq: smt_crop_id } });

            getPrimaryPhenostageData = await getActualPrimaryPhenostageData(getPrimaryPhenostageData, duration.toLowerCase(), day);

            // console.log('getPrimaryPhenostageData : ', getPrimaryPhenostageData);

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

                // console.log('get_morphologycal_incedence_data : ', get_morphologycal_incedence_data);

                // ==============================================================================================
                // START : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
                // ==============================================================================================
                // Get Symtoms 
                let symptomsData = [];

                if (secondary_phenostage_id !== '') {
                    symptomsData = await smtSymptomsModel.find({
                        crop_id: smt_crop_id,
                        primary_phenostage_id,
                        secondary_phenostage_id
                    });
                } else {
                    symptomsData = await smtSymptomsModel.find({
                        crop_id: smt_crop_id,
                        primary_phenostage_id
                    });
                }

                let getExternalInfluencersData = [];

                if (secondary_phenostage_id !== '') {
                    getExternalInfluencersData = await smtExternalInfluencersModel.find({
                        crop_id: smt_crop_id,
                        primary_phenostage_id: secondary_phenostage_id
                    });
                } else {
                    getExternalInfluencersData = await smtExternalInfluencersModel.find({
                        crop_id: smt_crop_id,
                        primary_phenostage_id
                    });
                }

                // console.log('getExternalInfluencersData : ', getExternalInfluencersData);
                // console.log('symptomsData : ', symptomsData);

                let resp_final_array = [];

                if (getExternalInfluencersData.length) {
                    let temp_array = [];

                    symptomsData.map((symptom, i) => {

                        getExternalInfluencersData[0].external_influencers_data.season.map((season_element, j) => {
                            if (season_element.season_name == season) {

                                // console.log('1] season_element.season_name : ', season_element.season_name, 'AND season : ', season);

                                season_element.season_pest_data.map((pest_element, k) => {
                                    // console.log('1] ', pest_element.primary_symptom_id, ' === ', symptom._id);
                                    if (pest_element.primary_symptom_id == symptom._id) {
                                        temp_array.push(pest_element);
                                        // console.log('1] Matched!!!');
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

                    // // res.json({ temp_array });

                    // const mapFromTempArray = new Map(
                    //     temp_array.map(c => [c.primary_symptom_id && c.primary_symptom_name, c])
                    // );

                    // // res.json({ temp_array });

                    // const uniqueTempArray = [...mapFromTempArray.values()];

                    // res.json({ temp_array, uniqueTempArray });

                    // let occurrence_possibility_array = uniqueTempArray.sort((firstItem, secondItem) => firstItem.occurrence_possibility - secondItem.occurrence_possibility);

                    // let influencer_impact_array = occurrence_possibility_array.sort((firstItem, secondItem) => firstItem.influencer_impact - secondItem.influencer_impact);

                    // let final_sorted_array = influencer_impact_array.reverse();

                    // =================================================================
                    // Working Code
                    // =================================================================
                    let influencer_impact_array = temp_array.sort((firstItem, secondItem) => firstItem.influencer_impact - secondItem.influencer_impact);

                    // console.log('influencer_impact_array : ', influencer_impact_array);


                    let occurrence_possibility_array = influencer_impact_array.sort((firstItem, secondItem) => firstItem.occurrence_possibility - secondItem.occurrence_possibility);

                    let final_sorted_array1 = occurrence_possibility_array.reverse();

                    const final_sorted_array = final_sorted_array1.filter((obj, index) => {
                        return index === final_sorted_array1.findIndex(o => obj.primary_symptom_name === o.primary_symptom_name);
                    });
                    // =================================================================
                    // Working Code
                    // =================================================================

                    // let influencer_impact_array = uniqueTempArray.sort((firstItem, secondItem) => firstItem.influencer_impact - secondItem.influencer_impact);

                    // let occurrence_possibility_array = influencer_impact_array.sort((firstItem, secondItem) => firstItem.occurrence_possibility - secondItem.occurrence_possibility);

                    // let final_sorted_array = occurrence_possibility_array.reverse();

                    // res.json({ temp_array, uniqueTempArray, final_sorted_array });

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

                    let temp_morphogical_dist_ids = [];
                    let temp_morphogical_ids = [];

                    resp_final_array.map((item) => {
                        // check for morphogical ids is already exists in array or not

                        // if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
                        //     temp_morphogical_dist_ids.push(item.morphological_incidence_id);
                        // }
                        // temp_morphogical_ids.push(item.morphological_incidence_id);
                        if (!temp_morphogical_ids.includes(item.morphological_incidence_id)) {
                            // temp_morphogical_dist_ids.push(item.morphological_incidence_id);
                            temp_morphogical_ids.push(item.morphological_incidence_id);
                        }

                    });

                    // let temp_morphogical_final_ids = [];

                    // temp_morphogical_dist_ids.map((item) => {
                    //     const itemCount = itemCounter(temp_morphogical_ids, item)

                    //     let temp_object = {
                    //         "count": itemCount,
                    //         "morphological_incidence_id": item
                    //     };
                    //     temp_morphogical_final_ids.push(temp_object);
                    // });

                    // temp_morphogical_final_ids = temp_morphogical_final_ids.sort((a, b) => a.count - b.count).reverse();

                    // res.json({ temp_morphogical_final_ids, temp_morphogical_dist_ids, temp_morphogical_ids });
                    // const mi_data = await smtMorphologicalIncidenceModel.find({
                    //     _id: { $in: temp_morphogical_ids }
                    // });

                    let temp_get_morphologycal_incedence_data = [];

                    // for (let mi_index = 0; mi_index < temp_morphogical_final_ids.length; mi_index++) {
                    //     const mi_id = temp_morphogical_final_ids[mi_index].morphological_incidence_id;

                    //     const mi_data = await smtMorphologicalIncidenceModel.find({
                    //         _id: mi_id
                    //     });

                    //     temp_get_morphologycal_incedence_data.push(mi_data[0]);
                    // }
                    for (let mi_index = 0; mi_index < temp_morphogical_ids.length; mi_index++) {
                        const mi_id = temp_morphogical_ids[mi_index];

                        const mi_data = await smtMorphologicalIncidenceModel.find({
                            _id: mi_id
                        });

                        temp_get_morphologycal_incedence_data.push(mi_data[0]);
                    }

                    get_morphologycal_incedence_data = temp_get_morphologycal_incedence_data;

                    // res.json({ final_sorted_array, resp_final_array, temp_morphogical_ids, get_morphologycal_incedence_data });
                }

                // ==============================================================================================
                // END : Code added by Prathamesh on 29072024 to get Morphological Incidence in specific order
                // ==============================================================================================                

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

                    // console.log('get_morphologycal_incedence_data[j] : ', get_morphologycal_incedence_data[j]);

                    morphologycal_incedence_data.push(get_morphologycal_incedence_data[j]);
                }
            }

            // console.log('morphologycal_incedence_data : ', morphologycal_incedence_data);

            const success_resp_object = {
                "success": true,
                "data": morphologycal_incedence_data
            };

            // ============================================================================
            // START : Code added by Prathamesh on 13082024 for Process Transaction
            // ============================================================================
            let prev_process_transaction_data = await manageProcesstransaction(identified_stress_number, app_crop_id, sowing_date, 1, req.body, success_resp_object);
            // ============================================================================
            // END : Code added by Prathamesh on 13082024 for Process Transaction
            // ============================================================================

            // Update Process Transaction with response
            // const update_process_transaction = await smtProcessTransactionModel.updateOne({
            //     _id: process_one_transaction_id
            // }, {
            //     $set: {
            //         response_data: success_resp_object,
            //         updated_at: new Date().toISOString()
            //     }
            // });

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

const itemCounter = (value, index) => {
    return value.filter((x) => x == index).length;
};

module.exports = {
    getMIData
};