import palette from '../../../theme.json';
import React, { useState } from 'react';
import { FaStar } from 'react-icons/fa';

const RatingReviewModal = ({ isOpen, onClose, onSubmit, chefName }) => {
  const [error, setError] = useState('');
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [review, setReview] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (rating === 0) {
      setError('Please select a rating.');
      return;
    }
    
    setSubmitting(true);
    setError('');
    try {
      await onSubmit(rating, review.trim());
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save your review. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center">
      <div className="bg-white rounded-lg p-6 max-w-md w-full">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-semibold">Rate Your Experience</h2>
          <button 
            disabled={submitting}
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        
        <p className="text-gray-600 mb-4">How was your experience with {chefName}?</p>
        
        <div className="flex justify-center mb-6">
          {[...Array(5)].map((_, index) => {
            const ratingValue = index + 1;
            return (
              <label key={index} className="cursor-pointer">
                <input 
                  type="radio" 
                  name="rating" 
                  value={ratingValue}
                  aria-label={ratingValue + " stars"}
                  checked={rating === ratingValue}
                  onChange={() => setRating(ratingValue)}
                  className="sr-only peer"
                />
                <FaStar 
                  size={32}
                  className="mr-2 peer-focus-visible:ring"
                  color={ratingValue <= (hover || rating) ? palette.rating : palette.line}
                  onMouseEnter={() => setHover(ratingValue)}
                  onMouseLeave={() => setHover(0)}
                />
              </label>
            );
          })}
        </div>
        
        <div className="mb-4">
          <label className="block text-gray-700 mb-2">Leave a review (optional)</label>
          <textarea
            maxLength={1000}
            aria-label="Review comment"
            value={review}
            onChange={(e) => setReview(e.target.value)}
            className="w-full p-2 border border-gray-300 rounded-md resize-none h-32"
            placeholder="Share your experience..."
          />
        </div>
        
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <div className="flex justify-end space-x-2">
          <button
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 bg-gray-100 text-gray-700 rounded-md hover:bg-gray-200"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={submitting}
            className={`px-4 py-2 bg-amber-500 text-white rounded-md hover:bg-amber-600 flex items-center ${submitting ? 'opacity-70 cursor-not-allowed' : ''}`}
          >
            {submitting ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></div>
                Submitting...
              </>
            ) : 'Submit Review'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default RatingReviewModal;