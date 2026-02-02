import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { PrimaryButton } from '../../components';
import { initiateDirectPayThunk } from './ListingPage.duck';

const DirectPayButton = ({ listingId, isAuthorized }) => {
  const dispatch = useDispatch();
  const { initiateDirectPayInProgress } = useSelector(state => state.ListingPage);

  const handlePay = () => {
    if (!isAuthorized) {
      alert('Please log in to purchase.');
      return;
    }

    dispatch(initiateDirectPayThunk({ listingId }))
      .unwrap()
      .then(result => {
        if (result.checkoutUrl) {
          window.location.assign(result.checkoutUrl);
        }
      })
      .catch(err => console.error('Purchase flow failed:', err));
  };

  return (
    <PrimaryButton
      type="button"
      inProgress={initiateDirectPayInProgress}
      disabled={initiateDirectPayInProgress}
      onClick={handlePay}
    >
      Buy Now (Direct)
    </PrimaryButton>
  );
};

export default DirectPayButton;