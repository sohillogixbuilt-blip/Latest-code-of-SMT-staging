// import dotenv from 'dotenv';
// import { S3Client } from '@aws-sdk/client-s3';
// import express from 'express';
// import multer from 'multer';
// import multerS3 from 'multer-s3';
// import path from 'path';

const dotenv = require('dotenv');
const { S3Client } = require('@aws-sdk/client-s3');
const express = require('express');
const multer = require('multer');
const multerS3 = require('multer-s3');
const path = require('path');


const app = express()
dotenv.config();

const s3 = new S3Client({
    credentials: {
        secretAccessKey: process.env.S3_SECRETE_KEY,
        accessKeyId: process.env.S3_ACCESS_KEY
    },
    region: process.env.S3_REGION
})

const storage = multerS3({
    s3: s3,
    bucket: process.env.S3_BUCKET_NAME,
    contentType: multerS3.AUTO_CONTENT_TYPE,
    metadata: function(req, file, cb) {
        cb(null, { fieldName: file.fieldname });
    },
    key: function(req, file, cb) {
        cb(null, Date.now().toString())
    }
})

const upload = multer({
    storage: storage,
    fileFilter: function(req, file, cb) {
        const filetypes = /jpeg|jpg|png|gif|mp4|mov|png|mp3/;

        const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = filetypes.test(file.mimetype);

        if (extname && mimetype) {
            return cb(null, true);
        } else {
            cb('Error: Images, Videos and Audios only (jpeg, jpg, png, gif, mp4, mov, png, mp3)!');
        }
    },
});

// export default upload;
module.exports = upload;

// import dotenv from 'dotenv';
// import multer from 'multer';
// import path from 'path';
// import util from 'util';
// import { S3Client } from '@aws-sdk/client-s3';
// import multerS3 from 'multer-s3';

// dotenv.config();

// const s3 = new S3Client({
//     credentials: {
//         secretAccessKey: process.env.S3_SECRETE_KEY,
//         accessKeyId: process.env.S3_ACCESS_KEY
//     },
//     region: process.env.S3_REGION
// })

// const storage = multerS3({
//     s3: s3,
//     bucket: process.env.S3_BUCKET_NAME,
//     contentType: multerS3.AUTO_CONTENT_TYPE,
//     metadata: function(req, file, cb) {
//         cb(null, { fieldName: file.fieldname });
//     },
//     key: function(req, file, cb) {
//         cb(null, Date.now().toString())
//     }
// })

// function checkFileType(file, cb) {
//     const filetypes = /jpeg|jpg|png|gif|mp4|mov|png|mp3/;

//     const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
//     const mimetype = filetypes.test(file.mimetype);

//     if (extname && mimetype) {
//         return cb(null, true);
//     } else {
//         cb('Error: Images, Videos and Audios only (jpeg, jpg, png, gif, mp4, mov, png, mp3)!');
//     }
// }

// const upload = multer({
//     storage: storage,
//     fileFilter: function(req, file, cb) {
//         checkFileType(file, cb);
//     },
// });

// export default upload;

// // module.exports = uploadMiddleWare