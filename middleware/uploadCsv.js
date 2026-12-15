const fs = require('fs');
const multer = require('multer');
const path = require('path');

const csvUploadDir = path.join(__dirname, '..', 'uploads', 'csv');

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        try {
            fs.mkdirSync(csvUploadDir, { recursive: true });
            cb(null, csvUploadDir);
        } catch (err) {
            cb(err);
        }
    },
    filename: (req, file, cb) => {
        let ext = path.extname(file.originalname);
        cb(null, Date.now() + ext);
        // cb(null, file.originalname);
    }
});

const upload = multer({
    storage: storage,
    limits: {
        fileSize: 1024 * 1024 * 4
    }
});

module.exports = upload;