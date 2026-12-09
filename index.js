const dotenv = require('dotenv')
const express = require('express');
const bodyParser = require('body-parser');
const mongoose = require('mongoose');
const cors = require('cors');
const fs = require('fs');
const https = require('https');

const morgan = require('morgan');
const options = {
    key: fs.readFileSync('./cert6.key'),
    cert: fs.readFileSync('./cert6.pem')
}

const { postRoutes, smtCropsRoutes, smtPrimaryPhenostageRoutes, smtSecondaryPhenostageRoutes, smtMorphologicalIncidenceRoutes, smtSymptomsRoutes, smtStressRoutes, smtRemedialMeasureRoutes, smtExternalInfluencersRoutes, getSmtMorphologicalIncidenceRoutes, getSmtPrimarySymptonsRoutes, getSmtSecondarySymptonsRoutes, getSmtStressRoutes, getSmtRemedialMeasureRoutes, smtBulkUploadMainDataCsvRoutes, getSmtUserTrack, getSmtRemarksRoutes, getSmtPtRemarks, reportsRoutes, categoryRoutes, storeSmtRmBrandDetailsRoutes } = require('./routes/index.js');

const app = express();
dotenv.config();

app.use(morgan('dev'));

app.use(bodyParser.json({ limit: "30mb", "extended": true }));
app.use(bodyParser.urlencoded({ limit: "30mb", "extended": true }));
app.use(cors());

app.set('view engine', 'ejs'); // Set EJS as the templating engine

app.get("/", (req, res) => {
    res.json({ message: "Staging - SMT" });
});

app.use('/posts', postRoutes);
app.use('/smt-crops', smtCropsRoutes);
app.use('/smt-primary-phenostage', smtPrimaryPhenostageRoutes);
app.use('/smt-secondary-phenostage', smtSecondaryPhenostageRoutes);
app.use('/smt-morphological-incidence', smtMorphologicalIncidenceRoutes);
app.use('/smt-symptoms', smtSymptomsRoutes);
app.use('/smt-stress', smtStressRoutes);
app.use('/smt-remedial-measure', smtRemedialMeasureRoutes);
app.use('/smt-external-influencers', smtExternalInfluencersRoutes);
app.use('/categories', categoryRoutes);

app.use('/smt-bulk-upload-main-data-csv', smtBulkUploadMainDataCsvRoutes);


// 1st API from Punit sir
app.use('/get-smt-morphological-incidence', getSmtMorphologicalIncidenceRoutes);

// 2nd API from Punit sir
app.use('/get-smt-primary-symptoms', getSmtPrimarySymptonsRoutes);

// 3rd API from Punit sir
app.use('/get-smt-secondary-symptoms', getSmtSecondarySymptonsRoutes);

// 4th API from Punit sir
app.use('/get-smt-stress', getSmtStressRoutes);

// 5th API from Punit sir
app.use('/get-smt-remedial-measure', getSmtRemedialMeasureRoutes);

// 6th API for storing the RM Brand Details
app.use('/store-smt-rm-brand-details', storeSmtRmBrandDetailsRoutes);

// User tracking 
app.use('/get-smt-user-track', getSmtUserTrack);

// Remark
app.use('/get-smt-remarks', getSmtRemarksRoutes);

// Get Process Transaction and Remarks
app.use('/get-smt-pt-remarks', getSmtPtRemarks);

// Reports
app.use('/reports', reportsRoutes);

const CONNECTION_URL = process.env.CONNECTION_URL;

const PORT = process.env.PORT || 3003;

// mongoose.connect(CONNECTION_URL, { useNewUrlParser: true, useUnifiedTopology: true })
//     .then(
//         () => https.createServer(options, app).listen(PORT, () => console.log(`Server running on port : ${PORT}`))
//     )
//     .catch((error) => console.log(error.message));

mongoose.connect(CONNECTION_URL, { useNewUrlParser: true, useUnifiedTopology: true })
    .then(() => app.listen(PORT, () => console.log(`Server running on port : ${PORT}`)))
    .catch((error) => console.log(error.message));

mongoose.set('useFindAndModify', false);