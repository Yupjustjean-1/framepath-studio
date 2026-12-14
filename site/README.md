# Framepath Studio sales page

These files are the custom source for the [Framepath site](https://framepath-studio-916e5a81.base44.app). The site uses the Base44 TanStack Start scaffold with React, lucide-react, Zod and TanStack Query. The desktop app does not need this directory to run.

To use this template, start a new Base44 TanStack Start app, add both entity schemas, then copy the custom files into their matching paths. Review the root document against the current Base44 template. Replace the GitHub download URL, setup URL and example media with your own before publishing a fork. Keep the platform's standard server middleware in place.

## Pay what you want

Use Base44 Payments powered by Wix on the sales app. Set up a USD merchant account, add your customer support information and business policies, and test checkout and the /thank-you return in a private preview before enabling live payments. Use one admin-only SupportSettings record. Its checkout_enabled flag controls the price picker and server checkout creation. Leave it off on the public app until the payment dashboard confirms live payments. No payment credentials belong in this table.

The ZIP remains free. Buyers can also pay one of twelve one-time prices in USD. The server validates the price against src/lib/prices.js, creates the hosted checkout with the Base44 SDK and checks the returned order against the purchase record before displaying confirmation. No card data is stored by this app. A lost browser session or missing confirmation never prompts an automatic second charge. Use Base44 Payments to reconcile transactions.

StudioAccess holds the supplied name, email and a hashed registration receipt. Only admins have direct access. The site does not enroll visitors in a mailing list. No visitor data is included here.

Run `node --test src/lib/checkout.test.mjs` from the app root with the site dependencies installed to test the payment checks against a mock provider.

