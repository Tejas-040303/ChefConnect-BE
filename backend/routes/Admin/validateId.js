module.exports = (req, res, next, id) => {
  if (!/^[a-f0-9]{24}$/i.test(id)) return res.status(400).json({ message: 'Invalid record ID' });
  next();
};
