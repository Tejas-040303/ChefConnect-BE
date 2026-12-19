const upload = require('../cloudinary');

function handle(parser) {
  return (req, res, next) => parser(req, res, error => {
    if (!error) return next();
    const large = error.code === 'LIMIT_FILE_SIZE';
    res.status(large ? 413 : 400).json({
      message: large ? 'Each image must be 5 MB or smaller.' : 'Image upload failed. Choose a JPEG or PNG and retry.',
    });
  });
}

module.exports = {
  storage: upload.storage,
  customer: handle(upload.single('image')),
  chef: handle(upload.fields([{ name: 'profileImage', maxCount: 1 }, { name: 'qrCodeImage', maxCount: 1 }])),
};
