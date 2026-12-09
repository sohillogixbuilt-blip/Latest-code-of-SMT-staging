// import mongoose from "mongoose"
// import { remarkModel } from '../models/index.js';
const { remarkModel } = require("../models/index.js");

const getSmtRemark = async (req, res) => {

    const { identified_stress_number, app_crop_id, sowing_date, crop_id } = req.body;

    let match = {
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

const getAllSmtRemark = async (req, res) => {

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

const createSmtRemark = async (req, res) => {

    // const {...reqBody } = req.body;
    const { identified_stress_number, app_crop_id, sowing_date, crop_id, face_direction, geo_tagging, additional_remark, file_remark, ...reqBody } = req.body;

    if (!req.files) {
        res.status(403).json({ success: false, error_message: "please upload a file" })
        return;
    }

    try {
        const files = req.files
        const media = files.map((val, i) => {
            return {
                type: val.mimetype,
                url: val.location,
                face_direction: face_direction[i],
                geo_tagging: geo_tagging[i],
                file_remark: file_remark[i]
            }
        })

        const final_object = {
            identified_stress_number,
            app_crop_id,
            sowing_date,
            crop_id,
            remark_with_images: media,
            additional_remark
        };

        const result = await remarkModel.create({ ...final_object });

        res.status(201).json({ success: true, data: result });

    } catch (error) {
        res.status(403).json({ success: false, error_message: error.message })
    }

}

module.exports = {
    getSmtRemark,
    createSmtRemark,
    getAllSmtRemark
};