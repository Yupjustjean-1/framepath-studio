# Framepath Studio sales page

These files are the custom source for the [Framepath site](https://framepath-studio-916e5a81.base44.app). The site uses the Base44 TanStack Start scaffold with React, lucide-react, Zod and TanStack Query. The desktop app does not need this directory to run.

To use this template, start a new Base44 TanStack Start app, add both entity schemas, then copy the custom files into their matching paths. Review the root document against the current Base44 template. Replace the GitHub download URL, setup URL and example media with your own before publishing a fork. Keep the platform's standard server middleware in place.

Use the Base44 Data dashboard to create one SupportSettings record with a label and an optional public HTTPS checkout link in donation_url. Use a public hosted payment page and keep API keys out of this setting. With no link, visitors can request a donation link for manual follow-up. The site does not send emails, verify payments or restrict the ZIP to donors.

StudioAccess records contain the visitor's name, email and request status. Only admins can manage either table directly. The registration action accepts public submissions, and a random receipt permits its holder to request support information for that registration. No customer records are included here.
