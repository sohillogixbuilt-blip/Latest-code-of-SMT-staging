const csv = require('csvtojson');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const { smtCropsModel, smtPrimaryPhenostageModel } = require('../models/index.js');

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const PERENNIAL_DEFAULT_BASE_YEAR = 2024;

const MONTH_NAME_TO_NUMBER = {
    jan: 1, january: 1, janury: 1, janurary: 1, janaury: 1,
    feb: 2, february: 2, feburary: 2, febuary: 2, febrary: 2, februry: 2,
    mar: 3, march: 3,
    apr: 4, april: 4, aprial: 4, aprl: 4,
    may: 5,
    jun: 6, june: 6,
    jul: 7, july: 7,
    aug: 8, august: 8, agust: 8, augst: 8,
    sep: 9, sept: 9, september: 9, septmber: 9, septemper: 9, setember: 9, spetember: 9,
    oct: 10, october: 10, octobar: 10, octber: 10, octomber: 10,
    nov: 11, november: 11, novmber: 11, novembar: 11, novemebr: 11,
    dec: 12, december: 12, decmber: 12, decembar: 12, decemebr: 12
};

function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Parse month inputs like "June", "Nov", "Feburary", "6", "June 2022", or "2022-06"
 * into numeric month (1-12) and optional explicit 4-digit year.
 */
function parseMonthInfo(value) {
    if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 12) {
        return { month: value, explicitYear: null };
    }

    const raw = String(value ?? '').trim();
    if (!raw) {
        return { month: null, explicitYear: null };
    }

    if (/^\d{1,2}$/.test(raw)) {
        const num = parseInt(raw, 10);
        return { month: num >= 1 && num <= 12 ? num : null, explicitYear: null };
    }

    const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?$/);
    if (isoMatch) {
        const explicitYear = parseInt(isoMatch[1], 10);
        const month = parseInt(isoMatch[2], 10);
        return { month: month >= 1 && month <= 12 ? month : null, explicitYear };
    }

    const monthYearMatch = raw.match(/^(\d{1,2})[-/](\d{4})$/);
    if (monthYearMatch) {
        const month = parseInt(monthYearMatch[1], 10);
        const explicitYear = parseInt(monthYearMatch[2], 10);
        return { month: month >= 1 && month <= 12 ? month : null, explicitYear };
    }

    const yearMatch = raw.match(/\b(19\d{2}|20\d{2}|21\d{2})\b/);
    const explicitYear = yearMatch ? parseInt(yearMatch[1], 10) : null;

    const alphaTokens = raw.toLowerCase().match(/[a-z]+/g) || [];
    let month = null;
    for (const token of alphaTokens) {
        if (MONTH_NAME_TO_NUMBER[token]) {
            month = MONTH_NAME_TO_NUMBER[token];
            break;
        }
        if (token.length >= 3 && MONTH_NAME_TO_NUMBER[token.slice(0, 3)]) {
            month = MONTH_NAME_TO_NUMBER[token.slice(0, 3)];
            break;
        }
    }

    return { month, explicitYear };
}

function parseOptionalInt(value) {
    if (value === undefined || value === null) return null;
    const trimmed = String(value).trim();
    if (!trimmed || !/^-?\d+$/.test(trimmed)) return null;
    return parseInt(trimmed, 10);
}

function parseLoopFlag(value) {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value === 1;
    const normalized = String(value ?? '').trim().toLowerCase();
    return ['yes', 'y', 'true', '1'].includes(normalized);
}

function parseBooleanFlag(value) {
    return parseLoopFlag(value);
}

/**
 * Track cumulative UTC calendar days across sequential perennial phenostage rows.
 */
function createPerennialTimelineTracker() {
    let globalStartDate = null;
    let cursorDate = null;
    let currentCumulativeDays = 0;

    return {
        next(row) {
            const year = parseOptionalInt(row.year);
            const startInfo = parseMonthInfo(row.start_month);
            const endInfo = parseMonthInfo(row.end_month);
            const loop = parseLoopFlag(row.loop);

            let durationInMonths = parseOptionalInt(row.duration_in_months);
            if (durationInMonths === null) {
                if (startInfo.month !== null && endInfo.month !== null) {
                    durationInMonths = ((endInfo.month - startInfo.month + 12) % 12) + 1;
                } else {
                    durationInMonths = 0;
                }
            }

            let startDay = currentCumulativeDays;
            let endDay = currentCumulativeDays;

            if (durationInMonths > 0) {
                if (startInfo.month !== null) {
                    let phaseStart;
                    if (startInfo.explicitYear !== null) {
                        phaseStart = new Date(Date.UTC(startInfo.explicitYear, startInfo.month - 1, 1));
                        if (globalStartDate === null) {
                            globalStartDate = phaseStart;
                        }
                    } else if (cursorDate === null || globalStartDate === null) {
                        phaseStart = new Date(Date.UTC(PERENNIAL_DEFAULT_BASE_YEAR, startInfo.month - 1, 1));
                        globalStartDate = phaseStart;
                    } else {
                        const cursorYear = cursorDate.getUTCFullYear();
                        const cursorMonth = cursorDate.getUTCMonth() + 1;
                        if (startInfo.month === cursorMonth) {
                            phaseStart = new Date(cursorDate.getTime());
                        } else if (startInfo.month > cursorMonth) {
                            phaseStart = new Date(Date.UTC(cursorYear, startInfo.month - 1, 1));
                        } else {
                            phaseStart = new Date(Date.UTC(cursorYear + 1, startInfo.month - 1, 1));
                        }
                    }

                    const phaseEnd = new Date(phaseStart.getTime());
                    phaseEnd.setUTCMonth(phaseEnd.getUTCMonth() + durationInMonths);

                    startDay = Math.round((phaseStart.getTime() - globalStartDate.getTime()) / MS_PER_DAY);
                    const totalDaysSinceStart = Math.round((phaseEnd.getTime() - globalStartDate.getTime()) / MS_PER_DAY);
                    endDay = totalDaysSinceStart - 1;
                    currentCumulativeDays = totalDaysSinceStart;
                    cursorDate = phaseEnd;
                } else if (cursorDate !== null && globalStartDate !== null) {
                    const phaseEnd = new Date(cursorDate.getTime());
                    phaseEnd.setUTCMonth(phaseEnd.getUTCMonth() + durationInMonths);
                    const totalDaysSinceStart = Math.round((phaseEnd.getTime() - globalStartDate.getTime()) / MS_PER_DAY);
                    endDay = totalDaysSinceStart - 1;
                    currentCumulativeDays = totalDaysSinceStart;
                    cursorDate = phaseEnd;
                } else {
                    endDay = startDay + (durationInMonths * 30) - 1;
                    currentCumulativeDays = endDay + 1;
                }
            } else if (startInfo.month !== null && globalStartDate === null) {
                const startYear = startInfo.explicitYear !== null ? startInfo.explicitYear : PERENNIAL_DEFAULT_BASE_YEAR;
                globalStartDate = new Date(Date.UTC(startYear, startInfo.month - 1, 1));
                cursorDate = new Date(globalStartDate.getTime());
            }

            return {
                year,
                start_month: startInfo.month,
                end_month: endInfo.month,
                duration_in_months: durationInMonths,
                loop,
                duration_data: [
                    {
                        duration: 'short',
                        duration_uid: 'SD',
                        duration_keywords: '',
                        start: startDay,
                        end: endDay,
                        tharmal_days: 0,
                        tharmal_units: 0
                    }
                ]
            };
        }
    };
}

function isValidDurationDay(val) {
    if (val === null || val === undefined || val === '') return false;
    const num = Number(val);
    return Number.isFinite(num) && num >= 0;
}

function hasValidDurationData(durationData) {
    if (!Array.isArray(durationData) || durationData.length === 0) {
        return false;
    }
    const primaryEntry = durationData.find((d) => String(d?.duration || '').toLowerCase() === 'short') || durationData[0];
    if (!primaryEntry) return false;
    if (!isValidDurationDay(primaryEntry.start) || !isValidDurationDay(primaryEntry.end)) {
        return false;
    }
    return Number(primaryEntry.end) >= Number(primaryEntry.start);
}

async function applyBackfillToMatch({ doc, matchedBy, perennialMeta, dryRun }) {
    const needsDurationRepair = !hasValidDurationData(doc.duration_data);
    const updateFields = {
        year: perennialMeta.year,
        start_month: perennialMeta.start_month,
        end_month: perennialMeta.end_month,
        duration_in_months: perennialMeta.duration_in_months,
        loop: perennialMeta.loop
    };

    if (needsDurationRepair) {
        updateFields.duration_data = perennialMeta.duration_data;
    }

    let dbMatched = 0;
    let dbModified = 0;

    if (!dryRun) {
        // Bypass Mongoose strict schema filtering so writes still persist if the server's
        // model schema has not been restarted/updated with the perennial month fields.
        const writeResult = await smtPrimaryPhenostageModel.updateOne(
            { _id: doc._id },
            { $set: updateFields },
            { strict: false }
        );
        const modifiedRaw = writeResult
            ? (writeResult.modifiedCount !== undefined ? writeResult.modifiedCount : writeResult.nModified)
            : 0;
        const matchedRaw = writeResult
            ? (writeResult.matchedCount !== undefined ? writeResult.matchedCount : writeResult.n)
            : undefined;
        dbModified = Number(modifiedRaw) || 0;
        dbMatched = matchedRaw !== undefined ? (Number(matchedRaw) || 0) : (dbModified > 0 ? 1 : 0);
    }

    return {
        _id: String(doc._id),
        ...(doc.acz_id !== undefined ? { acz_id: doc.acz_id } : {}),
        phenostage: doc.phenostage,
        phenostage_uid: doc.phenostage_uid,
        matched_by: matchedBy,
        repaired_duration_data: needsDurationRepair,
        db_matched: dryRun ? null : dbMatched,
        db_modified: dryRun ? null : dbModified,
        applied_fields: updateFields
    };
}

function isPrimaryDoc(doc) {
    return doc.parent_id === null || doc.parent_id === undefined || doc.parent_id === '';
}

function normalizeStageName(value) {
    return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Find ALL unmatched DB documents for a CSV row (supporting multiple ACZs per crop_id).
 * Matches by normalized phenostage name first, and falls back to phenostage_uid when unique in the CSV.
 */
function findMatchingExistingDocs(candidates, matchedIds, normalizedName, normalizedUid, allowUidFallback = true) {
    const unmatched = candidates.filter((doc) => !matchedIds.has(String(doc._id)));
    const matches = [];
    const seenInRow = new Set();

    if (normalizedName) {
        for (const doc of unmatched) {
            if (normalizeStageName(doc.phenostage) === normalizedName) {
                seenInRow.add(String(doc._id));
                matches.push({ doc, matchedBy: 'phenostage' });
            }
        }
    }

    if (normalizedUid && (matches.length === 0 || allowUidFallback)) {
        for (const doc of unmatched) {
            const docId = String(doc._id);
            if (!seenInRow.has(docId) && String(doc.phenostage_uid || '').trim().toLowerCase() === normalizedUid) {
                seenInRow.add(docId);
                matches.push({ doc, matchedBy: 'phenostage_uid' });
            }
        }
    }

    return matches;
}

async function resolveCrop({ crop_id, crop_name }) {
    if (crop_id) {
        if (!mongoose.Types.ObjectId.isValid(crop_id)) {
            const err = new Error('Invalid crop_id format');
            err.statusCode = 400;
            throw err;
        }
        const crop = await smtCropsModel.findById(crop_id);
        return crop || null;
    }

    if (crop_name) {
        const trimmedName = String(crop_name).trim();
        const slugName = trimmedName.replace(/[^a-zA-Z0-9]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
        const exactPattern = new RegExp(`^${escapeRegExp(trimmedName)}$`, 'i');
        const slugPattern = new RegExp(`^${escapeRegExp(slugName)}$`, 'i');
        const matches = await smtCropsModel.find({
            $or: [
                { crop: { $regex: exactPattern } },
                { crop: { $regex: slugPattern } },
                { crop_display_name: { $regex: exactPattern } }
            ]
        });
        return matches.length ? matches[0] : null;
    }

    return null;
}

async function applyMatchedEntries({ matchedEntries, matchedIds, perennialMeta, dryRun }) {
    for (const { doc } of matchedEntries) {
        matchedIds.add(String(doc._id));
    }

    const reports = await Promise.all(
        matchedEntries.map(({ doc, matchedBy }) =>
            applyBackfillToMatch({
                doc,
                matchedBy,
                perennialMeta,
                dryRun
            })
        )
    );

    const repairedCount = reports.filter((r) => r.repaired_duration_data).length;
    const dbMatchedCount = dryRun ? 0 : reports.reduce((sum, r) => sum + (r.db_matched || 0), 0);
    const dbModifiedCount = dryRun ? 0 : reports.reduce((sum, r) => sum + (r.db_modified || 0), 0);
    return { reports, repairedCount, dbMatchedCount, dbModifiedCount };
}

/**
 * Backfill missing perennial fields (year, start_month, end_month, duration_in_months, loop)
 * onto existing tbl_smt_primary_phenostages documents without inserting, deleting, or changing _ids.
 * Repairs duration_data only when missing/empty or containing NaN/non-numeric start/end.
 */
async function backfillPerennialPhenostages({ crop_id, crop_name, csvPath, dryRun = false }) {
    if (!csvPath || !fs.existsSync(csvPath)) {
        const err = new Error('CSV file not found');
        err.statusCode = 400;
        throw err;
    }

    if (!crop_id && !crop_name) {
        const err = new Error('crop_id or crop_name is required');
        err.statusCode = 400;
        throw err;
    }

    const cropData = await resolveCrop({ crop_id, crop_name });
    if (!cropData) {
        const err = new Error('Crop not found');
        err.statusCode = 404;
        throw err;
    }

    const cropType = (cropData.crop_type || '').trim().toLowerCase();
    if (cropType !== 'perennial') {
        const err = new Error(`Backfill is only supported for perennial crops (found: ${cropData.crop_type || 'unknown'})`);
        err.statusCode = 400;
        throw err;
    }

    const resolvedCropId = String(cropData._id);
    const csvRows = await csv().fromFile(csvPath);
    const existingDocs = await smtPrimaryPhenostageModel.find({ crop_id: { $eq: resolvedCropId } });

    const primaryCandidates = existingDocs.filter(isPrimaryDoc);
    const matchedIds = new Set();
    const updatedDocs = [];
    const unmatchedCsvRows = [];

    // Count UID occurrences across CSV rows so UID fallback stays unambiguous when different stages share a UID
    const mainUidCounts = new Map();
    const subUidCounts = new Map();
    for (const row of csvRows) {
        const mu = (row.phenostage_uid || '').trim().toLowerCase();
        const su = (row.sub_phenostage_uid || '').trim().toLowerCase();
        if (mu) mainUidCounts.set(mu, (mainUidCounts.get(mu) || 0) + 1);
        if (su) subUidCounts.set(su, (subUidCounts.get(su) || 0) + 1);
    }

    let repairedDurationCount = 0;
    let dbMatchedCount = 0;
    let dbModifiedCount = 0;
    let lastMatchedPrimaryIds = [];
    let lastPerennialMeta = null;
    const timelineTracker = createPerennialTimelineTracker();

    for (let i = 0; i < csvRows.length; i++) {
        const row = csvRows[i];
        const mainName = normalizeStageName(row.phenostage);
        const mainUid = (row.phenostage_uid || '').trim().toLowerCase();
        const subName = normalizeStageName(row.sub_phenostage);
        const subUid = (row.sub_phenostage_uid || '').trim().toLowerCase();

        if (!mainName && !subName) {
            continue;
        }

        let rowPerennialMeta = null;
        if (mainName) {
            rowPerennialMeta = timelineTracker.next(row);
            lastPerennialMeta = rowPerennialMeta;

            const allowUidFallback = mainUid ? mainUidCounts.get(mainUid) === 1 : false;
            const matchedEntries = findMatchingExistingDocs(
                primaryCandidates,
                matchedIds,
                mainName,
                mainUid,
                allowUidFallback
            );

            if (!matchedEntries.length) {
                lastMatchedPrimaryIds = [];
                unmatchedCsvRows.push({
                    row_index: i + 1,
                    phenostage: mainName,
                    phenostage_uid: (row.phenostage_uid || '').trim(),
                    sub_phenostage: subName || null,
                    reason: 'No matching existing primary phenostage document found'
                });
            } else {
                lastMatchedPrimaryIds = matchedEntries.map(({ doc }) => String(doc._id));
                const {
                    reports,
                    repairedCount,
                    dbMatchedCount: matchedInStep,
                    dbModifiedCount: modifiedInStep
                } = await applyMatchedEntries({
                    matchedEntries,
                    matchedIds,
                    perennialMeta: rowPerennialMeta,
                    dryRun
                });
                repairedDurationCount += repairedCount;
                dbMatchedCount += matchedInStep;
                dbModifiedCount += modifiedInStep;
                updatedDocs.push(...reports);
            }
        }

        if (subName) {
            if (!lastMatchedPrimaryIds.length) {
                unmatchedCsvRows.push({
                    row_index: i + 1,
                    phenostage: mainName || null,
                    phenostage_uid: (row.phenostage_uid || '').trim() || null,
                    sub_phenostage: subName,
                    reason: 'Parent primary phenostage was not matched in existing DB'
                });
                continue;
            }

            const hasOwnSchedule = Boolean(
                String(row.start_month ?? '').trim() ||
                String(row.end_month ?? '').trim() ||
                String(row.duration_in_months ?? '').trim()
            );
            const subPerennialMeta = rowPerennialMeta || (hasOwnSchedule || !lastPerennialMeta ? timelineTracker.next(row) : lastPerennialMeta);
            const parentIdSet = new Set(lastMatchedPrimaryIds);
            const subCandidates = existingDocs.filter(
                (doc) => !isPrimaryDoc(doc) && parentIdSet.has(String(doc.parent_id))
            );

            const allowSubUidFallback = subUid ? subUidCounts.get(subUid) === 1 : false;
            const matchedSubEntries = findMatchingExistingDocs(
                subCandidates,
                matchedIds,
                subName,
                subUid,
                allowSubUidFallback
            );

            if (!matchedSubEntries.length) {
                unmatchedCsvRows.push({
                    row_index: i + 1,
                    phenostage: mainName || null,
                    phenostage_uid: (row.sub_phenostage_uid || '').trim(),
                    sub_phenostage: subName,
                    reason: 'No matching existing sub-phenostage document found'
                });
            } else {
                const {
                    reports,
                    repairedCount,
                    dbMatchedCount: matchedInStep,
                    dbModifiedCount: modifiedInStep
                } = await applyMatchedEntries({
                    matchedEntries: matchedSubEntries,
                    matchedIds,
                    perennialMeta: subPerennialMeta,
                    dryRun
                });
                repairedDurationCount += repairedCount;
                dbMatchedCount += matchedInStep;
                dbModifiedCount += modifiedInStep;
                updatedDocs.push(...reports);
            }
        }
    }

    const unmatchedDbDocs = existingDocs
        .filter((doc) => !matchedIds.has(String(doc._id)))
        .map((doc) => ({
            _id: String(doc._id),
            ...(doc.acz_id !== undefined ? { acz_id: doc.acz_id } : {}),
            phenostage: doc.phenostage,
            phenostage_uid: doc.phenostage_uid,
            parent_id: doc.parent_id ?? null
        }));

    return {
        status: 200,
        success: true,
        dry_run: dryRun,
        message: dryRun
            ? 'Dry run completed — no database documents were modified'
            : 'Perennial phenostages backfill completed',
        crop: {
            _id: resolvedCropId,
            crop: cropData.crop,
            crop_type: cropData.crop_type
        },
        summary: {
            total_csv_rows: csvRows.length,
            existing_db_docs: existingDocs.length,
            matched_count: updatedDocs.length,
            updated_count: dryRun ? 0 : dbMatchedCount,
            db_matched_count: dryRun ? 0 : dbMatchedCount,
            db_modified_count: dryRun ? 0 : dbModifiedCount,
            repaired_duration_count: repairedDurationCount,
            unmatched_csv_count: unmatchedCsvRows.length,
            unmatched_db_count: unmatchedDbDocs.length
        },
        updated_docs: updatedDocs,
        unmatched_csv_rows: unmatchedCsvRows,
        unmatched_db_docs: unmatchedDbDocs
    };
}

/**
 * Express route handler: POST multipart/form-data with `file`, `crop_id` (or `crop_name`), optional `dry_run`.
 */
const backfillPerennialPhenostagesCsv = async (req, res) => {
    try {
        if (!req.file || !req.file.path) {
            return res.status(400).json({ success: false, error_message: 'CSV file is required' });
        }

        const { crop_id, crop_name, crop, dry_run } = req.body;
        const result = await backfillPerennialPhenostages({
            crop_id,
            crop_name: crop_name || crop,
            csvPath: req.file.path,
            dryRun: parseBooleanFlag(dry_run)
        });

        return res.status(200).json(result);
    } catch (error) {
        const statusCode = error.statusCode || 400;
        return res.status(statusCode).json({
            success: false,
            error_message: error.errorMessage || error.message
        });
    }
};

function parseCliArgs(argv) {
    const args = { dryRun: false };
    const positionals = [];

    for (let i = 0; i < argv.length; i++) {
        const token = argv[i];
        if (token === '--crop-id' && argv[i + 1]) {
            args.cropId = argv[++i];
        } else if ((token === '--crop' || token === '--crop-name') && argv[i + 1]) {
            args.cropName = argv[++i];
        } else if (token === '--csv' && argv[i + 1]) {
            args.csvPath = argv[++i];
        } else if (token === '--dry-run') {
            args.dryRun = true;
        } else if (!token.startsWith('--')) {
            positionals.push(token);
        }
    }

    if (!args.cropId && !args.cropName && positionals[0]) {
        const target = positionals[0];
        if (/^[a-f0-9]{24}$/i.test(target)) {
            args.cropId = target;
        } else {
            args.cropName = target;
        }
    }

    if (!args.csvPath && positionals[1]) {
        args.csvPath = positionals[1];
    }

    return args;
}

async function runCli() {
    dotenv.config({ path: path.resolve(__dirname, '../.env') });

    const { cropId, cropName, csvPath, dryRun } = parseCliArgs(process.argv.slice(2));
    if ((!cropId && !cropName) || !csvPath) {
        console.error(
            'Usage: node controllers/backfillPerennialPhenostages.js --crop-id <id> --csv <path> [--dry-run]\n' +
            '   or: node controllers/backfillPerennialPhenostages.js --crop <crop_name> --csv <path> [--dry-run]'
        );
        process.exit(1);
    }

    const connectionUrl = process.env.CONNECTION_URL;
    if (!connectionUrl) {
        console.error('CONNECTION_URL is missing in environment/.env');
        process.exit(1);
    }

    try {
        await mongoose.connect(connectionUrl, { useNewUrlParser: true, useUnifiedTopology: true });
        const result = await backfillPerennialPhenostages({
            crop_id: cropId,
            crop_name: cropName,
            csvPath: path.resolve(process.cwd(), csvPath),
            dryRun
        });
        console.log(JSON.stringify(result, null, 2));
    } catch (err) {
        console.error('Backfill failed:', err.message);
        process.exitCode = 1;
    } finally {
        await mongoose.connection.close();
    }
}

if (require.main === module) {
    runCli();
}

module.exports = {
    backfillPerennialPhenostages,
    backfillPerennialPhenostagesCsv,
    createPerennialTimelineTracker,
    escapeRegExp,
    hasValidDurationData,
    parseLoopFlag,
    parseMonthInfo,
    parseOptionalInt
};
