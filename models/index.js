const postsModel = require("../models/postsModel.js");
const smtCropsModel = require("../models/smtCropsModel.js");
const smtPrimaryPhenostageModel = require("../models/smtPrimaryPhenostageModel.js");
const smtSecondaryPhenostageModel = require("../models/smtSecondaryPhenostageModel.js");
const smtMorphologicalIncidenceModel = require("../models/smtMorphologicalIncidenceModel.js");
const smtSymptomsModel = require("../models/smtSymptomsModel.js");
const smtStressModel = require("../models/smtStressModel.js");
const smtRemedialMeasureModel = require("../models/smtRemedialMeasureModel.js");
const smtExternalInfluencersModel = require("../models/smtExternalInfluencersModel.js");
const smtProcessTransactionModel = require("../models/smtProcessTransactionModel.js");
const remarkModel = require("../models/remarkModel.js");
const smtCategoryModel = require("../models/categoryModel.js"); //sohil cvhanges for the ACZ

const commonChemicalBrandImageModel = require("../models/commonChemicalBrandImageModel.js");

module.exports = {
    postsModel,
    smtCropsModel,
    smtPrimaryPhenostageModel,
    smtSecondaryPhenostageModel,
    smtMorphologicalIncidenceModel,
    smtSymptomsModel,
    smtStressModel,
    smtRemedialMeasureModel,
    smtExternalInfluencersModel,
    smtProcessTransactionModel,
    remarkModel,
    smtCategoryModel,
    commonChemicalBrandImageModel
};