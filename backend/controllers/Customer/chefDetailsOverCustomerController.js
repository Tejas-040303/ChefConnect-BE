const Chef = require('../../models/Chef/ChefSchema');


exports.getChefDetailsById = async (req, res) => {
  try {
    const chef = await Chef.findOne({ _id: req.params.id, status: 'active', isVerified: true, $and: [await require('../../services/professionals').discoveryFilter()] })
      .select('name location profileImage specialties schedule dishes experience bio isAvailable deliveryRadius minimumOrder paymentMethods averageRating reviewCount')
      .populate('dishes');
    
    if (!chef) {
      return res.status(404).json({ message: 'Chef not found' });
    }
    
    const capacityMode = require('../../services/capacity').mode();
    res.json({ ...chef.toObject(), bookingTimeZone: require("../../services/visitClock").zone(), ...(process.env.BOOKING_TRAVEL === 'enforce' && { bookingTravel: true, recurringVisits: process.env.RECURRING_VISITS === "enforce" }), ...(req.app.locals.travelPreview && { travelPreview: true }),
      ...(capacityMode !== 'off' && { capacityMode }) });
  } catch (error) {
    console.error('Error fetching chef details:', error);
    res.status(500).json({ message: 'Server error' });
  }
};
