const BASE_URL = 'https://krishivaas-prod-bucket.s3.ap-south-1.amazonaws.com/SMT';

const moment = require('moment-timezone');

const formatString = (str) => {
    return str.replace(/[^a-zA-Z0-9]/g, '_').replace(/_+/g, '_');
}

const removeTrailingUnderscore = (str) => {
    if (str.endsWith('_')) {
        return str.slice(0, -1); // Removes the last character
    }
    return str;
}

const getReadableDateTime = (date_str) => {

    // const date = new Date(date_str);
    // const formattedDate = date.toLocaleString("en-US", { timeZone: "UTC" });
    // // console.log(formattedDate); // Example: "11/8/2024, 6:51:25 PM"
    // return formattedDate;

    // const datetime_str = moment().tz('Asia/Kolkata').format('YYYY-MM-DD HH:mm:ss')
    const date = new Date(date_str);

    let readableDate = date.toLocaleString("en-IN", {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
        hour12: true,
        timeZone: 'Asia/Kolkata' // Set timezone if required
    });

    return readableDate;


}

module.exports = {
    BASE_URL,
    formatString,
    removeTrailingUnderscore,
    getReadableDateTime
}