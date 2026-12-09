const { smtProcessTransactionModel } = require("../models/index.js");

const deleteProcessNextRecord = async(identified_stress_number, app_crop_id, date, process_count_arr) => {
    try {

        process_count_arr.map(async(process_count, i) => {
            await smtProcessTransactionModel.deleteOne({
                identified_stress_number,
                app_crop_id,
                date,
                process_count
            });
        })

        return [{ success: true }];
    } catch (error) {
        return [{ success: false, error_message: error.message }];
    }
};

const deleteFurtherProcessTransactions = async(identified_stress_number, app_crop_id, sowing_date, process_count) => {
    try {

        let resp = '';

        if (process_count == 1) {

            resp = await deleteProcessNextRecord(identified_stress_number, app_crop_id, sowing_date, [2, 3, 4, 5]);

        } else if (process_count == 2) {

            resp = await deleteProcessNextRecord(identified_stress_number, app_crop_id, sowing_date, [3, 4, 5]);

        } else if (process_count == 3) {

            resp = await deleteProcessNextRecord(identified_stress_number, app_crop_id, sowing_date, [4, 5]);

        } else if (process_count == 4) {

            resp = await deleteProcessNextRecord(identified_stress_number, app_crop_id, sowing_date, [5]);

        }

        return [{ success: true, data: resp }];
    } catch (error) {
        return [{ success: false, error_message: error.message }];
    }
};

const getPreviousProcessTransaction = async(identified_stress_number, app_crop_id, date, process_count) => {
    try {
        const getPrevData = await smtProcessTransactionModel.find({
            identified_stress_number,
            app_crop_id,
            date,
            process_count
        });

        return getPrevData;
    } catch (error) {
        return [{ success: false, error_message: error.message }];
    }
};

module.exports = {
    deleteFurtherProcessTransactions,
    getPreviousProcessTransaction
}