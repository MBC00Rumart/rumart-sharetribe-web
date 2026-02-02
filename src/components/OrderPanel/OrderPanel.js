import React, { useState } from 'react';
import axios from 'axios';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { formatMoney } from '../../util/currency';
import { userDisplayNameAsString } from '../../util/data';

import { PrimaryButton, AvatarSmall, H1 } from '../../components';
import css from './OrderPanel.module.css';

const OrderPanel = props => {
  const [inProgress, setInProgress] = useState(false);
  const intl = useIntl();

  const {
    rootClassName,
    className,
    listing,
    isOwnListing,
    onSubmit,
    title,
    author,
  } = props;

  const price = listing?.attributes?.price;
  const authorDisplayName = userDisplayNameAsString(author, '');
  const classes = classNames(rootClassName || css.root, className);

  const handleButtonClick = async (e) => {
    if (e) e.preventDefault();
    if (isOwnListing) return alert("This is your listing.");

    setInProgress(true);
    try {
      // We trigger the standard onSubmit. 
      // The logic to redirect to Hubtel will now move to ListingPage.js
      await onSubmit({ 
        listingId: listing.id,
        message: "HUBTEL_PAYMENT_REQUESTED" 
      });
    } catch (err) {
      setInProgress(false);
      alert("Error initiating order: " + err.message);
    }
  };

  return (
    <div className={classes}>
      <H1 className={css.heading}>{title}</H1>
      {price ? (
        <div className={css.priceContainer}>
          <div className={css.price}>{formatMoney(intl, price)}</div>
        </div>
      ) : null}
      <div className={css.author}>
        <AvatarSmall user={author} className={css.providerAvatar} />
        <span className={css.providerNamePlain}>
          <FormattedMessage id="OrderPanel.author" values={{ name: authorDisplayName }} />
        </span>
      </div>
      <div className={css.openOrderForm}>
        <PrimaryButton
          id="orderPanelSubmitButton"
          onClick={handleButtonClick}
          inProgress={inProgress}
          disabled={inProgress}
        >
          {inProgress ? "Processing..." : "Buy Now (GHS)"}
        </PrimaryButton>
      </div>
    </div>
  );
};

export default OrderPanel;