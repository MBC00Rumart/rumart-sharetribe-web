import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import axios from 'axios';
import { types as sdkTypes } from '../../util/sdkLoader';
import { storableError } from '../../util/errors';
import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import { transactionLineItems } from '../../util/api';
import * as log from '../../util/log';
import { denormalisedResponseEntities } from '../../util/data';
import { fetchCurrentUser, setCurrentUserHasOrders } from '../../ducks/user.duck';

const { UUID } = sdkTypes;

// --- Standard Sharetribe Thunks (Required for Compilation) ---
export const showListingThunk = createAsyncThunk(
  'ListingPage/showListing',
  ({ listingId, config, isOwn = false }, { dispatch, rejectWithValue, extra: sdk }) => {
    const params = {
      id: listingId,
      include: ['author', 'author.profileImage', 'images', 'currentStock'],
      'fields.image': ['variants.scaled-small', 'variants.scaled-medium', 'variants.facebook', 'variants.square-small'],
    };
    const show = isOwn ? sdk.ownListings.show(params) : sdk.listings.show(params);
    return show.then(data => {
      dispatch(addMarketplaceEntities(data));
      return data;
    }).catch(e => rejectWithValue(storableError(e)));
  }
);

export const showListing = (listingId, config, isOwn = false) => dispatch => 
  dispatch(showListingThunk({ listingId, config, isOwn })).unwrap();

export const fetchReviewsThunk = createAsyncThunk(
  'ListingPage/fetchReviews',
  ({ listingId }, { rejectWithValue, extra: sdk }) => {
    return sdk.reviews
      .query({ listing_id: listingId, state: 'public', include: ['author'] })
      .then(response => denormalisedResponseEntities(response))
      .catch(e => rejectWithValue(storableError(e)));
  }
);

export const fetchReviews = listingId => dispatch => dispatch(fetchReviewsThunk({ listingId })).unwrap();

export const fetchTransactionLineItems = bookingData => (dispatch, getState, sdk) => transactionLineItems(bookingData);
export const fetchTimeSlots = (listingId, start, end, timeZone) => (dispatch, getState, sdk) => sdk.timeslots.query({ listingId, start, end, timeZone });

// --- THE HUBTEL PURCHASE THUNK ---
export const initiateDirectPayThunk = createAsyncThunk(
  'ListingPage/initiateDirectPay',
  async ({ listingId, quantity = 1 }, { rejectWithValue, extra: sdk }) => {
    try {
      // 1. Initiate Purchase Process Transition
      const response = await sdk.transactions.initiate({
        processAlias: 'purchase-process/release-1', 
        transition: 'transition/request-payment',
        params: { 
          listingId,
          quantity, 
          protectedData: { paymentMethod: 'hubtel' }
        },
      });

      const transactionId = response.data.data.id.uuid;

      // 2. Local API Handshake for Hubtel URL
      const hubtelResponse = await axios.post('/api/initiate-hubtel', { transactionId });

      if (hubtelResponse.data?.checkoutUrl) {
        return { checkoutUrl: hubtelResponse.data.checkoutUrl };
      }
      throw new Error('Hubtel URL missing');
    } catch (e) {
      log.error(e, 'initiate-direct-pay-failed', { listingId });
      return rejectWithValue(storableError(e));
    }
  }
);

// Inquiry fallback (Messaging)
export const sendInquiryThunk = createAsyncThunk(
  'ListingPage/sendInquiry',
  ({ listing, message }, { dispatch, rejectWithValue, extra: sdk }) => {
    const processAlias = listing?.attributes?.publicData?.transactionProcessAlias;
    return sdk.transactions.initiate({ transition: 'transition/inquire', processAlias, params: { listingId: listing.id } })
      .then(response => sdk.messages.send({ transactionId: response.data.data.id, content: message }))
      .catch(e => rejectWithValue(storableError(e)));
  }
);

export const sendInquiry = (listing, message) => dispatch => dispatch(sendInquiryThunk({ listing, message })).unwrap();

// --- Reducer Slice ---
const initialState = {
  id: null,
  initiateDirectPayInProgress: false,
  initiateDirectPayError: null,
  sendInquiryInProgress: false,
};

const listingPageSlice = createSlice({
  name: 'ListingPage',
  initialState,
  reducers: { setInitialValues: (state, action) => ({ ...initialState, ...action.payload }) },
  extraReducers: builder => {
    builder
      .addCase(initiateDirectPayThunk.pending, state => {
        state.initiateDirectPayInProgress = true;
        state.initiateDirectPayError = null;
      })
      .addCase(initiateDirectPayThunk.fulfilled, state => { state.initiateDirectPayInProgress = false; })
      .addCase(initiateDirectPayThunk.rejected, (state, action) => {
        state.initiateDirectPayInProgress = false;
        state.initiateDirectPayError = action.payload;
      });
  },
});

export const { setInitialValues } = listingPageSlice.actions;
export default listingPageSlice.reducer;

export const loadData = (params, search, config) => (dispatch) => {
  const listingId = new UUID(params.id);
  dispatch(setInitialValues({ id: listingId }));
  return Promise.all([dispatch(showListing(listingId, config)), dispatch(fetchReviews(listingId))]);
};