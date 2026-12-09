// import mongoose from "mongoose"
// import { remarkModel } from '../models/index.js';
const path = require('path');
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

const mimeMap = {
    // Audio
    "audio/x-m4a": "audio/m4a",
    "audio/m4a": "audio/m4a",
    "audio/x-aac": "audio/aac",
    // Video
    "video/quicktime": "video/mov",
    "video/x-msvideo": "video/avi",
    // Image (Aksar images clean aati hain, par safety ke liye)
    "image/x-png": "image/png"
};

const createSmtRemark = async(req, res) => {

    // const {...reqBody } = req.body;
    const { identified_stress_number, app_crop_id, sowing_date, crop_id, face_direction, geo_tagging, additional_remark, file_remark, media_created_at, app_type, reference_id, general_remarks='[{"text_value": ""}]', is_intercrop, crop_name, ...reqBody } = req.body;

    // res.json({ identified_stress_number, app_crop_id, sowing_date, crop_id, face_direction, geo_tagging, additional_remark, file_remark, media_created_at, app_type, reference_id });
    // return true;

    if (!req.files) {
        res.status(403).json({ success: false, error_message: "please upload a file" })
        return;
    }

    try {

        // 🔹 Extract `remark_with_images` files
        const filesArray = req.files["remark_with_images"] || [];
        const audioFiles = req.files['general_remarks_audio_0'] || []; // Array of audio files

        const files = req.files
        
        const media = filesArray
            .filter(file => file.fieldname === 'remark_with_images')
            .map((val, i) => {
            const isGeoTaggingString = typeof geo_tagging === "string";
            const isFaceDirectionString = typeof face_direction === "string";
            const isFileRemarkString = typeof file_remark === "string";

            let cleanMimeType = mimeMap[val.mimetype] || val.mimetype;
            let fileExt = path.extname(val.originalname).toLowerCase();
        
            return {
                type: cleanMimeType,
                url: val.location,
                extension: fileExt,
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

        // ✅ Process `general_remarks` with audio
        const generalRemarksArray = [];
        if (general_remarks) {
            const parsedGeneralRemarks = JSON.parse(general_remarks);

            parsedGeneralRemarks.forEach((remark, index) => {
                // Get the corresponding audio file for this remark
                const audioFile = audioFiles[index] || null;

                // let cleanMimeType = audioFile ? audioFile.mimetype : null;
                // if (cleanMimeType === "audio/x-m4a") {
                //     cleanMimeType = "audio/m4a"; // "x-m4a" ko "m4a" mein badal diya
                // }

                let cleanMimeType1 = audioFile ? (mimeMap[audioFile.mimetype] || audioFile.mimetype) : null;
                let audioExt = audioFile ? path.extname(audioFile.originalname).toLowerCase() : null;
                
                // Handle x-m4a extension override if needed
                if (cleanMimeType1 === "audio/m4a" && audioExt === ".x-m4a") audioExt = ".m4a";

                generalRemarksArray.push({
                    text_value: remark.text_value,
                    audio: audioFile ? { 
                        type: cleanMimeType1, // Updated clean mimetype
                        url: audioFile.location,
                        extension: audioExt 
                    } : null
                });
            });
        }  else if (audioFiles.length > 0) {
            audioFiles.forEach((file) => {

                // let cleanMimeType = file.mimetype === "audio/x-m4a" ? "audio/m4a" : file.mimetype;
                let cleanMimeType2 = mimeMap[file.mimetype] || file.mimetype;
                let audioExt = path.extname(file.originalname).toLowerCase();

                generalRemarksArray.push({
                    text_value: "",
                    audio: {
                        type: cleanMimeType2,
                        url: file.location,
                        extension: audioExt
                    }
                });
            });
        }

    // res.json({general_remarks, generalRemarksArray});
    // return false;

    const currentTimeInKolkata = moment().tz('Asia/Kolkata').format('YYYY-MM-DD HH:mm:ss');
        const current_create_date = new Date();
        const created_at_readable = getReadableDateTime(current_create_date);

        const final_object = {
            app_type,
            reference_id,
            identified_stress_number,
            app_crop_id,
            is_intercrop, 
            crop_name,
            sowing_date,
            crop_id,
            remark_with_images: media,
            general_remarks: generalRemarksArray,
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

const createSmtRemark_OLD_11022026 = async(req, res) => {

    const { identified_stress_number, app_crop_id, sowing_date, crop_id, face_direction, geo_tagging, additional_remark, file_remark, media_created_at, app_type, reference_id, general_remarks, ...reqBody } = req.body;

    // res.json({ identified_stress_number, app_crop_id, sowing_date, crop_id, face_direction, geo_tagging, additional_remark, file_remark, media_created_at, app_type, reference_id });
    // return true;

    if (!req.files) {
        res.status(403).json({ success: false, error_message: "please upload a file" })
        return;
    }

    try {

        // 🔹 Extract `remark_with_images` files
        const filesArray = req.files["remark_with_images"] || [];
        
        // 🔹 Extract all audio files from different field names
        const audioFiles = [];
        for (let i = 0; i <= 9; i++) {
            const audioFieldName = `general_remarks_audio_${i}`;
            if (req.files[audioFieldName] && req.files[audioFieldName].length > 0) {
                audioFiles.push(req.files[audioFieldName][0]);
            }
        }

        const files = req.files
        
        const media = filesArray
            .filter(file => file.fieldname === 'remark_with_images')
            .map((val, i) => {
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

        // ✅ Process `general_remarks` with audio
        const generalRemarksArray = [];
        if (general_remarks) {
            let parsedGeneralRemarks;
            
            // Check if general_remarks is already an object or needs to be parsed
            if (typeof general_remarks === 'string') {
                try {
                    parsedGeneralRemarks = JSON.parse(general_remarks);
                } catch (parseError) {
                    return res.status(400).json({ 
                        success: false, 
                        error_message: "Invalid JSON format in general_remarks" 
                    });
                }
            } else if (Array.isArray(general_remarks)) {
                parsedGeneralRemarks = general_remarks;
            } else {
                return res.status(400).json({ 
                    success: false, 
                    error_message: "general_remarks must be a JSON string or array" 
                });
            }

            parsedGeneralRemarks.forEach((remark, index) => {
                // Get the corresponding audio file for this remark
                const audioFile = audioFiles[index] || null;
                
                const remarkObject = {
                    text_value: remark.text_value || ''
                };
                
                // Only add audio if there's an actual audio file
                if (audioFile && audioFile.mimetype && audioFile.location) {
                    remarkObject.audio = {
                        type: audioFile.mimetype,
                        url: audioFile.location
                    };
                }
                
                generalRemarksArray.push(remarkObject);
            });
        }  else if (audioFiles.length > 0) {
            audioFiles.forEach((file) => {
                generalRemarksArray.push({
                    text_value: "",
                    audio: {
                        type: file.mimetype,
                        url: file.location
                    }
                });
            });
        }

        // Safe date handling
        let currentTimeInKolkata;
        let current_create_date;
        let created_at_readable;
        
        try {
            currentTimeInKolkata = moment().tz('Asia/Kolkata').format('YYYY-MM-DD HH:mm:ss');
            current_create_date = new Date();
            created_at_readable = getReadableDateTime(current_create_date);
        } catch (dateError) {
            currentTimeInKolkata = new Date().toISOString();
            current_create_date = new Date();
            created_at_readable = current_create_date.toLocaleString();
        }

        const final_object = {
            app_type,
            reference_id,
            identified_stress_number,
            app_crop_id,
            sowing_date,
            crop_id,
            remark_with_images: media,
            general_remarks: generalRemarksArray,
            additional_remark,
            created_at_readable,
            created_at: currentTimeInKolkata
        };

        // Validate required fields
        const requiredFields = ['identified_stress_number', 'app_crop_id', 'sowing_date', 'crop_id'];
        const missingFields = requiredFields.filter(field => !final_object[field]);
        
        if (missingFields.length > 0) {
            return res.status(400).json({
                success: false,
                error_message: `Missing required fields: ${missingFields.join(', ')}`
            });
        }

        const result = await remarkModel.create({...final_object });

        res.status(201).json({ success: true, data: result });

    } catch (error) {
        res.status(403).json({ success: false, error_message: error.message })
    }

}

const createSmtRemark_OLD_09022026 = async(req, res) => {

    const { identified_stress_number, app_crop_id, sowing_date, crop_id, face_direction, geo_tagging, additional_remark, file_remark, media_created_at, app_type, reference_id, general_remarks, ...reqBody } = req.body;

    // res.json({ identified_stress_number, app_crop_id, sowing_date, crop_id, face_direction, geo_tagging, additional_remark, file_remark, media_created_at, app_type, reference_id });
    // return true;

    if (!req.files) {
        res.status(403).json({ success: false, error_message: "please upload a file" })
        return;
    }

    try {

        // 🔹 Extract `remark_with_images` files
        const filesArray = req.files["remark_with_images"] || [];
        
        // 🔹 Extract all audio files from different field names
        const audioFiles = [];
        for (let i = 0; i <= 9; i++) {
            const audioFieldName = `general_remarks_audio_${i}`;
            if (req.files[audioFieldName] && req.files[audioFieldName].length > 0) {
                audioFiles.push(req.files[audioFieldName][0]);
            }
        }

        const files = req.files
        
        const media = filesArray
            .filter(file => file.fieldname === 'remark_with_images')
            .map((val, i) => {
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

        // ✅ Process `general_remarks` with audio
        const generalRemarksArray = [];
        if (general_remarks) {
            let parsedGeneralRemarks;
            
            // Check if general_remarks is already an object or needs to be parsed
            if (typeof general_remarks === 'string') {
                try {
                    parsedGeneralRemarks = JSON.parse(general_remarks);
                } catch (parseError) {
                    return res.status(400).json({ 
                        success: false, 
                        error_message: "Invalid JSON format in general_remarks" 
                    });
                }
            } else if (Array.isArray(general_remarks)) {
                parsedGeneralRemarks = general_remarks;
            } else {
                return res.status(400).json({ 
                    success: false, 
                    error_message: "general_remarks must be a JSON string or array" 
                });
            }

            parsedGeneralRemarks.forEach((remark, index) => {
                // Get the corresponding audio file for this remark
                const audioFile = audioFiles[index] || null;
                
                const remarkObject = {
                    text_value: remark.text_value || ''
                };
                
                // Only add audio if there's an actual audio file
                if (audioFile && audioFile.mimetype && audioFile.location) {
                    remarkObject.audio = {
                        type: audioFile.mimetype,
                        url: audioFile.location
                    };
                }
                
                generalRemarksArray.push(remarkObject);
            });
        }

        // Safe date handling
        let currentTimeInKolkata;
        let current_create_date;
        let created_at_readable;
        
        try {
            currentTimeInKolkata = moment().tz('Asia/Kolkata').format('YYYY-MM-DD HH:mm:ss');
            current_create_date = new Date();
            created_at_readable = getReadableDateTime(current_create_date);
        } catch (dateError) {
            currentTimeInKolkata = new Date().toISOString();
            current_create_date = new Date();
            created_at_readable = current_create_date.toLocaleString();
        }

        const final_object = {
            app_type,
            reference_id,
            identified_stress_number,
            app_crop_id,
            sowing_date,
            crop_id,
            remark_with_images: media,
            general_remarks: generalRemarksArray,
            additional_remark,
            created_at_readable,
            created_at: currentTimeInKolkata
        };

        // Validate required fields
        const requiredFields = ['identified_stress_number', 'app_crop_id', 'sowing_date', 'crop_id'];
        const missingFields = requiredFields.filter(field => !final_object[field]);
        
        if (missingFields.length > 0) {
            return res.status(400).json({
                success: false,
                error_message: `Missing required fields: ${missingFields.join(', ')}`
            });
        }

        const result = await remarkModel.create({...final_object });

        res.status(201).json({ success: true, data: result });

    } catch (error) {
        res.status(403).json({ success: false, error_message: error.message })
    }

}

const createSmtRemark_OLD_29072025 = async(req, res) => {

    // const {...reqBody } = req.body;
    const { identified_stress_number, app_crop_id, sowing_date, crop_id, face_direction, geo_tagging, additional_remark, file_remark, media_created_at, app_type, reference_id, general_remarks='[{"text_value": ""}]', ...reqBody } = req.body;

    // res.json({ identified_stress_number, app_crop_id, sowing_date, crop_id, face_direction, geo_tagging, additional_remark, file_remark, media_created_at, app_type, reference_id });
    // return true;

    if (!req.files) {
        res.status(403).json({ success: false, error_message: "please upload a file" })
        return;
    }

    try {

        // 🔹 Extract `remark_with_images` files
        const filesArray = req.files["remark_with_images"] || [];
        const audioFiles = req.files['general_remarks_audio_0'] || []; // Array of audio files

        const files = req.files
        
        const media = filesArray
            .filter(file => file.fieldname === 'remark_with_images')
            .map((val, i) => {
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

        // ✅ Process `general_remarks` with audio
        const generalRemarksArray = [];
        if (general_remarks) {
            const parsedGeneralRemarks = JSON.parse(general_remarks);

            parsedGeneralRemarks.forEach((remark, index) => {
                // Get the corresponding audio file for this remark
                const audioFile = audioFiles[index] || null;
                generalRemarksArray.push({
                    text_value: remark.text_value,
                    audio: audioFile ? { type: audioFile.mimetype, url: audioFile.location } : null
                });
            });
        }

	// res.json({general_remarks, generalRemarksArray});
	// return false;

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
            general_remarks: generalRemarksArray,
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

const createSmtRemark_OLD_25022025 = async(req, res) => {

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