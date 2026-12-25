exports.validText = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 5000;
exports.escapeHtml = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
