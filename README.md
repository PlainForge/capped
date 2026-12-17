# Capped

A simple shared budgeting app focused on spending. Built with React, Vite and Firebase (phone auth + Firestore).

## How it works

- **Sign in** with just a phone number (SMS code).
- **Budget groups**: create one or more groups (the first sign-in leads straight to creating one), or join with a 6-character code from the host. Hosts can add a password and set how many people can join (default 2).
- **Categories**: each has a name, a budget per period, an optional description, an icon, an icon color and a card color. Everyone in the group shares the same balance. Tap a category (on the spending page or in group settings) to see its spending history.
- **List categories** (for subscriptions and other fixed bills): turn on **Budget from a list** when adding or editing a category. Its budget is then the total of its list instead of a number you type. Anyone in the group can add an item (a name and a fixed price) from the category's editor or its spending history; whoever added an item, or the host, can remove it. On the spending page a list category shows its items instead of the amount box: tap one, confirm **Spend $X**, and its exact price is spent (there's no custom amount). Each item shows whether it's been paid this period, and spending on one already paid asks again.
- **Flex**: every group gets an automatic Flex category at the end. Its budget is the group's income (everyone's income in a shared group, converted to the budget period) minus what all the categories budget. Spending on Flex comes out of that money. If the categories budget more than the income, Flex is $0 and its history says by how much. Flex isn't stored: its spending uses the category id `flex` (entries from the older ids `excess`, `total` and `leeway` count as Flex).
- **Records & stats**: before each reset (Reset now, a new reset date, or the end of a daily/weekly/monthly/yearly cycle) the finished cycle is saved. Group settings → **Records & stats** opens a page for everyone in the group: pick the current cycle or any saved one to see how it compares with the one before ("You spent 12% less than in October"; a cycle in progress is compared per day), tiles for spent, left, per day and top category, each category against its budget (blue within budget, amber over 80%, red over budget, with a label), who spent what, a table of the categories, and a column chart and table of every cycle. Cycles that end on their own are saved the next time someone in the group opens the app, with the categories' budgets at that time.
- **Currency**: changing a group's currency asks first. The host can **Convert amounts** at today's exchange rate (from open.er-api.com; only the two currency codes are sent): every category budget, spending entry, saved cycle and member income in the group is converted, and each converted entry keeps a note of the rate (fx). Or **Keep the same numbers** and only change the symbol. Other members can only keep the numbers; if the rate can't be loaded, keeping the numbers is the only choice.
- **Timeframe**: budgets reset daily, weekly, monthly or yearly, on a date you pick, or never (tap **Reset now** in group settings whenever you want a fresh start). Your income is required: after your name, Capped asks for it, and Profile won't let you clear it. Set it once and every group uses it, converted to that group's budget period; you can set a different amount in any one group. The group shows everyone's combined income.
- **Spending page**: pick an amount (type it, or hold − / +), swipe or tap through the category cards (the list goes round: after the last card comes the first), and tap **Spend**. The button between the card arrows (dots, or "3 of 12" with many categories) opens **Categories**, a list of every category in the group with what's left, to jump straight to one (with a search box past 8 categories). You can undo right after. A long amount shrinks to fit between − and + instead of being cut off. Today's date and the month show at the top (choose what's shown in App settings); tap the date to log spending on an earlier day in the current budget period.
  - On phones the top buttons are short: your photo with an arrow for Profile, and **Group** for group settings (on the group settings page, the Group menu is just its three dots).
  - Top left: your profile and app settings (Sign out at the top left; a profile card with your photo, name and phone number, edited in place; your income; a Device / Light / Dark slider; default group; **Automatic spending**).
  - Top right: group settings (categories, currency, timeframe, income; **Activity** opens everything spent this period, by day, with who spent it). The **Group** menu there holds the group name, Default (open this group first), **Members** (spots, members, and the invite code to share), **Password** (host only: add, change or remove), and delete or leave.
  - Photos under the group name: tap one to see that person's spending in the group and which category each entry was in. You can delete your own entries; the host can delete anyone's.
  - After you tap **Spend**, the amount flies from the number onto the selected card and the card bounces.
  - Group name at the top: swipe it, or use the arrows, to switch groups (it goes round from the last group to the first) (the page below the header slides left or right).
  - The footer shows what's left in total (every card added up, Flex included), what's been spent, the next reset and income.
  - Top middle **+**: add a category to this group, create a new group, or join one with a code.
  - Tap the selected card (the clock in its corner) to see that category's spending history.
  - The page fits on one screen. On shorter screens it shrinks text and spacing step by step, moves the card icon beside its name and hides extras (descriptions, the second footer line); it only scrolls on very small or sideways screens.

### Automatic spending: bank accounts and Apple Pay

Profile → App settings → **Automatic spending** adds payments without typing them, from a linked bank account or card (through Plaid) or from Apple Pay on an iPhone. Each payment lands in the group you chose for that source:

- **Clear payments are filed on their own**: a shop you sorted before ("Always put … there"), or exactly one category that fits best: its name is in the shop's name (a "Coffee" category gets "Corner Coffee"), or it matches the bank's own category for the payment (a "Groceries" category gets supermarket spending).
- **List items are matched too**: if an item's name is in the shop's name ("Netflix" in "NETFLIX.COM"), the payment is filed to that item of its list category. When several items match, the one with the exact price wins.
- **Unclear payments land in Flex**, marked "Landed in Flex: no category matched" in Flex's history. Tap the tag button on the entry to **Move** it to another category or list item, with "Always put [shop] there" (on by default) so the next payment from that shop is filed there. Any of your own entries can be moved this way.
- **Payments in another currency** than the group's are the only ones asked about: a **Which category?** sheet opens with the amount, shop, time and card, the likely categories first (marked Suggested), and "Always put [shop] there". **Don't add it** drops the payment; **Later** puts the question away until a new payment arrives or the app is opened again (Automatic spending → **Choose** brings it back).
- The shop's name shows next to the entry in the lists.

The matching rules are in `functions/match.js`, shared by the app and the server.

#### Bank accounts with Plaid

**Link a bank account** opens Plaid's sign-in. You sign in to your bank there; Capped never sees the bank password, and the app never holds Plaid's keys or the bank's access token (only the Cloud Functions do). From then on:

- Spending from the day you link it is added (older payments aren't imported). Money coming in, transfers between your own accounts and credit card bill payments are skipped, so nothing counts twice. Card payments still pending at the bank are added once they post (usually 1–3 days).
- Plaid tells Capped about new transactions through a webhook; the app also asks for an update when it opens (at most every 30 minutes), and each bank has **Update now**.
- Each linked bank shows its accounts, which group its payments go to (changeable), and when it last updated. When the bank needs you to sign in again, it says so and offers **Sign in again**. **Unlink** stops new payments and makes Plaid forget the login; spending already added stays.

Setup (once):

1. **Firebase Blaze plan.** Cloud Functions need it (Firebase console → ⚙ → Usage and billing). Small use stays in the free tier.
2. **Plaid account** at dashboard.plaid.com. Sandbox (test banks) is free; real banks need production access, and Plaid charges per connected bank account per month for Transactions.
3. **Keys**, stored in Google Secret Manager (asked for at the prompt):
   ```sh
   npx firebase functions:secrets:set PLAID_CLIENT_ID --project capped-budget
   npx firebase functions:secrets:set PLAID_SECRET --project capped-budget
   ```
   Use the secret for the environment you pick next.
4. **Settings** in `functions/.env.capped-budget` (committed; not secret): `PLAID_ENV` (`sandbox` or `production`), `PLAID_COUNTRY_CODES` (e.g. `US,CA`), and `PLAID_REDIRECT_URI` for banks that sign in on their own website (OAuth, e.g. Chase): set it to `https://<your site>/plaid-oauth` and add the same address in the Plaid dashboard (Developers → API → Allowed redirect URIs). Leave it empty until it's registered, or linking fails.
5. **Deploy the functions**: `npm install --prefix functions`, then `npm run deploy:functions`. Or let the pipeline do it: set the repository variable `DEPLOY_FUNCTIONS` to `true` and give its service account the extra roles listed at the top of `.github/workflows/deploy.yml`.

In sandbox, pick any bank in Plaid Link and sign in with `user_good` / `pass_good`. Sandbox transactions are dated in the past, so to see some come through, set the bank's `since` (in `users/{uid}/banks/{itemId}`) to an earlier date in the Firebase console and tap **Update now**.

#### Apple Pay

The **Apple Pay** tab logs each Wallet payment made on your iPhone. Pick the group, tap **Turn on**, and follow the steps shown: an automation in the Shortcuts app (When I Tap any card → Run Immediately → **Get Contents of URL**, POST, JSON) sends the payment's amount, shop and time to a private inbox in Firestore. The next time Capped is open, each payment is filed as above (Apple Pay amounts are already in the group's currency, so they're never asked about).

- The address holds a random 48-character key and nothing else secret. The Shortcut doesn't sign in: the rules let anyone who knows the key add an amount (text, up to 32 characters), a shop name and a time to that key's inbox, and nothing more. Only you can read or clear it. **Turn off** deletes the key, so the address stops working right away.
- Amounts are logged in the group's currency as they are; the amount text ("$1,234.56", "1.234,56 €") is read in the app.

### On big screens

When the window is at least 1200px wide, Profile, Spending and Group settings show side by side as three columns, so there's no need to tap between them. The Profile column tightens step by step (hints first, then spacing, then control sizes) so it fits the screen without scrolling. Switching groups in the middle column switches the Group settings column too. Smaller windows show one page at a time as before.

### On your phone

Capped works in mobile browsers and can be added to the home screen as an app:

- **iPhone / iPad (Safari):** Share → **Add to Home Screen**. It opens full screen with its own icon.
- **Android (Chrome):** menu → **Add to Home screen** / **Install app**.

The home-screen app needs the site served over HTTPS (Firebase Hosting does this).

## Setup

1. `npm install`
2. In the Firebase console for the **capped-budget** project:
   - **Authentication → Sign-in method**: enable **Phone**. Optionally add test phone numbers for development.
   - **Firestore Database**: create a database.
   - **Project settings → Your apps**: add a Web app and copy its config.
   - **Authentication → Settings → SMS region policy**: allow every country your users' phone numbers are from. Texts to any other country are refused.
3. Copy `.env.example` to `.env.local` and fill in the values.
4. Deploy the security rules: `npx firebase login`, then `npx firebase deploy --only firestore`
5. `npm run dev`

### Signing in on localhost

There are three ways to sign in while developing. The first two use your real Firebase project; the
sign-in page shows a **Local sign-in** switch for them (only in `npm run dev`, never in a production build).

- **Test numbers** (`VITE_AUTH_TEST_MODE=true` starts here): in **Authentication → Sign-in method → Phone → Phone numbers for testing**, add a number and a 6-digit code, for example `+1 650-555-1234` / `123456`. Sign in with that number and code. No text is sent, and any other number is refused with a message saying so.
- **Real texts**: any number gets a real text after the “I’m not a robot” check. Firebase sometimes rejects that check on `localhost` (`auth/invalid-app-credential`); if it does, test real texts on the deployed site. Use `http://localhost:5173`, not `127.0.0.1` (only `localhost` is an authorized domain by default).
- **Emulators** (no Firebase project, nothing real is touched): run `npm run emulators` in one terminal and `npm run dev:emulators` in another. Any number works; after **Send code** the code is shown on screen with a **Fill in** button. The data disappears when the emulators stop.

The switch remembers your choice in this browser.

### Deploy to Firebase

```sh
npx firebase login   # once
npm run deploy
```

`npm run deploy` builds the app and deploys hosting plus the Firestore rules and indexes to `capped-budget`. The build reads the Firebase web settings from `.env.production` (public values, safe to commit).

#### From GitHub (deploy pipeline)

`.github/workflows/deploy.yml` runs the rules tests and the bank-sync tests, then `npm run deploy` (hosting, rules, indexes) on every push to `main`, and the Cloud Functions too when the repository variable `DEPLOY_FUNCTIONS` is `true` (see *Bank accounts with Plaid*). You can also start it by hand: **Actions → Deploy → Run workflow** on `main` (it won’t deploy other branches). If a test fails, nothing is deployed.

One-time setup:

1. In Google Cloud console → IAM & Admin → Service accounts (project `capped-budget`), create a service account with the roles **Firebase Admin** and **Service Usage Consumer**, and create a JSON key for it.
2. In the GitHub repository → Settings → Secrets and variables → Actions, add a secret named `FIREBASE_SERVICE_ACCOUNT` with the whole JSON key as its value. Then delete the downloaded key file.

Add your hosting domain under **Authentication → Settings → Authorized domains** if it isn't there already.

## Local development without a Firebase project

The emulators need Java 21+.

```sh
npm install --prefix functions   # once: the Cloud Functions' packages
npm run emulators        # terminal 1: Auth, Firestore and Functions emulators (UI at http://127.0.0.1:4000)
npm run dev:emulators    # terminal 2: app wired to the emulators
```

No real SMS is sent: the code shows in the emulator terminal and in the Auth tab of the emulator UI.

To try bank linking locally, put Plaid **sandbox** keys in `functions/.secret.local` (ignored by git):

```
PLAID_CLIENT_ID=...
PLAID_SECRET=...
```

Plaid can't reach the emulator, so there's no webhook locally: use **Update now**.

## Security rules tests

```sh
npm run test:rules
```

Covers group creation, join codes, passwords, member limits, leaving and removing members, member-only data, deleting a group, currency conversion, the Apple Pay inbox, linked banks and payments waiting for a category.

```sh
npm run test:functions
```

Tests the category matching and the bank sync (with a stand-in for Plaid, against the Firestore emulator): what's filed, asked about or skipped, that nothing is added twice, and what happens when the bank needs signing in again or the group was left.

## Data model

| Path | Contents |
| --- | --- |
| `users/{uid}` | name, phone, photoURL (small data URL), defaultGroupId, theme, dateDisplay |
| `groups/{gid}` | name, ownerId, members[], maxMembers, currency, timeframe (day/week/month/year/date/manual), periodStartAt, resetAt, code, hasPassword, archivedUntil (cycles saved up to here), incomes{uid: amount} (a member's own amount for this group), profileIncomes{uid: {amount, per}} (copied from their profile) |
| `groups/{gid}/categories/{id}` | name, budget, description, order, icon, iconColor, color (card color); itemized and items[{id, name, amount, addedBy, addedAt}] for a list category, whose budget is kept equal to the items' total |
| `users/{uid}/private/finance` | income {amount, per}: the profile income, readable only by its owner |
| `groups/{gid}/transactions/{id}` | uid, categoryId, amount, createdAt; itemId and itemName when spent on a list item; merchant and source ('bank' or 'apple-pay') for automatic entries; autoFlex when an automatic entry landed in Flex unmatched (bank entries use the id plaid_{transactionId}); fx {from, to, rate, at} after a currency conversion. Members add, delete and move (categoryId, itemId, itemName, autoFlex) their own; only the host changes an amount (to convert it) |
| `groups/{gid}/periods/{startMs}` | a saved cycle: start, end, timeframe, currency, income, budgeted, categories[{id, name, icon, budget, spent}], flex{budget, spent}, other (deleted categories), spent, entries, members{uid: amount}, reason, savedBy, savedAt. Members read and write them; only the host deletes |
| `groups/{gid}/secret/config` | passwordHash (host only) |
| `groups/{gid}/joins/{uid}` | join ticket; the rules check the password when it is written |
| `joinCodes/{code}` | groupId, name, hasPassword (lookup by code only) |
| `users/{uid}/banks/{itemId}` | a linked bank: institution, accounts[{id, name, mask}], groupId, since (first day imported), tzOffset, status, lastSync. Written by the server; the owner can only change groupId |
| `users/{uid}/pending/{id}` | a payment waiting for a category: groupId, amount, currency, merchant, at, source (bank / apple-pay), account, reason, suggestions[] |
| `users/{uid}/private/merchants` | byGroup{gid: {shop: categoryId or {c: categoryId, i: itemId}}}: shops remembered by "Always put … there" |
| `plaidItems/{itemId}` | server only (no app can read it): uid, Plaid access token, sync cursor, ids already handed out |
| `autoKeys/{key}` | uid, groupId, createdAt: an Apple Pay key, readable only by its owner |
| `autoKeys/{key}/inbox/{id}` | amount (text), merchant, at: a payment from the Shortcut, waiting for the app to file it |
