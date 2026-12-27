const Chef = require('../../models/Chef/ChefSchema');


exports.getChefDetailsById = async (req, res) => {
  try {
    const chef = await Chef.findOne({ _id: req.params.id, status: 'active', isVerified: true, $and: [await require('../../services/professionals').discoveryFilter()] })
      .select('name location profileImage specialties schedule dishes experience bio isAvailable deliveryRadius minimumOrder paymentMethods averageRating reviewCount')
      .populate('dishes');
    
    if (!chef) {
      return res.status(404).json({ message: 'Chef not found' });
    }
    
    res.json(req.app.locals.travelPreview ? { ...chef.toObject(), travelPreview: true } : chef);
  } catch (error) {
    console.error('Error fetching chef details:', error);
    res.status(500).json({ message: 'Server error' });
  }
};
