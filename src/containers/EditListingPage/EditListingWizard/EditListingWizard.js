import React, { Component, useEffect } from 'react';
import classNames from 'classnames';

// Import configs and util modules
import { useConfiguration } from '../../../context/configurationContext';
import { useRouteConfiguration } from '../../../context/routeConfigurationContext';
import { FormattedMessage, intlShape, useIntl } from '../../../util/reactIntl';
import {
  displayDeliveryPickup,
  displayDeliveryShipping,
  displayLocation,
  displayPrice,
  requirePayoutDetails,
  requireListingImage,
} from '../../../util/configHelpers';
import {
  LISTING_PAGE_PARAM_TYPE_DRAFT,
  LISTING_PAGE_PARAM_TYPE_NEW,
} from '../../../util/urlHelpers';
import { createResourceLocatorString } from '../../../util/routes';
import {
  SCHEMA_TYPE_ENUM,
  SCHEMA_TYPE_MULTI_ENUM,
  SCHEMA_TYPE_TEXT,
  SCHEMA_TYPE_LONG,
  SCHEMA_TYPE_BOOLEAN,
  SCHEMA_TYPE_YOUTUBE,
  propTypes,
} from '../../../util/types';
import {
  isFieldForCategory,
  isFieldForListingType,
  pickCategoryFields,
} from '../../../util/fieldHelpers';
import { ensureCurrentUser, ensureListing } from '../../../util/data';
import { INQUIRY_PROCESS_NAME, resolveLatestProcessName } from '../../../transactions/transaction';

// Import shared components
import {
  Heading,
  Modal,
  NamedRedirect,
  Tabs,
  StripeConnectAccountStatusBox,
  StripeConnectAccountForm,
} from '../../../components';

// Import modules from this directory
import EditListingWizardTab, {
  DETAILS,
  PRICING,
  PRICING_AND_STOCK,
  DELIVERY,
  LOCATION,
  AVAILABILITY,
  PHOTOS,
  STYLE,
} from './EditListingWizardTab';
import css from './EditListingWizard.module.css';

const TABS_DETAILS_ONLY = [DETAILS];
const MAX_HORIZONTAL_NAV_SCREEN_WIDTH = 1023;
const STRIPE_ONBOARDING_RETURN_URL_SUCCESS = 'success';
const STRIPE_ONBOARDING_RETURN_URL_FAILURE = 'failure';

const tabsForListingType = (processName, listingTypeConfig) => {
  const locationMaybe = displayLocation(listingTypeConfig) ? [LOCATION] : [];
  const pricingMaybe = displayPrice(listingTypeConfig) ? [PRICING] : [];
  const deliveryMaybe =
    displayDeliveryPickup(listingTypeConfig) || displayDeliveryShipping(listingTypeConfig)
      ? [DELIVERY]
      : [];
  const styleOrPhotosTab = requireListingImage(listingTypeConfig) ? [PHOTOS] : [STYLE];

  const tabs = {
    ['default-booking']: [DETAILS, ...locationMaybe, PRICING, AVAILABILITY, ...styleOrPhotosTab],
    ['default-purchase']: [DETAILS, PRICING_AND_STOCK, ...deliveryMaybe, ...styleOrPhotosTab],
    ['default-negotiation']: [DETAILS, ...locationMaybe, ...pricingMaybe, ...styleOrPhotosTab],
    ['default-inquiry']: [DETAILS, ...locationMaybe, ...pricingMaybe, ...styleOrPhotosTab],
  };

  return tabs[processName] || tabs['default-inquiry'];
};

const tabLabelAndSubmit = (intl, tab, isNewListingFlow, isPriceDisabled, processName) => {
  const processNameString = isNewListingFlow ? `${processName}.` : '';
  const newOrEdit = isNewListingFlow ? 'new' : 'edit';

  let labelKey = null;
  let submitButtonKey = null;
  if (tab === DETAILS) {
    labelKey = 'EditListingWizard.tabLabelDetails';
    submitButtonKey = `EditListingWizard.${processNameString}${newOrEdit}.saveDetails`;
  } else if (tab === PRICING) {
    labelKey = 'EditListingWizard.tabLabelPricing';
    submitButtonKey = `EditListingWizard.${processNameString}${newOrEdit}.savePricing`;
  } else if (tab === PRICING_AND_STOCK) {
    labelKey = 'EditListingWizard.tabLabelPricingAndStock';
    submitButtonKey = `EditListingWizard.${processNameString}${newOrEdit}.savePricingAndStock`;
  } else if (tab === DELIVERY) {
    labelKey = 'EditListingWizard.tabLabelDelivery';
    submitButtonKey = `EditListingWizard.${processNameString}${newOrEdit}.saveDelivery`;
  } else if (tab === LOCATION) {
    labelKey = 'EditListingWizard.tabLabelLocation';
    submitButtonKey =
      isPriceDisabled && isNewListingFlow
        ? `EditListingWizard.${processNameString}${newOrEdit}.saveLocationNoPricingTab`
        : `EditListingWizard.${processNameString}${newOrEdit}.saveLocation`;
  } else if (tab === AVAILABILITY) {
    labelKey = 'EditListingWizard.tabLabelAvailability';
    submitButtonKey = `EditListingWizard.${processNameString}${newOrEdit}.saveAvailability`;
  } else if (tab === PHOTOS) {
    labelKey = 'EditListingWizard.tabLabelPhotos';
    submitButtonKey = `EditListingWizard.${processNameString}${newOrEdit}.savePhotos`;
  } else if (tab === STYLE) {
    labelKey = 'EditListingWizard.tabLabelStyle';
    submitButtonKey = `EditListingWizard.${processNameString}${newOrEdit}.saveStyle`;
  }

  return {
    label: intl.formatMessage({ id: labelKey }),
    submitButton: intl.formatMessage({ id: submitButtonKey }),
  };
};

const hasValidListingFieldsInExtendedData = (publicData, privateData, config) => {
  const isValidField = (fieldConfig, fieldData) => {
    const { key, schemaType, enumOptions = [], saveConfig = {} } = fieldConfig;
    const schemaOptionKeys = enumOptions.map(o => `${o.option}`);
    const isTargetListingType = isFieldForListingType(publicData?.listingType, fieldConfig);
    const categoryKey = config.categoryConfiguration.key;
    const categoryOptions = config.categoryConfiguration.categories;
    const categoriesObj = pickCategoryFields(publicData, categoryKey, 1, categoryOptions);
    const currentCategories = Object.values(categoriesObj);
    const isTargetCategory = isFieldForCategory(currentCategories, fieldConfig);
    const isRequired = !!saveConfig.isRequired && isTargetListingType && isTargetCategory;

    if (isRequired) {
      const savedListingField = fieldData[key];
      return schemaType === SCHEMA_TYPE_ENUM
        ? typeof savedListingField === 'string' && schemaOptionKeys.includes(savedListingField)
        : schemaType === SCHEMA_TYPE_MULTI_ENUM
        ? Array.isArray(savedListingField) && savedListingField.every(o => schemaOptionKeys.includes(o))
        : schemaType === SCHEMA_TYPE_TEXT
        ? typeof savedListingField === 'string'
        : schemaType === SCHEMA_TYPE_LONG
        ? typeof savedListingField === 'number' && Number.isInteger(savedListingField)
        : schemaType === SCHEMA_TYPE_BOOLEAN
        ? savedListingField === true || savedListingField === false
        : schemaType === SCHEMA_TYPE_YOUTUBE
        ? typeof savedListingField === 'string'
        : false;
    }
    return true;
  };
  return config.listing.listingFields.reduce((isValid, fieldConfig) => {
    const data = fieldConfig.scope === 'private' ? privateData : publicData;
    return isValid && isValidField(fieldConfig, data);
  }, true);
};

// DIAGNOSTIC VERSION: Helps identify why the "Next" button is stuck
const tabCompleted = (tab, listing, config) => {
  const { availabilityPlan, description, geolocation, price, title, publicData, privateData } = listing.attributes;
  const images = listing.images;
  const { listingType, transactionProcessAlias, unitType, shippingEnabled, pickupEnabled, cardStyle } = publicData || {};
  const deliveryOptionPicked = publicData && (shippingEnabled || pickupEnabled);

  if (tab === DETAILS) {
    const hasFields = hasValidListingFieldsInExtendedData(publicData, privateData, config);

    console.log('--- DEBUG: DETAILS TAB COMPLETION ---');
    console.log('Title Saved:', !!title);
    console.log('Description Saved:', !!description);
    console.log('ListingType Saved:', !!listingType, `(Value: ${listingType})`);
    console.log('ProcessAlias Saved:', !!transactionProcessAlias);
    console.log('UnitType Saved:', !!unitType);
    console.log('Extended Data Fields Valid:', hasFields);
    console.log('-------------------------------------');
  }

  switch (tab) {
    case DETAILS: return !!(description && title && listingType && transactionProcessAlias && unitType && hasValidListingFieldsInExtendedData(publicData, privateData, config));
    case PRICING: return !!price;
    case PRICING_AND_STOCK: return !!price;
    case DELIVERY: return !!deliveryOptionPicked;
    case LOCATION: return !!(geolocation && publicData?.location?.address);
    case AVAILABILITY: return !!availabilityPlan;
    case PHOTOS: return images && images.length > 0;
    case STYLE: return !!cardStyle;
    default: return false;
  }
};

const tabsActive = (isNew, listing, tabs, config) => {
  return tabs.reduce((acc, tab) => {
    const previousTabIndex = tabs.findIndex(t => t === tab) - 1;
    const validTab = previousTabIndex >= 0;
    const hasListingType = !!listing?.attributes?.publicData?.listingType;
    const prevTabComletedInNewFlow = tabCompleted(tabs[previousTabIndex], listing, config);
    const isActive = validTab && !isNew ? hasListingType : validTab && isNew ? prevTabComletedInNewFlow : true;
    return { ...acc, [tab]: isActive };
  }, {});
};

const scrollToTab = (tabPrefix, tabId) => {
  const el = document.querySelector(`#${tabPrefix}_${tabId}`);
  if (el && el.scrollIntoView) {
    el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
};

const createReturnURL = (returnURLType, rootURL, routes, pathParams) => {
  const path = createResourceLocatorString('EditListingStripeOnboardingPage', routes, { ...pathParams, returnURLType }, {});
  return `${rootURL.replace(/\/$/, '')}${path}`;
};

const getStripeAccountData = stripeAccount => stripeAccount.attributes.stripeAccountData || null;
const getBankAccountLast4Digits = stripeAccountData => stripeAccountData && stripeAccountData.external_accounts.data.length > 0 ? stripeAccountData.external_accounts.data[0].last4 : null;
const hasRequirements = (stripeAccountData, requirementType) => stripeAccountData != null && stripeAccountData.requirements && Array.isArray(stripeAccountData.requirements[requirementType]) && stripeAccountData.requirements[requirementType].length > 0;

const handleGetStripeConnectAccountLinkFn = (getLinkFn, commonParams) => type => () => {
  getLinkFn({ type, ...commonParams }).then(url => { window.location.href = url; }).catch(err => console.error(err));
};

const RedirectToStripe = ({ redirectFn }) => {
  useEffect(redirectFn('custom_account_verification'), []);
  return <FormattedMessage id="EditListingWizard.redirectingToStripe" />;
};

const getListingTypeConfig = (listing, selectedListingType, config) => {
  const existingListingType = listing?.attributes?.publicData?.listingType;
  const validListingTypes = config.listing.listingTypes;
  return existingListingType ? validListingTypes.find(conf => conf.listingType === existingListingType) : selectedListingType ? validListingTypes.find(conf => conf.listingType === selectedListingType.listingType) : (validListingTypes?.length === 1 ? validListingTypes[0] : null);
};

class EditListingWizard extends Component {
  constructor(props) {
    super(props);
    this.hasScrolledToTab = false;
    this.state = { draftId: null, showPayoutDetails: false, selectedListingType: null, mounted: false };
    this.handleCreateFlowTabScrolling = this.handleCreateFlowTabScrolling.bind(this);
    this.handlePublishListing = this.handlePublishListing.bind(this);
    this.handlePayoutModalClose = this.handlePayoutModalClose.bind(this);
  }

  componentDidMount() {
    if (!this.mounted) { this.mounted = true; }
  }

  handleCreateFlowTabScrolling(shouldScroll) { this.hasScrolledToTab = shouldScroll; }

  // HUBTEL OVERRIDE: Publishes directly, bypassing Stripe connection requirements
  handlePublishListing(id) {
    const { onPublishListingDraft } = this.props;
    onPublishListingDraft(id);
  }

  handlePayoutModalClose() { this.setState({ showPayoutDetails: false }); }

  render() {
    const { id, className, rootClassName, params, listing, intl, errors, fetchInProgress, payoutDetailsSaveInProgress, payoutDetailsSaved, onManageDisableScrolling, onPayoutDetailsChange, onGetStripeConnectAccountLink, getAccountLinkInProgress, createStripeAccountError, updateStripeAccountError, fetchStripeAccountError, stripeAccountFetched, stripeAccount, stripeAccountError, stripeAccountLinkError, currentUser, config, routeConfiguration, authScopes, ...rest } = this.props;

    const selectedTab = params.tab;
    const isNewListingFlow = [LISTING_PAGE_PARAM_TYPE_NEW, LISTING_PAGE_PARAM_TYPE_DRAFT].includes(params.type);
    const currentListing = ensureListing(listing);
    const savedProcessAlias = currentListing.attributes?.publicData?.transactionProcessAlias;
    const transactionProcessAlias = savedProcessAlias || this.state.selectedListingType?.transactionProcessAlias;
    const validListingTypes = config.listing.listingTypes;
    const listingTypeConfig = getListingTypeConfig(currentListing, this.state.selectedListingType, config);
    const existingListingType = currentListing.attributes?.publicData?.listingType;
    const invalidExistingListingType = existingListingType && !listingTypeConfig;
    const isPriceDisabled = !displayPrice(listingTypeConfig);

    const processName = transactionProcessAlias ? transactionProcessAlias.split('/')[0] : (validListingTypes.length === 1 ? validListingTypes[0].transactionType.process : INQUIRY_PROCESS_NAME);
    const hasListingTypeSelected = existingListingType || this.state.selectedListingType || validListingTypes.length === 1;
    const tabs = isNewListingFlow && (invalidExistingListingType || !hasListingTypeSelected) ? TABS_DETAILS_ONLY : tabsForListingType(processName, listingTypeConfig);
    const tabsStatus = tabsActive(isNewListingFlow, currentListing, tabs, config);

    if (invalidExistingListingType && isNewListingFlow && selectedTab !== tabs[0]) {
      return <NamedRedirect name="EditListingPage" params={{ ...params, tab: tabs[0] }} />;
    }
    if (!invalidExistingListingType && !tabsStatus[selectedTab]) {
      const nearestActiveTab = tabs.slice(0, tabs.indexOf(selectedTab)).reverse().find(t => tabsStatus[t]);
      return <NamedRedirect name="EditListingPage" params={{ ...params, tab: nearestActiveTab }} />;
    }

    if (this.mounted && !this.hasScrolledToTab && !window.matchMedia(`(max-width: ${MAX_HORIZONTAL_NAV_SCREEN_WIDTH}px)`)?.matches) {
       this.hasScrolledToTab = true; 
    }

    const tabLink = tab => ({ name: 'EditListingPage', params: { ...params, tab } });
    const ensuredCurrentUser = ensureCurrentUser(currentUser);
    const currentUserLoaded = !!ensuredCurrentUser.id;
    const stripeConnected = currentUserLoaded && !!stripeAccount && !!stripeAccount.id;
    const stripeAccountData = stripeConnected ? getStripeAccountData(stripeAccount) : null;
    const requirementsMissing = stripeAccount && (hasRequirements(stripeAccountData, 'past_due') || hasRequirements(stripeAccountData, 'currently_due'));

    return (
      <div className={rootClassName || css.root}>
        <Tabs rootClassName={css.tabsContainer} navRootClassName={css.nav} tabRootClassName={css.tab}>
          {tabs.map(tab => {
            const tabTranslations = tabLabelAndSubmit(intl, tab, isNewListingFlow, isPriceDisabled, resolveLatestProcessName(processName));
            return (
              <EditListingWizardTab
                {...rest}
                key={tab}
                tabId={`${id}_${tab}`}
                tabLabel={tabTranslations.label}
                tabSubmitButtonText={tabTranslations.submitButton}
                tabLinkProps={tabLink(tab)}
                selected={selectedTab === tab}
                disabled={isNewListingFlow && !tabsStatus[tab]}
                tab={tab}
                params={params}
                listing={listing}
                handlePublishListing={this.handlePublishListing}
                config={config}
                intl={intl}
              />
            );
          })}
        </Tabs>
      </div>
    );
  }
}

const EnhancedEditListingWizard = props => {
  const config = useConfiguration();
  const routeConfiguration = useRouteConfiguration();
  const intl = useIntl();
  return <EditListingWizard config={config} routeConfiguration={routeConfiguration} intl={intl} {...props} />;
};

export default EnhancedEditListingWizard;