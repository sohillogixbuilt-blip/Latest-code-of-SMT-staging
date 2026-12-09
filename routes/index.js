const postRoutes = require('./posts.js');
const smtCropsRoutes = require('./smtCropsRoutes.js');
const smtPrimaryPhenostageRoutes = require('./smtPrimaryPhenostageRoutes.js');
const smtSecondaryPhenostageRoutes = require('./smtSecondaryPhenostageRoutes.js');
const smtMorphologicalIncidenceRoutes = require('./smtMorphologicalIncidenceRoutes.js');
const smtSymptomsRoutes = require('./smtSymptomsRoutes.js');
const smtStressRoutes = require('./smtStressRoutes.js');
const smtRemedialMeasureRoutes = require('./smtRemedialMeasureRoutes.js');
const smtExternalInfluencersRoutes = require('./smtExternalInfluencersRoutes.js');

const smtBulkUploadMainDataCsvRoutes = require('./smtBulkUploadMainDataCsvRoutes.js');

const getSmtMorphologicalIncidenceRoutes = require('./getSmtMorphologicalIncidenceRoutes.js');
const getSmtPrimarySymptonsRoutes = require('./getSmtPrimarySymptonsRoutes.js');
const getSmtSecondarySymptonsRoutes = require('./getSmtSecondarySymptonsRoutes.js');
const getSmtStressRoutes = require('./getSmtStressRoutes.js');
const getSmtRemedialMeasureRoutes = require('./getSmtRemedialMeasureRoutes.js');
const storeSmtRmBrandDetailsRoutes = require('./storeSmtRmBrandDetailsRoutes.js');

const getSmtUserTrack = require('./getSmtUserTrack.js');
const getSmtRemarksRoutes = require('./getSmtRemarksRoutes.js');
const getSmtPtRemarks = require('./getSmtPtRemarks.js');

const reportsRoutes = require('./reportsRoutes.js');
const categoryRoutes = require('./categoryRoutes.js');

module.exports = {
    postRoutes,
    smtCropsRoutes,
    smtPrimaryPhenostageRoutes,
    smtSecondaryPhenostageRoutes,
    smtMorphologicalIncidenceRoutes,
    smtSymptomsRoutes,
    smtStressRoutes,
    smtRemedialMeasureRoutes,
    smtExternalInfluencersRoutes,
    getSmtMorphologicalIncidenceRoutes,
    getSmtPrimarySymptonsRoutes,
    getSmtSecondarySymptonsRoutes,
    getSmtStressRoutes,
    getSmtRemedialMeasureRoutes,
    storeSmtRmBrandDetailsRoutes,
    smtBulkUploadMainDataCsvRoutes,
    getSmtUserTrack,
    getSmtRemarksRoutes,
    getSmtPtRemarks,
    reportsRoutes,
    categoryRoutes
};