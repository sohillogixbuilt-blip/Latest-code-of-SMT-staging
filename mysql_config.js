const dotenv = require('dotenv')
const express = require('express');
const mysql = require('mysql2/promise'); // ✅ Use `promise` to support async/await

const app = express();
dotenv.config();

const PORT1 = process.env.PORT1 || 3000;

// MySQL Connection (STGING)
const mysqlPool = mysql.createPool({
    host: process.env.STAGING_MYSQL_HOST,
    user: process.env.STAGING_MYSQL_USER,
    password: process.env.STAGING_MYSQL_PASSWORD,
    database: process.env.STAGING_MYSQL_DATABASE,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// // MySQL Connection (TELANGANA)
// const mysqlPool = mysql.createPool({
//     host: process.env.TELANGANA_MYSQL_HOST,
//     user: process.env.TELANGANA_MYSQL_USER,
//     password: process.env.TELANGANA_MYSQL_PASSWORD,
//     database: process.env.TELANGANA_MYSQL_DATABASE,
//     waitForConnections: true,
//     connectionLimit: 10,
//     queueLimit: 0
// });

// // MySQL Connection (PRODUCTION)
// const mysqlPool = mysql.createPool({
//     host: process.env.PRODUCTION_MYSQL_HOST,
//     user: process.env.PRODUCTION_MYSQL_USER,
//     password: process.env.PRODUCTION_MYSQL_PASSWORD,
//     database: process.env.PRODUCTION_MYSQL_DATABASE,
//     waitForConnections: true,
//     connectionLimit: 10,
//     queueLimit: 0
// });

// ✅ Check MySQL Connection
mysqlPool.getConnection()
    .then(connection => {
        console.log("✅ MySQL Connected!");
        connection.release();
    })
    .catch(err => console.error("❌ MySQL Connection Error:", err));

// ✅ Start MySQL Server
app.listen(PORT1, () => {
    console.log(`🚀 MySQL Server running on port : ${PORT1}`);
});

// ✅ Export MySQL Pool for controllers
module.exports = { mysqlPool };