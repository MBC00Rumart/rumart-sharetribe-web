const sharetribeSdk = require('sharetribe-flex-sdk');

const integrationSdk = sharetribeSdk.createInstance({
  clientId: process.env.SHARETRIBE_INTEGRATION_CLIENT_ID,
  clientSecret: process.env.SHARETRIBE_INTEGRATION_CLIENT_SECRET,
});

const handleHubtelCallback = async (req, res) => {
  const { clientReference, status } = req.body;
  console.log(`Hubtel Callback: ${clientReference} is ${status}`);

  try {
    if (status === 'success' || status === 'Completed') {
      await integrationSdk.transactions.transition({
        id: new sharetribeSdk.types.UUID(clientReference),
        transition: 'transition/confirm-payment', 
        params: {}
      });
    }
    res.status(200).send('OK');
  } catch (error) {
    console.error("Transition Error:", error.message);
    res.status(200).send('Processed');
  }
};

// EXPORT MATCHES THE ROUTER
module.exports = { handleHubtelCallback };