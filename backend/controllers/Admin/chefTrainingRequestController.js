const TrainingRequest = require('../../models/Chef/TrainingRequest');
const Chef = require('../../models/Chef/ChefSchema');
const asyncHandler = require('express-async-handler');

// @desc    Get all chef training requests
// @route   GET /admin/cheftraining
// @access  Private/Admin
const getAllTrainingRequests = asyncHandler(async (req, res) => {
  const trainingRequests = await TrainingRequest.find().sort({ createdAt: -1 });
  res.json(trainingRequests);
});

// @desc    Get a specific training request by ID
// @route   GET /admin/cheftraining/:id
// @access  Private/Admin
const getTrainingRequestById = asyncHandler(async (req, res) => {
  const trainingRequest = await TrainingRequest.findById(req.params.id);
  
  if (!trainingRequest) {
    res.status(404);
    throw new Error('Training request not found');
  }
  
  res.json(trainingRequest);
});

// @desc    Update a training request status, feedback, and scheduled date
// @route   PUT /admin/cheftraining/:id
// @access  Private/Admin
const updateTrainingRequest = asyncHandler(async (req, res) => {
    const trainingRequest = await TrainingRequest.findById(req.params.id);
    
    if (!trainingRequest) {
      res.status(404);
      throw new Error('Training request not found');
    }
    
    const { status, adminFeedback, scheduledDate, trainingInstructions } = req.body;
    
    const allowed = { pending: ['approved', 'rejected', 'cancelled'], approved: ['completed', 'cancelled'] };
    if (!allowed[trainingRequest.status]?.includes(status)) {
      return res.status(409).json({ message: 'Invalid training transition' });
    }
    const changes = { status };
    if (adminFeedback !== undefined) {
      if (typeof adminFeedback !== 'string' || adminFeedback.length > 2000) return res.sendStatus(400);
      if (adminFeedback.trim()) changes.adminFeedback = adminFeedback.trim();
    }
    if (status === 'approved') {
      if (typeof scheduledDate !== 'string' || !Number.isFinite(Date.parse(scheduledDate)) ||
          Date.parse(scheduledDate) <= Date.now()) {
        return res.status(400).json({ message: 'Choose a future training time' });
      }
      changes.scheduledDate = new Date(scheduledDate);
      if (trainingInstructions !== undefined) {
        if (!trainingInstructions || typeof trainingInstructions !== 'object' || Array.isArray(trainingInstructions) ||
            Object.entries(trainingInstructions).some(([option, value]) =>
              !trainingRequest.trainingOptions.includes(option) || typeof value !== 'string' || value.length > 2000)) {
          return res.sendStatus(400);
        }
        changes.trainingInstructions = trainingInstructions;
      }
    }
    if (status === 'completed') {
      if (!trainingRequest.scheduledDate || trainingRequest.scheduledDate > new Date()) {
        return res.status(409).json({ message: 'Training has not started yet' });
      }
      changes.completionDate = new Date();
    }
    const updatedTrainingRequest = await TrainingRequest.findOneAndUpdate(
      { _id: trainingRequest.id, status: trainingRequest.status }, { $set: changes }, { returnDocument: 'after', runValidators: true }
    );
    if (!updatedTrainingRequest) return res.sendStatus(409);
    res.json({ success: true, data: updatedTrainingRequest });
  });
  

// @desc    Delete a training request
// @route   DELETE /admin/cheftraining/:id
// @access  Private/Admin
const deleteTrainingRequest = asyncHandler(async (req, res) => {
  const trainingRequest = await TrainingRequest.findById(req.params.id);
  
  if (!trainingRequest) {
    res.status(404);
    throw new Error('Training request not found');
  }
  
  await trainingRequest.deleteOne();
  
  res.json({
    success: true,
    message: 'Training request removed'
  });
});

module.exports = {
  getAllTrainingRequests,
  getTrainingRequestById,
  updateTrainingRequest,
  deleteTrainingRequest
};