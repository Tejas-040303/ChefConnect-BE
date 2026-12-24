const express = require("express");
const router = express.Router();
router.param('id', require('./validateId'));
const expenseSheetController = require("../../controllers/Admin/adminExpenseSheetController");

const Expense = require('../../models/Admin/ExpenseSchema');
const validEnum = (key, value) => Expense.schema.path(key).enumValues.includes(value);
router.use((req, res, next) => {
  const { page = '1', limit = '10', sortBy = 'createdAt', sortOrder = 'desc',
    startDate, endDate, expenseType, approvalStatus, chefId } = req.query;
  if (Object.values(req.query).some(value => typeof value !== 'string') ||
      !/^[1-9]\d{0,6}$/.test(page) || !/^[1-9]\d{0,2}$/.test(limit) || +limit > 100 ||
      !['createdAt', 'date', 'totalAmount', 'expenseType'].includes(sortBy) ||
      !['asc', 'desc'].includes(sortOrder) || (chefId && !/^[a-f0-9]{24}$/i.test(chefId)) ||
      (expenseType && !validEnum('expenseType', expenseType)) ||
      (approvalStatus && !validEnum('approvalStatus', approvalStatus)) ||
      [startDate, endDate].some(date => date && !Number.isFinite(Date.parse(date))) ||
      Date.parse(startDate) > Date.parse(endDate)) return res.sendStatus(400);
  next();
});

function validateExpense(req, res, next) {
  const { totalAmount, tax, notes, approvalStatus, expenseType, chefId, orderId } = req.body;
  const create = req.method === 'POST';
  const amount = value => ['number', 'string'].includes(typeof value) &&
    /^\d{1,12}(?:\.\d{1,2})?$/.test(String(value));
  if ((!create && Object.keys(req.body).some(key =>
        !['expenseType', 'totalAmount', 'notes', 'tax', 'approvalStatus'].includes(key))) ||
      ((create || totalAmount !== undefined) && (!amount(totalAmount) || +totalAmount <= 0)) ||
      ((create || expenseType !== undefined) && !validEnum('expenseType', expenseType)) ||
      (approvalStatus !== undefined && !validEnum('approvalStatus', approvalStatus)) ||
      (tax !== undefined && (!amount(tax?.rate) || +tax.rate > 100)) ||
      (notes !== undefined && (typeof notes !== 'string' || notes.length > 2000)) ||
      [chefId, orderId].some(id => id !== undefined && (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)))) {
    return res.status(400).json({ message: 'Check expense fields and enter a positive amount with up to two decimals.' });
  }
  next();
}

// Get orders summary
router.get("/orders-summary", expenseSheetController.getOrdersSummary);


// Get all expenses with optional filtering
router.get("/", expenseSheetController.getAllExpenses);

// Get expense statistics/summary
router.get("/summary", expenseSheetController.getExpenseSummary);

// Get expense by ID
router.get("/:id", expenseSheetController.getExpenseById);

// Create new expense
router.post("/", validateExpense, expenseSheetController.createExpense);

// Update expense
router.put("/:id", validateExpense, expenseSheetController.updateExpense);

// Change approval status
router.patch("/:id/status", expenseSheetController.updateApprovalStatus);

// Delete expense
router.delete("/:id", expenseSheetController.deleteExpense);

// Get chef payment expenses
router.get("/type/chef-payments", expenseSheetController.getChefPaymentExpenses);

module.exports = router;