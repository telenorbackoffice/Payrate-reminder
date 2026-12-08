# Pay Rate Reminder: setup
Keep this code private (it contains employee data). Do NOT use drag-and-drop: it will not run the server functions.

1. Gmail: sign in as telenor.servicecentre@gmail.com, turn on 2-Step Verification, then create an App Password (Google Account > Security).
2. Install Node.js, unzip this folder, open a terminal inside it and run:
   npm install
   npx netlify-cli login
   npx netlify-cli deploy --prod   (choose "create a new site" when asked)
3. In Netlify > Site configuration > Environment variables add GMAIL_APP_PASSWORD (the 16 characters, no spaces).
   Optional: ADMIN_PASSWORD and JP_PASSWORD to change the logins.
4. Run: npx netlify-cli deploy --prod
5. Sign in as Admin, check the data, then click "Send reminder emails now" for those already eligible.

Automatic emails run daily at 14:00 UTC and cover people who become eligible from the first day the site is used (plus later additions).
Data is stored in Netlify Blobs. Redeploying does not overwrite it.
