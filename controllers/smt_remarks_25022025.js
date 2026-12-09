// import mongoose from "mongoose"
// import { remarkModel } from '../models/index.js';
const { remarkModel } = require("../models/index.js");
const moment = require('moment-timezone');
const { getReadableDateTime } = require("./common.js");

const getSmtRemark = async(req, res) => {

    const { identified_stress_number, app_crop_id, sowing_date, crop_id, reference_id, app_type } = req.body;

    let match = {
        'reference_id': { $eq: reference_id },
        'app_type': { $eq: app_type },
        'identified_stress_number': { $eq: identified_stress_number },
        'app_crop_id': { $eq: app_crop_id },
        'sowing_date': { $eq: sowing_date },
        'crop_id': { $eq: crop_id }
    };

    let normal_match_object = {
        $match: match
    };

    try {
        let queryData = await remarkModel.aggregate([
            normal_match_object,
            {
                $lookup: {
                    "let": { "cropObjId": { $toObjectId: "$crop_id" } },
                    "from": "tbl_smt_crops",
                    "pipeline": [
                        { $match: { $expr: { $eq: ["$_id", "$$cropObjId"] } } }
                    ],
                    "as": "cropDetails"
                }
            }
        ]);

        res.status(201).json({ success: true, data: queryData });

    } catch (error) {
        res.status(404).json({ success: false, error_message: error.message });
    }

};

const getAllSmtRemark = async(req, res) => {

    const { crop_id, ...reqBody } = req.body;

    let match = {
        'crop_id': { $eq: crop_id }
    };

    let normal_match_object = {
        $match: match
    };

    try {

        if (crop_id !== 'all') {
            let queryData = await remarkModel.aggregate([
                normal_match_object,
                {
                    $lookup: {
                        "let": { "cropObjId": { $toObjectId: "$crop_id" } },
                        "from": "tbl_smt_crops",
                        "pipeline": [
                            { $match: { $expr: { $eq: ["$_id", "$$cropObjId"] } } }
                        ],
                        "as": "cropDetails"
                    }
                }
            ]);

            res.status(201).json({ success: true, data: queryData });
            res.end();
        } else {
            let queryData = await remarkModel.aggregate([{
                $lookup: {
                    "let": { "cropObjId": { $toObjectId: "$crop_id" } },
                    "from": "tbl_smt_crops",
                    "pipeline": [
                        { $match: { $expr: { $eq: ["$_id", "$$cropObjId"] } } }
                    ],
                    "as": "cropDetails"
                }
            }]);

            res.status(201).json({ success: true, data: queryData });
            res.end();
        }


    } catch (error) {
        res.status(404).json({ success: false, error_message: error.message });
        res.end();
    }

};

const createSmtRemark = async(req, res) => {

    // const {...reqBody } = req.body;
    const { identified_stress_number, app_crop_id, sowing_date, crop_id, face_direction, geo_tagging, additional_remark, file_remark, media_created_at, app_type, reference_id, ...reqBody } = req.body;

    // res.json({ identified_stress_number, app_crop_id, sowing_date, crop_id, face_direction, geo_tagging, additional_remark, file_remark, media_created_at, app_type, reference_id });
    // return true;

    if (!req.files) {
        res.status(403).json({ success: false, error_message: "please upload a file" })
        return;
    }

    try {
        const files = req.files
        // const media = files.map((val, i) => {
        //     return {
        //         type: val.mimetype,
        //         url: val.location,
        //         face_direction: face_direction[i],
        //         geo_tagging: geo_tagging[i],
        //         file_remark: file_remark[i],
        //         media_created_at: media_created_at[i]
        //     }
        // })

        const media = files.map((val, i) => {
            const isGeoTaggingString = typeof geo_tagging === "string";
            const isFaceDirectionString = typeof face_direction === "string";
            const isFileRemarkString = typeof file_remark === "string";
        
            return {
                type: val.mimetype,
                url: val.location,
                face_direction: isFaceDirectionString
                    ? face_direction // Use the string value
                    : Array.isArray(face_direction) && face_direction[i] !== undefined
                    ? face_direction[i] // Use the array value at index
                    : null, // Fallback if not found
                geo_tagging: isGeoTaggingString
                    ? geo_tagging
                    : Array.isArray(geo_tagging) && geo_tagging[i] !== undefined
                    ? geo_tagging[i]
                    : null,
                file_remark: isFileRemarkString
                    ? file_remark
                    : Array.isArray(file_remark) && file_remark[i] !== undefined
                    ? file_remark[i]
                    : null
            };
        });

        const currentTimeInKolkata = moment().tz('Asia/Kolkata').format('YYYY-MM-DD HH:mm:ss');
        const current_create_date = new Date();
        const created_at_readable = getReadableDateTime(current_create_date);

        const final_object = {
            app_type,
            reference_id,
            identified_stress_number,
            app_crop_id,
            sowing_date,
            crop_id,
            remark_with_images: media,
	    additional_remark,
            created_at_readable,
            created_at: currentTimeInKolkata
        };

        const result = await remarkModel.create({...final_object });

        res.status(201).json({ success: true, data: result });

    } catch (error) {
        res.status(403).json({ success: false, error_message: error.message })
    }

}

const getRemarksByAppCropId = async(req, res) => {
    const { app_crop_id } = req.params;

    let match = {
        'app_crop_id': { $eq: app_crop_id }
    };

    let normal_match_object = {
        $match: match
    };

    try {

        const smtUserRemarkDataByCropId = await remarkModel.aggregate([
            normal_match_object
        ]);

        smtUserRemarkDataByCropId.map((item, i) => {
            item.created_at_readable = '';
            item.updated_at_readable = '';

            const currentTimeInKolkata = moment().tz('Asia/Kolkata').format('YYYY-MM-DD HH:mm:ss');
            item.created_at_readable = getReadableDateTime(item.created_at);
            item.updated_at_readable = getReadableDateTime(item.updated_at);
            // console.log('created_at_readable1 : ', created_at_readable1);
            // console.log('current_updated_date : ', current_updated_date);
        })


        res.status(200).json({ success: true, data: smtUserRemarkDataByCropId });

    } catch (error) {
        res.status(404).json({ success: false, error_message: error.error_message });
    }
};

// GET APP-CROP-ID COUNT
const getSmtAppCropIdCount = async(req, res) => {
    try {

        const data = await remarkModel.aggregate([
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
    getSmtRemark,
    createSmtRemark,
    getAllSmtRemark,
    getRemarksByAppCropId,
    getSmtAppCropIdCount
};