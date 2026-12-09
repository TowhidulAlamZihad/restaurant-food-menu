/* =====================================================================
   RESTAURANT SETTINGS  -  the only file you need to edit
   ===================================================================== */
window.RESTAURANT_CONFIG = {
  name: 'Table Menu',      // restaurant name shown at the top
  currency: '$',           // currency symbol
  tables: 12,              // number of tables

  // Online database (Firebase). Without these two values orders stay on one device only.
  firebase: {
    apiKey: 'AIzaSyAg-74uhfMC5uGxpI9KXv68LdKrZ2yfTiM',            // Firebase console > Project settings > General > "Web API Key"
    databaseURL: 'https://restaurant-menu-f794e-default-rtdb.firebaseio.com'        // Firebase console > Realtime Database > Data tab > the URL at the top
  }
};
