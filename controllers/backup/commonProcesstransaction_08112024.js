const { smtProcessTransactionModel } = require("../models/index.js");

const manageProcesstransaction = async(identified_stress_number, app_crop_id, date, process_count, request_parameters, response_data) => {

    try {

        let update_flag = false;

        // check for isExists Process Transaction
        const chkIsExistsProcessTransaction = await smtProcessTransactionModel.find({
            identified_stress_number,
            app_crop_id,
            date,
            process_count
        });

        let process_transaction_id = 0;

        if (!chkIsExistsProcessTransaction.length) {
            // Track the Transaction record for Process 1
            const track_process_one = await smtProcessTransactionModel.create({
                identified_stress_number,
                app_crop_id,
                date,
                process_count,
                request_parameters,
                response_data
            });

            process_transaction_id = track_process_one._id;
        } else {

            process_transaction_id = chkIsExistsProcessTransaction[0]._id;
            const existing_request_parameters = chkIsExistsProcessTransaction[0].request_parameters;
            const existing_response_data = chkIsExistsProcessTransaction[0].response_data;

            // Check for entry count
            const process_transaction_count = await smtProcessTransactionModel.find({
                identified_stress_number,
                app_crop_id,
                date
            }).countDocuments();

            if (process_transaction_count == 5) {

                // if (existing_request_parameters != request_parameters && existing_response_data != response_data) {
                if (JSON.stringify(existing_request_parameters) != JSON.stringify(request_parameters) && JSON.stringify(existing_response_data) != JSON.stringify(response_data)) {
                    update_flag = true;
                } else {
                    update_flag = false;
                }
            } else {
                update_flag = true;
            }
        }

        if (update_flag) {
            // Update Request Parameters
            const updateRequestParameters = await smtProcessTransactionModel.updateOne({
                _id: process_transaction_id
            }, {
                request_parameters,
                response_data,
                selection: null,
                updated_at: new Date().toISOString()
            });

            if (process_count != 5) {
                const deleteFurtherProcessTransaction = await deleteFurtherProcessTransactions(identified_stress_number, app_crop_id, date, process_count);
            }
        }

        return chkIsExistsProcessTransaction;
    } catch (error) {
        return [{ success: false, error_message: error.message }];
    }

}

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
    manageProcesstransaction,
    deleteFurtherProcessTransactions,
    getPreviousProcessTransaction
}