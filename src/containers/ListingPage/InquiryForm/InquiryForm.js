import React, { useState } from 'react';
import { Form as FinalForm } from 'react-final-form';
import classNames from 'classnames';
import axios from 'axios';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import * as validators from '../../../util/validators';
import {
  ErrorMessage,
  FieldTextInput,
  Form,
  Heading,
  IconInquiry,
  PrimaryButton,
} from '../../../components';

import css from './InquiryForm.module.css';

const FORM_ERROR = 'FINAL_FORM/form-error';

const InquiryForm = props => {
  const [redirecting, setRedirecting] = useState(false);
  const intl = useIntl();

  const {
    rootClassName,
    className,
    submitButtonWrapperClassName,
    formId,
    onSubmit, 
    inProgress = false,
    listingTitle,
    authorDisplayName,
    sendInquiryError,
  } = props;

  // --- STRATEGIC HUBTEL HANDLER ---
  const handleHubtelSubmit = async values => {
    setRedirecting(true);

    try {
      // 1. Call onSubmit. 
      // NOTE: We EXPECT this to throw an error now because of our 'Trojan Horse' in the Duck.
      await onSubmit(values);

    } catch (result) {
      // 2. Catch the 'fake' error
      if (result && result.isHubtelBypass && result.transactionId) {
        console.log("Strategic Bypass Successful. ID:", result.transactionId);

        // 3. Get the Hubtel Link
        try {
          const hubtelRes = await axios.post('/api/initiate-hubtel', {
            transactionId: result.transactionId.uuid || result.transactionId
          });

          if (hubtelRes.data.checkoutUrl) {
            window.location.href = hubtelRes.data.checkoutUrl;
            return { [FORM_ERROR]: 'Redirecting to payment...' };
          }
        } catch (apiErr) {
          console.error("Hubtel API failed:", apiErr);
          setRedirecting(false);
        }
      } else {
        // Real error occurred
        console.error("Real Inquiry Error:", result);
        setRedirecting(false);
      }
    }
  };

  const messageLabel = intl.formatMessage({ id: 'InquiryForm.messageLabel' }, { authorDisplayName });
  const messagePlaceholder = intl.formatMessage({ id: 'InquiryForm.messagePlaceholder' }, { authorDisplayName });
  const messageRequired = validators.requiredAndNonEmptyString(intl.formatMessage({ id: 'InquiryForm.messageRequired' }));

  const classes = classNames(rootClassName || css.root, className);
  const submitInProgress = inProgress || redirecting;

  return (
    <FinalForm
      {...props}
      onSubmit={handleHubtelSubmit} 
      render={fieldRenderProps => {
        const { handleSubmit } = fieldRenderProps;
        return (
          <Form className={classes} onSubmit={handleSubmit}>
            <IconInquiry className={css.icon} />
            <Heading as="h2" rootClassName={css.heading}>
              <FormattedMessage id="InquiryForm.heading" values={{ listingTitle }} />
            </Heading>
            <FieldTextInput
              className={css.field}
              type="textarea"
              name="message"
              id={formId ? `${formId}.message` : 'message'}
              label={messageLabel}
              placeholder={messagePlaceholder}
              validate={messageRequired}
            />
            <div className={submitButtonWrapperClassName}>
              <ErrorMessage error={sendInquiryError} />
              <PrimaryButton type="submit" inProgress={submitInProgress} disabled={submitInProgress}>
                {redirecting ? "Opening Payment..." : <FormattedMessage id="InquiryForm.submitButtonText" />}
              </PrimaryButton>
            </div>
          </Form>
        );
      }}
    />
  );
};

export default InquiryForm;