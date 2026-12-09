const { smtProcessTransactionModel } = require("../models/index.js");
const moment = require('moment-timezone');
const { getReadableDateTime } = require("./common.js");

const getSmtUserTrack = async(req, res) => {
    const { identified_stress_number, app_crop_id, sowing_date } = req.body;

    let match = {
        'identified_stress_number': { $eq: identified_stress_number },
        'app_crop_id': { $eq: app_crop_id },
        'date': { $eq: sowing_date }
    };

    let normal_match_object = {
        $match: match
    };

    try {

        const smtProcessTransactionData = await smtProcessTransactionModel.aggregate([
            normal_match_object
        ]);

        res.status(200).json({ success: true, data: smtProcessTransactionData });

    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
    }
};

const getSmtProcessTransactionByCropId = async(req, res) => {
    const { app_crop_id, ...reqBody } = req.body;

    let match = {
        'app_crop_id': { $eq: app_crop_id }
    };

    let normal_match_object = {
        $match: match
    };

    try {

        const smtProcessTransactionData = await smtProcessTransactionModel.aggregate([
            normal_match_object
        ]);

        smtProcessTransactionData.map((item, i) => {
            item.created_at_readable = '';
            item.updated_at_readable = '';

            const currentTimeInKolkata = moment().tz('Asia/Kolkata').format('YYYY-MM-DD HH:mm:ss');
            item.created_at_readable = getReadableDateTime(item.created_at);
            item.updated_at_readable = getReadableDateTime(item.updated_at);
            // console.log('created_at_readable1 : ', created_at_readable1);
            // console.log('current_updated_date : ', current_updated_date);
        })


        res.status(200).json({ success: true, data: smtProcessTransactionData });

    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
    }
};

// GET APP-CROP-ID COUNT
const getSmtAppCropIdCount = async(req, res) => {
    try {

        const data = await smtProcessTransactionModel.aggregate([
            { $group: { _id: "$app_crop_id", count: { $sum: 1 } } },
            { $project: { _id: 0, app_crop_id: "$_id", count: 1 } }
        ]);

        res.status(200).json({ success: true, data });
        res.end();

    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
        res.end();
    }
};

module.exports = {
    getSmtUserTrack,
    getSmtProcessTransactionByCropId,
    getSmtAppCropIdCount
};