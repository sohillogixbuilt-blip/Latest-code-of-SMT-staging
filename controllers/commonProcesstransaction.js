const { smtProcessTransactionModel } = require("../models/index.js");
const moment = require('moment-timezone');
const { getReadableDateTime } = require("./common.js");

// const currentTimeInKolkata = moment().tz('Asia/Kolkata').toDate();

const manageProcesstransaction = async(identified_stress_number, app_crop_id, date, process_count, request_parameters, response_data, app_type = 'farmer', process_one_reference_id = '') => {

    const currentTimeInKolkata = moment().tz('Asia/Kolkata').format('YYYY-MM-DD HH:mm:ss');

    try {

        let update_flag = false;

        let process_transaction_id = 0;
        const current_created_date = new Date();
        const created_at_readable = getReadableDateTime(current_created_date);

        // check for isExists Process Transaction
        let chkIsExistsProcessTransaction = [];

        if (process_count == 1) {

            // Track the Transaction record for Process 1
            const track_process_one = await smtProcessTransactionModel.create({
                identified_stress_number,
                app_crop_id,
                date,
                app_type,
                process_count,
                request_parameters,
                response_data,
                created_at_readable,
                created_at: currentTimeInKolkata
            });

            process_transaction_id = track_process_one._id;

        } else {

            let chkIsExistsProcessTransaction = await smtProcessTransactionModel.find({
                reference_id: process_one_reference_id,
                identified_stress_number,
                app_crop_id,
                date,
                app_type,
                process_count
            });

            if (!chkIsExistsProcessTransaction.length) {
                // Track the Transaction record for Process 1
                const track_process_one = await smtProcessTransactionModel.create({
                    identified_stress_number,
                    app_crop_id,
                    date,
                    app_type,
                    process_count,
                    request_parameters,
                    response_data,
                    created_at_readable,
                    created_at: currentTimeInKolkata
                });

                process_transaction_id = track_process_one._id;
                update_flag = false;

            } else {

                process_transaction_id = chkIsExistsProcessTransaction[0]._id;
                const existing_request_parameters = chkIsExistsProcessTransaction[0].request_parameters;
                const existing_response_data = chkIsExistsProcessTransaction[0].response_data;

                // Check for entry count
                const process_transaction_count = await smtProcessTransactionModel.find({
                    reference_id: process_one_reference_id,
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
        }

        let reference_id = '';

        // ================================================================================================
        // START : create link between process transaction and remark table [DN By Prathamesh on 08112024]
        // ================================================================================================

        const current_updated_date = new Date();
        const updated_at_readable = getReadableDateTime(current_updated_date);

        if (process_count == 1) {
            reference_id = process_transaction_id;
            // Update the "reference_id=process_transaction_id" from "Process Transaction Table" where _id = process_transaction_id
            const updateReferenceID = await smtProcessTransactionModel.updateOne({
                _id: process_transaction_id
            }, {
                reference_id,
                created_at_readable,
                updated_at_readable,
                updated_at: currentTimeInKolkata
            });

        } else {
            reference_id = process_one_reference_id;

            // Update the "reference_id=<process-transaction-id-of-process-one>" from "Process Transaction Table" where _id = process_transaction_id            
            const updateReferenceID = await smtProcessTransactionModel.updateOne({
                _id: process_transaction_id
            }, {
                reference_id,
                created_at_readable,
                updated_at_readable,
                updated_at: currentTimeInKolkata
            });
        }
        // ================================================================================================
        // END : create link between process transaction and remark table [DN By Prathamesh on 08112024]
        // ================================================================================================
        console.log('update_flag : ', update_flag);

        if (update_flag) {
            // Update Request Parameters
            const updateRequestParameters = await smtProcessTransactionModel.updateOne({
                _id: process_transaction_id,
                reference_id
            }, {
                request_parameters,
                response_data,
                selection: null,
                updated_at_readable,
                updated_at: currentTimeInKolkata
            });

            if (process_count != 5) {
                const deleteFurtherProcessTransaction = await deleteFurtherProcessTransactions(identified_stress_number, app_crop_id, date, process_count, reference_id);
            }
        }

        // return chkIsExistsProcessTransaction;
        return [{ success: true, data: chkIsExistsProcessTransaction, reference_id }];
    } catch (error) {
        return [{ success: false, error_message: error.message }];
    }

}

const manageProcesstransaction_OLD_26112024_WORKING = async(identified_stress_number, app_crop_id, date, process_count, request_parameters, response_data, app_type = 'farmer', process_one_reference_id = '') => {

    const currentTimeInKolkata = moment().tz('Asia/Kolkata').format('YYYY-MM-DD HH:mm:ss');

    try {

        let update_flag = false;

        // check for isExists Process Transaction
        const chkIsExistsProcessTransaction = await smtProcessTransactionModel.find({
            identified_stress_number,
            app_crop_id,
            date,
            app_type,
            process_count
        });

        let process_transaction_id = 0;
        const current_created_date = new Date();
        const created_at_readable = getReadableDateTime(current_created_date);

        if (!chkIsExistsProcessTransaction.length) {
            // Track the Transaction record for Process 1
            const track_process_one = await smtProcessTransactionModel.create({
                identified_stress_number,
                app_crop_id,
                date,
                app_type,
                process_count,
                request_parameters,
                response_data,
                created_at_readable,
                created_at: currentTimeInKolkata
            });

            process_transaction_id = track_process_one._id;

        } else {

            process_transaction_id = chkIsExistsProcessTransaction[0]._id;
            const existing_request_parameters = chkIsExistsProcessTransaction[0].request_parameters;
            const existing_response_data = chkIsExistsProcessTransaction[0].response_data;

            // Check for entry count
            const process_transaction_count = await smtProcessTransactionModel.find({
                reference_id: process_one_reference_id,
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

        let reference_id = '';

        // ================================================================================================
        // START : create link between process transaction and remark table [DN By Prathamesh on 08112024]
        // ================================================================================================

        const current_updated_date = new Date();
        const updated_at_readable = getReadableDateTime(current_updated_date);

        if (process_count == 1) {
            reference_id = process_transaction_id;
            // Update the "reference_id=process_transaction_id" from "Process Transaction Table" where _id = process_transaction_id
            const updateReferenceID = await smtProcessTransactionModel.updateOne({
                _id: process_transaction_id
            }, {
                reference_id,
                created_at_readable,
                updated_at_readable,
                updated_at: currentTimeInKolkata
            });

        } else {
            reference_id = process_one_reference_id;

            // Update the "reference_id=<process-transaction-id-of-process-one>" from "Process Transaction Table" where _id = process_transaction_id            
            const updateReferenceID = await smtProcessTransactionModel.updateOne({
                _id: process_transaction_id
            }, {
                reference_id,
                created_at_readable,
                updated_at_readable,
                updated_at: currentTimeInKolkata
            });
        }
        // ================================================================================================
        // END : create link between process transaction and remark table [DN By Prathamesh on 08112024]
        // ================================================================================================
        console.log('update_flag : ', update_flag);

        if (update_flag) {
            // Update Request Parameters
            const updateRequestParameters = await smtProcessTransactionModel.updateOne({
                _id: process_transaction_id
            }, {
                request_parameters,
                response_data,
                selection: null,
                updated_at_readable,
                updated_at: currentTimeInKolkata
            });

            if (process_count != 5) {
                const deleteFurtherProcessTransaction = await deleteFurtherProcessTransactions(identified_stress_number, app_crop_id, date, process_count);
            }
        }

        // return chkIsExistsProcessTransaction;
        return [{ success: true, data: chkIsExistsProcessTransaction, reference_id }];
    } catch (error) {
        return [{ success: false, error_message: error.message }];
    }

}

const deleteProcessNextRecord = async(identified_stress_number, app_crop_id, date, process_count_arr, reference_id) => {
    try {

        process_count_arr.map(async(process_count, i) => {
            await smtProcessTransactionModel.deleteOne({
                reference_id,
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

const deleteFurtherProcessTransactions = async(identified_stress_number, app_crop_id, sowing_date, process_count, reference_id) => {
    try {

        let resp = '';

        if (process_count == 1) {

            resp = await deleteProcessNextRecord(identified_stress_number, app_crop_id, sowing_date, [2, 3, 4, 5], reference_id);

        } else if (process_count == 2) {

            resp = await deleteProcessNextRecord(identified_stress_number, app_crop_id, sowing_date, [3, 4, 5], reference_id);

        } else if (process_count == 3) {

            resp = await deleteProcessNextRecord(identified_stress_number, app_crop_id, sowing_date, [4, 5], reference_id);

        } else if (process_count == 4) {

            resp = await deleteProcessNextRecord(identified_stress_number, app_crop_id, sowing_date, [5], reference_id);

        }

        return [{ success: true, data: resp }];
    } catch (error) {
        return [{ success: false, error_message: error.message }];
    }
};

const getPreviousProcessTransaction = async(identified_stress_number, app_crop_id, date, process_count, app_type, reference_id) => {
    try {
        const getPrevData = await smtProcessTransactionModel.find({
            app_type,
            reference_id,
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