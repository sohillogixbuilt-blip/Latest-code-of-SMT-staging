const mongoose = require('mongoose');

const smtExternalInfluencersSchema = mongoose.Schema({
    crop_id: { type: String, default: null },
    primary_phenostage_id: { type: String, default: null },
    primary_phenostage_name: { type: String, default: null },
    secondary_phenostage_id: { type: String, default: null },
    secondary_phenostage_name: { type: String, default: null },
    external_influencers_data: { type: JSON, default: null },
    acz_id: { type: Number, default: null },
    external_influencers_data: { type: JSON, default: null },
    is_deleted: { type: Boolean, default: false }
});

const smtExternalInfluencersModel = mongoose.model('tbl_smt_external_influencers', smtExternalInfluencersSchema);

module.exports = smtExternalInfluencersModel;

// Influencer Impact	
// Y [YES] = 1	
// N [NO]  = 0	
// NA [Not Applicable] = 2	

// Occurrence Possibility    
// L [Low]      = 1
// M [Medium]   = 2
// H [High]     = 3
// NA [Not Applicable] = 0