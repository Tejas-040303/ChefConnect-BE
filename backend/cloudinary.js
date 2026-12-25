const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const { pipeline } = require('node:stream');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const storage = {
  _handleFile(req, file, done) {
    const options = {
      folder: file.fieldname === 'qrCodeImage' ? 'ChefConnect/QRs' : 'ChefConnect/Profiles',
      resource_type: 'image',
      allowed_formats: ['jpg', 'jpeg', 'png'],
      transformation: [{ width: 500, height: 500, crop: 'limit' }],
    };
    let finished = false;
    function finish(error, result) {
      if (finished) return;
      finished = true;
      if (error) return done(error);
      done(null, { path: result.secure_url, filename: result.public_id, size: result.bytes });
    }
    try {
      const target = cloudinary.uploader.upload_stream(options, finish);
      pipeline(file.stream, target, error => {
        if (error) finish(error);
      });
    } catch (error) {
      finish(error);
    }
  },
  _removeFile(req, file, done) {
    cloudinary.uploader.destroy(file.filename).then(() => done(null), done);
  },
};

module.exports = multer({ storage, fileFilter: (req, file, done) => {
  if (['image/jpeg', 'image/png'].includes(file.mimetype)) return done(null, true);
  done(new Error('Unsupported image format'));
}, limits: { fileSize: 5 * 1024 * 1024, files: 2 } });
