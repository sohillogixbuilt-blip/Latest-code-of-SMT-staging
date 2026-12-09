const { smtProcessTransactionModel, remarkModel } = require("../models/index.js");
const moment = require('moment');

const getPtRemarksDataByCropId = async(req, res) => {
    const { app_crop_id } = req.params;

    try {

        let main_obj = {
            app_crop_id,
            date_slider: [],
            main_resp: []
        }

        // =========================================================================
        // START : Get Date Slider
        // =========================================================================
        const get_unique_dates = await smtProcessTransactionModel.find({ app_crop_id, process_count: 1, reference_id: { $ne: '' } }, 'created_at');

        const createdDates = [...new Set(get_unique_dates.map(item => moment(item.created_at).format('YYYY-MM-DD')))];

        main_obj.date_slider = createdDates;
        // =========================================================================
        // END : Get Date Slider
        // =========================================================================

        // =========================================================================
        // START : MAIN RESP
        // =========================================================================
        const get_pt_data = await smtProcessTransactionModel.find({ app_crop_id, reference_id: { $ne: '' } }, 'reference_id created_at_readable created_at identified_stress_number app_crop_id date process_count').sort({ process_count: 1, created_at: 1 });

        const unique_ref_ids = [...new Set(get_pt_data.map(item => item.reference_id))]; // Get unique ref_ids 

        await Promise.all(unique_ref_ids.map(async(ref_id) => {

            let sub_object = {
                date: '',
                reference_id: ref_id,
                lat_long: '',
                ch_refer_date: '',
                app_type: '',
                pt_data: [],
                remark_data: []
            }

            const get_ref_pt_data = await smtProcessTransactionModel.find({ reference_id: ref_id }, 'request_parameters response_data selection created_at_readable updated_at_readable created_at updated_at _id identified_stress_number app_crop_id date process_count app_type').sort({ process_count: 1, created_at: 1 });
            const get_ref_pt_lat_long_data = await smtProcessTransactionModel.find({ reference_id: ref_id, process_count: 1 }, 'request_parameters.geo_coding');

            const get_ref_remark_data = await remarkModel.find({ reference_id: ref_id });

            const createdDates1 = [...new Set(get_ref_pt_data.map(item => moment(item.created_at).format('YYYY-MM-DD')))];

            sub_object.date = createdDates1[0];
            sub_object.lat_long = get_ref_pt_lat_long_data[0].request_parameters.geo_coding || null;
            sub_object.ch_refer_date = get_ref_pt_lat_long_data[0].request_parameters.ch_refer_date || null;
            sub_object.app_type = get_ref_pt_data[0].app_type || null;
            sub_object.pt_data = get_ref_pt_data;
            sub_object.remark_data = get_ref_remark_data;

            main_obj.main_resp.push(sub_object);
        }));

        // =========================================================================
        // END : MAIN RESP
        // =========================================================================

        res.status(200).json({ success: true, data: main_obj });

    } catch (error) {
        res.status(400).json({ success: false, error_message: error.message });
        res.end();
    }
};

module.exports = {
    getPtRemarksDataByCropId
};