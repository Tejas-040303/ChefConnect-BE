const Customer = require('../../models/Customer/CustomerSchema');

const editable = [
  'name', 'phone', 'address', 'preference', 'notificationPreferences',
  'allergies', 'dietaryRestrictions', 'deliveryInstructions', 'specialtiesPreferences',
];
const publicFields = [...editable, '_id', 'img', 'email', 'role', 'loyaltyPoints', 'orderHistory', 'favorites'];
const profile = customer => Object.fromEntries(publicFields.map(key => [key, customer[key]]));

exports.getCustomerProfile = async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const customer = await Customer.findById(userId).populate('orderHistory').populate('favorites', 'name img');
    
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }
    
    res.json({ customer: profile(customer) });
  } catch (error) {
    console.error("Profile fetch error:", error);
    res.status(500).json({ message: 'Error fetching profile', error: error.message });
  }
};

exports.updateCustomerProfile = async (req, res) => {
  try {
    const customer = await Customer.findById(req.user._id);
    
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }
    
    const body = req.body || {};
    for (const key of editable) {
      if (!Object.hasOwn(body, key)) continue;
      const value = body[key];
      if (key === 'phone' && typeof value === 'string') {
        customer.phone = value.trim() || undefined;
      } else {
        customer[key] = value;
      }
    }
    await customer.save();
    res.json({ message: 'Profile updated successfully', customer: profile(customer) });
  } catch (error) {
    if (error.name === 'ValidationError') {
      const field = Object.keys(error.errors)[0].split('.')[0];
      const messages = {
        phone: 'Enter a 10-digit phone number or leave it blank.',
        name: 'Enter a name between 3 and 100 characters.',
        deliveryInstructions: 'Delivery instructions must be 200 characters or fewer.',
      };
      return res.status(400).json({ message: messages[field] || 'Check the profile fields and try again.' });
    }
    console.error('Profile update failed', error.name, error.code);
    res.status(500).json({ message: 'Error updating profile' });
  }
};

exports.uploadProfileImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No image file uploaded' });
    }
    
    const imageUrl = req.file.path;
    const customer = await Customer.findById(req.user._id);
    
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }
    
    customer.img = imageUrl;
    await customer.save();
    
    res.json({ message: 'Profile image uploaded successfully', imageUrl: imageUrl });
  } catch (error) {
    console.error("Image upload error:", error);
    res.status(500).json({ message: 'Error uploading profile image', error: error.message });
  }
};

// Backend Fix - controllers/Customer/customerProfileController.js
exports.removeProfileImage = async (req, res) => {
  try {
    const customer = await Customer.findById(req.user._id);
    
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found' });
    }
    
    // Store the previous image URL for Cloudinary cleanup
    const previousImageUrl = customer.img;
    
    // Set image to null
    customer.img = null;
    await customer.save();
    
    // Add Cloudinary cleanup
    if (previousImageUrl) {
      try {
        // Extract public_id from the URL
        // Typically Cloudinary URLs are like: https://res.cloudinary.com/cloud_name/image/upload/v1234567890/folder/public_id.jpg
        const urlParts = previousImageUrl.split('/');
        const filename = urlParts[urlParts.length - 1];
        const publicId = filename.split('.')[0]; // Remove file extension
        const folderPath = urlParts[urlParts.length - 2];
        const fullPublicId = `${folderPath}/${publicId}`;
        
        await cloudinary.uploader.destroy(fullPublicId);
        console.log(`Successfully removed image from Cloudinary: ${fullPublicId}`);
      } catch (cloudinaryError) {
        console.error("Error removing image from Cloudinary:", cloudinaryError);
        // We continue even if Cloudinary deletion fails, as the database update is most important
      }
    }
    
    res.json({ message: 'Profile image removed successfully' });
  } catch (error) {
    console.error("Image removal error:", error);
    res.status(500).json({ message: 'Error removing profile image', error: error.message });
  }
};
