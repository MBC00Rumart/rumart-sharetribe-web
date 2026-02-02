const sharetribeSdk = require('sharetribe-flex-sdk');
const axios = require('axios');

const integrationSdk = sharetribeSdk.createInstance({
  clientId: process.env.SHARETRIBE_INTEGRATION_CLIENT_ID,
  clientSecret: process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET,
});

const initiateSplitPayment = async (transactionId) => {
  try {
    const res = await integrationSdk.transactions.show({
      id: new sharetribeSdk.types.UUID(transactionId),
      include: ['provider'],
    });

    const transaction = res.data.data;
    const provider = res.data.included.find(i => i.type === 'user');

    const totalAmount = transaction.attributes.payinTotal.amount / 100;
    const providerPayout = transaction.attributes.payoutTotal.amount / 100;
    const farmerHubtelId = provider.attributes.profile.publicData?.hubtelMerchantId;
    const mbcHubtelId = process.env.HUBTEL_MERCHANT_ACCOUNT_NUMBER;
    const baseUrl = `https://${process.env.REPLIT_SLUG}.${process.env.REPLIT_OWNER}.replit.app`;

    if (!farmerHubtelId) throw new Error("Farmer has no Hubtel ID.");

    const hubtelPayload = {
      totalAmount: totalAmount,
      merchantAccountNumber: mbcHubtelId,
      clientReference: transactionId,
      description: `RuMart Order ${transactionId}`,
      callbackUrl: `${baseUrl}/api/hubtel-callback`,
      returnUrl: `${baseUrl}/checkout/success`,
      cancellationUrl: `${baseUrl}/checkout/cancel`,
      splits: [{ id: farmerHubtelId, type: "flat", value: providerPayout }]
    };

    const auth = Buffer.from(`${process.env.HUBTEL_CLIENT_ID}:${process.env.HUBTEL_CLIENT_SECRET}`).toString('base64');

    const hubtelRes = await axios.post(
      'https://api-onlinecheckout.hubtel.com/v2/merchantaccount/onlinecheckout/invoice/create',
      hubtelPayload,
      { headers: { 'Authorization': `Basic ${auth}` } }
    );

    return hubtelRes.data.data.checkoutUrl;
  } catch (error) {
    console.error("Hubtel Error:", error.response ? error.response.data : error.message);
    throw error;
  }
};

// EXPORT MATCHES THE ROUTER
module.exports = { initiateSplitPayment };